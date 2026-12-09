# Birdfolio ICT competition 云部署 runbook

> 本文档是 competition 临时演示部署的人工操作依据。
> 只写变量名与占位符，不写任何真实凭据。
> 所有真实值通过 CodeArts Secret 或华为云控制台注入，不得写入本文件或仓库。

## 1. 部署拓扑

```text
公网 HTTPS 443 (ECS 安全组仅开放 443 入站)
  -> Caddy (容器, 终止 TLS, 反向代理)
    -> api 容器 (Node.js, 私网 8787)
      -> RDS PostgreSQL (私网 5432, 不开放公网)
      -> DCS Redis (私网 6379, 不开放公网)
      -> OBS 私有桶 (私网访问, 禁止公共读取)
      -> Huawei MaaS (HTTPS API；仅在控制台确认支持后才使用 VPC 终端)
```

- 公网只开放 ECS 443。
- SSH 22 仅团队固定 IP 入站。
- RDS 5432 和 DCS 6379 不开放公网，仅 ECS 私网可达。
- OBS 桶为私有桶，禁止公共读取；客户端通过 api 鉴权路由获取媒体，不返回直接对象 URL。

### HTTPS 入口决策

1. 优先使用赛事允许的托管 HTTPS 入口或正式域名。
2. 若使用 Caddy 自动签发证书，需事先确认域名解析、备案与赛事规则均允许。
3. `sslip.io` 等临时域名仅可作为经赛事规则允许的演示备选，不得描述为正式商业发布方案。

## 2. CodeArts Secret 名称

以下为 CodeArts Secret 变量名。在 CodeArts 控制台"构建参数"中为每个变量关联同名 Secret。

| Secret 变量名 | 用途 | 占位符格式 |
|--------------|------|-----------|
| `TEST_DATABASE_URL` | 独立 PostgreSQL 测试库连接串 | `postgresql://user:password@host:5432/birdfolio_test` |
| `DATABASE_URL` | 部署库连接串（不得用于测试） | `postgresql://user:password@host:5432/birdfolio` |
| `REDIS_URL` | DCS Redis 私网地址 | `rediss://:password@host:6379` |
| `OBS_ENDPOINT` | OBS 端点 | `https://obs.<region>.myhuaweicloud.com` |
| `OBS_BUCKET` | OBS 私有桶名 | `birdfolio-private` |
| `OBS_ACCESS_KEY_ID` | OBS AccessKey ID | （留空占位） |
| `OBS_SECRET_ACCESS_KEY` | OBS SecretAccessKey | （留空占位） |
| `VISION_API_URL` | Huawei MaaS Chat Completions URL | `https://maas.example/v1/chat/completions` |
| `VISION_API_KEY` | Huawei MaaS API Key | （留空占位） |
| `VISION_MODEL` | 视觉模型名 | `vision-model` |
| `DEPLOY_SSH_HOST` | ECS 公网 IP | `203.0.113.10` |
| `DEPLOY_SSH_USER` | SSH 用户名 | `root` |
| `DEPLOY_SSH_KEY_SECRET` | SSH 私钥文件路径 | （CodeArts Secret 注入） |
| `DEPLOY_SSH_KNOWN_HOSTS_SECRET` | 人工核验的 ECS SSH 主机指纹文件路径 | （CodeArts 凭据绑定注入） |
| `DEPLOY_CORS_ORIGIN` | 明确 CORS 源 | `https://demo.example` |
| `DEPLOY_DEMO_HOST` | Caddy 演示域名 | `demo.example` |
| `DEPLOY_ACME_EMAIL` | ACME 邮箱 | `admin@example` |
| `BIRDFOLIO_IMAGE_REGISTRY` | 镜像仓库地址 | `registry.example.com/birdfolio/api` |
| `BIRDFOLIO_COMMIT_SHA` | 不可变提交 SHA 标签 | （CodeArts 预置 `${CI_COMMIT_SHA}`） |
| `BIRDFOLIO_PREVIOUS_IMAGE` | 上一成功镜像全标签 | `registry.example.com/birdfolio/api:<previous-sha>` |

## 3. 华为云资源网络要求

| 资源 | 网络要求 | 安全组规则 |
|------|---------|-----------|
| ECS (Caddy + api 容器) | 公网 443 入站；私网出站到 RDS/DCS/OBS；MaaS 按已验证端点访问 | 443 来自 0.0.0.0/0；22 来自团队固定 IP；其余仅私网 |
| RDS PostgreSQL | 私网 5432 入站，仅 ECS 安全组 | 5432 来自 ECS 安全组；禁止 0.0.0.0/0 |
| DCS Redis | 私网 6379 入站，仅 ECS 安全组 | 6379 来自 ECS 安全组；禁止 0.0.0.0/0 |
| OBS 私有桶 | 私网访问，禁止公共读取 | 桶策略 Deny 非授权访问；禁止 public-read |
| Huawei MaaS | HTTPS API；优先使用经验证可用的私网/VPC 终端 | 若目标区域不提供私网终端，则需记录公网 HTTPS 出站例外，不得宣称私网已联通 |

## 4. 部署前检查

1. 确认 CodeArts Build 配置 `codearts-build.yml` 已导入。
2. 确认所有 Secret 变量名已在 CodeArts 控制台关联同名 Secret。
3. 确认 `infra/competition.env` 已从 `competition.env.example` 复制，所有值通过 Secret 注入，仓库内无真实值。
4. 确认 ECS 安全组：443 公网、22 仅团队 IP、RDS/DCS 仅私网。
5. 确认 OBS 桶为私有，禁止公共读取。
6. 确认 `web/` 来自 `integration/ict-competition` 集成分支（当前后端分支不含 web/）。
7. 确认阶段 6 构建执行器位于可访问 RDS 私网地址的 VPC/代理网络内；公网执行器不得直连 RDS。
8. 将人工核验过的 ECS SSH 主机公钥写入专用 `known_hosts` 凭据并绑定 `DEPLOY_SSH_KNOWN_HOSTS_SECRET`；禁止关闭主机指纹校验。

## 5. 部署步骤（由 CodeArts Build 自动执行）

### 阶段 1-2: server npm ci + test
- `npm ci --prefix server`
- `TEST_DATABASE_URL` 注入独立测试库，`npm run test:ci`
- **PostgreSQL 用例零跳过**；`TEST_DATABASE_URL` 为空则失败

### 阶段 3: web test/build
- 检查 `web/` 目录存在；不存在则失败并输出"请在 integration/ict-competition 集成分支运行"
- `web/` 存在时执行 `npm ci`、`npm test`、`npm run build`

### 阶段 4: Docker 镜像构建
- 在仓库根目录执行 `docker build -t ${BIRDFOLIO_IMAGE_REGISTRY}:${BIRDFOLIO_COMMIT_SHA} -f server/Dockerfile .`。构建上下文必须为仓库根目录，以便打包启动必需的 `catalog/birds.zh-CN.json`；`server/Dockerfile.dockerignore` 仅允许后端运行文件与该公共图鉴进入构建上下文。
- 使用不可变提交 SHA 标签，禁止 latest
- 记录当前构建镜像为 `BIRDFOLIO_PREVIOUS_IMAGE`

### 阶段 5: competition 配置检查
- `cd server && npm run check:release`
- 注入所有 `DEPLOY_*` 环境变量供校验
- **非** ArkTS `scripts/check-release.mjs`
- 任一必需变量缺失则 exit 1，阻断后续

### 阶段 6: PostgreSQL migration
- `npm run db:migrate` 对部署 `DATABASE_URL` 执行
- **在切换新容器前执行**
- **不自动回滚 database migration**（见第 7 节）

### 阶段 7: 部署
- `scripts/deploy-competition.sh` 通过 SSH 在 ECS 执行：
  1. 记录当前成功镜像到 `previous_image.txt`
  2. `docker pull ${BIRDFOLIO_IMAGE}`
  3. `BIRDFOLIO_IMAGE=... docker compose up -d`（migration 已由阶段 6 执行，不重复运行）
  4. 健康检查 /health/live → 失败则回滚
  5. 健康检查 /health/ready → 失败则回滚

### 阶段 8-9: 健康检查
- `/health/live` 返回 200 = 进程存活
- `/health/ready` 返回 200 = PostgreSQL + Redis + OBS + MaaS 全部健康
- `/health/ready` 返回 503 = 任一依赖不可用，阻断流量

### 阶段 10: 失败回滚
- 阶段 8 或 9 失败时触发
- `scripts/rollback-competition.sh` 恢复 `BIRDFOLIO_PREVIOUS_IMAGE`
- **不回滚 database migration**

## 6. 健康检查端点

| 端点 | 方法 | 成功 | 失败 | 检查内容 |
|------|------|------|------|---------|
| `/health/live` | GET | 200 | 非 200 | 进程存活 |
| `/health/ready` | GET | 200 | 503 | PostgreSQL `SELECT 1` + Redis `PING` + OBS `getBucketMetadata` + MaaS `health()` |

`/health/ready` 成功响应：
```json
{ "ok": true, "database": "postgres", "cache": "redis", "storage": "obs", "vision": "huawei_maas" }
```
`/health/ready` 失败响应：
```json
{ "ok": false, "error": "DEPENDENCY_UNAVAILABLE" }
```
- 失败响应不暴露 API Key、完整上游响应或请求内容。
- MaaS health 使用短超时（默认 3s），成功结果缓存 5 分钟、失败结果缓存 10 秒，兼顾调用费用与瞬时故障恢复。
- 401/403、429、超时、5xx、非法响应均判定为不健康。

## 7. 回滚步骤

### 7.1 容器回滚（自动）
- 部署脚本在 /health/live 或 /health/ready 失败时自动调用 `scripts/rollback-competition.sh`。
- 正常回滚读取 ECS 上部署前记录的 `previous_image.txt`；首次部署没有运行容器时才使用 `BIRDFOLIO_PREVIOUS_IMAGE` 基线。
- 回滚后重新执行 /health/live 和 /health/ready 验证。

### 7.2 数据库 migration 回滚（人工）
- **部署脚本不自动回滚 database migration。**
- 若新镜像 migration 失败，阶段 6 已阻断部署，容器未切换，无需回滚。
- 若新镜像 migration 成功但容器健康检查失败，容器已回滚到上一镜像，但 database schema 已前进。
- 人工处理：
  1. 确认 `schema_migrations` 表中已应用的版本。
  2. 若新版本 schema 与旧镜像不兼容，按迁移脚本的 `up()` 反向操作人工回退。
  3. 从 `db:backup` 备份恢复（`npm run db:restore -- --from=<backup>`，需 `CONFIRM_RESTORE=RESTORE_BIRDFOLIO`）。
  4. 记录回滚操作到变更日志。

## 8. 本地构建验证（非部署）

```bash
# 本地验证 docker-compose 配置（不拉取远程镜像）
docker compose -f infra/docker-compose.competition.yml config

# 本地构建并运行（BIRDFOLIO_IMAGE 为空时使用 build 上下文）
BIRDFOLIO_IMAGE= docker compose -f infra/docker-compose.competition.yml up -d --build
```

## 9. 仍需人工完成的 CodeArts 和华为云控制台操作

### CodeArts 控制台
1. 导入 `codearts-build.yml` 到 CodeArts Build 项目。
2. 为 `DATABASE_URL`、`REDIS_URL`、`OBS_*`、`VISION_*`、`TEST_DATABASE_URL` 及部署凭据参数关联同名 CodeArts Secret。
3. 配置 Docker Registry 凭据（阶段 4 `docker push` 认证）。
4. 配置 SSH 凭据（阶段 7/10 的 SSH 私钥和人工核验的 known_hosts 文件）。
5. 配置阶段 10 为"仅在前序阶段失败时触发"（条件执行）。
6. 配置代码源触发器：绑定 `integration/ict-competition` 分支。
7. 配置构建成功/失败通知。
8. 配置不可变提交 SHA 的跨阶段传递；上一运行镜像由 ECS 上的 `previous_image.txt` 保存。

### 华为云控制台
1. 创建 RDS PostgreSQL 实例，私网子网，安全组仅 ECS 可达。
2. 创建 DCS Redis 实例，私网子网，安全组仅 ECS 可达。
3. 创建 OBS 私有桶，配置桶策略禁止公共读取。
4. 确认 Huawei MaaS 的既有视觉模型、API Key 和 Chat Completions URL；仅在控制台明确支持时配置 VPC 终端，否则记录为公网 HTTPS 出站例外。
5. 创建 ECS（Linux），分配公网 EIP，配置安全组（443 公网、22 团队 IP、私网出站）。
6. 创建镜像仓库（SWR），推送构建镜像。
7. 在 ECS 上初始化 `/opt/birdfolio` 目录，放置 `competition.env`（由 Secret 注入）、`docker-compose.competition.yml`、`Caddyfile`。
8. 配置 ACME 证书（Caddy 自动签发，需 `DEMO_HOST` 和 `ACME_EMAIL`）。

## 10. 安全约束

- 仓库内不得提交 `.env`、`competition.env`、数据库连接串、API Key、SSH 私钥、证书、用户照片。
- 所有真实值通过 CodeArts Secret 或华为云控制台注入。
- 部署脚本和回滚脚本日志不输出 Secret。
- `competition.env.example` 中所有新增变量留空或使用明显占位符。
- 不创建带真实值的 `competition.env`。

## 11. 人工交付信息

- 公网演示 URL：`[待人工填写]`
- 部署区域：`[待人工填写]`
- 流水线链接：`[待人工填写，不公开 Secret]`
- 当前镜像 SHA：`[待人工填写]`
- 最近回滚演练：`[待人工填写]`
