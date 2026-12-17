// Costura entre pacotes: workflows, compose, renderer, stubs, CI e Sonar usam os mesmos nomes, portas e caminhos.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';

const read = (p) => readFileSync(p, 'utf8');
const workflowFiles = readdirSync('workflows').filter((f) => f.endsWith('.json'));
const workflowText = workflowFiles.map((f) => read(`workflows/${f}`)).join('\n');
const composeText = read('docker-compose.yml');
const envExample = read('.env.example');
const ciText = read('.github/workflows/ci-cd.yml');
const pkg = (dir) => JSON.parse(read(`${dir}/package.json`));

describe('variáveis $env dos workflows', () => {
  const used = [...new Set([...workflowText.matchAll(/\$env\.([A-Z][A-Z0-9_]*)/g)].map((m) => m[1]))];

  test('os workflows leem pelo menos as variáveis do contrato C1', () => {
    assert.ok(used.length >= 15, `poucas variáveis detectadas: ${used.length}`);
  });

  for (const name of used) {
    test(`${name} está no compose e no .env.example`, () => {
      assert.ok(composeText.includes(`${name}:`), `compose não define ${name}`);
      assert.match(envExample, new RegExp(`^${name}=`, 'm'), `.env.example não define ${name}`);
    });
  }
});

describe('caminhos HTTP dos workflows existem nos serviços', () => {
  const stubsServer = read('stubs/src/server.ts');
  const rendererServer = read('renderer/src/server.ts');

  test('o LLM, o LinkedIn e o LangSmith batem com as rotas dos stubs', () => {
    assert.match(workflowText, /LLM_BASE_URL\}\}\/api\/v1\/chat\/completions/);
    assert.ok(stubsServer.includes("'/llm/api/v1/chat/completions'"));
    assert.match(workflowText, /LINKEDIN_API_BASE_URL\}\}\/rest\/posts/);
    assert.ok(stubsServer.includes("'/linkedin/rest/posts'"));
    assert.match(workflowText, /LANGSMITH_API_BASE_URL\}\}\/api\/v1\/runs\/stats/);
    assert.ok(stubsServer.includes("'/langsmith/api/v1/runs/stats'"));
  });

  test('os caminhos do renderer usados pelos workflows são servidos', () => {
    for (const p of ['/extract', '/render', '/cards/metrics']) {
      assert.ok(workflowText.includes(`RENDERER_URL}}${p}`), `workflow não chama ${p}`);
      assert.ok(rendererServer.includes(`'POST ${p}'`), `renderer não serve ${p}`);
    }
  });

  test('as URLs padrão do compose apontam para o stubs:8099 e o renderer:8088', () => {
    for (const u of ['http://stubs:8099/llm', 'http://stubs:8099/discord/webhook', 'http://stubs:8099/linkedin', 'http://stubs:8099/github', 'http://stubs:8099/langsmith', 'http://renderer:8088']) {
      assert.ok(composeText.includes(u), `compose sem ${u}`);
      assert.ok(envExample.includes(u), `.env.example sem ${u}`);
    }
  });
});

describe('portas, healthchecks e Dockerfiles', () => {
  for (const [svc, port] of [['renderer', 8088], ['stubs', 8099]]) {
    test(`${svc}: EXPOSE, PORT e healthcheck usam ${port}`, () => {
      assert.match(read(`${svc}/Dockerfile`), new RegExp(`EXPOSE ${port}\\b`));
      assert.match(composeText, new RegExp(`PORT: "${port}"`));
      assert.match(composeText, new RegExp(`127\\.0\\.0\\.1:${port}/healthz`));
    });

    test(`${svc}: todo arquivo copiado pelo Dockerfile existe`, () => {
      const copies = [...read(`${svc}/Dockerfile`).matchAll(/^COPY\s+(?!--from)(?:--\S+\s+)*(.+?)\s+\S+$/gm)]
        .flatMap((m) => m[1].split(/\s+/))
        .filter((f) => !f.startsWith('--'));
      assert.ok(copies.length > 0);
      for (const f of copies) assert.ok(existsSync(`${svc}/${f}`), `${svc}/${f} não existe`);
    });
  }

  test('o renderer usa a porta do Kroki do compose', () => {
    assert.match(composeText, /KROKI_URL: http:\/\/kroki:8000/);
  });
});

describe('scripts npm chamados pela CI existem', () => {
  for (const dir of ['renderer', 'stubs']) {
    for (const script of ['lint', 'typecheck', 'test', 'test:coverage']) {
      test(`${dir} define "${script}"`, () => {
        assert.ok(pkg(dir).scripts?.[script], `${dir}/package.json sem ${script}`);
      });
    }
  }

  test('tests/workflows tem test:coverage com limiar de cobertura', () => {
    const cov = pkg('tests/workflows').scripts?.['test:coverage'] ?? '';
    assert.match(cov, /--experimental-test-coverage/);
    assert.match(cov, /--test-coverage-lines=90/);
  });

  test('a CI roda os workflows com test:coverage', () => {
    assert.match(ciText, /tests\/workflows[\s\S]*npm run test:coverage|npm run test:coverage[\s\S]*tests\/workflows/);
  });
});

describe('sonar-project.properties', () => {
  const sonar = read('sonar-project.properties');
  const prop = (k) => (sonar.match(new RegExp(`^${k.replace(/\./g, '\\.')}=(.*)$`, 'm')) ?? [])[1]?.split(',') ?? [];

  test('fontes e testes não se sobrepõem e existem', () => {
    const sources = prop('sonar.sources');
    const tests = prop('sonar.tests');
    assert.ok(sources.length && tests.length);
    for (const p of [...sources, ...tests]) assert.ok(existsSync(p), `${p} não existe`);
    for (const s of sources) for (const t of tests) assert.ok(!t.startsWith(s) && !s.startsWith(t), `${s} sobrepõe ${t}`);
  });

  test('declara os relatórios lcov dos pacotes', () => {
    const lcov = prop('sonar.javascript.lcov.reportPaths');
    for (const p of ['renderer/coverage/lcov.info', 'stubs/coverage/lcov.info']) assert.ok(lcov.includes(p), `sem ${p}`);
  });
});

describe('README raiz', () => {
  const readme = read('README.md');
  test('documenta cada pacote e os comandos de teste', () => {
    for (const s of ['renderer/', 'stubs/', 'workflows/', 'tests/infra', 'test:coverage']) assert.ok(readme.includes(s), `README sem ${s}`);
  });
});
