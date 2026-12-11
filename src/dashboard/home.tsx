// The Dashboard page: an index of every dataset dashboard, and the router that
// opens one. The address is the state: /dashboard?d=<id>&metric=…&year=…&district=<lgd>
// (the same parameter names as the Atlas), so a dashboard view can be linked,
// reloaded and reached from a dataset page or the Atlas.
import { lazy, Suspense, useEffect, useState } from "react";
import type { ComponentType, CSSProperties } from "react";
import { lensOf, Loading, loadJSON, u, fmt, signed, mean, sum, MONTHS } from "./kit";
import type { Entry } from "./kit";
import "./kit/kit.css";

export interface DashProps { entries: Entry[]; onBack: () => void }

interface DashDef {
  id: string; code: string; title: string; theme: string; line: string;
  primary: string; coverage: string; region?: { pin: string; name: string }; preview: () => Promise<Preview>; load: () => Promise<{ default: ComponentType<DashProps> }>;
}

// Card preview: a small series drawn from the dashboard's own data, and one figure.
interface Preview { values: (number | null)[]; kind: "line" | "bars"; figure: string; unit: string; caption: string }
type MetricFile = { years: number[]; state_mean: (number | null)[]; values: Record<string, (number | null)[]> };
const metricFile = (slug: string, id: string) => loadJSON<MetricFile>(u(`/data/${slug}/${id}.json`));
const rowsOf = <T,>(slug: string, folder: string) => loadJSON<T[]>(u(`/data/${slug}/${folder}.json`));
type R = Record<string, string | number | null>;

// Add a dashboard: a component in this folder, an entry here, and `dashboard: '<id>'`
// on its datasets in CATALOG (src/config/data.mjs).
const DASHBOARDS: DashDef[] = [
  { id: "temperature", code: "BN-DASH-01", title: "Temperature & heat", theme: "Climate", primary: "temperature",
    coverage: "35 districts · 1951–2024",
    line: "Hot days, heat waves and warm nights, every district, every year.",
    preview: async () => { const f = await metricFile("temperature", "days_tmax_above_p90"); const v = f.state_mean; return { values: v, kind: "line", figure: fmt(v[v.length - 1], 0), unit: "hot days", caption: `Maharashtra average, ${f.years[f.years.length - 1]}` }; },
    load: () => import("./Temperature") },
  { id: "rainfall", code: "BN-DASH-02", title: "Rainfall & monsoon", theme: "Climate", primary: "rainfall",
    coverage: "35 districts · 1951–2025",
    line: "Monsoon departures, droughts, extreme rain and dry spells.",
    preview: async () => { const f = await metricFile("rainfall", "rainfall_jun_sep_departure_pct"); const v = f.state_mean; return { values: v.slice(-40), kind: "bars", figure: `${signed(v[v.length - 1], 0)}%`, unit: "monsoon vs normal", caption: `${f.years[f.years.length - 1]}, Maharashtra average` }; },
    load: () => import("./Rainfall") },
  { id: "air-quality", code: "BN-DASH-03", title: "Air quality", theme: "Environment", primary: "air-quality",
    coverage: "25 districts · 2015–2026",
    line: "Days of good to severe air, by district with a CPCB monitor.",
    preview: async () => { const rs = await rowsOf<R>("air-quality", "ENV_aqi-days-by-category_2015-to-2026_MH_BNY_DIST"); const ys = [...new Set(rs.map((r) => +r.year!))].sort().filter((y) => y < 2026); const v = ys.map((y) => { const g = rs.filter((r) => +r.year! === y); const rep = sum(g.map((r) => r.city_days_reported as number)); return rep ? (sum(g.map((r) => r.city_days_aqi_above_100 as number)) / rep) * 100 : null; }); return { values: v, kind: "line", figure: `${fmt(v[v.length - 1], 0)}%`, unit: "days AQI above 100", caption: `${ys[ys.length - 1]}, all monitored cities in Maharashtra` }; },
    load: () => import("./AirQuality") },
  { id: "power-stations", code: "BN-DASH-04", title: "Power stations & CO2", theme: "Energy", primary: "power-stations",
    coverage: "22 districts · 2017–2026",
    line: "Generation, CO2 and carbon intensity of every station.",
    preview: async () => { const rs = await rowsOf<R>("power-stations", "ENG_power-station-generation-co2_2017-18-to-2025-26_MH_BNY_DIST"); const fy = [...new Set(rs.map((r) => String(r.year)))].sort(); const v = fy.map((y) => sum(rs.filter((r) => r.year === y).map((r) => r.co2_emissions_t as number)) / 1e6); return { values: v, kind: "bars", figure: fmt(v[v.length - 1], 0), unit: "Mt CO2", caption: `FY${fy[fy.length - 1]}, ${rs.filter((r) => r.year === fy[fy.length - 1]).length} stations` }; },
    load: () => import("./PowerStations") },
  { id: "electricity-supply", code: "BN-DASH-05", title: "Electricity demand & supply", theme: "Energy", primary: "electricity-supply",
    coverage: "State total · 2013–2026",
    line: "Monthly peak demand, energy supplied and shortages.",
    preview: async () => { const rs = await rowsOf<R>("electricity-supply", "ENG_electricity-demand-supply_2013-01-to-2026-08_MH_CEA"); const v = rs.map((r) => r.peak_demand_mw as number | null); return { values: v, kind: "line", figure: fmt(Math.max(...v.filter((x): x is number => x != null)) / 1000, 1), unit: "GW record peak", caption: `Monthly, ${String(rs[0].month).slice(0, 4)}–${String(rs[rs.length - 1].month).slice(0, 4)}` }; },
    load: () => import("./ElectricitySupply") },
  { id: "energy-access", code: "BN-DASH-06", title: "Household energy access", theme: "Energy", primary: "household-energy",
    coverage: "35 districts · 2011",
    line: "Lighting and cooking fuel in every home, rural and urban.",
    preview: async () => { const f = await metricFile("household-energy", "cooking_fuel_lpg_png_pct"); const v = Object.values(f.values).map((x) => x[0]).filter((x): x is number => x != null).sort((a, b) => b - a); return { values: v, kind: "bars", figure: `${fmt(mean(v), 0)}%`, unit: "cook with LPG", caption: "Maharashtra district average, Census 2011" }; },
    load: () => import("./EnergyAccess") },
  { id: "solar", code: "BN-DASH-07", title: "Solar potential", theme: "Energy", primary: "solar-pv-monthly",
    coverage: "35 districts · 1999–2018",
    line: "PV output by district and month, and the monsoon dip.",
    preview: async () => { const f = await metricFile("solar-pv-monthly", "pvout_kwh_kwp_day"); const v = f.state_mean; const hi = Math.max(...(v as number[])), lo = Math.min(...(v as number[])); return { values: v, kind: "line", figure: `${fmt(hi, 1)} → ${fmt(lo, 1)}`, unit: "kWh/kWp/day", caption: `${MONTHS[v.indexOf(hi)]} best, ${MONTHS[v.indexOf(lo)]} worst` }; },
    load: () => import("./Solar") },
  { id: "nifty-50", code: "BN-DASH-08", title: "NIFTY 50 market history", theme: "Finance", primary: "nifty-50",
    coverage: "NSE · Dec 2016–Dec 2026", region: { pin: "IN", name: "India" },
    line: "Ten years of daily index levels: returns, drawdowns and volatility.",
    preview: async () => { const rs = await loadJSON<{ Date: string; Close: number }[]>(u("/data/nifty-50/NIFTY50_10Y_Master.json")); const v = rs.map((r) => r.Close); const l = rs[rs.length - 1]; return { values: v.filter((_, i) => i % 5 === 0 || i === v.length - 1), kind: "line", figure: fmt(l.Close, 0), unit: "NIFTY 50 close", caption: `${l.Date}, ten-year record` }; },
    load: () => import("./Nifty50") },
];

const lazyCache = new Map<string, ComponentType<DashProps>>();
const lazyOf = (d: DashDef) => {
  if (!lazyCache.has(d.id)) lazyCache.set(d.id, lazy(d.load));
  return lazyCache.get(d.id)!;
};

const currentId = () => new URLSearchParams(location.search).get("d");

export default function Home({ catalog }: { catalog: Entry[] }) {
  const [id, setId] = useState<string | null>(() => (typeof location === "undefined" ? null : currentId()));

  useEffect(() => {
    const onPop = () => setId(currentId());
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);

  const open = (next: string) => {
    history.pushState({ d: next }, "", `${location.pathname}?d=${next}`);
    setId(next);
    scrollTo({ top: 0 });
  };
  const back = () => {
    if (history.state?.d) history.back();
    else { history.pushState(null, "", location.pathname); setId(null); }
    scrollTo({ top: 0 });
  };

  const def = DASHBOARDS.find((d) => d.id === id);
  useEffect(() => { document.body.classList.toggle("dash-open", !!def); }, [def]);
  if (def) {
    const Dash = lazyOf(def);
    const entries = catalog.filter((c) => c.dashboard === def.id).sort((a, b) => (a.slug === def.primary ? -1 : b.slug === def.primary ? 1 : 0));
    return <Suspense fallback={<div className="dk"><Loading what={def.title} /></div>}><Dash key={def.id} entries={entries} onBack={back} /></Suspense>;
  }
  return <Index catalog={catalog} open={open} />;
}

function Spark({ p }: { p: Preview }) {
  const W = 260, H = 56, v = p.values;
  const xs = v.map((_, i) => (i / Math.max(1, v.length - 1)) * W);
  const nums = v.filter((x): x is number => x != null);
  const lo = Math.min(0, ...nums), hi = Math.max(...nums, 0) || 1;
  const sy = (x: number) => H - 2 - ((x - (p.kind === "bars" ? lo : Math.min(...nums))) / ((p.kind === "bars" ? hi - lo : Math.max(...nums) - Math.min(...nums)) || 1)) * (H - 4);
  if (p.kind === "bars") {
    const bw = W / v.length;
    return <svg className="dk-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      {v.map((x, i) => x == null ? null : <rect key={i} x={i * bw + bw * 0.15} width={bw * 0.7} y={Math.min(sy(x), sy(0))} height={Math.max(1, Math.abs(sy(x) - sy(0)))} fill={x < 0 ? "var(--ink-soft)" : "var(--lens)"} />)}
      {lo < 0 ? <line x1={0} x2={W} y1={sy(0)} y2={sy(0)} stroke="var(--ink)" strokeWidth={0.75} /> : null}
    </svg>;
  }
  const d = v.map((x, i) => (x == null ? null : `${xs[i].toFixed(1)},${sy(x).toFixed(1)}`)).filter(Boolean).join(" L");
  const last = v.length - 1;
  return <svg className="dk-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
    <path d={`M${d}`} fill="none" stroke="var(--ink)" strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
    {v[last] != null ? <circle cx={xs[last]} cy={sy(v[last] as number)} r={3} fill="var(--accent)" /> : null}
  </svg>;
}

function Card({ d, catalog, open }: { d: DashDef; catalog: Entry[]; open: (id: string) => void }) {
  const [p, setP] = useState<Preview | null>(null);
  useEffect(() => { let live = true; d.preview().then((x) => live && setP(x)).catch(() => undefined); return () => { live = false; }; }, [d]);
  const entries = catalog.filter((c) => c.dashboard === d.id);
  const onMap = entries.some((c) => c.atlas);
  const region = d.region ?? { pin: "MH", name: "Maharashtra" };
  return (
    <button type="button" className="dk-card" data-lens={lensOf(d.theme)} style={d.theme === "Finance" ? ({ "--lens": "#3d5f99" } as CSSProperties) : undefined} onClick={() => open(d.id)}>
      <span className="tab label" style={{ justifyContent: "flex-end", ...(d.theme === "Finance" ? { background: "var(--lens)", color: "#fff" } : null) }}><span>{d.theme}</span></span>
      <span className="body">
        <span className="dk-card-state"><span className="dk-pin" aria-hidden="true">{region.pin}</span>{region.name}</span>
        <h3>{d.title}</h3>
        <span className="line">{d.line}</span>
        <span className="viz">{p ? <Spark p={p} /> : <span className="dk-spark" />}</span>
        <span className="fig">
          <b className="num">{p?.figure ?? "—"}</b><small>{p?.unit}</small>
          <span className="label soft">{p?.caption ?? " "}</span>
        </span>
      </span>
      <span className="foot label soft">
        <span>{region.name} · {d.coverage}</span>
        <span>{d.region ? "Daily market data" : `${entries.length} dataset${entries.length === 1 ? "" : "s"}${onMap ? " · Map" : ""}`}</span>
      </span>
    </button>
  );
}

function Index({ catalog, open }: { catalog: Entry[]; open: (id: string) => void }) {
  const groups = ["Climate", "Environment", "Energy", "Finance"];
  const linked = catalog.filter((c) => c.dashboard);
  const [q, setQ] = useState("");
  // each dashboard is found by its own words and by the datasets behind it
  const hay = (d: DashDef) => [d.code, d.title, d.theme, d.line, d.coverage,
    ...catalog.filter((c) => c.dashboard === d.id).flatMap((c) => [c.title, c.summary, c.source])].join(" ").toLowerCase();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = words.length ? DASHBOARDS.filter((d) => { const h = hay(d); return words.every((w) => h.includes(w)); }) : DASHBOARDS;
  const TRY = ["heat", "monsoon", "air", "coal", "electricity", "solar", "cooking"];
  return (
    <div className="dk">
      <div className="dk-sheet">
        <div className="dk-search" role="search">
          <label className="dk-search-label" htmlFor="dk-q">Find a dashboard</label>
          <div className="dk-search-box">
            <svg className="dk-search-icon" viewBox="0 0 20 20" width="22" height="22" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M12.6 12.6 17 17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
            <input id="dk-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a topic, e.g. heat waves, monsoon, CO2" autoComplete="off"
              onKeyDown={(e) => { if (e.key === "Enter" && shown.length === 1) open(shown[0].id); if (e.key === "Escape") setQ(""); }} />
          </div>
          <p className="dk-try label"><span className="soft">Try</span>{TRY.map((w) => <button key={w} type="button" className="dk-try-word" onClick={() => setQ(w)}>{w}</button>)}</p>
        </div>
        <div className="dk-folio label">
          <span aria-live="polite">{words.length ? `${shown.length} of ${DASHBOARDS.length} dashboards` : "All dashboards · Maharashtra & India"}</span>
          <span className="soft">{groups.map((g) => `${g} ${DASHBOARDS.filter((d) => d.theme === g).length}`).join(" · ")}</span>
        </div>
        {words.length && !shown.length ? (
          <p className="dk-none">No dashboard matches “{q}”. <button type="button" onClick={() => setQ("")}>Show all</button> or look in the <a href={u("/datasets")}>datasets</a>.</p>
        ) : null}
        <div className="dk-cards">
          {shown.map((d) => <Card key={d.id} d={d} catalog={catalog} open={open} />)}
          {words.length ? null : <a className="dk-card dk-card--more" href={u("/datasets")}>
            <span className="tab label"><span>BN-DATA</span><span>Datasets</span></span>
            <span className="body">
              <h3>{catalog.length - linked.length} more datasets</h3>
              <span className="line">{catalog.filter((c) => !c.dashboard).map((c) => c.title.replace(/ by district$/i, "")).join(" · ")}</span>
            </span>
            <span className="foot label soft"><span>Datasets page</span><span>→</span></span>
          </a>}
        </div>
        <footer className="dk-index-foot">
          <a className="btn" href={u("/datasets")}><span>All datasets</span><span className="btn-arrow" aria-hidden="true">→</span></a>
          <a className="btn" href={u("/atlas")}><span>Atlas</span><span className="btn-arrow" aria-hidden="true">→</span></a>
        </footer>
      </div>
    </div>
  );
}
