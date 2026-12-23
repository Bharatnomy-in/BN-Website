// BN-DASH-05: Maharashtra's electricity demand and supply, monthly, CEA power
// supply position reports (peak and energy), January 2013 onwards.
import { useMemo } from "react";
import {
  DashShell, Controls, Control, Select, Segmented, Stats, Stat, Grid, Live, Panel, LineChart, Bars,
  Loading, Failed, useJSON, dataUrl, useParam, parseOneOf, fmt, signed, num, mean, sum, MONTHS, HeatGrid,
} from "./kit";
import type { DashProps } from "./home";
import type { Entry } from "./kit";

type Row = { year: number; month: string; financial_year: string; peak_demand_mw: number | null; peak_met_mw: number | null; peak_shortage_mw: number | null; energy_requirement_mu: number | null; energy_supplied_mu: number | null; energy_shortage_mu: number | null; energy_shortage_pct: number | null };
const monthLabel = (m: string) => `${MONTHS[+m.slice(5) - 1]} ${m.slice(0, 4)}`;
const FY_ORDER = [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3];

export default function ElectricitySupply({ entries, onBack }: DashProps) {
  const e = entries[0];
  const load = useJSON<Row[]>(dataUrl(e));
  if (load.status === "loading") return <Loading what="electricity supply records" />;
  if (load.status === "error") return <Failed message={load.message} />;
  return <View rows={load.value} entry={e} onBack={onBack} />;
}

function View({ rows, entry, onBack }: { rows: Row[]; entry: Entry; onBack: () => void }) {
  const months = rows.map((r) => r.month);
  const fys = useMemo(() => [...new Set(rows.map((r) => r.financial_year))].sort(), [rows]);
  const fullFys = fys.filter((f) => rows.filter((r) => r.financial_year === f && r.peak_demand_mw != null).length >= 11);
  const [fy, setFy] = useParam("fy", fullFys[fullFys.length - 1] ?? fys[fys.length - 1], (s) => (fys.includes(s) ? s : null));
  const [span, setSpan] = useParam<"all" | "5y">("span", "all", parseOneOf(["all", "5y"] as const));
  const shown = span === "5y" ? rows.slice(-60) : rows;

  const fyRows = (f: string) => rows.filter((r) => r.financial_year === f);
  const fyPeak = (f: string) => Math.max(...fyRows(f).map((r) => r.peak_demand_mw ?? 0)) || null;
  const fyEnergy = (f: string) => { const rs = fyRows(f).filter((r) => r.energy_requirement_mu != null); return rs.length === 12 ? sum(rs.map((r) => r.energy_requirement_mu)) : null; };
  const record = rows.reduce((b, r) => ((r.peak_demand_mw ?? 0) > (b.peak_demand_mw ?? 0) ? r : b), rows[0]);
  const latest = [...rows].reverse().find((r) => r.peak_demand_mw != null)!;
  const prevFy = fys[fys.indexOf(fy) - 1];
  const growth = prevFy && fyPeak(fy) && fyPeak(prevFy) ? ((fyPeak(fy)! - fyPeak(prevFy)!) / fyPeak(prevFy)!) * 100 : null;
  const shortMonths = fyRows(fy).filter((r) => (r.peak_shortage_mw ?? 0) > 0).length;
  const first = fullFys[0];
  const recent = fullFys.slice(-3);


  // ---- analytics
  const yoy = (val: (f: string) => number | null) => fys.map((f, i) => { const a = i ? val(fys[i - 1]) : null, b = val(f); return a && b ? ((b - a) / a) * 100 : null; });
  const loadFactor = (f: string) => { const e = fyEnergy(f), p = fyPeak(f); const start = +f.slice(0, 4); const hrs = (new Date(start + 1, 2, 31).getTime() - new Date(start, 3, 1).getTime()) / 36e5 + 24; return e && p ? ((e * 1000) / hrs / p) * 100 : null; };
  const peakGrid = [...fys].reverse().map((f) => ({ key: f, name: `FY ${f}`, values: FY_ORDER.map((mo) => fyRows(f).find((r) => +r.month.slice(5) === mo)?.peak_demand_mw ?? null) }));

  return (
    <DashShell entry={entry} onBack={onBack} code="BN-DASH-05"
      title="Electricity demand & supply">
      <Stats>
        <Stat label={`Latest · ${monthLabel(latest.month)}`} value={fmt((latest.peak_demand_mw ?? 0) / 1000, 1)} unit="GW peak" />
        <Stat label="Record peak" value={fmt((record.peak_demand_mw ?? 0) / 1000, 1)} unit="GW" />
        <Stat label={`FY ${fy} · highest peak`} value={fmt((fyPeak(fy) ?? 0) / 1000, 1)} unit="GW" />
        <Stat label={`FY ${fy} · months short at peak`} value={shortMonths} unit="of 12" />
      </Stats>

      {/* the options and everything they change, together */}
      <Live>
      <Controls>
        <Control label="Financial year (detail)"><Select label="Financial year" value={fy} onChange={setFy} options={[...fys].reverse().map((f) => ({ value: f, label: `FY ${f}` }))} /></Control>
        <Control label="Monthly chart span"><Segmented label="Span" value={span} onChange={setSpan} options={[{ value: "all", label: "Since 2013" }, { value: "5y", label: "Last 5 years" }]} /></Control>
      </Controls>

      <Grid>
        <Panel span={12} title="Peak demand and peak met, every month">
          <LineChart label="Monthly peak demand and peak met" x={shown.map((r) => r.month)} xFormat={(m) => String(m).slice(0, 4)} unit="MW" height={280}
            series={[
              { label: "Peak demand", values: shown.map((r) => r.peak_demand_mw), color: "var(--ink)" },
              { label: "Peak met", values: shown.map((r) => r.peak_met_mw), color: "var(--accent)", dash: true },
            ]} />
        </Panel>
        <Panel span={6} title="Energy needed against energy supplied">
          <LineChart label="Monthly energy requirement and supplied" x={shown.map((r) => r.month)} xFormat={(m) => String(m).slice(0, 4)} unit="MU" height={250}
            series={[
              { label: "Requirement", values: shown.map((r) => r.energy_requirement_mu), color: "var(--ink)" },
              { label: "Supplied", values: shown.map((r) => r.energy_supplied_mu), color: "var(--accent)", dash: true },
            ]} />
        </Panel>
        <Panel span={6} title="Shortfall at the peak">
          <Bars label="Peak shortfall per month" x={shown.map((r) => r.month)} xFormat={(m) => String(m).slice(0, 4)} unit="MW" height={250}
            stacks={[{ label: "Peak not met", color: "var(--lens-clm)", values: shown.map((r) => r.peak_shortage_mw) }]} />
        </Panel>
        <Panel span={12} title={`FY ${fy}, month by month`}>
          <div className="dk-table-wrap" style={{ maxHeight: "none" }}>
            <table className="dk-table">
              <thead><tr><th>Month</th><th className="r">Peak demand MW</th><th className="r">Peak met MW</th><th className="r">Not met MW</th><th className="r">Energy needed MU</th><th className="r">Supplied MU</th><th className="r">Not supplied</th></tr></thead>
              <tbody>
                {fyRows(fy).map((r) => (
                  <tr key={r.month}>
                    <td>{monthLabel(r.month)}</td><td className="r">{fmt(r.peak_demand_mw)}</td><td className="r">{fmt(r.peak_met_mw)}</td><td className="r">{r.peak_shortage_mw ? fmt(r.peak_shortage_mw) : "0"}</td>
                    <td className="r">{r.energy_requirement_mu == null ? "—" : fmt(r.energy_requirement_mu)}</td><td className="r">{r.energy_supplied_mu == null ? "—" : fmt(r.energy_supplied_mu)}</td>
                    <td className="r">{r.energy_shortage_pct == null ? "—" : `${fmt(r.energy_shortage_pct, 1)}%`}</td>
                  </tr>
                ))}
                <tr><td><b>Year</b></td><td className="r"><b>{fmt(fyPeak(fy))}</b> (max)</td><td className="r">—</td><td className="r">{fmt(mean(fyRows(fy).map((r) => r.peak_shortage_mw)), 0)} (avg)</td>
                  <td className="r"><b>{fyEnergy(fy) == null ? "incomplete" : fmt(fyEnergy(fy))}</b></td><td className="r">{fyEnergy(fy) == null ? "—" : fmt(sum(fyRows(fy).map((r) => r.energy_supplied_mu)))}</td><td className="r">—</td></tr>
              </tbody>
            </table>
          </div>
        </Panel>
      </Grid>
      </Live>

      {/* the charts that stay the same */}
      <Grid>
        <Panel span={6} title="Highest peak each financial year">
          <Bars label="Highest peak demand per financial year" x={fys} highlight={fy} onPick={(f) => setFy(String(f))} unit="MW" height={250} xFormat={(f) => String(f).slice(2)}
            stacks={[{ label: "Peak demand", color: "var(--lens-eng)", values: fys.map(fyPeak) }]} />
        </Panel>
        <Panel span={6} title="The seasonal rhythm">
          <LineChart label="Peak demand by month of the financial year" x={FY_ORDER.map((m) => MONTHS[m - 1])} unit="MW" height={250}
            series={[...recent.reverse(), first].filter(Boolean).map((f, i) => ({
              label: `FY ${f}`, color: f === first ? "var(--ink-soft)" : ["var(--accent)", "var(--ink)", "var(--lens-clm)"][i], dash: f === first,
              values: FY_ORDER.map((m) => fyRows(f).find((r) => +r.month.slice(5) === m)?.peak_demand_mw ?? null),
            }))} />
        </Panel>
        <Panel span={6} title="Growth on the previous year">
          <Bars label="Year-on-year growth of peak demand and energy requirement" x={fys} highlight={fy} onPick={(f) => setFy(String(f))} unit="%" decimals={1} height={250} xFormat={(f) => String(f).slice(2)}
            stacks={[{ label: "Highest peak", color: "var(--lens-eng)", values: yoy(fyPeak) }]} />
        </Panel>
        <Panel span={6} title="Load factor: average demand as a share of the peak (complete years)">
          <Bars label="Annual load factor" x={fys} highlight={fy} onPick={(f) => setFy(String(f))} unit="%" decimals={1} height={250} xFormat={(f) => String(f).slice(2)}
            stacks={[{ label: "Load factor", color: "var(--accent)", values: fys.map(loadFactor) }]} />
        </Panel>
        <Panel span={12} title="Peak demand by month and financial year, MW">
          <HeatGrid label="Peak demand by financial year and month" rows={peakGrid} cols={FY_ORDER.map((m) => MONTHS[m - 1])} kind="warm" decimals={0} format={(v) => (v == null ? "no report" : `${fmt(v)} MW`)} selected={`${fy}`} onSelect={(f) => f && setFy(f)} showValues={false} />
        </Panel>
      </Grid>
    </DashShell>
  );
}
