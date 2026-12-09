# Birdfolio Web QA 测试素材台账

这些文件仅用于测试，不得作为真实用户观察或训练数据提交。鸟类照片沿用仓库 `catalog/bird-image-attribution.json` 的逐图授权记录；比赛展示时保留作者、许可证和来源链接。

| 文件 | 测试组 | 来源与作者 | 许可证 / 展示权 | 预期结果 |
| --- | --- | --- | --- | --- |
| `clear-tree-sparrow.jpg` | 清晰常见鸟 | GBIF occurrence 5938151143；作者 Lokal_Profil；原图为仓库 `bird_sparrow.jpg` 的压缩副本 | CC BY 4.0；允许比赛展示，须署名 | 返回 Top 3，树麻雀应为 Top-1 或至少进入 Top-3 |
| `low-confidence-chinese-pond-heron.jpg` | 相似种 / 低置信度 | GBIF occurrence 6147547955；作者 russnamitz；原图为仓库 `bird_chinese_pond_heron.jpg` 的压缩副本 | CC0 1.0；允许比赛展示，仍保留来源 | 验证相似鹭类候选与低置信度人工复核提示；实际分数以真实 provider 输出为准 |
| `corrupt-input.jpg` | 非鸟类或损坏输入 | Birdfolio QA 人工生成的纯文本损坏文件；无第三方素材 | 项目自有测试 fixture；允许比赛展示 | 上传阶段拒绝，不调用 AI，不产生候选或观察 |

许可链接：

- CC BY 4.0: <https://creativecommons.org/licenses/by/4.0/>
- CC0 1.0: <https://creativecommons.org/publicdomain/zero/1.0/>
- 树麻雀来源页：<https://www.gbif.org/occurrence/5938151143>
- 池鹭来源页：<https://www.gbif.org/occurrence/6147547955>
