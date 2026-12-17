import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

describe('Dockerfiles de renderer e stubs', () => {
  for (const svc of ['renderer', 'stubs']) {
    const df = readFileSync(`${svc}/Dockerfile`, 'utf8');

    test(`${svc}: usa base com tag fixa e multi-stage`, () => {
      const froms = [...df.matchAll(/^FROM\s+(\S+)/gm)].map((m) => m[1]);
      assert.ok(froms.length >= 2, 'esperado multi-stage');
      for (const f of froms) assert.match(f, /:\d[\w.-]*/, `base sem tag fixa: ${f}`);
    });

    test(`${svc}: roda como usuário não-root`, () => {
      const users = [...df.matchAll(/^USER\s+(\S+)/gm)].map((m) => m[1]);
      assert.ok(users.length > 0 && !['root', '0'].includes(users.at(-1)));
    });

    test(`${svc}: expõe a porta esperada e não copia segredos`, () => {
      assert.match(df, svc === 'renderer' ? /EXPOSE 8088/ : /EXPOSE 8099/);
      assert.doesNotMatch(df, /COPY\s+.*\.env/);
    });

    test(`${svc}: .dockerignore exclui node_modules e .env`, () => {
      const ig = readFileSync(`${svc}/.dockerignore`, 'utf8');
      assert.match(ig, /node_modules/);
      assert.match(ig, /\.env/);
    });
  }
});
