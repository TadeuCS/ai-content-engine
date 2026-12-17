const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const len = (v: unknown) => (typeof v === 'string' ? v.length : 0);

/** Valida os limites do webhook do Discord. Devolve a mensagem de erro ou null. */
export function validateDiscordPayload(payload: unknown): string | null {
  if (!isObject(payload)) return 'O corpo deve ser um objeto JSON';
  const { content, embeds, allowed_mentions: mentions } = payload;
  if (content === undefined && embeds === undefined) return 'Informe content ou embeds';
  if (content !== undefined && typeof content !== 'string') return 'content deve ser texto';
  if (len(content) > 2000) return 'content excede 2000 caracteres';
  // Ausente é aceito (como o Discord); presente só vale sem nenhuma menção permitida.
  if (mentions !== undefined && !(isObject(mentions) && Array.isArray(mentions.parse) && mentions.parse.length === 0 && Object.keys(mentions).length === 1)) {
    return 'allowed_mentions deve ser { parse: [] } (sem menções)';
  }
  if (embeds === undefined) return null;
  if (!Array.isArray(embeds)) return 'embeds deve ser uma lista';
  if (embeds.length > 10) return 'Máximo de 10 embeds';
  let total = 0;
  for (const [i, embed] of embeds.entries()) {
    if (!isObject(embed)) return `embed ${i} deve ser um objeto`;
    if (len(embed.title) > 256) return `embed ${i}: title excede 256 caracteres`;
    if (len(embed.description) > 4096) return `embed ${i}: description excede 4096 caracteres`;
    total += len(embed.title) + len(embed.description);
  }
  if (total > 6000) return 'Total de caracteres dos embeds excede 6000';
  return null;
}
