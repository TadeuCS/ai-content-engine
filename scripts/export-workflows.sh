#!/usr/bin/env bash
# Exporta os workflows do n8n para workflows/, removendo credentials e pinData.
# Uso: scripts/export-workflows.sh [--dry-run]
set -euo pipefail

DRY_RUN=0
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    *) echo "uso: $0 [--dry-run]" >&2; exit 2 ;;
  esac
done

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NODE_IMAGE="${NODE_IMAGE:-node:22.22.2-alpine}"
OUT="$ROOT/workflows"

if [[ "$DRY_RUN" == 1 ]]; then
  echo "dry-run: n8n export:workflow --all --separate --output=/tmp/export; docker compose cp; sanitizar credentials e pinData em $OUT"
  exit 0
fi

cd "$ROOT"
docker compose exec -T n8n sh -c 'rm -rf /tmp/export && mkdir -p /tmp/export && n8n export:workflow --all --separate --output=/tmp/export/'
docker compose cp n8n:/tmp/export/. "$OUT/"

# Remove segredos que o export pode carregar (credentials por nó) e dados fixados (pinData).
docker run --rm -m 1500m -u "$(id -u):$(id -g)" -v "$OUT:/out" -w /out "$NODE_IMAGE" node -e '
const fs = require("fs");
for (const f of fs.readdirSync(".").filter((n) => n.endsWith(".json"))) {
  const wf = JSON.parse(fs.readFileSync(f, "utf8"));
  for (const n of wf.nodes ?? []) delete n.credentials;
  wf.pinData = {};
  wf.active = false;
  fs.writeFileSync(f, JSON.stringify(wf, null, 2) + "\n");
}'
echo "exportado e sanitizado em $OUT"
