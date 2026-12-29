import { useNavigate } from "@tanstack/react-router";
import { COPY, STATUS_LABEL } from "@/lib/i18n";
import { bearingDeg, formatDistance, haversineM, MARKET_CENTERS, nearestDealers, nearestExpanding, optimizeWalkOrder } from "@/lib/geo";
import { dealersInMarket, dealerMarket, dualPartner, isDualLocation } from "@/lib/markets";
import { buildExcelXml, downloadBlob } from "@/lib/export";
import { isDeepDived, isSurveyedShowroom } from "@/lib/survey-schema";
import { cn, uid } from "@/lib/utils";
import type { Dealership, VisitStatus } from "@/lib/types";
import { VISIT_STATUSES } from "@/lib/types";
import { AiSurveySheet } from "@/components/ai/ai-survey-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { ClientOnly } from "@/components/client-only";
import { useField, surveyFor } from "@/stores/field";
import { useUi } from "@/stores/ui";
import { haptic } from "@/lib/haptics";
import { useHeading } from "@/lib/use-heading";
import { useVoiceInput } from "@/lib/use-voice";
import { usePrefs } from "@/stores/prefs";
import { facadePhotosFor } from "@/lib/facade-photos";
import { SHIFA_CORRIDOR_ORDER, shifaCorridor } from "@/lib/shifa-seed";
import { MapPinPlus, LocateFixed, Route as RouteIcon, Satellite, Map as MapIcon, Search, X, List as ListIcon, ChevronRight, FileSpreadsheet, Navigation, Command as CommandIcon, Mic } from "lucide-react";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import type { MapFocus } from "./map-canvas";
import { IconTool, ListSheet, DealerRow } from "./map-widgets";
import { DealerSheet } from "./dealer-sheet";
import { displaySurvey, parseCoords, parseStandardNote, standardNoteText } from "./map-notes";

const MapCanvas = lazy(() => import("./map-canvas").then((m) => ({ default: m.MapCanvas })));
type FilterId = "all" | "surveyed" | "unvisited" | "partial" | "deep" | "needsGps" | "noPhone" | "closed" | "authorised" | "trained" | "induction" | "dual";
type EditDraft = {
  nameEn: string;
  nameAr: string;
  phone: string;
  street: string;
  status: VisitStatus;
  lat: string;
  lng: string;
  notes: string;
  inventory: string;
  size: string;
  price: string;
};

function numberOrNull(raw: string): number | null {
  const value = Number(raw.replace(/,/g, "").trim());
  return raw.trim() && Number.isFinite(value) ? value : null;
}

function lineValue(notes: string, label: string): string | null {
  const match = notes.match(new RegExp(`^${label}\\s*:\\s*(.*)$`, "im"));
  return match ? match[1].trim() : null;
}

function writeNoteLine(notes: string, label: string, value: string): string {
  const pattern = new RegExp(`^(${label}\\s*:\\s*).*$`, "im");
  if (pattern.test(notes)) return notes.replace(pattern, `$1${value}`);
  return `${notes.trim()}\n${label}: ${value}`.trim();
}

function applyNoteText(notes: string, draft: EditDraft): EditDraft {
  const parsed = parseStandardNote(notes);
  const inventoryLine = lineValue(notes, "Total cars in inventory");
  const sizeLine = lineValue(notes, "Showroom size");
  const priceLine = lineValue(notes, "ASP");
  return {
    ...draft,
    notes,
    nameEn: parsed.nameEn || draft.nameEn,
    nameAr: parsed.nameAr || draft.nameAr,
    lat: parsed.coords ? String(parsed.coords.lat) : draft.lat,
    lng: parsed.coords ? String(parsed.coords.lng) : draft.lng,
    inventory: inventoryLine != null ? (parsed.patch.inventoryUnits != null ? String(parsed.patch.inventoryUnits) : "") : draft.inventory,
    size: sizeLine != null ? (parsed.patch.showroomSizeSqm != null ? String(parsed.patch.showroomSizeSqm) : "") : draft.size,
    price: priceLine != null ? (parsed.patch.avgSellingPriceSar != null ? String(parsed.patch.avgSellingPriceSar) : "") : draft.price,
  };
}

function notesFromDraft(draft: EditDraft): string {
  let notes = draft.notes;
  notes = writeNoteLine(notes, "Showroom name", [draft.nameEn.trim(), draft.nameAr.trim()].filter(Boolean).join(" | "));
  const coords = parseCoords(draft.lat, draft.lng);
  if (coords) notes = writeNoteLine(notes, "Location", `${coords.lat}, ${coords.lng}`);
  notes = writeNoteLine(notes, "Showroom size", draft.size.trim() ? `${draft.size.trim()} mtrs` : "");
  notes = writeNoteLine(notes, "Total cars in inventory", draft.inventory.trim());
  notes = writeNoteLine(notes, "ASP", draft.price.trim());
  return notes;
}

const EDIT_SESSION_KEY = "qads-showroom-edit";
type EditTab = "notes" | "details" | "place";
type EditSession = { id: string; tab: EditTab; draft: EditDraft };

function readEditSession(): EditSession | null {
  try {
    const raw = sessionStorage.getItem(EDIT_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EditSession;
    if (!parsed?.id || !parsed.draft || typeof parsed.draft.notes !== "string") return null;
    if (parsed.tab !== "notes" && parsed.tab !== "details" && parsed.tab !== "place") parsed.tab = "notes";
    return parsed;
  } catch {
    return null;
  }
}

function writeEditSession(session: EditSession) {
  try {
    sessionStorage.setItem(EDIT_SESSION_KEY, JSON.stringify(session));
  } catch {
    /* private mode / quota — the open editor still holds the draft in memory */
  }
}

function clearEditSession() {
  try {
    sessionStorage.removeItem(EDIT_SESSION_KEY);
  } catch {
    /* ignore */
  }
}
const NEAR_LIMIT = 12;

function requestStandingFix(done?: (ok: boolean) => void) {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    done?.(false);
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      useField.getState().setGps({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
      });
      done?.(true);
    },
    () => {
      const live = useField.getState();
      done?.(Boolean(live.gps && !live.gpsError && live.gps.accuracy < 800));
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 },
  );
}

export function MapPage() {
  const { lang, market, setMarket } = usePrefs();
  const t = COPY[lang];
  const navigate = useNavigate();
  const snapshot = useField((s) => s.snapshot);
  const gps = useField((s) => s.gps);
  const gpsError = useField((s) => s.gpsError);
  const upsertDealer = useField((s) => s.upsertDealer);
  const patchSurvey = useField((s) => s.patchSurvey);
  const marketCenter = MARKET_CENTERS[market];
  const origin = gps ?? { lat: marketCenter.lat, lng: marketCenter.lng, accuracy: 9999 };
  const roster = useMemo(() => dealersInMarket(snapshot.dealerships, market), [snapshot.dealerships, market]);
  const dualIds = useMemo(() => {
    const ids = new Set<string>();
    for (const d of snapshot.dealerships) if (isDualLocation(d, snapshot.dealerships)) ids.add(d.id);
    return ids;
  }, [snapshot.dealerships]);
  const pendingJump = useRef<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sheetMode, setSheetMode] = useState<"collapsed" | "expanded">("collapsed");
  const [cardHidden, setCardHidden] = useState(false);
  const [satellite, setSatellite] = useState(false);
  const [nearMe, setNearMe] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [routeIds, setRouteIds] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [draftAt, setDraftAt] = useState<{ lat: number; lng: number } | null>(null);
  const [detailUnits, setDetailUnits] = useState("");
  const [detailSqm, setDetailSqm] = useState("");
  const [detailAsp, setDetailAsp] = useState("");
  const draftRef = useRef<string | null>(null);
  const nameRef = useRef("");
  const phoneRef = useRef("");
  const unitsRef = useRef("");
  const sqmRef = useRef("");
  const aspRef = useRef("");
  const streetRef = useRef("");
  const pinLocked = useRef(false);
  const [streetPick, setStreetPick] = useState("");
  const [locBusy, setLocBusy] = useState(false);
  const [aiAdding, setAiAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [search, setSearch] = useState("");
  const [searchFocus, setSearchFocus] = useState(false);
  const [filter, setFilter] = useState<FilterId>("all");
  const [cluster, setCluster] = useState<Dealership[] | null>(null);
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const [listMode, setListMode] = useState(false);
  const [editingCoords, setEditingCoords] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [editTab, setEditTab] = useState<EditTab>("notes");
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const [editDraft, setEditDraft] = useState({
    nameEn: "",
    nameAr: "",
    phone: "",
    street: "",
    status: "not_visited" as VisitStatus,
    lat: "",
    lng: "",
    notes: "",
    inventory: "",
    size: "",
    price: "",
  });

  useEffect(() => {
    setCluster(null); setNearMe(false); setRouteIds([]); setFilter("all"); setSearch("");
    const jump = pendingJump.current; pendingJump.current = null;
    if (jump) {
      const d = snapshot.dealerships.find((x) => x.id === jump);
      setSelectedId(jump);
      if (d) setFocus({ lat: d.lat, lng: d.lng, zoom: 17, nonce: Date.now(), padBottom: true });
      return;
    }
    setSelectedId(null);
    setFocus({ lat: marketCenter.lat, lng: marketCenter.lng, zoom: marketCenter.zoom, nonce: Date.now() });
  }, [market, marketCenter.lat, marketCenter.lng, marketCenter.zoom]);

  const focusRequest = useUi((s) => s.focusRequest);
  const clearFocus = useUi((s) => s.clearFocus);
  const mapAction = useUi((s) => s.mapAction);
  const clearMapAction = useUi((s) => s.clearMapAction);
  const setPaletteOpen = useUi((s) => s.setPaletteOpen);
  useEffect(() => {
    if (!focusRequest) return;
    setSearch("");
    setListMode(false);
    setPlanning(false);
    pickDealer(focusRequest.id);
    clearFocus();
  }, [focusRequest]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!mapAction) return;
    const kind = mapAction.kind;
    clearMapAction();
    if (kind === "near") { if (!nearMe) openNear(); }
    else if (kind === "list") { if (!listMode) toggleList(); }
    else if (kind === "route") { setPlanning(true); setNearMe(false); setAdding(false); setCluster(null); setSelectedId(null); setListMode(false); }
    else if (kind === "add") openAdd();
    else if (kind === "satellite") setSatellite((v) => !v);
  }, [mapAction]); // eslint-disable-line react-hooks/exhaustive-deps
  const compass = useHeading();
  const voice = useVoiceInput(lang, (text) => setSearch(text));
  const editRestored = useRef(false);
  useEffect(() => {
    if (editRestored.current) return;
    editRestored.current = true;
    const saved = readEditSession();
    if (!saved) return;
    const dealer = useField.getState().snapshot.dealerships.find((d) => d.id === saved.id);
    if (!dealer || dealer.flags.hidden) {
      clearEditSession();
      return;
    }
    setEditId(saved.id);
    setEditTab(saved.tab);
    setEditDraft(saved.draft);
  }, []);
  useEffect(() => {
    if (!editId) return;
    writeEditSession({ id: editId, tab: editTab, draft: editDraft });
  }, [editId, editTab, editDraft]);

  const surveyByDealer = useMemo(() => {
    const live = new Map<string, (typeof snapshot.surveys)[number]["payload"]>();
    for (const s of snapshot.surveys) live.set(s.dealershipId, s.payload);
    const m = new Map<string, (typeof snapshot.surveys)[number]["payload"]>();
    for (const d of roster) {
      const merged = displaySurvey(d, live.get(d.id));
      if (merged) m.set(d.id, merged);
    }
    return m;
  }, [snapshot.surveys, roster]);
  const isDeep = (id: string) => isDeepDived(surveyByDealer.get(id));
  const isSurveyed = (d: Dealership) => isSurveyedShowroom(d.status, surveyByDealer.get(d.id));
  const isPartialBasic = (d: Dealership) => {
    if (d.status === "closed" || isDeep(d.id)) return false;
    if (d.status === "partial") return true;
    const p = surveyByDealer.get(d.id);
    if (!p) return false;
    return p.inventoryUnits != null || (p.mainBrands?.length ?? 0) > 0 || p.avgSellingPriceSar != null;
  };
  const counts = useMemo(() => {
    const all = roster;
    const c = { all: all.length, surveyed: 0, unvisited: 0, partial: 0, deep: 0, needsGps: 0, noPhone: 0, closed: 0, authorised: 0, walked: 0, completed: 0, trained: 0, induction: 0, dual: 0 };
    for (const d of all) {
      if (isSurveyed(d)) c.surveyed += 1;
      if (d.status === "not_visited") c.unvisited += 1;
      if (market === "shifa" ? isPartialBasic(d) : d.status === "partial") c.partial += 1;
      if (isDeep(d.id)) c.deep += 1;
      if (d.status === "completed") c.completed += 1;
      if (d.status === "closed") c.closed += 1;
      if (d.flags.needsGps) c.needsGps += 1;
      if (!d.listedPhone.trim()) c.noPhone += 1;
      if (d.flags.authorised) c.authorised += 1;
      if (d.status !== "not_visited" && d.status !== "competitor") c.walked += 1;
      if (d.flags.trainingStage === "trained") c.trained += 1;
      if (d.flags.trainingStage || d.flags.trainingPriority) c.induction += 1;
      if (dualIds.has(d.id)) c.dual += 1;
    }
    return c;
  }, [roster, dualIds, market, surveyByDealer]);

  const brandsById = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const s of snapshot.surveys) m.set(s.dealershipId, s.payload.mainBrands ?? []);
    return m;
  }, [snapshot.surveys]);

  const dealers = useMemo(() => roster.filter((d) => {
    if (filter === "surveyed") return isSurveyed(d);
    if (filter === "unvisited") return d.status === "not_visited";
    if (filter === "partial") return market === "shifa" ? isPartialBasic(d) : d.status === "partial";
    if (filter === "deep") return isDeep(d.id);
    if (filter === "needsGps") return Boolean(d.flags.needsGps);
    if (filter === "noPhone") return !d.listedPhone.trim();
    if (filter === "closed") return d.status === "closed";
    if (filter === "authorised") return Boolean(d.flags.authorised);
    if (filter === "trained") return d.flags.trainingStage === "trained";
    if (filter === "induction") return Boolean(d.flags.trainingStage || d.flags.trainingPriority);
    if (filter === "dual") return dualIds.has(d.id);
    return true;
  }), [roster, filter, dualIds, market, surveyByDealer]);

  const selected = dealers.find((d) => d.id === selectedId) ?? snapshot.dealerships.find((d) => d.id === selectedId) ?? null;
  const survey = selected ? displaySurvey(selected, surveyFor(snapshot, selected.id)?.payload) : undefined;
  const partner = selected ? dualPartner(selected, snapshot.dealerships) : null;
  const partnerSurvey = partner ? surveyFor(snapshot, partner.id)?.payload : undefined;
  const mapDealers = useMemo(() => {
    const onMap = (d: Dealership) => !d.flags.unplaced && d.lat !== 0 && d.lng !== 0;
    const placed = dealers.filter(onMap);
    return selected && onMap(selected) && !placed.some((d) => d.id === selected.id) ? [...placed, selected] : placed;
  }, [dealers, selected]);
  const hay = (d: Dealership) => `${d.flags.sdId ?? ""} ${d.nameEn} ${d.nameAr} ${d.listedPhone} ${d.flags.street ?? ""} ${(brandsById.get(d.id) ?? []).join(" ")} ${d.flags.trainingStage ?? ""} ${d.flags.trainingNote ?? ""}`;
  const searchHits = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return roster.filter((d) => hay(d).toLowerCase().includes(q)).slice(0, 8);
  }, [roster, search, brandsById]);
  const nearest = useMemo(() => [...dealers].sort((a, b) => haversineM(origin, a) - haversineM(origin, b)).slice(0, NEAR_LIMIT), [dealers, origin]);
  const listRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const pool = q ? dealers.filter((d) => hay(d).toLowerCase().includes(q)) : dealers;
    return [...pool].sort((a, b) => {
      const au = Boolean(a.flags.unplaced || (a.lat === 0 && a.lng === 0));
      const bu = Boolean(b.flags.unplaced || (b.lat === 0 && b.lng === 0));
      if (au !== bu) return au ? 1 : -1;
      return haversineM(origin, a) - haversineM(origin, b);
    });
  }, [dealers, search, brandsById, origin]);
  const listGroups = useMemo(() => {
    if (market !== "shifa") return null;
    const buckets = new Map<string, Dealership[]>();
    for (const d of listRows) {
      const key = shifaCorridor(d.flags.street ?? "");
      const arr = buckets.get(key) ?? [];
      arr.push(d);
      buckets.set(key, arr);
    }
    const order = SHIFA_CORRIDOR_ORDER as readonly string[];
    const keys = [...buckets.keys()].sort((a, b) => {
      const ia = order.indexOf(a); const ib = order.indexOf(b);
      if (ia === -1 && ib === -1) return a.localeCompare(b);
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
    return keys.map((key) => ({ key, items: buckets.get(key) ?? [] }));
  }, [market, listRows]);
  const nextDesk = useMemo(() => {
    const partial = dealers.filter((d) => d.status === "partial");
    const pool = (partial.length ? partial : dealers.filter((d) => d.status === "not_visited")).filter((d) => !d.flags.unplaced && d.lat !== 0 && d.lng !== 0);
    if (!pool.length) return null;
    return pool.reduce((best, d) => (haversineM(origin, d) < haversineM(origin, best) ? d : best));
  }, [dealers, origin]);
  const routeDealers = useMemo(() => optimizeWalkOrder(origin, dealers.filter((d) => routeIds.includes(d.id))), [dealers, routeIds, origin]);
  const routeMeters = useMemo(() => {
    if (!routeDealers.length) return 0;
    let total = haversineM(origin, routeDealers[0]);
    for (let i = 1; i < routeDealers.length; i++) total += haversineM(routeDealers[i - 1], routeDealers[i]);
    return total;
  }, [origin, routeDealers]);
  const pinPoint = draftAt ?? (gps && !gpsError && gps.accuracy < 800 ? { lat: gps.lat, lng: gps.lng } : null);
  const nearby = useMemo(() => {
    if (!adding || !pinPoint) return { radius: 500, mode: "gap" as const, hits: [] as { row: Dealership; meters: number }[] };
    const q = newName.trim().toLowerCase();
    const named = (row: Dealership) => q.length >= 2 && (row.nameEn.toLowerCase().includes(q) || (row.nameAr || "").toLowerCase().includes(q));
    const missing = (row: Dealership) => {
      const s = surveyByDealer.get(row.id);
      return !s?.vehicleType || s.showroomSizeSqm == null || !(s.mainBrands && s.mainBrands.length) || s.inventoryUnits == null || s.avgSellingPriceSar == null || s.inventoryAgePctOver5 == null;
    };
    if (q.length >= 2) {
      const hit = nearestExpanding(pinPoint, roster, (row) => named(row), { excludeId: draftId, limit: 4 });
      if (hit.hits.length) return { ...hit, mode: "name" as const };
    }
    const gaps = nearestExpanding(pinPoint, roster, (row) => missing(row), { excludeId: draftId, limit: 4 });
    return { ...gaps, mode: "gap" as const };
  }, [adding, roster, pinPoint, draftId, newName, surveyByDealer]);
  const streetNearby = nearby.hits.find((x) => x.row.flags.street)?.row.flags.street ?? "";
  const sheetModeRef = useRef(sheetMode);
  const selectedRef = useRef(selectedId);
  const cardPushed = useRef(false);
  sheetModeRef.current = sheetMode;
  selectedRef.current = selectedId;
  useEffect(() => {
    const onPop = () => {
      if (sheetModeRef.current === "expanded") {
        setSheetMode("collapsed");
        return;
      }
      if (selectedRef.current) {
        setSelectedId(null);
        cardPushed.current = false;
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const dockOpen = Boolean(nearMe || planning || adding || cluster);
  const searching = searchFocus || search.trim().length > 0;
  const cardOpen = Boolean(selected && !cardHidden && !searching && !planning && !nearMe && !cluster);
  const surveyedPct = counts.all ? Math.round((counts.surveyed / counts.all) * 100) : 0;
  function flyTo(d: { lat: number; lng: number }, zoom = 17, pad = false) { setFocus({ lat: d.lat, lng: d.lng, zoom, nonce: Date.now(), padBottom: pad }); }
  function exportListExcel() {
    const surveys = listRows.flatMap((d) => {
      const live = surveyFor(snapshot, d.id) ?? (d.flags.sdId ? surveyFor(snapshot, d.flags.sdId) : undefined);
      return live ? [{ ...live, dealershipId: d.id }] : [];
    });
    const xml = buildExcelXml(listRows, surveys, snapshot.photos);
    downloadBlob(`${market}-survey-${listRows.length}.xls`, "application/vnd.ms-excel", xml);
  }
  function expandSheet() {
    setSheetMode("expanded");
    if (history.state?.qads !== "expanded") history.pushState({ qads: "expanded" }, "");
  }
  function collapseSheet() {
    setSheetMode("collapsed");
    if (history.state?.qads === "expanded") history.back();
  }
  function closeCard() {
    if (!selectedId) return;
    setSheetMode("collapsed");
    setSelectedId(null);
    setEditingCoords(false);
    cardPushed.current = false;
    if (history.state?.qads === "expanded" || history.state?.qads === "card") history.back();
  }
  function pickDealer(id: string) {
    const d = roster.find((x) => x.id === id) ?? snapshot.dealerships.find((x) => x.id === id);
    const opening = id !== selectedId;
    if (opening) haptic();
    setSelectedId(id); setEditingCoords(false); setNearMe(false); setCluster(null); setAdding(false);
    setSheetMode("collapsed");
    setCardHidden(false);
    if (d) flyTo(d, 17, true);
    if (opening && !cardPushed.current) {
      history.pushState({ qads: "card" }, "");
      cardPushed.current = true;
    }
  }
  useEffect(() => {
    const q = search.trim();
    if (!q || listMode || selectedId) return;
    if (searchHits.length === 1 && searchHits[0].lat !== 0 && searchHits[0].lng !== 0 && !searchHits[0].flags.unplaced) flyTo(searchHits[0], 17);
  }, [search, searchHits, listMode, selectedId]);
  function onSelect(id: string) {
    if (planning) { setRouteIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id])); return; }
    if (id === selectedId) {
      if (cardHidden) { setCardHidden(false); setSheetMode("collapsed"); return; }
      expandSheet();
      return;
    }
    pickDealer(id);
  }
  function onCluster(items: Dealership[], lat: number, lng: number) { setSelectedId(null); setNearMe(false); setAdding(false); setCluster(items); flyTo({ lat, lng }, 17); }
  function openNear() { const next = !nearMe; setNearMe(next); setPlanning(false); setAdding(false); setCluster(null); setSelectedId(null); setListMode(false); if (next) flyTo(origin, 16); }
  function toggleList() { setListMode((v) => !v); setPlanning(false); setAdding(false); setNearMe(false); setCluster(null); setSelectedId(null); }
  function hasPin(d: Dealership) {
    return !d.flags.unplaced && d.lat !== 0 && d.lng !== 0;
  }
  function rowMeta(d: Dealership) {
    return hasPin(d) ? formatDistance(haversineM(origin, d)) : t.noPin;
  }
  function openAdd(prefill?: string) {
    const name = prefill?.trim() ?? "";
    nameRef.current = name;
    phoneRef.current = "";
    unitsRef.current = "";
    sqmRef.current = "";
    aspRef.current = "";
    streetRef.current = "";
    pinLocked.current = false;
    draftRef.current = null;
    setNewName(name);
    setNewPhone("");
    setDetailUnits("");
    setDetailSqm("");
    setDetailAsp("");
    setStreetPick("");
    setDraftId(null);
    setDraftAt(null);
    setLocBusy(true);
    setAdding(true); setNearMe(false); setPlanning(false); setCluster(null); setSelectedId(null); setListMode(false);
    const live = useField.getState();
    if (live.gps && !live.gpsError && live.gps.accuracy < 800) flyTo(live.gps, 18);
    requestStandingFix((ok) => {
      setLocBusy(false);
      if (!ok || pinLocked.current) return;
      const g = useField.getState().gps;
      if (g && g.accuracy < 800) flyTo(g, 18);
    });
  }
  function closeAdd() { setAdding(false); }
  async function saveDraft(at?: { lat: number; lng: number }) {
    const typed = nameRef.current.trim();
    if (!typed && !at && !draftRef.current) return;
    const id = draftRef.current ?? uid();
    draftRef.current = id;
    const snap = useField.getState().snapshot;
    const prev = snap.dealerships.find((d) => d.id === id);
    const liveGps = useField.getState().gps;
    const liveGpsOk = Boolean(liveGps && !useField.getState().gpsError && liveGps.accuracy < 800);
    const arabic = /[\u0600-\u06FF]/.test(typed);
    const nameEn = typed || prev?.nameEn || "New lot";
    const nameAr = (arabic ? typed : prev?.nameAr) || "";
    const already = Boolean(prev && !prev.flags.unplaced && prev.lat !== 0 && prev.lng !== 0);
    let lat = 0;
    let lng = 0;
    let placed = false;
    if (at) { lat = at.lat; lng = at.lng; placed = true; pinLocked.current = true; }
    else if (already && prev) { lat = prev.lat; lng = prev.lng; placed = true; }
    else if (liveGpsOk && liveGps && !pinLocked.current) { lat = liveGps.lat; lng = liveGps.lng; placed = true; }
    const now = new Date().toISOString();
    await upsertDealer({
      id,
      nameEn,
      nameAr,
      lat: placed ? lat : 0,
      lng: placed ? lng : 0,
      listedPhone: phoneRef.current.trim() || prev?.listedPhone || "",
      seedNote: prev?.seedNote || (market === "shifa" ? "Added in field · Al Shifa" : "Added in field"),
      status: prev?.status ?? "not_visited",
      createdAt: prev?.createdAt ?? now,
      updatedAt: now,
      flags: {
        ...(prev?.flags ?? {}),
        market,
        unplaced: !placed,
        needsGps: !placed,
        gpsSource: at ? "manual_pin" : placed && !already ? "field_device_gps" : prev?.flags.gpsSource,
        gpsStatus: placed ? "confirmed" : "unresolved",
        gpsTimestamp: placed ? now : prev?.flags.gpsTimestamp,
        mapsUrl: placed ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}` : "",
        street: streetRef.current || prev?.flags.street,
      },
    });
    setDraftId(id);
    if (placed) { setDraftAt({ lat, lng }); flyTo({ lat, lng }, 18); }
  }
  function acceptStreet(street: string) {
    streetRef.current = street;
    setStreetPick(street);
    const id = draftRef.current;
    if (!id) return;
    const prev = useField.getState().snapshot.dealerships.find((d) => d.id === id);
    if (!prev) return;
    void upsertDealer({ ...prev, flags: { ...prev.flags, street }, updatedAt: new Date().toISOString() });
  }
  useEffect(() => {
    if (!adding || pinLocked.current || !draftRef.current) return;
    if (!gps || gpsError || gps.accuracy >= 800) return;
    const prev = useField.getState().snapshot.dealerships.find((d) => d.id === draftRef.current);
    if (!prev?.flags.unplaced) return;
    void saveDraft();
  }, [adding, gps, gpsError]);
  async function saveDraftDetails() {
    const id = draftRef.current;
    if (!id) return;
    const units = unitsRef.current.trim();
    const sqm = sqmRef.current.trim();
    const aspRaw = aspRef.current.trim();
    const patch: Partial<import("@/lib/types").SurveyPayload> = {};
    if (units && Number.isFinite(Number(units))) patch.inventoryUnits = Number(units);
    if (sqm && Number.isFinite(Number(sqm))) patch.showroomSizeSqm = Number(sqm);
    if (aspRaw && Number.isFinite(Number(aspRaw))) {
      const asp = Number(aspRaw);
      patch.avgSellingPriceSar = asp < 1000 ? Math.round(asp * 1000) : asp;
    }
    if (market === "shifa" && Object.keys(patch).length) patch.vehicleType = "used_only";
    if (Object.keys(patch).length) await patchSurvey(id, patch, 0);
    const phone = phoneRef.current.trim();
    if (!phone) return;
    const prev = useField.getState().snapshot.dealerships.find((d) => d.id === id);
    if (prev && prev.listedPhone !== phone) {
      await upsertDealer({ ...prev, listedPhone: phone, updatedAt: new Date().toISOString() });
    }
  }
  async function saveSelectedCoords(lat: number, lng: number, source: NonNullable<Dealership["flags"]["gpsSource"]> = "manual_pin") {
    if (!selected) return;
    await upsertDealer({ ...selected, lat, lng, flags: { ...selected.flags, needsGps: false, gpsSource: source, gpsStatus: "confirmed", gpsTimestamp: new Date().toISOString(), mapsUrl: `https://www.google.com/maps?q=${lat},${lng}` }, updatedAt: new Date().toISOString() });
    setEditingCoords(false); setListMode(false); flyTo({ lat, lng }, 18);
  }
  async function pinSelectedToGps() { if (!selected || !gps || gpsError) return; await saveSelectedCoords(gps.lat, gps.lng, "field_device_gps"); }
  async function markClosed(id: string) {
    await patchSurvey(id, { visitStatus: "closed" }, 0, "closed");
    const rest = dealers.filter((d) => d.id !== id && d.status === "not_visited");
    const nxt = rest.length ? rest.reduce((best, d) => (haversineM(origin, d) < haversineM(origin, best) ? d : best)) : null;
    if (nxt) pickDealer(nxt.id); else setSelectedId(null);
  }
  function closeEdit() {
    clearEditSession();
    setEditSaving(false);
    setEditError("");
    setEditId(null);
  }
  function openEdit(dealer: Dealership) {
    setDeleteId(null);
    setEditError("");
    setEditSaving(false);
    setEditId(dealer.id);
    setEditTab("notes");
    const kept = readEditSession();
    if (kept && kept.id === dealer.id) {
      setEditDraft(kept.draft);
      setEditTab(kept.tab);
      return;
    }
    const survey = displaySurvey(dealer, surveyFor(useField.getState().snapshot, dealer.id)?.payload);
    const notes = standardNoteText(dealer, survey);
    setEditDraft(applyNoteText(notes, {
      nameEn: dealer.nameEn,
      nameAr: dealer.nameAr,
      phone: dealer.listedPhone,
      street: dealer.flags.street ?? "",
      status: dealer.status,
      lat: Number.isFinite(dealer.lat) ? String(dealer.lat) : "",
      lng: Number.isFinite(dealer.lng) ? String(dealer.lng) : "",
      notes,
      inventory: survey?.inventoryUnits != null ? String(survey.inventoryUnits) : "",
      size: survey?.showroomSizeSqm != null ? String(survey.showroomSizeSqm) : "",
      price: survey?.avgSellingPriceSar != null ? String(survey.avgSellingPriceSar) : "",
    }));
  }
  async function saveEdit() {
    if (!editId || editSaving) return;
    const prev = useField.getState().snapshot.dealerships.find((d) => d.id === editId);
    if (!prev) {
      setEditError(lang === "ar" ? "المعرض غير موجود" : "Showroom is no longer on this list");
      return;
    }
    setEditSaving(true);
    setEditError("");
    try {
      const notes = notesFromDraft(editDraft);
      const draft = applyNoteText(notes, { ...editDraft, notes });
      const parsed = parseStandardNote(draft.notes);
      const nameEn = draft.nameEn.trim() || prev.nameEn;
      const coords = parsed.coords ?? parseCoords(draft.lat, draft.lng);
      const moved = Boolean(coords && (coords.lat !== prev.lat || coords.lng !== prev.lng));
      await upsertDealer({
        ...prev,
        nameEn,
        nameAr: draft.nameAr.trim(),
        listedPhone: draft.phone.trim(),
        status: draft.status,
        lat: coords?.lat ?? prev.lat,
        lng: coords?.lng ?? prev.lng,
        flags: {
          ...prev.flags,
          street: draft.street.trim() || prev.flags.street,
          ...(moved && coords
            ? {
                needsGps: false,
                gpsSource: "manual_pin" as const,
                gpsStatus: "confirmed" as const,
                gpsTimestamp: new Date().toISOString(),
                mapsUrl: `https://www.google.com/maps?q=${coords.lat},${coords.lng}`,
              }
            : {}),
        },
        updatedAt: new Date().toISOString(),
      });
      const inventory = numberOrNull(draft.inventory);
      const size = numberOrNull(draft.size);
      const price = numberOrNull(draft.price);
      await patchSurvey(
        editId,
        {
          ...parsed.patch,
          notes: draft.notes,
          visitStatus: draft.status,
          inventoryUnits: inventory,
          showroomSizeSqm: size,
          avgSellingPriceSar: price,
        },
        0,
        draft.status,
      );
      clearEditSession();
      setEditId(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : (lang === "ar" ? "تعذر الحفظ" : "Could not save"));
    } finally {
      setEditSaving(false);
    }
  }
  async function deleteShowroom(id: string) {
    const all = useField.getState().snapshot.dealerships;
    const prev = all.find((d) => d.id === id);
    if (!prev) return;
    const sd = prev.flags.sdId;
    const now = new Date().toISOString();
    const targets = all.filter((d) => d.id === id || (sd && d.flags.sdId === sd));
    for (const row of targets) {
      await upsertDealer({
        ...row,
        flags: { ...row.flags, hidden: true },
        updatedAt: now,
      });
    }
    if (selectedId === id || (sd && all.some((d) => d.id === selectedId && d.flags.sdId === sd))) setSelectedId(null);
    setDeleteId(null);
    clearEditSession();
    setEditId(null);
  }
  const qadisiyahFilters: { id: FilterId; label: string; count: number }[] = [
    { id: "dual", label: t.bothMarkets, count: counts.dual },
    { id: "unvisited", label: t.unvisited, count: counts.unvisited }, { id: "partial", label: t.partialFilter, count: counts.partial },
    { id: "needsGps", label: t.needsGps, count: counts.needsGps }, { id: "noPhone", label: t.noPhoneFilter, count: counts.noPhone },
    { id: "closed", label: t.closedFilter, count: counts.closed }, { id: "authorised", label: t.authFilter, count: counts.authorised },
    { id: "trained", label: t.trainedFilter, count: counts.trained }, { id: "induction", label: t.inductionFilter, count: counts.induction },
  ];
  const shifaFilters: { id: FilterId; label: string; count: number }[] = [
    { id: "dual", label: t.bothMarkets, count: counts.dual },
    { id: "partial", label: t.partialFilter, count: counts.partial },
    { id: "closed", label: t.closedFilter, count: counts.closed },
  ];
  const filters = market === "shifa" ? shifaFilters : qadisiyahFilters;

  return (
    <div className="relative flex h-full min-h-0 w-full max-w-full min-w-0 flex-1 flex-col overflow-hidden bg-bg">
      <div className={cn("qads-map-host relative z-0 min-h-0 flex-1", !dockOpen && !cardOpen && !listMode && "qads-map-inset", cardOpen && "qads-map-card")} data-card={cardOpen ? sheetMode : undefined}>
        <ClientOnly fallback={<div className="grid h-full place-items-center text-sm text-muted">Loading map…</div>}>
          <Suspense fallback={<div className="grid h-full place-items-center text-sm text-muted">Loading map…</div>}>
            <MapCanvas key={market} dealers={mapDealers} selectedId={selectedId} highlightIds={search.trim() ? searchHits.map((d) => d.id) : []} onSelect={onSelect} onMapClick={adding ? (lat, lng) => void saveDraft({ lat, lng }) : () => closeCard()} onCluster={onCluster} satellite={satellite} me={gps} route={routeDealers} focus={focus} origin={marketCenter} dualIds={dualIds} showDualLabels={market === "shifa" && filter === "dual"} />
          </Suspense>
        </ClientOnly>
        <div className="qads-vignette" aria-hidden />
      </div>
      {listMode ? <div className="absolute inset-0 z-10 bg-bg" aria-hidden /> : null}
      <div className={cn("pointer-events-none absolute inset-x-3 top-2 z-20 flex items-start gap-2", listMode && "bottom-3")}>
        <div className={cn("flex min-w-0 flex-1 flex-col gap-2 lg:max-w-xl", listMode && "min-h-0 self-stretch")}>
          <div className="pointer-events-auto relative z-30 min-w-0">
            <div className="qads-hud rounded-full px-1 shadow-[0_8px_24px_-16px_rgba(26,29,24,0.55)]">
              <div className="relative">
                <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                <input className="min-h-10 w-full bg-transparent pe-10 ps-10 text-sm text-fg placeholder:text-faint focus-visible:outline-none" value={search} onChange={(e) => setSearch(e.target.value)} onFocus={() => { setSearchFocus(true); if (selectedId) { setSheetMode("collapsed"); setSelectedId(null); setEditingCoords(false); cardPushed.current = false; } }} onBlur={() => window.setTimeout(() => setSearchFocus(false), 180)} placeholder={voice.listening ? t.listening : t.searchShowrooms} enterKeyHint="search" />
                {search ? <button type="button" onClick={() => setSearch("")} className="absolute end-0.5 top-1/2 grid size-9 -translate-y-1/2 place-items-center text-muted" aria-label={t.clearSearch}><X className="size-4" /></button> : voice.supported ? (
                  <button type="button" onClick={() => (voice.listening ? voice.stop() : voice.start())} aria-pressed={voice.listening} aria-label={t.voiceSearch} className={cn("absolute end-1 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full", voice.listening ? "qads-mic-live bg-status-red text-white" : "text-muted")}><Mic className="size-4" /></button>
                ) : null}
              </div>
            </div>
            {search.trim() && !planning && !adding && !listMode ? (
              <div className="qads-sheet relative z-40 mt-1 max-h-[min(24rem,calc(100dvh-16rem))] overflow-auto rounded-2xl bg-bg p-1">
                {!search.trim() ? null : searchHits.length === 0 ? (
                  <div className="px-2 py-2"><p className="px-1 py-2 text-sm text-muted">{t.noShowroomMatch}</p><Button data-add="1" size="sm" className="w-full" onClick={() => openAdd(search)}><MapPinPlus className="size-4" />{t.addThisLot}</Button></div>
                ) : searchHits.map((d) => <DealerRow key={d.id} dealer={d} dual={dualIds.has(d.id)} subtitle={[d.flags.sdId, dualIds.has(d.id) ? t.bothMarkets : null, hasPin(d) ? (d.nameAr || d.listedPhone || d.flags.street) : t.noPin].filter(Boolean).join(" · ")} lang={lang} onClick={() => { setSearch(""); setSearchFocus(false); pickDealer(d.id); }} />)}
              </div>
            ) : (
              <div className="qads-chips mt-1.5 flex max-w-full gap-1 overflow-x-auto">
                {([
                  ["all", t.pinsEstablished, counts.all],
                  ["surveyed", t.surveyedCat, counts.surveyed],
                  ["deep", t.deepDived, counts.deep],
                ] as const).map(([id, label, count]) => {
                  const on = filter === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setFilter(id)}
                      className={cn(
                        "flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold",
                        on ? "bg-primary text-primary-fg" : "qads-hud text-fg",
                      )}
                    >
                      <span className="tabular-nums">{count}</span>
                      <span className={on ? "opacity-90" : "text-muted"}>{label}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setFiltersOpen((v) => !v)}
                  className={cn(
                    "flex h-8 shrink-0 items-center rounded-full px-2.5 text-xs font-semibold",
                    filtersOpen || filters.some((f) => f.id === filter) ? "bg-primary text-primary-fg" : "qads-hud text-muted",
                  )}
                >
                  {t.filters}
                </button>
                {filtersOpen || filters.some((f) => f.id === filter) ? filters.map((f) => (
                  <button key={f.id} type="button" onClick={() => setFilter(f.id)} className={cn("flex h-8 shrink-0 items-center rounded-full px-2.5 text-xs font-semibold", filter === f.id ? "bg-primary text-primary-fg" : "qads-hud text-muted")}>
                    {f.label}<span className="ms-1.5 tabular-nums opacity-80">{f.count}</span>
                  </button>
                )) : null}
              </div>
            )}
          </div>
          {listMode && !planning && !adding ? (
            <div data-list="1" className="pointer-events-auto qads-sheet mt-1 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl">
              <div className="flex items-center justify-between gap-2 px-3 py-2">
                <div><p className="text-sm font-semibold">{t.list}</p><p className="text-xs font-medium tabular-nums text-muted">{t.showing} <span className="text-fg">{listRows.length}</span></p></div>
                <button type="button" data-add="1" onClick={() => openAdd()} className="flex min-h-10 items-center gap-1 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-fg"><MapPinPlus className="size-3.5" />{t.addDealer}</button>
              </div>
              <div className={cn("min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain px-1 pb-1", selected && "pb-56")}>
                {listRows.length === 0 ? (
                  <div className="px-3 py-6"><p className="text-sm text-muted">{t.noShowroomMatch}</p><Button data-add="1" size="sm" className="mt-3 w-full" onClick={() => openAdd(search)}><MapPinPlus className="size-4" />{t.addThisLot}</Button></div>
                ) : listGroups ? listGroups.map((g) => (
                  <div key={g.key}><p className="sticky top-0 z-10 bg-surface px-3 py-1.5 text-xs font-semibold text-muted">{g.key}<span className="ms-1.5 tabular-nums opacity-80">{g.items.length}</span></p>{g.items.map((d) => <DealerRow key={d.id} dealer={d} lang={lang} dual={dualIds.has(d.id)} selected={d.id === selectedId} meta={rowMeta(d)} subtitle={[d.flags.sdId, dualIds.has(d.id) ? t.bothMarkets : null, hasPin(d) ? STATUS_LABEL[lang][d.status] : t.noPin].filter(Boolean).join(" · ")} onClick={() => pickDealer(d.id)} onEdit={() => openEdit(d)} onDelete={() => { setEditId(null); setDeleteId(d.id); }} />)}</div>
                )) : listRows.map((d) => <DealerRow key={d.id} dealer={d} lang={lang} dual={dualIds.has(d.id)} selected={d.id === selectedId} meta={rowMeta(d)} subtitle={[d.flags.sdId, dualIds.has(d.id) ? t.bothMarkets : null, hasPin(d) ? STATUS_LABEL[lang][d.status] : t.noPin].filter(Boolean).join(" · ")} onClick={() => pickDealer(d.id)} onEdit={() => openEdit(d)} onDelete={() => { setEditId(null); setDeleteId(d.id); }} />)}
              </div>
              <div className="border-t border-border px-3 py-2">
                {deleteId ? (
                  <div className="mb-2">
                    <p className="text-xs text-muted">{lang === "ar" ? "حذف هذا المعرض من القائمة؟" : "Delete this showroom from the list?"}</p>
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                      <button type="button" onClick={() => void deleteShowroom(deleteId)} className="min-h-10 rounded-lg bg-danger text-sm font-semibold text-white">{lang === "ar" ? "حذف" : "Delete"}</button>
                      <button type="button" onClick={() => setDeleteId(null)} className="min-h-10 rounded-lg bg-surface-2 text-sm font-semibold">{t.cancel}</button>
                    </div>
                  </div>
                ) : null}
                <div className="grid grid-cols-2 gap-1.5">
                  <button type="button" data-add="1" onClick={() => openAdd()} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-surface-2 px-3 text-sm font-semibold">
                    <MapPinPlus className="size-4" />{t.addDealer}
                  </button>
                  <button type="button" onClick={exportListExcel} disabled={listRows.length === 0} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-fg disabled:opacity-40">
                    <FileSpreadsheet className="size-4" />{t.exportExcel}<span className="tabular-nums opacity-80">{listRows.length}</span>
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
        <div className="qads-hud pointer-events-auto flex shrink-0 flex-col rounded-full p-1">
          <IconTool label={t.locateMe} active={nearMe} onClick={openNear}><LocateFixed className="size-4" /></IconTool>
          <IconTool label={satellite ? t.streets : t.satellite} active={satellite} onClick={() => setSatellite((v) => !v)}>{satellite ? <MapIcon className="size-4" /> : <Satellite className="size-4" />}</IconTool>
          <IconTool label={t.list} active={listMode} onClick={toggleList}><ListIcon className="size-4" /></IconTool>
          <IconTool label={t.planRoute} active={planning} onClick={() => { setPlanning((v) => !v); setNearMe(false); setAdding(false); setCluster(null); setSelectedId(null); setListMode(false); }}><RouteIcon className="size-4" /></IconTool>
          <IconTool label={t.addDealer} active={adding} onClick={() => openAdd()}><MapPinPlus className="size-4" /></IconTool>
        </div>
      </div>
      {!dockOpen && !cardOpen && !listMode ? (
        <NextDeskBar
          lang={lang}
          done={filter === "all" ? counts.surveyed : dealers.length}
          total={counts.all}
          pct={filter === "all" ? surveyedPct : dealers.length && counts.all ? Math.round((dealers.length / counts.all) * 100) : 0}
          label={t.nextDesk}
          next={nextDesk}
          distance={nextDesk ? formatDistance(haversineM(origin, nextDesk)) : ""}
          bearing={nextDesk ? bearingDeg(origin, nextDesk) : 0}
          heading={compass.heading}
          needsCompass={compass.needsPermission}
          onCompass={() => void compass.enable()}
          onOpen={() => nextDesk && pickDealer(nextDesk.id)}
          onSearch={() => setPaletteOpen(true)}
          searchLabel={t.palette}
        />
      ) : null}
      {cardOpen && selected ? (
        <DealerSheet
          dealer={selected}
          partner={partner}
          partnerSurvey={partnerSurvey}
          distance={haversineM(origin, selected)}
          source={survey?.volumeFiguresAre}
          survey={survey}
          photos={[...facadePhotosFor(selected), ...snapshot.photos.filter((p) => p.dealershipId === selected.id)]}
          canPinGps={Boolean(gps && !gpsError)}
          editingCoords={editingCoords}
          gps={gps && !gpsError ? gps : null}
          expanded={sheetMode === "expanded"}
          onExpand={expandSheet}
          onCollapse={collapseSheet}
          onClose={closeCard}
          onSurvey={(id) => void navigate({ to: "/survey/$id", params: { id } })}
          onPinGps={() => void pinSelectedToGps()}
          onEditCoords={() => setEditingCoords(true)}
          onCancelCoords={() => setEditingCoords(false)}
          onSaveCoords={(lat, lng) => void saveSelectedCoords(lat, lng)}
          onMarkClosed={() => void markClosed(selected.id)}
          onOpenPartner={(p) => { pendingJump.current = p.id; setMarket(dealerMarket(p)); }}
          onOpenNearby={(id) => pickDealer(id)}
          onSaved={() => { setSheetMode("collapsed"); setCardHidden(true); if (selected) flyTo(selected, 17, false); }}
        />
      ) : null}
      {dockOpen ? (
      <div className="qads-dock z-30 max-h-[58%] w-full min-w-0 max-w-full shrink-0 overflow-x-hidden overflow-y-auto px-3 pb-2">
      {planning ? (
        <div className="qads-sheet rounded-2xl p-4">
          <div className="mb-2 flex items-center justify-between gap-2"><div><p className="text-sm font-semibold">{t.selectStops}</p><p className="text-xs tabular-nums text-muted">{routeDealers.length} {t.stops}{routeDealers.length ? ` · ${t.routeTotal} ${formatDistance(routeMeters)}` : ""}</p></div><button type="button" className="min-h-10 px-2 text-xs font-medium text-muted" onClick={() => setRouteIds([])}>{t.clearRoute}</button></div>
          <ol className="max-h-36 space-y-1 overflow-auto">{routeDealers.map((d, i) => { const prev = i === 0 ? origin : routeDealers[i - 1]; return <li key={d.id} className="flex items-center justify-between gap-2 text-sm"><span className="flex min-w-0 items-center gap-2"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-fg">{i + 1}</span><span className="min-w-0 truncate">{lang === "ar" && d.nameAr ? d.nameAr : d.nameEn}</span></span><span className="shrink-0 text-xs tabular-nums text-muted">{formatDistance(haversineM(prev, d))}</span></li>; })}</ol>
          <Button className="mt-3 w-full" variant="secondary" onClick={() => setPlanning(false)}>{t.donePlanning}</Button>
        </div>
      ) : null}
      {nearMe && !planning ? <ListSheet title={t.nearest} hint={gpsError ? t.usingCenter : undefined} onClose={() => setNearMe(false)}>{nearest.map((d) => <DealerRow key={d.id} dealer={d} lang={lang} dual={dualIds.has(d.id)} meta={formatDistance(haversineM(origin, d))} subtitle={[d.flags.sdId, dualIds.has(d.id) ? t.bothMarkets : null, STATUS_LABEL[lang][d.status]].filter(Boolean).join(" · ")} onClick={() => pickDealer(d.id)} />)}</ListSheet> : null}
      {cluster && !planning && !nearMe ? <ListSheet title={t.clusterHere} hint={`${cluster.length}`} onClose={() => setCluster(null)}>{[...cluster].sort((a, b) => haversineM(origin, a) - haversineM(origin, b)).map((d) => <DealerRow key={d.id} dealer={d} lang={lang} dual={dualIds.has(d.id)} meta={formatDistance(haversineM(origin, d))} subtitle={[d.flags.sdId, dualIds.has(d.id) ? t.bothMarkets : null, STATUS_LABEL[lang][d.status]].filter(Boolean).join(" · ")} onClick={() => pickDealer(d.id)} />)}</ListSheet> : null}
      {adding ? (
        <div className="qads-sheet qads-add overflow-y-auto rounded-2xl p-3">
          <div className="mb-2 flex items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold tracking-tight">{t.addDealer}</p>
              <p className="text-xs text-muted">{draftId ? t.savedLot : t.addDealerHint}</p>
            </div>
            <button type="button" onClick={closeAdd} className="grid size-10 shrink-0 place-items-center" aria-label={t.cancel}><X className="size-4" /></button>
          </div>
          <Input
            autoFocus
            value={newName}
            onChange={(e) => { nameRef.current = e.target.value; setNewName(e.target.value); }}
            onBlur={() => void saveDraft()}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); } }}
            placeholder={t.name}
            enterKeyHint="done"
          />
          <p className="mt-2 text-xs text-muted">
            {locBusy ? t.fetchingGps : pinPoint ? `${pinPoint.lat.toFixed(5)}, ${pinPoint.lng.toFixed(5)}${gps && !draftAt ? ` · ${Math.round(gps.accuracy)} m` : ""}` : t.dropPin}
          </p>
          {streetNearby && streetPick !== streetNearby ? (
            <button type="button" onClick={() => acceptStreet(streetNearby)} className="mt-2 flex min-h-11 w-full items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 text-start">
              <span className="min-w-0"><span className="block text-xs text-muted">{t.streetHint}</span><span className="block truncate text-sm font-semibold">{streetNearby}</span></span>
            </button>
          ) : streetPick ? <p className="mt-2 text-xs font-medium text-fg">{streetPick}</p> : null}
          <div className="mt-2">
            <p className="text-xs font-semibold text-muted">
              {nearby.hits.length ? (nearby.mode === "name" ? t.assistName : t.assistGap) : t.assistNone}
              {nearby.hits.length ? ` · ${nearby.radius} m` : ""}
            </p>
            {nearby.hits.map(({ row, meters }) => (
              <button key={row.id} type="button" onClick={() => pickDealer(row.id)} className="flex min-h-11 w-full items-center justify-between gap-2 text-start">
                <span className="min-w-0 truncate text-sm">{lang === "ar" && row.nameAr ? row.nameAr : row.nameEn}</span>
                <span className="shrink-0 text-xs tabular-nums text-muted">{formatDistance(meters)}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
      </div>
      ) : null}
      {editId ? (
        <form
          className="qads-edit absolute inset-0 z-50 flex flex-col bg-bg"
          onSubmit={(event) => {
            event.preventDefault();
            void saveEdit();
          }}
        >
          <div className="flex shrink-0 items-center gap-2 border-b border-border px-2 py-1.5">
            <button type="button" onClick={closeEdit} className="min-h-11 shrink-0 rounded-xl px-2.5 text-sm font-semibold text-muted">{t.cancel}</button>
            <p className="min-w-0 flex-1 truncate text-center text-sm font-semibold">{lang === "ar" ? "تعديل المعرض" : "Edit showroom"}</p>
            <button type="submit" disabled={editSaving} className="min-h-11 shrink-0 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-fg disabled:opacity-60">
              {editSaving ? (lang === "ar" ? "يحفظ…" : "Saving…") : t.save}
            </button>
          </div>
          {editError ? <p className="shrink-0 px-3 pt-2 text-xs font-medium text-danger">{editError}</p> : null}
          <div className="flex shrink-0 gap-1 px-3 py-2">
            {([
              ["notes", lang === "ar" ? "ملاحظات" : "Notes"],
              ["details", lang === "ar" ? "البيانات" : "Details"],
              ["place", lang === "ar" ? "الموقع" : "Location"],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setEditTab(id)}
                className={cn("min-h-10 flex-1 rounded-xl px-2 text-sm font-semibold", editTab === id ? "bg-primary text-primary-fg" : "bg-surface-2 text-muted")}
              >
                {label}
              </button>
            ))}
          </div>
          {editTab === "notes" ? (
            <textarea
              key={editId}
              className="min-h-0 w-full flex-1 resize-none bg-surface-2 px-3 py-3 text-base leading-6 outline-none"
              value={editDraft.notes}
              onChange={(event) => setEditDraft((draft) => applyNoteText(event.target.value, draft))}
              aria-label={lang === "ar" ? "ملاحظات" : "Notes"}
              autoCapitalize="sentences"
              spellCheck={false}
            />
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4">
              {editTab === "details" ? (
                <div className="grid grid-cols-2 gap-2">
                  <input className="min-h-11 rounded-xl bg-surface-2 px-3 text-base" value={editDraft.nameEn} onChange={(event) => setEditDraft((draft) => ({ ...draft, nameEn: event.target.value }))} placeholder={t.name} aria-label={t.name} />
                  <input className="min-h-11 rounded-xl bg-surface-2 px-3 text-base" dir="rtl" value={editDraft.nameAr} onChange={(event) => setEditDraft((draft) => ({ ...draft, nameAr: event.target.value }))} placeholder={lang === "ar" ? "الاسم العربي" : "Arabic name"} aria-label={lang === "ar" ? "الاسم العربي" : "Arabic name"} />
                  <input className="min-h-11 rounded-xl bg-surface-2 px-3 text-base" value={editDraft.phone} onChange={(event) => setEditDraft((draft) => ({ ...draft, phone: event.target.value }))} placeholder={t.phone} aria-label={t.phone} inputMode="tel" />
                  <input className="min-h-11 rounded-xl bg-surface-2 px-3 text-base" value={editDraft.street} onChange={(event) => setEditDraft((draft) => ({ ...draft, street: event.target.value }))} placeholder={lang === "ar" ? "الشارع" : "Street"} aria-label={lang === "ar" ? "الشارع" : "Street"} />
                  <input className="min-h-11 rounded-xl bg-surface-2 px-3 text-base" value={editDraft.inventory} onChange={(event) => setEditDraft((draft) => ({ ...draft, inventory: event.target.value }))} placeholder={lang === "ar" ? "المخزون" : "Inventory"} aria-label={lang === "ar" ? "المخزون" : "Inventory"} inputMode="numeric" />
                  <input className="min-h-11 rounded-xl bg-surface-2 px-3 text-base" value={editDraft.size} onChange={(event) => setEditDraft((draft) => ({ ...draft, size: event.target.value }))} placeholder={lang === "ar" ? "المساحة م٢" : "Size m²"} aria-label={lang === "ar" ? "المساحة" : "Size"} inputMode="decimal" />
                  <input className="col-span-2 min-h-11 rounded-xl bg-surface-2 px-3 text-base" value={editDraft.price} onChange={(event) => setEditDraft((draft) => ({ ...draft, price: event.target.value }))} placeholder={lang === "ar" ? "متوسط السعر" : "Avg price SAR"} aria-label={lang === "ar" ? "متوسط السعر" : "Avg price"} inputMode="numeric" />
                  <select className="col-span-2 min-h-11 rounded-xl bg-surface-2 px-3 text-base" value={editDraft.status} onChange={(event) => setEditDraft((draft) => ({ ...draft, status: event.target.value as VisitStatus }))} aria-label={t.status}>
                    {VISIT_STATUSES.map((status) => (
                      <option key={status} value={status}>{STATUS_LABEL[lang][status] ?? status}</option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <input className="min-h-11 rounded-xl bg-surface-2 px-3 text-base" value={editDraft.lat} onChange={(event) => setEditDraft((draft) => ({ ...draft, lat: event.target.value }))} placeholder={lang === "ar" ? "خط العرض" : "Latitude"} aria-label={lang === "ar" ? "خط العرض" : "Latitude"} inputMode="decimal" />
                  <input className="min-h-11 rounded-xl bg-surface-2 px-3 text-base" value={editDraft.lng} onChange={(event) => setEditDraft((draft) => ({ ...draft, lng: event.target.value }))} placeholder={lang === "ar" ? "خط الطول" : "Longitude"} aria-label={lang === "ar" ? "خط الطول" : "Longitude"} inputMode="decimal" />
                </div>
              )}
            </div>
          )}
        </form>
      ) : null}
      {aiAdding ? <AiSurveySheet mode="new" dealershipId={null} onClose={() => setAiAdding(false)} onSaved={(id) => { setAiAdding(false); void navigate({ to: "/survey/$id", params: { id } }); }} /> : null}
    </div>
  );
}

function NextDeskBar(props: {
  lang: "en" | "ar";
  done: number;
  total: number;
  pct: number;
  label: string;
  next: Dealership | null;
  distance: string;
  bearing: number;
  heading: number | null;
  needsCompass: boolean;
  onCompass: () => void;
  onOpen: () => void;
  onSearch: () => void;
  searchLabel: string;
}) {
  const { lang, done, total, pct, label, next, distance, bearing, heading, needsCompass, onCompass, onOpen, onSearch, searchLabel } = props;
  const r = 15;
  const c = 2 * Math.PI * r;
  const rotate = heading == null ? bearing : bearing - heading;
  return (
    <div className="qads-hud absolute inset-x-3 bottom-2 z-10 flex items-center gap-2 rounded-2xl p-1.5 lg:inset-x-auto lg:end-4 lg:bottom-4 lg:w-[26rem]">
      <div className="relative grid size-11 shrink-0 place-items-center" title={`${done} / ${total}`}>
        <svg viewBox="0 0 36 36" className="absolute inset-0 size-full -rotate-90">
          <circle cx="18" cy="18" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="3.5" />
          <circle cx="18" cy="18" r={r} fill="none" stroke="var(--primary)" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} style={{ transition: "stroke-dashoffset 600ms var(--ease-out)" }} />
        </svg>
        <span className="text-[10px] font-bold tabular-nums">{pct}%</span>
      </div>
      {next ? (
        <button type="button" onClick={onOpen} className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl bg-primary px-2.5 text-start text-primary-fg shadow-[0_6px_16px_-8px_rgba(0,0,0,0.5)]">
          <span className="min-w-0 flex-1">
            <span className="block text-[10px] font-semibold uppercase leading-tight tracking-wide opacity-75">{label} · <span className="tabular-nums">{done}/{total}</span></span>
            <span className="block truncate text-sm font-semibold leading-tight">{lang === "ar" && next.nameAr ? next.nameAr : next.nameEn}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1 text-xs font-semibold tabular-nums">
            <span
              role={needsCompass ? "button" : undefined}
              onClick={needsCompass ? (e) => { e.stopPropagation(); onCompass(); } : undefined}
              className="grid size-7 place-items-center rounded-full bg-primary-fg/15"
              aria-label={heading == null ? "North-up direction" : "Live compass"}
            >
              <Navigation className="qads-compass size-3.5 fill-current" style={{ transform: `rotate(${rotate - 45}deg)` }} />
            </span>
            {distance}
          </span>
          <ChevronRight className="size-4 shrink-0 opacity-70 rtl:rotate-180" />
        </button>
      ) : (
        <p className="flex-1 px-2 text-sm font-medium text-muted tabular-nums">{done} / {total}</p>
      )}
      <button type="button" onClick={onSearch} className="grid size-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-surface-2 lg:hidden" aria-label={searchLabel}>
        <CommandIcon className="size-4" />
      </button>
    </div>
  );
}
