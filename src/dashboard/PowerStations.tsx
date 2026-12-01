// BN-DASH-04: power station generation and CO2 (CEA CO2 Baseline Database),
// FY2017-18 to FY2025-26, plus installed capacity by fuel from WRI's plant list.
import { useMemo } from "react";
import {
  DashShell, Controls, Control, Select, YearSlider, Segmented, Stats, Stat, Grid, Panel, DistrictMap, Rank, LineChart, Bars,
  Loading, Failed, SourceLine, useJSON, dataUrl, useParam, parseOneOf, fmt, num, sum,
} from "./kit";
import type { DashProps } from "./home";
import type { Entry } from "./kit";

type Row = { lgd_district_code: string; district: string; station: string; year: string; capacity_mw_2026_03_31: number | null; sector: string; owner: string; type: string; fuel_1: string | null; net_generation_gwh: number | null; co2_emissions_t: number | null; co2_intensity_t_per_mwh: number | null };
type Plant = { lgd_district_code: string; district: string; plant: string; capacity_mw: number | string | null; primary_fuel: string; commissioning_year: number | string | null; owner: string | null };

const FUELS = [
  { id: "Coal", color: "#16181C" }, { id: "Gas", color: "#7D4E7A" }, { id: "Oil", color: "#A9432F" },
  { id: "Hydro", color: "#2346C7" }, { id: "Nuclear", color: "#D9A21B" },
];
const RE_FUELS = [
  { id: "Coal", color: "#16181C" }, { id: "Gas", color: "#7D4E7A" }, { id: "Oil", color: "#A9432F" }, { id: "Nuclear", color: "#D9A21B" },
  { id: "Hydro", color: "#2346C7" }, { id: "Solar", color: "#F0C46E" }, { id: "Wind", color: "#6FB0AC" }, { id: "Biomass", color: "#4A7556" },
];
const fuelOf = (r: Row) => (r.type === "HYDRO" ? "Hydro" : r.type === "NUCLEAR" ? "Nuclear" : r.fuel_1 ? r.fuel_1[0] + r.fuel_1.slice(1).toLowerCase() : "Other");
const SECTOR: Record<string, string> = { STATE: "State", PVT: "Private", CENTER: "Central" };
const MEAS = [
  { id: "gen", label: "Net generation", unit: "GWh", d: 0 },
  { id: "co2", label: "CO2 emitted", unit: "kt", d: 0 },
  { id: "int", label: "Carbon intensity", unit: "t/MWh", d: 3 },
] as const;
type MId = (typeof MEAS)[number]["id"];

export default function PowerStations({ entries, onBack }: DashProps) {
  const e = entries.find((x) => x.slug === "power-stations")!;
  const p = entries.find((x) => x.slug === "power-plants");
  const load = useJSON<Row[]>(dataUrl(e));
  const plants = useJSON<Plant[]>(p ? dataUrl(p) : null);
  if (load.status === "loading") return <Loading what="power station records" />;
  if (load.status === "error") return <Failed message={load.message} />;
  return <View rows={load.value} plants={plants.status === "ready" ? plants.value : []} entry={e} plantEntry={p} onBack={onBack} />;
}

function View({ rows, plants, entry, plantEntry, onBack }: { rows: Row[]; plants: Plant[]; entry: Entry; plantEntry?: Entry; onBack: () => void }) {
  const fys = useMemo(() => [...new Set(rows.map((r) => r.year))].sort(), [rows]);
  const idx = fys.map((_, i) => i);
  const [fy, setFy] = useParam("year", fys[fys.length - 1], (s) => (fys.includes(s) ? s : null));
  const [mid, setM] = useParam<MId>("metric", "gen", parseOneOf(MEAS.map((x) => x.id)));
  const [group, setGroup] = useParam<"fuel" | "owner" | "sector">("group", "fuel", parseOneOf(["fuel", "owner", "sector"] as const));
  const districts = useMemo(() => [...new Map(rows.map((r) => [r.lgd_district_code, r.district])).entries()].map(([lgd, name]) => ({ lgd, name })).sort((a, b) => a.name.localeCompare(b.name)), [rows]);
  const [district, setDistrict] = useParam<string | null>("district", null, (s) => (districts.some((d) => d.lgd === s) ? s : null), (v) => v);
  const m = MEAS.find((x) => x.id === mid)!;
  const yr = rows.filter((r) => r.year === fy && (!district || r.lgd_district_code === district));
  const yrAll = rows.filter((r) => r.year === fy);
  const gen = (rs: Row[]) => sum(rs.map((r) => r.net_generation_gwh));
  const co2 = (rs: Row[]) => sum(rs.map((r) => r.co2_emissions_t));
  const val = (rs: Row[]) => (mid === "gen" ? gen(rs) : mid === "co2" ? co2(rs) / 1000 : gen(rs) ? co2(rs) / (gen(rs) * 1000) : null);
  const fv = (v: number | null) => (v == null ? "no data" : `${fmt(v, m.d)} ${m.unit}`);
  const name = districts.find((d) => d.lgd === district)?.name;

  const byDistrict = Object.fromEntries(districts.map((d) => [d.lgd, val(yrAll.filter((r) => r.lgd_district_code === d.lgd))]));
  const scope = (y: string) => rows.filter((r) => r.year === y && (!district || r.lgd_district_code === district));
  const coalGen = gen(yr.filter((r) => fuelOf(r) === "Coal"));
  const keyOf = (r: Row) => (group === "fuel" ? fuelOf(r) : group === "sector" ? SECTOR[r.sector] ?? r.sector : r.owner);
  const groups = [...new Set(yr.map(keyOf))].map((k) => ({ key: k, name: k, value: val(yr.filter((r) => keyOf(r) === k)) }));

  const plantRows = plants.filter((p) => !district || p.lgd_district_code === district);
  const capBy = RE_FUELS.map((f) => ({ ...f, mw: sum(plantRows.filter((p) => p.primary_fuel === f.id).map((p) => num(p.capacity_mw))) }));

  return (
    <DashShell entry={entry} also={plantEntry ? [plantEntry] : []} onBack={onBack} code="BN-DASH-04" kicker="Energy · Power stations & CO2"
      title={<>Who makes Maharashtra's <em>power</em>, and at what carbon cost?</>}
      lead="Every grid-connected coal, gas, hydro and nuclear station in Maharashtra, from the Central Electricity Authority's CO2 Baseline Database: what each generated in each financial year, the CO2 it emitted, and how much CO2 each unit of electricity carries."
      caveat={<>CEA's database covers conventional stations only: solar and wind farms are not in it, so the generation mix leaves out renewables (see installed capacity below, from WRI's 2021 plant list). Emissions are CEA's estimates from fuel use.</>}>
      <Controls>
        <Control label="Financial year"><YearSlider label="Financial year" value={fys.indexOf(fy)} years={idx} onChange={(i) => setFy(fys[i])} format={(i) => `FY${fys[i]}`} /></Control>
        <Control label="Measure"><Segmented label="Measure" value={mid} onChange={setM} options={MEAS.map((x) => ({ value: x.id, label: x.label }))} /></Control>
        <Control label="District"><Select label="District" value={district ?? ""} onChange={(v) => setDistrict(v || null)} options={[{ value: "", label: "All districts" }, ...districts.map((d) => ({ value: d.lgd, label: d.name }))]} /></Control>
      </Controls>

      <Stats>
        <Stat label={`FY${fy} · ${name ?? "Maharashtra"} · generated`} value={fmt(gen(yr) / 1000, 1)} unit="TWh" sub={`${yr.length} stations reporting`} />
        <Stat label="CO2 emitted" value={fmt(co2(yr) / 1e6, 1)} unit="Mt" sub="million tonnes of CO2" />
        <Stat label="Carbon intensity" value={gen(yr) ? fmt(co2(yr) / (gen(yr) * 1000), 3) : "—"} unit="t/MWh" sub="tonnes of CO2 per MWh generated" />
        <Stat label="Coal's share" value={gen(yr) ? fmt((coalGen / gen(yr)) * 100, 0) : "—"} unit="% of generation" sub="of the conventional stations listed" />
      </Stats>

      <Grid>
        <Panel span={7} title={`Generation by fuel, every year${name ? `, ${name}` : ""}`} code="MIX" note="Net generation (GWh) of the listed stations, stacked by fuel. Click a bar to show that year."
          source={<SourceLine entry={entry} />}>
          <Bars label="Net generation by fuel per financial year" x={fys} highlight={fy} onPick={(y) => setFy(String(y))} height={260} unit="GWh"
            xFormat={(y) => String(y).slice(2)}
            stacks={FUELS.map((f) => ({ label: f.id, color: f.color, values: fys.map((y) => gen(scope(y).filter((r) => fuelOf(r) === f.id))) }))} />
        </Panel>
        <Panel span={5} title="CO2 and carbon intensity" code="CO2" note="Total CO2 (Mt, left line) and tonnes of CO2 per MWh (t/MWh × 100, dashed) of the listed stations."
          source={<SourceLine entry={entry} />}>
          <LineChart label="CO2 emissions and intensity per financial year" x={fys} highlight={fy} decimals={1} height={260} yMin={0} xFormat={(y) => String(y).slice(2)}
            series={[
              { label: "CO2, Mt", values: fys.map((y) => co2(scope(y)) / 1e6), color: "var(--ink)" },
              { label: "Intensity, t/MWh × 100", values: fys.map((y) => { const g = gen(scope(y)); return g ? (co2(scope(y)) / (g * 1000)) * 100 : null; }), color: "var(--accent)", dash: true },
            ]} />
        </Panel>

        <Panel span={6} title={`${m.label} by district, FY${fy}`} code="MAP" note="Summed over each district's stations. Hatched: no listed station." source={<SourceLine entry={entry} extra={`FY${fy}`} />}>
          <DistrictMap values={byDistrict} label={`${m.label} by district, FY${fy}`} selected={district} onSelect={setDistrict} format={fv}
            scale={{ kind: "warm", breaks: "quantile", decimals: m.d, unit: m.unit }} />
        </Panel>
        <Panel span={6} title={`${m.label} by ${group}, FY${fy}`} code="SPLIT"
          right={<Segmented label="Group by" value={group} onChange={setGroup} options={[{ value: "fuel", label: "Fuel" }, { value: "sector", label: "Sector" }, { value: "owner", label: "Owner" }]} />}>
          <Rank label={`${m.label} by ${group}`} rows={groups} format={fv} limit={12} />
        </Panel>

        <Panel span={12} title={`Stations, FY${fy}${name ? ` · ${name}` : ""}`} code="TABLE"
          note="Plant load factor = generation ÷ (capacity × 8,760 hours); capacity is as of 31 March 2026, so it can understate PLF in years before a unit was added.">
          <div className="dk-table-wrap">
            <table className="dk-table">
              <thead><tr><th>Station</th><th>District</th><th>Owner</th><th>Sector</th><th>Fuel</th><th className="r">Capacity MW</th><th className="r">Generation GWh</th><th className="r">PLF</th><th className="r">CO2 kt</th><th className="r">t/MWh</th></tr></thead>
              <tbody>
                {[...yr].sort((a, b) => (b.net_generation_gwh ?? 0) - (a.net_generation_gwh ?? 0)).map((r) => {
                  const cap = r.capacity_mw_2026_03_31;
                  return (
                    <tr key={r.station}>
                      <td>{r.station}</td><td>{r.district}</td><td className="soft">{r.owner}</td><td>{SECTOR[r.sector] ?? r.sector}</td><td>{fuelOf(r)}</td>
                      <td className="r">{fmt(cap)}</td><td className="r">{fmt(r.net_generation_gwh)}</td>
                      <td className="r">{cap && r.net_generation_gwh != null ? `${fmt((r.net_generation_gwh / (cap * 8.76)) * 100, 0)}%` : "—"}</td>
                      <td className="r">{fmt((r.co2_emissions_t ?? 0) / 1000)}</td><td className="r">{r.co2_intensity_t_per_mwh ? fmt(r.co2_intensity_t_per_mwh, 3) : "0"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>

        {plantEntry ? (
          <Panel span={12} title={`Installed capacity by fuel, including renewables${name ? `, ${name}` : ""}`} code="CAPACITY"
            note="From WRI's Global Power Plant Database (2021 release), which also lists solar, wind and biomass plants. Frozen at 2021, so newer solar and wind are missing."
            source={<SourceLine entry={plantEntry} />}>
            <Rank label="Installed capacity by fuel" rows={capBy.map((c) => ({ key: c.id, name: c.id, value: c.mw || null }))} format={(v) => (v == null ? "none" : `${fmt(v)} MW`)} />
          </Panel>
        ) : null}
      </Grid>
    </DashShell>
  );
}
