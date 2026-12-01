// BN-DASH-02: rainfall and the monsoon, 35 districts, 1951–2025.
import { useMemo } from "react";
import { METRICS } from "../config/metrics.mjs";
import {
  DashShell, Controls, Control, Select, YearSlider, Stats, Stat, Grid, Panel, DistrictMap, Rank, LineChart, Bars,
  Loading, Failed, SourceLine, useJSON, dataUrl, useParam, parseIntIn, fmt, signed, num, mean, STOPS,
} from "./kit";
import type { DashProps } from "./home";
import type { ScaleKind } from "./kit";

type Row = Record<string, string | number | null> & { lgd_district_code: string; district: string; year: string };
type M = { id: string; label: string; short: string; unit: string; scale: string; breaks: string; decimals: number; help: string; dataset: string };
const ALL = (METRICS as M[]).filter((m) => m.dataset === "rainfall" && m.breaks !== "categorical");
const CATS = ["large deficient", "deficient", "normal", "excess", "large excess"];
const DROUGHT = ["moderate", "severe", "extreme"];
const kindOf = (m: M): ScaleKind => (m.scale in STOPS ? m.scale : "wet") as ScaleKind;

export default function Rainfall({ entries, onBack }: DashProps) {
  const e = entries[0];
  const load = useJSON<Row[]>(dataUrl(e));
  if (load.status === "loading") return <Loading what="rainfall records" />;
  if (load.status === "error") return <Failed message={load.message} />;
  return <View rows={load.value} entry={e} onBack={onBack} />;
}

function View({ rows, entry, onBack }: { rows: Row[]; entry: DashProps["entries"][0]; onBack: () => void }) {
  const years = useMemo(() => [...new Set(rows.map((r) => +r.year))].sort((a, b) => a - b), [rows]);
  const districts = useMemo(() => [...new Map(rows.map((r) => [r.lgd_district_code, r.district])).entries()].map(([lgd, name]) => ({ lgd, name })).sort((a, b) => a.name.localeCompare(b.name)), [rows]);
  const [metricId, setMetric] = useParam("metric", "rainfall_jun_sep_departure_pct", (s) => (ALL.some((m) => m.id === s) ? s : null));
  const [year, setYear] = useParam("year", years[years.length - 1], parseIntIn(years[0], years[years.length - 1]));
  const [district, setDistrict] = useParam<string | null>("district", null, (s) => (districts.some((d) => d.lgd === s) ? s : null), (v) => v);
  const m = ALL.find((x) => x.id === metricId)!;
  const name = (lgd: string | null) => districts.find((d) => d.lgd === lgd)?.name ?? "";
  const f = (v: number | null | undefined, d = m.decimals) => (v == null ? "no data" : `${m.breaks === "diverging-symmetric" ? signed(v, d) : fmt(v, d)}${m.unit === "%" ? "%" : m.unit && m.unit !== "SPI" ? ` ${m.unit}` : ""}`);

  const byYear = useMemo(() => {
    const out = new Map<number, Row[]>();
    for (const r of rows) { const y = +r.year; if (!out.has(y)) out.set(y, []); out.get(y)!.push(r); }
    return out;
  }, [rows]);
  const yr = byYear.get(year) ?? [];
  const values = Object.fromEntries(yr.map((r) => [r.lgd_district_code, num(r[m.id])]));
  const allValues = useMemo(() => rows.map((r) => num(r[m.id])).filter((v): v is number => v != null), [rows, m.id]);

  const stateSeries = years.map((y) => mean((byYear.get(y) ?? []).map((r) => num(r[m.id]))));
  const distSeries = district ? years.map((y) => num((byYear.get(y) ?? []).find((r) => r.lgd_district_code === district)?.[m.id])) : null;
  const roll = stateSeries.map((_, i) => (i < 9 ? null : mean(stateSeries.slice(i - 9, i + 1))));

  const dep = yr.map((r) => num(r.rainfall_jun_sep_departure_pct)).filter((v): v is number => v != null);
  const catCount = (c: string) => yr.filter((r) => r.monsoon_category === c).length;
  const driest = [...yr].sort((a, b) => (num(a.rainfall_jun_sep_departure_pct) ?? 0) - (num(b.rainfall_jun_sep_departure_pct) ?? 0))[0];
  const inDrought = yr.filter((r) => DROUGHT.includes(String(r.monsoon_drought_class))).length;
  const sel = district ? yr.find((r) => r.lgd_district_code === district) : null;

  return (
    <DashShell entry={entry} onBack={onBack} code="BN-DASH-02" kicker="Climate · Rainfall & monsoon"
      title={<>Is the <em>monsoon</em> changing?</>}
      lead="Seventy-five years of district rainfall from IMD's 0.25° gridded record: how far each monsoon fell from normal, which districts went into drought, and whether heavy-rain days and dry spells are becoming more common."
      caveat={<>District averages of IMD's gridded rainfall on 2011 boundaries. Departures and categories compare each year with the 1971–2020 district average (IMD's normal). Thane includes today's Palghar.</>}
      atlasQuery={{ metric: m.id, year, district: district ?? undefined }}>
      <Controls>
        <Control label="Measure"><Select label="Measure" value={metricId} onChange={setMetric} options={ALL.map((x) => ({ value: x.id, label: x.short }))} /></Control>
        <Control label="Year"><YearSlider value={year} years={years} onChange={setYear} /></Control>
        <Control label="District"><Select label="District" value={district ?? ""} onChange={(v) => setDistrict(v || null)} options={[{ value: "", label: "All districts" }, ...districts.map((d) => ({ value: d.lgd, label: d.name }))]} /></Control>
      </Controls>

      <Stats>
        <Stat label={`Monsoon ${year} · state average`} value={signed(mean(dep), 1)} unit="% vs normal" sub="June–September rain, average of 35 district departures" />
        <Stat label="Deficient or worse" value={catCount("deficient") + catCount("large deficient")} unit="districts" sub={`${catCount("excess") + catCount("large excess")} had excess rain`} />
        <Stat label="In drought (SPI)" value={inDrought} unit="districts" sub="moderate, severe or extreme monsoon drought" />
        <Stat label="Driest district" value={driest ? driest.district : "—"} sub={driest ? `${signed(num(driest.rainfall_jun_sep_departure_pct), 1)}% vs normal` : undefined} />
      </Stats>

      <Grid>
        <Panel span={7} title={`${m.short}, ${year}`} code="MAP" note={m.help}
          source={<SourceLine entry={entry} extra={`${year}`} />}>
          <DistrictMap values={values} label={`${m.label} by district, ${year}`} selected={district} onSelect={setDistrict} format={(v) => f(v)}
            scale={{ kind: kindOf(m), breaks: m.breaks, decimals: m.decimals, unit: m.unit, domainValues: m.breaks === "quantile" ? allValues : undefined }} />
        </Panel>
        <Panel span={5} title={`Ranking, ${year}`} code="RANK" note={`Highest first. Select a district to follow it below.`}>
          <Rank label={`Districts ranked by ${m.short}`} rows={yr.map((r) => ({ key: r.lgd_district_code, name: r.district, value: num(r[m.id]) }))} format={(v) => f(v)} selected={district} onSelect={setDistrict} limit={15} />
        </Panel>

        <Panel span={12} title={`${m.short}, ${years[0]}–${years[years.length - 1]}`} code="TREND"
          note={district ? `${name(district)} against the 35-district average. Shaded band: the 1971–2020 normal period.` : "35-district average, with its 10-year rolling mean. Select a district to add its line."}
          source={<SourceLine entry={entry} extra="SHADED = 1971–2020 NORMAL" />}>
          <LineChart label={`${m.label} over time`} x={years} highlight={year} band={[1971, 2020]} zero={m.breaks === "diverging-symmetric"} unit={m.unit === "%" ? "%" : m.unit} decimals={m.decimals}
            series={[
              ...(distSeries ? [{ label: name(district), values: distSeries, color: "var(--accent)" }] : []),
              { label: "35-district average", values: stateSeries, color: distSeries ? "var(--ink-soft)" : "var(--ink-faint)", width: 1.2 },
              ...(!distSeries ? [{ label: "10-year rolling mean", values: roll, color: "var(--accent)", width: 2.2 }] : []),
            ]} />
        </Panel>

        <Panel span={6} title="Monsoon category, every year" code="CAT" note="How many of the 35 districts had a deficient, normal or excess monsoon (IMD's categories, against the 1971–2020 normal). Click a bar to show that year."
          source={<SourceLine entry={entry} />}>
          <Bars label="Districts by monsoon category per year" x={years} highlight={year} onPick={(y) => setYear(+y)} height={240}
            stacks={CATS.map((c, i) => ({ label: c, color: STOPS.category[i], values: years.map((y) => (byYear.get(y) ?? []).filter((r) => r.monsoon_category === c).length) }))} />
        </Panel>
        <Panel span={6} title="Districts in monsoon drought" code="SPI" note="Districts whose June–September Standardized Precipitation Index (SPI) fell to moderate (−1), severe (−1.5) or extreme (−2) drought."
          source={<SourceLine entry={entry} />}>
          <Bars label="Districts in drought per year" x={years} highlight={year} onPick={(y) => setYear(+y)} height={240}
            stacks={DROUGHT.map((c, i) => ({ label: c, color: STOPS.dry[i + 2], values: years.map((y) => (byYear.get(y) ?? []).filter((r) => r.monsoon_drought_class === c).length) }))} />
        </Panel>

        <Panel span={12} title={sel ? `${sel.district}, ${year}` : `District profile, ${year}`} code="PROFILE"
          note={sel ? "Every rainfall measure for the year, against the 35-district average." : "Select a district on the map or in the ranking to see all its measures for the year."}>
          {sel ? (
            <div className="dk-table-wrap" style={{ maxHeight: "none" }}>
              <table className="dk-table">
                <thead><tr><th>Measure</th><th className="r">{sel.district}</th><th className="r">35-district average</th><th className="r">Difference</th></tr></thead>
                <tbody>
                  <tr><td>Monsoon category</td><td className="r">{String(sel.monsoon_category)}</td><td className="r">—</td><td className="r">—</td></tr>
                  <tr><td>Drought class (SPI, Jun–Sep)</td><td className="r">{String(sel.monsoon_drought_class)}</td><td className="r">—</td><td className="r">—</td></tr>
                  {ALL.map((x) => {
                    const v = num(sel[x.id]); const a = mean(yr.map((r) => num(r[x.id])));
                    const u = x.unit === "%" ? "%" : x.unit && x.unit !== "SPI" ? ` ${x.unit}` : "";
                    return <tr key={x.id} className={x.id === m.id ? "is-sel" : ""}><td>{x.label}</td><td className="r">{v == null ? "—" : fmt(v, x.decimals) + u}</td><td className="r">{a == null ? "—" : fmt(a, x.decimals) + u}</td><td className="r">{v == null || a == null ? "—" : signed(v - a, x.decimals)}</td></tr>;
                  })}
                </tbody>
              </table>
            </div>
          ) : <p className="dk-empty">No district selected.</p>}
        </Panel>
      </Grid>
    </DashShell>
  );
}
