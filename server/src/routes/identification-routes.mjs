import { randomBytes } from 'node:crypto';
import { identificationCacheKey, normalizeIdentificationContext } from '../identification-context.mjs';
import { identifyBird } from '../identification.mjs';
import { getMedia, MAX_MEDIA_BYTES } from '../media.mjs';

function identifyStatus(result, env) {
  if (result.mode === 'provider') return 'provider_success';
  const warning = String(result.warning || '').toLowerCase();
  if (!(env.VISION_API_URL?.trim() && env.VISION_API_KEY?.trim() && env.VISION_MODEL?.trim())) return 'unavailable';
  if (warning.includes('provider 4') || warning.includes('provider 5') || warning.includes('鉴权') || warning.includes('unauthorized')) return 'provider_error';
  if (warning.includes('fetch failed') || warning.includes('timeout') || warning.includes('econn') || warning.includes('network')) return 'transport_error';
  return 'unavailable';
}

export async function handleIdentificationRoutes(ctx) {
  const { req, res, url, env, rid, db, actor, body, json, required, mediaStorage, requireAuthByDefault, writeObservation, cache, visionProvider } = ctx;
  async function authQuota(userId) { const limit = Math.max(1, Number(env.AI_DAILY_LIMIT || 10)); const since = Date.now() - 24 * 60 * 60 * 1000; const row = await db.prepare('SELECT COUNT(*) AS count FROM identify_requests WHERE user_id=? AND created_at>=?').get(userId, since); if (Number(row?.count || 0) >= limit) throw new Error('QUOTA_EXCEEDED'); }
  if (req.method === 'POST' && url.pathname === '/api/identify/image') {
    const input = await body(req, Math.ceil(MAX_MEDIA_BYTES * 1.5)); const { userId, authenticated } = await actor(req, input); if (requireAuthByDefault && !authenticated) throw new Error('AUTH_REQUIRED');
    const context = normalizeIdentificationContext(input);
    const originalMediaId = String(input.originalMediaId || '');
    if (originalMediaId) {
      if (!authenticated) throw new Error('AUTH_REQUIRED');
      const original = await db.prepare('SELECT id FROM media WHERE id=? AND user_id=? AND deleted_at=0 AND expires_at>?').get(originalMediaId, userId, Date.now());
      if (!original) throw new Error('ORIGINAL_MEDIA_NOT_FOUND');
    }
    let imageBase64 = String(input.imageBase64 || ''); const mediaId = String(input.mediaId || ''); if (authenticated) { await authQuota(userId); if (!mediaId) throw new Error('MEDIA_REQUIRED'); }
    if (mediaId) { if (!authenticated) throw new Error('AUTH_REQUIRED'); const media = await getMedia(db, mediaStorage, mediaId, userId); if (!media) throw new Error('MEDIA_NOT_FOUND'); imageBase64 = `data:${media.row.mime_type};base64,${media.buffer.toString('base64')}`; }
    if (!/^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(imageBase64) || imageBase64.length > Math.ceil(MAX_MEDIA_BYTES * 1.5)) throw new Error('INVALID_IMAGE');
    const created = Date.now(); const identifyId = `identify-${created}-${randomBytes(6).toString('hex')}`; const started = Date.now();
    const cacheKey = identificationCacheKey(imageBase64, context, visionProvider?.modelVersion || String(env.VISION_MODEL || ''));
    let result; let cacheHit = false;
    try { const cached = await cache?.get(cacheKey); if (cached) { result = JSON.parse(cached); cacheHit = true; } } catch { /* cache failures must not block model calls */ }
    if (!result) {
      result = await identifyBird({ ...context, imageBase64 }, env, visionProvider);
      if (result.mode === 'provider') { try { await cache?.set(cacheKey, JSON.stringify(result), Number(env.AI_CACHE_TTL_SECONDS || 600)); } catch { /* cache is optional for model calls */ } }
    }
    const elapsedMs = Date.now() - started; const status = identifyStatus(result, env);
    await db.prepare(`INSERT INTO identify_requests(id,user_id,media_id,status,mode,result_json,warning,model_version,created_at,updated_at,confirmed_at,original_media_id) VALUES(?,?,?,?,?,?,?,?,?,?,0,?)`).run(identifyId, userId, mediaId, status, result.mode, JSON.stringify(result), String(result.warning || ''), String(env.VISION_MODEL || '').slice(0, 120), created, created, originalMediaId);
    json(res, 200, { ...result, requestId: identifyId, status, mediaId, originalMediaId: originalMediaId || undefined, provider: result.provider || visionProvider?.name || '', modelVersion: result.modelVersion || String(env.VISION_MODEL || ''), cacheHit, elapsedMs }, env, rid); return true;
  }
  const confirm = url.pathname.match(/^\/api\/identify\/([^/]+)\/confirm$/);
  if (req.method === 'POST' && confirm) {
    const input = await body(req, 64 * 1024); const { userId } = await actor(req, {}, true);
    const row = await db.prepare('SELECT * FROM identify_requests WHERE id=? AND user_id=?').get(confirm[1], userId);
    if (!row) throw new Error('IDENTIFY_NOT_FOUND');
    let result; try { result = JSON.parse(row.result_json); } catch { result = {}; }
    const speciesId = required(input.speciesId || input.selectedSpeciesId, 'SPECIES_ID');
    const candidate = (result.candidates || []).find(item => item.speciesId === speciesId);
    if (!candidate) throw new Error('INVALID_CANDIDATE');
    const now = Date.now(); let observationId = '';
    if (input.observation && typeof input.observation === 'object') {
      const originalId = row.original_media_id || row.media_id;
      const original = originalId ? await db.prepare('SELECT id,file_name,expires_at FROM media WHERE id=? AND user_id=? AND deleted_at=0').get(originalId, userId) : null;
      const retained = original && await db.prepare("SELECT 1 AS retained FROM observation_media_refs r JOIN observations o ON o.id=r.observation_id WHERE r.media_id=? AND o.user_id=? AND o.deleted_at='' LIMIT 1").get(original.id, userId);
      if (originalId && (!original || (original.expires_at <= now && !retained))) throw new Error('ORIGINAL_MEDIA_NOT_FOUND');
      const observationInput = { ...input.observation, speciesId, speciesName: candidate.name, mediaId: original?.id || '', updatedAt: input.observation.updatedAt || now };
      delete observationInput.originalMediaId; delete observationInput.identificationMediaId;
      if (original) { observationInput.imageUrl = `/media/${original.file_name}`; observationInput.imageUri = observationInput.imageUrl; }
      const saved = await writeObservation(userId, observationInput, input.observation.id || `observation-${now}-${randomBytes(4).toString('hex')}`);
      if (saved.status === 'conflict') throw new Error('OBSERVATION_CONFLICT');
      observationId = saved.id;
    }
    await db.prepare('UPDATE identify_requests SET status=?,updated_at=?,confirmed_at=?,confirmed_species_id=? WHERE id=? AND user_id=?').run('user_confirmed', now, now, speciesId, row.id, userId);
    json(res, 200, { ok: true, confirmed: true, status: 'user_confirmed', requestId: row.id, speciesId, candidate, observationId: observationId || undefined, message: '已确认候选鸟种' }, env, rid); return true;
  }
  const feedback = url.pathname.match(/^\/api\/identify\/([^/]+)\/feedback$/);
  if (req.method === 'POST' && feedback) { const input = await body(req, 64 * 1024); const { userId } = await actor(req, {}, true); const row = await db.prepare('SELECT id FROM identify_requests WHERE id=? AND user_id=?').get(feedback[1], userId); if (!row) throw new Error('IDENTIFY_NOT_FOUND'); const id = `feedback-${Date.now()}-${randomBytes(5).toString('hex')}`; await db.prepare('INSERT INTO identify_feedback(id,request_id,user_id,species_id,rating,reason,created_at) VALUES(?,?,?,?,?,?,?)').run(id, row.id, userId, String(input.speciesId || input.selectedSpeciesId || ''), String(input.rating || (input.accepted ? 'accepted' : 'rejected')).slice(0, 32), String(input.reason || input.note || '').slice(0, 1000), Date.now()); json(res, 201, { ok: true, id }, env, rid); return true; }
  return false;
}
