// Token Radar (token-radar-01), Node 22+, standard library only.
//
// Reads the sealed DefiLlama snapshot, prices every pre-token protocol against the protocols whose
// token already trades (model "comparables-2" in dashboard/model.js, the same file the page runs),
// and writes to /output:
//   board.json    the ranked board: every watchlist slug plus the pre-token protocols below the floor,
//                 each with implied value, held-out band, peer token rate, verdict and costed farm steps
//   data.js       the page's data (rows, trading tokens, set-aside list, both fitted models and tests)
//   dashboard/    the static page, copied
//   screenshots/  four captures of that page, copied
//   dossier.json  what the judge reads, written last by the vendored make.fun library
//
// Local run:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const require = createRequire(import.meta.url);
const Radar = require('./dashboard/model.js');

const TEXT_MAX_BYTES = 65_536;
const PLAIN = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq === undefined ? fallback : eq.slice(name.length + 3);
}

function fail(message: string): never {
  process.stderr.write(`token radar: ${message}\n`);
  process.exit(1);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) fail(`no snapshot at ${inputFile}`);
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = JSON.parse(readFileSync(inputFile, 'utf8'));
if (!Array.isArray(snapshot.protocols) || !Array.isArray(snapshot.watchlist)) fail('the snapshot has no protocols or watchlist');
const radar = Radar.buildRadar(snapshot);

/** The gate's board rows, checked here before anything is written. */
function checkBoard(rows: any[]): string | null {
  const known = new Set(snapshot.protocols.map((p: any) => p.slug));
  if (rows.length < 100 || rows.length > 4000) return `${rows.length} rows, not 100 to 4,000`;
  const seen = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!known.has(r.slug) || seen.has(r.slug)) return `slug ${r.slug} is unknown or repeated`;
    seen.add(r.slug);
    if (r.rank !== i + 1) return `rank ${r.rank} at position ${i + 1}`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd < 1 || r.implied_value_usd > 1e14) return `${r.slug}: implied value ${r.implied_value_usd}`;
    if (i > 0 && r.implied_value_usd > rows[i - 1].implied_value_usd) return `${r.slug}: value rises with rank`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug}: ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) if (s.trim().length < 20 || s.trim().length > 600) return `${r.slug}: a farm step of ${s.trim().length} characters`;
  }
  if (rows[0].implied_value_usd === rows[rows.length - 1].implied_value_usd) return 'every implied value is the same';
  for (const w of snapshot.watchlist) if (!seen.has(w)) return `watchlist slug ${w} is missing`;
  return null;
}

const issue = checkBoard(radar.rows);
if (issue !== null) fail(`the board would fail the gate: ${issue}`);

mkdirSync(out, { recursive: true });
const v = radar.value;
const board = {
  model: radar.model.name,
  as_of: radar.as_of,
  source: radar.source,
  value_fit: { terms: ['ln_tvl7', ...v.terms, 'category'], k: v.k, w: v.w, comparables: v.n, heldout: v.heldout, band_ln: v.band },
  odds_fit: { terms: radar.odds.terms, w: radar.odds.w, n: radar.odds.n, heldout: radar.odds.heldout },
  counts: radar.counts,
  rows: radar.rows.map((r: any) => ({
    rank: r.rank, slug: r.slug, name: r.name, category: r.category, lane: r.lane, token_status: r.token_status,
    tvl_usd: r.tvl_usd, change_7d: r.change_7d, days_without_token: r.model.age_days,
    implied_value_usd: r.implied_value_usd, p25_usd: r.model.p25_usd, p75_usd: r.model.p75_usd,
    token_odds: r.token_odds, expected_value_usd: r.expected_value_usd,
    verdict: r.plan.verdict, net_apr: r.plan.net_apr, position_usd: r.plan.deposit_usd, gas_usd: r.plan.gas_total_usd, chain: r.plan.chain,
    farm_steps: r.farm_steps,
  })),
};
writeFileSync(join(out, 'board.json'), `${JSON.stringify(board)}\n`);
writeFileSync(join(out, 'data.js'), `window.RADAR = ${JSON.stringify(radar)};\n`);

function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const names = readdirSync(from).filter((n) => !n.startsWith('.') && statSync(join(from, n)).isFile()).sort();
  for (const n of names) copyFileSync(join(from, n), join(to, n));
  return names;
}

copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
// The four captures of this page, by name, so a stray older image in screenshots/ never reaches the dossier.
const SHOTS = ['1-board.png', '2-detail.png', '3-filtered.png', '4-method.png'];
mkdirSync(join(out, 'screenshots'), { recursive: true });
for (const n of SHOTS) {
  if (!existsSync(join(here, 'screenshots', n))) fail(`screenshots/${n} is missing`);
  copyFileSync(join(here, 'screenshots', n), join(out, 'screenshots', n));
}
const shots = readdirSync(join(out, 'screenshots')).sort();
if (shots.length < 3 || shots.length > 4) fail(`screenshots/ holds ${shots.length} images, not 3 or 4`);
for (const n of shots) if (!PLAIN.test(n)) fail(`screenshots/${n} is not a plain name`);

writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: { max: 4, max_bytes: 524_288 }, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));

process.stdout.write(`token radar: ${radar.counts.rows} rows (${radar.counts.watchlist} watchlist, ${radar.counts.below_floor} below the floor), ` +
  `value fit on ${v.n} comparables held-out r2=${v.heldout.model.r2.toFixed(3)} (starter ${v.heldout.starter.r2.toFixed(3)}), ` +
  `token-rate Brier ${radar.odds.heldout.brier.toFixed(4)} vs base ${radar.odds.heldout.brier_base.toFixed(4)}, ${radar.counts.farm} farm verdicts\n`);
