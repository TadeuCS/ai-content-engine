import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.ts';

describe('loadConfig', () => {
  it('usa os padrões: porta 8088, bind em 127.0.0.1 e Kroki interno', () => {
    assert.deepEqual(loadConfig({}), { port: 8088, host: '127.0.0.1', krokiUrl: 'http://kroki:8000' });
  });

  it('respeita PORT, HOST e KROKI_URL do ambiente', () => {
    const cfg = loadConfig({ PORT: '9000', HOST: '0.0.0.0', KROKI_URL: 'http://k:1' });
    assert.deepEqual(cfg, { port: 9000, host: '0.0.0.0', krokiUrl: 'http://k:1' });
  });

  it('rejeita PORT inválida', () => {
    assert.throws(() => loadConfig({ PORT: 'abc' }), /PORT inválida/);
    assert.throws(() => loadConfig({ PORT: '70000' }), /PORT inválida/);
  });
});
