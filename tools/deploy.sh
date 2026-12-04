#!/usr/bin/env bash
# Deploy sc-item-forge public/ to the Lightsail box (mms6.thmms.org / 3.135.153.127).
#
# The live site is Caddy file_server over a docker volume — no service to bounce.
# This packs public/ as a tarball, ships it over SSH, and untars it in place.
#
# Lightsail rate-limits SSH: if a connection is refused, wait ~105s and retry
# (roughly one success per 2-5 min). This script retries automatically.
#
# Usage: tools/deploy.sh [repo-root]   (defaults to the dir above this script)
set -euo pipefail

HERE="$(cd "$(dirname "$0")/.." && pwd)"
HOST="${FORGE_HOST:-ubuntu@3.135.153.127}"
KEY="${FORGE_KEY:-$HOME/.ssh/bishop-vps}"
REMOTE_DIR="/var/snap/docker/common/var-lib-docker/volumes/matrix_caddy-config/_data/sc-item-forge"

# Verify the static export is fresh (build_static.py should run after any data refresh)
if [ ! -f "$HERE/public/data/commodities.json" ]; then
  echo "public/data/commodities.json missing — run: python3 tools/build_static.py" >&2
  exit 1
fi

echo "packing public/ …"
tar -C "$HERE/public" -cf /tmp/forge-public.$$.tar .
TAR=/tmp/forge-public.$$.tar

ssh_cmd() {
  ssh -i "$KEY" -o ConnectTimeout=15 "$HOST" "$@"
}

echo "shipping to $HOST …"
ok=""
for i in 1 2 3 4 5; do
  if scp -i "$KEY" -o ConnectTimeout=15 "$TAR" "$HOST:/tmp/" 2>/dev/null; then ok=1; break; fi
  echo "  attempt $i failed (Lightsail rate-limit?) — sleeping 105s"
  sleep 105
done
[ -n "$ok" ] || { echo "SSH unreachable after 5 attempts — deploy NOT done" >&2; rm -f "$TAR"; exit 1; }

ssh_cmd "sudo tar -C $REMOTE_DIR -xf /tmp/$(basename "$TAR") && rm /tmp/$(basename "$TAR")"
rm -f "$TAR"

echo "verifying…"
code=$(curl -s -o /dev/null -w "%{http_code}" https://sc.thmms.org/data/commodities.json)
[ "$code" = "200" ] || { echo "deploy shipped but verification got HTTP $code" >&2; exit 1; }
echo "deployed and verified ✓ (https://sc.thmms.org)"
