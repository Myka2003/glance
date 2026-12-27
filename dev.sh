#!/usr/bin/env bash
# Local only. The container entry point is Glance itself, not this script.
set -euo pipefail
cd "$(dirname "$0")"
export PORT="${1:-18080}" GLANCE_HOST=127.0.0.1 GLANCE_ASSETS_PATH="$PWD/config/assets"
export LIFELOG_QUERY_URL="${LIFELOG_QUERY_URL:-http://127.0.0.1:18083}"
if [[ ! $LIFELOG_QUERY_URL =~ ^http://127\.0\.0\.1:[0-9]{1,5}$ ]]; then
  echo '本地 lifelog-query 必须使用 http://127.0.0.1:端口' >&2; exit 1
fi
if ! curl --fail --silent --noproxy '*' --max-time 3 "$LIFELOG_QUERY_URL/api/health" | grep -q '"status":"ok"'; then
  echo '本地 lifelog-query 不可用；请先启动查询服务。不会回退公网。' >&2; exit 1
fi
if [[ -z ${LIFELOG_QUERY_TOKEN:-} ]]; then
  LIFELOG_QUERY_TOKEN="$(< "$HOME/.config/glance/lifelog-query.token")"
fi
export LIFELOG_QUERY_TOKEN="${LIFELOG_QUERY_TOKEN:?缺少查询令牌}"
unset DATABASE_URL QUERY_TOKEN
if [[ -z ${GLANCE_BIN:-} ]]; then
  bins=(/nix/store/*-glance-0.8*/bin/glance)
  GLANCE_BIN="${bins[0]}"
fi
[[ -x $GLANCE_BIN ]] || { echo '请设置 GLANCE_BIN 为 Glance 二进制路径' >&2; exit 1; }
case "${GLANCE_PROFILE:-public}" in
  public) cfg=config/glance.yml; export GLANCE_STYLE=app ;;
  local) cfg=config/local.yml; export GLANCE_STYLE=local ;;
  *) echo 'GLANCE_PROFILE 只能是 public 或 local' >&2; exit 1 ;;
esac
"$GLANCE_BIN" -config "$cfg" config:validate
echo "http://127.0.0.1:$PORT ($cfg)"
exec "$GLANCE_BIN" -config "$cfg"
