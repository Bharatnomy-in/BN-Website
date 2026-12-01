// The Dashboard page: an index of every dataset dashboard, and the router that
// opens one. The address is the state: /dashboard?d=<id>&metric=…&year=…&district=<lgd>
// (the same parameter names as the Atlas), so a dashboard view can be linked,
// reloaded and reached from a dataset page or the Atlas.
import { lazy, Suspense, useEffect, useState } from "react";
import type { ComponentType } from "react";
import { lensOf, Loading } from "./kit";
import type { Entry } from "./kit";
import "./kit/kit.css";

export interface DashProps { entries: Entry[]; onBack: () => void }

interface DashDef {
  id: string; code: string; title: string; theme: string;
  primary: string; coverage: string; load: () => Promise<{ default: ComponentType<DashProps> }>;
}

// Add a dashboard: a component in this folder, an entry here, and `dashboard: '<id>'`
// on its datasets in CATALOG (src/config/data.mjs).
const DASHBOARDS: DashDef[] = [
  { id: "temperature", code: "BN-DASH-01", title: "Temperature & heat", theme: "Climate", primary: "temperature",
    coverage: "35 districts · 1951–2024",
    load: () => import("./Temperature") },
  { id: "rainfall", code: "BN-DASH-02", title: "Rainfall & monsoon", theme: "Climate", primary: "rainfall",
    coverage: "35 districts · 1951–2025",
    load: () => import("./Rainfall") },
  { id: "air-quality", code: "BN-DASH-03", title: "Air quality", theme: "Environment", primary: "air-quality",
    coverage: "25 districts · 2015–2026",
    load: () => import("./AirQuality") },
  { id: "power-stations", code: "BN-DASH-04", title: "Power stations & CO2", theme: "Energy", primary: "power-stations",
    coverage: "22 districts · 2017–2026",
    load: () => import("./PowerStations") },
  { id: "electricity-supply", code: "BN-DASH-05", title: "Electricity demand & supply", theme: "Energy", primary: "electricity-supply",
    coverage: "Maharashtra · 2013–2026",
    load: () => import("./ElectricitySupply") },
  { id: "energy-access", code: "BN-DASH-06", title: "Household energy access", theme: "Energy", primary: "household-energy",
    coverage: "35 districts · 2011",
    load: () => import("./EnergyAccess") },
  { id: "solar", code: "BN-DASH-07", title: "Solar potential", theme: "Energy", primary: "solar-pv-monthly",
    coverage: "35 districts · 1999–2018",
    load: () => import("./Solar") },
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
  if (def) {
    const Dash = lazyOf(def);
    const entries = catalog.filter((c) => c.dashboard === def.id).sort((a, b) => (a.slug === def.primary ? -1 : b.slug === def.primary ? 1 : 0));
    return <Suspense fallback={<div className="dk"><Loading what={def.title} /></div>}><Dash key={def.id} entries={entries} onBack={back} /></Suspense>;
  }
  return <Index catalog={catalog} open={open} />;
}

function Index({ catalog, open }: { catalog: Entry[]; open: (id: string) => void }) {
  const groups = ["Climate", "Environment", "Energy"];
  return (
    <div className="dk">
      <div className="dk-sheet">
        <header className="dk-index-head">
          <p className="label soft">BN-DASH</p>
          <h1>Dashboards</h1>
        </header>
        {groups.map((g, gi) => {
          const ds = DASHBOARDS.filter((d) => d.theme === g);
          if (!ds.length) return null;
          return (
            <section key={g} aria-labelledby={`dk-g-${gi}`}>
              <div className="dk-folio label"><span id={`dk-g-${gi}`}>{g}</span></div>
              <div className="dk-cards">
                {ds.map((d) => {
                  const onMap = catalog.some((c) => c.dashboard === d.id && c.atlas);
                  return (
                    <button key={d.id} type="button" className="dk-card" data-lens={lensOf(d.theme)} onClick={() => open(d.id)}>
                      <span className="tab label"><span>{d.code}</span>{onMap ? <span>Map</span> : null}</span>
                      <span className="body">
                        <h3>{d.title}</h3>
                        <span className="facts label soft">{d.coverage}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
