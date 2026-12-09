// Explicitly separate from the commercial-compatible China checklist importer.
// Usage: node scripts/import-competition-bird-names.mjs bridge.json avilist.json --noncommercial-competition [--apply]
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createCatalogIndex, normalizeSpeciesName, validateCatalog } from '../server/src/catalog-index.mjs';
const args = process.argv.slice(2);
if (!args.includes('--noncommercial-competition')) throw new Error('EXPLICIT_NONCOMMERCIAL_COMPETITION_REQUIRED');
const bridgeBytes = readFileSync(args[0]); const bridge = JSON.parse(bridgeBytes);
const avi = JSON.parse(readFileSync(args[1], 'utf8'));
if (bridge.license !== 'CC BY-NC 4.0') throw new Error('UNEXPECTED_SOURCE_LICENSE');
const current = JSON.parse(readFileSync(new URL('../catalog/birds.zh-CN.json', import.meta.url), 'utf8'));
const index = createCatalogIndex(current); const byScience = new Map();
for (const row of avi.species) {
  const key = normalizeSpeciesName(row.scientificName);
  if (!byScience.has(key)) byScience.set(key, []);
  byScience.get(key).push(row);
}
const next = new Map(current.map(row => [row.id, structuredClone(row)]));
const registryPath = new URL('../catalog/species-id-registry.json', import.meta.url);
const registry = JSON.parse(readFileSync(registryPath, 'utf8'));
const report = { sourceRows: bridge.species.length, added: 0, enriched: 0, skipped: [], omittedAliases: [] };
for (const row of bridge.species) {
  const name = row.names?.zh_CN?.primary; const scientificName = row.latin;
  if (!name || !scientificName) { report.skipped.push({ scientificName, reason: 'missing-name' }); continue; }
  const aviRows = byScience.get(normalizeSpeciesName(scientificName)) || [];
  if (aviRows.length !== 1 || !aviRows[0].avibaseId) { report.skipped.push({ scientificName, reason: 'no-unambiguous-avilist-species-match' }); continue; }
  const taxon = aviRows[0]; const match = index.match({ scientificName, name });
  if (['ambiguous', 'conflict'].includes(match.status)) { report.skipped.push({ scientificName, name, reason: match.status }); continue; }
  const externalId = 'avilist:' + taxon.avibaseId;
  const id = match.species?.id || registry[externalId] || 'cn-' + createHash('sha256').update(externalId).digest('hex').slice(0, 20);
  if (next.has(id) && normalizeSpeciesName(next.get(id).scientificName) !== normalizeSpeciesName(scientificName)) { report.skipped.push({ scientificName, reason: 'id-conflict' }); continue; }
  const old = next.get(id);
  const proposed = { ...(old || { id, name, scientificName, category: '', description: '', features: [], regions: [], imageHint: '', aliases: [] }), englishName: taxon.englishName, avibaseId: taxon.avibaseId };
  next.set(id, proposed);
  if (validateCatalog([...next.values()], current).length) { if (old) next.set(id, old); else next.delete(id); report.skipped.push({ scientificName, name, reason: 'catalog-name-collision' }); continue; }
  for (const alias of [name, ...(row.names.zh_CN.aliases || [])]) {
    if (normalizeSpeciesName(alias) === normalizeSpeciesName(proposed.name) || proposed.aliases.includes(alias)) continue;
    proposed.aliases.push(alias);
    if (validateCatalog([...next.values()], current).length) { proposed.aliases.pop(); report.omittedAliases.push({ scientificName, alias }); }
  }
  registry[externalId] = id;
  if (old) report.enriched++; else report.added++;
}
const catalog = [...next.values()]; const errors = validateCatalog(catalog, current);
if (errors.length) throw new Error(errors.join('\n'));
const manifest = { status: 'noncommercial-competition-partial', complete: false, catalogCount: catalog.length, importedCount: report.added, enrichedCount: report.enriched, sourceVersion: bridge.version, sourceUrl: 'https://github.com/Niaoyouji/Chinese-bird-name-bridge', sourceBlob: 'e91528a49b81411af61fe0de8016e2e37e5e62f9', license: 'CC BY-NC 4.0', licenseUrl: 'https://github.com/Niaoyouji/Chinese-bird-name-bridge/blob/main/LICENSE-DATA', sha256: createHash('sha256').update(bridgeBytes).digest('hex'), retrievedAt: '2026-12-09', taxonomy: { source: 'AviList Core Team. 2026. AviList: The Global Avian Checklist, v2026.', url: 'https://doi.org/10.2173/avilist.v2026', license: 'CC BY 4.0', sha256: avi.sha256 }, modifications: 'Exact scientific-name matching, existing IDs and names retained, conflicting aliases omitted. Not a complete China checklist.', useRestriction: 'Noncommercial competition edition. Obtain separate permission or replace NC-derived data before commercial use.' };
if (args.includes('--apply')) {
  const write = (path, data) => writeFileSync(new URL('../catalog/' + path, import.meta.url), JSON.stringify(data, null, 2) + '\n');
  write('birds.zh-CN.json', catalog); write('species-id-registry.json', registry);
  write('china-checklist-source.json', manifest); write('competition-name-import-report.json', report);
}
console.log(JSON.stringify({ total: catalog.length, added: report.added, enriched: report.enriched, skipped: report.skipped.length, omittedAliases: report.omittedAliases.length, applied: args.includes('--apply') }));
