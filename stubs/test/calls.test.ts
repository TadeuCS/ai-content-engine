import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CallLog, redactHeaders, redactPath, redactValue } from '../src/calls.ts';

describe('redação de segredos', () => {
  it('redactHeaders oculta Authorization e outros cabeçalhos sensíveis', () => {
    const out = redactHeaders({ authorization: 'Bearer abc', 'x-api-key': 'k', 'x-hub-signature-256': 's', accept: 'a' });
    assert.deepEqual(out, { authorization: '[REDACTED]', 'x-api-key': '[REDACTED]', 'x-hub-signature-256': '[REDACTED]', accept: 'a' });
  });

  it('redactHeaders junta valores de cabeçalho repetido', () => {
    assert.deepEqual(redactHeaders({ accept: ['a', 'b'] }), { accept: 'a, b' });
  });

  it('redactPath oculta tokens de query e mantém o resto', () => {
    assert.equal(redactPath('/x?wait=true&token=segredo&api_key=k2'), '/x?wait=true&token=[REDACTED]&api_key=[REDACTED]');
  });

  it('redactPath não altera caminho sem query', () => {
    assert.equal(redactPath('/x'), '/x');
  });

  it('redactValue oculta token= dentro de textos aninhados', () => {
    const out = redactValue({ a: ['http://h/resume?decision=approve&token=abc123 ok'], n: 1 });
    assert.deepEqual(out, { a: ['http://h/resume?decision=approve&token=[REDACTED] ok'], n: 1 });
  });

  it('redactValue preserva null e booleanos', () => {
    assert.deepEqual(redactValue({ a: null, b: true }), { a: null, b: true });
  });
});

describe('CallLog', () => {
  const entry = { method: 'POST', path: '/p', headers: { authorization: 'Bearer z' }, body: { m: 'token=abc' } };

  it('registra chamada com data, cabeçalhos e corpo redigidos', () => {
    const log = new CallLog();
    log.record(entry);
    const [call] = log.list();
    assert.equal(call.method, 'POST');
    assert.equal(call.headersRedacted.authorization, '[REDACTED]');
    assert.deepEqual(call.body, { m: 'token=[REDACTED]' });
    assert.ok(!Number.isNaN(Date.parse(call.at)));
  });

  it('mantém no máximo o limite configurado, descartando as mais antigas (FIFO)', () => {
    const log = new CallLog({ max: 3 });
    for (let i = 0; i < 5; i++) log.record({ ...entry, path: `/p${i}` });
    assert.deepEqual(log.list().map((c) => c.path), ['/p2', '/p3', '/p4']);
  });

  it('usa limite padrão de 1000', () => {
    const log = new CallLog();
    for (let i = 0; i < 1001; i++) log.record(entry);
    assert.equal(log.list().length, 1000);
  });

  it('clear remove todas as chamadas', () => {
    const log = new CallLog();
    log.record(entry);
    log.clear();
    assert.equal(log.list().length, 0);
  });

  it('persiste JSONL em DATA_DIR sem segredos', () => {
    const dir = mkdtempSync(join(tmpdir(), 'stubs-'));
    const log = new CallLog({ dataDir: dir });
    log.record(entry);
    const lines = readFileSync(join(dir, 'calls.jsonl'), 'utf8').trim().split('\n');
    assert.equal(lines.length, 1);
    assert.ok(!lines[0].includes('Bearer z'));
    assert.equal(JSON.parse(lines[0]).path, '/p');
  });
});
