# 成员 C：CodeArts 证据登记

登记日期：2026-11-30（Asia/Shanghai）

工作区：`Birdfolio-ict-web`
分支：`feature/ict-web-demo`

本目录只登记可追溯的 CodeArts 参与。Codex、人工修改和本机命令输出不能作为 CodeArts 产出。

## E-REQ — 需求理解

- 类别：需求理解
- 建议完整提示词：

  ```text
  请审查 Birdfolio Web Demo 的识鸟闭环和响应式布局。
  重点检查登录、上传、Top 3、人工确认、观察列表和统计更新。
  不要加入社区、手账、地图或模拟 AI 结果。
  先列出阻断演示的问题、影响页面和验证方法，不要立即修改。
  ```

- 状态：待补充真实 CodeArts 会话。
- 缺少证据：CodeArts 原始输出、无敏感信息截图、复核人。
- 说明：上述提示词来自任务要求；未发现可核验会话前，不标记为已完成。

## E-GEN — 代码生成

- 类别：代码生成
- 状态：未登记。
- 原因：当前 `web/**` 改动不能追溯到 CodeArts 原始输出，禁止把已有代码或 Codex/人工修改补写为 CodeArts 生成。
- 补证要求：完整提示词、CodeArts 输出摘要、实际修改文件、人工修订、关联提交、截图和另一名成员复核。

## E-BUILD — 项目构建

- 类别：项目构建
- 本机验证日期：2026-11-30
- 本机验证命令：

  ```text
  npm test
  npm run build
  npm run test:e2e
  ```

- 本机结果：Vitest 3 个文件、5 个测试通过；Vite 生产构建通过；Playwright 桌面与手机共 4 个测试通过。
- CodeArts 状态：待补充真实流水线运行。
- 说明：本机结果只作为 Web 封板验证，不能称为 CodeArts 构建证据。
- 缺少证据：CodeArts 流水线链接/运行号、日志截图、关联提交和复核人。

## 截图命名

后续真实执行后，将脱敏截图放在本目录：

- `01-requirement.png`
- `02-code-generation.png`
- `03-build.png`

提交前必须检查截图不包含密码、Key、Token、验证码、个人邮箱、完整连接串、精确坐标或本机绝对路径。
