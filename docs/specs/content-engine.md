# Fase 5b — Projeto 5 `ai-content-engine` (spec compartilhada)

Repo base (a criar na 5b-0, só local): /home/tadeu-sousa/Projects/portfolio-repos/ai-content-engine (main).
Leia antes: /home/tadeu-sousa/Projects/portfolio/03-fluxo-conteudo-automacao.md (arquitetura N8N, compose base, prompt do copywriter, aprovação no Discord, calendário) e a seção Projeto 5 de /home/tadeu-sousa/Projects/portfolio/01-roadmap-portfolio-github.md.
Convenções a reaproveitar (somente leitura):
- Contrato do roteador LLM (Projeto 2): /home/tadeu-sousa/Projects/portfolio-repos/_worktrees/router-integration/backend/openapi.yaml (`POST /api/v1/chat/completions`, `{ prompt, taskType }` → `content`).
- Compose endurecido, `scripts/smoke.sh` + `scripts/test/`, ADRs, CI dual: /home/tadeu-sousa/Projects/portfolio-repos/_worktrees/router-integration.
- Estado geral e regras: /home/tadeu-sousa/Projects/portfolio/CHECKPOINT.md.

## Objetivo
Motor de conteúdo 100% N8N self-hosted em queue mode que transforma eventos do GitHub e métricas semanais em rascunhos de post pt-BR com imagem (diagrama Mermaid via Kroki ou card SVG), envia preview ao Discord para aprovação humana e só então "publica" no LinkedIn — neste repositório SEMPRE contra stub/dry-run.

## Escopo
- `workflows/github-event-to-post.json` e `workflows/weekly-metrics-digest.json` (exports N8N importáveis), com a lógica dos nós Code testada fora do N8N.
- `renderer/`: serviço HTTP leve que extrai blocos Mermaid de Markdown, renderiza via Kroki e gera card SVG de métricas.
- `stubs/`: servidor fake único para LinkedIn, Discord, LLM (contrato do Projeto 2), GitHub e LangSmith, que grava as chamadas para inspeção.
- Infra/docs: `docker-compose.yml` (n8n main + n8n-worker em queue mode, redis, postgres, kroki + kroki-mermaid, renderer, stubs), `.env.example`, scripts de import/export, CI dual, ADRs, README, `.devcontainer/`, `sonar-project.properties`, `.gitguardian.yaml`.

## Fora de escopo
- Publicar de verdade no LinkedIn ou postar em Discord real; credenciais reais; app OAuth do LinkedIn.
- Upload de imagem e carrossel (documento PDF) no LinkedIn: o post sai só com texto + link; a imagem vai no preview do Discord (backlog documentado).
- Bot Discord com botões/reações (exige aplicação + gateway): aprovação por links no embed (D3).
- Geração de capa via Gemini/Nano Banana (camada 2 do doc 03): backlog.
- Subir o ambiente (`compose up`) e e2e real no N8N.

## Restrições de ambiente (valem para TODAS as sub-fases)
- Host com ~800 MB de RAM livre e swap cheia. Antes de cada comando Docker, `free -h`; se `disponível` < 1,2 GB, não rode passo pesado (build, semgrep, import no n8n) e registre "não verificado por memória".
- Proibido `docker compose up`/`start`/`run`. Compose só com `docker compose ... config -q`.
- Node/Python SOMENTE via Docker one-shot `--rm -m 1500m`, um container por vez. Nada de `node`/`npm`/`python` no host.
- NUNCA publicar: nenhuma URL `api.linkedin.com` ou `discord.com/api/webhooks/<id>/<token>` real em workflow, compose ou `.env.example`; dry-run ligado por padrão em todo lugar; nenhum push; nenhum segredo real (só placeholders `change-me-dev-only`).
- Nunca edite o checkout principal: `cd` no worktree e confirme `git branch --show-current` antes de editar.
- Código, nomes, commits e branches en-US; docs e texto dos posts pt-BR; `describe`/`it` em pt-BR, nomes de função en-US (BDD).
- TDD: teste primeiro, RED mostrado, depois GREEN. Commits pequenos (Conventional Commits). Cada commit termina com:
  Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01GBs84iGjUCMzbYWousMDoV
- Cobertura ≥ 90% do código novo (c8/`node --test --experimental-test-coverage` ou vitest), número no relatório.
- O CONTRATO é a fonte da verdade (lição das Fases 3 e 4): arquivos em `contracts/` vêm da 5b-0 e não são editados nas sub-fases.
- Relatório final curto em pt-BR: o que mudou, SHAs, RED/GREEN, cobertura, ferramentas rodadas, decisões, riscos, o que NÃO verificou.

### Comandos Docker one-shot (padrão)
```bash
SP=/tmp/claude-1000/s/329059918684/scratchpad
docker run --rm -m 1500m -u "$(id -u):$(id -g)" -e HOME=/tmp -e npm_config_cache=/npm \
  -v $SP/npm:/npm -v <worktree>:/w -w /w/<pasta> node:22-alpine sh -c "npm ci && npm run lint && npm run test:coverage"
docker compose -f <worktree>/docker-compose.yml --env-file <worktree>/.env.example config -q
# Opcional, só com memória: prova de import real dos workflows num n8n efêmero (SQLite, sem compose)
docker run --rm -m 1500m -v <worktree>/workflows:/wf:ro n8nio/n8n:<tag-pinada> import:workflow --separate --input=/wf
# demais: rhysd/actionlint · ghcr.io/zizmorcore/zizmor · hadolint/hadolint · koalaman/shellcheck:stable
#         mikefarah/yq · zricethezav/gitleaks (--no-git --redact) · semgrep/semgrep (p/javascript p/secrets p/github-actions --error)
#         ghcr.io/google/osv-scanner (lockfiles)
```
Pinar imagens por tag existente (`docker manifest inspect`, sem pull), inclusive `n8nio/n8n` (o doc 03 usa `:latest`; trocar).

## Estrutura e worktrees
| Sub-fase | Worktree (`/home/tadeu-sousa/Projects/portfolio-repos/_worktrees/…`) | Branch | Pasta(s) exclusivas |
| --- | --- | --- | --- |
| 5b-0 | checkout principal do repo novo (coordenador/Haiku) | `main` | esqueleto + `contracts/` |
| 5b-1 | `content-5b1-workflows` | `feat/phase-5b1-n8n-workflows` | `workflows/`, `tests/workflows/` |
| 5b-2 | `content-5b2-renderer` | `feat/phase-5b2-diagram-renderer` | `renderer/` |
| 5b-3 | `content-5b3-stubs` | `feat/phase-5b3-integration-stubs` | `stubs/` |
| 5b-4 | `content-5b4-infra-docs` | `feat/phase-5b4-infra-docs` | raiz, `scripts/`, `docs/`, `.github/`, `.gitlab-ci.yml`, `.devcontainer/`, e APENAS `renderer/Dockerfile`, `stubs/Dockerfile` (+ `.dockerignore`) |
| 5b-I | `content-integration` | `integration/phase-5b` | merges + ajustes de borda |

5b-1 a 5b-4 rodam em paralelo depois da 5b-0.

## 5b-0 — Bootstrap (coordenador; Haiku basta)
1. `git init -b main` em `portfolio-repos/ai-content-engine`, identidade local `TadeuCS`.
2. Commit inicial: `README.md` stub, `.gitignore` (node_modules, coverage, .env, `stubs/data/`), `.gitguardian.yaml`, `sonar-project.properties` (`TadeuCS_ai-content-engine`), `docs/adr/_template-adr.md`, `docs/specs/content-engine.md` (cópia desta spec) e `contracts/` com JSON Schemas (draft 2020-12) de C2–C4 e `contracts/llm-router.snapshot.yaml` (cópia do `backend/openapi.yaml` do Projeto 2).
3. Criar os 5 worktrees da tabela.

## Contratos (fonte da verdade)

### C1 — Variáveis de ambiente lidas pelos workflows (`$env`)
`GITHUB_WEBHOOK_SECRET`, `APPROVAL_HMAC_SECRET`, `LLM_BASE_URL` (default `http://stubs:8099/llm`), `LLM_TASK_TYPE` (default `summarization`), `RENDERER_URL` (default `http://renderer:8088`), `DISCORD_WEBHOOK_URL` (default `http://stubs:8099/discord/webhook`), `LINKEDIN_API_BASE_URL` (default `http://stubs:8099/linkedin`), `LINKEDIN_AUTHOR_URN` (placeholder), `LINKEDIN_ACCESS_TOKEN` (placeholder), `LINKEDIN_DRY_RUN` (default `true`), `GITHUB_API_BASE_URL` (default `http://stubs:8099/github`), `GITHUB_TOKEN` (placeholder), `GITHUB_DIGEST_REPOS` (lista `owner/name` separada por vírgula), `LANGSMITH_API_BASE_URL` (default `http://stubs:8099/langsmith`), `LANGSMITH_API_KEY` (vazio = pula LangSmith), `PUBLIC_BASE_URL` (default `http://127.0.0.1:5678`). Workflows NÃO usam o bloco `credentials` do N8N (D2).

### C2 — `PostDraft` (saída do nó "Build draft", entrada do preview e da publicação)
`{ source: "push"|"pull_request"|"release"|"adr"|"weekly", deliveryId: string|null, repository: string|null, title: string (1–120), body: string (300–3000 chars; alvo 1300–1800), hashtags: string[] (exatamente 4, cada `^#[A-Za-z0-9]+$`), link: string|null (https), imageUrl: string|null, revision: int (0–2), dryRun: boolean }`.

### C3 — Renderer HTTP (`renderer/`, porta 8088, bind configurável)
Erros `{ "error": string, "code": string }`.
- `POST /extract` body `{ markdown: string (≤ 200 KB) }` → `{ blocks: string[] }` (conteúdo de cada bloco ```` ```mermaid ````, na ordem).
- `POST /render` body `{ source: string (1–20000 chars), format?: "svg"|"png" (default "svg"), theme?: "dark"|"default" (default "dark") }` → 200 `image/svg+xml` ou `image/png`. 400 `INVALID_REQUEST`|`TOO_LARGE`|`UNSUPPORTED_FORMAT`; 502 `RENDER_BACKEND_FAILED` (Kroki 4xx/5xx/timeout). Chama `POST {KROKI_URL}/mermaid/{format}` (KROKI_URL só de config, default `http://kroki:8000`), aplica o tema por diretiva `%%{init: ...}%%` com a paleta do doc 03 (`#0F172A`, `#38BDF8`).
- `POST /cards/metrics` body `MetricsDigest` → 200 `image/svg+xml` 1200×627, tema escuro, texto escapado (XML), sem fonte remota.
- `GET /healthz` → `{ status: "ok" }`.
- `MetricsDigest` = `{ weekStart: date, weekEnd: date, github: { commits: int, pullRequestsMerged: int, releases: int, topRepositories: [ { name: string, commits: int } ] (máx 5) }, langsmith: { runs: int, errorRate: number (0..1), p95LatencyMs: number, totalCostUsd: number } | null }`.

### C4 — Stubs (`stubs/`, porta 8099) — formato espelha as APIs reais
- `POST /llm/api/v1/chat/completions` → resposta do contrato do Projeto 2 (`content` em pt-BR determinístico, `traceId`, `tierUsed`, ...).
- `POST /discord/webhook` (aceita `?wait=true`) → valida limites do Discord (content ≤ 2000, ≤ 10 embeds, title ≤ 256, description ≤ 4096, total do embed ≤ 6000) → 204 (ou 200 com mensagem fake se `wait=true`); 400 se violar.
- `POST /linkedin/rest/posts` exige `Authorization: Bearer <qualquer>`, `LinkedIn-Version: YYYYMM`, `X-Restli-Protocol-Version: 2.0.0` e corpo com `author`, `commentary`, `visibility`, `distribution`, `lifecycleState: "PUBLISHED"` → 201 com header `x-restli-id: urn:li:share:stub-<n>`; 401/422 conforme a falta.
- `GET /github/repos/{owner}/{repo}/commits?since=`, `/pulls?state=closed`, `/releases` → fixtures; `GET /langsmith/api/v1/runs/stats`-like → fixture (documentar que o formato real do LangSmith deve ser confirmado na integração).
- `GET /__calls` → `{ calls: [ { at, method, path, headersRedacted, body } ] }` (Authorization sempre `[REDACTED]`); `DELETE /__calls` limpa. `GET /healthz`.

### C5 — Regras dos workflows
`github-event-to-post.json`:
1. Webhook `POST /webhook/github-event` com Raw Body ligado → Code "Verify signature" (HMAC-SHA256 de `X-Hub-Signature-256` sobre o corpo cru, `crypto.timingSafeEqual`; inválida → Respond 401 e fim).
2. Code "Filter event": aceita `push` na branch default com arquivo em `docs/adr/` ou commit `feat:`/`fix:`; `pull_request` `closed` + `merged`; `release` `published`. Demais → Respond 204. Dedupe por `X-GitHub-Delivery` em `$getWorkflowStaticData('global')` (máx 500 ids, FIFO).
3. Respond 202 cedo (não segura o GitHub) e segue.
4. HTTP "Draft with LLM" → `{{$env.LLM_BASE_URL}}/api/v1/chat/completions` com o System Prompt do doc 03 + evento resumido (máx 6000 chars do diff/mensagem; sem segredos — Code "Redact" remove tokens/chaves por regex antes).
5. Code "Build draft" → C2 (`dryRun` = `$env.LINKEDIN_DRY_RUN !== 'false'`), hashtags normalizadas para 4, corta no limite.
6. Se o evento tem Markdown com Mermaid (ADR/README) → renderer `/extract` + `/render`; senão sem imagem.
7. HTTP "Discord preview" → embed com título, corpo, imagem e dois links: `{{$execution.resumeUrl}}?decision=approve&token=…` e `...decision=discard&token=…` e `...decision=revise&note=…&token=…`. `token` = HMAC-SHA256(`APPROVAL_HMAC_SECRET`, `executionId + ':' + decision`).
8. Wait "Await approval" (resume por webhook GET, limite 48 h → descarta). Code "Verify approval token" (tempo constante; inválido → fim sem publicar).
9. `revise` volta ao passo 4 com a nota (máx 2 revisões, depois descarta). `discard` → fim.
10. `approve` → IF "Dry run?" (`dryRun === true`) → ramo true: Code "Log dry run" (sem rede); ramo false: HTTP "Publish to LinkedIn" `POST {{$env.LINKEDIN_API_BASE_URL}}/rest/posts`. Depois, Discord de confirmação.
`weekly-metrics-digest.json`: Schedule (segunda 09:00, `America/Sao_Paulo`) → GitHub API por repo de `GITHUB_DIGEST_REPOS` (últimos 7 dias) → LangSmith só se `LANGSMITH_API_KEY` não vazio → Code "Aggregate metrics" → `MetricsDigest` (C3) → renderer `/cards/metrics` → LLM → "Build draft" (`source: "weekly"`) → mesmo trecho de aprovação e publicação dos passos 7–10.
Ambos: `active: false` no export, `settings.timezone` = `America/Sao_Paulo`, `settings.executionOrder: "v1"`, nenhum bloco `credentials`, `pinData` vazio.

## 5b-1 — Workflows (`workflows/`, `tests/workflows/`; testes Node 22 `node:test`, sem dependências além de dev)
1. Primeiro commit: testes estruturais (RED) para os 2 JSON: JSON válido; `name`, `nodes`, `connections`, `settings`; ids e nomes de nó únicos; toda conexão aponta para nó existente e todo nó não-trigger é alcançável a partir do trigger; tipos de nó só da allowlist (`n8n-nodes-base.webhook`, `.respondToWebhook`, `.code`, `.httpRequest`, `.if`, `.switch`, `.wait`, `.scheduleTrigger`, `.merge`, `.noOp`, `.set`); `typeVersion` numérico; nenhum `credentials`; nenhuma string `api.linkedin.com`, `discord.com/api/webhooks`, `ghp_`, `sk-`, `Bearer ` literal com valor; toda URL de HTTP Request começa com `={{$env.` (C1).
2. Teste de segurança do grafo: TODO caminho do trigger até "Publish to LinkedIn" passa por "Verify approval token" (ramo válido) e pelo ramo false de "Dry run?". Prove com 1 mutação (ligar direto, restaurada) que o teste falha.
3. Lógica dos nós Code: extraia `parameters.jsCode` do JSON e execute em `node:vm` com `$input`, `$json`, `$env`, `$execution`, `$getWorkflowStaticData` fakes (helper `tests/workflows/harness.mjs`). Casos BDD: assinatura válida/inválida/ausente; filtro de cada evento; dedupe; redact; build draft (limites, 4 hashtags, `dryRun` padrão true); token de aprovação válido/adulterado/de outra decisão; limite de revisões; aggregate metrics (semana vazia, LangSmith nulo).
4. Fixtures de payload GitHub em `tests/workflows/fixtures/` (sanitizadas, sem dados reais).
5. `workflows/README.md` (pt-BR): mapa dos nós (Mermaid), como importar, variáveis C1, por que nunca publica por padrão.
Aceite: testes verdes via Docker; cobertura ≥ 90% do `harness` e dos trechos Code executados; import efêmero no n8n pinado (opcional, só com memória) sem erro.

## 5b-2 — Renderer (`renderer/`, Node 22 + TS estrito, `node:http`, sem framework)
1. Primeiro commit: testes de contrato C3 (RED) validando respostas contra `../contracts/*.schema.json`.
2. `extractMermaidBlocks(markdown)` puro (fences com 3+ crases/til, CRLF, bloco não fechado ignorado).
3. `KrokiClient` (fetch injetável, `AbortSignal.timeout`, limite de resposta 5 MB, URL só de config) e `/render` com tema.
4. `renderMetricsCard(digest)` puro → SVG com escape XML (teste com `<script>` e `&` no nome do repo), números formatados pt-BR.
5. Servidor: limite de corpo 256 KB, só `application/json`, erros sem stack, `/healthz`. Testes com servidor em porta 0 e Kroki fake.
6. `renderer/README.md` com exemplos curl.
Aceite: `lint`, `typecheck`, `test:coverage` ≥ 90%; semgrep limpo.

## 5b-3 — Stubs (`stubs/`, Node 22 + TS, `node:http`)
1. Primeiro commit: testes BDD de cada rota C4 (RED), incluindo validações do Discord e cabeçalhos do LinkedIn, e resposta do LLM validada contra `../contracts/llm-router.snapshot.yaml` (required + tipos).
2. Registro de chamadas em memória (máx 1000, FIFO) com `Authorization` e tokens de query redigidos; persistência opcional em `DATA_DIR` (JSONL).
3. Fixtures plausíveis (GitHub, LangSmith) em `stubs/fixtures/`.
4. `stubs/README.md`: deixa explícito que é fake e como inspecionar `/__calls`.
Aceite: `lint`, `typecheck`, `test:coverage` ≥ 90%; bind padrão `127.0.0.1` (compose usa `0.0.0.0` só na rede interna).

## 5b-4 — Infra, CI e docs (raiz, `scripts/`, `docs/`, CI)
1. `docker-compose.yml` a partir do doc 03, corrigido: `n8n` (main, UI/webhooks, porta `127.0.0.1:${N8N_PORT:-5678}`) e `n8n-worker` (`command: worker`) com MESMA config: `DB_TYPE=postgresdb`, `EXECUTIONS_MODE=queue`, `QUEUE_BULL_REDIS_HOST=redis`, `N8N_ENCRYPTION_KEY=${N8N_ENCRYPTION_KEY:?}`, `GENERIC_TIMEZONE=America/Sao_Paulo`, `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` (D2), `NODE_FUNCTION_ALLOW_BUILTIN=crypto`, `N8N_DIAGNOSTICS_ENABLED=false`, `N8N_SECURE_COOKIE` coerente com localhost, `WEBHOOK_URL=${PUBLIC_BASE_URL}`; confirmar nomes das variáveis na doc da versão pinada (ex.: `OFFLOAD_MANUAL_EXECUTIONS_TO_WORKERS`, task runners). `postgres:16-alpine` e `redis:7-alpine` pinados com healthcheck; `kroki` + `kroki-mermaid` (profile `render`), `renderer`, `stubs` (profile padrão, dry-run). Senhas via `${VAR:?}` (sem default real), portas só em `127.0.0.1`, rede interna, `mem_limit` (n8n 768m, worker 512m, postgres 256m, redis 128m, kroki 384m, kroki-mermaid 512m, renderer 128m, stubs 96m), `restart: unless-stopped`, volumes nomeados. `.env.example` completo com C1 e `LINKEDIN_DRY_RUN=true`.
2. `scripts/import-workflows.sh` e `scripts/export-workflows.sh` (`docker compose exec n8n n8n import:workflow --separate --input=/workflows` / export sanitizando `credentials` e `pinData`) com `--dry-run`; `scripts/smoke.sh` (healthz renderer/stubs, `/healthz` do n8n, POST assinado de exemplo no webhook, confere `/__calls` sem chamada ao LinkedIn); testes em `scripts/test/` (padrão do Projeto 2). shellcheck limpo.
3. `.github/workflows/ci-cd.yml` (`permissions: contents: read`, actions pinadas por SHA confirmado com `gh api`, `persist-credentials: false`): testes de `workflows/`, `renderer/`, `stubs/`, `tests/infra`, compose config, gitleaks, semgrep; nenhum job publica. `.gitlab-ci.yml` equivalente (build → test → SAST → imagens renderer/stubs só em tag). actionlint, zizmor, yq.
4. `tests/infra/` (Node `node:test` lendo YAML via dev dep `yaml`): portas em 127.0.0.1, `LINKEDIN_DRY_RUN=true`, nenhum `:latest`, mesmas envs críticas em `n8n` e `n8n-worker`, `N8N_ENCRYPTION_KEY` obrigatório, nenhum host real de LinkedIn/Discord.
5. Docs pt-BR: README raiz (visão, Mermaid do doc 03 adaptado, como rodar testes via Docker, profiles, variáveis, política "nunca publica por padrão", como ligar publicação real — passos manuais, fora do repo), `docs/runbook-aprovacao.md` (fluxo de aprovação pelo celular), ADRs: 0001 N8N queue mode; 0002 env no lugar de credentials (trade-off de `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`); 0003 aprovação por links HMAC + Wait; 0004 Kroki self-hosted; 0005 LLM via roteador do Projeto 2 com stub; 0006 dry-run e stubs como padrão. `GUIDELINES.md`, `ARCHITECTURE.md`, `.devcontainer/devcontainer.json`. Dockerfiles de `renderer/` e `stubs/` (multi-stage, não-root, hadolint limpo).
Aceite: `compose config -q`, tests/infra, scripts/test, actionlint, zizmor, hadolint, shellcheck, yq, gitleaks, semgrep verdes.

## 5b-I — Integração (`integration/phase-5b`)
Mesclar 5b-1..5b-4; conferir URLs/portas/paths entre workflows, compose, renderer e stubs (C1, C3, C4); rodar todos os checks no SHA final (+ import efêmero no n8n se houver memória); review independente (Sonnet) com severidades e certeza 0–100; atualizar CHECKPOINT.

## Critérios de aceite (projeto)
1. Os 2 JSON passam nos testes estruturais e de segurança do grafo; nenhum caminho chega ao LinkedIn sem token de aprovação válido e sem `dryRun=false` explícito.
2. Lógica de todos os nós Code coberta por testes BDD em `vm`, incluindo HMAC do webhook e do token.
3. Renderer extrai e renderiza (Kroki fake) e gera card SVG seguro; stubs validam os formatos reais e redigem segredos.
4. Compose válido em `config -q`, queue mode com main + worker, dry-run e stubs como padrão, sem segredo real.
5. Cobertura ≥ 90% por pacote; gitleaks/semgrep/actionlint/zizmor limpos; nada publicado nem enviado.

## Riscos
- Formato exato do export N8N e nomes de variáveis mudam entre versões: pinar a versão e, se houver memória, provar com `import:workflow` efêmero; senão declarar "não verificado".
- Webhook do N8N com Raw Body: forma do binário no `$input` varia por versão; HMAC testado só no `vm` com fixture.
- `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` expõe env a qualquer expressão: aceitável em instância single-user; documentado no ADR 0002.
- Links de aprovação em Discord ficam no histórico do canal: token por execução + decisão e expiração de 48 h mitigam replay.
- kroki-mermaid usa Chromium e é pesado: fica em profile `render`.
- API real do LinkedIn (`/rest/posts`, versão no header) e do LangSmith podem divergir do stub: confirmar na doc oficial antes de ligar publicação real.
- SonarQube indisponível → política de merge não atendida.

## Decisões (suposições declaradas)
- D1: Lógica dos nós Code fica embutida no JSON (é o que o N8N importa) e é testada extraindo `jsCode` para `node:vm`; sem etapa de build de workflow.
- D2: Config e segredos por `$env` (sem `credentials` no JSON): export limpo e testável; trade-off no ADR 0002.
- D3: Aprovação por links assinados (HMAC) que retomam o nó Wait; Discord por webhook simples, sem bot.
- D4: LLM via contrato do Projeto 2 (`/api/v1/chat/completions`), reaproveitando FinOps/guard; stub responde no mesmo formato. OpenRouter/Groq direto fica documentado como alternativa.
- D5: Imagem só no preview do Discord; post no LinkedIn sem imagem nesta fase.
- D6: Stubs num único servidor com prefixos por serviço, para economizar memória e containers.
