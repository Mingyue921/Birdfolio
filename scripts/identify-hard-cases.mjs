// 难例集命中率测试：读 labels.json → 逐张走 identifyBird → 输出命中率报告
// 用法（项目根目录）:
//   node scripts/identify-hard-cases.mjs            全量测试
//   node scripts/identify-hard-cases.mjs --category=similar   只测某类别
//   node scripts/identify-hard-cases.mjs --file=egret/egret-01.jpg  只测一张
//   node scripts/identify-hard-cases.mjs --self     只测自拍照
// 前置：server/.env 已配置 VISION_API_URL / VISION_API_KEY / VISION_MODEL（MaaS DeepSeek）
// 输出：server/test/fixtures/hard-cases/results.json + 控制台汇总

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setDefaultResultOrder } from 'node:dns';
import { setTimeout as sleep } from 'node:timers/promises';

setDefaultResultOrder('ipv4first');

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const envPath = join(root, 'server', '.env');
const fixturesDir = join(root, 'server', 'test', 'fixtures', 'hard-cases');
const labelsPath = join(fixturesDir, 'labels.json');
const resultsPath = join(fixturesDir, `results-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.json`);

const args = process.argv.slice(2);
const categoryFilter = args.find(a => a.startsWith('--category='))?.slice(11) || '';
const fileFilter = args.find(a => a.startsWith('--file='))?.slice(7) || '';
const onlySelf = args.includes('--self');
const delayMs = Number(args.find(a => a.startsWith('--delay='))?.slice(8) || 1200);

// ---- 环境变量：解析 server/.env ----
function loadEnv() {
  if (!existsSync(envPath)) { console.error(`找不到 ${envPath}，请先配置 server/.env`); process.exit(1); }
  const env = {};
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match && !line.trim().startsWith('#')) env[match[1]] = match[2].replace(/^["']|["']$/g, '');
  }
  const missing = ['VISION_API_URL', 'VISION_API_KEY', 'VISION_MODEL'].filter(key => !env[key]);
  if (missing.length) { console.error(`server/.env 缺少: ${missing.join(', ')}（先跑 npm --prefix server run check:env）`); process.exit(1); }
  console.log(`模型: ${env.VISION_MODEL}  provider: ${env.VISION_PROVIDER || 'openai_compatible'}`);
  return env;
}

const env = loadEnv();
const { identifyBird } = await import(pathToFileURL(join(root, 'server', 'src', 'identification.mjs')).href);

// --ping：最小文本请求，验证 MaaS 端点与密钥连通性（不涉及图片）
if (args.includes('--ping')) {
  const started = Date.now();
  try {
    const response = await fetch(env.VISION_API_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${env.VISION_API_KEY}` },
      signal: AbortSignal.timeout(60000),
      body: JSON.stringify({ model: env.VISION_MODEL, temperature: 0, max_tokens: 8, messages: [{ role: 'user', content: '只回复两个字母：ok' }] }),
    });
    const text = await response.text();
    console.log(`HTTP ${response.status}，耗时 ${Date.now() - started}ms`);
    console.log(text.slice(0, 500));
  } catch (error) {
    console.log(`连接失败（${Date.now() - started}ms）：${error?.cause?.code || ''} ${error?.cause?.message || error.message}`);
    console.log('提示：检查 VISION_API_URL 是否以 /chat/completions 结尾、本机网络/代理是否能访问该域名。');
  }
  process.exit(0);
}

if (!existsSync(labelsPath)) { console.error(`找不到 ${labelsPath}`); process.exit(1); }
const labels = JSON.parse(readFileSync(labelsPath, 'utf8'));
const selected = labels.filter(item => {
  if (onlySelf) return item.category === 'self';
  if (categoryFilter) return item.category === categoryFilter;
  if (fileFilter) return item.file === fileFilter;
  return true;
});
if (!selected.length) { console.error('没有匹配的测试项（检查 --category / --file / self 目录）'); process.exit(1); }
console.log(`待测试 ${selected.length} 张\n`);

const results = [];
let done = 0;
for (const item of selected) {
  const imagePath = join(fixturesDir, item.file);
  if (!existsSync(imagePath)) { results.push({ ...item, error: 'FILE_NOT_FOUND', candidates: [] }); done += 1; continue; }
  const base64 = readFileSync(imagePath).toString('base64');
  const dataUrl = `data:image/jpeg;base64,${base64}`;
  const started = Date.now();
  let outcome;
  try {
    outcome = await identifyBird({ imageBase64: dataUrl, placeName: '', observedAt: '' }, env);
  } catch (error) {
    outcome = { mode: 'script_error', candidates: [], warning: String(error?.message || error) };
  }
  const candidates = Array.isArray(outcome.candidates) ? outcome.candidates : [];
  const hitIndex = candidates.findIndex(candidate => candidate.speciesId === item.speciesId);
  results.push({
    file: item.file, category: item.category, expected: { speciesId: item.speciesId, name: item.name },
    mode: outcome.mode, warning: outcome.warning || '',
    hit: hitIndex >= 0, rank: hitIndex >= 0 ? hitIndex + 1 : 0,
    inCatalog: candidates.map(candidate => Boolean(candidate.inCatalog)),
    candidates: candidates.map(candidate => ({ name: candidate.name, scientificName: candidate.scientificName, score: Number(candidate.finalScore?.toFixed?.(3) || candidate.finalScore) })),
    elapsedMs: outcome.elapsedMs || Date.now() - started,
  });
  done += 1;
  const mark = hitIndex >= 0 ? `✓ Top${hitIndex + 1}` : (outcome.mode === 'provider' ? '✗ 未命中' : '⚠ 不可用');
  console.log(`[${done}/${selected.length}] ${mark}  ${item.file}（${item.name}）`);
  if (delayMs > 0 && done < selected.length) await sleep(delayMs);
}

// ---- 汇总 ----
const valid = results.filter(r => r.mode === 'provider');
const unavailable = results.filter(r => r.mode !== 'provider');
const hits = valid.filter(r => r.hit);
const top1 = valid.filter(r => r.rank === 1);
const pct = (n, d) => d ? (100 * n / d).toFixed(1) : '0.0';

const byCategory = {};
for (const r of valid) {
  const c = byCategory[r.category] ||= { total: 0, hit: 0, top1: 0 };
  c.total += 1; if (r.hit) c.hit += 1; if (r.rank === 1) c.top1 += 1;
}

const avgElapsed = valid.length ? Math.round(valid.reduce((sum, r) => sum + r.elapsedMs, 0) / valid.length) : 0;
const model = env.VISION_MODEL;
const summary = {
  model, testedAt: new Date().toISOString(),
  totalTested: results.length, validResponses: valid.length, unavailable: unavailable.length,
  top3HitRate: `${pct(hits.length, valid.length)}%`, top3Hits: hits.length,
  top1Rate: `${pct(top1.length, valid.length)}%`, top1Hits: top1.length,
  avgElapsedMs: avgElapsed,
  byCategory: Object.fromEntries(Object.entries(byCategory).map(([category, c]) => [
    category, { total: c.total, top3: `${pct(c.hit, c.total)}%`, top1: `${pct(c.top1, c.total)}%` }
  ])),
};

writeFileSync(resultsPath, JSON.stringify({ summary, results }, null, 2) + '\n', 'utf8');
console.log('\n===== 命中率汇总 =====');
console.log(JSON.stringify(summary, null, 2));
if (unavailable.length) {
  console.log('\n⚠ 服务不可用的样本（未计入命中率，检查 .env 与网络后重测）:');
  for (const r of unavailable) console.log(`  ${r.file}: ${r.warning}`);
}
console.log(`\n明细已写入 ${resultsPath}`);
console.log('材料填写口径：Top-3 命中率 = ' + summary.top3HitRate + `（${hits.length}/${valid.length}，模型 ${model}，${new Date().toLocaleDateString('zh-CN')} 实测）`);
