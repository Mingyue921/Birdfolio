import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createCatalogIndex } from './catalog-index.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const speciesCatalog = JSON.parse(readFileSync(join(here, '..', '..', 'catalog', 'birds.zh-CN.json'), 'utf8'));

export const catalogVersion = createHash('sha256').update(JSON.stringify(speciesCatalog)).digest('hex');
const index = createCatalogIndex(speciesCatalog);
export const matchCatalogSpecies = candidate => index.match(candidate);

export function findCatalogSpecies(candidate) {
  return matchCatalogSpecies(candidate).species;
}
