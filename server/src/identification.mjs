import { createHash } from 'node:crypto';
import { matchCatalogSpecies } from './species-catalog.mjs';
import { createVisionProvider } from './platform/vision-provider.mjs';

function clamp(value) { return Math.max(0, Math.min(1, Number(value) || 0)); }

function dynamicId(item) {
  const source = String(item.scientificName || item.name || 'unknown').trim().toLocaleLowerCase('en-US');
  const readable = source.normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 42);
  return `ai-${readable || createHash('sha1').update(source).digest('hex').slice(0, 12)}`;
}

function contextScore(item, request) {
  // No licensed, exhaustive distribution dataset is currently available.
  return 0;
}

function normalizeCandidate(raw, request) {
  const match = matchCatalogSpecies(raw);
  const catalog = match.species;
  const reasons = Array.isArray(raw?.reasons) ? raw.reasons.map(String).filter(Boolean).slice(0, 4) : [];
  const detail = catalog || {
    id: dynamicId(raw), name: String(raw?.name || '中文名待核对').trim(), scientificName: String(raw?.scientificName || '').trim(),
    aliases: [], category: String(raw?.category || '分类待核对').trim(),
    description: String(raw?.description || '该物种暂未收录在离线图鉴中，请结合照片特征人工确认。').trim(),
    regions: [], imageHint: 'unknown', features: reasons
  };
  const modelScore = clamp(raw?.score); const context = contextScore(detail, request);
  return {
    speciesId: detail.id, name: detail.name, scientificName: detail.scientificName, aliases: detail.aliases || [],
    category: detail.category || '', description: detail.description || '', regions: detail.regions || [], imageHint: detail.imageHint || 'unknown',
    inCatalog: Boolean(catalog), catalogMatch: match.status, reviewRequired: match.status === 'ambiguous' || match.status === 'conflict', modelScore, contextScore: context, finalScore: modelScore,
    reasons: reasons.length ? reasons : (detail.features || []).slice(0, 4)
  };
}

function normalizeCandidates(raw, request) {
  if (!Array.isArray(raw)) return [];
  const unique = new Map();
  raw.forEach(item => {
    if (!item || (!String(item.name || '').trim() && !String(item.scientificName || '').trim())) return;
    const candidate = normalizeCandidate(item, request); const previous = unique.get(candidate.speciesId);
    if (!previous || previous.finalScore < candidate.finalScore) unique.set(candidate.speciesId, candidate);
  });
  return [...unique.values()].sort((a, b) => b.finalScore - a.finalScore).slice(0, 3);
}

function parseProviderContent(content) {
  const cleaned = String(content || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const parsed = JSON.parse(cleaned); return Array.isArray(parsed) ? parsed : parsed.candidates;
}

export async function identifyBird(request, env, suppliedProvider) {
  const visionProvider = suppliedProvider || createVisionProvider(env);
  const configured = visionProvider.configured;
  if (!configured) return { mode: 'unavailable', candidates: [], warning: '视觉模型尚未配置，请在设置中检查后端，或前往图鉴手动选择鸟种。' };
  try {
    const providerResult = await visionProvider.identify(request);
    const candidates = normalizeCandidates(parseProviderContent(providerResult.content), request);
    if (!candidates.length) return { mode: 'provider', provider: providerResult.provider, modelVersion: providerResult.modelVersion, elapsedMs: providerResult.elapsedMs, candidates: [], warning: '模型未能从照片中确认鸟类，请换一张主体更清晰的照片，或从图鉴手动选择。' };
    const confidence = Number(candidates[0].finalScore || 0);
    const lowConfidence = confidence < 0.55 ? '当前最高候选置信度较低，建议人工复核或从离线图鉴选择。' : '';
    const matchWarning = candidates.some(item => item.reviewRequired) ? '候选名称与名录存在冲突或歧义，未自动关联，请人工复核。' : '';
    return { mode: 'provider', provider: providerResult.provider, modelVersion: providerResult.modelVersion, elapsedMs: providerResult.elapsedMs, candidates, warning: `AI 结果仅作为候选，请结合照片、地点和辨识特征确认后再记录。${lowConfidence}${matchWarning}` };
  } catch (error) {
    return { mode: 'unavailable', candidates: [], warning: `视觉识别暂不可用（${String(error?.message || 'unknown')}），没有伪造候选。请重试或从图鉴手动选择。` };
  }
}
