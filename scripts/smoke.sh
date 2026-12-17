#!/usr/bin/env bash
# Smoke do ai-content-engine com o compose de pé. Uso: scripts/smoke.sh [--dry-run]
# Não publica nada: confirma que NENHUMA chamada ao LinkedIn foi registrada nos stubs.
set -euo pipefail

DRY_RUN=0
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    *) echo "uso: $0 [--dry-run]" >&2; exit 2 ;;
  esac
done

N8N_URL="${N8N_URL:-http://127.0.0.1:${N8N_PORT:-5678}}"
WEBHOOK_SECRET="${WEBHOOK_SECRET:-${GITHUB_WEBHOOK_SECRET:-change-me-dev-only}}"

if [[ "$DRY_RUN" == 1 ]]; then
  echo "dry-run: $N8N_URL"
  echo "renderer GET /healthz (dentro do container) -> status ok"
  echo "stubs    GET /healthz (dentro do container) -> status ok"
  echo "n8n      GET /healthz                       -> 200"
  echo "n8n      POST /webhook/github-event (ping assinado) -> 202, 204 ou 404 (workflow inativo)"
  echo "stubs    GET /__calls                       -> nenhuma chamada a /linkedin/rest/posts"
  exit 0
fi

failed=0
inside() { docker compose exec -T "$1" wget -qO- "$2"; }
check() { # nome, aceitos, obtido
  if [[ " $2 " == *" $3 "* ]]; then echo "ok   - $1 ($3)"; else echo "FAIL - $1: esperado [$2], obtido $3" >&2; failed=1; fi
}

for svc_port in renderer:8088 stubs:8099; do
  body="$(inside "${svc_port%%:*}" "http://127.0.0.1:${svc_port##*:}/healthz" || true)"
  if [[ "$body" == *'"ok"'* ]]; then echo "ok   - ${svc_port%%:*} healthz"; else echo "FAIL - ${svc_port%%:*} healthz: $body" >&2; failed=1; fi
done

check "n8n healthz" "200" "$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$N8N_URL/healthz" || true)"

payload='{"zen":"smoke","hook_id":1}'
sig="sha256=$(printf '%s' "$payload" | openssl dgst -sha256 -hmac "$WEBHOOK_SECRET" | sed 's/^.* //')"
check "webhook assinado (ping)" "202 204 404" "$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 -X POST \
  -H 'Content-Type: application/json' -H 'X-GitHub-Event: ping' -H 'X-GitHub-Delivery: smoke-1' \
  -H "X-Hub-Signature-256: $sig" -d "$payload" "$N8N_URL/webhook/github-event" || true)"

calls="$(inside stubs http://127.0.0.1:8099/__calls || true)"
if [[ "$calls" == *'/linkedin/rest/posts'* ]]; then
  echo "FAIL - chamada ao LinkedIn registrada nos stubs" >&2
  failed=1
else
  echo "ok   - nenhuma chamada ao LinkedIn nos stubs"
fi

exit "$failed"
