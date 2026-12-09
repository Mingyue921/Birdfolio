import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBirdfolioServer } from '../src/server.mjs';
import { cleanupExpiredMedia } from '../src/media-cleanup.mjs';
import { cleanupExpiredDemoAccounts } from '../src/demo-cleanup.mjs';
import { createLocalMediaStorage } from '../src/platform/media-storage.mjs';
import { openDatabase } from '../src/database.mjs';

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
test('crop requests protect original ownership, retain original observations and expire crops', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'birdfolio-crop-')); const storage = createLocalMediaStorage(dir);
  const db = openDatabase(join(dir, 'test.db'), { seed: false }); let calls = 0; const contexts = [];
  const server = createBirdfolioServer({ dataDir: dir, db, mediaStorage: storage,
    logger: { info() {}, error() {}, warn() {} },
    scheduleMediaCleanupImpl: () => () => {}, scheduleDemoCleanupImpl: () => () => {},
    env: { DEPLOYMENT_PROFILE: 'competition', COMPETITION_DEMO_LOGIN: 'true', REQUIRE_AUTH: 'true', DEMO_MODE: 'false', AI_DAILY_LIMIT: '50' },
    visionProvider: { configured: true, modelVersion: 'test', name: 'test', async identify(input) { calls++; contexts.push(input); return { content: '[{"name":"白鹭","scientificName":"Egretta garzetta","score":0.9}]' }; } }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const api = async (path, token, body, method) => {
    const response = await fetch(base + path, { method: method || (body === undefined ? 'GET' : 'POST'), headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  try {
    const a = (await api('/api/auth/demo-session', '', {})).body;
    const b = (await api('/api/auth/demo-session', '', {})).body;
    const upload = async token => (await api('/api/media', token, { dataUrl: png })).body;
    const original = await upload(a.accessToken); const crop = await upload(a.accessToken); const foreign = await upload(b.accessToken);
    const input = { mediaId: crop.mediaId, originalMediaId: original.mediaId, province: '福建', city: '福州', observedAt: '2026-12-09', latitude: 26.123456 };
    assert.equal((await api('/api/identify/image', a.accessToken, { ...input, originalMediaId: foreign.mediaId })).status, 404);
    assert.equal((await api('/api/identify/image', b.accessToken, input)).status, 404);
    assert.equal((await api('/api/identify/image', a.accessToken, { ...input, observedAt: '2026-02-30' })).status, 400);
    const first = await api('/api/identify/image', a.accessToken, input);
    assert.equal(first.status, 200); assert.equal(first.body.originalMediaId, original.mediaId);
    assert.equal((await api('/api/identify/image', a.accessToken, input)).body.cacheHit, true); assert.equal(calls, 1);
    await api('/api/identify/image', a.accessToken, { ...input, city: '厦门' }); assert.equal(calls, 2);
    assert.equal(contexts[0].province, '福建'); assert.equal(contexts[0].latitude, undefined);
    const confirmed = await api(`/api/identify/${first.body.requestId}/confirm`, a.accessToken, { speciesId: 'egret', observation: { id: 'saved', mediaId: foreign.mediaId, imageUrl: foreign.url } });
    assert.equal(confirmed.status, 200);
    const saved = (await api('/api/observations', a.accessToken)).body.find(row => row.id === 'saved');
    assert.equal(saved.mediaId, original.mediaId); assert.equal(saved.imageUri, original.url);
    assert.equal(db.prepare('SELECT original_media_id FROM identify_requests WHERE id=?').get(first.body.requestId).original_media_id, original.mediaId);
    assert.equal((await api('/api/observations/foreign', a.accessToken, { mediaId: foreign.mediaId, updatedAt: Date.now() }, 'PUT')).status, 404);
    db.prepare('UPDATE media SET expires_at=1').run();
    await cleanupExpiredMedia(db, { storage });
    assert.equal(db.prepare('SELECT deleted_at FROM media WHERE id=?').get(original.mediaId).deleted_at, 0);
    assert.ok(db.prepare('SELECT deleted_at FROM media WHERE id=?').get(crop.mediaId).deleted_at > 0);
    const retained = await fetch(base + saved.imageUrl, { headers: { authorization: `Bearer ${a.accessToken}` } });
    assert.equal(retained.status, 200); assert.deepEqual(Buffer.from(await retained.arrayBuffer()), Buffer.from(png.split(',')[1], 'base64'));
    assert.equal((await fetch(base + saved.imageUrl, { headers: { authorization: `Bearer ${b.accessToken}` } })).status, 401);
    assert.equal((await api('/api/identify/image', a.accessToken, input)).status, 404);
    const synced = await api('/api/observations/saved', a.accessToken, { speciesId: 'egret', updatedAt: Date.now() + 1 }, 'PUT');
    assert.equal(synced.status, 200);
    assert.equal((await api('/api/observations', a.accessToken)).body.find(row => row.id === 'saved').mediaId, original.mediaId);
    const pushed = await api('/api/sync/push', a.accessToken, { records: [
      { id: 'parallel-one', speciesId: 'egret', updatedAt: Date.now() },
      { id: 'parallel-two', speciesId: 'egret', updatedAt: Date.now() }
    ] });
    assert.equal(pushed.status, 200); assert.equal(pushed.body.applied, 2);
    db.prepare('UPDATE demo_accounts SET expires_at=1 WHERE user_id=?').run(a.userId);
    await cleanupExpiredDemoAccounts(db, { storage });
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM observation_media_refs').get().n, 0);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM media WHERE user_id=?').get(a.userId).n, 0);
  } finally { await new Promise(resolve => server.close(resolve)); rmSync(dir, { recursive: true, force: true }); }
});
