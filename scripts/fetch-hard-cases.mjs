// 拉取识鸟难例测试集：从 GBIF / Wikimedia Commons 下载 CC0 / CC BY 4.0 图片
// 用法:
//   node scripts/fetch-hard-cases.mjs --dry-run          只打印计划
//   node scripts/fetch-hard-cases.mjs                    按计划拉取
//   node scripts/fetch-hard-cases.mjs --only=egret       只拉指定种
//   node scripts/fetch-hard-cases.mjs --per=2            覆盖每种拉取数量
// 自拍图片放入 server/test/fixtures/hard-cases/self/，文件名以 <speciesId>- 开头
// （如 egret-self-1.jpg），脚本会自动收录进 labels.json。
// labels.json 中的 category 为建议类别，人工挑图后可直接修改。

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setDefaultResultOrder } from 'node:dns';

setDefaultResultOrder('ipv4first');

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const catalogPath = join(root, 'catalog', 'birds.zh-CN.json');
const fixturesDir = join(root, 'server', 'test', 'fixtures', 'hard-cases');
const selfDir = join(fixturesDir, 'self');
const labelsPath = join(fixturesDir, 'labels.json');

const args = process.argv.slice(2);
const perOverride = Number(args.find(a => a.startsWith('--per='))?.slice(6) || 0);
const onlyArg = args.find(a => a.startsWith('--only='))?.slice(7) || '';
const dryRun = args.includes('--dry-run');

// 难例计划：category 为建议类别；lifeStage 用于 GBIF 幼鸟筛选。
const PLAN = [
  // 相似种（目标 10 张）
  { speciesId: 'egret', category: 'similar', per: 6 },
  { speciesId: 'great-egret', category: 'similar', per: 4 },
  { speciesId: 'cattle-egret', category: 'similar', per: 6 },
  { speciesId: 'white-wagtail', category: 'similar', per: 4 },
  { speciesId: 'grey-wagtail', category: 'similar', per: 4 },
  { speciesId: 'spotted-dove', category: 'similar', per: 3 },
  { speciesId: 'oriental-turtle-dove', category: 'similar', per: 3 },
  { speciesId: 'common-moorhen', category: 'similar', per: 3 },
  { speciesId: 'eurasian-coot', category: 'similar', per: 3 },
  // 逆光/剪影（目标 5 张，多拉供人工挑选）
  { speciesId: 'magpie', category: 'backlit', per: 8 },
  { speciesId: 'azure-winged-magpie', category: 'backlit', per: 6 },
  { speciesId: 'black-headed-gull', category: 'backlit', per: 6 },
  // 遮挡/半身（目标 5 张）
  { speciesId: 'kingfisher', category: 'occluded', per: 8 },
  { speciesId: 'bulbul', category: 'occluded', per: 6 },
  { speciesId: 'oriental-magpie-robin', category: 'occluded', per: 6 },
  // 幼鸟/非繁殖羽（目标 5 张，GBIF lifeStage=Juvenile）
  { speciesId: 'black-crowned-night-heron', category: 'juvenile', per: 6, lifeStage: 'Juvenile' },
  { speciesId: 'grey-heron', category: 'juvenile', per: 6, lifeStage: 'Juvenile' },
  { speciesId: 'mallard', category: 'juvenile', per: 6, lifeStage: 'Juvenile' },
  // 清晰对照（目标 5 张）
  { speciesId: 'mandarin-duck', category: 'clear', per: 3 },
  { speciesId: 'hoopoe', category: 'clear', per: 3 },
  { speciesId: 'common-kestrel', category: 'clear', per: 3 },
  { speciesId: 'great-tit', category: 'clear', per: 3 },
];

const birds = JSON.parse(readFileSync(catalogPath, 'utf8'));
const byId = new Map(birds.map(b => [b.id, b]));

const licenseOf = value => {
  const text = String(value || '').toLowerCase();
  if (text.includes('publicdomain/zero/1.0')) return 'CC0 1.0';
  if (text.includes('creativecommons.org/licenses/by/4.0')) return 'CC BY 4.0';
  return '';
};
const deliveryUrl = value => String(value || '').replace(/\/original\.(jpe?g|png)$/i, '/large.$1');
const plainText = value => String(value || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim();

async function json(url) {
  const response = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'Birdfolio/1.0 hard-case test set' }, signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`HTTP_${response.status}`);
  return response.json();
}

async function gbifCandidates(bird, lifeStage) {
  const match = await json(`https://api.gbif.org/v1/species/match?name=${encodeURIComponent(bird.scientificName)}&kingdom=Animalia`);
  const key = Number(match.usageKey || 0);
  if (!key) return [];
  const result = [];
  for (const licenseFilter of ['CC0_1_0', 'CC_BY_4_0']) {
    const params = new URLSearchParams({ taxon_key: String(key), media_type: 'StillImage', limit: '20', license: licenseFilter });
    if (lifeStage) params.set('lifeStage', lifeStage);
    const payload = await json(`https://api.gbif.org/v1/occurrence/search?${params}`);
    for (const occurrence of payload.results || []) {
      for (const media of occurrence.media || []) {
        const license = licenseOf(media.license);
        const creator = String(media.creator || media.rightsHolder || occurrence.recordedBy || '').trim();
        const imageUrl = deliveryUrl(media.identifier).trim();
        if (!license || !creator || !/^https:\/\//i.test(imageUrl)) continue;
        result.push({ imageUrl, creator, license, licenseUrl: String(media.license || ''), sourceUrl: `https://www.gbif.org/occurrence/${occurrence.key}`, provider: 'GBIF' });
      }
    }
  }
  return result;
}

async function commonsCandidates(bird) {
  const params = new URLSearchParams({ action: 'query', generator: 'search', gsrsearch: bird.scientificName, gsrnamespace: '6', gsrlimit: '15',
    prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '1200', format: 'json', origin: '*' });
  const payload = await json(`https://commons.wikimedia.org/w/api.php?${params}`);
  const result = [];
  for (const page of Object.values(payload?.query?.pages || {})) {
    const info = page?.imageinfo?.[0];
    const metadata = info?.extmetadata || {};
    const label = plainText(metadata.LicenseShortName?.value);
    const license = label === 'CC0' || label === 'CC0 1.0' ? 'CC0 1.0' : (label === 'CC BY 4.0' ? 'CC BY 4.0' : '');
    const creator = plainText(metadata.Artist?.value || metadata.Credit?.value);
    const imageUrl = String(info?.thumburl || info?.url || '');
    if (!license || !creator || !/^https:\/\//i.test(imageUrl)) continue;
    result.push({ imageUrl, creator, license, licenseUrl: String(metadata.LicenseUrl?.value || ''), sourceUrl: String(info?.descriptionurl || ''), provider: 'WIKIMEDIA_COMMONS' });
  }
  return result;
}

async function download(url, target) {
  const response = await fetch(url, { headers: { 'user-agent': 'Birdfolio/1.0 hard-case test set' }, signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`HTTP_${response.status}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length < 1024 || buffer.length > 8 * 1024 * 1024) throw new Error('SIZE_OUT_OF_RANGE');
  writeFileSync(target, buffer);
}

function loadLabels() {
  if (!existsSync(labelsPath)) return [];
  try { return JSON.parse(readFileSync(labelsPath, 'utf8')); } catch { return []; }
}

function mergeLabels(existing, incoming) {
  const byFile = new Map(existing.map(item => [item.file, item]));
  for (const item of incoming) if (!byFile.has(item.file)) byFile.set(item.file, item);
  return [...byFile.values()].sort((a, b) => a.file.localeCompare(b.file, 'en'));
}

function collectSelfShots() {
  if (!existsSync(selfDir)) return [];
  const result = [];
  for (const name of readdirSync(selfDir)) {
    const match = name.match(/^([a-z0-9-]+?)-self[._-]/i);
    const bird = match ? byId.get(match[1]) : undefined;
    if (!bird) continue;
    result.push({ file: `self/${name}`, speciesId: bird.id, name: bird.name, scientificName: bird.scientificName,
      category: 'self', provider: 'self', creator: '队伍自拍', license: 'self', licenseUrl: '', sourceUrl: '', fetchedAt: new Date().toISOString() });
  }
  return result;
}

const plan = onlyArg ? PLAN.filter(item => onlyArg.split(',').includes(item.speciesId)) : PLAN;
if (!plan.length) { console.error(`PLAN 中没有匹配 --only=${onlyArg} 的条目`); process.exit(1); }

// --prune：删除多余图片后，同步 labels.json（只保留磁盘上仍存在的条目）
if (args.includes('--prune')) {
  const labels = loadLabels();
  const kept = labels.filter(item => existsSync(join(fixturesDir, item.file)));
  const removed = labels.length - kept.length;
  writeFileSync(labelsPath, JSON.stringify(kept, null, 2) + '\n', 'utf8');
  const byCategory = {};
  for (const item of kept) byCategory[item.category] = (byCategory[item.category] || 0) + 1;
  console.log(`prune 完成：保留 ${kept.length} 条，移除 ${removed} 条`);
  console.log('类别分布：', JSON.stringify(byCategory));
  process.exit(0);
}

if (dryRun) {
  console.log('== dry-run：难例拉取计划 ==');
  for (const item of plan) {
    const bird = byId.get(item.speciesId);
    const per = perOverride || item.per;
    console.log(`${bird?.name || item.speciesId} (${item.speciesId}) 类别=${item.category} 拉取=${per}${item.lifeStage ? ` lifeStage=${item.lifeStage}` : ''}`);
  }
  console.log(`共 ${plan.length} 个条目；目标精选 30 张（similar 10 / backlit 5 / occluded 5 / juvenile 5 / clear 5）`);
  process.exit(0);
}

mkdirSync(fixturesDir, { recursive: true });
mkdirSync(selfDir, { recursive: true });
const labels = loadLabels();
const incoming = [];
let downloaded = 0;

for (const item of plan) {
  const bird = byId.get(item.speciesId);
  if (!bird) { console.warn(`跳过：图鉴中不存在 ${item.speciesId}`); continue; }
  const per = perOverride || item.per;
  const dir = join(fixturesDir, item.speciesId);
  mkdirSync(dir, { recursive: true });
  let candidates = [];
  try { candidates = await gbifCandidates(bird, item.lifeStage); } catch (error) { console.warn(`GBIF 失败 ${bird.name}: ${error.message}`); }
  if (candidates.length < per) {
    try { candidates = candidates.concat(await commonsCandidates(bird)); } catch (error) { console.warn(`Commons 失败 ${bird.name}: ${error.message}`); }
  }
  let saved = 0;
  for (const candidate of candidates) {
    if (saved >= per) break;
    const file = `${item.speciesId}-${String(saved + 1).padStart(2, '0')}.jpg`;
    const target = join(dir, file);
    if (existsSync(target)) { saved += 1; continue; }
    try {
      await download(candidate.imageUrl, target);
      incoming.push({ file: `${item.speciesId}/${file}`, speciesId: bird.id, name: bird.name, scientificName: bird.scientificName,
        category: item.category, provider: candidate.provider, creator: candidate.creator, license: candidate.license,
        licenseUrl: candidate.licenseUrl, sourceUrl: candidate.sourceUrl, fetchedAt: new Date().toISOString() });
      saved += 1;
      downloaded += 1;
    } catch (error) { console.warn(`下载失败 ${file}: ${error.message}`); }
  }
  console.log(`${bird.name} (${item.speciesId})：已就绪 ${saved}/${per}`);
}

incoming.push(...collectSelfShots());
const merged = mergeLabels(labels, incoming);
writeFileSync(labelsPath, JSON.stringify(merged, null, 2) + '\n', 'utf8');

const byCategory = {};
for (const item of merged) byCategory[item.category] = (byCategory[item.category] || 0) + 1;
console.log(`\n本次新下载 ${downloaded} 张；labels.json 共 ${merged.length} 条`);
console.log('类别分布：', JSON.stringify(byCategory));
console.log('下一步：人工浏览 hard-cases/ 各目录，按 30 张配额挑选并删除多余图片，同步修正 labels.json 的 category。');
