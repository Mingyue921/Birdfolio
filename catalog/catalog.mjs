import { readFileSync } from 'node:fs';

function read(path) {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
}

// Genus transfers with unchanged species concepts. Retain ambiguous historical IDs separately.
const transfers = new Map([
  ['Charadrius dubius', 'Thinornis dubius'],
  ['Glaucidium brodiei', 'Taenioptynx brodiei'],
  ['Sinosuthora webbiana', 'Suthora webbiana']
]);

export function buildCatalog(edition = 'base') {
  if (!['base', 'competition'].includes(edition)) throw new Error('Unknown catalogue edition');
  const names = edition === 'competition' ? read('./competition/names.json') : {};
  const birds = read('./mobile-base.json');
  const legacy = new Map(birds.map(bird => [transfers.get(bird.scientificName) || bird.scientificName, bird]));
  for (const [avibaseId, scientificName, englishName, order, family] of read('./avilist-2026.json')) {
    const [chineseName, ...variants] = names[avibaseId] || [];
    const old = legacy.get(scientificName);
    const bird = old || { id: avibaseId, name: chineseName || englishName || scientificName,
      category: family, regions: [], description: '', imageHint: '', dataSource: 'AviList v2026' };
    const aliases = [...(bird.aliases || []), old?.scientificName, englishName, chineseName, ...variants];
    Object.assign(bird, { avibaseId, scientificName, englishName, order, family,
      aliases: [...new Set(aliases.filter(s => s && s !== bird.name && s !== scientificName))] });
    if (!old) birds.push(bird);
  }
  return birds;
}
