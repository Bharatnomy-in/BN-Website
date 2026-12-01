// BN-DASH-03: air quality days by district, CPCB AQI bulletins, 2015–2026.
import { useMemo } from "react";
import {
  DashShell, Controls, Control, Select, YearSlider, Segmented, Stats, Stat, Grid, Panel, DistrictMap, Rank, LineChart, Bars,
  Loading, Failed, SourceLine, useJSON, dataUrl, useParam, parseIntIn, parseOneOf, fmt, num, sum,
} from "./kit";
import type { DashProps } from "./home";

type Row = Record<string, string | number | null> & { lgd_district_code: string; district: string; year: string; cities: string };
const CATS = [
  { id: "city_days_good", label: "Good (0–50)", color: "#4A7556" },
  { id: "city_days_satisfactory", label: "Satisfactory (51–100)", color: "#8DB47F" },
  { id: "city_days_moderate", label: "Moderate (101–200)", color: "#F0C46E" },
  { id: "city_days_poor", label: "Poor (201–300)", color: "#E07E3C" },
  { id: "city_days_very_poor", label: "Very poor (301–400)", color: "#B53D2C" },
  { id: "city_days_severe", label: "Severe (401+)", color: "#6B1F1D" },
];
const MEASURES = [
  { id: "city_days_aqi_above_100_pct", short: "Days with AQI above 100", unit: "%", decimals: 1, help: "Share of reported city-days when the air quality index was above 100 (moderate or worse): the level at which CPCB says breathing discomfort starts for people with lung or heart disease, children and older adults." },
  { id: "aqi_mean", short: "Average AQI", unit: "", decimals: 0, help: "Average of the daily AQI over every reported day in the year, across the district's monitored cities." },
  { id: "aqi_highest", short: "Worst day's AQI", unit: "", decimals: 0, help: "The highest daily AQI reported in the district in the year." },
] as const;
type MId = (typeof MEASURES)[number]["id"];

export default function AirQuality({ entries, onBack }: DashProps) {
  const e = entries[0];
  const load = useJSON<Row[]>(dataUrl(e));
  if (load.status === "loading") return <Loading what="air quality records" />;
  if (load.status === "error") return <Failed message={load.message} />;
  return <View rows={load.value} entry={e} onBack={onBack} />;
}

function View({ rows, entry, onBack }: { rows: Row[]; entry: DashProps["entries"][0]; onBack: () => void }) {
  const years = useMemo(() => [...new Set(rows.map((r) => +r.year))].sort((a, b) => a - b), [rows]);
  const fullYears = years.filter((y) => y < 2026);
  const districts = useMemo(() => [...new Map(rows.map((r) => [r.lgd_district_code, r.district])).entries()].map(([lgd, name]) => ({ lgd, name })).sort((a, b) => a.name.localeCompare(b.name)), [rows]);
  const [mid, setM] = useParam<MId>("metric", "city_days_aqi_above_100_pct", parseOneOf(MEASURES.map((x) => x.id)));
  const [year, setYear] = useParam("year", fullYears[fullYears.length - 1] ?? years[years.length - 1], parseIntIn(years[0], years[years.length - 1]));
  const [district, setDistrict] = useParam<string | null>("district", null, (s) => (districts.some((d) => d.lgd === s) ? s : null), (v) => v);
  const [shape, setShape] = useParam<"share" | "days">("bars", "share", parseOneOf(["share", "days"] as const));
  const m = MEASURES.find((x) => x.id === mid)!;
  const f = (v: number | null | undefined) => (v == null ? "no data" : `${fmt(v, m.decimals)}${m.unit}`);
  const yr = rows.filter((r) => +r.year === year);
  const values = Object.fromEntries(yr.map((r) => [r.lgd_district_code, num(r[m.id])]));
  const name = districts.find((d) => d.lgd === district)?.name;

  // pooled over districts (or one district): city-days by category per year
  const pool = (y: number) => rows.filter((r) => +r.year === y && (!district || r.lgd_district_code === district));
  const catDays = (y: number, id: string) => sum(pool(y).map((r) => num(r[id])));
  const reported = (y: number) => sum(pool(y).map((r) => num(r.city_days_reported)));
  const share100 = (y: number) => { const rep = reported(y); return rep ? (sum(pool(y).map((r) => num(r.city_days_aqi_above_100))) / rep) * 100 : null; };
  const sorted = [...yr].filter((r) => num(r.city_days_aqi_above_100_pct) != null).sort((a, b) => (num(b.city_days_aqi_above_100_pct) ?? 0) - (num(a.city_days_aqi_above_100_pct) ?? 0));

  return (
    <DashShell entry={entry} onBack={onBack} code="BN-DASH-03" kicker="Environment · Air quality"
      title={<>How often is the air <em>unsafe</em>?</>}
      lead="Daily air quality index (AQI) readings from CPCB's national bulletin, pooled by district: how many days fell in each category from good to severe, which districts breathe the worst air, and whether it is getting better."
      caveat={<>Only districts with a CPCB-monitored city appear (25 of 36); the reading describes that city, not the whole district. Monitors were added over the years, so early years cover fewer places. {years[years.length - 1]} is a part year.</>}>
      <Controls>
        <Control label="Measure"><Select label="Measure" value={mid} onChange={setM} options={MEASURES.map((x) => ({ value: x.id, label: x.short }))} /></Control>
        <Control label="Year"><YearSlider value={year} years={years} onChange={setYear} format={(y) => (y === 2026 ? "2026 (part)" : String(y))} /></Control>
        <Control label="District"><Select label="District" value={district ?? ""} onChange={(v) => setDistrict(v || null)} options={[{ value: "", label: "All monitored districts" }, ...districts.map((d) => ({ value: d.lgd, label: d.name }))]} /></Control>
      </Controls>

      <Stats>
        <Stat label={`${year} · districts monitored`} value={yr.length} unit={`of 36`} sub={`${sum(yr.map((r) => num(r.city_days_reported))).toLocaleString("en-IN")} city-days reported`} />
        <Stat label={`${name ?? "All districts"} · AQI above 100`} value={fmt(share100(year), 1)} unit="% of days" sub="moderate, poor, very poor or severe" />
        <Stat label="Worst air" value={sorted[0]?.district ?? "—"} sub={sorted[0] ? `${fmt(num(sorted[0].city_days_aqi_above_100_pct), 1)}% of days above 100 (${sorted[0].cities})` : undefined} />
        <Stat label="Cleanest air" value={sorted[sorted.length - 1]?.district ?? "—"} sub={sorted.length ? `${fmt(num(sorted[sorted.length - 1].city_days_aqi_above_100_pct), 1)}% of days above 100` : undefined} />
      </Stats>

      <Grid>
        <Panel span={7} title={`${m.short}, ${year}`} code="MAP" note={m.help} source={<SourceLine entry={entry} extra={`${year}`} />}>
          <DistrictMap values={values} label={`${m.short} by district, ${year}`} selected={district} onSelect={setDistrict} format={f}
            scale={{ kind: "warm", breaks: "quantile", decimals: m.decimals, unit: m.unit }} />
        </Panel>
        <Panel span={5} title={`Ranking, ${year}`} code="RANK" note="Worst first. Hatched districts on the map have no monitor.">
          <Rank label={`Districts ranked by ${m.short}`} rows={yr.map((r) => ({ key: r.lgd_district_code, name: r.district, value: num(r[m.id]) }))} format={f} selected={district} onSelect={setDistrict} limit={15} />
        </Panel>

        <Panel span={7} title={`Days by AQI category, ${name ?? "all monitored districts"}`} code="CATEGORY"
          note="Every reported city-day sorted into CPCB's six AQI categories. Click a bar to show that year."
          right={<Segmented label="Bar shape" value={shape} onChange={setShape} options={[{ value: "share", label: "Share" }, { value: "days", label: "Days" }]} />}
          source={<SourceLine entry={entry} />}>
          <Bars label="City-days by AQI category per year" x={years} highlight={year} onPick={(y) => setYear(+y)} height={260} unit={shape === "share" ? "%" : "days"} decimals={shape === "share" ? 1 : 0}
            xFormat={(y) => (y === 2026 ? "2026*" : String(y))}
            stacks={CATS.map((c) => ({ label: c.label, color: c.color, values: years.map((y) => { const d = catDays(y, c.id); const rep = reported(y); return shape === "share" ? (rep ? (d / rep) * 100 : null) : d; }) }))} />
        </Panel>
        <Panel span={5} title="Share of days above AQI 100" code="TREND" note={name ? `${name} against all monitored districts pooled.` : "All monitored districts pooled. Select a district to compare."} source={<SourceLine entry={entry} />}>
          <LineChart label="Share of days with AQI above 100 per year" x={years} highlight={year} unit="%" decimals={1} yMin={0} height={260}
            xFormat={(y) => (y === 2026 ? "2026*" : String(y))}
            series={[
              ...(district ? [{ label: name ?? "", values: years.map(share100), color: "var(--accent)" }] : []),
              { label: "All monitored districts", values: years.map((y) => { const rs = rows.filter((r) => +r.year === y); const rep = sum(rs.map((r) => num(r.city_days_reported))); return rep ? (sum(rs.map((r) => num(r.city_days_aqi_above_100))) / rep) * 100 : null; }), color: district ? "var(--ink-soft)" : "var(--ink)" },
            ]} />
        </Panel>

        <Panel span={12} title={`Every monitored district, ${year}`} code="TABLE" note="Cities pooled into their district. Shares are of the days each city reported.">
          <div className="dk-table-wrap">
            <table className="dk-table">
              <thead><tr><th>District</th><th>Cities</th><th className="r">Days reported</th>{CATS.map((c) => <th key={c.id} className="r">{c.label.split(" (")[0]}</th>)}<th className="r">Above 100</th><th className="r">Avg AQI</th><th className="r">Worst</th></tr></thead>
              <tbody>
                {sorted.map((r) => {
                  const rep = num(r.city_days_reported) ?? 0;
                  return (
                    <tr key={r.lgd_district_code} className={r.lgd_district_code === district ? "is-sel" : ""} onClick={() => setDistrict(r.lgd_district_code === district ? null : r.lgd_district_code)} style={{ cursor: "pointer" }}>
                      <td>{r.district}</td><td className="soft">{r.cities}</td><td className="r">{fmt(rep)}</td>
                      {CATS.map((c) => <td key={c.id} className="r">{rep ? `${fmt(((num(r[c.id]) ?? 0) / rep) * 100, 0)}%` : "—"}</td>)}
                      <td className="r"><b>{fmt(num(r.city_days_aqi_above_100_pct), 1)}%</b></td><td className="r">{fmt(num(r.aqi_mean), 0)}</td><td className="r">{fmt(num(r.aqi_highest), 0)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      </Grid>
    </DashShell>
  );
}
