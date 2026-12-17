import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readConfig } from '../src/main.ts';

describe('readConfig', () => {
  it('usa 127.0.0.1:8099 por padrão', () => {
    assert.deepEqual(readConfig({}), { host: '127.0.0.1', port: 8099, dataDir: undefined });
  });
  it('lê HOST, PORT e DATA_DIR do ambiente', () => {
    assert.deepEqual(readConfig({ HOST: '0.0.0.0', PORT: '9000', DATA_DIR: '/d' }), { host: '0.0.0.0', port: 9000, dataDir: '/d' });
  });
  it('rejeita PORT inválida', () => {
    assert.throws(() => readConfig({ PORT: 'abc' }), /PORT/);
  });
});
