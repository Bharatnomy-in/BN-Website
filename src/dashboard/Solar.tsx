// BN-DASH-07: solar potential: PV output by district and calendar month, and
// the annual solar resource (Global Solar Atlas 2.0, 1999–2018 climate).
import { useMemo } from "react";
import {
  DashShell, Controls, Control, Select, Stats, Stat, Grid, Live, Panel, DistrictMap, Rank, LineChart,
  Loading, Failed, useJSON, dataUrl, useParam, parseIntIn, fmt, num, mean, MONTHS, MONTHS_LONG, STOPS, signed, Scatter, useDistricts,
} from "./kit";
import type { DashProps } from "./home";
import type { Entry } from "./kit";
import { classify } from "../lib/atlas-shared";

type Monthly = { lgd_district_code: string; district: string; month_of_year: number | string; pvout_kwh_kwp_day: number | string | null };
type Annual = Record<string, string | number | null> & { lgd_district_code: string; district: string };
const M12 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

export default function Solar({ entries, onBack }: DashProps) {
  const e = entries.find((x) => x.slug === "solar-pv-monthly") ?? entries[0];
  const a = entries.find((x) => x.slug === "solar-resource");
  const load = useJSON<Monthly[]>(dataUrl(e));
  const annual = useJSON<Annual[]>(a ? dataUrl(a) : null);
  if (load.status === "loading") return <Loading what="solar records" />;
  if (load.status === "error") return <Failed message={load.message} />;
  return <View rows={load.value} annual={annual.status === "ready" ? annual.value : []} entry={e} annualEntry={a} onBack={onBack} />;
}

function View({ rows, annual, entry, annualEntry, onBack }: { rows: Monthly[]; annual: Annual[]; entry: Entry; annualEntry?: Entry; onBack: () => void }) {
  const districts = useMemo(() => [...new Map(rows.map((r) => [r.lgd_district_code, r.district])).entries()].map(([lgd, name]) => ({ lgd, name })).sort((a, b) => a.name.localeCompare(b.name)), [rows]);
  // year=1..12 is the calendar month (the Atlas uses the same key); 0 = year average
  const [month, setMonth] = useParam("year", 0, parseIntIn(0, 12));
  const [district, setDistrict] = useParam<string | null>("district", null, (s) => (districts.some((d) => d.lgd === s) ? s : null), (v) => v);
  const pv = (lgd: string, mo: number) => num(rows.find((r) => r.lgd_district_code === lgd && +r.month_of_year === mo)?.pvout_kwh_kwp_day);
  const grid = useMemo(() => Object.fromEntries(districts.map((d) => [d.lgd, M12.map((mo) => pv(d.lgd, mo))])), [districts, rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const yearAvg = (lgd: string) => mean(grid[lgd]);
  const values = Object.fromEntries(districts.map((d) => [d.lgd, month ? grid[d.lgd][month - 1] : yearAvg(d.lgd)]));
  const allVals = Object.values(grid).flat().filter((v): v is number => v != null);
  const stateCurve = M12.map((_, i) => mean(districts.map((d) => grid[d.lgd][i])));
  const best = M12[stateCurve.indexOf(Math.max(...(stateCurve as number[])))];
  const worst = M12[stateCurve.indexOf(Math.min(...(stateCurve as number[])))];
  const ranked = districts.map((d) => ({ ...d, v: yearAvg(d.lgd) ?? 0 })).sort((a, b) => b.v - a.v);
  const dip = (stateCurve[6]! / stateCurve[2]! - 1) * 100;
  const name = districts.find((d) => d.lgd === district)?.name;
  const label = month ? MONTHS_LONG[month - 1] : "Year average";
  const f = (v: number | null | undefined) => (v == null ? "no data" : `${fmt(v, 2)} kWh/kWp/day`);
  const heat = classify({ kind: "warm", breaks: "quantile", values: allVals, decimals: 2 });


  // ---- analytics
  const dlist = useDistricts();
  const lat = (lgd: string) => (dlist.status === "ready" ? dlist.value.find((d) => d.lgd === lgd)?.cy ?? null : null);
  const swing = districts.map((d) => { const v = grid[d.lgd].filter((x): x is number => x != null); const mu = mean(v); return { key: d.lgd, name: d.name, value: mu ? ((Math.max(...v) - Math.min(...v)) / mu) * 100 : null }; });
  const monsoonShare = districts.map((d) => { const v = grid[d.lgd]; const days = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]; const tot = v.reduce<number>((a, x, i) => a + (x ?? 0) * days[i], 0); const mon = [5, 6, 7, 8].reduce((a, i) => a + (v[i] ?? 0) * days[i], 0); return { key: d.lgd, name: d.name, value: tot ? (mon / tot) * 100 : null }; });

  return (
    <DashShell entry={entry} also={annualEntry ? [annualEntry] : []} onBack={onBack} code="BN-DASH-07"
      title="Solar potential"
      atlasQuery={{ year: month || undefined, district: district ?? undefined }}>
      <Stats>
        <Stat label="Sunniest district (year)" value={ranked[0]?.name} />
        <Stat label="Least sunny district" value={ranked[ranked.length - 1]?.name} />
        <Stat label="Best and worst month" value={`${MONTHS[best - 1]} / ${MONTHS[worst - 1]}`} />
        <Stat label="Monsoon dip" value={signed(dip, 0)} unit="%" />
      </Stats>

      {/* the options and everything they change, together */}
      <Live>
      <Controls>
        <Control label="Month"><Select label="Month" value={String(month)} onChange={(v) => setMonth(+v)} options={[{ value: "0", label: "Year average" }, ...M12.map((mo) => ({ value: String(mo), label: MONTHS_LONG[mo - 1] }))]} /></Control>
        <Control label="District"><Select label="District" value={district ?? ""} onChange={(v) => setDistrict(v || null)} options={[{ value: "", label: "All districts" }, ...districts.map((d) => ({ value: d.lgd, label: d.name }))]} /></Control>
      </Controls>

      <Grid>
        <Panel span={7} title={`PV output, ${label}`}>
          <DistrictMap values={values} label={`Solar PV output by district, ${label}`} selected={district} onSelect={setDistrict} format={f}
            scale={{ kind: "warm", breaks: "quantile", decimals: 2, unit: "", domainValues: allVals }} />
        </Panel>
        <Panel span={5} title={`Ranking, ${label}`}>
          <Rank relative label={`Districts ranked by PV output, ${label}`} rows={districts.map((d) => ({ key: d.lgd, name: d.name, value: values[d.lgd] }))} format={(v) => (v == null ? "no data" : fmt(v, 2))} selected={district} onSelect={setDistrict} limit={15} />
        </Panel>
        <Panel span={12} title="The solar year">
          <LineChart label="PV output by calendar month" x={MONTHS} unit="kWh/kWp/day" decimals={2} height={260} highlight={month ? MONTHS[month - 1] : undefined}
            series={[
              ...(district ? [{ label: name ?? "", values: grid[district], color: "var(--accent)", width: 2.4 }] : []),
              { label: "35-district average", values: stateCurve, color: "var(--ink)" },
              { label: `${ranked[0]?.name} (sunniest)`, values: grid[ranked[0]?.lgd] ?? [], color: "var(--lens-eng)", dash: true },
              { label: `${ranked[ranked.length - 1]?.name} (least sunny)`, values: grid[ranked[ranked.length - 1]?.lgd] ?? [], color: "var(--ink-soft)", dash: true },
            ]} />
        </Panel>
      </Grid>
      </Live>

      {/* the charts that stay the same */}
      <Grid>
        <Panel span={12} title="Every district, every month">
          <div className="dk-heat" role="table" aria-label="PV output by district and month">
            <div className="row head" role="row"><span /> {M12.map((mo) => <button key={mo} type="button" className="cell label" style={{ all: "unset", cursor: "pointer", textAlign: "center", fontFamily: "var(--f-text)", fontSize: 10, color: mo === month ? "var(--accent)" : "var(--ink-soft)" }} onClick={() => setMonth(mo === month ? 0 : mo)}>{MONTHS[mo - 1]}</button>)}</div>
            {ranked.map((d) => (
              <div key={d.lgd} role="row" className={`row${d.lgd === district ? " is-sel" : ""}`}>
                <span role="rowheader" onClick={() => setDistrict(d.lgd === district ? null : d.lgd)}>{d.name}</span>
                {grid[d.lgd].map((v, i) => {
                  const c = heat.color(v) ?? "transparent";
                  const dark = STOPS.warm.indexOf(c as never) >= 3;
                  return <span key={i} role="cell" className={`cell${dark ? " dark" : ""}`} style={{ background: c, outline: i + 1 === month ? "1px solid var(--ink)" : undefined }} title={`${d.name}, ${MONTHS_LONG[i]}: ${f(v)}`}>{fmt(v, 1)}</span>;
                })}
              </div>
            ))}
          </div>
        </Panel>
        <Panel span={6} title="Seasonal swing: best minus worst month, % of the average">
          <Rank label="Districts by seasonal swing in PV output" rows={swing} format={(v) => (v == null ? "—" : `${fmt(v, 0)}%`)} selected={district} onSelect={setDistrict} limit={12} />
        </Panel>
        <Panel span={6} title="Share of yearly output made in June–September">
          <Rank label="Districts by monsoon share of yearly PV output" rows={monsoonShare} format={(v) => (v == null ? "—" : `${fmt(v, 1)}%`)} selected={district} onSelect={setDistrict} limit={12} />
        </Panel>
        <Panel span={6} title="Latitude against yearly PV output">
          <Scatter label="District latitude against yearly PV output" xLabel="Latitude, °N" yLabel="PV output, kWh/kWp/day" xFmt={(v) => fmt(v, 1)} yFmt={(v) => fmt(v, 2)}
            points={districts.map((d) => ({ key: d.lgd, name: d.name, x: lat(d.lgd), y: yearAvg(d.lgd) }))} selected={district} onSelect={setDistrict} />
        </Panel>
        {annual.length ? (
          <Panel span={6} title="Air temperature against yearly PV output">
            <Scatter label="Air temperature against PV output" xLabel="Air temperature, °C" yLabel="PV output, kWh/kWp/day" xFmt={(v) => fmt(v, 1)} yFmt={(v) => fmt(v, 2)}
              points={annual.map((r) => ({ key: r.lgd_district_code, name: r.district, x: num(r.air_temperature_c), y: num(r.pvout_kwh_kwp_day) }))} selected={district} onSelect={setDistrict} />
          </Panel>
        ) : null}
        {annualEntry && annual.length ? (
          <Panel span={12} title="The annual solar resource">
            <div className="dk-table-wrap">
              <table className="dk-table">
                <thead><tr><th>District</th><th className="r">GHI kWh/m²/day</th><th className="r">DNI kWh/m²/day</th><th className="r">Diffuse</th><th className="r">PV output kWh/kWp/day</th><th className="r">Best tilt °</th><th className="r">Air temp °C</th></tr></thead>
                <tbody>
                  {[...annual].sort((a, b) => (num(b.pvout_kwh_kwp_day) ?? 0) - (num(a.pvout_kwh_kwp_day) ?? 0)).map((r) => (
                    <tr key={r.lgd_district_code} className={r.lgd_district_code === district ? "is-sel" : ""} onClick={() => setDistrict(r.lgd_district_code === district ? null : r.lgd_district_code)} style={{ cursor: "pointer" }}>
                      <td>{r.district}</td><td className="r">{fmt(num(r.ghi_kwh_m2_day), 2)}</td><td className="r">{fmt(num(r.dni_kwh_m2_day), 2)}</td><td className="r">{fmt(num(r.dif_kwh_m2_day), 2)}</td>
                      <td className="r"><b>{fmt(num(r.pvout_kwh_kwp_day), 2)}</b></td><td className="r">{fmt(num(r.optimum_tilt_deg), 0)}</td><td className="r">{fmt(num(r.air_temperature_c), 1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        ) : null}
      </Grid>
    </DashShell>
  );
}
