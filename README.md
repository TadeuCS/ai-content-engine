# ai-content-engine

![cobertura workflows](https://img.shields.io/badge/coverage%20workflows-96.8%25-brightgreen)
![cobertura renderer](https://img.shields.io/badge/coverage%20renderer-99.05%25-brightgreen)
![cobertura stubs](https://img.shields.io/badge/coverage%20stubs-98.06%25-brightgreen)
![testes](https://img.shields.io/badge/tests-227%20passing-brightgreen)
![node](https://img.shields.io/badge/node-22.22.2-339933)

> Badges estáticos, atualizados manualmente a partir da última medição local em 2026-12-17 (base `3580ff9`).
> Cobertura de linhas; testes = 106 (workflows N8N) + 50 (renderer) + 71 (stubs). Para reproduzir, rode os
> comandos de "Testes" abaixo (`npm run test:coverage` em cada pacote). O CI publica a mesma tabela no Step Summary.

Projeto 5 do portfólio. Motor de conteúdo em N8N self-hosted (queue mode) que transforma eventos
do GitHub e métricas semanais em rascunhos de post pt-BR com imagem (diagrama Mermaid via Kroki
ou card SVG), envia o preview ao Discord para aprovação humana e só então "publica" no LinkedIn.

> **Nunca publica por padrão.** `LINKEDIN_DRY_RUN=true` e todas as integrações apontam para
> stubs internos. Este repositório nunca fala com o LinkedIn nem com um Discord reais.

Especificação: [`docs/specs/content-engine.md`](docs/specs/content-engine.md). Contratos (fonte da
verdade): [`contracts/`](contracts/). Decisões: [`docs/adr/`](docs/adr/). Aprovação pelo celular:
[`docs/runbook-aprovacao.md`](docs/runbook-aprovacao.md).

## Arquitetura

```mermaid
flowchart LR
  GH[GitHub webhook] --> N8N[n8n main]
  CRON[Schedule semanal] --> N8N
  N8N <--> R[(Redis)]
  N8N <--> PG[(Postgres)]
  R --> W[n8n worker]
  W --> LLM[LLM: stub ou roteador do Projeto 2]
  W --> RND[renderer] --> K[kroki + kroki-mermaid]
  W --> DC[Discord: preview]
  DC -->|link assinado HMAC| N8N
  W -->|dry-run| LOG[log sem rede]
  W -.->|só com dryRun=false| LI[LinkedIn]
```

## Estrutura

| Pasta | Conteúdo |
| --- | --- |
| `workflows/` | Exports N8N (`github-event-to-post`, `weekly-metrics-digest`) |
| `renderer/` | Serviço HTTP: extrai Mermaid, renderiza via Kroki, gera card SVG (porta 8088) |
| `stubs/` | Servidor fake de LinkedIn, Discord, LLM, GitHub e LangSmith (porta 8099) |
| `scripts/` | `import-workflows.sh`, `export-workflows.sh`, `smoke.sh`, `test-infra.sh` |
| `tests/` | `workflows/` (lógica dos nós em `vm`) e `infra/` (compose, env, Dockerfiles) |

O `sonar-project.properties` lê a cobertura `renderer/coverage/lcov.info` e `stubs/coverage/lcov.info`, gerada por `npm run test:coverage` em cada pacote. Em `tests/workflows`, a cobertura de `harness.mjs` e dos trechos `jsCode` dos nós Code é medida por V8 precise coverage (`coverage.mjs`, relatório "cobertura total (harness + nós Code)", mínimo 90%); o relatório nativo do `node --test` só mostra `graph.mjs` porque o harness já ocupa a sessão do inspector.

O workflow `.github/workflows/ci-cd.yml` roda lint, typecheck, testes e cobertura (mínimo 90%) por pacote, publica a tabela no Step Summary (`scripts/ci-summary.mjs`) e anexa os relatórios como artifact.

## Como rodar os testes (somente via Docker one-shot)

Use sempre `-m 1500m` e um container por vez; confira `free -h` antes.

```bash
docker run --rm -m 1500m -v "$PWD:/w:ro" -w /w/tests/workflows node:22.22.2-alpine npm run test:coverage
docker run --rm -m 1500m -u "$(id -u):$(id -g)" -e HOME=/tmp -e npm_config_cache=/tmp/npm \
  -v "$PWD:/w" -w /w/renderer node:22.22.2-alpine sh -c "npm ci && npm run lint && npm run typecheck && npm run test:coverage"
# idem para stubs/
bash scripts/test-infra.sh          # compose config --format json + tests/infra (sem `compose up`)
bash scripts/test/test_scripts.sh   # import/export/smoke com docker e curl falsos
docker compose --profile render --env-file .env.example config -q
```

## Subir o ambiente (manual)

```bash
cp .env.example .env     # valores de desenvolvimento; troque os segredos
docker compose up -d                       # n8n, worker, postgres, redis, renderer, stubs
docker compose --profile render up -d      # inclui kroki + kroki-mermaid (Chromium, pesado)
bash scripts/import-workflows.sh           # importa inativos; ative na UI
bash scripts/smoke.sh                      # healthz, webhook assinado, sem chamada ao LinkedIn
```

A UI do N8N fica em `http://127.0.0.1:5678` (porta só em loopback). Renderer e stubs não publicam
porta no host.

## Profiles e serviços

| Serviço | Profile | Limite de memória |
| --- | --- | --- |
| n8n / n8n-worker | padrão | 768m / 512m |
| postgres / redis | padrão | 256m / 128m |
| renderer / stubs | padrão | 128m / 96m |
| kroki / kroki-mermaid | `render` | 384m / 512m |

## Variáveis

Todas estão em [`.env.example`](.env.example) (contrato C1). Obrigatórias, sem default:
`N8N_ENCRYPTION_KEY`, `POSTGRES_PASSWORD`, `GITHUB_WEBHOOK_SECRET`, `APPROVAL_HMAC_SECRET`.
`LANGSMITH_API_KEY` vazio faz o digest semanal pular o LangSmith.

O ambiente do `n8n` (main) e o do `n8n-worker` são distintos (ADR 0002): só o worker, onde os nós Code rodam em queue mode, recebe as variáveis dos workflows (inclusive `GITHUB_WEBHOOK_SECRET` e `APPROVAL_HMAC_SECRET`).

`.gitleaks.toml` libera apenas dois valores sintéticos exatos dos testes de redação (por regex, não por arquivo); outro segredo falso nesses mesmos arquivos é detectado.

## Ligar a publicação real (passos manuais, fora do repositório)

1. Crie o app e o token do LinkedIn; confirme na documentação oficial o endpoint `/rest/posts` e o
   cabeçalho `LinkedIn-Version` (o stub pode divergir).
2. Crie um webhook de Discord de um canal privado.
3. No `.env` local (nunca commitado) troque `LINKEDIN_API_BASE_URL`, `LINKEDIN_ACCESS_TOKEN`,
   `LINKEDIN_AUTHOR_URN` e `DISCORD_WEBHOOK_URL`.
4. Só então defina `LINKEDIN_DRY_RUN=false`. O post sai apenas após aprovação com token válido,
   somente texto e link (imagem e carrossel são backlog).

## Limites conhecidos

Imagens `redis`, `kroki` e `kroki-mermaid` não tiveram a tag confirmada com `docker manifest
inspect` (limite de pulls do Docker Hub, 429). Confirme antes do primeiro `up`.
