# 成员 C：CodeArts 统计页拆包证据

登记日期：2026-12-02（Asia/Shanghai）

成员：C

工作区：`Birdfolio-ict-web`

分支：`feature/ict-web-demo`

CodeArts 会话：`修复 Birdfolio-ict-web 统计页拆包警告`（会话 ID `b2b3a6e5-aefe-4945-89ab-c9683c80e298`）

## 完整提示词

```text
请在 Birdfolio-ict-web 工作空间中修复 Web 生产构建的统计页拆包警告。先运行 cd web && npm run build，确认 DashboardPage 相关 chunk 超过 500 kB；然后只做与 ECharts 按需引入或统计页拆包有关的最小修改，不改业务逻辑、不改 server/**、不降低 chunkSizeWarningLimit、不关闭警告。完成后再次运行 npm test 和 npm run build，说明修改文件、构建前后 Dashboard 相关 chunk 大小与测试结果。不要提交 Git。
```

二次复测反馈：

```text
独立复测确认 DashboardPage chunk 为 531.47 kB，构建仍输出超过 500 kB 警告。请继续修复同一问题：只做与 ECharts 按需引入或统计页拆包有关的最小修改，不改业务逻辑、不改 server/**、不提高 chunkSizeWarningLimit、不关闭警告。完成后运行 npm test 和 npm run build，必须确认没有大于 500 kB 的构建警告，并说明最终各相关 chunk 大小。不要提交 Git。
```

## CodeArts 实际参与内容

- 复现旧构建：`DashboardPage` chunk 为 1,150.19 kB。
- 定位根因：`echarts-for-react` 默认导入携带完整 ECharts。
- 修改 `web/src/pages/DashboardPage.tsx`：改用 `echarts/core`、按需注册 `LineChart`、`GridComponent`、`TooltipComponent`、`CanvasRenderer`，并使用 `echarts-for-react/lib/core`。
- CodeArts 自测：Vitest 3 个文件、5 个测试通过；按需引入后 Dashboard chunk 为 531.47 kB。
- CodeArts 首次任务在继续分析时被取消；二次会话已收到 531.47 kB 的独立复测反馈，但没有形成额外文件改动。不得将后续人工拆包写成 CodeArts 生成。

## 人工复核与修订

- 独立复核确认 531.47 kB 仍触发 Vite 的 500 kB 警告，因此 CodeArts 首版不能单独视为完成修复。
- 人工修改 `web/vite.config.ts`，只将 `echarts` 与 `zrender` 分为两个 vendor chunk；未提高 `chunkSizeWarningLimit`，未关闭警告，未改业务逻辑。
- 最终构建：Dashboard 15.20 kB，ECharts 331.53 kB，zrender 186.49 kB；无大于 500 kB 警告。

## 验证结果

```text
npm test                         -> 3 files / 5 tests passed
npm run build                    -> passed, no >500 kB warning
npm run test:e2e                 -> 4 passed, 2 real-backend tests skipped by default
REAL_BACKEND_E2E=1 Playwright    -> desktop real-backend flow 1 passed (21.2s)
```

真实后端测试未使用 `page.route` 或 Mock；健康检查为 `aiMode: provider`。具体演示样本指标见 `web/evidence/qa/2026-12-02/real-backend-report.md`。

## 提交与复核

- Git 提交哈希：`bf54dcb`（`fix(web): split dashboard chart dependencies`）。
- 无敏感信息截图：待从 CodeArts 会话导出；截图不得包含 Key、Token、完整连接串或个人信息。
- 另一名成员复核：待成员 A 或 B 签字。
