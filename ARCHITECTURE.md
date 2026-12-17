# Arquitetura

Visão geral e diagrama no [`README.md`](README.md). Decisões em [`docs/adr/`](docs/adr/).

## Componentes

- **n8n (main)**: UI e webhooks (`/webhook/github-event`). **n8n-worker**: executa as execuções da fila.
- **Redis**: fila Bull. **Postgres**: workflows e execuções.
- **renderer** (`:8088`): `/extract`, `/render`, `/cards/metrics`, `/healthz`; fala só com o Kroki de `KROKI_URL`.
- **kroki + kroki-mermaid** (profile `render`): renderização Mermaid.
- **stubs** (`:8099`): `/llm`, `/discord`, `/linkedin`, `/github`, `/langsmith`, `/__calls`.

## Fluxo

GitHub -> assinatura HMAC -> filtro e dedupe -> 202 -> LLM -> rascunho (`PostDraft`) -> imagem
opcional -> preview no Discord -> Wait -> token válido -> dry-run? log : publicação.

## Fronteiras

Rede `internal` do compose; só o n8n publica porta (em `127.0.0.1`). Configuração por `$env`
(ADR 0002). Contratos C1 a C5 em `docs/specs/content-engine.md`.
