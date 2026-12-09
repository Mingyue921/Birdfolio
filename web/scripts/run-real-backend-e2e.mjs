import { readFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'

const origin = process.env.BIRDFOLIO_API_ORIGIN || 'http://127.0.0.1:8787'
const assets = [
  { path: resolve('test-assets/clear-tree-sparrow.jpg'), expected: ['树麻雀', 'Passer montanus'], kind: 'clear' },
  { path: resolve('test-assets/low-confidence-chinese-pond-heron.jpg'), expected: ['池鹭', 'Ardeola bacchus'], kind: 'low-confidence' },
]

async function json(path, init = {}) {
  const response = await fetch(`${origin}${path}`, init)
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(`${path}: ${response.status} ${payload.error || 'UNKNOWN_ERROR'}`)
  return payload
}

const health = await json('/api/health')
if (health.aiMode !== 'provider') throw new Error(`Expected provider mode, got ${health.aiMode}`)

const session = await json('/api/auth/demo-session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
const auth = { authorization: `Bearer ${session.accessToken}`, 'content-type': 'application/json' }
const results = []

for (const asset of assets) {
  const buffer = await readFile(asset.path)
  const uploaded = await json('/api/media', { method: 'POST', headers: auth, body: JSON.stringify({ dataBase64: `data:image/jpeg;base64,${buffer.toString('base64')}` }) })
  const input = { mediaId: uploaded.mediaId, placeName: '福州 QA 测试地点', observedAt: new Date().toISOString(), habitat: 'QA 测试环境' }
  const first = await json('/api/identify/image', { method: 'POST', headers: auth, body: JSON.stringify(input) })
  const cached = await json('/api/identify/image', { method: 'POST', headers: auth, body: JSON.stringify(input) })
  if (first.mode !== 'provider' || first.cacheHit !== false) throw new Error(`${basename(asset.path)} did not use an uncached provider result`)
  if (cached.mode !== 'provider' || cached.cacheHit !== true) throw new Error(`${basename(asset.path)} did not produce a cache hit`)
  const names = (first.candidates || []).flatMap(item => [item.name, item.scientificName])
  const expectedRank = (first.candidates || []).findIndex(item => asset.expected.includes(item.name) || asset.expected.includes(item.scientificName)) + 1
  results.push({
    file: basename(asset.path), kind: asset.kind, expectedRank: expectedRank || null,
    top1: expectedRank === 1, top3: expectedRank > 0 && expectedRank <= 3,
    lowConfidenceBlocked: !first.candidates?.length || Number(first.candidates[0]?.finalScore || 0) < 0.55,
    candidateNames: names.filter(Boolean), elapsedMs: first.elapsedMs, cacheElapsedMs: cached.elapsedMs,
    providerElapsedMs: first.candidates?.length ? first.elapsedMs : null, cacheHit: cached.cacheHit,
  })
  if (asset.kind === 'clear' && first.candidates?.[0]) {
    const selected = first.candidates[0]
    const observationId = `qa-${Date.now()}`
    const confirmed = await json(`/api/identify/${encodeURIComponent(first.requestId)}/confirm`, {
      method: 'POST', headers: auth, body: JSON.stringify({ speciesId: selected.speciesId, observation: {
        id: observationId, speciesId: selected.speciesId, speciesName: selected.name, observedAt: input.observedAt,
        placeName: input.placeName, habitat: input.habitat, notes: 'QA 测试数据，不得作为真实用户观察', updatedAt: Date.now(),
      } }),
    })
    if (!confirmed.ok || !confirmed.observationId) throw new Error('Confirmation did not create the QA observation')
    const observations = await json('/api/observations', { headers: { authorization: auth.authorization } })
    if (!observations.some(item => item.id === confirmed.observationId)) throw new Error('Confirmed observation was not returned by the real backend')
  }
}

const corrupt = await readFile(resolve('test-assets/corrupt-input.jpg'))
let corruptRejected = false
try {
  await json('/api/media', { method: 'POST', headers: auth, body: JSON.stringify({ dataBase64: `data:image/jpeg;base64,${corrupt.toString('base64')}` }) })
} catch (error) {
  corruptRejected = /INVALID_IMAGE|INVALID_MEDIA|400/.test(String(error))
  if (!corruptRejected) throw error
}
if (!corruptRejected) throw new Error('Corrupted JPEG was accepted')

const timings = results.map(item => Number(item.elapsedMs)).filter(Number.isFinite).sort((a, b) => a - b)
const cacheTimings = results.map(item => Number(item.cacheElapsedMs)).filter(Number.isFinite).sort((a, b) => a - b)
const average = values => values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null
const median = values => values.length ? (values.length % 2 ? values[(values.length - 1) / 2] : Math.round((values[values.length / 2 - 1] + values[values.length / 2]) / 2)) : null

console.log(JSON.stringify({
  executedAt: new Date().toISOString(), aiMode: health.aiMode, mockUsed: false, sampleDisclaimer: '演示样本结果，不代表模型总体准确率',
  samples: results, corruptRejected, metrics: {
    top1: `${results.filter(item => item.top1).length}/${results.length}`,
    top3: `${results.filter(item => item.top3).length}/${results.length}`,
    lowConfidenceBlocked: `${results.filter(item => item.lowConfidenceBlocked).length}/${results.length}`,
    averageResponseMs: average(timings), medianResponseMs: median(timings),
    averageCacheHitMs: average(cacheTimings), medianCacheHitMs: median(cacheTimings),
  },
}, null, 2))
