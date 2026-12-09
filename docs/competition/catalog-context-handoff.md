# 名录、上下文与框选后端交付

## 当前数据边界

比赛版当前为1463种：保留既有50种，使用用户指定的 Chinese-bird-name-bridge 非商业数据与 AviList v2026 精确学名匹配，新增1413种、补充46条既有记录。49条未明确匹配的来源记录暂缓，11个冲突别名未导入。此集合不是核定的完整中国名录。许可为混合来源，新增中文名受 CC BY-NC 4.0 限制；署名与限制见 `catalog/NOTICE.md`，逐条异常见 `catalog/competition-name-import-report.json`。没有可靠且穷尽的省份分布数据，因此不启用地域降权。

## 导入有许可的名录

唯一运行来源仍为 `catalog/birds.zh-CN.json`。`legacy-species-ids.json` 锁定既有 ID/学名；`species-id-registry.json` 保存上游 sourceId 到稳定内部 ID 的映射，后续更新不得重建此映射。

2026-12-09 联调对齐：新增记录采用移动端比赛版相同的物种 ID，原有50个 ID 保留。三个学名调整的原有鸟种增加 AviList 新学名作为别名。移动端图鉴还包含本后端名录以外的全球物种，后端当前覆盖范围仍为1463种。

输入 JSON 包含 `metadata` 和 `species`。metadata 必须具备 source、HTTPS sourceUrl、明确 version、license、HTTPS licenseUrl、scope="China"、ISO retrievedAt、expectedCount，以及人工核实后才可设为 true 的 complete/reviewed。工具仅接受 CC0-1.0、CC-BY-4.0、CC-BY-SA-4.0，不能替代人工许可核实与署名。species 每项必须有稳定 sourceId、中文 name、scientificName，可带 aliases/scientificAliases；不导入未经核实的分布或图片。

先运行 `node scripts/import-china-catalog.mjs source.json` 预演；核实许可、范围、数量后加 `--apply`，写入运行名录、ID 映射和带输入 SHA256 的来源记录。随后运行 `node scripts/check-bird-catalog.mjs`。数据工具不生成移动端文件；成员 A 再运行原有离线图鉴生成器，并适配仅名称的卡片。

## 接口约定（向后兼容）

`POST /api/identify/image` 继续要求登录及 mediaId；新增可选 originalMediaId、province、city，沿用 observedAt、habitat、placeName。省市各截取40字符，栖息地30字符；日期允许 YYYY-MM-DD 或带时区 ISO 时间，无效日期返回 INVALID_OBSERVED_AT / 400。有省市时忽略 placeName；无省市时清理并截取旧 placeName。不要传入精确地址；经纬度不传给模型。缓存使用相同规范化数据，并隔离模型、名录内容及提示词版本。

移动端先通过 `/api/media` 分别上传原图和裁剪图。识别请求的 mediaId 为裁剪图，originalMediaId 为原图；不裁剪时只传 mediaId。两个 ID 必须属于本人，未删除且未过期，失败返回 MEDIA_NOT_FOUND/ORIGINAL_MEDIA_NOT_FOUND。模型只接收识别图。

确认接口不变，只接受该次返回的 speciesId；observation 内媒体字段不能覆盖请求关联。后端写入规范 speciesName、原图 mediaId、imageUrl/imageUri，确认响应继续返回 observationId。旧客户端同步此观察时保留已确认原图关联；修改关联暂不支持。新候选附加 catalogMatch 和 reviewRequired；歧义/冲突不自动映射到名录，并在 warning 提示复核。仍允许名录外 ai-* 候选，不改写历史 ID。

有效观察通过引用表保留原图、允许所有者在临时 TTL 后读取；裁剪图无引用则正常过期清理。删除观察解除引用；演示账号到期清理仍删除观察与全部媒体。社区精确坐标保护保持原有规则。

## 验证及上线

SQLite 新迁移 v6、PostgreSQL 新迁移 v4：增加 original_media_id 和 observation_media_refs。先在独立测试库运行全量测试，零失败、零跳过，再运行迁移两次。新列及表是增量兼容结构，回退旧镜像时保留，不删除数据。

先保留线上可演示镜像，再构建包含名录与修复的新镜像，验证加载、readiness、原图/裁剪图识别确认及重启回读。当前代码不会自动部署或改变 ECS。

移动端验收：新名录到位后，挑选旧50种之外的鸟，断网按中文名/学名检索、手动保存并重启；AI 匹配同一物种时 ID 一致。省市日期可留空、可重新框选，观察显示原图。

效果评估用同一标签集分别生成整图和裁剪图结果；两个结果的 file 标签必须一一对应。运行 `node scripts/compare-identification-runs.mjs whole-results.json crop-results.json`，按全部样本（含不可用响应）报告有效响应率、Top1/Top3及有效响应平均耗时。不自动批量调用线上模型，不预先宣称提升。

## 本轮验证记录（2026-12-09）

比赛版中文名导入后重新验证：62 tests / 62 pass / 0 fail / 0 skipped，使用相同的独立临时 PostgreSQL 17 实例。名录校验1463种、原50种ID保留。下列61测试/50种记录为导入前历史记录；此前构建镜像未包含本次新增名录，发布前需重新构建。移动端尚未重新生成离线图鉴，线上ECS尚未更新。

- 全量后端测试：61 tests / 61 pass / 0 fail / 0 skipped。使用本轮创建的独立临时 PostgreSQL 17 实例（仅本机监听），未使用课程库、正式 RDS 或既有数据库凭据；测试结束已停止实例。
- 名录校验：50种，既有ID完整保留。完整中国名录尚未导入，不能宣称扩容验收完成。
- 新增契约测试覆盖名称规范化/歧义/历史学名、导入映射稳定性、上下文提示和缓存隔离、裁剪图归属、原图引用与过期读取、批量同步事务、演示账号清理；PG测试包含新迁移重复执行、回滚与原图关联持久化。
- 本轮未修改移动端，未调用真实模型做整图/裁剪图效果对比，未更新线上ECS。已有线上验证属于此前版本，不能作为本轮新功能的云端验收证据。
- Docker镜像 `birdfolio-server:catalog-context-check` 已构建成功；无凭据容器加载检查确认图鉴50种、视觉和OBS模块、地点日期规范化模块均可加载。该镜像尚未推送或部署。
