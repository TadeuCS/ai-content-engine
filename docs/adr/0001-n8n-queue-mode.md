# ADR 0001: N8N self-hosted em queue mode

- **Status**: Aceito
- **Data**: 2026-12-17
- **Autores**: TadeuCS

---

## Contexto

O motor precisa receber webhooks do GitHub sem travar a resposta e executar workflows longos (espera de aprovação de até 48 h, chamadas ao LLM e ao renderer) sem perder execuções ao reiniciar.

## Decisão

Rodar o N8N em queue mode: um serviço `n8n` (main: UI e webhooks) e um `n8n-worker` (`command: worker`) com a mesma configuração, Redis como fila (Bull) e Postgres como banco. A imagem é fixada em `n8nio/n8n:1.100.1` (o doc de origem usava `:latest`).

## Alternativas Consideradas

1. **Modo regular com SQLite**: mais leve, mas o webhook e a execução competem pelo mesmo processo e a espera longa depende de um único processo vivo. Descartada.
2. **Serviço próprio em Node/Python**: controle total, mas perde o editor visual e o ganho de portfólio com N8N. Descartada.

## Consequências

### Positivas
- Webhooks respondem rápido; o worker escala e reinicia sem perder a fila.
- Estado e execuções persistem no Postgres.

### Negativas / Riscos e Mitigações
- Mais containers e memória (host pequeno) -> `mem_limit` por serviço e Kroki em profile opcional.
- Nomes de variáveis mudam entre versões -> versão pinada; validar ao atualizar.
