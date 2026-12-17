# renderer

Serviço HTTP leve (Node 22 + TypeScript estrito, `node:http`, sem framework) que:

- extrai blocos Mermaid de Markdown;
- renderiza diagramas via Kroki (`POST {KROKI_URL}/mermaid/{format}`), com tema escuro (`#0F172A`/`#38BDF8`) por diretiva `%%{init: ...}%%`;
- gera o card SVG 1200x627 do resumo semanal de métricas (texto escapado, sem fonte nem recurso remoto).

Contrato: `../contracts/renderer-api.schema.json` (C3). Erros: `{ "error": string, "code": string }`.

## Configuração

| Variável    | Padrão             | Descrição                                           |
| ----------- | ------------------ | --------------------------------------------------- |
| `PORT`      | `8088`             | Porta HTTP                                          |
| `HOST`      | `127.0.0.1`        | Bind (no compose, `0.0.0.0` só na rede interna)     |
| `KROKI_URL` | `http://kroki:8000` | Base do Kroki; só vem do ambiente, nunca da requisição |

## Endpoints

```bash
# Extrair blocos Mermaid
curl -s localhost:8088/extract -H 'content-type: application/json' \
  -d '{"markdown":"```mermaid\ngraph TD; A-->B\n```"}'
# {"blocks":["graph TD; A-->B"]}

# Renderizar (svg padrão; png opcional; theme dark|default)
curl -s localhost:8088/render -H 'content-type: application/json' \
  -d '{"source":"graph TD; A-->B","format":"svg","theme":"dark"}' -o diagrama.svg

# Card de métricas
curl -s localhost:8088/cards/metrics -H 'content-type: application/json' -d '{
  "weekStart":"2026-12-07","weekEnd":"2026-12-13",
  "github":{"commits":42,"pullRequestsMerged":7,"releases":1,
            "topRepositories":[{"name":"owner/repo","commits":30}]},
  "langsmith":null}' -o card.svg

curl -s localhost:8088/healthz   # {"status":"ok"}
```

Códigos: `400 INVALID_REQUEST` | `UNSUPPORTED_FORMAT`, `413 TOO_LARGE` (corpo > 256 KB, markdown > 200 KB, source > 20000), `502 RENDER_BACKEND_FAILED` (Kroki com erro, timeout ou resposta > 5 MB). Só `application/json`; nenhuma resposta de erro expõe stack.

## Desenvolvimento (somente via Docker one-shot)

```bash
docker run --rm -m 1500m -u "$(id -u):$(id -g)" -e HOME=/tmp -e npm_config_cache=/npm \
  -v <cache-npm>:/npm -v <worktree>:/w -w /w/renderer node:22-alpine \
  sh -c "npm ci && npm run lint && npm run typecheck && npm run test:coverage && npm run build"
```

Os testes usam `node:test` com type stripping nativo e um Kroki fake (`fetch` injetável); cobertura mínima de 90% é exigida pelo `test:coverage`.
