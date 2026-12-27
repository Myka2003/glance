#!/usr/bin/env bash
# Fresh installation by a host administrator from a reviewed directory, not an Actions step.
# ./install.sh <approved-compose> <Coolify-service-uuid> <web.pub> <query.pub>
set -euo pipefail
umask 077
[[ $EUID == 0 && $# == 4 && $2 =~ ^[a-z0-9]{24}$ ]]
base=/data/glance/delivery
code=/usr/local/lib/glance-ship
[[ ! -e $base && ! -e $code ]]
for role in web query; do
  if id "ship$role" >/dev/null 2>&1 || [[ -e /etc/systemd/system/glance-ship-$role.socket ]]; then exit 2; fi
done
for key in "$3" "$4"; do
  ssh-keygen -lf "$key" >/dev/null
  [[ $(wc -l < "$key") == 1 ]] && grep -Eq '^ssh-ed25519 [A-Za-z0-9+/=]+( .*)?$' "$key" || exit 3
done
[[ $(awk '{print $2}' "$3") != "$(awk '{print $2}' "$4")" ]]
install -d -m700 "$base"
install -d -m755 "$code"
install -m600 "$1" "$base/base.yaml"
printf '%s\n' "$2" > "$base/uuid"
install -m600 ship.py layers.py activate.php "$code/"
install -m644 relay.py "$code/"
python3 -I - "$base" <<'PY'
import json, re, sys
from pathlib import Path
root = Path(sys.argv[1])
text = (root / 'base.yaml').read_text()
refs = re.findall(r'localhost/glance-(?:web|query)@sha256:[0-9a-f]{64}', text)
if len(refs) != 2 or '127.0.0.1:18085:8080' not in text: raise SystemExit('review baseline')
state = {name: {'image': next(r for r in refs if 'glance-'+name+'@' in r)} for name in ('web','query')}
(root / 'state.json').write_text(json.dumps({'current':state}, indent=2)+'\n')
PY
python3 -I "$code/ship.py" check
for role in web query; do
  key=$3
  if [[ $role == query ]]; then key=$4; fi
  account=ship$role
  home=/var/lib/glance-ship-$role
  [[ ! -e $home ]]
  useradd -r -U -M -s /bin/sh -d "$home" "$account"
  install -d -o root -g root -m755 "$home" "$home/.ssh"
  printf 'restrict,command="/usr/bin/python3 -I %s/relay.py %s" ssh-ed25519 %s\n' "$code" "$role" "$(awk '{print $2}' "$key")" > "$home/.ssh/authorized_keys"
  chmod 644 "$home/.ssh/authorized_keys"
  unit=/etc/systemd/system/glance-ship-$role
  printf '%s\n' '[Unit]' "Description=Glance $role local delivery inbox" '[Socket]' \
    "ListenStream=/run/glance-ship-$role.sock" 'Accept=yes' "SocketUser=$account" 'SocketMode=0600' \
    'MaxConnections=2' 'RemoveOnStop=yes' '[Install]' 'WantedBy=sockets.target' > "$unit.socket"
  printf '%s\n' '[Unit]' "Description=Verify and deliver Glance $role" 'After=docker.service' \
    '[Service]' "ExecStart=/usr/bin/python3 -I $code/ship.py $role" 'StandardInput=socket' \
    'StandardOutput=socket' 'StandardError=journal' 'Environment=HOME=/tmp' 'RuntimeMaxSec=1800' \
    'UMask=0077' 'NoNewPrivileges=yes' 'ProtectSystem=strict' "ReadWritePaths=$base" \
    'PrivateTmp=yes' 'PrivateDevices=yes' 'ProtectHome=yes' 'ProtectKernelTunables=yes' \
    'RestrictSUIDSGID=yes' 'MemoryMax=384M' 'TasksMax=64' > "$unit@.service"
  chmod 644 "$unit.socket" "$unit@.service"
done
systemctl daemon-reload
systemctl enable --now glance-ship-{web,query}.socket
