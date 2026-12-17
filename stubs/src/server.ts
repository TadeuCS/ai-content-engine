import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { CallLog } from './calls.ts';
import { validateDiscordPayload } from './discord.ts';
import { githubFixture, langsmithStats, type GithubResource } from './fixtures.ts';
import { buildChatCompletion } from './llm.ts';
import { validateLinkedInRequest } from './linkedin.ts';

const MAX_BODY_BYTES = 256 * 1024;
const GITHUB_ROUTE = /^\/github\/repos\/([^/]+)\/([^/]+)\/(commits|pulls|releases)$/;

class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface StubOptions {
  calls?: CallLog;
}

type Parsed = { raw: string; json: unknown; valid: boolean };

async function readBody(req: IncomingMessage): Promise<Parsed> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size <= MAX_BODY_BYTES) chunks.push(chunk as Buffer); // continua drenando para responder 413 sem reset
  }
  if (size > MAX_BODY_BYTES) throw new HttpError(413, 'PAYLOAD_TOO_LARGE', 'Corpo acima de 256 KB');
  const raw = Buffer.concat(chunks).toString('utf8');
  if (raw === '') return { raw, json: null, valid: true };
  try {
    return { raw, json: JSON.parse(raw), valid: true };
  } catch {
    return { raw, json: raw.slice(0, 500), valid: false };
  }
}

function send(res: ServerResponse, status: number, body?: unknown, headers: Record<string, string> = {}): void {
  if (body === undefined) {
    res.writeHead(status, headers).end();
    return;
  }
  res.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(body));
}

export function createStubServer(options: StubOptions = {}) {
  const calls = options.calls ?? new CallLog();
  let shareCounter = 0;

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://stub.local');
    const { pathname } = url;
    const method = req.method ?? 'GET';

    if (pathname === '/healthz' && method === 'GET') return send(res, 200, { status: 'ok' });
    if (pathname === '/__calls') {
      if (method === 'GET') return send(res, 200, { calls: calls.list() });
      if (method === 'DELETE') {
        calls.clear();
        return send(res, 204);
      }
      throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Método não permitido');
    }

    const body = await readBody(req);
    calls.record({ method, path: url.pathname + url.search, headers: req.headers, body: body.json });

    const allow = (expected: string) => {
      if (method !== expected) throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Método não permitido');
    };
    const requireJson = () => {
      if (!body.valid) throw new HttpError(400, 'INVALID_REQUEST', 'JSON inválido');
    };

    if (pathname === '/llm/api/v1/chat/completions') {
      allow('POST');
      const prompt = (body.json as { prompt?: unknown } | null)?.prompt;
      if (!body.valid || typeof prompt !== 'string' || prompt === '') {
        // erro no formato do roteador (ErrorResponse): error, code, traceId
        return send(res, 400, { error: 'prompt é obrigatório', code: 'INVALID_REQUEST', traceId: null });
      }
      return send(res, 200, buildChatCompletion({ prompt }));
    }

    if (pathname === '/discord/webhook') {
      allow('POST');
      requireJson();
      const problem = validateDiscordPayload(body.json);
      if (problem) throw new HttpError(400, 'INVALID_WEBHOOK_BODY', problem);
      if (url.searchParams.get('wait') !== 'true') return send(res, 204);
      const { content = '', embeds = [] } = body.json as { content?: string; embeds?: unknown[] };
      return send(res, 200, { id: `stub-msg-${++shareCounter}`, type: 0, content, embeds, timestamp: new Date().toISOString() });
    }

    if (pathname === '/linkedin/rest/posts') {
      allow('POST');
      requireJson();
      const problem = validateLinkedInRequest(req.headers, body.json);
      if (problem) throw new HttpError(problem.status, problem.status === 401 ? 'UNAUTHORIZED' : 'UNPROCESSABLE_ENTITY', problem.message);
      return send(res, 201, undefined, { 'x-restli-id': `urn:li:share:stub-${++shareCounter}` });
    }

    const github = GITHUB_ROUTE.exec(pathname);
    if (github) {
      allow('GET');
      const [, owner, repo, resource] = github;
      return send(res, 200, githubFixture(resource as GithubResource, owner, repo, url.searchParams.get('since') ?? undefined));
    }

    // O formato real do LangSmith deve ser confirmado na integração (GET e POST aceitos).
    if (pathname === '/langsmith/api/v1/runs/stats') {
      if (method !== 'GET' && method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Método não permitido');
      return send(res, 200, langsmithStats);
    }

    throw new HttpError(404, 'NOT_FOUND', 'Rota inexistente');
  }

  const server = createServer((req, res) => {
    route(req, res).catch((err: unknown) => {
      const e = err instanceof HttpError ? err : new HttpError(500, 'INTERNAL_ERROR', 'Erro interno');
      send(res, e.status, { error: e.message, code: e.code });
    });
  });

  return { server, calls };
}
