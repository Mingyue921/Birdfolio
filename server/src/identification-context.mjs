import { createHash } from 'node:crypto';
import { catalogVersion } from './species-catalog.mjs';

export const IDENTIFY_PROMPT_VERSION = 'region-date-v1';
function text(value, limit) {
  return String(value || '').normalize('NFKC').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, limit);
}
export function normalizeIdentificationContext(input = {}) {
  const province = text(input.province, 40); const city = text(input.city, 40);
  const observedAt = String(input.observedAt || '').trim();
  if (observedAt) {
    const match = observedAt.match(/^(\d{4}-\d{2}-\d{2})(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/);
    if (!match || !Number.isFinite(Date.parse(observedAt)) || new Date(match[1]).toISOString().slice(0, 10) !== match[1]) throw new Error('INVALID_OBSERVED_AT');
  }
  return { province, city, placeName: province || city ? '' : text(input.placeName, 40), observedAt: observedAt.slice(0, 10), habitat: text(input.habitat, 30) };
}
export function identificationCacheKey(image, context, model, version = catalogVersion, prompt = IDENTIFY_PROMPT_VERSION) {
  return 'identify:' + createHash('sha256').update(JSON.stringify({ image, context, model, version, prompt })).digest('hex');
}
