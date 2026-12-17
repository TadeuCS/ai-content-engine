# ADR 0002: Configuração e segredos por $env em vez de credentials

- **Status**: Aceito
- **Data**: 2026-12-17
- **Autores**: TadeuCS

---

## Contexto

O bloco `credentials` do N8N amarra o export à instância (ids e chave de criptografia) e dificulta testar os workflows fora dele. Os nós Code também precisam de `crypto` para HMAC.

## Decisão

Os workflows leem tudo por `$env` (contrato C1) e não têm bloco `credentials`. No compose: `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` e `NODE_FUNCTION_ALLOW_BUILTIN=crypto`. Os valores reais ficam só no `.env` local, fora do git.

## Alternativas Consideradas

1. **Credentials do N8N**: cofre nativo, mas export não portátil e difícil de testar. Descartada.
2. **Segredos externos (Vault, Docker secrets)**: melhor isolamento, desproporcional para uma instância pessoal. Backlog.

## Consequências

### Positivas
- Export limpo, versionável e testável em `node:vm`.

### Negativas / Riscos e Mitigações
- Com `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` qualquer expressão ou nó Code lê todas as variáveis do container -> aceitável em instância single-user, UI só em `127.0.0.1`, workflows revisados e testados; não instalar workflows de terceiros.
