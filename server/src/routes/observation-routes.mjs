import { protectObservationLocation } from '../privacy/location-policy.mjs';

export function timestampMilliseconds(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value < 100000000000 ? Math.round(value * 1000) : Math.round(value);
  const text = String(value ?? '').trim(); if (!text) return NaN;
  if (/^\d+$/.test(text)) { const numeric = Number(text); if (!Number.isFinite(numeric)) return NaN; return numeric < 100000000000 ? Math.round(numeric * 1000) : Math.round(numeric); }
  return Date.parse(text);
}

export function createObservationService(db, required, env = {}) {
  async function rows(userId, includeDeleted = false, cursor = NaN) {
    const values = await db.prepare('SELECT id,user_id,payload,updated_at,deleted_at,version FROM observations WHERE user_id=?').all(userId);
    return values.filter(row => !Number.isFinite(cursor) || timestampMilliseconds(row.updated_at) > cursor).sort((a, b) => timestampMilliseconds(b.updated_at) - timestampMilliseconds(a.updated_at)).map(row => {
      let payload = {}; try { payload = JSON.parse(row.payload); } catch { payload = { id: row.id }; }
      return { ...payload, id: row.id, userId: row.user_id, updatedAt: String(timestampMilliseconds(row.updated_at)), deleted: Boolean(row.deleted_at), version: Number(row.version || 1) };
    }).filter(item => includeDeleted || !item.deleted);
  }
  async function writeOnce(userId, input, forcedId = '') {
    const id = required(forcedId || input.id, 'OBSERVATION_ID'); const inputTimestamp = timestampMilliseconds(input.updatedAt || input.createdAt);
    if (!Number.isFinite(inputTimestamp)) throw new Error('INVALID_UPDATED_AT'); const updatedAt = String(inputTimestamp); const deleted = Boolean(input.deleted);
    const current = await db.prepare('SELECT * FROM observations WHERE id=?').get(id); if (current && current.user_id !== userId) throw new Error('FORBIDDEN'); const currentTimestamp = current ? timestampMilliseconds(current.updated_at) : NaN;
    if (current && Number.isFinite(currentTimestamp) && inputTimestamp < currentTimestamp) return { status: 'conflict', id, version: Number(current.version || 1), updatedAt: String(currentTimestamp) };
    const version = current ? Number(current.version || 1) + (inputTimestamp > currentTimestamp ? 1 : 0) : 1; const payload = protectObservationLocation({ ...input, id, userId, updatedAt, deleted }, env); const deletedAt = deleted ? updatedAt : '';
    // Preserve a confirmed original when an older mobile client syncs its payload.
    const previousRef = await db.prepare('SELECT media_id FROM observation_media_refs WHERE observation_id=?').get(id);
    const mediaId = String(previousRef?.media_id || input.mediaId || '');
    if (mediaId && !deleted) {
      const media = await db.prepare('SELECT id,file_name,expires_at FROM media WHERE id=? AND user_id=? AND deleted_at=0').get(mediaId, userId);
      if (!media || (!previousRef && media.expires_at <= Date.now())) throw new Error('MEDIA_NOT_FOUND');
      payload.mediaId = media.id; payload.imageUrl = `/media/${media.file_name}`; payload.imageUri = payload.imageUrl;
      delete payload.originalMediaId; delete payload.identificationMediaId;
    }
    await db.transaction(async tx => {
      if (!current) await tx.prepare('INSERT INTO observations(id,user_id,payload,updated_at,deleted_at,version) VALUES(?,?,?,?,?,?)').run(id, userId, JSON.stringify(payload), updatedAt, deletedAt, version); else await tx.prepare('UPDATE observations SET payload=?,updated_at=?,deleted_at=?,version=? WHERE id=? AND user_id=?').run(JSON.stringify(payload), updatedAt, deletedAt, version, id, userId);
      if (deleted) await tx.prepare('DELETE FROM observation_media_refs WHERE observation_id=?').run(id);
      else if (mediaId) await tx.prepare('INSERT INTO observation_media_refs(observation_id,media_id) VALUES(?,?) ON CONFLICT(observation_id) DO UPDATE SET media_id=excluded.media_id').run(id, mediaId);
    });
    return { status: 'applied', id, version, updatedAt };
  }
  // Sync pushes may write several observations concurrently. Serialize this
  // service's transactions so SQLite never attempts nested BEGIN statements.
  let pending = Promise.resolve();
  function write(...args) {
    const operation = pending.then(() => writeOnce(...args));
    pending = operation.catch(() => {});
    return operation;
  }
  return { rows, write };
}

export async function handleObservationRoutes(ctx) {
  const { req, res, url, env, rid, actor, body, json, observationRows, writeObservation } = ctx;
  if (req.method === 'GET' && url.pathname === '/api/observations') { const { userId } = await actor(req); json(res, 200, await observationRows(userId), env, rid); return true; }
  const match = url.pathname.match(/^\/api\/observations\/([^/]+)$/);
  if (req.method === 'PUT' && match) { const input = await body(req, 2 * 1024 * 1024); const { userId } = await actor(req, input); json(res, 200, { ok: true, ...await writeObservation(userId, input, match[1]) }, env, rid); return true; }
  return false;
}
