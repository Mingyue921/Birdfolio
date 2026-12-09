export function normalizeSpeciesName(value) {
  return String(value || '').normalize('NFKC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('en-US');
}

export function createCatalogIndex(items) {
  const scientific = new Map(); const names = new Map();
  const add = (map, value, item) => {
    const key = normalizeSpeciesName(value);
    if (!key) return;
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(item);
  };
  for (const item of items) {
    for (const name of [item.scientificName, ...(item.scientificAliases || [])]) add(scientific, name, item);
    for (const name of [item.name, ...(item.aliases || [])]) add(names, name, item);
  }
  function match(candidate) {
    const byScience = scientific.get(normalizeSpeciesName(candidate?.scientificName));
    const byName = names.get(normalizeSpeciesName(candidate?.name));
    if (byScience?.size > 1 || byName?.size > 1) return { status: 'ambiguous' };
    const s = byScience?.values().next().value; const n = byName?.values().next().value;
    if (s && n && s.id !== n.id) return { status: 'conflict' };
    const species = s || n;
    return species ? { status: 'matched', species } : { status: 'unmatched' };
  }
  return { match, scientific, names };
}

export function validateCatalog(items, baseline = []) {
  const errors = []; const ids = new Map(); const science = new Set();
  if (!Array.isArray(items)) return ['CATALOG_NOT_ARRAY'];
  for (const item of items) {
    if (!item || !String(item.id || '').trim() || !String(item.name || '').trim() || !String(item.scientificName || '').trim()) {
      errors.push('CATALOG_REQUIRED_FIELDS'); continue;
    }
    if (ids.has(item.id)) errors.push(`DUPLICATE_ID:${item.id}`);
    ids.set(item.id, item);
    const key = normalizeSpeciesName(item.scientificName);
    if (science.has(key)) errors.push(`DUPLICATE_SCIENTIFIC_NAME:${key}`);
    science.add(key);
    for (const field of ['aliases', 'scientificAliases', 'features', 'regions']) {
      if (item[field] !== undefined && (!Array.isArray(item[field]) || item[field].some(v => typeof v !== 'string'))) errors.push(`INVALID_${field}:${item.id}`);
    }
  }
  if (errors.length) return errors;
  const index = createCatalogIndex(items);
  for (const map of [index.scientific, index.names]) {
    for (const [key, values] of map) if (values.size > 1) errors.push(`AMBIGUOUS_NAME:${key}`);
  }
  for (const old of baseline) {
    const current = ids.get(old.id);
    if (!current || (normalizeSpeciesName(current.scientificName) !== normalizeSpeciesName(old.scientificName) &&
      !(current.scientificAliases || []).some(v => normalizeSpeciesName(v) === normalizeSpeciesName(old.scientificName)))) errors.push(`LEGACY_ID_CHANGED:${old.id}`);
  }
  return errors;
}
