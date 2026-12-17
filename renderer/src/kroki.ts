export type Theme = 'dark' | 'default';
export type ImageFormat = 'svg' | 'png';

export class KrokiError extends Error {}

const DARK_INIT = {
  theme: 'base',
  themeVariables: {
    background: '#0F172A',
    primaryColor: '#0F172A',
    primaryBorderColor: '#38BDF8',
    lineColor: '#38BDF8',
    primaryTextColor: '#E2E8F0',
  },
};

/** Aplica o tema por diretiva `%%{init: ...}%%` na primeira linha do diagrama. */
export function applyTheme(source: string, theme: Theme): string {
  const init = theme === 'dark' ? DARK_INIT : { theme: 'default' };
  return `%%{init: ${JSON.stringify(init)}}%%\n${source}`;
}

export interface KrokiClientOptions {
  baseUrl: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  maxBytes?: number;
}

export class KrokiClient {
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;
  private readonly maxBytes: number;

  constructor(options: KrokiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.fetchFn = options.fetchFn ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.maxBytes = options.maxBytes ?? 5 * 1024 * 1024;
  }

  async render(source: string, format: ImageFormat): Promise<Buffer> {
    let res: Response;
    try {
      res = await this.fetchFn(`${this.baseUrl}/mermaid/${format}`, {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: source,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (e) {
      const timedOut = e instanceof Error && e.name === 'TimeoutError';
      throw new KrokiError(timedOut ? 'Kroki timeout' : 'Kroki indisponível');
    }
    if (!res.ok) throw new KrokiError(`Kroki respondeu ${res.status}`);
    const declared = Number(res.headers.get('content-length') ?? 0);
    if (declared > this.maxBytes) throw new KrokiError('Resposta do Kroki acima do limite');
    return this.readLimited(res);
  }

  private async readLimited(res: Response): Promise<Buffer> {
    if (!res.body) throw new KrokiError('Resposta do Kroki sem corpo');
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      for await (const chunk of res.body) {
        total += chunk.length;
        if (total > this.maxBytes) throw new KrokiError('Resposta do Kroki acima do limite');
        chunks.push(chunk);
      }
    } catch (e) {
      if (e instanceof KrokiError) throw e;
      throw new KrokiError('Falha ao ler resposta do Kroki');
    }
    return Buffer.concat(chunks);
  }
}
