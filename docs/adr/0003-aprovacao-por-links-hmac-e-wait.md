# ADR 0003: Aprovação humana por links assinados (HMAC) e nó Wait

- **Status**: Aceito
- **Data**: 2026-12-17
- **Autores**: TadeuCS

---

## Contexto

Nenhum post pode sair sem aprovação humana, inclusive pelo celular. Um bot do Discord com botões exigiria aplicação e gateway.

## Decisão

O preview vai ao Discord por webhook simples, com embed e três links (`approve`, `discard`, `revise`) para `$execution.resumeUrl`. Cada link leva `token = HMAC-SHA256(APPROVAL_HMAC_SECRET, executionId + ":" + decisão + ":" + revisão + ":" + SHA-256(corpo))`, onde revisão e corpo são os do rascunho exibido naquele preview. O nó `Verify approval token` recalcula o token contra o rascunho ATUAL da execução; assim, o link de uma revisão anterior (mesma execução, outro corpo ou outro número de revisão) é rejeitado e não aprova a revisão seguinte. O nó Wait retoma a execução, um nó Code valida o token em tempo constante e o limite é de 48 h (depois descarta). `revise` volta ao LLM com a nota, no máximo 2 vezes.

## Alternativas Consideradas

1. **Bot Discord com botões**: melhor UX, exige gateway e hospedagem. Backlog.
2. **Aprovar pela UI do N8N**: exige abrir o painel; ruim no celular.

## Consequências

### Positivas
- Sem aplicação extra; token amarrado à execução, à decisão, à revisão e ao corpo do rascunho (sem replay entre revisões).

### Negativas / Riscos e Mitigações
- Links ficam no histórico do canal -> token por execução + decisão + revisão + corpo e expiração de 48 h; usar canal privado.
- Mensagens do Discord enviam `allowed_mentions: { parse: [] }` e o título gerado pelo LLM só aparece em embed, nunca em `content`: texto do LLM não consegue disparar `@everyone`/`@here`.
- Dentro da mesma revisão e do mesmo corpo, o link ainda vale até a execução terminar (decisão idêntica); aceito.
