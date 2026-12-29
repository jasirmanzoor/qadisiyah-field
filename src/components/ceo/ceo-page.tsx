import { useMemo, useState } from "react";
import { Download, FileText, Presentation, X } from "lucide-react";
import { displaySurvey } from "@/components/map/map-notes";
import { completenessPct } from "@/lib/completeness";
import { csvEscape, downloadBlob } from "@/lib/export";
import { MARKET_META, dealersInMarket } from "@/lib/markets";
import type { MarketId } from "@/lib/types";
import { cn, formatNumber, formatSarCompact } from "@/lib/utils";
import { surveyFor, useField } from "@/stores/field";
import { usePrefs } from "@/stores/prefs";

type Scope = MarketId | "both";

const SCOPES: { id: Scope; en: string; ar: string }[] = [
  { id: "both", en: "Both markets", ar: "السوقان" },
  { id: "qadisiyah", en: MARKET_META.qadisiyah.labelEn, ar: MARKET_META.qadisiyah.labelAr },
  { id: "shifa", en: MARKET_META.shifa.labelEn, ar: MARKET_META.shifa.labelAr },
];

const COPY = {
  en: {
    title: "CEO brief",
    sub: "One page for leadership, built from the walked roster.",
    scope: "Market",
    slides: "Present",
    exitSlides: "Exit",
    pdf: "Print / PDF",
    csv: "Export CSV",
    showrooms: "Showrooms",
    stock: "Cars counted",
    stockOn: (n: number) => `on ${n} lots`,
    value: "Est. inventory value",
    valueOn: (n: number) => `stock × ASP on ${n} lots`,
    finance: "Finance on record",
    financeOf: (n: number, of: number) => `${n} of ${of} desks`,
    brands: "Brand share",
    brandsNone: "No lot has named its brands yet.",
    brandsNote: "Counts only lots that named brands. Gaps are unsurveyed desks, not zero stock.",
    gaps: "Opportunities and data gaps",
    gapFinance: (n: number, of: number) =>
      `Finance is recorded on ${n} of ${of} desks. The rest cannot be treated as unwilling — the field was not taken.`,
    gapValue: "Estimated value uses only lots with both stock and ASP. Do not scale it to the full market.",
    gapComplete: (pct: number) =>
      `Average record completeness is ${pct}%. Deep-dive visits raise every figure on this page.`,
    basis: (n: number, pct: number) => `Based on ${n} showrooms · ${pct}% complete on average · values are estimates.`,
    lots: "lots",
  },
  ar: {
    title: "ملخص الرئيس التنفيذي",
    sub: "صفحة واحدة للإدارة من القائمة الميدانية.",
    scope: "السوق",
    slides: "عرض",
    exitSlides: "خروج",
    pdf: "طباعة / PDF",
    csv: "تصدير CSV",
    showrooms: "المعارض",
    stock: "السيارات المعدودة",
    stockOn: (n: number) => `في ${n} معرض`,
    value: "قيمة المخزون التقديرية",
    valueOn: (n: number) => `المخزون × متوسط السعر في ${n} معرض`,
    finance: "التمويل المسجل",
    financeOf: (n: number, of: number) => `${n} من ${of} مكتب`,
    brands: "حصة العلامات",
    brandsNone: "لم يذكر أي معرض علاماته بعد.",
    brandsNote: "يشمل فقط المعارض التي ذكرت العلامات. الفجوات مكاتب لم تُمسح، لا مخزون صفري.",
    gaps: "الفرص وفجوات البيانات",
    gapFinance: (n: number, of: number) =>
      `التمويل مسجل في ${n} من ${of} مكتب. لا يُعتبر الباقي رافضاً — لم يُسأل الحقل.`,
    gapValue: "القيمة التقديرية تشمل فقط المعارض التي لديها مخزون وسعر. لا تعمّمها على السوق كله.",
    gapComplete: (pct: number) => `متوسط اكتمال السجلات ${pct}٪. الزيارات المعمقة ترفع كل رقم هنا.`,
    basis: (n: number, pct: number) => `مبني على ${n} معرض · اكتمال ${pct}٪ في المتوسط · القيم تقديرية.`,
    lots: "معرض",
  },
} as const;

function brandList(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((b) => String(b).trim()).filter(Boolean);
  if (typeof raw === "string") return raw.split(/[,،·/]+/).map((b) => b.trim()).filter(Boolean);
  return [];
}

const pill =
  "inline-flex min-h-10 items-center gap-1.5 rounded-full bg-surface px-3 text-xs font-semibold shadow-[var(--shadow-border)]";

export function CeoPage() {
  const snapshot = useField((s) => s.snapshot);
  const { lang } = usePrefs();
  const t = COPY[lang];
  const [scope, setScope] = useState<Scope>("both");
  const [slides, setSlides] = useState(false);

  const rows = useMemo(() => {
    const markets: MarketId[] = scope === "both" ? ["qadisiyah", "shifa"] : [scope];
    return markets.flatMap((m) =>
      dealersInMarket(snapshot.dealerships, m).map((d) => ({
        d,
        m,
        s: displaySurvey(d, surveyFor(snapshot, d.id)?.payload),
      })),
    );
  }, [snapshot, scope]);

  const stats = useMemo(() => {
    const withStock = rows.filter((r) => r.s?.inventoryUnits != null);
    const priced = withStock.filter((r) => r.s?.avgSellingPriceSar != null);
    const stock = withStock.reduce((n, r) => n + (r.s?.inventoryUnits ?? 0), 0);
    const value = priced.reduce((n, r) => n + (r.s?.inventoryUnits ?? 0) * (r.s?.avgSellingPriceSar ?? 0), 0);
    const finance = rows.filter((r) => r.s?.financeAvailable === "yes").length;
    const complete = rows.length
      ? Math.round(rows.reduce((n, r) => n + completenessPct(r.d, r.s), 0) / rows.length)
      : 0;
    const brands = new Map<string, number>();
    for (const r of rows) for (const b of brandList(r.s?.mainBrands)) brands.set(b, (brands.get(b) ?? 0) + 1);
    const top = [...brands.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    return { withStock: withStock.length, priced: priced.length, stock, value, finance, complete, top };
  }, [rows]);

  const scopeLabel = SCOPES.find((s) => s.id === scope)?.[lang] ?? "";
  const financePct = rows.length ? Math.round((stats.finance / rows.length) * 100) : 0;
  const maxBrand = stats.top[0]?.[1] ?? 1;

  function exportCsv() {
    const header = ["market", "name_en", "name_ar", "stock", "asp_sar", "size_sqm", "pct_over_5y", "finance"];
    const lines = rows.map((r) =>
      [
        MARKET_META[r.m].labelEn,
        r.d.nameEn,
        r.d.nameAr,
        r.s?.inventoryUnits ?? "",
        r.s?.avgSellingPriceSar ?? "",
        r.s?.showroomSizeSqm ?? "",
        r.s?.inventoryAgePctOver5 ?? "",
        r.s?.financeAvailable ?? "",
      ]
        .map(csvEscape)
        .join(","),
    );
    const stamp = new Date().toISOString().slice(0, 10);
    // The byte-order mark lets Excel open Arabic names correctly.
    downloadBlob(
      `ceo-brief-${scope}-${stamp}.csv`,
      "text/csv;charset=utf-8",
      "\uFEFF" + [header.join(","), ...lines].join("\n"),
    );
  }

  const kpis = [
    { label: t.showrooms, value: formatNumber(rows.length), sub: scopeLabel },
    { label: t.stock, value: formatNumber(stats.stock), sub: t.stockOn(stats.withStock) },
    { label: t.value, value: stats.priced ? formatSarCompact(stats.value) : "—", sub: t.valueOn(stats.priced) },
    { label: t.finance, value: `${financePct}%`, sub: t.financeOf(stats.finance, rows.length) },
  ];

  return (
    <div
      dir={lang === "ar" ? "rtl" : "ltr"}
      className={cn(
        "ceo-brief flex flex-col gap-4 [&>*]:shrink-0",
        slides ? "fixed inset-0 z-50 overflow-auto bg-bg p-6 sm:p-10" : "min-h-0 flex-1 overflow-auto px-4 py-4",
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className={cn("font-semibold tracking-tight", slides ? "text-3xl" : "text-xl")}>{t.title}</h1>
          <p className="text-xs text-muted">{t.sub}</p>
        </div>
        <div className="ceo-actions flex flex-wrap gap-2">
          <button type="button" onClick={() => setSlides((v) => !v)} className={pill}>
            {slides ? <X className="size-3.5" aria-hidden /> : <Presentation className="size-3.5" aria-hidden />}
            {slides ? t.exitSlides : t.slides}
          </button>
          <button type="button" onClick={() => window.print()} className={pill}>
            <FileText className="size-3.5" aria-hidden />
            {t.pdf}
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={!rows.length}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-primary px-3 text-xs font-semibold text-primary-fg disabled:opacity-50"
          >
            <Download className="size-3.5" aria-hidden />
            {t.csv}
          </button>
        </div>
      </header>

      <div
        role="group"
        aria-label={t.scope}
        className="ceo-actions flex w-fit max-w-full gap-1 overflow-x-auto rounded-full bg-surface-2 p-1"
      >
        {SCOPES.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={scope === s.id}
            onClick={() => setScope(s.id)}
            className={cn(
              "min-h-9 shrink-0 rounded-full px-3.5 text-xs font-semibold transition-colors",
              scope === s.id ? "bg-primary text-primary-fg" : "text-muted hover:text-fg",
            )}
          >
            {s[lang]}
          </button>
        ))}
      </div>

      <p className="text-xs text-muted">{t.basis(rows.length, stats.complete)}</p>

      <section className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {kpis.map((k) => (
          <article key={k.label} className="rounded-2xl bg-surface p-4 shadow-[var(--shadow-border)]">
            <p className="text-xs text-muted">{k.label}</p>
            <p className={cn("mt-1 font-semibold tabular-nums tracking-tight", slides ? "text-4xl" : "text-2xl")}>
              {k.value}
            </p>
            <p className="mt-1 truncate text-[11px] text-muted">{k.sub}</p>
          </article>
        ))}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl bg-surface p-4 shadow-[var(--shadow-border)]">
          <h2 className="text-sm font-semibold">{t.brands}</h2>
          {stats.top.length ? (
            <ul className="mt-3 flex flex-col gap-2">
              {stats.top.map(([name, n]) => (
                <li key={name} className="grid grid-cols-[minmax(0,7rem)_1fr_auto] items-center gap-3 text-sm">
                  <span className="truncate">{name}</span>
                  <span className="h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                    <span
                      className="block h-full rounded-full bg-primary"
                      style={{ width: `${(n / maxBrand) * 100}%` }}
                    />
                  </span>
                  <span className="text-xs tabular-nums text-muted">
                    {n} {t.lots}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted">{t.brandsNone}</p>
          )}
          <p className="mt-3 text-xs text-muted">{t.brandsNote}</p>
        </section>

        <section className="rounded-2xl bg-surface p-4 shadow-[var(--shadow-border)]">
          <h2 className="text-sm font-semibold">{t.gaps}</h2>
          <ul className="mt-2 flex list-disc flex-col gap-2 ps-5 text-sm marker:text-gold">
            <li>{t.gapFinance(stats.finance, rows.length)}</li>
            <li>{t.gapValue}</li>
            <li>{t.gapComplete(stats.complete)}</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
