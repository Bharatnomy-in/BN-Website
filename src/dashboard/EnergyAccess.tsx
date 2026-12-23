// BN-DASH-06: household energy access by district: main source of lighting and
// main cooking fuel, Census 2011 (HH-14), all / rural / urban households.
import { useMemo } from "react";
import {
  DashShell, Controls, Control, Select, Segmented, Stats, Stat, Grid, Live, Panel, DistrictMap, Rank, StackRows,
  Loading, Failed, useJSON, dataUrl, useParam, parseOneOf, fmt, signed, num, mean, HeatGrid, Scatter,
} from "./kit";
import type { DashProps } from "./home";
import type { Entry, ScaleKind } from "./kit";

type Row = Record<string, string | number | null> & { lgd_district_code: string; district: string; residence: "Total" | "Rural" | "Urban" };
const LIGHT = [
  { id: "lighting_electricity_pct", label: "Electricity", color: "#D9A21B" },
  { id: "lighting_solar_energy_pct", label: "Solar", color: "#F0C46E" },
  { id: "lighting_kerosene_pct", label: "Kerosene", color: "#A9432F" },
  { id: "lighting_other_oil_pct", label: "Other oil", color: "#7D4E7A" },
  { id: "lighting_any_other_pct", label: "Any other", color: "#B9BFC7" },
  { id: "lighting_no_lighting_pct", label: "No lighting", color: "var(--ink)" },
];
const COOK = [
  { id: "cooking_fuel_lpg_png_pct", label: "LPG / PNG", color: "#2346C7" },
  { id: "cooking_fuel_electricity_pct", label: "Electricity", color: "#9DB7D5" },
  { id: "cooking_fuel_biogas_pct", label: "Biogas", color: "#4A7556" },
  { id: "cooking_fuel_kerosene_pct", label: "Kerosene", color: "#A9432F" },
  { id: "cooking_fuel_coal_lignite_charcoal_pct", label: "Coal / charcoal", color: "#4C535C" },
  { id: "cooking_fuel_fire_wood_pct", label: "Firewood", color: "#8A5626" },
  { id: "cooking_fuel_crop_residue_pct", label: "Crop residue", color: "#D6A86E" },
  { id: "cooking_fuel_cowdung_cake_pct", label: "Dung cakes", color: "#E2CDA6" },
  { id: "cooking_fuel_any_other_pct", label: "Other / none", color: "#E4E4DE" },
];
const IND = [
  ...LIGHT.slice(0, 3).map((x) => ({ ...x, group: "Main source of lighting", good: x.id !== "lighting_kerosene_pct" })),
  ...COOK.filter((x) => ["cooking_fuel_lpg_png_pct", "cooking_fuel_fire_wood_pct", "cooking_fuel_crop_residue_pct", "cooking_fuel_cowdung_cake_pct", "cooking_fuel_kerosene_pct"].includes(x.id))
    .map((x) => ({ ...x, group: "Main cooking fuel", good: x.id === "cooking_fuel_lpg_png_pct" })),
];
const SOLID = ["cooking_fuel_fire_wood_pct", "cooking_fuel_crop_residue_pct", "cooking_fuel_cowdung_cake_pct", "cooking_fuel_coal_lignite_charcoal_pct"];
type Res = "Total" | "Rural" | "Urban";

export default function EnergyAccess({ entries, onBack }: DashProps) {
  const e = entries.find((x) => x.slug === "household-energy") ?? entries[0];
  const load = useJSON<Row[]>(dataUrl(e));
  if (load.status === "loading") return <Loading what="household energy records" />;
  if (load.status === "error") return <Failed message={load.message} />;
  return <View rows={load.value} entry={e} onBack={onBack} />;
}

function View({ rows, entry, onBack }: { rows: Row[]; entry: Entry; onBack: () => void }) {
  const districts = useMemo(() => [...new Map(rows.map((r) => [r.lgd_district_code, r.district])).entries()].map(([lgd, name]) => ({ lgd, name })).sort((a, b) => a.name.localeCompare(b.name)), [rows]);
  const [ind, setInd] = useParam("metric", "lighting_electricity_pct", (s) => (IND.some((x) => x.id === s) ? s : null));
  const [res, setRes] = useParam<Res>("residence", "Total", parseOneOf(["Total", "Rural", "Urban"] as const));
  const [district, setDistrict] = useParam<string | null>("district", null, (s) => (districts.some((d) => d.lgd === s) ? s : null), (v) => v);
  const m = IND.find((x) => x.id === ind)!;
  const at = (r: Res) => rows.filter((x) => x.residence === r);
  const cur = at(res);
  const values = Object.fromEntries(cur.map((r) => [r.lgd_district_code, num(r[m.id])]));
  const f = (v: number | null | undefined) => (v == null ? "no data" : `${fmt(v, 1)}%`);
  const avg = (id: string, r: Res = res) => mean(at(r).map((x) => num(x[id])));
  const solid = (r: Row) => SOLID.reduce((a, id) => a + (num(r[id]) ?? 0), 0);
  const moreSolid = cur.filter((r) => solid(r) > (num(r.cooking_fuel_lpg_png_pct) ?? 0)).length;
  const sel = district ? cur.find((r) => r.lgd_district_code === district) : null;
  const byLight = [...cur].sort((a, b) => (num(b.lighting_electricity_pct) ?? 0) - (num(a.lighting_electricity_pct) ?? 0));
  const byCook = [...cur].sort((a, b) => (num(b.cooking_fuel_lpg_png_pct) ?? 0) - (num(a.cooking_fuel_lpg_png_pct) ?? 0));
  const gap = districts.map((d) => {
    const u = num(at("Urban").find((r) => r.lgd_district_code === d.lgd)?.[m.id]);
    const rr = num(at("Rural").find((r) => r.lgd_district_code === d.lgd)?.[m.id]);
    return { key: d.lgd, name: d.name, value: u != null && rr != null ? u - rr : null };
  });


  // ---- analytics
  const CLEAN = ["cooking_fuel_lpg_png_pct", "cooking_fuel_electricity_pct", "cooking_fuel_biogas_pct"];
  const clean = (r: Row) => CLEAN.reduce((a, id) => a + (num(r[id]) ?? 0), 0);
  const gridRows = [...LIGHT.slice(0, 3).map((x) => ({ ...x, label: `Lit by ${x.label.toLowerCase()}` })), ...COOK.slice(0, 8).map((x) => ({ ...x, label: `Cook with ${x.label.toLowerCase()}` }))]
    .map((x) => ({ key: x.id, name: x.label, values: (["Total", "Rural", "Urban"] as Res[]).map((r) => avg(x.id, r)) }));

  return (
    <DashShell entry={entry} onBack={onBack} code="BN-DASH-06"
      title="Household energy access"
      atlasQuery={{ metric: res === "Total" && ["lighting_electricity_pct", "lighting_kerosene_pct", "lighting_solar_energy_pct", "cooking_fuel_lpg_png_pct", "cooking_fuel_fire_wood_pct", "cooking_fuel_kerosene_pct"].includes(ind) ? ind : undefined, district: district ?? undefined }}>
      <Stats>
        <Stat label={`${res === "Total" ? "All" : res} homes · lit by electricity`} value={fmt(avg("lighting_electricity_pct"), 1)} unit="%" />
        <Stat label="Cook with LPG / PNG" value={fmt(avg("cooking_fuel_lpg_png_pct"), 1)} unit="%" />
        <Stat label="Solid fuel ahead of LPG" value={moreSolid} unit={`of ${cur.length} districts`} />
        <Stat label="Rural–urban gap, LPG" value={fmt((avg("cooking_fuel_lpg_png_pct", "Urban") ?? 0) - (avg("cooking_fuel_lpg_png_pct", "Rural") ?? 0), 0)} unit="points" />
      </Stats>

      {/* the options and everything they change, together */}
      <Live>
      <Controls>
        <Control label="Indicator"><Select label="Indicator" value={ind} onChange={setInd} options={IND.map((x) => ({ value: x.id, label: x.label, group: x.group }))} /></Control>
        <Control label="Households"><Segmented label="Households" value={res} onChange={setRes} options={[{ value: "Total", label: "All" }, { value: "Rural", label: "Rural" }, { value: "Urban", label: "Urban" }]} /></Control>
        <Control label="District"><Select label="District" value={district ?? ""} onChange={(v) => setDistrict(v || null)} options={[{ value: "", label: "All districts" }, ...districts.map((d) => ({ value: d.lgd, label: d.name }))]} /></Control>
      </Controls>

      <Grid>
        <Panel span={7} title={`${m.label} (${m.group.toLowerCase()}), ${res === "Total" ? "all" : res.toLowerCase()} homes`}>
          <DistrictMap values={values} label={`Households: ${m.label}, by district`} selected={district} onSelect={setDistrict} format={f}
            scale={{ kind: (m.good ? "forest" : "dry") as ScaleKind, breaks: "quantile", decimals: 1, unit: "%" }} />
        </Panel>
        <Panel span={5} title="Ranking">
          <Rank label={`Districts ranked by ${m.label}`} rows={cur.map((r) => ({ key: r.lgd_district_code, name: r.district, value: num(r[m.id]) }))} format={f} selected={district} onSelect={setDistrict} limit={15} />
        </Panel>
        <Panel span={6} title="How homes were lit">
          <StackRows label="Lighting mix by district" parts={LIGHT} selected={district} onSelect={setDistrict}
            rows={byLight.map((r) => ({ key: r.lgd_district_code, name: r.district, values: Object.fromEntries(LIGHT.map((p) => [p.id, num(r[p.id])])) }))} />
        </Panel>
        <Panel span={6} title="What homes cooked with">
          <StackRows label="Cooking fuel mix by district" parts={COOK} selected={district} onSelect={setDistrict}
            rows={byCook.map((r) => ({ key: r.lgd_district_code, name: r.district, values: Object.fromEntries(COOK.map((p) => [p.id, num(r[p.id])])) }))} />
        </Panel>
        <Panel span={6} title={`Urban minus rural: ${m.label}`}>
          <Rank label={`Urban–rural gap in ${m.label}`} rows={gap} format={(v) => (v == null ? "no data" : `${signed(v, 1)} pts`)} selected={district} onSelect={setDistrict} limit={12} />
        </Panel>
        <Panel span={6} title={sel ? `${sel.district}: all, rural and urban` : "District profile"}>
          {sel ? (
            <div className="dk-table-wrap" style={{ maxHeight: "none" }}>
              <table className="dk-table">
                <thead><tr><th>Share of households</th><th className="r">All</th><th className="r">Rural</th><th className="r">Urban</th><th className="r">State avg</th></tr></thead>
                <tbody>
                  {[...LIGHT.slice(0, 3).map((x) => ({ ...x, label: `Lit by ${x.label.toLowerCase()}` })), ...COOK.slice(0, 8).map((x) => ({ ...x, label: `Cook with ${x.label.toLowerCase()}` }))].map((x) => {
                    const g = (r: Res) => num(at(r).find((y) => y.lgd_district_code === district)?.[x.id]);
                    return <tr key={x.id} className={x.id === ind ? "is-sel" : ""}><td>{x.label}</td><td className="r">{f(g("Total"))}</td><td className="r">{f(g("Rural"))}</td><td className="r">{f(g("Urban"))}</td><td className="r soft">{f(avg(x.id, "Total"))}</td></tr>;
                  })}
                </tbody>
              </table>
            </div>
          ) : <p className="dk-empty">No district selected.</p>}
        </Panel>
        <Panel span={12} title={`Electric lighting against LPG cooking, ${res === "Total" ? "all" : res.toLowerCase()} homes`}>
          <Scatter label="Electric lighting against LPG cooking by district" xLabel="Lit by electricity, %" yLabel="Cook with LPG / PNG, %" xFmt={(v) => fmt(v, 0)} yFmt={(v) => fmt(v, 0)}
            points={cur.map((r) => ({ key: r.lgd_district_code, name: r.district, x: num(r.lighting_electricity_pct), y: num(r.cooking_fuel_lpg_png_pct) }))} selected={district} onSelect={setDistrict} />
        </Panel>
        <Panel span={6} title="Clean cooking: LPG, electricity or biogas">
          <Rank label="Districts by clean cooking share" rows={cur.map((r) => ({ key: r.lgd_district_code, name: r.district, value: clean(r) }))} format={f} selected={district} onSelect={setDistrict} limit={12} />
        </Panel>
        <Panel span={6} title="Solid fuel: wood, crop residue, dung or coal">
          <Rank label="Districts by solid fuel share" rows={cur.map((r) => ({ key: r.lgd_district_code, name: r.district, value: solid(r) }))} format={f} selected={district} onSelect={setDistrict} limit={12} />
        </Panel>
      </Grid>
      </Live>

      {/* the charts that stay the same */}
      <Grid>
        <Panel span={12} title="All, rural and urban homes, district averages">
          <HeatGrid label="Household energy indicators for all, rural and urban homes" rows={gridRows} cols={["All", "Rural", "Urban"]} kind="forest" decimals={0} format={f} />
        </Panel>
      </Grid>
    </DashShell>
  );
}
