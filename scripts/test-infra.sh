#!/usr/bin/env bash
# Roda tests/infra: gera o JSON do compose no host (sem `compose up`) e testa em Node via Docker one-shot.
# Uso: scripts/test-infra.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NODE_IMAGE="${NODE_IMAGE:-node:22.22.2-alpine}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

cd "$ROOT"
docker compose --profile render --env-file .env.example config --format json >"$TMP/compose.json"

# Sem as variáveis obrigatórias o compose precisa falhar.
if docker compose --profile render --env-file /dev/null config -q 2>/dev/null; then
  echo "FAIL - compose valida sem variáveis obrigatórias" >&2
  exit 1
fi

docker run --rm -m 1500m -u "$(id -u):$(id -g)" -e HOME=/tmp -e COMPOSE_JSON=/c/compose.json \
  -v "$TMP:/c:ro" -v "$ROOT:/w:ro" -w /w "$NODE_IMAGE" node --test "tests/infra/*.test.mjs"
