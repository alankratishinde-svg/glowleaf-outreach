#!/usr/bin/env bash
# Usage: scripts/push-env.sh ~/.glowleaf/keys.env
# Pushes each KEY=value line to Vercel production env without printing values.
set -euo pipefail
f="${1:?path to keys file}"
while IFS='=' read -r k v; do
  [[ -z "$k" || "$k" == \#* || -z "$v" ]] && continue
  vercel env rm "$k" production --yes >/dev/null 2>&1 || true
  printf '%s' "$v" | vercel env add "$k" production >/dev/null 2>&1 && echo "set $k"
done < "$f"
