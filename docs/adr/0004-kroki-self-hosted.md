# ADR 0004: Diagramas via Kroki self-hosted

- **Status**: Aceito
- **Data**: 2026-12-17
- **Autores**: TadeuCS

---

## Contexto

Os posts usam diagramas Mermaid renderizados com tema escuro. Serviços públicos (kroki.io) enviariam o conteúdo dos ADRs a terceiros.

## Decisão

Rodar `kroki` + `kroki-mermaid` no compose, no profile `render`, atrás do serviço `renderer`, que é o único a falar com o Kroki (URL só por configuração). O Kroki não publica porta no host.

## Alternativas Consideradas

1. **kroki.io público**: zero manutenção, vaza conteúdo. Descartada.
2. **mermaid-cli no host**: dependência de Chromium no host. Descartada.

## Isolamento de rede

`kroki` e `kroki-mermaid` ficam só na rede `render-isolated` (`internal: true`, sem rota para fora); o `renderer` participa dessa rede e da `internal`. O Chromium do kroki-mermaid não consegue sair para a internet. `no-new-privileges` e `cap_drop: [ALL]` foram aplicados só em `renderer` e `stubs` (verificados em `docker run` pontual com healthz ok); em kroki-mermaid (Chromium), postgres, redis e n8n não foram aplicados porque não dá para verificar sem `compose up`.

## Consequências

### Positivas
- Privacidade e render reproduzível.

### Negativas / Riscos e Mitigações
- `kroki-mermaid` usa Chromium (pesado, 512 MB) -> profile `render` opcional; sem ele, os posts saem sem imagem.
