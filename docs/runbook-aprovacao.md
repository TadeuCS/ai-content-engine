# Runbook: aprovar um post pelo celular

## Fluxo

1. Um evento do GitHub (ou o digest de segunda 09:00) gera um rascunho. O N8N envia ao Discord
   um embed com título, corpo, imagem e três links: **Aprovar**, **Descartar**, **Revisar**.
2. A execução fica parada no nó Wait por até 48 h. Passado o prazo, é descartada.
3. Toque no link desejado. O link chama `resumeUrl` com `decision` e um `token` HMAC.
4. O token é validado em tempo constante. Inválido: nada acontece (sem publicar).

## Decisões

| Link | Efeito |
| --- | --- |
| Aprovar | Se `dryRun=true` (padrão): só registra no log, sem rede. Se `false`: publica no LinkedIn e confirma no Discord. |
| Descartar | Encerra a execução. |
| Revisar | Volta ao LLM com a nota. No máximo 2 revisões; depois descarta. |

## Acesso pelo celular

A UI e os webhooks escutam só em `127.0.0.1`. Para tocar o link fora da máquina, exponha
`PUBLIC_BASE_URL` por um túnel (ex.: Tailscale ou Cloudflare Tunnel) e ajuste o `.env`. Não abra a porta
para a internet sem autenticação.

## Cuidados

- Use um canal privado: os links ficam no histórico.
- Cada token vale para uma execução, uma decisão, uma revisão e o corpo exato daquele rascunho. Depois de "Revisar", os links antigos deixam de funcionar: use só os da mensagem mais recente (link velho falha, sem publicar).
- Em dry-run, "Aprovar" não publica: confira o log da execução.
- Suspeita de vazamento: troque `APPROVAL_HMAC_SECRET` e reinicie `n8n` e `n8n-worker`.
