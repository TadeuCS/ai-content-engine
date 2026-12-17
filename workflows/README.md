# Workflows N8N

Exports importáveis (`active: false`, fuso `America/Sao_Paulo`, `executionOrder: v1`, sem bloco `credentials`):

- `github-event-to-post.json`: evento do GitHub (push, PR mesclado, release) vira rascunho de post pt-BR, preview no Discord, aprovação humana e "publicação" no LinkedIn.
- `weekly-metrics-digest.json`: toda segunda 09:00 (`America/Sao_Paulo`), métricas da semana (GitHub + LangSmith opcional) viram card SVG, rascunho e o mesmo fluxo de aprovação.

Validado com o import efêmero do `n8nio/n8n:1.100.1` (`import:workflow`), sem subir o compose.

## Mapa dos nós

```mermaid
flowchart TD
  W[GitHub webhook] --> V[Verify signature]
  V -->|valida| F[Filter event]
  V -->|inválida| R401[Respond 401]
  F -->|aceito| R202[Respond 202] --> RD[Redact] --> P[Prepare prompt] --> L[Draft with LLM] --> B[Build draft]
  F -->|ignorado ou duplicado| R204[Respond 204]
  B -->|Mermaid no texto| X[Extract diagrams] --> D[Render diagram] --> BP[Build preview]
  B -->|sem Mermaid| BP
  BP --> DP[Discord preview] --> A[Await approval 48 h] --> T[Verify approval token]
  T -->|aprovar| DR{Dry run?}
  T -->|revisar, até 2x| P
  T -->|descartar, token inválido ou expirado| FIM[Fim]
  DR -->|true, padrão| LOG[Log dry run] --> C[Discord confirmation]
  DR -->|false explícito| LI[Publish to LinkedIn] --> C
```

O digest semanal troca o início (`Every Monday 09:00` → `List repos` → 3 chamadas à API do GitHub → `Merge GitHub data` → LangSmith opcional → `Aggregate metrics` → `Render metrics card`) e reaproveita o mesmo trecho de aprovação e publicação.

## Como importar

```bash
docker compose exec n8n n8n import:workflow --separate --input=/workflows
```

Os scripts `scripts/import-workflows.sh` e `scripts/export-workflows.sh` (sub-fase 5b-4) encapsulam isso. Depois do import, os workflows continuam inativos: ative-os na UI quando o ambiente estiver de pé.

## Variáveis de ambiente (C1)

Os workflows leem tudo de `$env` (sem `credentials`; ver ADR 0002): `GITHUB_WEBHOOK_SECRET`, `APPROVAL_HMAC_SECRET`, `LLM_BASE_URL`, `LLM_TASK_TYPE`, `RENDERER_URL`, `DISCORD_WEBHOOK_URL`, `LINKEDIN_API_BASE_URL`, `LINKEDIN_AUTHOR_URN`, `LINKEDIN_ACCESS_TOKEN`, `LINKEDIN_DRY_RUN`, `GITHUB_API_BASE_URL`, `GITHUB_TOKEN`, `GITHUB_DIGEST_REPOS`, `LANGSMITH_API_BASE_URL`, `LANGSMITH_API_KEY`, `PUBLIC_BASE_URL`. Os defaults apontam para os stubs (`http://stubs:8099/...`) e ficam no `.env.example`. Os nós Code usam `require('crypto')`, o que exige `NODE_FUNCTION_ALLOW_BUILTIN=crypto` e `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` no worker (o main não recebe variáveis dos workflows; ver ADR 0002).

## Por que nunca publica por padrão

- `dryRun` do rascunho é `$env.LINKEDIN_DRY_RUN !== 'false'`: só o texto exato `false` liga a publicação.
- O nó `Dry run?` só envia ao ramo de publicação quando `draft.dryRun === false`; qualquer outro valor cai no `Log dry run`, que não faz chamada de rede.
- Todo caminho até `Publish to LinkedIn` passa por `Verify approval token` (HMAC-SHA256 de `executionId:decisão:revisão:SHA-256(corpo)`, recalculado contra o rascunho atual, comparação em tempo constante, expiração de 48 h) e pelo ramo false de `Dry run?`. `tests/workflows/security-graph.test.mjs` prova isso e falha se alguém religar o grafo (há mutações no próprio teste).
- Nenhum host real de LinkedIn ou webhook real de Discord aparece nos JSON; as URLs vêm de `$env`.

## Limites conhecidos

- O post sai só com texto e link; a imagem (diagrama PNG ou card SVG) vai anexada ao preview do Discord. Card SVG é anexado como arquivo, pois o Discord não exibe SVG inline.
- O formato de resposta de estatísticas do LangSmith (`run_count`, `error_rate`, `latency_p95_ms`, `total_cost`) segue o stub e deve ser confirmado contra a API real.
- Eventos `push` não trazem o conteúdo dos arquivos: o diagrama Mermaid só é renderizado quando aparece no corpo do PR, da release ou nas mensagens de commit. Buscar o ADR via API fica no backlog.
- O anexo multipart do Discord e o recebimento do binário do corpo cru foram validados apenas por teste em `vm` e import; não houve execução real no n8n.

## Testes

```bash
docker run --rm -m 1500m -u "$(id -u):$(id -g)" -v "$PWD":/w -w /w node:22-alpine \
  node --test "tests/workflows/*.test.mjs"
```

O `jsCode` de cada nó Code é extraído do JSON e executado em `node:vm` por `tests/workflows/harness.mjs`; o último teste exige cobertura mínima de 90% do harness e dos trechos Code.
