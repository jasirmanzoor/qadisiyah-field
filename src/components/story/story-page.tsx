import { Link } from "@tanstack/react-router";
import { ArrowDown } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { haptic } from "@/lib/haptics";
import type { Dealership } from "@/lib/types";
import { cn, formatNumber, formatSar } from "@/lib/utils";
import { displaySurvey } from "@/components/map/map-notes";
import { surveyFor, useField } from "@/stores/field";
import { usePrefs } from "@/stores/prefs";
import type { ParticleField, View } from "./particles";
import { SCROLL_PHOTOS, TUNNEL_PHOTOS } from "./photos";
import { clamp01, prefersReducedMotion, ScrollerContext, span, useScroller, useSectionProgress, useVisibleLoop } from "./scroll";
import { SectionMorph } from "./section-morph";
import { STORY } from "./story-copy";
import type { Tunnel } from "./tunnel";

type Copy = (typeof STORY)["en"] | (typeof STORY)["ar"];
const NIGHT = "var(--story-night)";
const PAPER = "var(--story-paper)";
const ON_PAPER = { background: PAPER, color: "var(--story-ink)", "--story-dim": "var(--story-ink-dim)" } as React.CSSProperties;

export function StoryPage() {
  const lang = usePrefs((s) => s.lang);
  const t = STORY[lang === "ar" ? "ar" : "en"];
  const scroller = useRef<HTMLDivElement>(null);
  return (
    <ScrollerContext.Provider value={scroller}>
      <div ref={scroller} className="story min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain" tabIndex={-1}>
        <Opening t={t} />
        <SectionMorph from={NIGHT} to={PAPER} />
        <CensusIntro t={t} />
        <PhotoScroller t={t} />
        <PhotoTunnel t={t} />
        <SectionMorph from={PAPER} to={NIGHT} />
        <Sorted t={t} />
        <Tiles t={t} />
        <Ending t={t} />
      </div>
    </ScrollerContext.Provider>
  );
}

function Chapter({ n, t, className }: { n: number; t: Copy; className?: string }) {
  return (
    <p className={cn("story-chapter", className)}>
      <span className="tabular-nums">{String(n).padStart(2, "0")}</span> {t.chapters[n - 1]}
    </p>
  );
}

const mixView = (a: View, b: View, k: number): View => ({
  eye: a.eye.map((v, i) => v + (b.eye[i]! - v) * k) as View["eye"],
  at: a.at.map((v, i) => v + (b.at[i]! - v) * k) as View["at"],
});

/** Mounts the particle field on a canvas and keeps it sized. `null` until ready, `failed` without WebGL. */
function useParticles(canvas: React.RefObject<HTMLCanvasElement | null>) {
  const field = useRef<ParticleField | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let live = true;
    let ro: ResizeObserver | null = null;
    void import("./particles")
      .then((m) => m.createParticles(el))
      .then((f) => {
        if (!live) return f.dispose();
        field.current = f;
        const fit = () => f.resize(el.clientWidth, el.clientHeight);
        fit();
        ro = new ResizeObserver(fit);
        ro.observe(el);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
      ro?.disconnect();
      field.current?.dispose();
      field.current = null;
    };
  }, [canvas]);
  return { field, failed };
}

/** Chapters 1 and 2: the orb, and the city it opens into. */
function Opening({ t }: { t: Copy }) {
  const section = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const one = useRef<HTMLDivElement>(null);
  const two = useRef<HTMLDivElement>(null);
  const tagQ = useRef<HTMLDivElement>(null);
  const tagS = useRef<HTMLDivElement>(null);
  const { field, failed } = useParticles(canvas);
  const p = useRef(0);
  const shown = useRef(0);
  const calm = useRef(false);
  useEffect(() => {
    calm.current = prefersReducedMotion();
  }, []);

  useSectionProgress(section, (v) => {
    p.current = v;
  });

  useVisibleLoop(section, (now, dt) => {
    // Follow the scroll with a little weight, so a wheel notch reads as a push.
    shown.current += (p.current - shown.current) * (calm.current ? 1 : 1 - Math.exp(-dt * 9));
    const v = shown.current;
    const el = canvas.current;
    const narrow = el ? el.clientWidth < el.clientHeight : false;
    const rtl = document.documentElement.dir === "rtl" ? -1 : 1;
    const orb: View = narrow ? { eye: [0, 14, 56], at: [0, -0.5, 0] } : { eye: [-4 * rtl, 20, 45], at: [-14 * rtl, 14, 0] };
    const rise: View = { eye: [0, 40, 50], at: [0, 4, 0] };
    const map: View = narrow ? { eye: [0, 80, 34], at: [0, 0, -15] } : { eye: [-9 * rtl, 52, 45], at: [-15 * rtl, 0, 4] };
    const view = mixView(mixView(orb, rise, span(v, 0.1, 0.45)), map, span(v, 0.35, 0.75));
    const open = span(v, 0.16, 0.7);
    field.current?.draw({ time: now, city: open, sort: 0, view, idle: calm.current ? 0 : 1 });
    if (one.current) {
      const out = span(v, 0.08, 0.24);
      one.current.style.opacity = String(1 - out);
      one.current.style.transform = `translateY(${-out * 48}px)`;
      one.current.style.visibility = out >= 1 ? "hidden" : "visible";
    }
    if (two.current) {
      const enter = span(v, 0.5, 0.66);
      two.current.style.opacity = String(enter);
      two.current.style.transform = `translateY(${(1 - enter) * 32}px)`;
    }
    const place = (node: HTMLDivElement | null, x: number, z: number, from: number) => {
      const at = field.current?.project(x, 0.4, z);
      if (!node || !at) return;
      node.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
      node.style.opacity = String(at.front ? span(v, from, from + 0.1) : 0);
    };
    place(tagQ.current, 7.25, -10.02, 0.7);
    place(tagS.current, -6.8, 20.81, 0.76);
  });

  return (
    <section ref={section} className="relative h-[430vh]" style={{ background: NIGHT }}>
      <div className="story-stage sticky top-0 overflow-hidden">
        <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full" />
        {failed ? <img src="/story/photos/s-uruba.jpg" alt="" className="absolute inset-0 size-full object-cover opacity-30" /> : null}
        <div ref={one} className="story-copy absolute inset-x-0 bottom-0 md:inset-y-0 md:flex md:flex-col md:justify-center">
          <Chapter n={1} t={t} />
          <h1 className="story-display mt-4 max-w-[12ch]">{t.h1}</h1>
          <p className="story-lede mt-5 max-w-[38ch]">{t.h1Sub}</p>
          <p className="mt-8 flex items-center gap-2 text-sm font-medium text-(--story-dim)">
            <ArrowDown className="size-4" aria-hidden="true" /> {t.scroll}
          </p>
        </div>
        <div ref={two} className="story-copy absolute inset-x-0 top-0 opacity-0 md:inset-y-0 md:flex md:flex-col md:justify-center">
          <Chapter n={2} t={t} />
          <h2 className="story-title mt-4 max-w-[12ch]">{t.cityTitle}</h2>
          <p className="story-lede mt-4 max-w-[34ch]">{t.citySub}</p>
        </div>
        <Tag innerRef={tagQ} name={t.q} sub={t.qSub} />
        <Tag innerRef={tagS} name={t.s} sub={t.sSub} />
      </div>
    </section>
  );
}

function Tag({ innerRef, name, sub }: { innerRef: React.RefObject<HTMLDivElement | null>; name: string; sub: string }) {
  return (
    <div ref={innerRef} dir="ltr" className="pointer-events-none absolute top-0 left-0 opacity-0">
      <span className="absolute -top-1.5 -left-1.5 size-3 rounded-full bg-(--story-pale) ring-4 ring-(--story-blue)" />
      <span className="absolute bottom-0 left-0 h-14 w-px bg-(--story-pale)" />
      <div className="absolute bottom-14 left-0 w-max max-w-44 -translate-x-1/2 bg-(--story-night)/85 px-3 py-2 md:max-w-none md:translate-x-0" dir="auto">
        <p className="text-base font-semibold text-(--story-pale)">{name}</p>
        <p className="text-sm text-(--story-dim)">{sub}</p>
      </div>
    </div>
  );
}

function CensusIntro({ t }: { t: Copy }) {
  return (
    <section className="px-5 pt-10 pb-20 md:px-14 md:pt-16 md:pb-28" style={ON_PAPER}>
      <Chapter n={3} t={t} />
      <h2 className="story-title mt-4 max-w-[14ch]">{t.censusTitle}</h2>
      <p className="story-lede mt-4 max-w-[40ch]">{t.censusSub}</p>
    </section>
  );
}

/** One photograph per screen of scroll, with a dock to jump between them. */
function PhotoScroller({ t }: { t: Copy }) {
  const lang = usePrefs((s) => s.lang);
  const snapshot = useField((s) => s.snapshot);
  const scroller = useScroller();
  const section = useRef<HTMLElement>(null);
  const frames = useRef<(HTMLImageElement | null)[]>([]);
  const [active, setActive] = useState(0);
  const n = SCROLL_PHOTOS.length;

  const byId = useMemo(() => {
    const m = new Map<string, Dealership>();
    for (const d of snapshot.dealerships) if (d.flags.sdId) m.set(d.flags.sdId, d);
    return m;
  }, [snapshot.dealerships]);

  useSectionProgress(section, (p) => {
    const at = p * n;
    const i = Math.min(n - 1, Math.floor(at));
    setActive(i);
    frames.current.forEach((img, k) => {
      if (!img) return;
      // Each frame pushes in slowly while it is the one on screen.
      img.style.transform = `scale(${(1.02 + clamp01((at - k + 0.4) / 1.4) * 0.1).toFixed(4)})`;
    });
  });

  const jump = (i: number) => {
    const root = scroller.current;
    const el = section.current;
    if (!root || !el) return;
    haptic();
    const run = el.offsetHeight - root.clientHeight;
    root.scrollTo({ top: el.offsetTop + ((i + 0.35) / n) * run, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  };

  const shot = SCROLL_PHOTOS[active]!;
  const dealer = byId.get(shot.id);
  const survey = dealer ? displaySurvey(dealer, surveyFor(snapshot, dealer.id)?.payload) : undefined;
  const name = dealer ? (lang === "ar" ? dealer.nameAr || dealer.nameEn : dealer.nameEn || dealer.nameAr) : shot.id;

  return (
    <section ref={section} className="relative" style={{ height: `${n * 90 + 100}vh`, background: NIGHT }}>
      <div className="story-stage sticky top-0 overflow-hidden">
        {SCROLL_PHOTOS.map((photo, i) => (
          <div key={photo.file} className="absolute inset-0 overflow-hidden transition-opacity duration-500" style={{ opacity: i === active ? 1 : 0 }}>
            <img
              ref={(el) => {
                frames.current[i] = el;
              }}
              src={`/story/photos/${photo.file}.jpg`}
              alt={i === active ? name : ""}
              loading={i < 2 ? "eager" : "lazy"}
              className="size-full object-cover object-[50%_72%] will-change-transform"
            />
          </div>
        ))}
        <div className="story-scrim absolute inset-0" />
        <div className="absolute inset-x-0 bottom-0 flex flex-col gap-5 p-5 md:flex-row md:items-end md:justify-between md:p-14">
          <div key={shot.file} className="story-rise min-w-0">
            <h3 className="story-title max-w-[16ch] text-(--story-pale)">{name}</h3>
            <p className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-base text-(--story-pale)">
              {survey?.inventoryUnits != null ? (
                <span>
                  <strong className="font-semibold tabular-nums">{formatNumber(survey.inventoryUnits)}</strong> {t.cars}
                </span>
              ) : null}
              {survey?.avgSellingPriceSar != null ? (
                <span>
                  <strong className="font-semibold tabular-nums">{formatSar(survey.avgSellingPriceSar)}</strong> {t.price}
                </span>
              ) : null}
            </p>
          </div>
          <div className="relative flex shrink-0 gap-1.5" dir="ltr">
            {SCROLL_PHOTOS.map((photo, i) => (
              <button
                key={photo.file}
                type="button"
                onClick={() => jump(i)}
                aria-label={`${i + 1} / ${n}`}
                aria-current={i === active}
                className="h-11 min-w-0 flex-1 overflow-hidden rounded-md outline-offset-2 focus-visible:outline-2 focus-visible:outline-(--story-pale) md:h-12 md:w-18 md:flex-none"
              >
                <img src={`/story/thumbs/${photo.file}.jpg`} alt="" loading="lazy" className={cn("size-full object-cover transition-opacity duration-200", i === active ? "opacity-100" : "opacity-55")} />
              </button>
            ))}
            <span aria-hidden="true" className="story-dock pointer-events-none absolute top-0 bottom-0 left-0 rounded-md" style={{ width: `calc((100% - ${(n - 1) * 0.375}rem) / ${n})`, transform: `translateX(calc(${active} * (100% + 0.375rem)))` }} />
          </div>
        </div>
      </div>
    </section>
  );
}

function PhotoTunnel({ t }: { t: Copy }) {
  const section = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const tunnel = useRef<Tunnel | null>(null);
  const s = useRef({ p: 0, shown: 0, drift: 0, x: 0, y: 0, tx: 0, ty: 0, calm: false });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let live = true;
    let ro: ResizeObserver | null = null;
    s.current.calm = prefersReducedMotion();
    void import("./tunnel")
      .then((m) => {
        if (!live) return;
        const bg = getComputedStyle(el).getPropertyValue("--story-paper").trim();
        const tun = m.createTunnel(el, TUNNEL_PHOTOS.map((f) => `/story/thumbs/${f}.jpg`), bg);
        tunnel.current = tun;
        const fit = () => tun.resize(el.clientWidth, el.clientHeight);
        fit();
        ro = new ResizeObserver(fit);
        ro.observe(el);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
      ro?.disconnect();
      tunnel.current?.dispose();
      tunnel.current = null;
    };
  }, []);

  useSectionProgress(section, (p) => {
    s.current.p = p;
  });
  useVisibleLoop(section, (_now, dt) => {
    const st = s.current;
    const k = st.calm ? 1 : 1 - Math.exp(-dt * 7);
    st.shown += (st.p - st.shown) * k;
    st.x += (st.tx - st.x) * k * 0.5;
    st.y += (st.ty - st.y) * k * 0.5;
    if (!st.calm) st.drift += dt * 0.9;
    tunnel.current?.draw(st.shown * 78 + st.drift, st.x, st.y);
  });

  return (
    <section
      ref={section}
      className="relative h-[320vh]"
      style={ON_PAPER}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse" || s.current.calm) return;
        const r = e.currentTarget.firstElementChild!.getBoundingClientRect();
        s.current.tx = ((e.clientX - r.left) / r.width) * 2 - 1;
        s.current.ty = ((e.clientY - r.top) / r.height) * 2 - 1;
      }}
    >
      <div className="story-stage sticky top-0 grid place-items-center overflow-hidden">
        <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full" />
        {failed ? <img src="/story/photos/s-wafi.jpg" alt="" className="absolute inset-0 size-full object-cover opacity-25" /> : null}
        <div className="story-clearing relative px-10 py-8 text-center">
          <h2 className="story-title mx-auto max-w-[11ch]">{t.tunnelTitle}</h2>
          <p className="story-lede mt-3">{t.tunnelSub}</p>
        </div>
      </div>
    </section>
  );
}

/** Chapter 4: the city's particles sort into one disc per district. */
function Sorted({ t }: { t: Copy }) {
  const section = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const qRef = useRef<HTMLDivElement>(null);
  const sRef = useRef<HTMLDivElement>(null);
  const { field } = useParticles(canvas);
  const p = useRef(0);
  const shown = useRef(0);
  const calm = useRef(false);
  useEffect(() => {
    calm.current = prefersReducedMotion();
  }, []);
  useSectionProgress(section, (v) => {
    p.current = v;
  });
  useVisibleLoop(section, (now, dt) => {
    shown.current += (p.current - shown.current) * (calm.current ? 1 : 1 - Math.exp(-dt * 9));
    const v = shown.current;
    const el = canvas.current;
    const narrow = el ? el.clientWidth < el.clientHeight : false;
    const from: View = { eye: [0, 52, 40], at: [0, 0, 2] };
    const to: View = narrow ? { eye: [1.5, 62, 24], at: [1.5, 0, -1] } : { eye: [1.5, 48, 33], at: [1.5, 0, 0.5] };
    field.current?.draw({ time: now, city: 1, sort: span(v, 0.12, 0.72), view: mixView(from, to, span(v, 0.1, 0.8)), idle: calm.current ? 0 : 1 });
    if (copy.current) copy.current.style.opacity = String(span(v, 0.02, 0.16));
    const place = (node: HTMLDivElement | null, x: number, r: number) => {
      const at = field.current?.project(x, 0, r + 1.2);
      if (!node || !at) return;
      node.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translateX(-50%)`;
      node.style.opacity = String(span(v, 0.62, 0.78));
    };
    place(qRef.current, -9, 11.98);
    place(sRef.current, 14.5, 8.72);
  });
  const label = "pointer-events-none absolute top-0 left-0 w-max text-center opacity-0";
  return (
    <section ref={section} className="relative h-[300vh]" style={{ background: NIGHT }}>
      <div className="story-stage sticky top-0 overflow-hidden">
        <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full" />
        <div ref={copy} className="absolute inset-x-0 top-0 p-5 pt-8 md:p-14 md:pt-10">
          <Chapter n={4} t={t} />
          <h2 className="story-title mt-3 max-w-[16ch]">{t.sortTitle}</h2>
        </div>
        <div dir="ltr">
          <div ref={qRef} className={label}>
            <p className="story-figure">20,831</p>
            <p className="text-sm text-(--story-dim) md:text-base" dir="auto">{t.sortQ}</p>
          </div>
          <div ref={sRef} className={label}>
            <p className="story-figure">11,038</p>
            <p className="text-sm text-(--story-dim) md:text-base" dir="auto">{t.sortS}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

const WALL: ({ stat: number } | { photo: string })[] = [
  { stat: 0 }, { photo: "n-rolls" }, { stat: 1 },
  { photo: "s-qahtani" }, { stat: 2 }, { photo: "n-rc-mercedes" },
  { stat: 3 }, { photo: "s-odaini" }, { stat: 4 },
  { photo: "n-gclass-front" }, { stat: 5 }, { photo: "s-imtiyaz" },
];

/** Findings and photographs on one wall that bows away from the reader at its edges. */
function Tiles({ t }: { t: Copy }) {
  const wall = useRef<HTMLDivElement>(null);
  const scroller = useScroller();
  const calm = useRef(false);
  useEffect(() => {
    calm.current = prefersReducedMotion();
  }, []);
  useVisibleLoop(wall, () => {
    const root = scroller.current;
    const el = wall.current;
    if (!root || !el || calm.current) return;
    const mid = root.getBoundingClientRect().top + root.clientHeight / 2;
    const top = el.getBoundingClientRect().top;
    for (const child of Array.from(el.children) as HTMLElement[]) {
      const y = (top + child.offsetTop + child.offsetHeight / 2 - mid) / root.clientHeight;
      const x = (child.offsetLeft + child.offsetWidth / 2 - el.offsetWidth / 2) / el.offsetWidth;
      const r = Math.min(1.1, Math.hypot(x * 0.7, y));
      // Fisheye falloff: flat in the middle, folding back quickly past the edge.
      const k = 1 - (r > 0.001 ? Math.atan(r * 1.25) / (r * 1.25) : 1);
      child.style.transform = `perspective(1100px) translate3d(0, 0, ${(-k * 520).toFixed(1)}px) rotateX(${(y * -26 * k * 2).toFixed(2)}deg) rotateY(${(x * 22 * k * 2).toFixed(2)}deg)`;
    }
  });
  return (
    <section className="px-5 pt-16 pb-24 md:px-14 md:pt-24" style={{ background: NIGHT }}>
      <h2 className="story-title max-w-[14ch]">{t.tilesTitle}</h2>
      <p className="story-lede mt-3">{t.source}</p>
      <div ref={wall} className="relative mt-10 grid grid-cols-2 gap-3 md:mt-14 md:grid-cols-3 md:gap-4">
        {WALL.map((cell, i) => {
          if ("photo" in cell) {
            return <img key={i} src={`/story/thumbs/${cell.photo}.jpg`} alt="" loading="lazy" className="aspect-square size-full rounded-xl object-cover md:aspect-[4/3]" />;
          }
          const tile = t.tiles[cell.stat]!;
          return (
            <div key={i} className="flex aspect-square min-w-0 flex-col justify-between rounded-xl bg-(--story-deep) p-4 md:aspect-[4/3] md:p-6">
              <p className="story-figure">{tile.n}</p>
              <p className="text-sm text-(--story-dim) md:text-base">{tile.t}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Ending({ t }: { t: Copy }) {
  const quiet = "inline-flex min-h-12 items-center rounded-full px-5 font-semibold text-(--story-pale) ring-1 ring-(--story-line) transition-colors hover:bg-(--story-deep)";
  return (
    <section className="px-5 pt-10 pb-28 md:px-14" style={{ background: NIGHT }}>
      <h2 className="story-display max-w-[12ch]">{t.endTitle}</h2>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link to="/tour" className="inline-flex min-h-12 items-center rounded-full bg-(--story-pale) px-6 font-semibold text-(--story-night) transition-transform active:scale-[0.97]">
          {t.tour}
        </Link>
        <Link to="/field" className={quiet}>{t.map}</Link>
        <Link to="/dashboard" className={quiet}>{t.dash}</Link>
      </div>
    </section>
  );
}
