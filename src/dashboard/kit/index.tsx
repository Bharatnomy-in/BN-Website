// Dashboard kit: the building blocks every dashboard is made from, drawn in the
// site's design system (DESIGN.md): paper and ink, one accent, mono labels,
// square ink-outlined panels, source lines under every figure.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { geoMercator, geoPath } from "d3-geo";
import { scaleBand, scaleLinear } from "d3-scale";
import { max as d3max, min as d3min } from "d3-array";
import { line as d3line } from "d3-shape";
import { interpolateRgb } from "d3-interpolate";
import { classify, STOPS, fmt, signed } from "../../lib/atlas-shared";
import type { ScaleKind } from "../../lib/atlas-shared";

export { fmt, signed, STOPS };
export type { ScaleKind };

// ------------------------------------------------------------------ catalog
export interface Entry {
  slug: string; code: string; folder: string; title: string; theme: string; lens: string;
  summary: string; period: string | null; source: string; source_url: string | null;
  rows: number; columns: number; districts: number; zip_kb: number; csv_kb: number;
  atlas: boolean; dashboard: string | null; level: "district" | "state";
}
export interface District { lgd: string; name: string; cx: number; cy: number }

export const BASE = (typeof document !== "undefined" ? document.documentElement.dataset.base ?? "" : "").replace(/\/$/, "");
export const u = (p: string) => BASE + (p.startsWith("/") ? p : `/${p}`);
export const dataUrl = (e: Entry) => u(`/data/${e.slug}/${e.folder}.json`);
export const csvUrl = (e: Entry) => u(`/data/${e.slug}/${e.folder}.csv`);
export const zipUrl = (e: Entry) => u(`/data/${e.slug}/${e.folder}.zip`);
export const datasetUrl = (slug: string) => u(`/datasets/${slug}`);
export const atlasUrl = (slug: string, q: Record<string, string | number | undefined> = {}) => {
  const p = new URLSearchParams({ dataset: slug });
  for (const [k, v] of Object.entries(q)) if (v != null && v !== "") p.set(k, String(v));
  return u(`/atlas?${p}`);
};

// ------------------------------------------------------------------ loading
const cache = new Map<string, Promise<unknown>>();
export function loadJSON<T>(url: string): Promise<T> {
  if (!cache.has(url)) {
    cache.set(url, fetch(url).then((r) => {
      if (!r.ok) throw new Error(`${url} returned HTTP ${r.status}`);
      return r.json();
    }));
  }
  return cache.get(url) as Promise<T>;
}
export type Load<T> = { status: "loading" } | { status: "ready"; value: T } | { status: "error"; message: string };
export function useJSON<T>(url: string | null): Load<T> {
  const [s, set] = useState<Load<T>>({ status: "loading" });
  useEffect(() => {
    if (!url) return;
    let live = true;
    set({ status: "loading" });
    loadJSON<T>(url).then((value) => live && set({ status: "ready", value }))
      .catch((e: unknown) => live && set({ status: "error", message: e instanceof Error ? e.message : String(e) }));
    return () => { live = false; };
  }, [url]);
  return s;
}
export function useDistricts(): Load<District[]> { return useJSON<District[]>(u("/data/districts.json")); }

// --------------------------------------------------------- address (URL) state
// One scheme shared with the Atlas: d, metric, year, range=a-b, district=<lgd>,
// compare=<lgd,lgd>. Inside a dashboard every change replaces the history entry.
export function getParam(key: string): string | null {
  return new URLSearchParams(location.search).get(key);
}
export function setParams(patch: Record<string, string | number | null | undefined>) {
  const q = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(patch)) {
    if (v == null || v === "") q.delete(k); else q.set(k, String(v));
  }
  history.replaceState(history.state, "", `${location.pathname}?${q}`);
}
/** useState mirrored into one URL parameter. */
export function useParam<T>(key: string, fallback: T, parse: (s: string) => T | null, write: (v: T) => string | null = (v) => String(v)): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    const raw = getParam(key);
    const p = raw == null ? null : parse(raw);
    return p ?? fallback;
  });
  const set = useCallback((next: T) => { setV(next); setParams({ [key]: write(next) }); }, [key, write]);
  useEffect(() => { setParams({ [key]: write(v) }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return [v, set];
}
export const parseIntIn = (lo: number, hi: number) => (s: string) => { const n = Number(s); return Number.isInteger(n) && n >= lo && n <= hi ? n : null; };
export const parseOneOf = <T extends string>(xs: readonly T[]) => (s: string) => (xs.includes(s as T) ? (s as T) : null);

// --------------------------------------------------------------- page shell
const LENS_KEY: Record<string, string> = { Climate: "clm", Energy: "eng", Environment: "mac", "Water & Sanitation": "eqt" };
export const lensOf = (theme: string) => LENS_KEY[theme] ?? "eqt";

export function DashShell({ entry, also = [], code, title, onBack, children, atlasQuery }: {
  entry: Entry; also?: Entry[]; code: string; title: string;
  onBack: () => void; children: ReactNode; atlasQuery?: Record<string, string | number | undefined>;
}) {
  const mapEntry = [entry, ...also].find((e) => e.atlas);
  useEffect(() => { const was = document.title; document.title = `${title} · Maharashtra · Bharatnomy`; return () => { document.title = was; }; }, [title]);
  return (
    <div className="dk" data-lens={lensOf(entry.theme)}>
      <div className="dk-sheet">
        <nav className="dk-context" aria-label="Where you are">
          <p className="dk-crumbs label">
            <button type="button" onClick={onBack}>Dashboards</button><span aria-hidden="true">/</span>
            <span>Maharashtra</span><span aria-hidden="true">/</span>
            <span>{title}</span>
          </p>
          <div className="dk-actions">
            <a className="btn btn--small" href={datasetUrl(entry.slug)}><span>Dataset</span></a>
            {mapEntry ? (
              <a className="btn btn--small" href={atlasUrl(mapEntry.slug, mapEntry.slug === entry.slug ? atlasQuery : {})}>
                <span>Atlas</span>
              </a>
            ) : null}
          </div>
        </nav>
        <header className="dk-head"><h1>{title}</h1></header>
        {children}
      </div>
    </div>
  );
}

export function Controls({ children }: { children: ReactNode }) {
  return <div className="dk-controls" role="group" aria-label="Dashboard controls">{children}</div>;
}
export function Control({ label, children }: { label: string; children: ReactNode }) {
  return <label className="dk-control"><span className="label soft">{label}</span>{children}</label>;
}
export function Select<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string; group?: string }[]; onChange: (v: T) => void; label: string }) {
  const groups = [...new Set(options.map((o) => o.group ?? ""))];
  return (
    <select className="dk-select" value={value} aria-label={label} onChange={(e) => onChange(e.target.value as T)}>
      {groups.map((g) => g
        ? <optgroup key={g} label={g}>{options.filter((o) => o.group === g).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>
        : options.filter((o) => !o.group).map((o) => <option key={o.value} value={o.value}>{o.label}</option>))}
    </select>
  );
}
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="dk-seg" role="group" aria-label={label}>
      {options.map((o) => <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  );
}
export function YearSlider({ value, years, onChange, label = "Year", format = String }: { value: number; years: number[]; onChange: (y: number) => void; label?: string; format?: (y: number) => string }) {
  const i = Math.max(0, years.indexOf(value));
  return (
    <div className="dk-range">
      <input type="range" min={0} max={years.length - 1} step={1} value={i} aria-label={label} aria-valuetext={format(years[i])}
        onChange={(e) => onChange(years[+e.target.value])} />
      <b className="label">{format(years[i])}</b>
    </div>
  );
}

export function Stats({ children }: { children: ReactNode }) { return <div className="dk-stats">{children}</div>; }
export function Stat({ label, value, unit }: { label: string; value: ReactNode; unit?: string }) {
  return (
    <div className="dk-stat">
      <p className="label soft">{label}</p>
      <p className="v num">{value}{unit ? <small>{unit}</small> : null}</p>
    </div>
  );
}

/** The options and every panel they change. The options bar stays in view for as long as this block does. */
export function Live({ children }: { children: ReactNode }) { return <div className="dk-live">{children}</div>; }
export function Grid({ children }: { children: ReactNode }) { return <div className="dk-grid">{children}</div>; }
export function Panel({ title, span = 6, right, children }: {
  title: string; span?: 4 | 5 | 6 | 7 | 8 | 12; right?: ReactNode; children: ReactNode;
}) {
  return (
    <figure className="dk-panel" data-span={span}>
      <div className="dk-panel-head">
        <h3>{title}</h3>
        {right}
      </div>
      <div className="dk-panel-body">{children}</div>
    </figure>
  );
}
/** The breathing logo, as on the site's opening screen (Navbar.astro). `what` is only read out by screen readers. */
export function Breathing({ what }: { what: string }) {
  return (
    <span className="dk-breathe" role="status" aria-label={`Loading ${what}`}>
      <svg viewBox="0 0 720 720" aria-hidden="true" focusable="false">
        <circle cx="360" cy="360" r="360" fill="#426BD0" />
        <path fill="#fff" d="M259.5 207 346.5 207 390 282.3 346.5 357.7 303 282.3 216 433 172.5 508.4 129 433ZM216 433 303 433 346.5 357.7 390 433 346.5 508.4 259.5 508.4ZM433.5 207 520.5 207 564 282.3 520.5 357.7 477 282.3 390 433 346.5 357.7ZM390 433 477 433 520.5 357.7 564 433 520.5 508.4 433.5 508.4Z" />
      </svg>
    </span>
  );
}
export function Loading({ what }: { what: string }) { return <div className="dk-state"><Breathing what={what} /></div>; }
export function Failed({ message }: { message: string }) {
  return <div className="dk-state"><div><p className="label">Could not load data</p><p className="soft">{message}</p></div></div>;
}

// ------------------------------------------------------------------ tooltip
type Tip = { x: number; y: number; body: ReactNode } | null;
function useTip() {
  const ref = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<Tip>(null);
  const show = useCallback((e: React.MouseEvent, body: ReactNode) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const x = e.clientX - r.left, y = e.clientY - r.top;
    setTip({ x: Math.min(x + 14, r.width - 170), y: y + 14, body });
  }, []);
  const hide = useCallback(() => setTip(null), []);
  const node = tip ? <div className="dk-tip" style={{ left: Math.max(0, tip.x), top: tip.y }}>{tip.body}</div> : null;
  return { ref, show, hide, node };
}

// ---------------------------------------------------------------------- map
type Geo = { type: "FeatureCollection"; features: { type: "Feature"; properties: { lgd: string; name: string }; geometry: unknown }[] };
export function useGeo(): Load<Geo> {
  const g = useJSON<Geo>(u("/data/districts.geojson"));
  // mapshaper writes RFC 7946 rings (exterior counter-clockwise); d3-geo wants
  // clockwise exteriors, or it fills the whole sphere. Reverse every ring once.
  return useMemo(() => (g.status === "ready" ? { status: "ready", value: rewound(g.value) } : g), [g]);
}
const rewoundCache = new WeakMap<Geo, Geo>();
function rewound(fc: Geo): Geo {
  if (rewoundCache.has(fc)) return rewoundCache.get(fc)!;
  const rev = (rings: number[][][]) => rings.map((r) => [...r].reverse());
  const out = { ...fc, features: fc.features.map((f) => {
    const g = f.geometry as { type: string; coordinates: number[][][] | number[][][][] };
    const coordinates = g.type === "Polygon" ? rev(g.coordinates as number[][][]) : (g.coordinates as number[][][][]).map(rev);
    return { ...f, geometry: { ...g, coordinates } };
  }) } as Geo;
  rewoundCache.set(fc, out);
  return out;
}

export interface MapScale { kind: ScaleKind; breaks?: string; decimals: number; unit: string; domainValues?: number[] }
export function DistrictMap({ values, scale, selected, onSelect, label, format, height = 420 }: {
  values: Record<string, number | null | undefined>; scale: MapScale; selected?: string | null; onSelect?: (lgd: string | null) => void;
  label: string; format: (v: number | null | undefined) => string; height?: number;
}) {
  const geo = useGeo();
  const tip = useTip();
  const W = 560;
  const classed = useMemo(() => classify({
    kind: scale.kind, breaks: scale.breaks ?? "quantile", decimals: scale.decimals, unit: scale.unit,
    values: (scale.domainValues ?? Object.values(values)).filter((v): v is number => v != null && !Number.isNaN(v)),
  }), [values, scale]);
  const paths = useMemo(() => {
    if (geo.status !== "ready") return [];
    const proj = geoMercator().fitSize([W, height], geo.value as never);
    const gp = geoPath(proj);
    return geo.value.features.map((f) => ({ lgd: String(f.properties.lgd), name: f.properties.name, d: gp(f as never) ?? "" }));
  }, [geo, height]);
  if (geo.status !== "ready") return geo.status === "error" ? <div style={{ height }} className="dk-empty">{geo.message}</div>
    : <div style={{ height }} className="dk-maploading"><Breathing what="the map" /></div>;
  return (
    <div className="dk-rel" ref={tip.ref}>
      <svg className="dk-chart dk-map" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={label}>
        <defs>
          <pattern id="dk-nodata" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="var(--paper)" /><line x1="0" y1="0" x2="0" y2="6" stroke="var(--ink-faint)" strokeWidth="1.5" />
          </pattern>
        </defs>
        {paths.map((p) => {
          const v = values[p.lgd];
          const fill = v == null ? undefined : classed.color(v) ?? undefined;
          return (
            <path key={p.lgd} d={p.d} className={`d${p.lgd === selected ? " is-sel" : ""}${fill ? "" : " is-nodata"}`} style={fill ? { fill } : undefined}
              tabIndex={onSelect ? 0 : -1} role={onSelect ? "button" : undefined} aria-label={`${p.name}: ${format(v)}`}
              onClick={() => onSelect?.(p.lgd === selected ? null : p.lgd)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect?.(p.lgd === selected ? null : p.lgd); } }}
              onMouseMove={(e) => tip.show(e, <><span className="label">{p.name}</span><b className="num">{format(v)}</b></>)}
              onMouseLeave={tip.hide} />
          );
        })}
        {paths.filter((p) => p.lgd === selected).map((p) => <path key="sel" d={p.d} fill="none" stroke="var(--ink)" strokeWidth={1.6} pointerEvents="none" />)}
      </svg>
      {tip.node}
      <div className="dk-maplegend" aria-label="Map legend">
        {classed.legend.map((l) => <div key={l.label}><b style={{ background: l.color }} /><span>{l.label}</span></div>)}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------- charts
/** Width of the chart's container, so the SVG is drawn 1:1 and text keeps its size. */
function useWidth(fallback = 720): [React.RefObject<HTMLDivElement>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}
const tickFmt = (t: number, step: number) => fmt(t, step < 1 ? (step < 0.1 ? 2 : 1) : 0);
export interface Series { label: string; values: (number | null)[]; color?: string; dash?: boolean; width?: number }
const PAL = ["var(--ink)", "var(--accent)", "var(--lens-clm)", "var(--lens-mac)", "var(--lens-com)", "var(--lens-eng)"];
export const seriesColor = (i: number) => PAL[i % PAL.length];

export function LineChart({ x, series, unit = "", decimals = 0, height = 260, band, zero, highlight, label, xFormat = String, yMin }: {
  x: (number | string)[]; series: Series[]; unit?: string; decimals?: number; height?: number;
  band?: [number, number]; zero?: boolean; highlight?: number | string; label: string; xFormat?: (v: number | string) => string; yMin?: number;
}) {
  const tip = useTip();
  const [wref, W] = useWidth();
  const m = { t: 12, r: 16, b: 26, l: 52 };
  const all = series.flatMap((s) => s.values).filter((v): v is number => v != null);
  const lo = yMin ?? Math.min(zero ? 0 : Infinity, d3min(all) ?? 0), hi = d3max(all) ?? 1;
  const y = scaleLinear().domain([lo, hi === lo ? lo + 1 : hi]).nice().range([height - m.b, m.t]);
  const xs = scaleLinear().domain([0, Math.max(1, x.length - 1)]).range([m.l, W - m.r]);
  const ln = d3line<number | null>().defined((v) => v != null).x((_, i) => xs(i)).y((v) => y(v as number));
  const step = Math.max(1, Math.ceil(x.length / Math.max(3, Math.floor(W / 70))));
  const yt = y.ticks(5), ys = yt.length > 1 ? yt[1] - yt[0] : 1;
  const [hover, setHover] = useState<number | null>(null);
  const onMove = (e: React.MouseEvent<SVGRectElement>) => {
    const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(x.length - 1, Math.round(xs.invert(px))));
    setHover(i);
    tip.show(e, <><span className="label">{xFormat(x[i])}</span>{series.map((s, k) => (
      <span key={s.label} style={{ display: "block" }}><i style={{ display: "inline-block", width: 10, height: 3, background: s.color ?? seriesColor(k), marginRight: 6, verticalAlign: "middle" }} />{s.label}: <b className="num">{s.values[i] == null ? "no data" : `${fmt(s.values[i], decimals)}${unit ? ` ${unit}` : ""}`}</b></span>
    ))}</>);
  };
  const bi = band ? [x.findIndex((v) => Number(v) >= band[0]), x.findLastIndex((v) => Number(v) <= band[1])] : null;
  return (
    <div className="dk-rel" ref={(el) => { (tip.ref as React.MutableRefObject<HTMLDivElement | null>).current = el; (wref as React.MutableRefObject<HTMLDivElement | null>).current = el; }}>
      <svg className="dk-chart" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={label}>
        {bi && bi[0] >= 0 && bi[1] >= bi[0] ? <rect className="band" x={xs(bi[0])} y={m.t} width={Math.max(1, xs(bi[1]) - xs(bi[0]))} height={height - m.t - m.b} /> : null}
        <g className="grid">{y.ticks(5).map((t) => <line key={t} x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} />)}</g>
        <g className="axis">
          {yt.map((t) => <text key={t} x={m.l - 6} y={y(t)} dy="0.32em" textAnchor="end">{tickFmt(t, ys)}</text>)}
          {x.map((v, i) => (i % step === 0 || i === x.length - 1) && (i === x.length - 1 || x.length - 1 - i >= step / 2)
            ? <text key={i} x={xs(i)} y={height - 8} textAnchor="middle">{xFormat(v)}</text> : null)}
          <line x1={m.l} x2={W - m.r} y1={height - m.b} y2={height - m.b} />
        </g>
        {zero && lo < 0 ? <line className="zero" x1={m.l} x2={W - m.r} y1={y(0)} y2={y(0)} /> : null}
        {highlight != null && x.indexOf(highlight) >= 0 ? <line className="hover-line" x1={xs(x.indexOf(highlight))} x2={xs(x.indexOf(highlight))} y1={m.t} y2={height - m.b} /> : null}
        {series.map((s, k) => <path key={s.label} d={ln(s.values) ?? ""} fill="none" stroke={s.color ?? seriesColor(k)} strokeWidth={s.width ?? (k === 0 ? 2 : 1.6)} strokeDasharray={s.dash ? "4 3" : undefined} />)}
        {hover != null ? <line className="hover-line" x1={xs(hover)} x2={xs(hover)} y1={m.t} y2={height - m.b} /> : null}
        <rect x={m.l} y={m.t} width={W - m.l - m.r} height={height - m.t - m.b} fill="transparent" onMouseMove={onMove} onMouseLeave={() => { setHover(null); tip.hide(); }} />
      </svg>
      {tip.node}
      {series.length > 1 ? <Legend items={series.map((s, k) => ({ label: s.label, color: s.color ?? seriesColor(k), line: true }))} /> : null}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string; line?: boolean }[] }) {
  return <div className="dk-legend label">{items.map((i) => <span key={i.label}><i className={i.line ? "line" : ""} style={{ background: i.color }} />{i.label}</span>)}</div>;
}

/** Vertical bars, optionally stacked by keys. */
export function Bars({ x, stacks, unit = "", decimals = 0, height = 260, label, xFormat = String, highlight, onPick }: {
  x: (number | string)[]; stacks: { label: string; values: (number | null)[]; color: string }[]; unit?: string; decimals?: number;
  height?: number; label: string; xFormat?: (v: number | string) => string; highlight?: number | string; onPick?: (v: number | string) => void;
}) {
  const tip = useTip();
  const [wref, W] = useWidth();
  const m = { t: 12, r: 12, b: 26, l: 52 };
  const totals = x.map((_, i) => stacks.reduce((a, s) => a + Math.max(0, s.values[i] ?? 0), 0));
  const negs = x.map((_, i) => stacks.reduce((a, s) => a + Math.min(0, s.values[i] ?? 0), 0));
  const y = scaleLinear().domain([Math.min(0, d3min(negs) ?? 0), Math.max(1e-9, d3max(totals) ?? 1)]).nice().range([height - m.b, m.t]);
  const xb = scaleBand<number>().domain(x.map((_, i) => i)).range([m.l, W - m.r]).padding(0.18);
  const step = Math.max(1, Math.ceil(x.length / Math.max(3, Math.floor(W / 60))));
  return (
    <div className="dk-rel" ref={(el) => { (tip.ref as React.MutableRefObject<HTMLDivElement | null>).current = el; (wref as React.MutableRefObject<HTMLDivElement | null>).current = el; }}>
      <svg className="dk-chart" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={label}>
        <g className="grid">{y.ticks(5).map((t) => <line key={t} x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} />)}</g>
        <g className="axis">
          {y.ticks(5).map((t, _i, a) => <text key={t} x={m.l - 6} y={y(t)} dy="0.32em" textAnchor="end">{tickFmt(t, a.length > 1 ? a[1] - a[0] : 1)}</text>)}
          {x.map((v, i) => (i % step === 0 ? <text key={i} x={(xb(i) ?? 0) + xb.bandwidth() / 2} y={height - 8} textAnchor="middle">{xFormat(v)}</text> : null))}
        </g>
        {x.map((v, i) => {
          let up = 0, down = 0;
          return (
            <g key={i} opacity={highlight != null && highlight !== v ? 0.55 : 1}
              onMouseMove={(e) => tip.show(e, <><span className="label">{xFormat(v)}</span>{stacks.map((s) => <span key={s.label} style={{ display: "block" }}><i style={{ display: "inline-block", width: 9, height: 9, background: s.color, border: "1px solid var(--ink)", marginRight: 6 }} />{s.label}: <b className="num">{s.values[i] == null ? "no data" : `${fmt(s.values[i], decimals)}${unit ? ` ${unit}` : ""}`}</b></span>)}</>)}
              onMouseLeave={tip.hide} onClick={() => onPick?.(v)} style={onPick ? { cursor: "pointer" } : undefined}>
              {stacks.map((s) => {
                const val = s.values[i] ?? 0;
                if (!val) return null;
                const y0 = val >= 0 ? up : down;
                const y1 = y0 + val;
                if (val >= 0) up = y1; else down = y1;
                return <rect key={s.label} x={xb(i)} width={xb.bandwidth()} y={y(Math.max(y0, y1))} height={Math.abs(y(y0) - y(y1))} fill={s.color} stroke="var(--bar-edge)" strokeWidth={0.5} />;
              })}
            </g>
          );
        })}
        <line x1={m.l} x2={W - m.r} y1={y(0)} y2={y(0)} stroke="var(--ink)" />
      </svg>
      {tip.node}
      {stacks.length > 1 ? <Legend items={stacks.map((s) => ({ label: s.label, color: s.color }))} /> : null}
    </div>
  );
}

/** Ranked horizontal bars; click a row to select it. */
export function Rank({ rows, format, selected, onSelect, limit, label, relative }: {
  rows: { key: string; name: string; value: number | null }[]; format: (v: number | null) => string; selected?: string | null;
  onSelect?: (k: string | null) => void; limit?: number; label: string; relative?: boolean;
}) {
  const [all, setAll] = useState(false);
  const sorted = rows.filter((r) => r.value != null).sort((a, b) => (b.value as number) - (a.value as number));
  const vals = sorted.map((r) => r.value as number);
  const base = relative && vals.length ? Math.min(...vals) - (Math.max(...vals) - Math.min(...vals)) * 0.15 : 0;
  const maxAbs = Math.max(1e-9, ...vals.map((v) => Math.abs(v - base)));
  const shown = limit && !all ? sorted.slice(0, limit) : sorted;
  return (
    <div>
      <div className="dk-rank" role="list" aria-label={label}>
        {shown.map((r) => (
          <button key={r.key} type="button" role="listitem" className={r.key === selected ? "is-sel" : ""} onClick={() => onSelect?.(r.key === selected ? null : r.key)}>
            <span className="n">{sorted.indexOf(r) + 1}</span>
            <span className="nm">{r.name}</span>
            <span><span className={`bar${(r.value as number) < 0 ? " neg" : ""}`} style={{ display: "block", width: `${(Math.abs((r.value as number) - base) / maxAbs) * 100}%` }} /></span>
            <span className="val">{format(r.value)}</span>
          </button>
        ))}
      </div>
      {limit && sorted.length > limit ? <p style={{ marginTop: 8 }}><button type="button" className="btn btn--small" onClick={() => setAll((a) => !a)}>{all ? `Top ${limit} only` : `All ${sorted.length}`}</button></p> : null}
    </div>
  );
}

// ------------------------------------------------------------------- numbers
export const num = (v: unknown): number | null => (v == null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
export const mean = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
export const sum = (xs: (number | null)[]) => xs.reduce<number>((a, b) => a + (b ?? 0), 0);
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Horizontal 100% stacked bars, one row per item (e.g. fuel mix by district). */
export function StackRows({ rows, parts, selected, onSelect, label }: {
  rows: { key: string; name: string; values: Record<string, number | null> }[];
  parts: { id: string; label: string; color: string }[]; selected?: string | null; onSelect?: (k: string | null) => void; label: string;
}) {
  return (
    <div>
      <div className="dk-stackrows" role="list" aria-label={label}>
        {rows.map((r) => {
          const tot = parts.reduce((a, p) => a + Math.max(0, r.values[p.id] ?? 0), 0) || 1;
          return (
            <button key={r.key} type="button" role="listitem" className={r.key === selected ? "is-sel" : ""} onClick={() => onSelect?.(r.key === selected ? null : r.key)}
              title={`${r.name}: ${parts.map((p) => `${p.label} ${fmt(r.values[p.id], 1)}%`).join(", ")}`}>
              <span className="nm">{r.name}</span>
              <span className="stack">{parts.map((p) => <i key={p.id} style={{ width: `${(Math.max(0, r.values[p.id] ?? 0) / tot) * 100}%`, background: p.color }} />)}</span>
            </button>
          );
        })}
      </div>
      <Legend items={parts.map((p) => ({ label: p.label, color: p.color }))} />
    </div>
  );
}

// ------------------------------------------------------------ more charts
/** Least-squares slope of y on x (per unit of x); null if fewer than 3 points. */
export function slope(xs: number[], ys: (number | null)[]): number | null {
  const p = xs.map((x, i) => [x, ys[i]] as const).filter((d): d is readonly [number, number] => d[1] != null);
  if (p.length < 3) return null;
  const mx = p.reduce((a, d) => a + d[0], 0) / p.length, my = p.reduce((a, d) => a + d[1], 0) / p.length;
  const num_ = p.reduce((a, d) => a + (d[0] - mx) * (d[1] - my), 0), den = p.reduce((a, d) => a + (d[0] - mx) ** 2, 0);
  return den ? num_ / den : null;
}
export function corr(xs: (number | null)[], ys: (number | null)[]): number | null {
  const p = xs.map((x, i) => [x, ys[i]]).filter((d): d is [number, number] => d[0] != null && d[1] != null);
  if (p.length < 3) return null;
  const mx = p.reduce((a, d) => a + d[0], 0) / p.length, my = p.reduce((a, d) => a + d[1], 0) / p.length;
  const sxy = p.reduce((a, d) => a + (d[0] - mx) * (d[1] - my), 0);
  const sx = Math.sqrt(p.reduce((a, d) => a + (d[0] - mx) ** 2, 0)), sy = Math.sqrt(p.reduce((a, d) => a + (d[1] - my) ** 2, 0));
  return sx && sy ? sxy / (sx * sy) : null;
}

/** Scatter plot of districts (or any items), with a least-squares line. */
export function Scatter({ points, xLabel, yLabel, xFmt = (v) => fmt(v, 1), yFmt = (v) => fmt(v, 1), selected, onSelect, height = 300, label, fit = true }: {
  points: { key: string; name: string; x: number | null; y: number | null; r?: number }[]; xLabel: string; yLabel: string;
  xFmt?: (v: number) => string; yFmt?: (v: number) => string; selected?: string | null; onSelect?: (k: string | null) => void; height?: number; label: string; fit?: boolean;
}) {
  const tip = useTip();
  const [wref, W] = useWidth();
  const m = { t: 12, r: 16, b: 40, l: 56 };
  const ps = points.filter((p): p is typeof p & { x: number; y: number } => p.x != null && p.y != null);
  const xs = scaleLinear().domain([d3min(ps, (p) => p.x) ?? 0, d3max(ps, (p) => p.x) ?? 1]).nice().range([m.l, W - m.r]);
  const ys = scaleLinear().domain([d3min(ps, (p) => p.y) ?? 0, d3max(ps, (p) => p.y) ?? 1]).nice().range([height - m.b, m.t]);
  const b = fit ? slope(ps.map((p) => p.x), ps.map((p) => p.y)) : null;
  const mx = ps.reduce((a, p) => a + p.x, 0) / (ps.length || 1), my = ps.reduce((a, p) => a + p.y, 0) / (ps.length || 1);
  const [x0, x1] = xs.domain();
  const r = corr(ps.map((p) => p.x), ps.map((p) => p.y));
  return (
    <div className="dk-rel" ref={(el) => { (tip.ref as React.MutableRefObject<HTMLDivElement | null>).current = el; (wref as React.MutableRefObject<HTMLDivElement | null>).current = el; }}>
      <svg className="dk-chart" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={label}>
        <g className="grid">{ys.ticks(5).map((t) => <line key={t} x1={m.l} x2={W - m.r} y1={ys(t)} y2={ys(t)} />)}</g>
        <g className="axis">
          {ys.ticks(5).map((t) => <text key={t} x={m.l - 6} y={ys(t)} dy="0.32em" textAnchor="end">{yFmt(t)}</text>)}
          {xs.ticks(6).map((t) => <text key={t} x={xs(t)} y={height - m.b + 14} textAnchor="middle">{xFmt(t)}</text>)}
          <text x={(m.l + W - m.r) / 2} y={height - 6} textAnchor="middle">{xLabel}</text>
          <text transform={`translate(12 ${(m.t + height - m.b) / 2}) rotate(-90)`} textAnchor="middle">{yLabel}</text>
          <line x1={m.l} x2={W - m.r} y1={height - m.b} y2={height - m.b} />
        </g>
        {b != null ? <line x1={xs(x0)} x2={xs(x1)} y1={ys(my + b * (x0 - mx))} y2={ys(my + b * (x1 - mx))} stroke="var(--accent)" strokeDasharray="5 4" strokeWidth={1.4} /> : null}
        {ps.map((p) => (
          <circle key={p.key} cx={xs(p.x)} cy={ys(p.y)} r={p.r ?? (p.key === selected ? 6 : 4.5)} fill={p.key === selected ? "var(--accent)" : "var(--paper-raised)"} stroke="var(--ink-soft)" strokeWidth={1}
            style={{ cursor: onSelect ? "pointer" : undefined }} onClick={() => onSelect?.(p.key === selected ? null : p.key)}
            onMouseMove={(e) => tip.show(e, <><span className="label">{p.name}</span><span style={{ display: "block" }}>{xLabel}: <b className="num">{xFmt(p.x)}</b></span><span style={{ display: "block" }}>{yLabel}: <b className="num">{yFmt(p.y)}</b></span></>)}
            onMouseLeave={tip.hide} />
        ))}
        {ps.filter((p) => p.key === selected).map((p) => <text key="l" x={xs(p.x) + 9} y={ys(p.y)} dy="0.32em" style={{ fill: "var(--accent)", fontSize: 11 }}>{p.name}</text>)}
      </svg>
      {tip.node}
      {r != null ? <p className="label soft" style={{ marginTop: 6 }}>Correlation r = {fmt(r, 2)} · {ps.length} points</p> : null}
    </div>
  );
}

/** Rows × columns grid of coloured cells (district × year, year × month …). */
export function HeatGrid({ rows, cols, kind = "warm", breaks = "quantile", decimals = 0, format, selected, onSelect, onCol, activeCol, label, showValues = true }: {
  rows: { key: string; name: string; values: (number | null)[] }[]; cols: string[]; kind?: ScaleKind; breaks?: string; decimals?: number;
  format: (v: number | null) => string; selected?: string | null; onSelect?: (k: string | null) => void; onCol?: (i: number) => void; activeCol?: number; label: string; showValues?: boolean;
}) {
  const all = rows.flatMap((r) => r.values).filter((v): v is number => v != null);
  const c = classify({ kind, breaks, values: all, decimals });
  const tmpl = `minmax(96px, 150px) repeat(${cols.length}, minmax(${showValues ? 30 : 12}px, 1fr))`;
  return (
    <div className="dk-heat" role="table" aria-label={label}>
      <div className="row head" role="row" style={{ gridTemplateColumns: tmpl }}><span />
        {cols.map((h, i) => <button key={h} type="button" className="cell label hd" style={{ color: i === activeCol ? "var(--accent)" : undefined }} onClick={() => onCol?.(i)}>{h}</button>)}
      </div>
      {rows.map((r) => (
        <div key={r.key} role="row" className={`row${r.key === selected ? " is-sel" : ""}`} style={{ gridTemplateColumns: tmpl }}>
          <span role="rowheader" onClick={() => onSelect?.(r.key === selected ? null : r.key)}>{r.name}</span>
          {r.values.map((v, i) => {
            const col = v == null ? "transparent" : c.color(v) ?? "transparent";
            const idx = (STOPS[kind] as readonly string[]).indexOf(col);
            const dark = kind === "anomaly" || kind === "wetdry" || kind === "wetdry_rev" ? idx === 0 || idx === 4 : idx >= 3;
            return <span key={i} role="cell" className={`cell${dark ? " dark" : ""}`} style={{ background: col, outline: i === activeCol ? "1px solid var(--ink)" : undefined }} title={`${r.name}, ${cols[i]}: ${format(v)}`}>{showValues ? (v == null ? "" : fmt(v, decimals)) : ""}</span>;
          })}
        </div>
      ))}
    </div>
  );
}

/** Warming-stripes style band: one coloured stripe per year on a diverging scale. */
export function Stripes({ x, values, label, kind = "anomaly", format, height = 70 }: { x: (number | string)[]; values: (number | null)[]; label: string; kind?: ScaleKind; format: (v: number | null) => string; height?: number }) {
  const tip = useTip();
  const mx = Math.max(1e-9, ...values.filter((v): v is number => v != null).map(Math.abs));
  const st = STOPS[kind];
  const col = scaleLinear<string>().domain([-mx, -mx / 2, 0, mx / 2, mx]).range([...st]).interpolate(interpolateRgb).clamp(true);
  const c = { color: (v: number) => col(v) };
  return (
    <div className="dk-rel" ref={tip.ref}>
      <div className="dk-stripes" role="img" aria-label={label} style={{ height }}>
        {values.map((v, i) => <span key={i} style={{ background: v == null ? "transparent" : c.color(v) ?? "transparent" }}
          onMouseMove={(e) => tip.show(e, <><span className="label">{x[i]}</span><b className="num">{format(v)}</b></>)} onMouseLeave={tip.hide} />)}
      </div>
      <div className="dk-stripes-axis label soft"><span>{x[0]}</span><span>{x[x.length - 1]}</span></div>
      {tip.node}
    </div>
  );
}
