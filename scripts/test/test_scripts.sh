#!/usr/bin/env bash
# Testes de import/export/smoke com `docker` e `curl` falsos no PATH (sem rede, sem containers).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/bin"
fails=0

# docker falso: registra argumentos; `wget` dentro do container devolve FAKE_BODY.
cat >"$TMP/bin/docker" <<'FAKE'
#!/usr/bin/env bash
echo "docker $*" >>"$FAKE_LOG"
if [[ "$*" == *wget* ]]; then
  case "$*" in
    *__calls*) printf '%s' "${FAKE_CALLS:-{\"calls\":[]\}}" ;;
    *) printf '{"status":"ok"}' ;;
  esac
fi
exit 0
FAKE
cat >"$TMP/bin/curl" <<'FAKE'
#!/usr/bin/env bash
echo "curl $*" >>"$FAKE_LOG"
case "$*" in *healthz*) printf 200 ;; *) printf '%s' "${FAKE_HTTP_CODE:-204}" ;; esac
FAKE
chmod +x "$TMP/bin/"*
export FAKE_LOG="$TMP/log" PATH="$TMP/bin:$PATH"

expect() { # nome, esperado, comando...
  local name="$1" want="$2"; shift 2
  local got=0; "$@" >"$TMP/out" 2>&1 || got=$?
  if [[ "$got" == "$want" ]]; then echo "ok   - $name"; else echo "FAIL - $name (esperado $want, obtido $got)"; cat "$TMP/out"; fails=$((fails+1)); fi
}
logged() { # nome, padrão no log
  if grep -q -- "$2" "$FAKE_LOG"; then echo "ok   - $1"; else echo "FAIL - $1 (sem '$2' no log)"; fails=$((fails+1)); fi
}

: >"$FAKE_LOG"
expect "import --dry-run não chama docker" 0 bash "$ROOT/scripts/import-workflows.sh" --dry-run
if [[ ! -s "$FAKE_LOG" ]]; then echo "ok   - import --dry-run sem efeito"; else echo "FAIL - import --dry-run chamou docker"; fails=$((fails+1)); fi
expect "import executa n8n import:workflow" 0 bash "$ROOT/scripts/import-workflows.sh"
logged "import usa --separate e /workflows" "import:workflow --separate --input=/workflows"
expect "import rejeita flag desconhecida" 2 bash "$ROOT/scripts/import-workflows.sh" --nope

: >"$FAKE_LOG"
expect "export --dry-run não chama docker" 0 bash "$ROOT/scripts/export-workflows.sh" --dry-run
if [[ ! -s "$FAKE_LOG" ]]; then echo "ok   - export --dry-run sem efeito"; else echo "FAIL - export --dry-run chamou docker"; fails=$((fails+1)); fi
expect "export rejeita flag desconhecida" 2 bash "$ROOT/scripts/export-workflows.sh" --nope

: >"$FAKE_LOG"
expect "smoke --dry-run lista checagens" 0 bash "$ROOT/scripts/smoke.sh" --dry-run
if grep -q "healthz" "$TMP/out"; then echo "ok   - smoke --dry-run descreve healthz"; else echo "FAIL - smoke dry-run"; fails=$((fails+1)); fi
expect "smoke passa sem chamada ao LinkedIn" 0 env WEBHOOK_SECRET=change-me-dev-only bash "$ROOT/scripts/smoke.sh"
logged "smoke envia assinatura HMAC" "X-Hub-Signature-256: sha256="
expect "smoke falha se /__calls tem chamada ao LinkedIn" 1 env FAKE_CALLS='{"calls":[{"path":"/linkedin/rest/posts"}]}' WEBHOOK_SECRET=x bash "$ROOT/scripts/smoke.sh"
expect "smoke falha se webhook devolve 500" 1 env FAKE_HTTP_CODE=500 WEBHOOK_SECRET=x bash "$ROOT/scripts/smoke.sh"

exit "$fails"
