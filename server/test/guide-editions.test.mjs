import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCatalog } from '../../catalog/catalog.mjs';
import { readFileSync } from 'node:fs';

test('edition packaging preserves legacy IDs and isolates the Chinese overlay', () => {
  const base = buildCatalog('base');
  const competition = buildCatalog('competition');
  const originals = JSON.parse(readFileSync(new URL('../../catalog/birds.zh-CN.json', import.meta.url)));
  const ids = new Set(base.map(b => b.id));
  assert.equal(base.length, 11174);
  assert.equal(ids.size, base.length);
  assert.ok(originals.every(b => ids.has(b.id)));
  assert.deepEqual(base.map(b => b.id), competition.map(b => b.id));
  const nameCount = list => list.filter(b => /\p{Script=Han}/u.test(b.name)).length;
  assert.equal(nameCount(base), 62);
  assert.equal(nameCount(competition), 1467);
  for (const [latin, zh] of [['Gracupica nigricollis', '黑领椋鸟'], ['Pycnonotus jocosus', '红耳鹎']]) {
    assert.equal(competition.find(b => b.scientificName === latin)?.name, zh);
    assert.notEqual(base.find(b => b.scientificName === latin)?.name, zh);
  }
});
