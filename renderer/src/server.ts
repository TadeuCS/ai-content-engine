import { createServer as createHttpServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { renderMetricsCard, type MetricsDigest } from './card.ts';
import { extractMermaidBlocks } from './extract.ts';
import { KrokiClient, KrokiError, applyTheme, type ImageFormat, type Theme } from './kroki.ts';

export const MAX_BODY_BYTES = 256 * 1024;
export const MAX_MARKDOWN_CHARS = 204_800;
export const MAX_SOURCE_CHARS = 20_000;

export interface ServerOptions {
  krokiUrl: string;
  fetchFn?: typeof fetch;
}

class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const invalid = (message: string) => new HttpError(400, 'INVALID_REQUEST', message);
const tooLarge = (message: string) => new HttpError(413, 'TOO_LARGE', message);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
const isNonNegative = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  if (!(req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json')) {
    throw invalid('Content-Type deve ser application/json');
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size <= MAX_BODY_BYTES) chunks.push(chunk); // acima do limite: só drena
  }
  if (size > MAX_BODY_BYTES) throw tooLarge('Corpo acima de 256 KB');
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw invalid('JSON inválido');
  }
  if (!isObject(parsed)) throw invalid('O corpo deve ser um objeto JSON');
  return parsed;
}

function parseMetricsDigest(b: Record<string, unknown>): MetricsDigest {
  const g = b.github;
  const ls = b.langsmith;
  if (!isDate(b.weekStart) || !isDate(b.weekEnd)) throw invalid('weekStart e weekEnd devem ser datas YYYY-MM-DD');
  if (!isObject(g) || !isCount(g.commits) || !isCount(g.pullRequestsMerged) || !isCount(g.releases)) {
    throw invalid('github inválido');
  }
  const top = g.topRepositories;
  if (!Array.isArray(top) || top.length > 5) throw invalid('topRepositories deve ter no máximo 5 itens');
  for (const r of top) {
    if (!isObject(r) || typeof r.name !== 'string' || !isCount(r.commits)) throw invalid('topRepositories inválido');
  }
  if (ls !== null) {
    const ok =
      isObject(ls) &&
      isCount(ls.runs) &&
      isNonNegative(ls.errorRate) &&
      ls.errorRate <= 1 &&
      isNonNegative(ls.p95LatencyMs) &&
      isNonNegative(ls.totalCostUsd);
    if (!ok) throw invalid('langsmith inválido');
  }
  return b as unknown as MetricsDigest;
}

export function createServer(options: ServerOptions): Server {
  const kroki = new KrokiClient({ baseUrl: options.krokiUrl, fetchFn: options.fetchFn });

  const sendJson = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  };

  const handlers: Record<string, (req: IncomingMessage, res: ServerResponse) => Promise<void>> = {
    'POST /extract': async (req, res) => {
      const { markdown } = await readJson(req);
      if (typeof markdown !== 'string') throw invalid('markdown deve ser string');
      if (markdown.length > MAX_MARKDOWN_CHARS) throw tooLarge('markdown acima de 200 KB');
      sendJson(res, 200, { blocks: extractMermaidBlocks(markdown) });
    },
    'POST /render': async (req, res) => {
      const { source, format = 'svg', theme = 'dark' } = await readJson(req);
      if (typeof source !== 'string' || source === '') throw invalid('source deve ser string não vazia');
      if (source.length > MAX_SOURCE_CHARS) throw tooLarge('source acima de 20000 caracteres');
      if (format !== 'svg' && format !== 'png') throw new HttpError(400, 'UNSUPPORTED_FORMAT', 'format deve ser svg ou png');
      if (theme !== 'dark' && theme !== 'default') throw invalid('theme deve ser dark ou default');
      const image = await kroki.render(applyTheme(source, theme as Theme), format as ImageFormat);
      res.writeHead(200, { 'content-type': format === 'png' ? 'image/png' : 'image/svg+xml' }).end(image);
    },
    'POST /cards/metrics': async (req, res) => {
      const svg = renderMetricsCard(parseMetricsDigest(await readJson(req)));
      res.writeHead(200, { 'content-type': 'image/svg+xml' }).end(svg);
    },
    'GET /healthz': async (_req, res) => sendJson(res, 200, { status: 'ok' }),
  };
  const paths = new Set(Object.keys(handlers).map((k) => k.split(' ')[1]));

  return createHttpServer((req, res) => {
    const path = (req.url ?? '').split('?')[0] as string;
    const handler = handlers[`${req.method} ${path}`];
    const run = async () => {
      if (!handler) {
        throw paths.has(path)
          ? new HttpError(405, 'INVALID_REQUEST', 'Método não permitido')
          : new HttpError(404, 'INVALID_REQUEST', 'Rota não encontrada');
      }
      await handler(req, res);
    };
    run().catch((e: unknown) => {
      if (e instanceof HttpError) return sendJson(res, e.status, { error: e.message, code: e.code });
      if (e instanceof KrokiError) return sendJson(res, 502, { error: 'Falha no backend de renderização', code: 'RENDER_BACKEND_FAILED' });
      sendJson(res, 500, { error: 'Erro interno', code: 'RENDER_BACKEND_FAILED' });
    });
  });
}
