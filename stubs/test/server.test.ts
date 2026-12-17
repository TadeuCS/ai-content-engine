import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { startServer, jsonHeaders } from './helpers.ts';

type Running = Awaited<ReturnType<typeof startServer>>;
let srv: Running;
before(async () => { srv = await startServer(); });
after(async () => { await srv.close(); });
beforeEach(() => { srv.stub.calls.clear(); });

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(srv.base + path, { method: 'POST', headers: { ...jsonHeaders, ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

describe('GET /healthz', () => {
  it('responde status ok', async () => {
    const res = await fetch(srv.base + '/healthz');
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'ok' });
  });
});

describe('POST /llm/api/v1/chat/completions', () => {
  const spec = parse(readFileSync(new URL('../../contracts/llm-router.snapshot.yaml', import.meta.url), 'utf8'));
  const schema = spec.components.schemas.ChatCompletionResponse;
  const tiers: string[] = spec.components.schemas.LlmTier.enum;

  it('responde conforme o contrato do roteador (required e tipos)', async () => {
    const res = await post('/llm/api/v1/chat/completions', { prompt: 'Resuma o evento', taskType: 'summarization' });
    assert.equal(res.status, 200);
    const body = await res.json();
    for (const key of schema.required) assert.ok(key in body, `campo obrigatório ausente: ${key}`);
    for (const [key, def] of Object.entries<{ type?: string; $ref?: string }>(schema.properties)) {
      if (def.type === 'integer') assert.ok(Number.isInteger(body[key]), key);
      else if (def.type === 'number') assert.equal(typeof body[key], 'number', key);
      else if (def.type === 'boolean') assert.equal(typeof body[key], 'boolean', key);
      else if (def.type === 'string') assert.equal(typeof body[key], 'string', key);
    }
    assert.ok(tiers.includes(body.tierUsed));
    assert.ok(!Number.isNaN(Date.parse(body.timestamp)));
  });

  it('devolve conteúdo pt-BR determinístico para o mesmo prompt', async () => {
    const a = await (await post('/llm/api/v1/chat/completions', { prompt: 'igual' })).json();
    const b = await (await post('/llm/api/v1/chat/completions', { prompt: 'igual' })).json();
    assert.equal(a.content, b.content);
    assert.equal(a.traceId, b.traceId);
    assert.match(a.content, /[ãçõé]/);
    assert.ok(a.content.length >= 300 && a.content.length <= 3000);
  });

  it('devolve conteúdo diferente para prompt diferente', async () => {
    const a = await (await post('/llm/api/v1/chat/completions', { prompt: 'um' })).json();
    const b = await (await post('/llm/api/v1/chat/completions', { prompt: 'dois' })).json();
    assert.notEqual(a.traceId, b.traceId);
  });

  it('400 sem prompt, no formato de erro do roteador', async () => {
    const res = await post('/llm/api/v1/chat/completions', { taskType: 'x' });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.code, 'INVALID_REQUEST');
    assert.ok('traceId' in body && typeof body.error === 'string');
  });

  it('400 com JSON inválido', async () => {
    const res = await post('/llm/api/v1/chat/completions', '{nao-json');
    assert.equal(res.status, 400);
    assert.equal((await res.json()).code, 'INVALID_REQUEST');
  });
});

describe('POST /discord/webhook', () => {
  it('204 para payload válido', async () => {
    const res = await post('/discord/webhook', { content: 'oi' });
    assert.equal(res.status, 204);
  });

  it('200 com mensagem fake quando wait=true', async () => {
    const res = await post('/discord/webhook?wait=true', { embeds: [{ title: 'T', description: 'D' }] });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(body.id);
    assert.equal(body.embeds[0].title, 'T');
  });

  it('400 quando viola os limites do Discord', async () => {
    const res = await post('/discord/webhook', { content: 'a'.repeat(2001) });
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /2000/);
  });

  it('400 com JSON inválido', async () => {
    assert.equal((await post('/discord/webhook', '{x')).status, 400);
  });

  it('registra a chamada mesmo quando rejeitada', async () => {
    await post('/discord/webhook', { content: 'a'.repeat(2001) });
    assert.equal(srv.stub.calls.list().length, 1);
  });
});

describe('POST /linkedin/rest/posts', () => {
  const headers = { authorization: 'Bearer qualquer', 'linkedin-version': '202411', 'x-restli-protocol-version': '2.0.0' };
  const body = { author: 'urn:li:person:change-me-dev-only', commentary: 'oi', visibility: 'PUBLIC', distribution: { feedDistribution: 'MAIN_FEED' }, lifecycleState: 'PUBLISHED' };

  it('201 com x-restli-id sequencial', async () => {
    const r1 = await post('/linkedin/rest/posts', body, headers);
    const r2 = await post('/linkedin/rest/posts', body, headers);
    assert.equal(r1.status, 201);
    assert.match(r1.headers.get('x-restli-id') ?? '', /^urn:li:share:stub-\d+$/);
    assert.notEqual(r1.headers.get('x-restli-id'), r2.headers.get('x-restli-id'));
  });

  it('401 sem Authorization', async () => {
    const res = await post('/linkedin/rest/posts', body, { ...headers, authorization: '' });
    assert.equal(res.status, 401);
  });

  it('422 sem LinkedIn-Version', async () => {
    const { 'linkedin-version': _omit, ...rest } = headers;
    void _omit;
    assert.equal((await post('/linkedin/rest/posts', body, rest)).status, 422);
  });

  it('422 com campo faltando', async () => {
    const { commentary: _c, ...rest } = body;
    void _c;
    assert.equal((await post('/linkedin/rest/posts', rest, headers)).status, 422);
  });

  it('400 com JSON inválido', async () => {
    assert.equal((await post('/linkedin/rest/posts', '{x', headers)).status, 400);
  });
});

describe('GET /github/*', () => {
  it('commits retorna fixtures no formato consumido pelo digest, só desde since', async () => {
    const since = new Date(Date.now() - 7 * 86400000).toISOString();
    const res = await fetch(`${srv.base}/github/repos/acme/app/commits?since=${since}&per_page=100`);
    assert.equal(res.status, 200);
    const list = await res.json();
    assert.ok(list.length > 0);
    for (const c of list) {
      assert.ok(c.commit.message && c.html_url.startsWith('https://github.com/acme/app/'));
      assert.ok(Date.parse(c.commit.author.date) >= Date.parse(since));
    }
  });

  it('commits sem since devolve todas as fixtures', async () => {
    const all = await (await fetch(`${srv.base}/github/repos/acme/app/commits`)).json();
    const recent = await (await fetch(`${srv.base}/github/repos/acme/app/commits?since=${new Date().toISOString()}`)).json();
    assert.ok(all.length > recent.length);
    assert.equal(recent.length, 0);
  });

  it('pulls fechados incluem mesclado e não mesclado', async () => {
    const list = await (await fetch(`${srv.base}/github/repos/acme/app/pulls?state=closed`)).json();
    assert.ok(list.some((p: { merged_at: string | null }) => p.merged_at));
    assert.ok(list.some((p: { merged_at: string | null }) => p.merged_at === null));
    assert.ok(list.every((p: { state: string }) => p.state === 'closed'));
  });

  it('releases têm tag_name e published_at', async () => {
    const list = await (await fetch(`${srv.base}/github/repos/acme/app/releases`)).json();
    assert.ok(list.length > 0);
    assert.ok(list.every((r: { tag_name: string; published_at: string }) => r.tag_name && r.published_at));
  });

  it('404 para recurso desconhecido do repositório', async () => {
    assert.equal((await fetch(`${srv.base}/github/repos/acme/app/issues`)).status, 404);
  });
});

describe('/langsmith/api/v1/runs/stats', () => {
  const keys = ['run_count', 'error_rate', 'latency_p95_ms', 'total_cost'];

  it('GET devolve run_count, error_rate, latency_p95_ms e total_cost', async () => {
    const body = await (await fetch(`${srv.base}/langsmith/api/v1/runs/stats?start_time=2026-01-01`)).json();
    assert.deepEqual(Object.keys(body).sort(), [...keys].sort());
    assert.ok(Number.isInteger(body.run_count));
    assert.ok(body.error_rate >= 0 && body.error_rate <= 1);
    assert.equal(typeof body.latency_p95_ms, 'number');
    assert.equal(typeof body.total_cost, 'number');
  });

  it('POST (forma da API real) devolve o mesmo formato', async () => {
    const body = await (await post('/langsmith/api/v1/runs/stats', {})).json();
    assert.deepEqual(Object.keys(body).sort(), [...keys].sort());
  });
});

describe('/__calls', () => {
  it('lista chamadas com Authorization redigido e limpa com DELETE', async () => {
    await post('/discord/webhook', { content: 'oi' }, { authorization: 'Bearer segredo-real' });
    const res = await fetch(srv.base + '/__calls');
    const { calls } = await res.json();
    const call = calls.find((c: { path: string }) => c.path === '/discord/webhook');
    assert.equal(call.method, 'POST');
    assert.equal(call.headersRedacted.authorization, '[REDACTED]');
    assert.deepEqual(call.body, { content: 'oi' });
    assert.ok(!JSON.stringify(calls).includes('segredo-real'));

    const del = await fetch(srv.base + '/__calls', { method: 'DELETE' });
    assert.equal(del.status, 204);
    assert.deepEqual((await (await fetch(srv.base + '/__calls')).json()).calls, []);
  });

  it('redige token de query no caminho registrado', async () => {
    await post('/discord/webhook?token=abc', { content: 'oi' });
    const { calls } = await (await fetch(srv.base + '/__calls')).json();
    assert.equal(calls[0].path, '/discord/webhook?token=[REDACTED]');
  });

  it('não registra chamadas a /__calls nem /healthz', async () => {
    await fetch(srv.base + '/healthz');
    await fetch(srv.base + '/__calls');
    assert.equal(srv.stub.calls.list().length, 0);
  });
});

describe('erros gerais', () => {
  it('404 em rota desconhecida', async () => {
    const res = await fetch(srv.base + '/nada');
    assert.equal(res.status, 404);
    assert.equal((await res.json()).code, 'NOT_FOUND');
  });

  it('405 em método errado para rota conhecida', async () => {
    assert.equal((await fetch(srv.base + '/discord/webhook')).status, 405);
  });

  it('413 quando o corpo excede o limite', async () => {
    const res = await post('/discord/webhook', 'x'.repeat(300 * 1024));
    assert.equal(res.status, 413);
  });
});
