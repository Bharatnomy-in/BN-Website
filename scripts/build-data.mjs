#!/usr/bin/env node
// Builds public/data/ from the Bharatnomy front repo (MAP.md §2).
//
//   npm run data                       clone/fetch DATA_REPO at DATA_REF
//   DATA_LOCAL=../front npm run data   use a local checkout instead
//
// Fails loudly if any district does not join to the boundaries.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { csvParse } from 'd3-dsv';
import { zipSync } from 'fflate';
import { DATA_REPO, DATA_REF, STATE, STATES_MAPPED, BOUNDARIES_PATH, DATASETS, INDIA_BOUNDARIES, CATALOG, CATALOG_EXCLUDED, LENS_FOLDERS, STATE_TABLES } from '../src/config/data.mjs';
import { METRICS } from '../src/config/metrics.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'data');
const CACHE = path.join(ROOT, '.cache', 'data-repo');
const EXPECTED_DISTRICTS = 35;

const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const log = (...a) => console.log(...a);
const fail = (msg) => { console.error(`\nDATA BUILD FAILED: ${msg}\n`); process.exit(1); };

// ------------------------------------------------------------------ 1. fetch
function getRepo() {
  if (process.env.DATA_LOCAL) {
    const dir = path.resolve(process.env.DATA_LOCAL);
    const dirty = git(['status', '--porcelain', '--', 'states'], dir);
    if (dirty) console.warn('WARNING: DATA_LOCAL has uncommitted changes under states/; the commit stamp will not describe them.');
    return { dir, sha: git(['rev-parse', 'HEAD'], dir), via: `local ${dir}` };
  }
  // the whole state folder: boundaries plus every dataset in the catalog
  const sparse = [`states/${STATE.slug}`];
  if (!fs.existsSync(path.join(CACHE, '.git'))) {
    fs.mkdirSync(path.dirname(CACHE), { recursive: true });
    log(`cloning ${DATA_REPO} (sparse) ...`);
    git(['clone', '--filter=blob:none', '--no-checkout', '--sparse', DATA_REPO, CACHE]);
  }
  git(['sparse-checkout', 'set', ...sparse], CACHE);
  try { git(['cat-file', '-e', `${DATA_REF}^{commit}`], CACHE); }
  catch { log(`fetching ${DATA_REF.slice(0, 7)} ...`); git(['fetch', 'origin', DATA_REF], CACHE); }
  git(['checkout', '--quiet', '--detach', DATA_REF], CACHE);
  return { dir: CACHE, sha: git(['rev-parse', 'HEAD'], CACHE), via: `${DATA_REPO} @ ${DATA_REF.slice(0, 7)}` };
}

// ------------------------------------------------------------- 2. boundaries
function buildBoundaries(repoDir, datasetCodes) {
  const src = path.join(repoDir, BOUNDARIES_PATH);
  if (!fs.existsSync(src)) fail(`boundaries not found at ${BOUNDARIES_PATH}`);
  const raw = JSON.parse(fs.readFileSync(src, 'utf8'));
  const nullGeom = raw.features.filter((f) => !f.geometry).map((f) => f.properties.district);

  const tmp = path.join(ROOT, '.cache', 'tmp');
  fs.mkdirSync(tmp, { recursive: true });
  const inFile = path.join(tmp, 'in.geojson');
  fs.writeFileSync(inFile, JSON.stringify({
    type: 'FeatureCollection',
    features: raw.features.filter((f) => f.geometry && f.properties.lgd_state_code === STATE.lgd),
  }));
  const bin = path.join(ROOT, 'node_modules', '.bin', 'mapshaper');
  const districtsOut = path.join(OUT, 'districts.geojson');
  const stateOut = path.join(OUT, 'state.geojson');
  const common = ['-i', inFile, '-proj', 'wgs84', '-simplify', '8%', 'keep-shapes', '-clean'];
  execFileSync(bin, [...common,
    '-each', 'cx=+this.centroidX.toFixed(4), cy=+this.centroidY.toFixed(4), lgd=lgd_district_code, name=district',
    '-filter-fields', 'lgd,name,cx,cy,census2011_district_code',
    '-o', districtsOut, 'format=geojson', 'precision=0.00001'], { stdio: ['ignore', 'ignore', 'pipe'] });
  execFileSync(bin, [...common, '-dissolve', '-each', `name='${STATE.name}'`,
    '-o', stateOut, 'format=geojson', 'geojson-type=FeatureCollection', 'precision=0.00001'], { stdio: ['ignore', 'ignore', 'pipe'] });

  const geo = JSON.parse(fs.readFileSync(districtsOut, 'utf8'));
  const geoCodes = new Set(geo.features.map((f) => String(f.properties.lgd)));
  const missing = [...datasetCodes].filter((c) => !geoCodes.has(c));
  if (missing.length) fail(`districts in the data with no boundary: ${missing.join(', ')}`);
  if (geo.features.length !== EXPECTED_DISTRICTS) fail(`expected ${EXPECTED_DISTRICTS} district shapes, got ${geo.features.length}`);

  const districts = geo.features
    .map((f) => ({ lgd: String(f.properties.lgd), name: f.properties.name, census2011: String(f.properties.census2011_district_code), cx: f.properties.cx, cy: f.properties.cy }))
    .sort((a, b) => a.name.localeCompare(b.name));
  fs.writeFileSync(path.join(OUT, 'districts.json'), JSON.stringify(districts));
  return { districts, nullGeom, kb: fs.statSync(districtsOut).size / 1024, stateKb: fs.statSync(stateOut).size / 1024 };
}

// ----------------------------------------------------------- 2b. India states
function buildIndia() {
  const dir = path.join(ROOT, '.cache', 'warehouse');
  const ib = INDIA_BOUNDARIES;
  if (!fs.existsSync(path.join(dir, '.git'))) {
    log(`cloning ${ib.repo} (boundaries only) ...`);
    git(['clone', '--filter=blob:none', '--no-checkout', ib.repo, dir]);
  }
  git(['sparse-checkout', 'set', '--no-cone', `/${ib.dir}/`], dir);
  try { git(['cat-file', '-e', `${ib.ref}^{commit}`], dir); } catch { git(['fetch', 'origin', ib.ref], dir); }
  git(['checkout', '--quiet', '--detach', ib.ref], dir);
  const shp = path.join(dir, ib.dir, ib.file);
  if (!fs.existsSync(shp)) fail(`India boundaries not found at ${ib.dir}/${ib.file}`);
  const out = path.join(OUT, 'india-states.geojson');
  const bin = path.join(ROOT, 'node_modules', '.bin', 'mapshaper');
  execFileSync(bin, ['-i', shp, '-proj', 'wgs84', '-simplify', '0.6%', 'keep-shapes', '-dissolve', ib.stateField,
    '-filter', 'this.area > 5e7', '-each', `name=${ib.stateField}, mapped=${JSON.stringify(STATES_MAPPED.map((s) => s.name))}.includes(${ib.stateField})`,
    '-filter-fields', 'name,mapped',
    '-o', out, 'format=geojson', 'geojson-type=FeatureCollection', 'precision=0.001'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const fc = JSON.parse(fs.readFileSync(out, 'utf8'));
  const names = fc.features.map((f) => f.properties.name);
  for (const s of STATES_MAPPED) if (!names.includes(s.name)) fail(`state "${s.name}" not found in India boundaries`);
  return { states: names.length, kb: fs.statSync(out).size / 1024, sha: ib.ref };
}

// ------------------------------------------------------------------- helpers
const round = (v, d) => (v == null || Number.isNaN(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
const mean = (xs) => { const v = xs.filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const quantile = (sorted, p) => { const i = (sorted.length - 1) * p; const lo = Math.floor(i); return sorted[lo] + (sorted[Math.ceil(i)] - sorted[lo]) * (i - lo); };
const fmt = (v, d) => v.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
const upper = (s) => s.toUpperCase();

// --------------------------------------------------------- Palghar -> Thane
// The map uses 2011 boundaries, when Thane still included Palghar (split off in
// 2014). For tables published on today's districts, add Palghar's row into
// Thane's for the same period: counts and areas add; shares are recomputed.
function foldPalghar(ds, rows, metrics) {
  const { sum = [], ratio = {} } = ds.fold;
  const loose = metrics.map((m) => m.id).filter((id) => !sum.includes(id) && !(id in ratio));
  if (loose.length) fail(`${ds.slug}: fold rule missing for metrics ${loose.join(', ')}`);
  const pal = rows.filter((r) => r.district === 'Palghar');
  for (const p of pal) {
    const t = rows.find((r) => r.district === 'Thane' && r.__t === p.__t);
    if (!t) fail(`${ds.slug}: Palghar row for ${p.__t} has no Thane row to fold into`);
    for (const c of sum) t[c] = String(round((+t[c] || 0) + (+p[c] || 0), 2));
    for (const [c, [num, den]] of Object.entries(ratio)) t[c] = +t[den] ? String(round((+t[num] / +t[den]) * 100, 2)) : '';
  }
  return rows.filter((r) => r.district !== 'Palghar');
}

// -------------------------------------------------- one row per point -> district
// Tables with one row per plant (or other point) become one row per district:
// sums and counts over the district's rows (optionally only some fuels), and
// ratios of two of those as a percentage.
function aggregate(ds, rows) {
  const groups = new Map();
  for (const r of rows) {
    if (!r.lgd_district_code) continue;   // a point outside every district
    if (!groups.has(r.lgd_district_code)) groups.set(r.lgd_district_code, []);
    groups.get(r.lgd_district_code).push(r);
  }
  const ids = Object.keys(ds.aggregate);
  const out = [...groups.values()].map((g) => {
    const row = { state_ut: g[0].state_ut, lgd_state_code: g[0].lgd_state_code, district: g[0].district, lgd_district_code: g[0].lgd_district_code };
    for (const [id, a] of Object.entries(ds.aggregate)) {
      if (a.ratio) continue;
      const sel = a.fuels ? g.filter((r) => a.fuels.includes(r.primary_fuel)) : g;
      if (a.sum && sel.some((r) => r[a.sum] === '' || Number.isNaN(+r[a.sum]))) fail(`${ds.slug}: blank or non-numeric ${a.sum} in ${row.district}`);
      row[id] = String(a.count ? sel.length : round(sel.reduce((s, r) => s + +r[a.sum], 0), 2));
    }
    for (const [id, a] of Object.entries(ds.aggregate)) {
      if (!a.ratio) continue;
      const [num, den] = a.ratio;
      row[id] = +row[den] ? String(round((+row[num] / +row[den]) * 100, 2)) : '';
    }
    return row;
  });
  out.columns = ['state_ut', 'lgd_state_code', 'district', 'lgd_district_code', ...ids];
  log(`${ds.slug}: ${rows.length} rows summed into ${out.length} districts`);
  return out;
}

// ------------------------------------------------------------------ 3. data
function loadDataset(repoDir, ds) {
  const dir = path.join(repoDir, ds.path);
  const csvFile = path.join(dir, `${ds.folder}.csv`);
  if (!fs.existsSync(csvFile)) fail(`${ds.slug}: CSV not found at ${ds.path}`);
  const text = fs.readFileSync(csvFile, 'utf8');
  let rows = csvParse(text);
  if (ds.aggregate) rows = aggregate(ds, rows);
  const cols = rows.columns;
  const metrics = METRICS.filter((m) => m.dataset === ds.slug);
  const absent = metrics.filter((m) => !cols.includes(m.id)).map((m) => m.id);
  if (absent.length) fail(`${ds.slug}: registry columns missing from CSV: ${absent.join(', ')}`);
  let stateRows = rows.filter((r) => r.lgd_state_code === STATE.lgd);
  // rowFilter: keep only rows whose columns equal these values (e.g. residence: 'Total')
  if (ds.rowFilter) stateRows = stateRows.filter((r) => Object.entries(ds.rowFilter).every(([k, v]) => r[k] === v));
  // time key: a year column, the year of a date column, a calendar month (1-12), or one fixed year
  const timeOf = ds.time === 'date' ? (r) => +String(r.date).slice(0, 4)
    : ds.time === 'month' ? (r) => +r.month_of_year
    : ds.time === 'static' ? () => ds.staticYear
    : (r) => +String(r.year).slice(0, 4);
  for (const r of stateRows) r.__t = timeOf(r);
  if (ds.fold) stateRows = foldPalghar(ds, stateRows, metrics);
  const years = [...new Set(stateRows.map((r) => r.__t))].sort((a, b) => a - b);
  const codes = [...new Set(stateRows.map((r) => r.lgd_district_code))].sort();
  const names = Object.fromEntries(stateRows.map((r) => [r.lgd_district_code, r.district]));
  return { ds, dir, rows: stateRows, cols, years, codes, names, metrics, csvText: text };
}

function writeDataset(d, dataStamp, allCodes) {
  const outDir = path.join(OUT, d.ds.slug);
  fs.mkdirSync(outDir, { recursive: true });
  const yi = new Map(d.years.map((y, i) => [y, i]));
  const report = [];
  const files = {};

  for (const m of d.metrics) {
    const isCat = m.breaks === 'categorical';
    // every district on the map gets a row, so a district with no data is an explicit blank
    const values = Object.fromEntries((allCodes ?? d.codes).map((c) => [c, Array(d.years.length).fill(null)]));
    let nulls = 0;
    for (const r of d.rows) {
      const raw = r[m.id];
      const v = raw === '' || raw == null ? null : isCat ? raw : +raw;
      if (v == null || (!isCat && Number.isNaN(v))) { nulls++; continue; }
      values[r.lgd_district_code][yi.get(r.__t)] = v;
    }
    if (isCat) {
      const unknown = [...new Set(Object.values(values).flat().filter((v) => v != null && !m.categories.includes(v)))];
      if (unknown.length) fail(`${m.id}: categories not in registry: ${unknown.join(', ')}`);
    }
    const all = isCat ? [] : Object.values(values).flat().filter((v) => v != null).sort((a, b) => a - b);
    const out = {
      metric: m.id, dataset: d.ds.slug, label: m.label, unit: m.unit,
      years: d.years, values,
      state_mean: isCat ? null : d.years.map((_, i) => round(mean(d.codes.map((c) => values[c][i])), m.decimals + 1)),
      domain: isCat ? m.categories : [all[0], all[all.length - 1]],
      p05_p95: isCat ? null : [round(quantile(all, 0.05), 3), round(quantile(all, 0.95), 3)],
      source: `${d.ds.source}, ${d.ds.periodLabel ?? (d.years.length > 1 ? `${d.years[0]}–${d.years[d.years.length - 1]}` : d.years[0])}. ${d.ds.computed ?? ''}`.trim(),
      updated: dataStamp.date,
    };
    const f = path.join(outDir, `${m.id}.json`);
    fs.writeFileSync(f, JSON.stringify(out));
    files[m.id] = values;
    report.push({ metric: m.id, nulls, kb: (fs.statSync(f).size / 1024).toFixed(1) });
  }

  // Downloads: original CSV, README, full JSON (array of row objects).
  // Datasets with downloads: false get theirs from the catalog step (originals).
  if (d.ds.downloads === false) return { report, files };
  fs.writeFileSync(path.join(outDir, `${d.ds.folder}.csv`), d.csvText);
  fs.copyFileSync(path.join(d.dir, 'README.md'), path.join(outDir, 'README.md'));
  const typed = d.rows.map((r) => Object.fromEntries(d.cols.map((c) => {
    const v = r[c];
    if (['state_ut', 'lgd_state_code', 'district', 'lgd_district_code', 'year', 'decade', 'monsoon_category', 'monsoon_drought_class'].includes(c)) return [c, v];
    return [c, v === '' ? null : +v];
  })));
  fs.writeFileSync(path.join(outDir, `${d.ds.folder}.json`), JSON.stringify(typed));
  // Per-district rows for the Atlas "download this district" button are cut
  // client-side from the full CSV, so no extra files here.
  return { report, files };
}

// --------------------------------------------- 3b. catalog (Datasets page)
// Every dataset folder under states/<state>/<lens>/ : copy its CSV, JSON and
// README.md to public/data/<slug>/, zip the three, and describe it for the page.
// Temperature and rainfall already have their files from writeDataset (typed JSON).
const ZIP_TIME = new Date('2026-01-01T00:00:00Z');   // fixed, so an unchanged zip stays byte-identical
function readmeField(md, label) { return md.match(new RegExp(`^- \\*\\*${label}:\\*\\*\\s*(.+)$`, 'm'))?.[1]?.trim() ?? null; }
function buildCatalog(repoDir) {
  const stateDir = path.join(repoDir, 'states', STATE.slug);
  const found = new Map();
  for (const lens of fs.readdirSync(stateDir)) {
    const ld = path.join(stateDir, lens);
    if (!fs.statSync(ld).isDirectory()) continue;
    for (const f of fs.readdirSync(ld)) if (fs.existsSync(path.join(ld, f, 'README.md'))) found.set(f, { lens, dir: path.join(ld, f) });
  }
  const unlisted = [...found.keys()].filter((f) => !CATALOG.some((c) => c.folder === f) && !CATALOG_EXCLUDED.includes(f));
  if (unlisted.length) fail(`datasets in the repo but not in CATALOG (src/config/data.mjs; or add to CATALOG_EXCLUDED): ${unlisted.join(', ')}`);
  const flags = (c) => ({ atlas: DATASETS.some((d) => d.slug === c.slug), dashboard: c.dashboard ?? null, level: c.level ?? 'district' });
  return CATALOG.map((c) => {
    if (c.level === 'state') return { ...stateEntry(c), ...flags(c) };
    const hit = found.get(c.folder);
    if (!hit) fail(`${c.slug}: folder ${c.folder} not found under states/${STATE.slug}/`);
    const outDir = path.join(OUT, c.slug);
    fs.mkdirSync(outDir, { recursive: true });
    const names = [`${c.folder}.csv`, `${c.folder}.json`, 'README.md'];
    for (const n of names) {
      const src = path.join(hit.dir, n);
      if (!fs.existsSync(src)) fail(`${c.slug}: ${n} missing in ${c.folder}`);
      if (!fs.existsSync(path.join(outDir, n))) fs.copyFileSync(src, path.join(outDir, n));
    }
    const zip = zipSync(Object.fromEntries(names.map((n) => [`${c.folder}/${n}`, [fs.readFileSync(path.join(outDir, n)), { mtime: ZIP_TIME }]])), { level: 9 });
    fs.writeFileSync(path.join(outDir, `${c.folder}.zip`), zip);
    const md = fs.readFileSync(path.join(outDir, 'README.md'), 'utf8');
    const rows = csvParse(fs.readFileSync(path.join(outDir, `${c.folder}.csv`), 'utf8'));
    const intro = md.split('\n').slice(1).join('\n').trim().split(/\n\s*\n/)[0].trim();
    const kb = (n) => Math.max(1, Math.round(fs.statSync(path.join(outDir, n)).size / 1024));
    return {
      ...c,
      lens: LENS_FOLDERS[hit.lens] ?? hit.lens,
      path: `states/${STATE.slug}/${hit.lens}/${c.folder}`,
      summary: c.summary ?? intro,
      period: readmeField(md, 'Period'),
      source: (readmeField(md, 'Data') ?? '').replace(/\*/g, ''),
      source_url: (readmeField(md, 'Link') ?? '').match(/https?:\/\/[^\s);]+/)?.[0] ?? null,
      downloaded: readmeField(md, 'Downloaded'),
      rows: rows.length, columns: rows.columns.length, column_names: rows.columns,
      districts: new Set(rows.map((r) => r.lgd_district_code).filter(Boolean)).size,
      csv_kb: kb(`${c.folder}.csv`), json_kb: kb(`${c.folder}.json`), zip_kb: kb(`${c.folder}.zip`),
      ...flags(c),
    };
  });
}

// ------------------------------------------ 3c. state-level tables (warehouse)
// STATE_TABLES (src/config/data.mjs): monthly state series read straight from
// BN-DATA at a pinned commit, filtered to the state and joined into one table.
//   WAREHOUSE_LOCAL=/path/to/bharatnomy-data  reads a local checkout instead.
const stateTableMeta = new Map();
function warehouseDir(t) {
  if (process.env.WAREHOUSE_LOCAL) return path.resolve(process.env.WAREHOUSE_LOCAL);
  const dir = path.join(ROOT, '.cache', 'warehouse-tables');
  if (!fs.existsSync(path.join(dir, '.git'))) {
    log(`cloning ${t.repo} (state tables only) ...`);
    git(['clone', '--filter=blob:none', '--no-checkout', t.repo, dir]);
  }
  git(['sparse-checkout', 'set', '--no-cone', ...t.parts.map((p) => `/${p.dir}/`)], dir);
  try { git(['cat-file', '-e', `${t.ref}^{commit}`], dir); } catch { git(['fetch', 'origin', t.ref], dir); }
  git(['checkout', '--quiet', '--detach', t.ref], dir);
  return dir;
}
const csvCell = (v) => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
function buildStateTables() {
  for (const t of STATE_TABLES) {
    const dir = warehouseDir(t);
    const byKey = new Map();
    const sources = [];
    for (const part of t.parts) {
      const folder = path.join(dir, part.dir);
      const csv = path.join(folder, `${part.dir}.csv`);
      if (!fs.existsSync(csv)) fail(`${t.slug}: ${part.dir}.csv not found in the warehouse at ${t.ref.slice(0, 7)}`);
      const rows = csvParse(fs.readFileSync(csv, 'utf8')).filter((r) => r.state_ut === STATE.name);
      if (!rows.length) fail(`${t.slug}: no ${STATE.name} rows in ${part.dir}`);
      for (const r of rows) {
        const key = t.on.map((k) => r[k]).join('|');
        const row = byKey.get(key) ?? { state_ut: STATE.name, lgd_state_code: STATE.lgd };
        for (const [from, to] of Object.entries(part.keep)) if (r[from] !== '' && r[from] != null) row[to] = r[from];
        byKey.set(key, row);
      }
      const md = fs.readFileSync(path.join(folder, 'README.md'), 'utf8');
      sources.push({ dir: part.dir, data: readmeField(md, 'Data'), link: readmeField(md, 'Link'), downloaded: readmeField(md, 'Downloaded') });
    }
    const cols = ['state_ut', 'lgd_state_code', ...new Set(t.parts.flatMap((p) => Object.values(p.keep)))];
    const rows = [...byKey.values()].sort((a, b) => t.on.map((k) => String(a[k]).localeCompare(String(b[k]))).find((x) => x) ?? 0);
    const outDir = path.join(OUT, t.slug);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, `${t.folder}.csv`), [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\n') + '\n');
    const text = new Set(['state_ut', 'lgd_state_code', 'month', 'financial_year']);
    fs.writeFileSync(path.join(outDir, `${t.folder}.json`), JSON.stringify(rows.map((r) => Object.fromEntries(cols.map((c) => [c, r[c] == null || r[c] === '' ? null : text.has(c) ? r[c] : +r[c]])))));
    const period = `${rows[0].month} to ${rows.at(-1).month}`;
    const readme = `# ${t.title}\n\n${t.intro}\n\n## Source\n\n- **Data:** ${sources.map((x) => x.data).join('; ')}\n- **Link:** ${sources.map((x) => x.link).join(' ; ')}\n- **Downloaded:** ${sources.map((x) => x.downloaded).join('; ')}\n- **Period:** ${period}\n- **Warehouse tables:** ${sources.map((x) => `\`${x.dir}\``).join(', ')} (BN-DATA @ ${t.ref.slice(0, 7)}), filtered to ${STATE.name} and joined on ${t.on.join(', ')} by Bharatnomy\n\n## Columns\n\n| Column | Meaning |\n|---|---|\n| \`state_ut\`, \`lgd_state_code\` | ${STATE.name}, ${STATE.lgd} |\n${Object.entries(t.columns).map(([c, m]) => `| \`${c}\` | ${m} |`).join('\n')}\n\n## Notes\n\n- A blank cell means the month is missing from that CEA report series; nothing is filled in.\n- 1 MU (million units) = 1 GWh = 10 lakh kWh.\n`;
    fs.writeFileSync(path.join(outDir, 'README.md'), readme);
    stateTableMeta.set(t.slug, { t, rows, cols, period, sources });
    log(`${t.slug}: ${rows.length} months (${period}) from ${t.parts.length} warehouse tables`);
  }
}
function stateEntry(c) {
  const meta = stateTableMeta.get(c.slug);
  if (!meta) fail(`${c.slug}: level 'state' but not in STATE_TABLES`);
  const outDir = path.join(OUT, c.slug);
  const names = [`${c.folder}.csv`, `${c.folder}.json`, 'README.md'];
  const zip = zipSync(Object.fromEntries(names.map((n) => [`${c.folder}/${n}`, [fs.readFileSync(path.join(outDir, n)), { mtime: ZIP_TIME }]])), { level: 9 });
  fs.writeFileSync(path.join(outDir, `${c.folder}.zip`), zip);
  const kb = (n) => Math.max(1, Math.round(fs.statSync(path.join(outDir, n)).size / 1024));
  const s0 = meta.sources[0];
  return {
    ...c,
    lens: LENS_FOLDERS['energy-policy'],
    path: null,
    summary: c.summary ?? meta.t.intro,
    period: meta.period,
    source: meta.sources.map((x) => (x.data ?? '').replace(/\*/g, '')).join('; '),
    source_url: (s0.link ?? '').match(/https?:\/\/[^\s);]+/)?.[0] ?? null,
    downloaded: s0.downloaded,
    rows: meta.rows.length, columns: meta.cols.length, column_names: meta.cols,
    districts: 0,
    csv_kb: kb(`${c.folder}.csv`), json_kb: kb(`${c.folder}.json`), zip_kb: kb(`${c.folder}.zip`),
  };
}

// ------------------------------------------------- decade frames (home peak)
function decadeFrames(temp, metricId) {
  const vals = {};
  const decades = [];
  for (let start = Math.floor(temp.years[0] / 10) * 10; start <= temp.years[temp.years.length - 1]; start += 10) {
    const ys = temp.years.filter((y) => y >= start && y < start + 10);
    decades.push({ label: `${start}s`, start, first: ys[0], last: ys[ys.length - 1], years: ys.length, complete: ys.length === 10 });
  }
  for (const c of temp.codes) {
    vals[c] = decades.map((dec) => {
      const v = temp.rows.filter((r) => r.lgd_district_code === c && +r.year >= dec.first && +r.year <= dec.last).map((r) => +r[metricId]);
      return round(mean(v), 2);
    });
  }
  return { metric: metricId, decades, values: vals };
}

// ------------------------------------------------------------ stats + ticker
function buildStats(temp, rain, frames, districts, stamp) {
  const name = Object.fromEntries(districts.map((d) => [d.lgd, d.name]));
  const complete = frames.decades.map((d, i) => ({ ...d, i })).filter((d) => d.complete);
  const first = complete[0], last = complete[complete.length - 1];
  const avgOver = (i) => mean(temp.codes.map((c) => frames.values[c][i]));
  const change = temp.codes.map((c) => ({ c, d: frames.values[c][last.i] - frames.values[c][first.i] })).sort((a, b) => b.d - a.d);

  const tY = temp.years[temp.years.length - 1];
  const rY = rain.years[rain.years.length - 1];
  const at = (d, y) => d.rows.filter((r) => +r.year === y);
  const top = (rows, col, dir = 1) => rows.slice().sort((a, b) => dir * (+b[col] - +a[col]))[0];
  const tRows = at(temp, tY), rRows = at(rain, rY);

  const stats = {
    district_count: districts.length,
    temp_first_year: temp.years[0], temp_last_year: tY,
    temp_year_span: tY - temp.years[0] + 1,
    rain_first_year: rain.years[0], rain_last_year: rY,
    decade_first: first.label, decade_last: last.label,
    p90_days_first: Math.round(avgOver(first.i)),
    p90_days_last: Math.round(avgOver(last.i)),
    hottest_change_district: name[change[0].c],
    hottest_change_district_lgd: change[0].c,
    hottest_change_days: Math.round(change[0].d),
    districts_warmer_last_decade: change.filter((x) => x.d > 0).length,
  };

  // Ticker facts: each names a district (or says "35 districts") and a year.
  const ticker = [];
  const add = (lgd, y, text) => ticker.push({ lgd, year: y, text: `${upper(lgd ? name[lgd] : `${districts.length} DISTRICTS`)} · ${y} · ${text}` });
  let r;
  r = top(tRows, 'tmax_highest_c'); add(r.lgd_district_code, tY, `HOTTEST DAY ${fmt(+r.tmax_highest_c, 1)} °C`);
  r = top(tRows, 'days_tmax_above_p90'); add(r.lgd_district_code, tY, `${r.days_tmax_above_p90} UNUSUALLY HOT DAYS, MOST IN THE STATE`);
  r = top(tRows, 'nights_tmin_above_p90'); add(r.lgd_district_code, tY, `${r.nights_tmin_above_p90} UNUSUALLY WARM NIGHTS`);
  r = top(tRows, 'days_tmax_40c_or_more'); add(r.lgd_district_code, tY, `${r.days_tmax_40c_or_more} DAYS AT 40 °C OR MORE`);
  r = top(tRows, 'tmax_mean_anomaly_c'); add(r.lgd_district_code, tY, `AVERAGE MAXIMUM ${(+r.tmax_mean_anomaly_c >= 0 ? '+' : '')}${fmt(+r.tmax_mean_anomaly_c, 2)} °C VS 1981–2010`);
  // Monsoon: 35-district average rainfall against the 35-district average normal
  // (normal recovered from each district's departure). Unweighted; labelled so.
  const mm = mean(rRows.map((x) => +x.rainfall_jun_sep_mm));
  const normal = mean(rRows.map((x) => +x.rainfall_jun_sep_mm / (1 + +x.rainfall_jun_sep_departure_pct / 100)));
  const dep = (mm / normal - 1) * 100;
  stats.monsoon_latest_avg_departure_pct = round(dep, 1);
  add(null, rY, `MONSOON ${dep >= 0 ? '+' : ''}${fmt(dep, 0)}% VS 1971–2020 (DISTRICT AVERAGE)`);
  const deficient = rRows.filter((x) => /deficient/.test(x.monsoon_category)).length;
  const excess = rRows.filter((x) => /excess/.test(x.monsoon_category)).length;
  stats.monsoon_latest_deficient = deficient;
  stats.monsoon_latest_excess = excess;
  add(null, rY, `${deficient} DEFICIENT AND ${excess} EXCESS MONSOONS`);
  r = top(rRows, 'rx1day_mm'); add(r.lgd_district_code, rY, `WETTEST DAY ${fmt(+r.rx1day_mm, 1)} MM`);
  r = top(rRows, 'monsoon_longest_dry_spell_days'); add(r.lgd_district_code, rY, `LONGEST MONSOON DRY SPELL ${r.monsoon_longest_dry_spell_days} DAYS`);
  r = top(rRows, 'heavy_rain_days_64_5mm'); add(r.lgd_district_code, rY, `${r.heavy_rain_days_64_5mm} HEAVY RAIN DAYS`);
  r = top(rRows, 'rainfall_annual_mm'); add(r.lgd_district_code, rY, `WETTEST DISTRICT, ${fmt(+r.rainfall_annual_mm, 0)} MM IN THE YEAR`);

  // Centroid of the state (for the instrument strip on the home page).
  stats.state_centroid = [round(mean(districts.map((d) => d.cx)), 2), round(mean(districts.map((d) => d.cy)), 2)];
  stats.data = stamp;
  return { stats, ticker };
}

// ---------------------------------------------------------------------- main
const t0 = Date.now();
const repo = getRepo();
const stamp = {
  repo: DATA_REPO, commit: repo.sha, short: repo.sha.slice(0, 7),
  date: git(['show', '-s', '--format=%cs', repo.sha], repo.dir),
  built: new Date().toISOString().slice(0, 10),
};
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const loaded = DATASETS.map((ds) => loadDataset(repo.dir, ds));
const allCodes = new Set(loaded.flatMap((d) => d.codes));
const geo = buildBoundaries(repo.dir, allCodes);
const india = buildIndia();
const written = loaded.map((d) => writeDataset(d, stamp, geo.districts.map((x) => x.lgd)));
const temp = loaded.find((d) => d.ds.slug === 'temperature');
const rain = loaded.find((d) => d.ds.slug === 'rainfall');
const frames = decadeFrames(temp, 'days_tmax_above_p90');
fs.writeFileSync(path.join(OUT, 'temperature', 'decades_days_tmax_above_p90.json'), JSON.stringify(frames));
const { stats, ticker } = buildStats(temp, rain, frames, geo.districts, stamp);
buildStateTables();
const catalog = buildCatalog(repo.dir);   // copies the downloads the next step measures
// Home ticker: one fact per dataset, across climate, energy, air, water and forests
// (the temperature facts above stay in stats for the home page's chapters).
function buildHomeTicker(catalog) {
  const rowsOf = (slug) => { const c = catalog.find((x) => x.slug === slug); return c ? JSON.parse(fs.readFileSync(path.join(OUT, slug, `${c.folder}.json`), 'utf8')) : []; };
  const n = (v) => (v == null || v === '' ? null : +v);
  const best = (rows, col, dir = 1) => rows.filter((r) => n(r[col]) != null).sort((a, b) => dir * (n(b[col]) - n(a[col])))[0];
  const latest = (rows, key) => rows.filter((r) => String(r[key]) === String([...new Set(rows.map((x) => String(x[key])))].sort().at(-1)));
  const out = [];
  const add = (place, when, text) => out.push({ text: `${upper(place)} · ${when} · ${text}` });
  try {
    const el = rowsOf('electricity-supply');
    const rec = best(el, 'peak_demand_mw');
    add(STATE.name, new Date(`${rec.month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }).toUpperCase(), `RECORD PEAK DEMAND ${fmt(n(rec.peak_demand_mw) / 1000, 1)} GW`);
    const ps = rowsOf('power-stations'); const fy = latest(ps, 'year');
    add(STATE.name, `FY${fy[0].year}`, `POWER STATIONS EMITTED ${fmt(fy.reduce((a, r) => a + (n(r.co2_emissions_t) ?? 0), 0) / 1e6, 0)} MT CO2`);
    const big = best(fy, 'co2_emissions_t');
    add(big.district, `FY${big.year}`, `${big.station}, ${fmt(n(big.co2_emissions_t) / 1e6, 1)} MT CO2, LARGEST EMITTER`);
    const aq = latest(rowsOf('air-quality').filter((r) => +r.year < 2026), 'year'); const worst = best(aq, 'city_days_aqi_above_100_pct');
    add(worst.district, worst.year, `AQI ABOVE 100 ON ${fmt(n(worst.city_days_aqi_above_100_pct), 0)}% OF DAYS`);
    const fo = rowsOf('forest-cover'); const green = best(fo, 'forest_cover_pct_of_area');
    add(green.district, 2023, `${fmt(n(green.forest_cover_pct_of_area), 0)}% FOREST COVER, MOST IN THE STATE`);
    const tw = rowsOf('rural-tap-water'); const hh = tw.reduce((a, r) => a + (n(r.total_households) ?? 0), 0), tap = tw.reduce((a, r) => a + (n(r.households_with_tap) ?? 0), 0);
    add(STATE.name, 'OCT 2026', `${fmt((tap / hh) * 100, 0)}% OF RURAL HOMES HAVE A TAP`);
    const so = rowsOf('solar-resource'); const sun = best(so, 'pvout_kwh_kwp_day');
    add(sun.district, '1999–2018', `SUNNIEST FOR SOLAR, ${fmt(n(sun.pvout_kwh_kwp_day), 2)} KWH/KWP A DAY`);
    const fi = latest(rowsOf('active-fires'), 'year'); const fire = best(fi, 'fire_detections');
    add(fire.district, fire.year, `${fmt(n(fire.fire_detections), 0)} SATELLITE FIRE DETECTIONS, MOST IN THE STATE`);
    const he = rowsOf('household-energy').filter((r) => r.residence === 'Total'); const wood = best(he, 'cooking_fuel_fire_wood_pct');
    add(wood.district, 2011, `${fmt(n(wood.cooking_fuel_fire_wood_pct), 0)}% OF HOMES COOKED ON FIREWOOD`);
    const od = latest(rowsOf('odf-plus-villages'), 'date'); const tv = od.reduce((a, r) => a + (n(r.total_villages) ?? 0), 0), ov = od.reduce((a, r) => a + (n(r.odf_plus_villages) ?? 0), 0);
    add(STATE.name, 'NOV 2026', `${fmt((ov / tv) * 100, 0)}% OF VILLAGES ODF PLUS`);
  } catch (e) { fail(`home ticker: ${e.message}`); }
  return out;
}
const homeTicker = buildHomeTicker(catalog);
const datasetsMeta = loaded.map((d) => ({
  ...d.ds,
  rows: d.rows.length, districts: d.codes.length, columns: d.cols.length,
  first_year: d.years[0], last_year: d.years[d.years.length - 1],
  csv_kb: Math.round(Buffer.byteLength(d.csvText) / 1024),
  json_kb: Math.round(fs.statSync(path.join(OUT, d.ds.slug, `${d.ds.folder}.json`)).size / 1024),
  metrics: d.metrics.map((m) => m.id),
}));
stats.states_mapped = STATES_MAPPED.map((s) => s.name);
stats.india_boundaries = { states_2011: india.states, commit: india.sha.slice(0, 7) };
fs.writeFileSync(path.join(OUT, 'stats.json'), JSON.stringify({ ...stats, ticker, home_ticker: homeTicker, datasets: datasetsMeta, catalog }, null, 2));

// -------------------------------------------------------------- 6. summary
log(`\nBharatnomy data build  (${repo.via})`);
log(`data commit ${stamp.short} (${stamp.date})\n`);
for (const d of loaded) {
  const nameMismatch = d.codes.filter((c) => geo.districts.find((x) => x.lgd === c)?.name !== d.names[c]);
  log(`${d.ds.slug.toUpperCase()}  ${d.ds.folder}`);
  log(`  rows ${d.rows.length} · districts ${d.codes.length} · years ${d.years[0]}–${d.years.at(-1)} (${d.years.length}) · columns ${d.cols.length}`);
  log(`  rows = districts × years: ${d.rows.length === d.codes.length * d.years.length ? 'yes' : 'NO'}`);
  if (nameMismatch.length) log(`  name differs from boundary file (joined on LGD, not name): ${nameMismatch.map((c) => d.names[c]).join(', ')}`);
  const w = written[loaded.indexOf(d)];
  log('  metric                              nulls   kb');
  for (const r of w.report) log(`  ${r.metric.padEnd(34)} ${String(r.nulls).padStart(5)} ${r.kb.padStart(6)}`);
  log('');
}
log(`CATALOG  ${catalog.length} datasets`);
for (const c of catalog) log(`  ${c.code.padEnd(16)} ${c.slug.padEnd(22)} rows ${String(c.rows).padStart(5)} · cols ${String(c.columns).padStart(3)} · districts ${String(c.districts).padStart(2)} · zip ${c.zip_kb} KB${c.featured ? ' · featured' : ''}`);
log('');
log(`BOUNDARIES  ${BOUNDARIES_PATH}`);
log(`  ${geo.districts.length} district shapes joined on lgd_district_code, 0 join failures`);
if (geo.nullGeom.length) log(`  dropped features with no geometry: ${geo.nullGeom.join(', ')} (data uses 2011 boundaries; Thane includes Palghar)`);
log(`  districts.geojson ${geo.kb.toFixed(0)} KB · state.geojson ${geo.stateKb.toFixed(0)} KB`);
log(`INDIA  ${india.states} state/UT outlines (Census 2011, warehouse ${india.sha.slice(0, 7)}) · india-states.geojson ${india.kb.toFixed(0)} KB\n`);
log('STATS (CONTENT.md placeholders)');
for (const [k, v] of Object.entries(stats)) if (k !== 'data') log(`  ${k.padEnd(32)} ${JSON.stringify(v)}`);
log('\nTICKER');
for (const t of homeTicker) log(`  ${t.text}`);
log(`\ndone in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
