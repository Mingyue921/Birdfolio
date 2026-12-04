#!/usr/bin/env bash
# Birdfolio ICT competition 部署脚本
# 由 CodeArts 执行：记录当前成功镜像、拉取新镜像、切换容器、健康检查。
# 数据库 migration 必须由流水线的独立阶段在本脚本之前执行，避免重复执行。
#
# 用法（由 CodeArts Build 或人工执行）：
#   BIRDFOLIO_IMAGE=registry.example.com/birdfolio/api:<sha> \
#   BIRDFOLIO_PREVIOUS_IMAGE=registry.example.com/birdfolio/api:<previous-sha> \
#   DEPLOY_SSH_HOST=<ecs-ip> \
#   DEPLOY_SSH_USER=<user> \
#   DEPLOY_SSH_KEY_SECRET=<ssh-key-path> \
#   DEPLOY_SSH_KNOWN_HOSTS_SECRET=<known-hosts-path> \
#   DEPLOY_COMPOSE_PATH=/opt/birdfolio \
#   ./scripts/deploy-competition.sh
#
# 安全要求：
#   - 不输出任何 Secret 到日志
#   - 所有缺失变量拒绝执行
#   - 使用不可变提交 SHA 标签，禁止依赖 latest

set -Eeuo pipefail

# ---------------------------------------------------------------------------
# 变量校验 — 缺失则拒绝执行
# ---------------------------------------------------------------------------
require_var() {
  local name="$1"
  local value="${!name:-}"
  if [ -z "${value}" ]; then
    echo "FATAL: 必需变量 ${name} 未设置" >&2
    exit 1
  fi
}

require_var BIRDFOLIO_IMAGE
require_var BIRDFOLIO_PREVIOUS_IMAGE
require_var DEPLOY_SSH_HOST
require_var DEPLOY_SSH_USER
require_var DEPLOY_SSH_KEY_SECRET
require_var DEPLOY_SSH_KNOWN_HOSTS_SECRET
require_var DEPLOY_COMPOSE_PATH

# 校验镜像标签不含 latest
if echo "${BIRDFOLIO_IMAGE}" | grep -qE ':latest$'; then
  echo "FATAL: 禁止使用 latest 标签，必须使用不可变提交 SHA" >&2
  exit 1
fi
if echo "${BIRDFOLIO_PREVIOUS_IMAGE}" | grep -qE ':latest$'; then
  echo "FATAL: 禁止使用 latest 标签，必须使用不可变提交 SHA" >&2
  exit 1
fi

# 校验 SSH 私钥文件存在
if [ ! -f "${DEPLOY_SSH_KEY_SECRET}" ]; then
  echo "FATAL: SSH 私钥文件不存在: ${DEPLOY_SSH_KEY_SECRET}" >&2
  exit 1
fi
if [ ! -f "${DEPLOY_SSH_KNOWN_HOSTS_SECRET}" ]; then
  echo "FATAL: SSH known_hosts 文件不存在: ${DEPLOY_SSH_KNOWN_HOSTS_SECRET}" >&2
  exit 1
fi

case "${BIRDFOLIO_IMAGE}" in *[!A-Za-z0-9._/:@-]*) echo "FATAL: BIRDFOLIO_IMAGE 含非法字符" >&2; exit 1;; esac
case "${BIRDFOLIO_PREVIOUS_IMAGE}" in *[!A-Za-z0-9._/:@-]*) echo "FATAL: BIRDFOLIO_PREVIOUS_IMAGE 含非法字符" >&2; exit 1;; esac
case "${DEPLOY_SSH_HOST}" in *[!A-Za-z0-9.:-]*) echo "FATAL: DEPLOY_SSH_HOST 含非法字符" >&2; exit 1;; esac
case "${DEPLOY_SSH_USER}" in *[!A-Za-z0-9._-]*) echo "FATAL: DEPLOY_SSH_USER 含非法字符" >&2; exit 1;; esac
case "${DEPLOY_COMPOSE_PATH}" in /*) ;; *) echo "FATAL: DEPLOY_COMPOSE_PATH 必须是绝对路径" >&2; exit 1;; esac
case "${DEPLOY_COMPOSE_PATH}" in *[!A-Za-z0-9._/-]*) echo "FATAL: DEPLOY_COMPOSE_PATH 含非法字符" >&2; exit 1;; esac

SSH_OPTS=(-o StrictHostKeyChecking=yes -o "UserKnownHostsFile=${DEPLOY_SSH_KNOWN_HOSTS_SECRET}" -i "${DEPLOY_SSH_KEY_SECRET}")

# ---------------------------------------------------------------------------
# 辅助函数 — 远程执行，不输出 Secret
# ---------------------------------------------------------------------------
remote() {
  ssh "${SSH_OPTS[@]}" "${DEPLOY_SSH_USER}@${DEPLOY_SSH_HOST}" "$1"
}

remote_health() {
  local endpoint="$1"
  remote "cd ${DEPLOY_COMPOSE_PATH} && docker compose exec -T api node -e \"fetch('http://127.0.0.1:8787${endpoint}').then(r=>process.exit(r.status===200?0:1)).catch(()=>process.exit(1))\""
}

# ---------------------------------------------------------------------------
# 部署步骤
# ---------------------------------------------------------------------------

echo "==> 1. 记录当前成功镜像"
CURRENT_IMAGE=$(remote "cd ${DEPLOY_COMPOSE_PATH} && container_id=\$(docker compose ps -q api) && if [ -n \"\${container_id}\" ]; then docker inspect --format '{{.Config.Image}}' \"\${container_id}\"; fi" || true)
if [ -z "${CURRENT_IMAGE}" ]; then
  CURRENT_IMAGE="${BIRDFOLIO_PREVIOUS_IMAGE}"
  echo "    未检测到运行中镜像，回滚目标设为: ${BIRDFOLIO_PREVIOUS_IMAGE}"
else
  case "${CURRENT_IMAGE}" in *[!A-Za-z0-9._/:@-]*) echo "FATAL: 检测到的当前镜像含非法字符" >&2; exit 1;; esac
  if echo "${CURRENT_IMAGE}" | grep -qE ':latest$'; then
    echo "FATAL: 当前运行镜像使用 latest，无法建立可靠回滚点" >&2
    exit 1
  fi
  echo "    当前运行镜像: ${CURRENT_IMAGE}"
fi
remote "printf '%s\\n' '${CURRENT_IMAGE}' > ${DEPLOY_COMPOSE_PATH}/previous_image.txt"

echo "==> 2. 拉取新镜像"
remote "docker pull ${BIRDFOLIO_IMAGE}"

echo "==> 3. 切换新容器（migration 已由前置流水线阶段完成）"
remote "cd ${DEPLOY_COMPOSE_PATH} && BIRDFOLIO_IMAGE=${BIRDFOLIO_IMAGE} docker compose up -d --no-build api caddy"

echo "==> 4. 等待容器启动"
remote "sleep 5"

echo "==> 5. 健康检查 /health/live"
LIVE_OK=false
for i in 1 2 3 4 5 6 7 8 9 10; do
  if remote_health /health/live; then
    LIVE_OK=true
    break
  fi
  sleep 3
done
if [ "${LIVE_OK}" != "true" ]; then
  echo "FATAL: /health/live 失败，触发回滚" >&2
  BIRDFOLIO_IMAGE="${CURRENT_IMAGE}" \
  DEPLOY_SSH_HOST="${DEPLOY_SSH_HOST}" \
  DEPLOY_SSH_USER="${DEPLOY_SSH_USER}" \
  DEPLOY_SSH_KEY_SECRET="${DEPLOY_SSH_KEY_SECRET}" \
  DEPLOY_SSH_KNOWN_HOSTS_SECRET="${DEPLOY_SSH_KNOWN_HOSTS_SECRET}" \
  DEPLOY_COMPOSE_PATH="${DEPLOY_COMPOSE_PATH}" \
  ./scripts/rollback-competition.sh
  exit 1
fi

echo "==> 6. 健康检查 /health/ready"
READY_OK=false
for i in 1 2 3 4 5 6 7 8 9 10; do
  if remote_health /health/ready; then
    READY_OK=true
    break
  fi
  sleep 3
done
if [ "${READY_OK}" != "true" ]; then
  echo "FATAL: /health/ready 失败，触发回滚" >&2
  BIRDFOLIO_IMAGE="${CURRENT_IMAGE}" \
  DEPLOY_SSH_HOST="${DEPLOY_SSH_HOST}" \
  DEPLOY_SSH_USER="${DEPLOY_SSH_USER}" \
  DEPLOY_SSH_KEY_SECRET="${DEPLOY_SSH_KEY_SECRET}" \
  DEPLOY_SSH_KNOWN_HOSTS_SECRET="${DEPLOY_SSH_KNOWN_HOSTS_SECRET}" \
  DEPLOY_COMPOSE_PATH="${DEPLOY_COMPOSE_PATH}" \
  ./scripts/rollback-competition.sh
  exit 1
fi

echo "==> 部署完成: ${BIRDFOLIO_IMAGE}"
