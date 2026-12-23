// BN-DASH-02: rainfall and the monsoon, 35 districts, 1951–2025.
import { useMemo } from "react";
import { METRICS } from "../config/metrics.mjs";
import {
  DashShell, Controls, Control, Select, YearSlider, Stats, Stat, Grid, Live, Panel, DistrictMap, Rank, LineChart, Bars,
  Loading, Failed, useJSON, dataUrl, useParam, parseIntIn, fmt, signed, num, mean, STOPS, HeatGrid, Scatter, slope,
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


  // ---- analytics
  const decs = [...new Set(years.map((y) => Math.floor(y / 10) * 10))];
  const decYears = (d: number) => years.filter((y) => y >= d && y < d + 10);
  const scoped = (y: number) => (byYear.get(y) ?? []).filter((r) => !district || r.lgd_district_code === district);
  const avgOf = (col: string, ys: number[]) => mean(ys.flatMap((y) => scoped(y).map((r) => num(r[col]))));
  const SEASONS = [["rainfall_mar_may_mm", "Mar–May", "#D6A86E"], ["rainfall_jun_sep_mm", "Jun–Sep", "#2C7C92"], ["rainfall_oct_dec_mm", "Oct–Dec", "#7FC0B8"]] as const;
  const EXTREME = [["heavy_rain_days_64_5mm", "Heavy, 64.5 mm+"], ["very_heavy_rain_days_115_6mm", "Very heavy, 115.6 mm+"], ["extremely_heavy_rain_days_204_5mm", "Extremely heavy, 204.5 mm+"]] as const;
  const monsoonOf = (lgd: string) => years.map((y) => num((byYear.get(y) ?? []).find((r) => r.lgd_district_code === lgd)?.rainfall_jun_sep_mm));
  const reliab = districts.map((d) => {
    const s = monsoonOf(d.lgd); const v = s.filter((x): x is number => x != null); const mu = mean(v);
    const sd = mu == null ? null : Math.sqrt(mean(v.map((x) => (x - mu) ** 2)) ?? 0);
    const b = slope(years, s);
    return { key: d.lgd, name: d.name, mean: mu, cv: mu && sd != null ? (sd / mu) * 100 : null, trend: b == null ? null : b * 10 };
  });
  const depGrid = districts.map((d) => ({ key: d.lgd, name: d.name, values: decs.map((dec) => mean(decYears(dec).map((y) => num((byYear.get(y) ?? []).find((r) => r.lgd_district_code === d.lgd)?.rainfall_jun_sep_departure_pct)))) }))
    .sort((a, b) => (a.values[a.values.length - 1] ?? 0) - (b.values[b.values.length - 1] ?? 0));

  return (
    <DashShell entry={entry} onBack={onBack} code="BN-DASH-02"
      title="Rainfall & monsoon"
      atlasQuery={{ metric: m.id, year, district: district ?? undefined }}>
      <Stats>
        <Stat label={`Monsoon ${year} · state average`} value={signed(mean(dep), 1)} unit="% vs normal" />
        <Stat label="Deficient or worse" value={catCount("deficient") + catCount("large deficient")} unit="districts" />
        <Stat label="In drought (SPI)" value={inDrought} unit="districts" />
        <Stat label="Driest district" value={driest ? driest.district : "—"} />
      </Stats>

      {/* the options and everything they change, together */}
      <Live>
      <Controls>
        <Control label="Measure"><Select label="Measure" value={metricId} onChange={setMetric} options={ALL.map((x) => ({ value: x.id, label: x.short }))} /></Control>
        <Control label="Year"><YearSlider value={year} years={years} onChange={setYear} /></Control>
        <Control label="District"><Select label="District" value={district ?? ""} onChange={(v) => setDistrict(v || null)} options={[{ value: "", label: "All districts" }, ...districts.map((d) => ({ value: d.lgd, label: d.name }))]} /></Control>
      </Controls>

      <Grid>
        <Panel span={7} title={`${m.short}, ${year}`}>
          <DistrictMap values={values} label={`${m.label} by district, ${year}`} selected={district} onSelect={setDistrict} format={(v) => f(v)}
            scale={{ kind: kindOf(m), breaks: m.breaks, decimals: m.decimals, unit: m.unit, domainValues: m.breaks === "quantile" ? allValues : undefined }} />
        </Panel>
        <Panel span={5} title={`Ranking, ${year}`}>
          <Rank label={`Districts ranked by ${m.short}`} rows={yr.map((r) => ({ key: r.lgd_district_code, name: r.district, value: num(r[m.id]) }))} format={(v) => f(v)} selected={district} onSelect={setDistrict} limit={15} />
        </Panel>
        <Panel span={12} title={`${m.short}, ${years[0]}–${years[years.length - 1]}`}>
          <LineChart label={`${m.label} over time`} x={years} highlight={year} band={[1971, 2020]} zero={m.breaks === "diverging-symmetric"} unit={m.unit === "%" ? "%" : m.unit} decimals={m.decimals}
            series={[
              ...(distSeries ? [{ label: name(district), values: distSeries, color: "var(--accent)" }] : []),
              { label: "35-district average", values: stateSeries, color: distSeries ? "var(--ink-soft)" : "var(--ink-faint)", width: 1.2 },
              ...(!distSeries ? [{ label: "10-year rolling mean", values: roll, color: "var(--accent)", width: 2.2 }] : []),
            ]} />
        </Panel>
        <Panel span={6} title={`Rain by season, decade averages${district ? `, ${name(district)}` : ""}`}>
          <Bars label="Seasonal rainfall by decade" x={decs.map((d) => `${d}s`)} unit="mm" height={260}
            stacks={SEASONS.map(([col, label, color]) => ({ label, color, values: decs.map((d) => avgOf(col, decYears(d))) }))} />
        </Panel>
        <Panel span={6} title={`Extreme-rain days per year${district ? `, ${name(district)}` : ", district average"}`}>
          <LineChart label="Extreme rain days per year" x={years} highlight={year} decimals={1} yMin={0} height={260}
            series={EXTREME.map(([col, label], i) => ({ label, values: years.map((y) => avgOf(col, [y])), color: ["var(--ink)", "var(--accent)", "var(--lens-clm)"][i] }))} />
        </Panel>
        <Panel span={12} title={sel ? `${sel.district}, ${year}` : `District profile, ${year}`}>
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
      </Live>

      {/* the charts that stay the same */}
      <Grid>
        <Panel span={6} title="Monsoon category, every year">
          <Bars label="Districts by monsoon category per year" x={years} highlight={year} onPick={(y) => setYear(+y)} height={240}
            stacks={CATS.map((c, i) => ({ label: c, color: STOPS.category[i], values: years.map((y) => (byYear.get(y) ?? []).filter((r) => r.monsoon_category === c).length) }))} />
        </Panel>
        <Panel span={6} title="Districts in monsoon drought">
          <Bars label="Districts in drought per year" x={years} highlight={year} onPick={(y) => setYear(+y)} height={240}
            stacks={DROUGHT.map((c, i) => ({ label: c, color: STOPS.dry[i + 2], values: years.map((y) => (byYear.get(y) ?? []).filter((r) => r.monsoon_drought_class === c).length) }))} />
        </Panel>
        <Panel span={6} title="Monsoon size against reliability, by district">
          <Scatter label="Average monsoon rainfall against its year-to-year variability" xLabel="Average Jun–Sep rainfall, mm" yLabel="Variability (CV), %" xFmt={(v) => fmt(v, 0)} yFmt={(v) => fmt(v, 0)}
            points={reliab.map((r) => ({ key: r.key, name: r.name, x: r.mean, y: r.cv }))} selected={district} onSelect={setDistrict} />
        </Panel>
        <Panel span={6} title={`Monsoon rainfall trend per decade, ${years[0]}–${years[years.length - 1]}`}>
          <Rank label="Monsoon rainfall trend per decade" rows={reliab.map((r) => ({ key: r.key, name: r.name, value: r.trend }))} format={(v) => (v == null ? "no data" : `${signed(v, 1)} mm/dec`)} selected={district} onSelect={setDistrict} limit={12} />
        </Panel>
        <Panel span={12} title="Monsoon departure from normal, decade averages by district">
          <HeatGrid label="Monsoon departure by district and decade" rows={depGrid} cols={decs.map((d) => `${d}s`)} kind="wetdry" breaks="diverging-symmetric" decimals={0} format={(v) => (v == null ? "no data" : `${signed(v, 1)}%`)} selected={district} onSelect={setDistrict} />
        </Panel>
      </Grid>
    </DashShell>
  );
}
