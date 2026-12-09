import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCatalogIndex, validateCatalog } from '../src/catalog-index.mjs';
import { normalizeIdentificationContext, identificationCacheKey } from '../src/identification-context.mjs';
import { createVisionProvider } from '../src/platform/vision-provider.mjs';
import { identifyBird } from '../src/identification.mjs';
import { importChecklist } from '../../scripts/import-china-catalog.mjs';
import { speciesCatalog, findCatalogSpecies } from '../src/species-catalog.mjs';

const birds = [
  { id: 'old', name: '原鸟', scientificName: 'Avis old', aliases: ['别名'] },
  { id: 'new', name: '新鸟', scientificName: 'Avis new', scientificAliases: ['Avis former'] }
];
test('competition catalog includes name-only additions matched consistently by Chinese and scientific name', () => {
  assert.ok(speciesCatalog.length > 1000);
  const bird = findCatalogSpecies({ scientificName: 'Treron sieboldii' });
  assert.equal(bird.name, '红翅绿鸠');
  assert.equal(findCatalogSpecies({ name: '红翅绿鸠' }).id, bird.id);
  assert.deepEqual(bird.features, []);
  assert.equal(findCatalogSpecies({ scientificName: 'Egretta garzetta' }).id, 'egret');
});
test('catalog indexes normalized names, historical scientific names and conflicts without guessing', () => {
  const index = createCatalogIndex(birds);
  assert.equal(index.match({ scientificName: '  AVIS   former ' }).species.id, 'new');
  assert.equal(index.match({ name: '别名' }).species.id, 'old');
  assert.equal(index.match({ scientificName: 'Avis new', name: '原鸟' }).status, 'conflict');
  assert.equal(index.match({ name: '新' }).status, 'unmatched');
  assert.deepEqual(validateCatalog(birds, birds), []);
  assert.ok(validateCatalog([...birds, { ...birds[1], id: 'other' }]).some(e => e.startsWith('DUPLICATE_SCIENTIFIC')));
  assert.ok(validateCatalog([birds[1]], birds).includes('LEGACY_ID_CHANGED:old'));
  assert.ok(validateCatalog([...birds, { id: 'third', name: '第三', scientificName: 'Avis third', aliases: ['别名'] }]).includes('AMBIGUOUS_NAME:别名'));
});

test('licensed import retains legacy IDs and registry across scientific name changes', () => {
  const metadata = { source: 'test-only', sourceUrl: 'https://example.test/data', version: '1', license: 'CC0-1.0', licenseUrl: 'https://example.test/license', scope: 'China', retrievedAt: '2026-12-09', expectedCount: 2, complete: true, reviewed: true };
  const species = [{ sourceId: '1', name: '原鸟', scientificName: 'Avis old' }, { sourceId: '2', name: '新鸟', scientificName: 'Avis new', aliases: ['新别名'] }];
  const result = importChecklist([birds[0]], { metadata, species });
  assert.equal(result.catalog[0].id, 'old');
  const id = result.registry['test-only:2'];
  const changed = importChecklist(result.catalog, { metadata, species: [species[0], { ...species[1], scientificName: 'Avis revised' }] }, result.registry);
  assert.equal(changed.registry['test-only:2'], id);
  assert.equal(createCatalogIndex(changed.catalog).match({ scientificName: 'Avis new' }).species.id, id);
  assert.equal(createCatalogIndex(changed.catalog).match({ name: '新别名' }).species.id, id);
  assert.throws(() => importChecklist([], { metadata: { ...metadata, license: 'unknown' }, species }), /LICENSE/);
  assert.throws(() => importChecklist([], { metadata: { ...metadata, complete: false }, species }), /REVIEW/);
});

test('context validates dates and cache separates full normalized context, catalog, model and prompt', () => {
  assert.throws(() => normalizeIdentificationContext({ observedAt: '2026-02-30' }), /INVALID_OBSERVED_AT/);
  const context = normalizeIdentificationContext({ province: ' 福建 ', city: '福州', observedAt: '2026-12-09T10:00:00+08:00', habitat: '湿地', placeName: 'ignored', latitude: 26.123 });
  assert.equal(context.observedAt, '2026-12-09'); assert.equal(context.placeName, ''); assert.equal(context.latitude, undefined);
  const key = identificationCacheKey('image', context, 'm', 'v', 'p');
  for (const changed of [{ ...context, city: '厦门' }, { ...context, observedAt: '2026-12-10' }, { ...context, habitat: '森林' }]) assert.notEqual(identificationCacheKey('image', changed, 'm', 'v', 'p'), key);
  assert.notEqual(identificationCacheKey('image', context, 'm2', 'v', 'p'), key);
  assert.notEqual(identificationCacheKey('image', context, 'm', 'v2', 'p'), key);
  assert.notEqual(identificationCacheKey('image', context, 'm', 'v', 'p2'), key);
});

test('model receives bounded coarse context as user data and ranking does not invent geographic evidence', async () => {
  let payload;
  const provider = createVisionProvider({ VISION_API_URL: 'https://example.test', VISION_API_KEY: 'test', VISION_MODEL: 'test' }, {
    fetchImpl: async (url, init) => { payload = JSON.parse(init.body); return { status: 200, ok: true, json: async () => ({ choices: [{ message: { content: '[{"name":"白鹭","scientificName":"Egretta garzetta","score":0.8}]' } }] }) }; }
  });
  const result = await identifyBird({ imageBase64: 'data:image/png;base64,aA==', province: '福建', city: '福州', observedAt: '2026-12-09', habitat: '湿地', latitude: 26.123456 }, {}, provider);
  assert.equal(payload.messages[0].role, 'system');
  assert.match(JSON.stringify(payload.messages[1]), /福建/); assert.match(JSON.stringify(payload.messages[1]), /2026-12-09/);
  assert.doesNotMatch(JSON.stringify(payload), /26\.123456/);
  assert.equal(result.candidates[0].speciesId, 'egret'); assert.equal(result.candidates[0].contextScore, 0); assert.equal(result.candidates[0].finalScore, 0.8);
});
