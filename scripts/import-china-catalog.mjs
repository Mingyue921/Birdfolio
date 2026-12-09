// Input: { metadata, species: [{sourceId,name,scientificName,aliases?,scientificAliases?}] }
// Dry-run by default. --apply writes the catalog, ID registry, and source manifest.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve, dirname, join } from 'node:path';
import { createCatalogIndex, validateCatalog, normalizeSpeciesName } from '../server/src/catalog-index.mjs';

export function importChecklist(current, input, registry = {}) {
  const meta = input.metadata || {};
  for (const key of ['source', 'sourceUrl', 'version', 'license', 'licenseUrl', 'scope', 'retrievedAt', 'expectedCount']) {
    if (!meta[key]) throw new Error(`SOURCE_METADATA_REQUIRED:${key}`);
  }
  if (!['CC0-1.0', 'CC-BY-4.0', 'CC-BY-SA-4.0'].includes(meta.license)) throw new Error('SOURCE_LICENSE_NOT_APPROVED');
  if (meta.scope !== 'China' || meta.complete !== true || meta.reviewed !== true) throw new Error('SOURCE_SCOPE_REVIEW_REQUIRED');
  for (const key of ['sourceUrl', 'licenseUrl']) if (new URL(meta[key]).protocol !== 'https:') throw new Error('SOURCE_HTTPS_REQUIRED');
  if (!Number.isFinite(Date.parse(meta.retrievedAt))) throw new Error('SOURCE_DATE_INVALID');
  if (!Array.isArray(input.species) || input.species.length !== meta.expectedCount) throw new Error('SOURCE_COUNT_MISMATCH');
  const index = createCatalogIndex(current); const next = new Map(current.map(item => [item.id, { ...item }]));
  const mapping = { ...registry }; const seen = new Set(); const targets = new Set();
  for (const row of input.species) {
    if (!row.sourceId || !row.name?.trim() || !row.scientificName?.trim() || !/\p{Script=Han}/u.test(row.name)) throw new Error('SOURCE_SPECIES_FIELDS_REQUIRED');
    const sourceKey = meta.source + ':' + row.sourceId;
    if (seen.has(sourceKey)) throw new Error('DUPLICATE_SOURCE_ID');
    seen.add(sourceKey);
    const matched = index.match(row);
    if (['ambiguous', 'conflict'].includes(matched.status)) throw new Error('SOURCE_NAME_CONFLICT');
    const id = mapping[sourceKey] || matched.species?.id || 'cn-' + createHash('sha256').update(sourceKey).digest('hex').slice(0, 20);
    if (matched.species && matched.species.id !== id) throw new Error('SOURCE_ID_MAPPING_CONFLICT');
    if (targets.has(id)) throw new Error('DUPLICATE_TARGET_SPECIES');
    targets.add(id); mapping[sourceKey] = id;
    const old = next.get(id);
    const aliases = [...new Set([...(old?.aliases || []), ...(row.aliases || []), ...(old && old.name !== row.name ? [row.name] : [])])];
    const scientificAliases = [...new Set([...(old?.scientificAliases || []), ...(row.scientificAliases || []), ...(old && normalizeSpeciesName(old.scientificName) !== normalizeSpeciesName(row.scientificName) ? [old.scientificName] : [])])];
    next.set(id, { ...(old || { id, name: row.name.trim(), category: '', description: '', features: [], regions: [], imageHint: '' }), scientificName: row.scientificName.trim(), aliases, scientificAliases });
  }
  const catalog = [...next.values()]; const errors = validateCatalog(catalog, current);
  if (errors.length) throw new Error(errors.join('\n'));
  return { catalog, registry: mapping, metadata: { ...meta, importedCount: input.species.length, catalogCount: catalog.length } };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  try {
    const inputPath = process.argv.slice(2).find(arg => !arg.startsWith('--'));
    if (!inputPath) throw new Error('Usage: node scripts/import-china-catalog.mjs source.json [--apply]');
    const bytes = readFileSync(resolve(inputPath));
    const current = JSON.parse(readFileSync(join(root, 'catalog/birds.zh-CN.json'), 'utf8'));
    const registry = JSON.parse(readFileSync(join(root, 'catalog/species-id-registry.json'), 'utf8'));
    const result = importChecklist(current, JSON.parse(bytes), registry);
    result.metadata.sha256 = createHash('sha256').update(bytes).digest('hex');
    if (process.argv.includes('--apply')) {
      const write = (path, value) => writeFileSync(join(root, path), JSON.stringify(value, null, 2) + '\n');
      write('catalog/birds.zh-CN.json', result.catalog);
      write('catalog/species-id-registry.json', result.registry);
      write('catalog/china-checklist-source.json', result.metadata);
    }
    console.log(JSON.stringify({ applied: process.argv.includes('--apply'), ...result.metadata }, null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
