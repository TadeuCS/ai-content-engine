#!/usr/bin/env bash
# Importa workflows/ no n8n em execução (sem ativá-los). Uso: scripts/import-workflows.sh [--dry-run]
set -euo pipefail

DRY_RUN=0
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    *) echo "uso: $0 [--dry-run]" >&2; exit 2 ;;
  esac
done

cmd=(docker compose exec -T n8n n8n import:workflow --separate --input=/workflows)
if [[ "$DRY_RUN" == 1 ]]; then
  echo "dry-run: ${cmd[*]}"
  exit 0
fi
"${cmd[@]}"
echo "importado. Os workflows continuam inativos (active: false); ative-os manualmente na UI."
