import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { openDatabase } from '../src/database.mjs';
import { saveMedia } from '../src/media.mjs';
import { createMailProvider } from '../src/platform/mail-provider.mjs';
import { createLocalMediaStorage } from '../src/platform/media-storage.mjs';
import { createObsMediaStorage } from '../src/platform/media-storage.mjs';
import { createPostgresAdapter } from '../src/platform/postgres.mjs';
import { migratePostgres } from '../src/platform/postgres-migrations.mjs';
import { createPersistentRateLimiter } from '../src/platform/rate-limiter.mjs';
import { createVisionProvider } from '../src/platform/vision-provider.mjs';
import { protectCommunityLocation, protectObservationLocation } from '../src/privacy/location-policy.mjs';
import { createBirdfolioServer } from '../src/server.mjs';

const { Pool } = pg;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

test('media object is rolled back when database insertion fails', async () => {
  const objects = new Map();
  const storage = { async putObject(key, value) { objects.set(key, value); return { key, locator: `memory://${key}` }; }, async deleteObject(key) { objects.delete(key); return true; } };
  const db = { prepare() { return { async run() { throw new Error('DB_WRITE_FAILED'); } }; } };
  await assert.rejects(saveMedia({ db, storage, userId: 'user', buffer: png, mime: 'image/png' }), /DB_WRITE_FAILED/);
  assert.equal(objects.size, 0);
});

test('storage failure does not create a media database row', async () => {
  let inserts = 0;
  const db = { prepare() { return { async run() { inserts += 1; } }; } };
  const storage = { async putObject() { throw new Error('OBS_DOWN'); }, async deleteObject() { return true; } };
  await assert.rejects(saveMedia({ db, storage, userId: 'user', buffer: png, mime: 'image/png' }), /MEDIA_STORAGE_UNAVAILABLE/);
  assert.equal(inserts, 0);
});

test('failed object rollback retains an expired cleanup record', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'birdfolio-orphan-')); const db = openDatabase(join(dir, 'orphan.db'), { seed: false });
  const objects = new Map(); let insertCount = 0;
  const originalPrepare = db.prepare.bind(db);
  db.prepare = sql => {
    if (String(sql).startsWith('INSERT INTO posts')) return { run() { throw new Error('POST_WRITE_FAILED'); } };
    return originalPrepare(sql);
  };
  const storage = { kind: 'test', async putObject(key, value) { objects.set(key, value); return { key, locator: `memory://${key}` }; }, async deleteObject() { return false; }, async getObject(key) { return objects.get(key); }, async health() { return true; } };
  const server = createBirdfolioServer({ dataDir: dir, db, mediaStorage: storage, env: {}, scheduleMediaCleanupImpl: () => () => {} });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/posts`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'title', body: 'body', imageBase64: `data:image/png;base64,${png.toString('base64')}` }) });
    assert.equal(response.status, 500); insertCount = originalPrepare('SELECT COUNT(*) AS count FROM media WHERE expires_at<=?').get(Date.now()).count;
    assert.equal(insertCount, 1); assert.equal(objects.size, 1);
  } finally { await new Promise(resolve => server.close(resolve)); rmSync(dir, { recursive: true, force: true }); }
});

test('OBS adapter uses private object operations and surfaces provider failures', async () => {
  const calls = [];
  const client = {
    putObject(input, callback) { calls.push(['put', input]); (async () => { const chunks = []; for await (const chunk of input.Body) chunks.push(chunk); assert.deepEqual(Buffer.concat(chunks), png); assert.equal(input.ContentLength, png.length); })().then(() => callback(null, { CommonMsg: { Status: 200 } }), callback); },
    getObject(input, callback) { calls.push(['get', input]); callback(null, { CommonMsg: { Status: 200 }, InterfaceResult: { Content: Readable.from([png.subarray(0, 7), png.subarray(7)]) } }); },
    deleteObject(input, callback) { calls.push(['delete', input]); callback(null, { CommonMsg: { Status: 204 } }); },
    getBucketMetadata(input, callback) { calls.push(['health', input]); callback(null, { CommonMsg: { Status: 200 } }); }
  };
  const storage = await createObsMediaStorage({ OBS_BUCKET: 'private-bucket', OBS_ENDPOINT: 'https://obs.example', OBS_ACCESS_KEY_ID: 'id', OBS_SECRET_ACCESS_KEY: 'secret' }, { obsModule: {}, client });
  assert.match((await storage.putObject('bird.png', png, 'image/png')).locator, /^obs:\/\/private-bucket\//);
  assert.deepEqual(await storage.getObject('bird.png'), png); assert.equal(await storage.deleteObject('bird.png'), true); assert.equal(await storage.health(), true);
  assert.deepEqual(calls.map(item => item[0]), ['put', 'get', 'delete', 'health']);
  assert.equal(calls[1][1].SaveAsStream, true);
  const failed = await createObsMediaStorage({ OBS_BUCKET: 'private-bucket' }, { obsModule: {}, client: { putObject(input, callback) { callback(new Error('OBS_DOWN')); } } });
  await assert.rejects(failed.putObject('bird.png', png), /OBS_DOWN/);
});

test('OBS reads preserve binary bytes and reject text or broken streams', async () => {
  const binary = Buffer.from([0xff, 0xd8, 0x00, 0x80, 0xfe, 0xff, 0xd9]);
  let content;
  const storage = await createObsMediaStorage({ OBS_BUCKET: 'private-bucket' }, {
    obsModule: {},
    client: { getObject(input, callback) { callback(null, { CommonMsg: { Status: 200 }, InterfaceResult: { Content: content } }); } }
  });
  content = Readable.from([binary.subarray(0, 3), binary.subarray(3)]);
  assert.deepEqual(await storage.getObject('bird.jpg'), binary);
  content = binary.toString('utf8');
  await assert.rejects(storage.getObject('bird.jpg'), /OBS_INVALID_BODY/);
  content = Readable.from((async function* () { yield binary; throw new Error('STREAM_INTERRUPTED'); })());
  await assert.rejects(storage.getObject('bird.jpg'), /STREAM_INTERRUPTED/);
});

test('local media storage rejects traversal and round-trips bytes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'birdfolio-storage-'));
  try {
    const storage = createLocalMediaStorage(dir);
    await storage.putObject('bird.png', png, 'image/png');
    assert.deepEqual(await storage.getObject('bird.png'), png);
    await assert.rejects(storage.putObject('../outside.png', png), /INVALID_MEDIA_KEY/);
    assert.equal(await storage.deleteObject('bird.png'), true);
    assert.equal(await storage.getObject('bird.png'), null);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('persistent rate limiter survives limiter recreation', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'birdfolio-rate-')); const db = openDatabase(join(dir, 'rate.db'), { seed: false });
  try {
    await createPersistentRateLimiter(db)('login:user', 2, 60_000);
    await createPersistentRateLimiter(db)('login:user', 2, 60_000);
    await assert.rejects(createPersistentRateLimiter(db)('login:user', 2, 60_000), /RATE_LIMITED/);
  } finally { db.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('mail provider reports success and provider failure without exposing credentials', async () => {
  let sent;
  const success = createMailProvider({ MAIL_PROVIDER_URL: 'https://mail.example/send', MAIL_PROVIDER_TOKEN: 'secret' }, { fetchImpl: async (url, init) => { sent = { url, init }; return { ok: true }; } });
  await success.sendVerificationCode({ email: 'user@example.com', code: '123456', expiresIn: 600 });
  assert.equal(sent.url, 'https://mail.example/send'); assert.equal(JSON.parse(sent.init.body).template, 'birdfolio-login-code');
  const failed = createMailProvider({ MAIL_PROVIDER_URL: 'https://mail.example/send' }, { fetchImpl: async () => ({ ok: false }) });
  await assert.rejects(failed.sendVerificationCode({ email: 'user@example.com', code: '123456', expiresIn: 600 }), /PROVIDER_UNAVAILABLE/);
});

test('server-side location policy keeps private exact coordinates and blurs protected records', () => {
  const exact = protectObservationLocation({ speciesId: 'egret', latitude: 26.123456, longitude: 119.987654, fuzzyLocation: false });
  assert.equal(exact.latitude, 26.123456); assert.equal(exact.locationPrecision, 'exact');
  const fuzzy = protectObservationLocation({ speciesId: 'egret', latitude: 26.123456, longitude: 119.987654, fuzzyLocation: true });
  assert.equal(fuzzy.latitude, 26.12); assert.equal(fuzzy.longitude, 119.99); assert.equal(fuzzy.locationPrecision, 'coarse');
  const sensitive = protectObservationLocation({ speciesId: 'rare-bird', latitude: 26.123456, longitude: 119.987654 }, { SENSITIVE_SPECIES_IDS: 'rare-bird' });
  assert.equal(sensitive.latitude, 26.12); assert.equal(sensitive.fuzzyLocation, true);
  assert.deepEqual(protectCommunityLocation({ latitude: 26.1, longitude: 119.1, coordinates: [119.1, 26.1], title: 'bird' }), { title: 'bird', locationPrecision: 'place-name' });
});

test('liveness succeeds while readiness fails closed on dependency failure', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'birdfolio-health-'));
  const storage = { kind: 'test', async health() { throw new Error('STORAGE_DOWN'); }, async deleteObject() { return true; }, async getObject() { return null; }, async putObject() {} };
  const server = createBirdfolioServer({ dataDir: dir, databasePath: join(dir, 'health.db'), mediaStorage: storage, scheduleMediaCleanupImpl: () => () => {} });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(`${origin}/health/live`)).status, 200);
    const ready = await fetch(`${origin}/health/ready`); assert.equal(ready.status, 503); assert.equal((await ready.json()).error, 'DEPENDENCY_UNAVAILABLE');
  } finally { await new Promise(resolve => server.close(resolve)); rmSync(dir, { recursive: true, force: true }); }
});

const maasEnv = () => ({ VISION_PROVIDER: 'huawei_maas', VISION_API_URL: 'https://maas.example/v1/chat/completions', VISION_API_KEY: 'secret', VISION_MODEL: 'vision-model' });
const okResponse = () => ({ status: 200, ok: true, async json() { return { choices: [{ message: { content: '[]' } }] }; } });

test('MaaS health succeeds on 200 with choices', async () => {
  const provider = createVisionProvider(maasEnv(), { fetchImpl: async () => okResponse() });
  assert.equal(await provider.health(), true);
});

test('MaaS health fails on 401', async () => {
  const provider = createVisionProvider(maasEnv(), { fetchImpl: async () => ({ status: 401, ok: false }) });
  await assert.rejects(provider.health(), /VISION_HEALTH_AUTH/);
});

test('MaaS health fails on 403', async () => {
  const provider = createVisionProvider(maasEnv(), { fetchImpl: async () => ({ status: 403, ok: false }) });
  await assert.rejects(provider.health(), /VISION_HEALTH_AUTH/);
});

test('MaaS health fails on 429', async () => {
  const provider = createVisionProvider(maasEnv(), { fetchImpl: async () => ({ status: 429, ok: false }) });
  await assert.rejects(provider.health(), /VISION_HEALTH_QUOTA/);
});

test('MaaS health fails on 5xx', async () => {
  const provider = createVisionProvider(maasEnv(), { fetchImpl: async () => ({ status: 503, ok: false }) });
  await assert.rejects(provider.health(), /VISION_HEALTH_UPSTREAM/);
});

test('MaaS health fails on timeout', async () => {
  const provider = createVisionProvider(maasEnv(), { fetchImpl: async () => { const error = new Error('aborted'); error.name = 'TimeoutError'; throw error; } });
  await assert.rejects(provider.health(), /VISION_HEALTH/);
});

test('MaaS health fails on invalid response without choices', async () => {
  const provider = createVisionProvider(maasEnv(), { fetchImpl: async () => ({ status: 200, ok: true, async json() { return { choices: [] }; } }) });
  await assert.rejects(provider.health(), /VISION_HEALTH_INVALID_RESPONSE/);
});

test('MaaS health fails on invalid JSON', async () => {
  const provider = createVisionProvider(maasEnv(), { fetchImpl: async () => ({ status: 200, ok: true, async json() { throw new Error('bad json'); } }) });
  await assert.rejects(provider.health(), /VISION_HEALTH_INVALID_RESPONSE/);
});

test('MaaS health caches result to avoid repeated MaaS calls', async () => {
  let calls = 0;
  const env = { ...maasEnv(), VISION_HEALTH_TTL_MS: '30000' };
  const provider = createVisionProvider(env, { fetchImpl: async () => { calls += 1; return okResponse(); } });
  assert.equal(await provider.health(), true);
  assert.equal(await provider.health(), true);
  assert.equal(calls, 1);
});

test('MaaS health cache revalidates after TTL', async () => {
  let calls = 0;
  let currentTime = 1000;
  const env = { ...maasEnv(), VISION_HEALTH_TTL_MS: '1000' };
  const provider = createVisionProvider(env, { now: () => currentTime, fetchImpl: async () => { calls += 1; return okResponse(); } });
  assert.equal(await provider.health(), true);
  currentTime += 1001;
  assert.equal(await provider.health(), true);
  assert.equal(calls, 2);
});

test('MaaS health coalesces concurrent checks', async () => {
  let calls = 0;
  const provider = createVisionProvider(maasEnv(), { fetchImpl: async () => { calls += 1; await new Promise(resolve => setTimeout(resolve, 10)); return okResponse(); } });
  assert.deepEqual(await Promise.all([provider.health(), provider.health(), provider.health()]), [true, true, true]);
  assert.equal(calls, 1);
});

test('MaaS health cache propagates failure without repeated calls', async () => {
  let calls = 0;
  const env = { ...maasEnv(), VISION_HEALTH_TTL_MS: '30000' };
  const provider = createVisionProvider(env, { fetchImpl: async () => { calls += 1; return { status: 429, ok: false }; } });
  await assert.rejects(provider.health(), /VISION_HEALTH_QUOTA/);
  await assert.rejects(provider.health(), /VISION_HEALTH_QUOTA/);
  assert.equal(calls, 1);
});

test('MaaS health fails when provider is not configured', async () => {
  const provider = createVisionProvider({});
  await assert.rejects(provider.health(), /VISION_PROVIDER_NOT_CONFIGURED/);
});

test('readiness returns 503 when MaaS health fails', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'birdfolio-maas-health-'));
  const visionProvider = { name: 'huawei_maas', modelVersion: 'test', configured: true, async identify() { return { provider: 'huawei_maas', modelVersion: 'test', elapsedMs: 0, content: '[]' }; }, async health() { throw new Error('VISION_HEALTH_AUTH'); } };
  const server = createBirdfolioServer({ dataDir: dir, databasePath: join(dir, 'health.db'), visionProvider, scheduleMediaCleanupImpl: () => () => {} });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    const ready = await fetch(`${origin}/health/ready`);
    assert.equal(ready.status, 503);
    assert.equal((await ready.json()).error, 'DEPENDENCY_UNAVAILABLE');
  } finally { await new Promise(resolve => server.close(resolve)); rmSync(dir, { recursive: true, force: true }); }
});

test('readiness returns 200 with vision name when all dependencies including MaaS are healthy', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'birdfolio-maas-ok-'));
  const visionProvider = { name: 'huawei_maas', modelVersion: 'test', configured: true, async identify() { return { provider: 'huawei_maas', modelVersion: 'test', elapsedMs: 0, content: '[]' }; }, async health() { return true; } };
  const server = createBirdfolioServer({ dataDir: dir, databasePath: join(dir, 'health.db'), visionProvider, scheduleMediaCleanupImpl: () => () => {} });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    const ready = await fetch(`${origin}/health/ready`);
    assert.equal(ready.status, 200);
    const body = await ready.json();
    assert.equal(body.ok, true);
    assert.equal(body.vision, 'huawei_maas');
  } finally { await new Promise(resolve => server.close(resolve)); rmSync(dir, { recursive: true, force: true }); }
});

test('readiness 503 does not expose API key or upstream response', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'birdfolio-maas-redact-'));
  const visionProvider = { name: 'huawei_maas', modelVersion: 'test', configured: true, async identify() { return { provider: 'huawei_maas', modelVersion: 'test', elapsedMs: 0, content: '[]' }; }, async health() { throw new Error('VISION_HEALTH_AUTH'); } };
  const server = createBirdfolioServer({ dataDir: dir, databasePath: join(dir, 'health.db'), visionProvider, scheduleMediaCleanupImpl: () => () => {} });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    const ready = await fetch(`${origin}/health/ready`);
    const body = await ready.json();
    const serialized = JSON.stringify(body);
    for (const secret of ['secret', 'VISION_API_KEY', 'maas.example', 'Bearer']) assert.doesNotMatch(serialized, new RegExp(secret));
  } finally { await new Promise(resolve => server.close(resolve)); rmSync(dir, { recursive: true, force: true }); }
});

test('production factory refuses incomplete release configuration', async () => {
  const { createProductionServer } = await import('../src/server.mjs');
  await assert.rejects(createProductionServer({ env: { NODE_ENV: 'production' } }), /PRODUCTION_CONFIG_INVALID/);
});

const integrationUrl = String(process.env.TEST_DATABASE_URL || '').trim();
test('PostgreSQL migrations are idempotent and core API contract matches SQLite', { skip: !integrationUrl }, async () => {
  const admin = new Pool({ connectionString: integrationUrl, ssl: false });
  const schema = `birdfolio_test_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
  await admin.query(`CREATE SCHEMA "${schema}"`);
  const scopedUrl = new URL(integrationUrl); scopedUrl.searchParams.set('options', `-c search_path=${schema}`);
  const pool = new Pool({ connectionString: scopedUrl.toString(), max: 1, ssl: false });
  const db = createPostgresAdapter(pool); let server;
  try {
    await migratePostgres(db); await migratePostgres(db);
    assert.deepEqual((await db.prepare('SELECT version FROM schema_migrations ORDER BY version').all()).map(row => Number(row.version)), [1, 2, 3, 4]);
    await assert.rejects(migratePostgres(db, { migrationList: [{ version: 5, name: 'rollback_probe', sql: 'CREATE TABLE rollback_probe(id INTEGER); SELECT * FROM table_that_does_not_exist;' }] }));
    assert.equal(await db.prepare("SELECT to_regclass('rollback_probe') AS name").get().then(row => row.name), null);
    assert.deepEqual((await db.prepare('SELECT version FROM schema_migrations ORDER BY version').all()).map(row => Number(row.version)), [1, 2, 3, 4]);
    const dir = mkdtempSync(join(tmpdir(), 'birdfolio-pg-'));
    server = createBirdfolioServer({ dataDir: dir, db, mediaStorage: createLocalMediaStorage(dir), visionProvider: { configured: true, modelVersion: 'pg-test', async identify() { return { content: '[{"name":"白鹭","scientificName":"Egretta garzetta","score":0.9}]' }; } }, env: { DATABASE_PROVIDER: 'postgres', REQUIRE_AUTH: 'true', AUTH_DEBUG_CODES: 'true', DEMO_MODE: 'false' } });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const origin = `http://127.0.0.1:${server.address().port}`;
    const request = async (path, init = {}) => { const response = await fetch(origin + path, { ...init, headers: { 'content-type': 'application/json', ...(init.headers || {}) } }); return { response, body: await response.json() }; };
    const code = await request('/api/auth/request-code', { method: 'POST', body: JSON.stringify({ email: 'postgres@example.com' }) });
    const session = await request('/api/auth/verify-code', { method: 'POST', body: JSON.stringify({ email: 'postgres@example.com', code: code.body.debugCode }) });
    const headers = { authorization: `Bearer ${session.body.accessToken}` };
    const saved = await request('/api/observations/pg-observation', { method: 'PUT', headers, body: JSON.stringify({ speciesId: 'egret', latitude: 26.1234, longitude: 119.9876, fuzzyLocation: true, updatedAt: Date.now() }) });
    assert.equal(saved.body.status, 'applied');
    const observations = await request('/api/observations', { headers }); assert.equal(observations.body[0].latitude, 26.12);
    const media = await request('/api/media', { method: 'POST', headers, body: JSON.stringify({ dataUrl: `data:image/png;base64,${png.toString('base64')}` }) }); assert.equal(media.response.status, 201);
    const crop = await request('/api/media', { method: 'POST', headers, body: JSON.stringify({ dataUrl: `data:image/png;base64,${png.toString('base64')}` }) });
    const identified = await request('/api/identify/image', { method: 'POST', headers, body: JSON.stringify({ mediaId: crop.body.mediaId, originalMediaId: media.body.mediaId, province: '福建', city: '福州', observedAt: '2026-12-09' }) });
    assert.equal(identified.response.status, 200);
    const confirmed = await request(`/api/identify/${identified.body.requestId}/confirm`, { method: 'POST', headers, body: JSON.stringify({ speciesId: 'egret', observation: { id: 'pg-original-observation' } }) });
    assert.equal(confirmed.response.status, 200);
    assert.equal((await db.prepare('SELECT original_media_id FROM identify_requests WHERE id=?').get(identified.body.requestId)).original_media_id, media.body.mediaId);
    assert.equal((await db.prepare('SELECT media_id FROM observation_media_refs WHERE observation_id=?').get('pg-original-observation')).media_id, media.body.mediaId);
    const post = await request('/api/posts', { method: 'POST', headers, body: JSON.stringify({ title: 'Postgres', body: 'contract', latitude: 26.1, longitude: 119.1 }) });
    assert.equal(post.response.status, 201); assert.equal(Object.hasOwn(post.body, 'latitude'), false);
    const sync = await request('/api/sync/push', { method: 'POST', headers: { ...headers, 'idempotency-key': 'pg-sync-1' }, body: JSON.stringify({ mutations: [{ mutationId: 'pg-mutation', entity: 'observation', entityId: 'pg-sync', operation: 'upsert', updatedAt: Date.now(), payload: JSON.stringify({ speciesId: 'sparrow' }) }] }) }); assert.equal(sync.response.status, 200);
    const exported = await request('/api/account/export', { method: 'POST', headers, body: '{}' }); assert.equal(exported.response.status, 200);
    const deleted = await request('/api/account', { method: 'DELETE', headers }); assert.equal(deleted.response.status, 200);
    assert.equal((await request('/api/me', { headers })).response.status, 401);
    await new Promise(resolve => server.close(resolve)); server = null; rmSync(dir, { recursive: true, force: true });
  } finally {
    if (server) await new Promise(resolve => server.close(resolve)); else await pool.end().catch(() => {});
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); await admin.end();
  }
});
