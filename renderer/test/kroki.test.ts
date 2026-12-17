import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { KrokiClient, KrokiError, applyTheme } from '../src/kroki.ts';

type Call = { url: string; init: RequestInit };

function fakeFetch(respond: () => Response | Promise<Response>, calls: Call[] = []): typeof fetch {
  return async (input, init) => {
    calls.push({ url: String(input), init: init ?? {} });
    return respond();
  };
}

describe('applyTheme', () => {
  it('prefixa a diretiva init escura com a paleta do projeto', () => {
    const out = applyTheme('graph TD; A-->B', 'dark');
    assert.match(out, /^%%\{init: /);
    assert.ok(out.includes('#0F172A') && out.includes('#38BDF8'));
    assert.ok(out.endsWith('\ngraph TD; A-->B'));
  });

  it('usa o tema default do mermaid sem paleta própria', () => {
    const out = applyTheme('graph TD; A-->B', 'default');
    assert.match(out, /^%%\{init: \{"theme":"default"\}\}%%\n/);
  });
});

describe('KrokiClient', () => {
  it('faz POST text/plain em {KROKI_URL}/mermaid/{format}', async () => {
    const calls: Call[] = [];
    const client = new KrokiClient({
      baseUrl: 'http://kroki:8000/',
      fetchFn: fakeFetch(() => new Response('<svg/>'), calls),
    });
    const out = await client.render('A-->B', 'svg');
    assert.equal(out.toString(), '<svg/>');
    assert.equal(calls[0]?.url, 'http://kroki:8000/mermaid/svg');
    assert.equal(calls[0]?.init.method, 'POST');
    assert.equal(calls[0]?.init.body, 'A-->B');
    assert.ok(calls[0]?.init.signal instanceof AbortSignal);
  });

  it('converte status 4xx/5xx do Kroki em KrokiError', async () => {
    const client = new KrokiClient({
      baseUrl: 'http://kroki:8000',
      fetchFn: fakeFetch(() => new Response('Syntax error', { status: 400 })),
    });
    await assert.rejects(client.render('x', 'svg'), (e: unknown) => e instanceof KrokiError && /400/.test(e.message));
  });

  it('converte falha de rede em KrokiError', async () => {
    const client = new KrokiClient({
      baseUrl: 'http://kroki:8000',
      fetchFn: async () => {
        throw new TypeError('fetch failed');
      },
    });
    await assert.rejects(client.render('x', 'svg'), KrokiError);
  });

  it('converte timeout em KrokiError', async () => {
    const client = new KrokiClient({
      baseUrl: 'http://kroki:8000',
      timeoutMs: 20,
      fetchFn: (_url, init) =>
        new Promise((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        }),
    });
    const keepAlive = setTimeout(() => {}, 2000); // AbortSignal.timeout não segura o event loop
    try {
      await assert.rejects(client.render('x', 'svg'), (e: unknown) => e instanceof KrokiError && /timeout/i.test(e.message));
    } finally {
      clearTimeout(keepAlive);
    }
  });

  it('rejeita resposta acima do limite pelo content-length', async () => {
    const client = new KrokiClient({
      baseUrl: 'http://kroki:8000',
      maxBytes: 10,
      fetchFn: fakeFetch(() => new Response('x', { headers: { 'content-length': '11' } })),
    });
    await assert.rejects(client.render('x', 'svg'), (e: unknown) => e instanceof KrokiError && /limite/.test(e.message));
  });

  it('rejeita resposta acima do limite durante a leitura do corpo', async () => {
    const client = new KrokiClient({
      baseUrl: 'http://kroki:8000',
      maxBytes: 10,
      fetchFn: fakeFetch(() => new Response('0123456789ABCDEF')),
    });
    await assert.rejects(client.render('x', 'svg'), KrokiError);
  });

  it('rejeita resposta sem corpo', async () => {
    const client = new KrokiClient({
      baseUrl: 'http://kroki:8000',
      fetchFn: fakeFetch(() => new Response(null, { status: 200 })),
    });
    await assert.rejects(client.render('x', 'svg'), KrokiError);
  });
});
