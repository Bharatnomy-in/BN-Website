// BN-DASH-07: solar potential: PV output by district and calendar month, and
// the annual solar resource (Global Solar Atlas 2.0, 1999–2018 climate).
import { useMemo } from "react";
import {
  DashShell, Controls, Control, Select, Stats, Stat, Grid, Panel, DistrictMap, Rank, LineChart,
  Loading, Failed, SourceLine, useJSON, dataUrl, useParam, parseIntIn, fmt, num, mean, MONTHS, MONTHS_LONG, STOPS, signed,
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

  return (
    <DashShell entry={entry} also={annualEntry ? [annualEntry] : []} onBack={onBack} code="BN-DASH-07" kicker="Energy · Solar potential"
      title={<>Where, and when, does the <em>sun</em> pay?</>}
      lead="How much electricity a standard solar panel would make in every Maharashtra district, month by month, from the Global Solar Atlas: the sunniest districts, the bright dry season and the deep monsoon dip that grid planners have to fill."
      caveat={<>Modelled long-term averages (1999–2018 climate) for 1 kWp of fixed panels at the best tilt, not measurements at any site. kWh/kWp/day × 365 ≈ yearly units per kW installed. Thane includes today's Palghar.</>}
      atlasQuery={{ year: month || undefined, district: district ?? undefined }}>
      <Controls>
        <Control label="Month"><Select label="Month" value={String(month)} onChange={(v) => setMonth(+v)} options={[{ value: "0", label: "Year average" }, ...M12.map((mo) => ({ value: String(mo), label: MONTHS_LONG[mo - 1] }))]} /></Control>
        <Control label="District"><Select label="District" value={district ?? ""} onChange={(v) => setDistrict(v || null)} options={[{ value: "", label: "All districts" }, ...districts.map((d) => ({ value: d.lgd, label: d.name }))]} /></Control>
      </Controls>

      <Stats>
        <Stat label="Sunniest district (year)" value={ranked[0]?.name} sub={`${fmt(ranked[0]?.v, 2)} kWh/kWp/day ≈ ${fmt((ranked[0]?.v ?? 0) * 365, 0)} kWh per kW a year`} />
        <Stat label="Least sunny district" value={ranked[ranked.length - 1]?.name} sub={`${fmt(ranked[ranked.length - 1]?.v, 2)} kWh/kWp/day`} />
        <Stat label="Best and worst month" value={`${MONTHS[best - 1]} / ${MONTHS[worst - 1]}`} sub={`state average ${fmt(stateCurve[best - 1], 2)} against ${fmt(stateCurve[worst - 1], 2)} kWh/kWp/day`} />
        <Stat label="Monsoon dip" value={signed(dip, 0)} unit="%" sub="July output against March, district average" />
      </Stats>

      <Grid>
        <Panel span={7} title={`PV output, ${label}`} code="MAP" note="Colours are fixed across all twelve months, so the monsoon shows as a paler map." source={<SourceLine entry={entry} extra={label.toUpperCase()} />}>
          <DistrictMap values={values} label={`Solar PV output by district, ${label}`} selected={district} onSelect={setDistrict} format={f}
            scale={{ kind: "warm", breaks: "quantile", decimals: 2, unit: "", domainValues: allVals }} />
        </Panel>
        <Panel span={5} title={`Ranking, ${label}`} code="RANK" note="Sunniest first.">
          <Rank label={`Districts ranked by PV output, ${label}`} rows={districts.map((d) => ({ key: d.lgd, name: d.name, value: values[d.lgd] }))} format={(v) => (v == null ? "no data" : fmt(v, 2))} selected={district} onSelect={setDistrict} limit={15} />
        </Panel>

        <Panel span={12} title="The solar year" code="SEASON" note={name ? `${name} against the 35-district average and the sunniest and least sunny districts.` : "35-district average, with the sunniest and least sunny districts. Select a district to add it."}
          source={<SourceLine entry={entry} />}>
          <LineChart label="PV output by calendar month" x={MONTHS} unit="kWh/kWp/day" decimals={2} height={260} highlight={month ? MONTHS[month - 1] : undefined}
            series={[
              ...(district ? [{ label: name ?? "", values: grid[district], color: "var(--accent)", width: 2.4 }] : []),
              { label: "35-district average", values: stateCurve, color: "var(--ink)" },
              { label: `${ranked[0]?.name} (sunniest)`, values: grid[ranked[0]?.lgd] ?? [], color: "var(--lens-eng)", dash: true },
              { label: `${ranked[ranked.length - 1]?.name} (least sunny)`, values: grid[ranked[ranked.length - 1]?.lgd] ?? [], color: "var(--ink-soft)", dash: true },
            ]} />
        </Panel>

        <Panel span={12} title="Every district, every month" code="CALENDAR" note="Daily output per kWp. Districts sorted by their year average; click a name to select it, a month heading to map it.">
          <div className="dk-heat" role="table" aria-label="PV output by district and month">
            <div className="row head" role="row"><span /> {M12.map((mo) => <button key={mo} type="button" className="cell label" style={{ all: "unset", cursor: "pointer", textAlign: "center", fontFamily: "var(--f-mono)", fontSize: 10, color: mo === month ? "var(--accent)" : "var(--ink-soft)" }} onClick={() => setMonth(mo === month ? 0 : mo)}>{MONTHS[mo - 1]}</button>)}</div>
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

        {annualEntry && annual.length ? (
          <Panel span={12} title="The annual solar resource" code="RESOURCE" note="District averages for the whole year: global horizontal irradiation (GHI, the sunlight falling on flat ground), direct normal irradiation (DNI, what concentrating plants use), PV output and the best fixed tilt."
            source={<SourceLine entry={annualEntry} />}>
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
