// 识别确认率 / 纠正率统计：从 identify_requests 表计算"人在回路"指标
// 用法（项目根目录）:
//   node scripts/identify-stats.mjs                 本地 SQLite（server/data 下主库）
//   node scripts/identify-stats.mjs --db=<path>     指定 SQLite 数据库文件
//   TEST_DATABASE_URL=... node scripts/identify-stats.mjs --postgres   PostgreSQL（方言自动适配）
// 指标口径:
//   确认率  = 已确认请求 / 有效识别请求（mode=provider 且有候选）
//   纠正率  = 用户改选非 Top-1 候选的次数 / 已确认次数
//   Top-1 采纳率 = 用户选择 Top-1 候选的次数 / 已确认次数（= 1 - 纠正率）
// 前置: 服务端已跑过迁移（npm --prefix server run db:migrate 或启动时自动迁移）

import { existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setDefaultResultOrder } from 'node:dns';

setDefaultResultOrder('ipv4first');

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const dbArg = args.find(a => a.startsWith('--db='))?.slice(5) || '';
const usePostgres = args.includes('--postgres') || Boolean(process.env.TEST_DATABASE_URL && args.includes('--postgres'));

const DATABASE_PATH = dbArg || process.env.DATABASE_PATH || 'data/birdfolio.db';
const dataDir = join(root, 'server', 'data');

function findSqliteDb() {
  const direct = join(root, 'server', DATABASE_PATH);
  if (existsSync(direct)) return direct;
  if (!existsSync(dataDir)) return '';
  const candidates = readdirSync(dataDir).filter(name => /\.db$/.test(name));
  if (!candidates.length) return '';
  return join(dataDir, candidates[0]);
}

function analyzeRows(rows) {
  const valid = rows.filter(row => row.mode === 'provider');
  let withCandidates = 0;
  const confirmed = [];
  for (const row of valid) {
    let result; try { result = JSON.parse(row.result_json); } catch { continue; }
    const candidates = Array.isArray(result.candidates) ? result.candidates : [];
    if (candidates.length) withCandidates += 1;
    if (Number(row.confirmed_at) > 0 && String(row.confirmed_species_id || '')) {
      const top1 = candidates[0]?.speciesId || '';
      confirmed.push({
        id: row.id, speciesId: row.confirmed_species_id,
        isTop1: Boolean(top1) && top1 === row.confirmed_species_id,
        hasTop1: Boolean(top1),
      });
    }
  }
  const corrections = confirmed.filter(item => item.hasTop1 && !item.isTop1);
  const pct = (n, d) => d ? (100 * n / d).toFixed(1) : '0.0';
  return {
    totalRequests: rows.length,
    validProviderRequests: valid.length,
    requestsWithCandidates: withCandidates,
    confirmedCount: confirmed.length,
    confirmRate: `${pct(confirmed.length, withCandidates)}%`,
    top1AcceptRate: `${pct(confirmed.filter(item => item.isTop1).length, confirmed.length)}%`,
    correctionRate: `${pct(corrections.length, confirmed.length)}%`,
    correctionCount: corrections.length,
  };
}

async function main() {
  let rows;
  if (usePostgres) {
    const url = process.env.TEST_DATABASE_URL;
    if (!url) { console.error('需要 TEST_DATABASE_URL 指向 PostgreSQL'); process.exit(1); }
    const { createPostgresDatabase } = await import(`${pathToFileURL(join(root, 'server', 'src', 'platform', 'postgres.mjs')).href}`);
    const pg = await createPostgresDatabase(url, { logger: console });
    const result = await pg.prepare('SELECT id, mode, result_json, confirmed_at, confirmed_species_id FROM identify_requests').all();
    rows = result.map(row => ({ ...row, confirmed_at: Number(row.confirmed_at), confirmed_species_id: row.confirmed_species_id }));
    await pg.close?.();
  } else {
    const dbPath = findSqliteDb();
    if (!dbPath) { console.error(`未找到 SQLite 数据库（找过 ${join(root, 'server', DATABASE_PATH)} 与 ${dataDir}/*.db），请先启动一次服务端生成数据，或用 --db= 指定`); process.exit(1); }
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try { rows = db.prepare('SELECT id, mode, result_json, confirmed_at, confirmed_species_id FROM identify_requests').all(); }
    catch (error) { console.error(`查询失败: ${error.message}（若提示无 confirmed_species_id 列，先启动一次服务端完成迁移）`); process.exit(1); }
    db.close();
  }
  const summary = analyzeRows(rows);
  console.log('===== 识别确认率 / 纠正率 =====');
  console.log(JSON.stringify(summary, null, 2));
  console.log('\n材料填写口径：确认率 = ' + summary.confirmRate + `（${summary.confirmedCount}/${summary.requestsWithCandidates}），纠正率 = ${summary.correctionRate}（${summary.correctionCount}/${summary.confirmedCount}），${new Date().toLocaleDateString('zh-CN')} 统计`);
}

main();
