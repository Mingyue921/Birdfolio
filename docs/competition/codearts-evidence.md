# CodeArts 真实证据台账

状态：已归档需求理解、代码生成、问题修复、Skill 能力查询和构建检查的真实截图。代码生成尚待集成，构建检查失败，Deploy Skill 不可用；本轮按用户要求跳过任务五，不补写部署上线证据。

## 证据规则

代码修改类记录应具备提示词、结果、提交和验证；只读审查或能力查询可以没有代码提交，但必须如实说明没有修改。截图只证明操作过程，不能替代测试结果。已有 Codex 或人工代码不得补写成 CodeArts 产出。

截图优先存放于 `docs/competition/evidence/<date>/<member>/`；与具体模块强关联的历史证据可保留在模块的 `evidence/codearts/` 目录，并从本台账建立链接。提交前检查邮箱、密钥、Token、验证码、精确坐标和本机路径。

## 已登记证据

### E-REQ-20261209-01 — 候选版本需求理解与只读审查

- 日期：`2026-12-09 +08:00`
- 类别：`需求理解 / 只读代码审查`
- 结果：CodeArts 形成候选版本风险清单；未修改代码，报告对应的固定 Git SHA 未在截图中显示。
- 处理：所有结论均作为待复核线索，不直接登记为已确认缺陷。
- 证据：[完整记录与 13 张截图](evidence/2026-12-09/requirement-review/README.md)

### E-GEN-20261210-01 — 公网烟雾检查脚本生成

- 日期：`2026-12-10 +08:00`
- 类别：`代码生成 / 自测`
- 结果：CodeArts 报告生成 3 个文件，测试 76 项中 75 通过、1 跳过，并通过 Mock 烟雾检查。
- 限制：当时目录不是 Git 仓库；没有关联提交，生成物尚未证明进入当前集成分支，结果也未在当前目录独立重跑。
- 证据：[完整记录与 8 张截图](evidence/2026-12-10/smoke-generation/README.md)

### E-SKILL-20261210-01 — Deploy 能力只读查询

- 日期：`2026-12-10 +08:00`
- 类别：`Skill 能力查询`
- 实际调用：`search_capabilities`；读取 `codeartsagent-doc-guide` 核验覆盖范围。
- 结果：没有可用的 CodeArts Deploy Skill/MCP，因此没有查询到部署应用、环境、运行号或最近部署记录；没有创建资源或触发部署。
- 证据：[完整记录与 5 张截图](evidence/2026-12-10/skills-query/README.md)

### E-BUILD-20261210-01 — 候选版本只构建不部署检查

- 日期：`2026-12-10 +08:00`
- 类别：`项目构建 / 失败诊断`
- 结果：CodeArts 报告服务端测试 76 项中 27 项失败、0 跳过，按失败规则停止；没有进入 Web、镜像、预检或部署阶段。
- 限制：环境不存在 CodeArts Build/Pipeline Skill，工作目录不是 Git 仓库；没有流水线运行号和固定 Git SHA。
- 证据：[完整记录与 2 张截图](evidence/2026-12-10/build-check/README.md)

### E-FIX-20261202-01 — Web 统计页拆包警告修复

- 日期：`2026-12-02 +08:00`
- 成员：`C`
- 类别：`问题修复 / 项目构建验证`
- 工作区与分支：`Birdfolio-ict-web` / `feature/ict-web-demo`
- CodeArts 会话：`修复 Birdfolio-ict-web 统计页拆包警告`
- 会话 ID：`b2b3a6e5-aefe-4945-89ab-c9683c80e298`
- 完整提示词、输出摘要与人工修订：[任务证据说明](../../web/evidence/codearts/2026-12-02/member-c/README.md)
- CodeArts 实际修改：`web/src/pages/DashboardPage.tsx`，将 ECharts 改为按需注册；CodeArts 自测后 Dashboard chunk 从 `1,150.19 kB` 降至 `531.47 kB`。
- 人工修改：人工在 `web/vite.config.ts` 增加合理的 vendor 拆包，最终 Dashboard 为 `15.20 kB`；不得将该人工步骤描述为 CodeArts 生成。
- 关联提交：`bf54dcb`（`fix(web): split dashboard chart dependencies`）
- 验证结果：Vitest `3 files / 5 tests passed`；最终生产构建无大于 500 kB 警告；历史 E2E 记录为 `4 passed`，真实后端桌面流程 `1 passed`。
- 截图：
  - [二次提示词与修复摘要](../../web/evidence/codearts/2026-12-02/member-c/screenshots/01-follow-up-prompt-and-fix-summary.png)
  - [修改与包体对比](../../web/evidence/codearts/2026-12-02/member-c/screenshots/02-fix-and-bundle-comparison.png)
  - [测试、任务完成与产物](../../web/evidence/codearts/2026-12-02/member-c/screenshots/03-tests-and-artifacts.png)
- 复核人：`待成员 A 或 B 签字`

## 单条记录模板

### E-YYYYMMDD-01 — 任务名称

- 日期：`YYYY-MM-DD HH:mm +08:00`
- 成员：`A / B / C`
- 类别：`需求理解 / 代码生成 / 问题修复 / 项目构建 / 部署上线`
- 工作区与分支：`...`
- 完整提示词：

  ```text
  在此原样粘贴，不包含密钥或个人数据。
  ```

- CodeArts 输出摘要：`客观描述建议或改动，不夸大。`
- 关联提交：`<完整 commit hash>`
- CodeArts 实际修改文件：`...`
- 人工修改：`逐项说明；若无则写“无”。`
- 截图相对路径：`evidence/YYYY-MM-DD/member/xx.png`
- 验证命令：`...`
- 验证结果：`通过/失败；测试数量或错误摘要。`
- 复核人：`另一名成员`

## 团队五类证据框架

下表是团队用于整理材料的覆盖框架，不表述为赛事官方逐项强制格式。最终仍应以当届赛事页面和评审要求为准。

| ID | 类别 | 建议任务 | 负责人 | 状态 |
|---|---|---|---|---|
| E-REQ | 需求理解 | 分析 Web 识别闭环与失败状态 | A | 已归档，待团队复核结论 |
| E-GEN | 代码生成 | 公网烟雾检查脚本 | A/B | 已归档会话，待集成与独立验证 |
| E-FIX | 问题修复 | 修复真实测试或部署失败 | B/C | 已登记 1 项，待另一成员复核 |
| E-BUILD | 项目构建 | 测试、Web 构建、镜像构建 | A/B | 本次构建失败；仍缺 CodeArts 流水线运行号和成功全链路 |
| E-DEPLOY | 部署上线 | CodeArts 发布并完成健康检查 | B/C | 本轮按用户要求跳过；不得据此认定已完成 |

## 证据复核

- [ ] 时间顺序与 Git 提交时间合理。
- [ ] 提示词完整且没有事后改写。
- [ ] 提交确实包含所述改动。
- [ ] `codearts:` 前缀只用于真实 CodeArts 参与的提交。
- [ ] 截图无遮挡关键信息且不泄密。
- [ ] 构建/部署结果可通过日志或 URL 二次核验。
