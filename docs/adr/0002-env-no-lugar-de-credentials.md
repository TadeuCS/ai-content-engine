# ADR 0002: Configuração e segredos por $env em vez de credentials

- **Status**: Aceito
- **Data**: 2026-12-17
- **Autores**: TadeuCS

---

## Contexto

O bloco `credentials` do N8N amarra o export à instância (ids e chave de criptografia) e dificulta testar os workflows fora dele. Os nós Code também precisam de `crypto` para HMAC.

## Decisão

Os workflows leem tudo por `$env` (contrato C1) e não têm bloco `credentials`. No compose: `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` e `NODE_FUNCTION_ALLOW_BUILTIN=crypto` apenas no **worker**. Em queue mode toda execução de nó (inclusive os nós Code que leem `$env`, como a verificação da assinatura do GitHub) roda no worker; o main só atende UI, webhooks e retomadas do Wait e enfileira. Por isso o main NÃO recebe nenhuma variável lida pelos workflows e mantém o padrão do N8N (env bloqueado nos nós). O worker recebe exatamente as variáveis que os workflows usam (inclusive `GITHUB_WEBHOOK_SECRET`, porque o nó Code que valida a assinatura executa nele). Renderer, stubs, kroki e redis não recebem segredos do N8N. `tests/infra` gera o compose renderizado e garante essa separação. Os valores reais ficam só no `.env` local, fora do git.

## Alternativas Consideradas

1. **Credentials do N8N**: cofre nativo, mas export não portátil e difícil de testar. Descartada.
2. **Segredos externos (Vault, Docker secrets)**: melhor isolamento, desproporcional para uma instância pessoal. Backlog.

## Consequências

### Positivas
- Export limpo, versionável e testável em `node:vm`.

### Negativas / Riscos e Mitigações
- Risco residual: no worker, qualquer expressão ou nó Code ainda lê todas as variáveis do container (inclusive `N8N_ENCRYPTION_KEY` e a senha do Postgres, que o worker precisa para operar) e `GITHUB_WEBHOOK_SECRET`/`APPROVAL_HMAC_SECRET` ficam acessíveis a qualquer workflow. O raio caiu (main sem segredos, sem variável sem uso), mas não zerou -> aceitável em instância single-user, UI só em `127.0.0.1`, workflows revisados e testados; não instalar workflows de terceiros.
