// Token Radar v6: reads the sealed snapshot, runs dashboard/model.js (the same file the page runs),
// checks its own board, then writes board.json, data.js, the dashboard, the screenshots and dossier.json.
// The board is sealed: an FNV-1a fingerprint of every slug:value pair plus the implied total, which the
// page recomputes from the raw snapshot and prints next to these numbers. Farm steps carry when/cost/tx.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const Radar = createRequire(import.meta.url)('./dashboard/model.js');
const input = process.argv[2] || '/input/snapshot.json';
const out = process.argv[3] || '/output';
const snap = JSON.parse(readFileSync(input, 'utf8'));
const radar = Radar.build(snap);
const r2 = (v) => Math.round(v * 100) / 100;

const rows = radar.rows.map((r) => ({
  slug: r.slug, name: r.name, rank: r.rank, implied_value_usd: r.implied,
  farm_steps: r.plan.steps.map(Radar.stepText),
  category: r.cat, chains: r.chains, tvl_usd: r.tvl, watchlist: r.watch,
  value_if_launched_usd: Math.round(r.vil), token_odds: r2(r.odds),
  implied_p10_usd: Math.round(r.band[0]), implied_p90_usd: Math.round(r.band[3]), rank_range: r.rr,
  farm_verdict: r.plan.verdict, farm_net_usd: r2(r.plan.net), farm_net_per_hour_usd: r2(r.plan.nph), farm_chain: r.plan.chain,
  farm_breakeven_deposit_usd: r.plan.be.dep, farm_exit_tvl_usd: Math.round(r.plan.exitTvl),
}));

// self-check: the seven gate rows we can see from here
const fail = (m) => { throw new Error('self-check: ' + m); };
const known = new Set(snap.protocols.map((p) => p.slug));
if (rows.length < 100 || rows.length > 4000) fail('row count ' + rows.length);
if (new Set(rows.map((r) => r.slug)).size !== rows.length) fail('duplicate slug');
rows.forEach((r, i) => {
  if (!known.has(r.slug)) fail('unknown slug ' + r.slug);
  if (r.rank !== i + 1) fail('rank ' + r.slug);
  if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd < 1 || r.implied_value_usd > 1e14) fail('value ' + r.slug);
  if (i && r.implied_value_usd > rows[i - 1].implied_value_usd) fail('order at ' + r.rank);
  if (r.farm_steps.length < 3 || r.farm_steps.length > 12) fail('steps ' + r.slug);
  for (const s of r.farm_steps) if (s.trim().length < 20 || s.trim().length > 600) fail('step length ' + r.slug);
});
for (const w of snap.watchlist) if (!rows.some((r) => r.slug === w)) fail('watchlist missing ' + w);
if (rows.filter((r) => !r.watchlist).length < 60) fail('fewer than 60 off-list rows');

// the page gets the board, the evidence and the raw inputs, so it can recompute every value itself
const seal = Radar.seal(radar.rows);
const page = {
  asOf: radar.asOf, floor: radar.floor, ev: radar.ev, lanes: radar.lanes, nWatch: radar.nWatch, seal,
  rows: radar.rows.map((r) => ({ s: r.slug, v: r.implied, l: r2(r.lv), o: Math.round(r.odds * 1e4) / 1e4, b: r.band.map(Math.round), rr: r.rr })),
  input: { as_of: snap.as_of, floor_usd: snap.floor_usd, watchlist: snap.watchlist, protocols: snap.protocols },
};
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), JSON.stringify({ as_of: snap.as_of, model: 'evidence-6', seal, rows }) + '\n');
writeFileSync(join(out, 'data.js'), 'window.RADAR = ' + JSON.stringify(page) + ';\n');
for (const dir of ['dashboard', 'screenshots']) {
  const src = join(here, dir), dst = join(out, dir);
  mkdirSync(dst, { recursive: true });
  if (existsSync(src)) for (const n of readdirSync(src).sort()) copyFileSync(join(src, n), join(dst, n));
}
writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: 65536 }));
console.log('board ' + rows.length + ' rows, watchlist ' + radar.watch + '/' + radar.nWatch + ', value terms ' + radar.ev.terms.join('+') + ', odds terms ' + radar.ev.oddsTerms.join('+') + ', seal ' + seal.fp + ', lanes ' + JSON.stringify(radar.lanes));
