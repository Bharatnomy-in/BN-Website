// BN-DASH-01: the temperature dashboard. The interactive app (MapLibre map,
// filters, drawers) lives in Maharastra-Climate.tsx; this file puts it in the
// site's dashboard shell (context bar, header, source line).
import { DashShell, SourceLine } from "./kit";
import type { DashProps } from "./home";
import MaharashtraClimate from "./Maharastra-Climate";

export default function TemperatureDashboard({ entries, onBack }: DashProps) {
  const e = entries[0];
  const p = new URLSearchParams(location.search);
  return (
    <DashShell entry={e} onBack={onBack} code="BN-DASH-01" kicker="Climate · Temperature & heat"
      title={<>How hot has <em>Maharashtra</em> become?</>}
      lead="Seventy-four years of district temperature from IMD's gridded record: averages and extremes, heat-wave days and warm nights. Pick a measure and a year or period, select districts on the map, rank them, follow their trends and compare two periods."
      caveat={<>District averages of a 1° grid (about 110 km), so they smooth out the hottest afternoons. Read them as trends and comparisons between districts, not as station readings. Thane includes today's Palghar.</>}
      atlasQuery={{ metric: p.get("metric") ?? undefined, year: p.get("year") ?? undefined, district: p.get("district") ?? undefined }}>
      <div className="dk-app">
        <MaharashtraClimate />
      </div>
      <p className="dk-source label" style={{ border: 0, paddingInline: 0, paddingBottom: 80 }}><SourceLine entry={e} extra="DISTRICT INDICES COMPUTED BY BHARATNOMY" /></p>
    </DashShell>
  );
}
