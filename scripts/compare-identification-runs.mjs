// Offline paired evaluation; no provider calls, keys, photos or complete responses printed.
import { readFileSync } from 'node:fs';
const paths = process.argv.slice(2);
if (paths.length !== 2) throw new Error('Usage: node scripts/compare-identification-runs.mjs whole-results.json crop-results.json');
const runs = paths.map(path => JSON.parse(readFileSync(path, 'utf8')).results);
const maps = runs.map(rows => new Map(rows.map(row => [row.file, row])));
if (maps.some((map, i) => map.size !== runs[i].length) || maps[0].size !== maps[1].size || [...maps[0].keys()].some(key => !maps[1].has(key))) throw new Error('PAIRED_SAMPLE_SET_REQUIRED');
if (!runs[0].length || runs.some(rows => rows.some(row => !row.file || !row.expected?.speciesId || !Number.isFinite(row.elapsedMs) || row.elapsedMs < 0 || !Number.isInteger(row.rank) || row.rank < 0))) throw new Error('INVALID_EVALUATION_RECORD');
if (runs[0].some(row => row.expected.speciesId !== maps[1].get(row.file).expected.speciesId)) throw new Error('PAIRED_LABEL_MISMATCH');
const summarize = rows => {
  const valid = rows.filter(row => row.mode === 'provider');
  const pct = n => rows.length ? Number((100 * n / rows.length).toFixed(2)) : 0;
  return { samples: rows.length, validResponses: valid.length, validResponseRate: pct(valid.length), top1Rate: pct(valid.filter(row => row.rank === 1).length), top3Rate: pct(valid.filter(row => row.rank >= 1 && row.rank <= 3).length), avgElapsedMs: valid.length ? Math.round(valid.reduce((sum, row) => sum + Number(row.elapsedMs || 0), 0) / valid.length) : null };
};
console.log(JSON.stringify({ denominator: 'all paired samples, including unavailable responses', whole: summarize(runs[0]), crop: summarize(runs[1]) }, null, 2));
