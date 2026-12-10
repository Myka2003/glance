#!/usr/bin/env bash
# 本地开发启动（无状态 Glance）：直读仓库 config/，不经 Vercel/容器。
# 用法：./dev.sh [port]   默认 18080；改 config 后重启即生效（Glance 无热重载）。
# 数据仍走 Grafana Viewer Token（从 ~/.config/glance/grafana-viewer.token 注入，不落盘）。
set -euo pipefail
cd "$(dirname "$0")"
PORT="${1:-18080}"
GLANCE_BIN="${GLANCE_BIN:-}"
if [ -z "$GLANCE_BIN" ]; then
  GLANCE_BIN=$(ls /nix/store/*-glance-0.8*/bin/glance 2>/dev/null | head -1 || true)
fi
if [ -z "$GLANCE_BIN" ] || [ ! -x "$GLANCE_BIN" ]; then
  echo "未找到 glance 二进制：先跑 nix run nixpkgs#glance 拉取，或设 GLANCE_BIN=路径" >&2
  exit 1
fi
export GRAFANA_VIEWER_TOKEN="$(cat ~/.config/glance/grafana-viewer.token)"
# 本地临时配置：assets-path 改为仓库内相对路径（仓库原配置为容器内 /app/... 不动）
TMP=$(mktemp /tmp/glance-dev-XXXXXX.yml)
trap 'rm -f "$TMP"' EXIT
sed "s|assets-path: /app/config/assets|assets-path: $(pwd)/config/assets|; s|port: 8080|port: $PORT|" config/glance.yml > "$TMP"
echo "Glance 本地开发： http://127.0.0.1:$PORT  (Ctrl-C 退出；改配置后重启)"
exec "$GLANCE_BIN" -config "$TMP"
