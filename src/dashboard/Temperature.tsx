// BN-DASH-01: temperature and heat, 35 districts, 1951–2024.
import { useMemo } from "react";
import { METRICS } from "../config/metrics.mjs";
import {
  DashShell, Controls, Control, Select, Segmented, YearSlider, Stats, Stat, Grid, Live, Panel, DistrictMap, Rank, LineChart, Bars,
  Loading, Failed, useJSON, dataUrl, useParam, parseIntIn, parseOneOf, fmt, signed, num, mean, STOPS, Stripes, HeatGrid, slope,
} from "./kit";
import type { DashProps } from "./home";
import type { Entry, ScaleKind } from "./kit";

type Row = Record<string, string | number | null> & { lgd_district_code: string; district: string; year: string };
type M = { id: string; label: string; short: string; unit: string; scale: string; breaks: string; decimals: number };
const EXTRA: M[] = [
  { id: "tmin_highest_c", label: "Warmest night of the year (°C)", short: "Warmest night", unit: "°C", scale: "warm", breaks: "quantile", decimals: 1 },
  { id: "tmin_lowest_c", label: "Coldest night of the year (°C)", short: "Coldest night", unit: "°C", scale: "warm", breaks: "quantile", decimals: 1 },
  { id: "days_tmax_45c_or_more", label: "Days at 45 °C or above", short: "45 °C days", unit: "days", scale: "warm", breaks: "quantile", decimals: 0 },
  { id: "severe_heatwave_days", label: "Severe heat wave days", short: "Severe heat waves", unit: "days", scale: "warm", breaks: "quantile", decimals: 0 },
  { id: "warm_nights", label: "Warm nights (IMD criteria)", short: "Warm nights (IMD)", unit: "nights", scale: "warm", breaks: "quantile", decimals: 0 },
];
const ALL: M[] = [...(METRICS as (M & { dataset: string })[]).filter((m) => m.dataset === "temperature"), ...EXTRA];
const A: [number, number] = [1961, 1990];
const B: [number, number] = [1995, 2024];
const unitOf = (m: M) => (m.unit === "%" ? "%" : m.unit ? ` ${m.unit}` : "");

export default function Temperature({ entries, onBack }: DashProps) {
  const e = entries[0];
  const load = useJSON<Row[]>(dataUrl(e));
  if (load.status === "loading") return <Loading what="temperature records" />;
  if (load.status === "error") return <Failed message={load.message} />;
  return <View rows={load.value} entry={e} onBack={onBack} />;
}

function View({ rows, entry, onBack }: { rows: Row[]; entry: Entry; onBack: () => void }) {
  const years = useMemo(() => [...new Set(rows.map((r) => +r.year))].sort((a, b) => a - b), [rows]);
  const districts = useMemo(() => [...new Map(rows.map((r) => [r.lgd_district_code, r.district])).entries()].map(([lgd, name]) => ({ lgd, name })).sort((a, b) => a.name.localeCompare(b.name)), [rows]);
  const [metricId, setMetric] = useParam("metric", "days_tmax_above_p90", (s) => (ALL.some((m) => m.id === s) ? s : null));
  const [view, setView] = useParam<"year" | "change">("view", "year", parseOneOf(["year", "change"] as const));
  const [year, setYear] = useParam("year", years[years.length - 1], parseIntIn(years[0], years[years.length - 1]));
  const [district, setDistrict] = useParam<string | null>("district", null, (s) => (districts.some((d) => d.lgd === s) ? s : null), (v) => v);
  const m = ALL.find((x) => x.id === metricId)!;
  const name = (lgd: string | null) => districts.find((d) => d.lgd === lgd)?.name ?? "";
  const f = (v: number | null | undefined) => (v == null ? "no data" : `${view === "change" || m.breaks === "diverging-symmetric" ? signed(v, m.decimals) : fmt(v, m.decimals)}${unitOf(m)}`);

  const byYear = useMemo(() => {
    const out = new Map<number, Row[]>();
    for (const r of rows) { const y = +r.year; if (!out.has(y)) out.set(y, []); out.get(y)!.push(r); }
    return out;
  }, [rows]);
  const at = (lgd: string, y: number) => num((byYear.get(y) ?? []).find((r) => r.lgd_district_code === lgd)?.[m.id]);
  const periodMean = (lgd: string, p: [number, number]) => mean(years.filter((y) => y >= p[0] && y <= p[1]).map((y) => at(lgd, y)));
  const change = useMemo(() => Object.fromEntries(districts.map((d) => {
    const a = periodMean(d.lgd, A), b = periodMean(d.lgd, B);
    return [d.lgd, a == null || b == null ? null : b - a];
  })), [districts, metricId, byYear]); // eslint-disable-line react-hooks/exhaustive-deps

  const yr = byYear.get(year) ?? [];
  const values = view === "change" ? change : Object.fromEntries(yr.map((r) => [r.lgd_district_code, num(r[m.id])]));
  const allValues = useMemo(() => rows.map((r) => num(r[m.id])).filter((v): v is number => v != null), [rows, m.id]);
  const stateSeries = years.map((y) => mean((byYear.get(y) ?? []).map((r) => num(r[m.id]))));
  const roll = stateSeries.map((_, i) => (i < 9 ? null : mean(stateSeries.slice(i - 9, i + 1))));
  const distSeries = district ? years.map((y) => at(district, y)) : null;
  const decades = [...new Set(years.map((y) => Math.floor(y / 10) * 10))];
  const ranked = Object.entries(values).filter(([, v]) => v != null).sort((a, b) => (b[1] as number) - (a[1] as number));
  const stateChange = mean(Object.values(change));
  const rising = Object.values(change).filter((v) => v != null && v > 0).length;
  const sel = district ? yr.find((r) => r.lgd_district_code === district) : null;


  // ---- analytics
  const stripes = years.map((y) => mean((byYear.get(y) ?? []).map((r) => num(r.tmax_mean_anomaly_c))));
  const trend = districts.map((d) => { const b = slope(years, years.map((y) => at(d.lgd, y))); return { key: d.lgd, name: d.name, value: b == null ? null : b * 10 }; });
  const topYears = years.map((y, i) => ({ key: String(y), name: String(y), value: stateSeries[i] })).filter((r) => r.value != null).sort((a, b) => (b.value as number) - (a.value as number)).slice(0, 10);
  const decadeGrid = districts.map((d) => ({ key: d.lgd, name: d.name, values: decades.map((dec) => mean(years.filter((y) => y >= dec && y < dec + 10).map((y) => at(d.lgd, y)))) }))
    .sort((a, b) => (b.values[b.values.length - 1] ?? 0) - (a.values[a.values.length - 1] ?? 0));

  return (
    <DashShell entry={entry} onBack={onBack} code="BN-DASH-01" title="Temperature & heat"
      atlasQuery={{ metric: m.id, year: view === "year" ? year : undefined, view: view === "change" ? "change" : undefined, district: district ?? undefined }}>
      <Stats>
        <Stat label={`${year} · 35-district average`} value={fmt(mean(yr.map((r) => num(r[m.id]))), m.decimals)} unit={m.unit} />
        <Stat label={`Highest, ${year}`} value={name([...yr].sort((a, b) => (num(b[m.id]) ?? -1e9) - (num(a[m.id]) ?? -1e9))[0]?.lgd_district_code ?? null) || "—"} />
        <Stat label={`Change, ${B[0]}–${B[1]} vs ${A[0]}–${A[1]}`} value={signed(stateChange, m.decimals)} unit={m.unit} />
        <Stat label="Districts that rose" value={rising} unit="of 35" />
      </Stats>

      {/* the options and everything they change, together */}
      <Live>
      <Controls>
        <Control label="Measure"><Select label="Measure" value={metricId} onChange={setMetric} options={ALL.map((x) => ({ value: x.id, label: x.short }))} /></Control>
        <Control label="View"><Segmented label="View" value={view} onChange={setView} options={[{ value: "year", label: "One year" }, { value: "change", label: `${B[0]}–${String(B[1]).slice(2)} vs ${A[0]}–${String(A[1]).slice(2)}` }]} /></Control>
        {view === "year" ? <Control label="Year"><YearSlider value={year} years={years} onChange={setYear} /></Control> : null}
        <Control label="District"><Select label="District" value={district ?? ""} onChange={(v) => setDistrict(v || null)} options={[{ value: "", label: "All districts" }, ...districts.map((d) => ({ value: d.lgd, label: d.name }))]} /></Control>
      </Controls>

      <Grid>
        <Panel span={7} title={view === "change" ? `${m.short}: change` : `${m.short}, ${year}`}>
          <DistrictMap values={values} label={`${m.label} by district`} selected={district} onSelect={setDistrict} format={f}
            scale={view === "change"
              ? { kind: "anomaly", breaks: "diverging-symmetric", decimals: m.decimals, unit: m.unit }
              : { kind: (m.scale in STOPS ? m.scale : "warm") as ScaleKind, breaks: m.breaks, decimals: m.decimals, unit: m.unit, domainValues: m.breaks === "quantile" ? allValues : undefined }} />
        </Panel>
        <Panel span={5} title="Ranking">
          <Rank relative={view === "year" && m.unit === "°C"} label={`Districts ranked by ${m.short}`} rows={ranked.map(([k, v]) => ({ key: k, name: name(k), value: v }))} format={f} selected={district} onSelect={setDistrict} limit={15} />
        </Panel>
        <Panel span={12} title={`${m.short}, ${years[0]}–${years[years.length - 1]}`}>
          <LineChart label={`${m.label} over time`} x={years} highlight={view === "year" ? year : undefined} band={[1991, 2020]} zero={m.breaks === "diverging-symmetric"} unit={m.unit} decimals={m.decimals}
            series={[
              ...(distSeries ? [{ label: name(district), values: distSeries, color: "var(--accent)" }] : []),
              { label: "35-district average", values: stateSeries, color: distSeries ? "var(--ink-soft)" : "var(--ink-faint)", width: 1.2 },
              ...(!distSeries ? [{ label: "10-year rolling mean", values: roll, color: "var(--accent)", width: 2.2 }] : []),
            ]} />
        </Panel>
        <Panel span={6} title={`Each decade against the 1950s${district ? `, ${name(district)}` : ""}`}>
          {(() => {
            const dv = decades.map((d) => mean(years.filter((y) => y >= d && y < d + 10).map((y) => (district ? at(district, y) : stateSeries[years.indexOf(y)]))));
            const base = dv[0];
            return <Bars label="Decade averages against the 1950s" x={decades.map((d) => `${d}s`)} unit={m.unit} decimals={m.decimals === 0 ? 1 : 2} height={240}
              stacks={[{ label: `${m.short} vs 1950s`, color: "var(--lens-clm)", values: dv.map((v) => (v == null || base == null ? null : v - base)) }]} />;
          })()}
        </Panel>
        <Panel span={6} title={sel ? `${sel.district}, ${year}` : `District, ${year}`}>
          {sel ? (
            <div className="dk-table-wrap" style={{ maxHeight: "none" }}>
              <table className="dk-table">
                <thead><tr><th>Measure</th><th className="r">{sel.district}</th><th className="r">Average</th></tr></thead>
                <tbody>
                  {ALL.map((x) => {
                    const v = num(sel[x.id]); const a = mean(yr.map((r) => num(r[x.id])));
                    return <tr key={x.id} className={x.id === m.id ? "is-sel" : ""}><td>{x.short}</td><td className="r">{v == null ? "—" : fmt(v, x.decimals) + unitOf(x)}</td><td className="r soft">{a == null ? "—" : fmt(a, x.decimals) + unitOf(x)}</td></tr>;
                  })}
                </tbody>
              </table>
            </div>
          ) : <p className="dk-empty">Select a district.</p>}
        </Panel>
        <Panel span={6} title={`${m.short}: trend per decade, ${years[0]}–${years[years.length - 1]}`}>
          <Rank label="District trends per decade" rows={trend} format={(v) => (v == null ? "no data" : `${signed(v, m.decimals === 0 ? 1 : 2)}${unitOf(m)}/dec`)} selected={district} onSelect={setDistrict} limit={12} />
        </Panel>
        <Panel span={6} title={`${m.short}: highest years, 35-district average`}>
          <Rank relative label="Highest years" rows={topYears} format={(v) => f(v)} selected={view === "year" ? String(year) : null} onSelect={(y) => { if (y) { setView("year"); setYear(+y); } }} />
        </Panel>
        <Panel span={12} title={`${m.short}: decade averages by district`}>
          <HeatGrid label="Decade averages by district" rows={decadeGrid} cols={decades.map((d) => `${d}s`)} kind={(m.scale in STOPS ? m.scale : "warm") as ScaleKind} breaks={m.breaks === "diverging-symmetric" ? "diverging-symmetric" : "quantile"} decimals={m.decimals} format={(v) => f(v)} selected={district} onSelect={setDistrict} />
        </Panel>
      </Grid>
      </Live>

      {/* the charts that stay the same */}
      <Grid>
        <Panel span={12} title="Warming stripes: average daily maximum vs 1981–2010, 35-district average">
          <Stripes label="Annual temperature anomaly stripes" x={years} values={stripes} format={(v) => (v == null ? "no data" : `${signed(v, 2)} °C`)} />
        </Panel>
      </Grid>
    </DashShell>
  );
}
