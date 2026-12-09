import { readFileSync } from 'node:fs';
import { validateCatalog } from '../server/src/catalog-index.mjs';
const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const catalog = read('../catalog/birds.zh-CN.json');
const errors = validateCatalog(catalog, read('../catalog/legacy-species-ids.json'));
if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
else console.log(`Catalog valid: ${catalog.length} species; legacy IDs preserved.`);
