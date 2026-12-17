// Pipeline de CI: pinagem, permissões mínimas, gate de 90% e badges coerentes com a medição local.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { summarize, parseLog } from '../../scripts/ci-summary.mjs';

const read = (p) => readFileSync(p, 'utf8');
const ci = read('.github/workflows/ci-cd.yml');
const readme = read('README.md');

describe('workflow ci-cd.yml', () => {
  test('todas as actions estão pinadas por SHA completo', () => {
    const uses = [...ci.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1]);
    assert.ok(uses.length >= 4);
    for (const u of uses) assert.match(u, /@[0-9a-f]{40}$/, `action sem SHA: ${u}`);
  });

  test('permissões mínimas, concorrência com cancelamento e sem persistir credenciais', () => {
    assert.match(ci, /^permissions:\n {2}contents: read$/m);
    assert.match(ci, /cancel-in-progress: true/);
    const checkouts = ci.match(/actions\/checkout@/g).length;
    assert.equal(ci.match(/persist-credentials: false/g).length, checkouts);
  });

  test('jobs de lint, testes e cobertura impõem 90% e publicam o resumo', () => {
    assert.match(ci, /npm run lint/);
    assert.match(ci, /npm run test:coverage/);
    assert.equal(ci.match(/scripts\/ci-summary\.mjs/g).length, 2);
    assert.match(ci, /GITHUB_STEP_SUMMARY/);
    assert.match(ci, /if: always\(\)/);
    for (const p of ['renderer', 'stubs']) {
      assert.match(read(`${p}/package.json`), /--test-coverage-lines=90 --test-coverage-branches=90 --test-coverage-functions=90/);
    }
    assert.match(read('tests/workflows/package.json'), /--test-coverage-lines=90/);
    assert.match(read('tests/workflows/code-nodes.test.mjs'), /percent >= 90/);
  });

  test('publica relatórios como artifact', () => {
    assert.match(ci, /actions\/upload-artifact@[0-9a-f]{40}/);
  });

  test('nenhum job publica ou usa segredos', () => {
    assert.doesNotMatch(ci, /secrets\./);
  });
});

describe('badges estáticos do README', () => {
  const badges = [...readme.matchAll(/badge\/coverage%20(\w+)-([\d.]+)%25-(\w+)/g)];

  test('usam shields.io estático, nunca badge dinâmico de workflow', () => {
    assert.equal(badges.length, 3);
    assert.match(readme, /img\.shields\.io\/badge\/tests-/);
    assert.doesNotMatch(readme, /actions\/workflows\/.*badge\.svg/);
  });

  test('a cor segue a faixa de cobertura (verde >= 90)', () => {
    for (const [, name, pct, color] of badges) {
      const v = Number(pct);
      assert.equal(color, v >= 90 ? 'brightgreen' : v >= 80 ? 'yellow' : 'red', name);
    }
  });

  test('a soma dos testes do badge confere com a nota do README', () => {
    const total = Number(readme.match(/tests-(\d+)%20passing/)[1]);
    const parts = [...readme.match(/testes = ([^.\n]+)/)[1].matchAll(/(\d+) \(/g)].map((m) => Number(m[1]));
    assert.equal(parts.reduce((a, n) => a + n, 0), total);
  });
});

describe('scripts/ci-summary.mjs', () => {
  const ok = 'ℹ tests 50\nℹ pass 50\nℹ fail 0\nℹ all files   |  99.05 |    96.48 |  100.00 | \n';

  test('extrai testes e cobertura do log do node --test', () => {
    assert.deepEqual(parseLog(ok), { tests: 50, pass: 50, fail: 0, lines: 99.05, branches: 96.48, funcs: 100 });
  });

  test('aprova quando tudo passa com cobertura acima do mínimo', () => {
    const { md, problems } = summarize('renderer', ok);
    assert.deepEqual(problems, []);
    assert.match(md, /\| renderer \| 50 \| 50 \| 0 \| 99\.05% /);
  });

  test('reprova com cobertura abaixo de 90%', () => {
    const { problems } = summarize('renderer', ok.replace('99.05', '89.99'));
    assert.match(problems[0], /< 90%/);
  });

  test('reprova quando algum teste falha', () => {
    const { problems } = summarize('renderer', ok.replace('fail 0', 'fail 2'));
    assert.match(problems[0], /2 teste\(s\) falharam/);
  });

  test('reprova quando a cobertura não aparece no log', () => {
    const { problems } = summarize('renderer', 'ℹ tests 1\nℹ pass 1\nℹ fail 0\n');
    assert.match(problems[0], /cobertura não encontrada/);
  });

  test('usa a cobertura V8 total dos nós Code quando presente', () => {
    const log = '# tests 106\n# pass 106\n# fail 0\n# cobertura total (harness + nós Code): 96.8%\n';
    assert.equal(parseLog(log).lines, 96.8);
  });
});
