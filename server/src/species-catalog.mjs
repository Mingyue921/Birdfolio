import { buildCatalog } from '../../catalog/catalog.mjs';

export const speciesCatalog = buildCatalog(process.env.DEPLOYMENT_PROFILE === 'competition' ? 'competition' : 'base');

function key(value) {
  return String(value || '').trim().toLocaleLowerCase('en-US');
}

export function findCatalogSpecies(candidate) {
  const scientificName = key(candidate?.scientificName);
  const name = key(candidate?.name);
  return speciesCatalog.find(item => key(item.scientificName) === scientificName || key(item.name) === name || item.aliases.some(alias => key(alias) === name));
}
