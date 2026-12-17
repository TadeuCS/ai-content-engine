# ai-content-engine

![CI](https://github.com/TadeuCS/ai-content-engine/actions/workflows/ci-cd.yml/badge.svg?branch=main)

Motor de conteúdo em N8N self-hosted que transforma eventos do GitHub e métricas semanais em rascunhos de post pt-BR com imagem, passa por aprovação humana no Discord e só então "publica" no LinkedIn, em dry-run por padrão.

![cobertura workflows](https://img.shields.io/badge/coverage%20workflows-96.8%25-brightgreen)
![cobertura renderer](https://img.shields.io/badge/coverage%20renderer-99.05%25-brightgreen)
![cobertura stubs](https://img.shields.io/badge/coverage%20stubs-98.06%25-brightgreen)
![testes](https://img.shields.io/badge/tests-227%20passing-brightgreen)
![node](https://img.shields.io/badge/node-22.22.2-339933)

> Badges estáticos, atualizados manualmente a partir da última medição local em 2026-12-17 (antes da reescrita do histórico; o SHA original não existe mais).
> Cobertura de linhas; testes = 106 (workflows N8N) + 50 (renderer) + 71 (stubs). Para reproduzir, rode os
> comandos de "Testes" abaixo (`npm run test:coverage` em cada pacote). O CI publica a mesma tabela no Step Summary.

Projeto 5 do portfólio, por Tadeu Sousa.

> **Nunca publica por padrão.** `LINKEDIN_DRY_RUN=true` e todas as integrações apontam para
> stubs internos. Este repositório nunca fala com o LinkedIn nem com um Discord reais.

## Em 30 segundos

- **Problema:** divulgar decisões técnicas (ADRs, PRs, releases) dá trabalho e, se automatizado sem controle, arrisca publicar algo errado.
- **Solução:** workflows N8N em queue mode recebem o evento, geram o rascunho via LLM, renderizam um diagrama Mermaid ou card SVG e enviam o preview ao Discord. Nada sai sem um clique de aprovação.
- **Diferencial técnico:** aprovação por link assinado (HMAC) preso à execução, à decisão, à revisão e ao corpo do rascunho; o caminho até o LinkedIn é protegido por teste de grafo com mutações.
- **O que foi medido:** 227 testes e cobertura de 96,8% / 99,05% / 98,06% (workflows, renderer, stubs), medidos localmente em 2026-12-17.
- **Honestidade:** nada foi implantado nem publicado; o CI do GitHub está verde na `main`, mas não há deploy nem publicação reais (veja "Estado e limitações").

## Destaques de engenharia

| Destaque | Onde está |
| --- | --- |
| **Contract-first:** contratos C1 a C5 (variáveis, `PostDraft`, API do renderer, API dos stubs, regras dos workflows) definidos antes do código; JSON Schemas versionados | [`docs/specs/content-engine.md`](docs/specs/content-engine.md), [`contracts/`](contracts/) |
| **Aprovação humana por HMAC + nó Wait:** token amarrado a execução, decisão, revisão e SHA-256 do corpo (sem replay entre revisões), validação em tempo constante, expiração de 48 h, no máximo 2 revisões | [ADR 0003](docs/adr/0003-aprovacao-por-links-hmac-e-wait.md) |
| **Dry-run e stubs como padrão:** erro de configuração não publica no LinkedIn nem posta em Discord real | [ADR 0006](docs/adr/0006-dry-run-e-stubs-como-padrao.md) |
| **Teste de segurança do grafo com mutações:** o LinkedIn só é alcançável passando por `Verify approval token` e pelo ramo `false` de `Dry run?`; o teste também prova que detecta a mutação que liga o trigger (ou o ramo dry-run) direto à publicação | [`tests/workflows/security-graph.test.mjs`](tests/workflows/security-graph.test.mjs) |
| **Isolamento de ambiente:** segredos dos workflows só no worker (onde os nós Code rodam), nunca no main; rede `internal` e porta só em loopback | [ADR 0002](docs/adr/0002-env-no-lugar-de-credentials.md), [`docker-compose.yml`](docker-compose.yml), [`tests/infra/compose.test.mjs`](tests/infra/compose.test.mjs) |
| **Mitigação de injeção de menções:** `allowed_mentions: { parse: [] }` e texto do LLM só em embed, nunca em `content` | [ADR 0003](docs/adr/0003-aprovacao-por-links-hmac-e-wait.md) |
| **Diagramas sem terceiros:** Kroki self-hosted, para não enviar o conteúdo dos ADRs a serviços públicos | [ADR 0004](docs/adr/0004-kroki-self-hosted.md) |
| **Cobertura dos nós Code do N8N:** V8 precise coverage do harness e dos trechos `jsCode` (mínimo 90%) | [`tests/workflows/coverage.mjs`](tests/workflows/coverage.mjs) |
| **Gates de CI:** lint, typecheck, testes e cobertura mínima de 90% por pacote; tabela no Step Summary; actions fixadas por SHA | [`.github/workflows/ci-cd.yml`](.github/workflows/ci-cd.yml), [`scripts/ci-summary.mjs`](scripts/ci-summary.mjs) |

Decisões complementares: [ADR 0001](docs/adr/0001-n8n-queue-mode.md) (queue mode) e [ADR 0005](docs/adr/0005-llm-via-roteador-do-projeto-2.md) (LLM via roteador do Projeto 2, stub por padrão).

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

O n8n (main) recebe webhooks e a UI; o worker executa a fila (Redis) com persistência em Postgres. O fluxo: assinatura HMAC do GitHub, filtro e dedupe, resposta 202 imediata, LLM, rascunho (`PostDraft`), imagem opcional, preview no Discord, espera pela aprovação, token válido e, por fim, log (dry-run) ou publicação. Detalhes em [`ARCHITECTURE.md`](ARCHITECTURE.md).

## Stack

| Camada | Tecnologia |
| --- | --- |
| Orquestração | N8N self-hosted, queue mode (main + worker) |
| Fila e estado | Redis, Postgres |
| Renderer e stubs | Node 22 + TypeScript estrito, `node:http` (sem framework) |
| Diagramas | Mermaid via Kroki + kroki-mermaid (profile `render`) |
| Testes | `node:test`, V8 coverage |
| Infra | Docker Compose, scripts shell, CI no GitHub Actions |

## Como rodar

### Testes (somente via Docker one-shot)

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

### Subir o ambiente (manual)

```bash
cp .env.example .env     # valores de desenvolvimento; troque os segredos
docker compose up -d                       # n8n, worker, postgres, redis, renderer, stubs
docker compose --profile render up -d      # inclui kroki + kroki-mermaid (Chromium, pesado)
bash scripts/import-workflows.sh           # importa inativos; ative na UI
bash scripts/smoke.sh                      # healthz, webhook assinado, sem chamada ao LinkedIn
```

A UI do N8N fica em `http://127.0.0.1:5678` (porta só em loopback). Renderer e stubs não publicam
porta no host. Aprovação pelo celular: [`docs/runbook-aprovacao.md`](docs/runbook-aprovacao.md).

## Qualidade e evidências

- Medição local em 2026-12-17 (antes da reescrita do histórico; o SHA original não existe mais): 106 testes nos workflows N8N, 50 no renderer e 71 nos stubs (227 no total); cobertura de linhas de 96,8% (workflows), 99,05% (renderer) e 98,06% (stubs). Reproduza com os comandos de "Testes".
- Os badges são estáticos e foram atualizados manualmente; o CI publica a mesma tabela no Step Summary (`scripts/ci-summary.mjs`).
- Em `tests/workflows`, a cobertura de `harness.mjs` e dos trechos `jsCode` dos nós Code é medida por V8 precise coverage (`coverage.mjs`, relatório "cobertura total (harness + nós Code)", mínimo 90%); o relatório nativo do `node --test` só mostra `graph.mjs` porque o harness já ocupa a sessão do inspector.
- O `sonar-project.properties` lê a cobertura `renderer/coverage/lcov.info` e `stubs/coverage/lcov.info`, gerada por `npm run test:coverage` em cada pacote.
- O workflow `.github/workflows/ci-cd.yml` roda lint, typecheck, testes e cobertura (mínimo 90%) por pacote, publica a tabela no Step Summary e anexa os relatórios como artifact.
- `.gitleaks.toml` libera apenas dois valores sintéticos exatos dos testes de redação (por regex, não por arquivo); outro segredo falso nesses mesmos arquivos é detectado.

## Estado e limitações

- Nada foi implantado nem publicado de fato: todas as integrações (LinkedIn, Discord, LLM, GitHub, LangSmith) rodam contra stubs internos.
- CI executado no GitHub Actions: `ci-cd` verde na `main` em 2026-12-17, commit `2dc8d70`, com os jobs Testes de infraestrutura, SAST e segredos, Lint, tipos e testes (renderer), Lint, tipos e testes (stubs) e Testes dos workflows N8N. Os números dos badges seguem sendo a medição local.
- Imagem e carrossel na publicação real são backlog; o post sai somente com texto e link.
- Imagens `redis`, `kroki` e `kroki-mermaid` não tiveram a tag confirmada com `docker manifest inspect` (limite de pulls do Docker Hub, 429). Confirme antes do primeiro `up`.
- Os exports dos workflows ficam inativos; ative-os na UI após importar.

### Ligar a publicação real (passos manuais, fora do repositório)

1. Crie o app e o token do LinkedIn; confirme na documentação oficial o endpoint `/rest/posts` e o
   cabeçalho `LinkedIn-Version` (o stub pode divergir).
2. Crie um webhook de Discord de um canal privado.
3. No `.env` local (nunca commitado) troque `LINKEDIN_API_BASE_URL`, `LINKEDIN_ACCESS_TOKEN`,
   `LINKEDIN_AUTHOR_URN` e `DISCORD_WEBHOOK_URL`.
4. Só então defina `LINKEDIN_DRY_RUN=false`. O post sai apenas após aprovação com token válido,
   somente texto e link (imagem e carrossel são backlog).

## Estrutura

| Pasta | Conteúdo |
| --- | --- |
| `workflows/` | Exports N8N (`github-event-to-post`, `weekly-metrics-digest`) |
| `renderer/` | Serviço HTTP: extrai Mermaid, renderiza via Kroki, gera card SVG (porta 8088) |
| `stubs/` | Servidor fake de LinkedIn, Discord, LLM, GitHub e LangSmith (porta 8099) |
| `scripts/` | `import-workflows.sh`, `export-workflows.sh`, `smoke.sh`, `test-infra.sh` |
| `tests/` | `workflows/` (lógica dos nós em `vm`) e `infra/` (compose, env, Dockerfiles) |
| `contracts/` | JSON Schemas e snapshot do roteador (fonte da verdade) |
| `docs/` | Especificação, ADRs 0001 a 0006 e runbook de aprovação |

### Profiles, serviços e variáveis

| Serviço | Profile | Limite de memória |
| --- | --- | --- |
| n8n / n8n-worker | padrão | 768m / 512m |
| postgres / redis | padrão | 256m / 128m |
| renderer / stubs | padrão | 128m / 96m |
| kroki / kroki-mermaid | `render` | 384m / 512m |

Todas as variáveis estão em [`.env.example`](.env.example) (contrato C1). Obrigatórias, sem default:
`N8N_ENCRYPTION_KEY`, `POSTGRES_PASSWORD`, `GITHUB_WEBHOOK_SECRET`, `APPROVAL_HMAC_SECRET`.
`LANGSMITH_API_KEY` vazio faz o digest semanal pular o LangSmith.

O ambiente do `n8n` (main) e o do `n8n-worker` são distintos (ADR 0002): só o worker, onde os nós Code rodam em queue mode, recebe as variáveis dos workflows (inclusive `GITHUB_WEBHOOK_SECRET` e `APPROVAL_HMAC_SECRET`).

Especificação: [`docs/specs/content-engine.md`](docs/specs/content-engine.md). Decisões: [`docs/adr/`](docs/adr/).
