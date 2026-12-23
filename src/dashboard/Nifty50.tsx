// BN-DASH-08: NIFTY 50, ten years of daily index levels (NSE), 5 Dec 2016 onwards.
//
// One self-contained dashboard. It is drawn with the same kit as the other
// dashboards (panels, stat strips, ink-outlined SVG charts), so fonts, colours,
// spacing, responsive behaviour and the light/dark theme all come from the site.
//
// Data: /data/nifty-50/NIFTY50_10Y_Master.json  (public/data/nifty-50/)
// Fields used: Date, Open, High, Low, Close. Everything else (previous close,
// change, returns, averages, volatility, drawdown) is computed here from those.
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { scaleBand, scaleLinear } from "d3-scale";
import {
  Controls, Control, Select, Segmented, Stats, Stat, Grid, Live, Panel, LineChart, HeatGrid, Rank,
  Loading, Failed, useJSON, u, useParam, parseIntIn, parseOneOf, fmt, signed, num, mean, MONTHS,
} from "./kit";
import type { DashProps } from "./home";

// ------------------------------------------------------------------ constants
const DATA_URL = u("/data/nifty-50/NIFTY50_10Y_Master.json");
const TITLE = "NIFTY 50 – Historical Market Dashboard";
const SUBTITLE = "Ten Years of Indian Equity Market Performance";
const BRAND = "Bharatnomy · Market data · NSE";
const TRADING_DAYS = 252;

const RANGES = ["1M", "3M", "6M", "1Y", "3Y", "5Y", "10Y", "ALL"] as const;
type RangeId = (typeof RANGES)[number];
const RANGE_MONTHS: Record<Exclude<RangeId, "ALL">, number> = { "1M": 1, "3M": 3, "6M": 6, "1Y": 12, "3Y": 36, "5Y": 60, "10Y": 120 };
const VIEWS = ["price", "ma"] as const;
type ViewId = (typeof VIEWS)[number];

// Larger, darker titles on the headline stat cards (this dashboard only).
const STAT_TITLES = `.nf-stats .label, .nf-stats > * > * > :first-child { font-size: 13px !important; font-weight: 700 !important; color: var(--ink) !important; line-height: 1.4; letter-spacing: 0.03em; }`;

const GAIN = "var(--lens-mac)";
const LOSS = "var(--lens-clm)";

// ---------------------------------------------------------------------- types
interface RawRow { Date?: unknown; Open?: unknown; High?: unknown; Low?: unknown; Close?: unknown }
interface Day {
  date: string; open: number | null; high: number | null; low: number | null; close: number;
  prev: number | null; chg: number | null; pct: number | null; hay: string;
}
interface Annual { year: number; start: number; end: number; ret: number; high: number; low: number; sessions: number; partial: boolean; note: string }
interface Monthly { year: number; month: number; ret: number; partial: boolean }
interface Rolling { label: string; years: number; values: (number | null)[] }
interface Analysis {
  days: Day[]; ma50: (number | null)[]; ma200: (number | null)[]; vol30: (number | null)[];
  annual: Annual[]; monthly: Monthly[]; roll: Rolling[];
}
interface Win {
  start: number; x: string[]; close: number[]; ma50: (number | null)[]; ma200: (number | null)[];
  dd: number[]; vol: (number | null)[];
  ret: number; cagr: number | null; years: number; vol_: number | null;
  maxDd: number; ddPeak: string; ddTrough: string; curDd: number;
  best: { pct: number; date: string } | null; worst: { pct: number; date: string } | null;
  up: number; down: number; flat: number; avgUp: number | null; avgDown: number | null; moves: number;
  bins: number[];
}
type Parsed = { days: Day[]; skipped: number } | { error: string };

// ---------------------------------------------------------------- date helpers
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (iso: string) => { const m = ISO.exec(iso); return m ? { y: +m[1], m: +m[2], d: +m[3] } : null; };
const longDate = (iso: string) => { const p = ymd(iso); return p ? `${p.d} ${MONTHS[p.m - 1]} ${p.y}` : iso; };
const monthYear = (y: number, m: number) => `${MONTHS[m - 1]} ${y}`;
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const dayNumber = (iso: string) => { const p = ymd(iso); return p ? Date.UTC(p.y, p.m - 1, p.d) / 864e5 : 0; };
/** The ISO date n months from iso (the day is clamped to the month's length). */
function shiftMonths(iso: string, n: number): string {
  const p = ymd(iso);
  if (!p) return iso;
  const t = p.y * 12 + (p.m - 1) + n;
  const y = Math.floor(t / 12), m = t - y * 12 + 1;
  return `${y}-${pad(m)}-${pad(Math.min(p.d, daysInMonth(y, m)))}`;
}
/** Index of the last session on or before iso, or -1. Days are sorted ascending. */
function lastOnOrBefore(days: Day[], iso: string): number {
  let lo = 0, hi = days.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (days[mid].date <= iso) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

// ------------------------------------------------------------- number helpers
const price = (v: unknown): number | null => { const n = num(v); return n != null && n > 0 ? n : null; };
const pc = (v: number | null | undefined, d = 2) => (v == null || Number.isNaN(v) ? "—" : `${signed(v, d)}%`);
const lv = (v: number | null | undefined, d = 2) => (v == null || Number.isNaN(v) ? "—" : fmt(v, d));
const tone = (v: number | null | undefined): string | undefined => (v == null || v === 0 ? undefined : v > 0 ? GAIN : LOSS);
const stdev = (xs: number[]): number | null => {
  if (xs.length < 2) return null;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
};
const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};
const notNull = (v: number | null): v is number => v != null;

// ----------------------------------------------------------------- data parse
function parseDays(raw: unknown): { days: Day[]; skipped: number } {
  if (!Array.isArray(raw)) throw new Error("The NIFTY 50 file is not a list of daily records.");
  const byDate = new Map<string, { open: number | null; high: number | null; low: number | null; close: number }>();
  let skipped = 0;
  for (const item of raw as (RawRow | null)[]) {
    const date = item && typeof item.Date === "string" ? item.Date.slice(0, 10) : "";
    const close = item ? price(item.Close) : null;
    if (!item || !ISO.test(date) || close == null) { skipped++; continue; }
    byDate.set(date, { open: price(item.Open), high: price(item.High), low: price(item.Low), close });
  }
  const dates = [...byDate.keys()].sort();
  if (dates.length < 2) throw new Error("The NIFTY 50 file has fewer than two usable daily records.");
  const days: Day[] = dates.map((date, i) => {
    const r = byDate.get(date)!;
    const prev = i ? byDate.get(dates[i - 1])!.close : null;
    const p = ymd(date)!;
    const hay = [date, longDate(date), monthYear(p.y, p.m), r.open, r.high, r.low, r.close]
      .map((v) => (typeof v === "number" ? v.toFixed(2) : v == null ? "" : String(v))).join(" ").toLowerCase();
    return { date, ...r, prev, chg: prev == null ? null : r.close - prev, pct: prev == null ? null : (r.close / prev - 1) * 100, hay };
  });
  return { days, skipped };
}

// ------------------------------------------------------------------- analysis
function sma(values: number[], w: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  let s = 0;
  for (let i = 0; i < values.length; i++) {
    s += values[i];
    if (i >= w) s -= values[i - w];
    if (i >= w - 1) out[i] = s / w;
  }
  return out;
}

function rollingVol(days: Day[], w: number): (number | null)[] {
  return days.map((_, i) => {
    if (i < w) return null;
    const win: number[] = [];
    for (let k = i - w + 1; k <= i; k++) { const p = days[k].pct; if (p != null) win.push(p); }
    const sd = win.length === w ? stdev(win) : null;
    return sd == null ? null : sd * Math.sqrt(TRADING_DAYS);
  });
}

/** Return over the trailing `years`, annualised, from the last close on or before the same date `years` earlier. */
function rollingReturn(days: Day[], years: number): (number | null)[] {
  const out: (number | null)[] = new Array(days.length).fill(null);
  let j = 0;
  for (let i = 0; i < days.length; i++) {
    const target = shiftMonths(days[i].date, -12 * years);
    if (target < days[0].date) continue;
    while (j + 1 <= i && days[j + 1].date <= target) j++;
    out[i] = ((days[i].close / days[j].close) ** (1 / years) - 1) * 100;
  }
  return out;
}

function analyse(days: Day[]): Analysis {
  const closes = days.map((d) => d.close);
  const lastDate = days[days.length - 1].date;

  const byYear = new Map<number, number[]>();
  const byMonth = new Map<string, number[]>();
  days.forEach((d, i) => {
    const p = ymd(d.date)!;
    if (!byYear.has(p.y)) byYear.set(p.y, []);
    byYear.get(p.y)!.push(i);
    const k = `${p.y}-${pad(p.m)}`;
    if (!byMonth.has(k)) byMonth.set(k, []);
    byMonth.get(k)!.push(i);
  });

  const annual: Annual[] = [];
  for (const [year, idx] of [...byYear.entries()].sort((a, b) => a[0] - b[0])) {
    const first = idx[0], last = idx[idx.length - 1];
    const prevIdx = byYear.get(year - 1);
    const hasBase = !!prevIdx;
    const start = hasBase ? closes[prevIdx![prevIdx!.length - 1]] : closes[first];
    const end = closes[last];
    const endsEarly = days[last].date < `${year}-12-25`;
    const partial = !hasBase || endsEarly;
    annual.push({
      year, start, end, ret: (end / start - 1) * 100, sessions: idx.length, partial,
      high: Math.max(...idx.map((i) => days[i].high ?? days[i].close)),
      low: Math.min(...idx.map((i) => days[i].low ?? days[i].close)),
      note: !hasBase ? `Part-year, from ${longDate(days[first].date)}` : endsEarly ? `Year to date, to ${longDate(days[last].date)}` : "",
    });
  }

  const monthly: Monthly[] = [];
  const keys = [...byMonth.keys()].sort();
  keys.forEach((k, n) => {
    const idx = byMonth.get(k)!;
    const last = idx[idx.length - 1];
    const p = ymd(days[last].date)!;
    const hasBase = n > 0;
    const start = hasBase ? closes[byMonth.get(keys[n - 1])![byMonth.get(keys[n - 1])!.length - 1]] : closes[idx[0]];
    monthly.push({ year: p.y, month: p.m, ret: (closes[last] / start - 1) * 100, partial: !hasBase || p.d < daysInMonth(p.y, p.m) - 4 });
  });

  const spanYears = (dayNumber(lastDate) - dayNumber(days[0].date)) / 365.25;
  const roll: Rolling[] = [1, 3, 5].filter((y) => y < spanYears).map((y) => ({ label: y === 1 ? "1-year" : `${y}-year, annualised`, years: y, values: rollingReturn(days, y) }));

  return { days, ma50: sma(closes, 50), ma200: sma(closes, 200), vol30: rollingVol(days, 30), annual, monthly, roll };
}

const H_INNER = 12, H_STEP = 0.5, H_LO = -3;
const histBin = (v: number) => (v < H_LO ? 0 : v >= H_LO + H_INNER * H_STEP ? H_INNER + 1 : Math.floor((v - H_LO) / H_STEP) + 1);

function windowOf(A: Analysis, range: RangeId): Win {
  const { days } = A, n = days.length;
  const j = range === "ALL" ? 0 : Math.max(0, lastOnOrBefore(days, shiftMonths(days[n - 1].date, -RANGE_MONTHS[range])));
  const s = days.slice(j);
  const close = s.map((d) => d.close);

  let peak = close[0], peakAt = 0, maxDd = 0, ddPeak = 0, ddTrough = 0;
  const dd = close.map((c, i) => {
    if (c > peak) { peak = c; peakAt = i; }
    const d = (c / peak - 1) * 100;
    if (d < maxDd) { maxDd = d; ddPeak = peakAt; ddTrough = i; }
    return d;
  });

  const moves = s.slice(1).filter((d): d is Day & { pct: number } => d.pct != null);
  const rets = moves.map((d) => d.pct);
  const bins = new Array<number>(H_INNER + 2).fill(0);
  for (const r of rets) bins[histBin(r)]++;
  const ups = rets.filter((r) => r > 0), downs = rets.filter((r) => r < 0);
  const years = (dayNumber(s[s.length - 1].date) - dayNumber(s[0].date)) / 365.25;
  const total = close[close.length - 1] / close[0];
  const sd = rets.length >= 10 ? stdev(rets) : null;
  const pick = (better: (a: number, b: number) => boolean) => moves.reduce<{ pct: number; date: string } | null>((b, d) => (!b || better(d.pct, b.pct) ? { pct: d.pct, date: d.date } : b), null);

  return {
    start: j, x: s.map((d) => d.date), close, ma50: A.ma50.slice(j), ma200: A.ma200.slice(j),
    dd, vol: A.vol30.slice(j),
    ret: (total - 1) * 100, cagr: years >= 1 ? (total ** (1 / years) - 1) * 100 : null, years,
    vol_: sd == null ? null : sd * Math.sqrt(TRADING_DAYS),
    maxDd, ddPeak: s[ddPeak].date, ddTrough: s[ddTrough].date, curDd: dd[dd.length - 1],
    best: pick((a, b) => a > b), worst: pick((a, b) => a < b),
    up: ups.length, down: downs.length, flat: rets.length - ups.length - downs.length,
    avgUp: mean(ups), avgDown: mean(downs), moves: rets.length, bins,
  };
}

// -------------------------------------------------------------------- charts
/** Vertical bars in the kit's chart style, coloured by sign, with a tooltip. */
function BarChart({ x, values, label, height = 240, title, value, note, tick = String, colorOf, faded, labels = false, onPick }: {
  x: string[]; values: (number | null)[]; label: string; height?: number;
  title: (i: number) => string; value: (v: number) => string; note?: (i: number) => string | undefined;
  tick?: (s: string) => string; colorOf?: (v: number, i: number) => string; faded?: (i: number) => boolean;
  labels?: boolean; onPick?: (i: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  const [tip, setTip] = useState<{ x: number; y: number; i: number } | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const m = { t: labels ? 20 : 12, r: 12, b: 26, l: 52 };
  const nums = values.filter(notNull);
  const lo = Math.min(0, ...nums), hi = Math.max(0, ...nums);
  const y = scaleLinear().domain([lo, hi === lo ? lo + 1 : hi]).nice().range([height - m.b, m.t]);
  const xb = scaleBand<number>().domain(x.map((_, i) => i)).range([m.l, W - m.r]).padding(0.18);
  const ticks = y.ticks(5), tstep = ticks.length > 1 ? ticks[1] - ticks[0] : 1;
  const dec = tstep < 0.1 ? 2 : tstep < 1 ? 1 : 0;
  const step = Math.max(1, Math.ceil(x.length / Math.max(3, Math.floor(W / 60))));
  const color = colorOf ?? ((v: number) => (v >= 0 ? GAIN : LOSS));

  return (
    <div className="dk-rel" ref={ref}>
      <svg className="dk-chart" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={label}>
        <g className="grid">{ticks.map((t) => <line key={t} x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} />)}</g>
        <g className="axis">
          {ticks.map((t) => <text key={t} x={m.l - 6} y={y(t)} dy="0.32em" textAnchor="end">{fmt(t, dec)}</text>)}
          {x.map((v, i) => (i % step === 0 ? <text key={i} x={(xb(i) ?? 0) + xb.bandwidth() / 2} y={height - 8} textAnchor="middle">{tick(v)}</text> : null))}
        </g>
        {x.map((_, i) => {
          const v = values[i];
          if (v == null) return null;
          const bx = xb(i) ?? 0;
          return (
            <g key={i} opacity={faded?.(i) ? 0.55 : 1} style={onPick ? { cursor: "pointer" } : undefined} onClick={() => onPick?.(i)}
              onMouseMove={(e) => {
                const r = ref.current?.getBoundingClientRect();
                if (r) setTip({ x: Math.max(0, Math.min(e.clientX - r.left + 14, r.width - 170)), y: e.clientY - r.top + 14, i });
              }}
              onMouseLeave={() => setTip(null)}>
              <rect x={bx} width={xb.bandwidth()} y={Math.min(y(v), y(0))} height={Math.max(1, Math.abs(y(v) - y(0)))} fill={color(v, i)} stroke="var(--bar-edge)" strokeWidth={0.5} />
              {labels && xb.bandwidth() >= 30 ? <text x={bx + xb.bandwidth() / 2} y={v >= 0 ? y(v) - 4 : y(v) + 12} textAnchor="middle">{signed(v, 1)}</text> : null}
            </g>
          );
        })}
        <line x1={m.l} x2={W - m.r} y1={y(0)} y2={y(0)} stroke="var(--ink)" />
      </svg>
      {tip && values[tip.i] != null ? (
        <div className="dk-tip" style={{ left: tip.x, top: tip.y }}>
          <span className="label">{title(tip.i)}</span>
          <b className="num">{value(values[tip.i] as number)}</b>
          {note?.(tip.i) ? <span style={{ display: "block" }}>{note(tip.i)}</span> : null}
        </div>
      ) : null}
    </div>
  );
}

/** Label / value pairs, in the kit's profile list. */
function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return <div className="dk-profile"><dl>{rows.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl></div>;
}
const Signed = ({ v, d = 2 }: { v: number | null | undefined; d?: number }) => <span style={{ color: tone(v) }}>{pc(v, d)}</span>;

// --------------------------------------------------------------- data table
type SortKey = "date" | "open" | "high" | "low" | "close" | "prev" | "chg" | "pct";
const COLS: { key: SortKey; label: string }[] = [
  { key: "date", label: "Date" }, { key: "open", label: "Open" }, { key: "high", label: "High" }, { key: "low", label: "Low" },
  { key: "close", label: "Close" }, { key: "prev", label: "Prev close" }, { key: "chg", label: "Change" }, { key: "pct", label: "Change %" },
];
const sortValue = (d: Day, k: SortKey): string | number | null => (k === "date" ? d.date : d[k]);
const INPUT: CSSProperties = { font: "inherit", color: "var(--ink)", background: "var(--paper)", border: "var(--hair)", borderRadius: 0, padding: "8px 10px", minHeight: 40, minWidth: 0, width: "min(380px, 100%)" };
const HEAD_BTN: CSSProperties = { background: "none", border: 0, padding: 0, margin: 0, font: "inherit", color: "inherit", letterSpacing: "inherit", textTransform: "inherit", cursor: "pointer", whiteSpace: "nowrap" };
const PAGE_SIZES = ["10", "25", "50", "100"];

function HistoryTable({ days }: { days: Day[] }) {
  const [q, setQ] = useState("");
  const [key, setKey] = useState<SortKey>("date");
  const [dir, setDir] = useState<"asc" | "desc">("desc");
  const [size, setSize] = useState("25");
  const [page, setPage] = useState(0);

  const rows = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = words.length ? days.filter((d) => words.every((w) => d.hay.includes(w))) : days.slice();
    const sign = dir === "asc" ? 1 : -1;
    return hit.sort((a, b) => {
      const av = sortValue(a, key), bv = sortValue(b, key);
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      return (av < bv ? -1 : av > bv ? 1 : 0) * sign;
    });
  }, [days, q, key, dir]);

  const per = Number(size);
  const pages = Math.max(1, Math.ceil(rows.length / per));
  const at = Math.min(page, pages - 1);
  const shown = rows.slice(at * per, at * per + per);
  const sortBy = (k: SortKey) => { if (k === key) setDir(dir === "asc" ? "desc" : "asc"); else { setKey(k); setDir("desc"); } setPage(0); };
  const off: CSSProperties = { opacity: 0.4, cursor: "not-allowed" };

  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--s-3) var(--s-5)", alignItems: "end", marginBottom: "var(--s-4)" }}>
        <label className="dk-control" style={{ flex: "1 1 260px" }}>
          <span className="label soft">Search</span>
          <input type="search" style={INPUT} value={q} autoComplete="off" aria-label="Search the historical data"
            placeholder="A date or a level, e.g. 2020-03, mar 2020, 8128" onChange={(e) => { setQ(e.target.value); setPage(0); }} />
        </label>
        <label className="dk-control">
          <span className="label soft">Rows per page</span>
          <Select label="Rows per page" value={size} options={PAGE_SIZES.map((s) => ({ value: s, label: s }))} onChange={(v) => { setSize(v); setPage(0); }} />
        </label>
      </div>
      <div className="dk-table-wrap" style={{ maxHeight: "none" }}>
        <table className="dk-table" style={{ minWidth: 760 }}>
          <thead>
            <tr>
              {COLS.map((c) => (
                <th key={c.key} className={c.key === "date" ? undefined : "r"} aria-sort={c.key === key ? (dir === "asc" ? "ascending" : "descending") : "none"}>
                  <button type="button" style={HEAD_BTN} onClick={() => sortBy(c.key)}>{c.label}{c.key === key ? (dir === "asc" ? " ▲" : " ▼") : ""}</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((d) => (
              <tr key={d.date}>
                <td className="num" style={{ whiteSpace: "nowrap" }}>{longDate(d.date)}</td>
                <td className="r">{lv(d.open)}</td><td className="r">{lv(d.high)}</td><td className="r">{lv(d.low)}</td>
                <td className="r"><b>{lv(d.close)}</b></td><td className="r">{lv(d.prev)}</td>
                <td className="r" style={{ color: tone(d.chg) }}>{d.chg == null ? "—" : signed(d.chg, 2)}</td>
                <td className="r" style={{ color: tone(d.pct) }}>{pc(d.pct)}</td>
              </tr>
            ))}
            {!shown.length ? <tr><td colSpan={COLS.length} className="soft">No session matches “{q}”.</td></tr> : null}
          </tbody>
        </table>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--s-3)", justifyContent: "space-between", alignItems: "center", marginTop: "var(--s-4)" }}>
        <p className="label soft" aria-live="polite">
          {rows.length ? `${fmt(at * per + 1)}–${fmt(Math.min(rows.length, at * per + per))} of ${fmt(rows.length)} sessions` : "0 sessions"}{q ? ` · filtered from ${fmt(days.length)}` : ""}
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--s-2)", alignItems: "center" }}>
          <button type="button" className="btn btn--small" disabled={at === 0} style={at === 0 ? off : undefined} onClick={() => setPage(0)}><span>First</span></button>
          <button type="button" className="btn btn--small" disabled={at === 0} style={at === 0 ? off : undefined} onClick={() => setPage(at - 1)}><span>Previous</span></button>
          <span className="label">Page {fmt(at + 1)} of {fmt(pages)}</span>
          <button type="button" className="btn btn--small" disabled={at >= pages - 1} style={at >= pages - 1 ? off : undefined} onClick={() => setPage(at + 1)}><span>Next</span></button>
          <button type="button" className="btn btn--small" disabled={at >= pages - 1} style={at >= pages - 1 ? off : undefined} onClick={() => setPage(pages - 1)}><span>Last</span></button>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ the page
export default function Nifty50({ onBack }: DashProps) {
  const load = useJSON<unknown>(DATA_URL);
  const parsed = useMemo<Parsed | null>(() => {
    if (load.status !== "ready") return null;
    try { return parseDays(load.value); } catch (e) { return { error: e instanceof Error ? e.message : String(e) }; }
  }, [load]);
  if (load.status === "loading") return <Loading what="NIFTY 50 history" />;
  if (load.status === "error") return <Failed message={`${load.message}. The file should be at ${DATA_URL}.`} />;
  if (!parsed) return <Loading what="NIFTY 50 history" />;
  if ("error" in parsed) return <Failed message={parsed.error} />;
  return <View days={parsed.days} skipped={parsed.skipped} onBack={onBack} />;
}

function View({ days, skipped, onBack }: { days: Day[]; skipped: number; onBack: () => void }) {
  useEffect(() => { const was = document.title; document.title = `${TITLE} · Bharatnomy`; return () => { document.title = was; }; }, []);

  const A = useMemo(() => analyse(days), [days]);
  const first = days[0], last = days[days.length - 1], prev = days[days.length - 2];
  const yearsList = A.annual.map((a) => a.year);
  const [range, setRange] = useParam<RangeId>("range", "ALL", parseOneOf(RANGES));
  const [view, setView] = useParam<ViewId>("overlay", "price", parseOneOf(VIEWS));
  const [year, setYear] = useParam<number>("year", yearsList[yearsList.length - 1], parseIntIn(yearsList[0], yearsList[yearsList.length - 1]));
  const W = useMemo(() => windowOf(A, range), [A, range]);

  // ---- headline figures
  const k52 = useMemo(() => {
    const from = lastOnOrBefore(days, shiftMonths(last.date, -12)) + 1;
    let hi = { v: -Infinity, date: last.date }, lo = { v: Infinity, date: last.date };
    for (let i = from; i < days.length; i++) {
      const h = days[i].high ?? days[i].close, l = days[i].low ?? days[i].close;
      if (h > hi.v) hi = { v: h, date: days[i].date };
      if (l < lo.v) lo = { v: l, date: days[i].date };
    }
    return { hi, lo };
  }, [days, last.date]);
  const spanYears = (dayNumber(last.date) - dayNumber(first.date)) / 365.25;
  const totalRet = (last.close / first.close - 1) * 100;
  const spanLabel = Math.abs(spanYears - Math.round(spanYears)) < 0.1 ? `${Math.round(spanYears)}-year` : `${fmt(spanYears, 1)}-year`;

  // ---- annual
  const complete = A.annual.filter((a) => !a.partial);
  const bestYear = complete.reduce<Annual | null>((b, a) => (!b || a.ret > b.ret ? a : b), null);
  const worstYear = complete.reduce<Annual | null>((b, a) => (!b || a.ret < b.ret ? a : b), null);
  const posYears = complete.filter((a) => a.ret > 0).length;
  const negYears = complete.filter((a) => a.ret < 0).length;
  const cagrAll = spanYears >= 1 ? ((last.close / first.close) ** (1 / spanYears) - 1) * 100 : null;
  const partialNotes = A.annual.filter((a) => a.partial);

  // ---- monthly
  const cm = A.monthly.filter((m) => !m.partial);
  const bestMonth = cm.reduce<Monthly | null>((b, m) => (!b || m.ret > b.ret ? m : b), null);
  const worstMonth = cm.reduce<Monthly | null>((b, m) => (!b || m.ret < b.ret ? m : b), null);
  const posMonths = cm.filter((m) => m.ret > 0).length;
  const monthAt = (y: number, mo: number) => A.monthly.find((m) => m.year === y && m.month === mo) ?? null;
  const heatRows = [...yearsList].reverse().map((y) => ({ key: String(y), name: String(y), values: MONTHS.map((_, i) => monthAt(y, i + 1)?.ret ?? null) }));
  const seasonal = MONTHS.map((_, i) => { const v = cm.filter((m) => m.month === i + 1); return { avg: mean(v.map((m) => m.ret)), pos: v.filter((m) => m.ret > 0).length, n: v.length }; });
  const yearMonths = MONTHS.map((_, i) => monthAt(year, i + 1));

  // ---- chart labels
  const rangeText = range === "ALL" ? "all data" : range;
  const histX = W.bins.map((_, i) => (i === 0 ? `< ${signed(H_LO, 0)}` : i === H_INNER + 1 ? `≥ ${signed(H_LO + H_INNER * H_STEP, 0)}` : signed(H_LO + (i - 1) * H_STEP, 1)));
  const histTitle = (i: number) => (i === 0 ? `Below ${signed(H_LO, 1)}%` : i === H_INNER + 1 ? `${signed(H_LO + H_INNER * H_STEP, 1)}% or more` : `${signed(H_LO + (i - 1) * H_STEP, 1)}% to under ${signed(H_LO + i * H_STEP, 1)}%`);
  const histNegative = (i: number) => (i === 0 ? true : i === H_INNER + 1 ? false : H_LO + (i - 1) * H_STEP < 0);
  const closeSeries = [{ label: "Close", values: W.close as (number | null)[], color: "var(--ink)", width: W.close.length > 400 ? 1.4 : 2 }];
  const priceSeries = view === "ma"
    ? [...closeSeries, { label: "50-day average", values: W.ma50, color: "var(--accent)", width: 1.6 }, { label: "200-day average", values: W.ma200, color: "var(--lens-clm)", width: 1.6 }]
    : closeSeries;

  const rollStats = A.roll.map((r) => {
    const v = r.values.filter(notNull);
    return { r, latest: r.values[r.values.length - 1], med: median(v), hi: v.length ? Math.max(...v) : null, lo: v.length ? Math.min(...v) : null, pos: v.length ? (v.filter((x) => x > 0).length / v.length) * 100 : null };
  });

  return (
    <div className="dk" data-lens="eqt">
      <div className="dk-sheet">
        <nav className="dk-context" aria-label="Where you are">
          <p className="dk-crumbs label">
            <button type="button" onClick={onBack}>Dashboards</button><span aria-hidden="true">/</span>
            <span>NSE</span>
          </p>
          <div className="dk-actions">
            <a className="btn btn--small" href={DATA_URL} download><span>Data (JSON)</span></a>
          </div>
        </nav>
        <header className="dk-head">
          <p className="label soft">{BRAND}</p>
          <h1>{TITLE}</h1>
          <p className="dk-sub">{SUBTITLE}</p>
        </header>

        <style>{STAT_TITLES}</style>
        <div className="nf-stats" style={{ display: "contents" }}>
          <Stats>
            <Stat label={`Latest close · ${longDate(last.date)}`} value={lv(last.close)} />
            <Stat label={`Previous close · ${longDate(prev.date)}`} value={lv(prev.close)} />
            <Stat label={`Daily change · ${last.chg == null ? "—" : signed(last.chg, 2)} pts`} value={<span style={{ color: tone(last.pct) }}>{signed(last.pct, 2)}</span>} unit="%" />
            <Stat label="Total trading sessions" value={fmt(days.length)} unit="sessions" />
          </Stats>
          <Stats>
            <Stat label={`52-week high · ${longDate(k52.hi.date)}`} value={lv(k52.hi.v)} />
            <Stat label={`52-week low · ${longDate(k52.lo.date)}`} value={lv(k52.lo.v)} />
            <Stat label={`Starting value · ${longDate(first.date)}`} value={lv(first.close)} />
            <Stat label={`${spanLabel} total return`} value={<span style={{ color: tone(totalRet) }}>{signed(totalRet, 1)}</span>} unit="%" />
          </Stats>
        </div>

        {/* the options and everything they change, together */}
        <Live>
        <Controls>
          <Control label="Time range">
            <div style={{ maxWidth: "100%", overflowX: "auto" }}>
              <Segmented label="Time range" value={range} onChange={setRange} options={RANGES.map((r) => ({ value: r, label: r }))} />
            </div>
          </Control>
          <Control label="Price chart">
            <Segmented label="Price chart" value={view} onChange={setView} options={[{ value: "price", label: "Close" }, { value: "ma", label: "+ 50 / 200-day" }]} />
          </Control>
        </Controls>

        <Grid>
          <Panel span={12} title={`NIFTY 50 closing value · ${rangeText}`}>
            <LineChart label={`NIFTY 50 closing value, ${rangeText}`} x={W.x} xFormat={(d) => longDate(String(d))} series={priceSeries} decimals={2} height={340} />
            <p className="label soft" style={{ marginTop: 8 }}>{longDate(W.x[0])} – {longDate(W.x[W.x.length - 1])} · {fmt(W.x.length)} sessions · {pc(W.ret, 1)} over the period</p>
          </Panel>

          <Panel span={7} title={`Drawdown from the previous peak · ${rangeText}`}>
            <LineChart label={`Drawdown from peak, ${rangeText}`} x={W.x} xFormat={(d) => longDate(String(d))} zero unit="%" decimals={2} height={250}
              series={[{ label: "Below peak", values: W.dd, color: "var(--lens-clm)", width: W.dd.length > 400 ? 1.3 : 1.8 }]} />
          </Panel>
          <Panel span={5} title={`The period in numbers · ${rangeText}`}>
            <Facts rows={[
              ["Return over the period", <Signed key="r" v={W.ret} />],
              ["Annualised return (CAGR)", W.cagr == null ? "needs 1 year+" : <Signed key="c" v={W.cagr} />],
              ["Volatility, annualised", W.vol_ == null ? "—" : `${fmt(W.vol_, 1)}%`],
              ["Maximum drawdown", <span key="m" style={{ color: W.maxDd < 0 ? LOSS : undefined }}>{pc(W.maxDd, 1)}</span>],
              ["Peak → trough", W.maxDd < 0 ? `${longDate(W.ddPeak)} → ${longDate(W.ddTrough)}` : "none"],
              ["Now below period peak", <span key="d" style={{ color: W.curDd < 0 ? LOSS : undefined }}>{pc(W.curDd, 1)}</span>],
              ["Best day", W.best ? <span key="b"><Signed v={W.best.pct} /> · {longDate(W.best.date)}</span> : "—"],
              ["Worst day", W.worst ? <span key="w"><Signed v={W.worst.pct} /> · {longDate(W.worst.date)}</span> : "—"],
              ["Up / down sessions", `${fmt(W.up)} / ${fmt(W.down)}${W.flat ? ` / ${fmt(W.flat)} flat` : ""}`],
              ["Average up / down day", <span key="a"><Signed v={W.avgUp} /> / <Signed v={W.avgDown} /></span>],
            ]} />
          </Panel>

          <Panel span={7} title={`Volatility: 30-session, annualised · ${rangeText}`}>
            <LineChart label={`Rolling 30-session volatility, ${rangeText}`} x={W.x} xFormat={(d) => longDate(String(d))} unit="%" decimals={1} height={240}
              series={[{ label: "30-session volatility", values: W.vol, color: "var(--accent)", width: W.vol.length > 400 ? 1.4 : 1.8 }]} />
          </Panel>
          <Panel span={5} title={`Daily gains and losses · ${rangeText}`}>
            <BarChart label={`Distribution of daily returns, ${rangeText}`} x={histX} values={W.bins} height={240} labels={false}
              title={histTitle} value={(v) => `${fmt(v)} sessions`} note={(i) => `${fmt(W.moves ? (W.bins[i] / W.moves) * 100 : 0, 1)}% of sessions`}
              colorOf={(_, i) => (histNegative(i) ? LOSS : GAIN)} tick={(s) => s} />
            <p className="label soft" style={{ marginTop: 8 }}>Sessions by size of the day’s move, in 0.5% steps</p>
          </Panel>
        </Grid>
        </Live>

        <Grid>
          <Panel span={7} title="Rolling returns, full history">
            {A.roll.length ? (
              <LineChart label="Rolling 1, 3 and 5-year returns" x={days.map((d) => d.date)} xFormat={(d) => longDate(String(d))} zero unit="%" decimals={1} height={270}
                series={A.roll.map((r, i) => ({ label: r.label, values: r.values, color: ["var(--ink-soft)", "var(--accent)", "var(--lens-clm)"][i], width: 1.6 }))} />
            ) : <p className="dk-empty">Rolling returns need at least one year of data.</p>}
          </Panel>
          <Panel span={5} title="Rolling returns, summary">
            <div className="dk-table-wrap" style={{ maxHeight: "none" }}>
              <table className="dk-table" style={{ minWidth: 420 }}>
                <thead><tr><th>Window</th><th className="r">Now</th><th className="r">Median</th><th className="r">Best</th><th className="r">Worst</th><th className="r">Positive</th></tr></thead>
                <tbody>
                  {rollStats.map(({ r, latest, med, hi, lo, pos }) => (
                    <tr key={r.years}>
                      <td>{r.years}-year</td>
                      <td className="r" style={{ color: tone(latest) }}>{pc(latest, 1)}</td><td className="r">{pc(med, 1)}</td>
                      <td className="r">{pc(hi, 1)}</td><td className="r">{pc(lo, 1)}</td><td className="r">{pos == null ? "—" : `${fmt(pos, 0)}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="label soft" style={{ marginTop: 8 }}>3 and 5-year windows are annualised. “Positive” is the share of days on which the window’s return was above zero.</p>
          </Panel>

          <Panel span={7} title="Annual returns, calendar years">
            <BarChart label="NIFTY 50 return by calendar year" x={A.annual.map((a) => String(a.year))} values={A.annual.map((a) => a.ret)} height={270} labels
              title={(i) => String(A.annual[i].year)} value={(v) => pc(v, 2)} note={(i) => A.annual[i].note || `${fmt(A.annual[i].start)} → ${fmt(A.annual[i].end)}`}
              faded={(i) => A.annual[i].partial} onPick={(i) => setYear(A.annual[i].year)} />
            <p className="label soft" style={{ marginTop: 8 }}>Faded bars are part-years. Select a year to see its months below.</p>
          </Panel>
          <Panel span={5} title="Year-wise performance at a glance">
            <Facts rows={[
              ["Best year", bestYear ? <span key="b">{bestYear.year} · <Signed v={bestYear.ret} /></span> : "—"],
              ["Worst year", worstYear ? <span key="w">{worstYear.year} · <Signed v={worstYear.ret} /></span> : "—"],
              ["Positive years", `${posYears} of ${complete.length}`],
              ["Negative years", `${negYears} of ${complete.length}`],
              ["Average calendar-year return", <Signed key="a" v={mean(complete.map((a) => a.ret))} />],
              [`Compound annual return, ${spanLabel}`, <Signed key="c" v={cagrAll} />],
              ...partialNotes.map((a): [string, ReactNode] => [String(a.year), <span key={a.year}><Signed v={a.ret} /> · {a.note}</span>]),
            ]} />
            <p className="label soft" style={{ marginTop: 8 }}>Best, worst and counts use full calendar years only.</p>
          </Panel>

          <Panel span={5} title="Years ranked by return">
            <Rank label="Calendar years ranked by return" rows={A.annual.map((a) => ({ key: String(a.year), name: `${a.year}${a.partial ? " *" : ""}`, value: a.ret }))}
              format={(v) => pc(v, 1)} selected={String(year)} onSelect={(k) => { if (k) setYear(+k); }} />
            <p className="label soft" style={{ marginTop: 8 }}>* part-year</p>
          </Panel>
          <Panel span={7} title="Year by year">
            <div className="dk-table-wrap" style={{ maxHeight: "none" }}>
              <table className="dk-table" style={{ minWidth: 560 }}>
                <thead><tr><th>Year</th><th className="r">Start</th><th className="r">End</th><th className="r">Return</th><th className="r">High</th><th className="r">Low</th><th className="r">Sessions</th></tr></thead>
                <tbody>
                  {[...A.annual].reverse().map((a) => (
                    <tr key={a.year} className={a.year === year ? "is-sel" : ""}>
                      <td>{a.year}{a.partial ? " *" : ""}</td>
                      <td className="r">{lv(a.start)}</td><td className="r">{lv(a.end)}</td>
                      <td className="r" style={{ color: tone(a.ret) }}>{pc(a.ret, 2)}</td>
                      <td className="r">{lv(a.high)}</td><td className="r">{lv(a.low)}</td><td className="r">{fmt(a.sessions)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="label soft" style={{ marginTop: 8 }}>Start is the previous year’s last close; High and Low are intraday.</p>
          </Panel>

          <Panel span={12} title="Monthly returns, every year">
            <HeatGrid label="NIFTY 50 monthly returns by year" rows={heatRows} cols={[...MONTHS]} kind="wetdry" breaks="diverging-symmetric" decimals={1}
              format={(v) => (v == null ? "no data" : pc(v, 2))} selected={String(year)} onSelect={(k) => { if (k) setYear(+k); }} />
            <p className="label soft" style={{ marginTop: 8 }}>Month-end close against the previous month-end close. Teal is a gain, brown a loss. {A.monthly[0] ? `${monthYear(A.monthly[0].year, A.monthly[0].month)} and ${monthYear(A.monthly[A.monthly.length - 1].year, A.monthly[A.monthly.length - 1].month)} are part-months.` : ""}</p>
          </Panel>

          <Panel span={7} title={`Monthly returns, ${year}`}
            right={<Select label="Year" value={String(year)} onChange={(v) => setYear(+v)} options={[...yearsList].reverse().map((y) => ({ value: String(y), label: String(y) }))} />}>
            <BarChart label={`NIFTY 50 monthly returns in ${year}`} x={[...MONTHS]} values={yearMonths.map((m) => m?.ret ?? null)} height={250} labels
              title={(i) => monthYear(year, i + 1)} value={(v) => pc(v, 2)} note={(i) => (yearMonths[i]?.partial ? "Part-month" : undefined)} faded={(i) => !!yearMonths[i]?.partial} />
          </Panel>
          <Panel span={5} title="Monthly performance at a glance">
            <Facts rows={[
              ["Positive months", cm.length ? `${posMonths} of ${cm.length} (${fmt((posMonths / cm.length) * 100, 0)}%)` : "—"],
              ["Negative months", cm.length ? `${cm.filter((m) => m.ret < 0).length} of ${cm.length}` : "—"],
              ["Average month", <Signed key="a" v={mean(cm.map((m) => m.ret))} />],
              ["Best month", bestMonth ? <span key="b">{monthYear(bestMonth.year, bestMonth.month)} · <Signed v={bestMonth.ret} /></span> : "—"],
              ["Worst month", worstMonth ? <span key="w">{monthYear(worstMonth.year, worstMonth.month)} · <Signed v={worstMonth.ret} /></span> : "—"],
            ]} />
            <p className="label soft" style={{ marginTop: 8 }}>Full calendar months only.</p>
          </Panel>

          <Panel span={12} title="Average return by calendar month">
            <BarChart label="Average NIFTY 50 return by calendar month" x={[...MONTHS]} values={seasonal.map((s) => s.avg)} height={240} labels
              title={(i) => `Average ${MONTHS[i]}`} value={(v) => pc(v, 2)} note={(i) => `${seasonal[i].pos} of ${seasonal[i].n} months positive`} />
          </Panel>

          <Panel span={12} title="Historical data">
            <HistoryTable days={days} />
          </Panel>

          <Panel span={12} title="Notes and method">
            <div className="soft" style={{ display: "grid", gap: "var(--s-3)", fontSize: "var(--t-small)" }}>
              <p>Daily NIFTY 50 index values from NSE, {longDate(first.date)} to {longDate(last.date)}: {fmt(days.length)} trading sessions with open, high, low and close. The index is a price index, so returns exclude dividends. The file has no volume.</p>
              <p>Previous close, change and change % are worked out here from the session before; the first session has none. Returns, averages, volatility and drawdown are all computed from the closing values in the file.</p>
              <p>Calendar-year and month returns run from the previous period’s last close. The first year and month in the file start at its first close, and the latest ones run to the latest date.</p>
              <p>Volatility is the standard deviation of daily returns, scaled by the square root of {TRADING_DAYS}. Drawdown is measured on closing values against the highest close so far in the chosen range. Rolling windows look back from each date to the last close on or before the same date one, three or five years earlier. 52-week high and low use intraday values.</p>
              {skipped ? <p>{fmt(skipped)} record{skipped === 1 ? "" : "s"} in the file had no usable date or close and {skipped === 1 ? "was" : "were"} left out.</p> : null}
            </div>
          </Panel>
        </Grid>
      </div>
    </div>
  );
}