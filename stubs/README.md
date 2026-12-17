# Stubs

> **Isto é um FAKE.** Servidor único (Node 22, `node:http`, porta 8099) que imita LinkedIn, Discord, o roteador de LLM (Projeto 2), GitHub e LangSmith. Nunca fala com serviços reais e serve para os workflows rodarem sem credenciais e sem publicar nada.

Bind padrão `127.0.0.1`; o compose usa `HOST=0.0.0.0` apenas na rede interna. Variáveis: `HOST`, `PORT` (8099), `DATA_DIR` (opcional: grava as chamadas em `DATA_DIR/calls.jsonl`; a pasta `stubs/data/` é ignorada pelo git).

## Rotas

| Rota | Comportamento |
| --- | --- |
| `POST /llm/api/v1/chat/completions` | Resposta no contrato do roteador (`contracts/llm-router.snapshot.yaml`), texto pt-BR determinístico. 400 sem `prompt`. |
| `POST /discord/webhook[?wait=true]` | Valida limites (content ≤ 2000, ≤ 10 embeds, title ≤ 256, description ≤ 4096, total ≤ 6000). 204, ou 200 com mensagem fake se `wait=true`; 400 se violar. |
| `POST /linkedin/rest/posts` | Exige `Authorization: Bearer <qualquer>` (401), `LinkedIn-Version: YYYYMM`, `X-Restli-Protocol-Version: 2.0.0` e corpo com `author`, `commentary`, `visibility`, `distribution`, `lifecycleState: "PUBLISHED"` (422). 201 com `x-restli-id: urn:li:share:stub-<n>`. |
| `GET /github/repos/{owner}/{repo}/commits?since=`, `/pulls?state=closed`, `/releases` | Fixtures de `fixtures/github.json`, com datas relativas a agora (o digest semanal sempre tem dados). |
| `GET\|POST /langsmith/api/v1/runs/stats` | `{ run_count, error_rate, latency_p95_ms, total_cost }` (`fixtures/langsmith.json`). O formato real do LangSmith deve ser confirmado na integração. |
| `GET /healthz` | `{ "status": "ok" }` |
| `GET /__calls`, `DELETE /__calls` | Lista ou limpa as chamadas gravadas. |

## Inspecionar as chamadas

```bash
curl -s http://127.0.0.1:8099/__calls | jq '.calls[] | {at, method, path}'
curl -s -X DELETE http://127.0.0.1:8099/__calls
```

O `POST /discord/webhook` aceita `allowed_mentions` ausente, mas responde 400 se vier diferente de `{ "parse": [] }` (os workflows sempre enviam sem menções).

Guarda as últimas 1000 chamadas (FIFO) com `at`, `method`, `path`, `headersRedacted` e `body`. `Authorization` e demais cabeçalhos sensíveis aparecem como `[REDACTED]`, assim como `token=`, `api_key=` etc. na query e dentro de textos do corpo (por exemplo, links de aprovação do embed). `/healthz` e `/__calls` não são gravados.

## Testes

```bash
docker run --rm -m 1500m -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/w -w /w/stubs node:22-alpine \
  sh -c "npm ci && npm run lint && npm run typecheck && npm run test:coverage"
```

Cobertura mínima de 90% (linhas, ramos e funções) é exigida pelo `test:coverage`.
