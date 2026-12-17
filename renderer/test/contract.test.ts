import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { sampleDigest, validateContract } from './helpers.ts';
import { KROKI_SVG, startServer } from './server-helpers.ts';

const fakeKroki: typeof fetch = async () =>
  new Response(KROKI_SVG, { status: 200, headers: { 'content-type': 'image/svg+xml' } });

describe('contrato C3 do renderer', () => {
  let app: Awaited<ReturnType<typeof startServer>>;
  before(async () => {
    app = await startServer({ krokiUrl: 'http://kroki:8000', fetchFn: fakeKroki });
  });
  after(() => app.close());

  const post = (path: string, body: unknown) =>
    fetch(app.url + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  describe('POST /extract', () => {
    it('responde ExtractResponse válido para uma requisição válida', async () => {
      const request = { markdown: '```mermaid\ngraph TD; A-->B\n```' };
      assert.ok(validateContract('ExtractRequest', request).valid);
      const res = await post('/extract', request);
      assert.equal(res.status, 200);
      const body = await res.json();
      const check = validateContract('ExtractResponse', body);
      assert.ok(check.valid, check.errors);
      assert.deepEqual(body, { blocks: ['graph TD; A-->B'] });
    });
  });

  describe('POST /render', () => {
    it('responde image/svg+xml por padrão', async () => {
      const request = { source: 'graph TD; A-->B' };
      assert.ok(validateContract('RenderRequest', request).valid);
      const res = await post('/render', request);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('content-type'), 'image/svg+xml');
      assert.equal(await res.text(), KROKI_SVG);
    });

    it('responde ErrorResponse válido em formato não suportado', async () => {
      const res = await post('/render', { source: 'graph TD; A-->B', format: 'gif' });
      assert.equal(res.status, 400);
      const body = await res.json();
      assert.ok(validateContract('ErrorResponse', body).valid);
      assert.equal(body.code, 'UNSUPPORTED_FORMAT');
    });
  });

  describe('POST /cards/metrics', () => {
    it('aceita MetricsDigest válido e responde SVG 1200x627', async () => {
      assert.ok(validateContract('MetricsDigest', sampleDigest).valid);
      const res = await post('/cards/metrics', sampleDigest);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('content-type'), 'image/svg+xml');
      const svg = await res.text();
      assert.match(svg, /width="1200"/);
      assert.match(svg, /height="627"/);
    });
  });

  describe('GET /healthz', () => {
    it('responde { status: "ok" }', async () => {
      const res = await fetch(app.url + '/healthz');
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { status: 'ok' });
    });
  });
});
