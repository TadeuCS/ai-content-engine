# ADR 0006: Dry-run e stubs como padrão

- **Status**: Aceito
- **Data**: 2026-12-17
- **Autores**: TadeuCS

---

## Contexto

Um erro de configuração não pode publicar no LinkedIn nem postar em um Discord real.

## Decisão

`LINKEDIN_DRY_RUN=true` e todas as URLs apontando para o servidor de stubs são o padrão no compose e no `.env.example`. Os testes de `tests/infra` falham se algum host real de LinkedIn/Discord aparecer ou se o dry-run mudar. O ramo de publicação só existe depois de aprovação válida e `dryRun=false` explícito. Publicar de verdade é passo manual, fora do repositório.

## Alternativas Consideradas

1. **Publicar por padrão e confiar na aprovação**: um bug no token publicaria. Descartada.

## Consequências

### Positivas
- Defesa em profundidade: aprovação, token e flag.

### Negativas / Riscos e Mitigações
- O stub pode divergir das APIs reais -> confirmar a documentação oficial antes de ligar a publicação real.
