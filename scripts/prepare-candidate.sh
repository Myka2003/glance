#!/usr/bin/env bash
# Run on the candidate host once: stdin is a dedicated, verified, pooled reader URI (never the owner).
set -euo pipefail
umask 077
cd /data/glance
test ! -e runtime
IFS= read -r database
# Pin the intended pool independently of the URI, without committing the actual endpoint.
: "${PUBLIC_READER_HOST:?Set the verified reader pool hostname}"
[[ $PUBLIC_READER_HOST =~ ^ep-[a-z0-9-]+-pooler\.[a-z0-9.-]+\.neon\.tech$ ]] || exit 2
[[ $database =~ ^postgres(ql)?://glance_public:[a-f0-9]{64}@"$PUBLIC_READER_HOST"/neondb\? ]] || exit 2
fresh=$(mktemp -d /data/glance/prepare.XXXXXXXX)
install -d -m750 -g65532 "$fresh/web"
install -d -m750 -g1000 "$fresh/query"
openssl rand -hex 32 >"$fresh/web/token"
cp "$fresh/web/token" "$fresh/query/token"
printf '%s\n' "$database" >"$fresh/query/database"
unset database
printf '%s\n' '#!/bin/sh' 'set -eu' 'IFS= read -r LIFELOG_QUERY_TOKEN </run/glance/token' 'export LIFELOG_QUERY_TOKEN' 'exec /app/glance --config /app/config/glance.yml' >"$fresh/web/launch.sh"
printf '%s\n' '#!/bin/sh' 'set -eu' 'IFS= read -r QUERY_TOKEN </run/glance/token' 'IFS= read -r DATABASE_URL </run/glance/database' 'export QUERY_TOKEN DATABASE_URL' 'exec node /app/server.js' >"$fresh/query/launch.sh"
chown root:65532 "$fresh/web/"*
chown root:1000 "$fresh/query/"*
chmod 640 "$fresh/web/"* "$fresh/query/"*
mv -T "$fresh" runtime
