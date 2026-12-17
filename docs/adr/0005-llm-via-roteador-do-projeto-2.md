# ADR 0005: LLM via roteador do Projeto 2, com stub por padrão

- **Status**: Aceito
- **Data**: 2026-12-17
- **Autores**: TadeuCS

---

## Contexto

O Projeto 2 expõe `POST /api/v1/chat/completions` com `{ prompt, taskType }`, FinOps e guardrails. Chamar um provedor direto duplicaria esses controles.

## Decisão

Os workflows chamam `${LLM_BASE_URL}/api/v1/chat/completions` (contrato em `contracts/llm-router.snapshot.yaml`). O padrão é o stub interno (`http://stubs:8099/llm`); apontar para o roteador real é só trocar a variável.

## Alternativas Consideradas

1. **OpenRouter/Groq direto**: menos peças, sem FinOps nem guard. Documentada como alternativa.

## Consequências

### Positivas
- Reaproveita custo, cache e guardrails; testes determinísticos com o stub.

### Negativas / Riscos e Mitigações
- Contrato pode divergir do snapshot -> o snapshot é a fonte da verdade e é conferido na integração.
