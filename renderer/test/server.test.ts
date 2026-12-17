import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { sampleDigest } from './helpers.ts';
import { KROKI_SVG, startServer } from './server-helpers.ts';

const seen: { url: string; body: string }[] = [];
let krokiMode: 'ok' | 'fail' | 'png' | 'throw' = 'ok';

const fakeKroki: typeof fetch = async (input, init) => {
  seen.push({ url: String(input), body: String(init?.body) });
  if (krokiMode === 'fail') return new Response('boom stack trace', { status: 500 });
  if (krokiMode === 'throw') throw new TypeError('fetch failed');
  if (krokiMode === 'png') return new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
  return new Response(KROKI_SVG);
};

describe('servidor do renderer', () => {
  let app: Awaited<ReturnType<typeof startServer>>;
  before(async () => {
    app = await startServer({ krokiUrl: 'http://kroki:8000', fetchFn: fakeKroki });
  });
  after(() => app.close());

  const send = (path: string, body: unknown, headers: Record<string, string> = { 'content-type': 'application/json' }) =>
    fetch(app.url + path, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });

  const expectError = async (res: Response, status: number, code: string) => {
    assert.equal(res.status, status);
    const body = await res.json();
    assert.equal(body.code, code);
    assert.equal(typeof body.error, 'string');
    assert.ok(!JSON.stringify(body).includes('stack'));
  };

  describe('validação geral', () => {
    it('rejeita content-type diferente de application/json', async () => {
      await expectError(await send('/extract', '{"markdown":"x"}', { 'content-type': 'text/plain' }), 400, 'INVALID_REQUEST');
    });

    it('rejeita JSON malformado', async () => {
      await expectError(await send('/extract', '{nope'), 400, 'INVALID_REQUEST');
    });

    it('rejeita corpo que não é objeto', async () => {
      await expectError(await send('/extract', '[1]'), 400, 'INVALID_REQUEST');
    });

    it('rejeita corpo acima de 256 KB com TOO_LARGE', async () => {
      await expectError(await send('/extract', JSON.stringify({ markdown: 'a'.repeat(262_200) })), 413, 'TOO_LARGE');
    });

    it('responde 404 para rota desconhecida e 405 para método errado', async () => {
      await expectError(await fetch(app.url + '/nada'), 404, 'INVALID_REQUEST');
      await expectError(await fetch(app.url + '/extract'), 405, 'INVALID_REQUEST');
      await expectError(await fetch(app.url + '/healthz', { method: 'POST' }), 405, 'INVALID_REQUEST');
    });
  });

  describe('POST /extract', () => {
    it('rejeita markdown ausente ou de tipo errado', async () => {
      await expectError(await send('/extract', {}), 400, 'INVALID_REQUEST');
      await expectError(await send('/extract', { markdown: 3 }), 400, 'INVALID_REQUEST');
    });

    it('rejeita markdown acima de 200 KB com TOO_LARGE', async () => {
      await expectError(await send('/extract', { markdown: 'a'.repeat(204_801) }), 413, 'TOO_LARGE');
    });
  });

  describe('POST /render', () => {
    it('envia ao Kroki a diretiva de tema escuro por padrão', async () => {
      krokiMode = 'ok';
      seen.length = 0;
      const res = await send('/render', { source: 'graph TD; A-->B' });
      assert.equal(res.status, 200);
      assert.equal(seen[0]?.url, 'http://kroki:8000/mermaid/svg');
      assert.match(seen[0]?.body ?? '', /^%%\{init: .*#38BDF8.*\}%%\ngraph TD; A-->B$/s);
    });

    it('renderiza png com tema default', async () => {
      krokiMode = 'png';
      seen.length = 0;
      const res = await send('/render', { source: 'A-->B', format: 'png', theme: 'default' });
      assert.equal(res.headers.get('content-type'), 'image/png');
      assert.equal((await res.arrayBuffer()).byteLength, 4);
      assert.equal(seen[0]?.url, 'http://kroki:8000/mermaid/png');
      assert.match(seen[0]?.body ?? '', /"theme":"default"/);
    });

    it('rejeita source vazio, ausente ou de tipo errado', async () => {
      await expectError(await send('/render', { source: '' }), 400, 'INVALID_REQUEST');
      await expectError(await send('/render', {}), 400, 'INVALID_REQUEST');
    });

    it('rejeita source acima de 20000 caracteres', async () => {
      await expectError(await send('/render', { source: 'a'.repeat(20_001) }), 413, 'TOO_LARGE');
    });

    it('rejeita formato inválido e tema inválido', async () => {
      await expectError(await send('/render', { source: 'x', format: 'pdf' }), 400, 'UNSUPPORTED_FORMAT');
      await expectError(await send('/render', { source: 'x', theme: 'neon' }), 400, 'INVALID_REQUEST');
    });

    it('responde 502 RENDER_BACKEND_FAILED sem vazar detalhes do Kroki', async () => {
      krokiMode = 'fail';
      const res = await send('/render', { source: 'x' });
      assert.equal(res.status, 502);
      const text = await res.text();
      assert.ok(!text.includes('boom'));
      assert.equal(JSON.parse(text).code, 'RENDER_BACKEND_FAILED');
    });

    it('responde 502 quando o Kroki está fora do ar', async () => {
      krokiMode = 'throw';
      await expectError(await send('/render', { source: 'x' }), 502, 'RENDER_BACKEND_FAILED');
    });
  });

  describe('POST /cards/metrics', () => {
    it('aceita digest sem LangSmith', async () => {
      const res = await send('/cards/metrics', { ...sampleDigest, langsmith: null });
      assert.equal(res.status, 200);
    });

    it('rejeita digest inválido', async () => {
      const bad = [
        {},
        { ...sampleDigest, weekStart: '07/12/2026' },
        { ...sampleDigest, github: { ...sampleDigest.github, commits: -1 } },
        { ...sampleDigest, github: { ...sampleDigest.github, commits: 1.5 } },
        { ...sampleDigest, github: { ...sampleDigest.github, topRepositories: Array(6).fill({ name: 'a', commits: 1 }) } },
        { ...sampleDigest, github: { ...sampleDigest.github, topRepositories: [{ name: 1, commits: 1 }] } },
        { ...sampleDigest, github: null },
        { ...sampleDigest, langsmith: { ...sampleDigest.langsmith, errorRate: 2 } },
        { ...sampleDigest, langsmith: 'x' },
      ];
      for (const b of bad) await expectError(await send('/cards/metrics', b), 400, 'INVALID_REQUEST');
    });
  });
});
