// The Dashboard page: an index of every dataset dashboard, and the router that
// opens one. The address is the state: /dashboard?d=<id>&metric=…&year=…&district=<lgd>
// (the same parameter names as the Atlas), so a dashboard view can be linked,
// reloaded and reached from a dataset page or the Atlas.
import { lazy, Suspense, useEffect, useState } from "react";
import type { ComponentType } from "react";
import { u, lensOf, Loading } from "./kit";
import type { Entry } from "./kit";
import "./kit/kit.css";

export interface DashProps { entries: Entry[]; onBack: () => void }

interface DashDef {
  id: string; code: string; title: string; kicker: string; blurb: string; theme: string;
  primary: string; coverage: string; load: () => Promise<{ default: ComponentType<DashProps> }>;
}

// Add a dashboard: a component in this folder, an entry here, and `dashboard: '<id>'`
// on its datasets in CATALOG (src/config/data.mjs).
const DASHBOARDS: DashDef[] = [
  { id: "temperature", code: "BN-DASH-01", title: "Temperature & heat", kicker: "Climate", theme: "Climate", primary: "temperature",
    coverage: "35 districts · 1951–2024",
    blurb: "Heat waves, hot days and warm nights in every district since 1951: trends, rankings, district profiles and period comparisons.",
    load: () => import("./TemperatureDashboard") },
  { id: "rainfall", code: "BN-DASH-02", title: "Rainfall & monsoon", kicker: "Climate", theme: "Climate", primary: "rainfall",
    coverage: "35 districts · 1951–2025",
    blurb: "Monsoon departures, drought years (SPI), extreme-rain days and dry spells, district by district, over 75 years.",
    load: () => import("./Rainfall") },
  { id: "air-quality", code: "BN-DASH-03", title: "Air quality", kicker: "Environment", theme: "Environment", primary: "air-quality",
    coverage: "25 districts · 2015–2026",
    blurb: "How many days the air was good, moderate or poor in each district with a CPCB monitor, and how that has changed.",
    load: () => import("./AirQuality") },
  { id: "power-stations", code: "BN-DASH-04", title: "Power stations & CO2", kicker: "Energy", theme: "Energy", primary: "power-stations",
    coverage: "Stations in 22 districts · FY2017-18 to FY2025-26",
    blurb: "What each power station generated, the CO2 it emitted and how carbon-intensive it is, by owner, sector and fuel.",
    load: () => import("./PowerStations") },
  { id: "electricity-supply", code: "BN-DASH-05", title: "Electricity demand & supply", kicker: "Energy", theme: "Energy", primary: "electricity-supply",
    coverage: "Maharashtra · monthly, 2013–2026",
    blurb: "Peak demand and how much of it was met, energy needed against energy supplied, shortages and the seasonal rhythm of the grid.",
    load: () => import("./ElectricitySupply") },
  { id: "energy-access", code: "BN-DASH-06", title: "Household energy access", kicker: "Energy", theme: "Energy", primary: "household-energy",
    coverage: "35 districts · Census 2011",
    blurb: "How homes in each district were lit and what they cooked with: electricity, kerosene, solar, LPG, firewood and dung cakes.",
    load: () => import("./EnergyAccess") },
  { id: "solar", code: "BN-DASH-07", title: "Solar potential", kicker: "Energy", theme: "Energy", primary: "solar-pv-monthly",
    coverage: "35 districts · 1999–2018 climate",
    blurb: "Where and when solar panels produce most: output by month and district, the monsoon dip, and the annual solar resource.",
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
  const rest = catalog.filter((c) => !c.dashboard);
  return (
    <div className="dk">
      <div className="dk-sheet">
        <header className="dk-index-head">
          <div>
            <p className="label soft">BN-DASH · Dashboards · {DASHBOARDS.length} live</p>
            <h1>Every dataset,<br /><em>worked</em> through.</h1>
            <p className="dk-lead">One dashboard for each dataset that rewards a closer look: trends, rankings, district profiles and comparisons, built on the same files you can download from the Datasets page.</p>
          </div>
          <aside className="dk-caveat">
            <span className="label">How this fits</span>
            Start from a <a href={u("/datasets")}>dataset</a>: its page has the source, columns and downloads, and links here. Datasets that map well also open in the <a href={u("/atlas")}>Atlas</a>, which links back to these dashboards for detail.
          </aside>
        </header>

        {groups.map((g, gi) => {
          const ds = DASHBOARDS.filter((d) => d.theme === g);
          if (!ds.length) return null;
          return (
            <section key={g} aria-labelledby={`dk-g-${gi}`}>
              <div className="dk-folio label">
                <span id={`dk-g-${gi}`}><b>{String(gi + 1).padStart(2, "0")}</b> / {g}</span>
                <span className="soft">{ds.length} dashboard{ds.length === 1 ? "" : "s"}</span>
              </div>
              <div className="dk-cards">
                {ds.map((d, i) => {
                  const entries = catalog.filter((c) => c.dashboard === d.id);
                  const onMap = entries.some((e) => e.atlas);
                  return (
                    <button key={d.id} type="button" className="dk-card" data-lens={lensOf(d.theme)} style={{ ["--tilt" as string]: `${((i * 37 + gi * 11) % 7 - 3) * 0.12}deg` }}
                      onClick={() => open(d.id)} aria-label={`Open the ${d.title} dashboard`}>
                      <span className="tab label"><span>{d.code}</span><span>{d.kicker}</span></span>
                      <span className="body">
                        <h3>{d.title}</h3>
                        <p>{d.blurb}</p>
                        <span className="facts label soft">
                          <span>{d.coverage}</span>
                          <span>{entries.length} dataset{entries.length === 1 ? "" : "s"}</span>
                          {onMap ? <span className="dk-badge">Atlas</span> : null}
                        </span>
                      </span>
                      <span className="open"><span>Open dashboard</span><span className="label" aria-hidden="true">→</span></span>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}

        <footer className="dk-index-foot">
          <p className="soft" style={{ maxWidth: "62ch" }}>
            {rest.length} more datasets ({rest.map((r) => r.title.replace(/ by district$/i, "").toLowerCase()).slice(0, 4).join(", ")}…) are single readings or short records. Their dataset page and the Atlas show them in full.
          </p>
          <a className="btn btn--primary" href={u("/datasets")}><span>Browse all datasets</span><span className="btn-arrow" aria-hidden="true">→</span></a>
        </footer>
      </div>
    </div>
  );
}
