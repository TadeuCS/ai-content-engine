import { createHash } from 'node:crypto';

const PARAGRAPHS = [
  'Esta semana avancei em mais uma entrega do projeto, com foco em confiabilidade, observabilidade e custo previsível.',
  'O ponto central foi separar responsabilidades: cada parte do sistema faz uma coisa bem feita e pode ser testada de forma isolada, sem depender de serviços externos.',
  'Na prática, isso significa menos surpresas em produção. Cada decisão ficou registrada em um ADR, com o contexto, as alternativas consideradas e o trade-off aceito.',
  'O que aprendi: começar pelo contrato e pelos testes economiza retrabalho. Quando o formato de cada chamada está claro, a integração vira uma conferência, não uma descoberta.',
  'Os números e o código estão no repositório. Se você trabalha com automação ou IA aplicada, adoraria ouvir como você resolve esse mesmo problema.',
];
const HASHTAGS = '#automacao #ia #engenharia #portfolio';

export interface ChatRequest {
  prompt: string;
}

/** Resposta determinística no formato ChatCompletionResponse do roteador (Projeto 2). */
export function buildChatCompletion(request: ChatRequest) {
  const digest = createHash('sha256').update(request.prompt).digest('hex');
  return {
    traceId: `stub-${digest.slice(0, 16)}`,
    provider: 'stub',
    model: 'stub-deterministic-1',
    tierUsed: 'TIER_3_LOCAL',
    content: `${PARAGRAPHS.join('\n\n')}\n\n${HASHTAGS}`,
    latencyMs: 12,
    estimatedCostUsd: 0,
    finopsSavingsUsd: 0,
    fallbackTriggered: false,
    piiRedacted: false,
    cachedIdempotent: false,
    timestamp: new Date().toISOString(),
  };
}
