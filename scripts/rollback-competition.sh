#!/usr/bin/env bash
# Birdfolio ICT competition 回滚脚本
# 在 /health/live 或 /health/ready 失败时恢复上一成功镜像
#
# 用法：
#   DEPLOY_SSH_HOST=<ecs-ip> \
#   DEPLOY_SSH_USER=<user> \
#   DEPLOY_SSH_KEY_SECRET=<ssh-key-path> \
#   DEPLOY_SSH_KNOWN_HOSTS_SECRET=<known-hosts-path> \
#   DEPLOY_COMPOSE_PATH=/opt/birdfolio \
#   ./scripts/rollback-competition.sh
#
# 安全要求：
#   - 不输出任何 Secret 到日志
#   - 所有缺失变量拒绝执行
#   - 不自动回滚数据库 migration（见 runbook 人工回滚章节）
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

require_var DEPLOY_SSH_HOST
require_var DEPLOY_SSH_USER
require_var DEPLOY_SSH_KEY_SECRET
require_var DEPLOY_SSH_KNOWN_HOSTS_SECRET
require_var DEPLOY_COMPOSE_PATH

# 校验 SSH 私钥文件存在
if [ ! -f "${DEPLOY_SSH_KEY_SECRET}" ]; then
  echo "FATAL: SSH 私钥文件不存在: ${DEPLOY_SSH_KEY_SECRET}" >&2
  exit 1
fi
if [ ! -f "${DEPLOY_SSH_KNOWN_HOSTS_SECRET}" ]; then
  echo "FATAL: SSH known_hosts 文件不存在: ${DEPLOY_SSH_KNOWN_HOSTS_SECRET}" >&2
  exit 1
fi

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

BIRDFOLIO_IMAGE="${BIRDFOLIO_IMAGE:-$(remote "cat ${DEPLOY_COMPOSE_PATH}/previous_image.txt" 2>/dev/null || true)}"
require_var BIRDFOLIO_IMAGE
if echo "${BIRDFOLIO_IMAGE}" | grep -qE ':latest$'; then
  echo "FATAL: 禁止使用 latest 标签，必须使用不可变提交 SHA" >&2
  exit 1
fi
case "${BIRDFOLIO_IMAGE}" in *[!A-Za-z0-9._/:@-]*) echo "FATAL: BIRDFOLIO_IMAGE 含非法字符" >&2; exit 1;; esac

# ---------------------------------------------------------------------------
# 回滚步骤
# ---------------------------------------------------------------------------

echo "==> 1. 回滚到上一成功镜像: ${BIRDFOLIO_IMAGE}"
remote "docker pull ${BIRDFOLIO_IMAGE}"
remote "cd ${DEPLOY_COMPOSE_PATH} && BIRDFOLIO_IMAGE=${BIRDFOLIO_IMAGE} docker compose up -d --no-build api caddy"

echo "==> 2. 等待容器启动"
remote "sleep 5"

echo "==> 3. 健康检查 /health/live"
LIVE_OK=false
for i in 1 2 3 4 5 6 7 8 9 10; do
  if remote_health /health/live; then
    LIVE_OK=true
    break
  fi
  sleep 3
done
if [ "${LIVE_OK}" != "true" ]; then
  echo "FATAL: 回滚后 /health/live 仍失败，需人工介入" >&2
  exit 1
fi

echo "==> 4. 健康检查 /health/ready"
READY_OK=false
for i in 1 2 3 4 5 6 7 8 9 10; do
  if remote_health /health/ready; then
    READY_OK=true
    break
  fi
  sleep 3
done
if [ "${READY_OK}" != "true" ]; then
  echo "FATAL: 回滚后 /health/ready 仍失败，需人工介入" >&2
  exit 1
fi

echo "==> 回滚完成: ${BIRDFOLIO_IMAGE}"
echo "    注意：数据库 migration 未自动回滚，按 runbook 人工处理"
