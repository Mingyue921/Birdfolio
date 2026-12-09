# Birdfolio 图鉴数据

AviList Core Team. 2026. AviList: The Global Avian Checklist, v2026. https://doi.org/10.2173/avilist.v2026 。© 2026 AviList Core Team，CC BY 4.0，https://creativecommons.org/licenses/by/4.0/ 。Birdfolio 从扩展表提取物种级记录、压缩字段、关联已有 ID 并补充名称。avilist-2026.json 每行依次为 Avibase ID、学名、英文名、目、科。

独立比赛版另含 Data from Niaoyouji Chinese-bird-name-bridge (CC BY-NC 4.0), https://github.com/Niaoyouji/Chinese-bird-name-bridge 。固定提交 28982a4182ad5358adff43102437fca74ab54c53，按学名直接匹配、合并简繁及地区别名，保留本地主名。许可见 competition/LICENSE-DATA。competition/unmatched.csv 为待复核清单。保留历史牛背鹭、东亚石䳭 ID，不自动合并分类概念有差异的记录。

当前比赛分支附带已生成的比赛资源。构建通用 HAP 前运行 `node scripts/package-guide.mjs base`；构建非商业比赛 HAP 前运行 `node scripts/package-guide.mjs competition`。随后运行 assembleHap。通用服务端部署仅携带 catalog.mjs、birds.zh-CN.json、avilist-2026.json；比赛部署设置 DEPLOYMENT_PROFILE=competition 并另带 competition/names.json 和 LICENSE-DATA。不得把比赛版中文映射、比赛 HAP 或含比赛数据的源码包作为商用数据包分发。

重新提取固定数据时运行 `python scripts/import-avilist.py <AviList扩展表> <固定提交的ioc-species-db.json>`，再生成对应版本。图鉴封面仅取 GuideCovers 中已审核的内置资源，归属见 bird-image-attribution.json。
