// The Dashboard page: an index of every dataset dashboard, and the router that
// opens one. The address is the state: /dashboard?d=<id>&metric=…&year=…&district=<lgd>
// (the same parameter names as the Atlas), so a dashboard view can be linked,
// reloaded and reached from a dataset page or the Atlas.
import { lazy, Suspense, useEffect, useState } from "react";
import type { ComponentType, CSSProperties } from "react";
import { lensOf, Loading, u } from "./kit";
import type { Entry } from "./kit";
import { DASHBOARD_NAMES } from "./names";
import "./kit/kit.css";

export interface DashProps { entries: Entry[]; onBack: () => void }

interface DashDef {
  id: string; code: string; title: string; theme: string; line: string;
  primary: string; coverage: string; region?: { pin: string; name: string }; load: () => Promise<{ default: ComponentType<DashProps> }>;
}

// Add a dashboard: a component in this folder, an entry here, and `dashboard: '<id>'`
// on its datasets in CATALOG (src/config/data.mjs).
const DASHBOARDS: DashDef[] = [
  { id: "temperature", code: "BN-DASH-01", title: DASHBOARD_NAMES["temperature"], theme: "Climate", primary: "temperature",
    coverage: "35 districts · 1951–2024",
    line: "Hot days, heat waves and warm nights, every district, every year.",
    load: () => import("./Temperature") },
  { id: "rainfall", code: "BN-DASH-02", title: DASHBOARD_NAMES["rainfall"], theme: "Climate", primary: "rainfall",
    coverage: "35 districts · 1951–2025",
    line: "Monsoon departures, droughts, extreme rain and dry spells.",
    load: () => import("./Rainfall") },
  { id: "air-quality", code: "BN-DASH-03", title: DASHBOARD_NAMES["air-quality"], theme: "Environment", primary: "air-quality",
    coverage: "25 districts · 2015–2026",
    line: "Days of good to severe air, by district with a CPCB monitor.",
    load: () => import("./AirQuality") },
  { id: "power-stations", code: "BN-DASH-04", title: DASHBOARD_NAMES["power-stations"], theme: "Energy", primary: "power-stations",
    coverage: "22 districts · 2017–2026",
    line: "Generation, CO2 and carbon intensity of every station.",
    load: () => import("./PowerStations") },
  { id: "electricity-supply", code: "BN-DASH-05", title: DASHBOARD_NAMES["electricity-supply"], theme: "Energy", primary: "electricity-supply",
    coverage: "State total · 2013–2026",
    line: "Monthly peak demand, energy supplied and shortages.",
    load: () => import("./ElectricitySupply") },
  { id: "energy-access", code: "BN-DASH-06", title: DASHBOARD_NAMES["energy-access"], theme: "Energy", primary: "household-energy",
    coverage: "35 districts · 2011",
    line: "Lighting and cooking fuel in every home, rural and urban.",
    load: () => import("./EnergyAccess") },
  { id: "solar", code: "BN-DASH-07", title: DASHBOARD_NAMES["solar"], theme: "Energy", primary: "solar-pv-monthly",
    coverage: "35 districts · 1999–2018",
    line: "PV output by district and month, and the monsoon dip.",
    load: () => import("./Solar") },
  { id: "nifty-50", code: "BN-DASH-08", title: DASHBOARD_NAMES["nifty-50"], theme: "Finance", primary: "nifty-50",
    coverage: "Dec 2016–Dec 2026", region: { pin: "IN", name: "India" },
    line: "Ten years of daily index levels: returns, drawdowns and volatility.",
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

function Card({ d, open }: { d: DashDef; open: (id: string) => void }) {
  const region = d.region ?? { pin: "MH", name: "Maharashtra" };
  return (
    <button type="button" className="dk-card" data-lens={lensOf(d.theme)} style={d.theme === "Finance" ? ({ "--lens": "#3d5f99" } as CSSProperties) : undefined} onClick={() => open(d.id)}>
      <span className="tab label" style={{ justifyContent: "flex-end", ...(d.theme === "Finance" ? { background: "var(--lens)", color: "#fff" } : null) }}><span>{d.theme}</span></span>
      <span className="body">
        <span className="dk-card-state"><span className="dk-pin" aria-hidden="true">{region.pin}</span>{region.name}</span>
        <h3>{d.title}</h3>
        <span className="line">{d.line}</span>
      </span>
      {/* footer: districts on the left, period on the right (just the period when there are no districts) */}
      <span className="foot label soft">{d.coverage.split(" · ").map((x) => <span key={x}>{x}</span>)}</span>
    </button>
  );
}

function Index({ catalog, open }: { catalog: Entry[]; open: (id: string) => void }) {
  const groups = ["Climate", "Environment", "Energy", "Finance"];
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
          <span aria-live="polite">{words.length ? `${shown.length} of ${DASHBOARDS.length} dashboards` : ""}</span>
        </div>
        {words.length && !shown.length ? (
          <p className="dk-none">No dashboard matches “{q}”. <button type="button" onClick={() => setQ("")}>Show all</button> or look in the <a href={u("/datasets")}>datasets</a>.</p>
        ) : null}
        <div className="dk-cards">
          {shown.map((d) => <Card key={d.id} d={d} open={open} />)}
        </div>
        <footer className="dk-index-foot">
          <a className="btn" href={u("/datasets")}><span>All datasets</span></a>
          <a className="btn" href={u("/atlas")}><span>Atlas</span></a>
        </footer>
      </div>
    </div>
  );
}
