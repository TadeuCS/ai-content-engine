# ADR 0003: Aprovação humana por links assinados (HMAC) e nó Wait

- **Status**: Aceito
- **Data**: 2026-12-17
- **Autores**: TadeuCS

---

## Contexto

Nenhum post pode sair sem aprovação humana, inclusive pelo celular. Um bot do Discord com botões exigiria aplicação e gateway.

## Decisão

O preview vai ao Discord por webhook simples, com embed e três links (`approve`, `discard`, `revise`) para `$execution.resumeUrl`. Cada link leva `token = HMAC-SHA256(APPROVAL_HMAC_SECRET, executionId + ":" + decisão)`. O nó Wait retoma a execução, um nó Code valida o token em tempo constante e o limite é de 48 h (depois descarta). `revise` volta ao LLM com a nota, no máximo 2 vezes.

## Alternativas Consideradas

1. **Bot Discord com botões**: melhor UX, exige gateway e hospedagem. Backlog.
2. **Aprovar pela UI do N8N**: exige abrir o painel; ruim no celular.

## Consequências

### Positivas
- Sem aplicação extra; token amarrado à execução e à decisão.

### Negativas / Riscos e Mitigações
- Links ficam no histórico do canal -> token por execução + decisão e expiração de 48 h; usar canal privado.
