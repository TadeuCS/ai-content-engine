// Valida a saída de `docker compose --profile render config --format json`.
// O caminho do JSON vem de COMPOSE_JSON (gerado por scripts/test-infra.sh); sem `compose up`.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const jsonPath = process.env.COMPOSE_JSON;
const rawPath = process.env.COMPOSE_FILE ?? 'docker-compose.yml';
const compose = jsonPath ? JSON.parse(readFileSync(jsonPath, 'utf8')) : null;
const raw = readFileSync(rawPath, 'utf8');
const services = compose?.services ?? {};

const envOf = (name) => {
  const env = services[name]?.environment ?? {};
  return Array.isArray(env) ? Object.fromEntries(env.map((e) => e.split(/=(.*)/s).slice(0, 2))) : env;
};

describe('compose renderizado', () => {
  test('o JSON do compose foi fornecido', () => {
    assert.ok(compose, 'defina COMPOSE_JSON (use scripts/test-infra.sh)');
  });

  test('declara todos os serviços esperados', () => {
    for (const s of ['n8n', 'n8n-worker', 'postgres', 'redis', 'kroki', 'kroki-mermaid', 'renderer', 'stubs']) {
      assert.ok(services[s], `serviço ausente: ${s}`);
    }
  });

  test('publica portas somente em 127.0.0.1', () => {
    for (const [name, svc] of Object.entries(services)) {
      for (const p of svc.ports ?? []) {
        assert.equal(p.host_ip, '127.0.0.1', `${name} publica porta fora do loopback`);
      }
    }
  });

  test('nenhuma imagem usa :latest ou fica sem tag', () => {
    for (const [name, svc] of Object.entries(services)) {
      if (!svc.image) continue;
      assert.match(svc.image, /:[\w.-]+$/, `${name} sem tag`);
      assert.doesNotMatch(svc.image, /:latest$/, `${name} usa :latest`);
    }
  });

  test('todo serviço tem mem_limit e restart unless-stopped', () => {
    for (const [name, svc] of Object.entries(services)) {
      assert.ok(svc.mem_limit, `${name} sem mem_limit`);
      assert.equal(svc.restart, 'unless-stopped', `${name} sem restart`);
    }
  });

  test('o profile render isola kroki e kroki-mermaid', () => {
    assert.deepEqual(services.kroki.profiles, ['render']);
    assert.deepEqual(services['kroki-mermaid'].profiles, ['render']);
    assert.equal(services.renderer.profiles, undefined);
    assert.equal(services.stubs.profiles, undefined);
  });
});

describe('endurecimento de rede e privilégios', () => {
  test('kroki e kroki-mermaid ficam só em rede interna sem egress', () => {
    for (const s of ['kroki', 'kroki-mermaid']) {
      const nets = Object.keys(services[s].networks);
      assert.deepEqual(nets, ['render-isolated'], `${s} fora da rede isolada`);
    }
    assert.equal(compose.networks['render-isolated'].internal, true);
  });

  test('o renderer alcança o kroki pela rede isolada e continua na rede interna', () => {
    assert.deepEqual(Object.keys(services.renderer.networks).sort(), ['internal', 'render-isolated']);
  });

  test('renderer e stubs rodam sem capabilities e sem novos privilégios', () => {
    for (const s of ['renderer', 'stubs']) {
      assert.deepEqual(services[s].cap_drop, ['ALL'], `${s} sem cap_drop`);
      assert.ok(services[s].security_opt.includes('no-new-privileges:true'), `${s} sem no-new-privileges`);
    }
  });
});

describe('n8n em queue mode', () => {
  const critical = [
    'DB_TYPE',
    'EXECUTIONS_MODE',
    'QUEUE_BULL_REDIS_HOST',
    'N8N_ENCRYPTION_KEY',
    'GENERIC_TIMEZONE',
    'N8N_DIAGNOSTICS_ENABLED',
    'WEBHOOK_URL',
  ];

  test('main e worker compartilham as mesmas variáveis críticas', () => {
    for (const k of critical) {
      assert.ok(envOf('n8n')[k] !== undefined, `n8n sem ${k}`);
      assert.equal(envOf('n8n-worker')[k], envOf('n8n')[k], `${k} difere entre main e worker`);
    }
  });

  test('usa queue mode, postgres e o redis interno', () => {
    const e = envOf('n8n');
    assert.equal(e.EXECUTIONS_MODE, 'queue');
    assert.equal(e.DB_TYPE, 'postgresdb');
    assert.equal(e.QUEUE_BULL_REDIS_HOST, 'redis');
  });

  test('o worker roda o comando worker', () => {
    assert.deepEqual(services['n8n-worker'].command, ['worker']);
  });

  test('libera crypto e env nos nós Code somente no worker (ADR 0002)', () => {
    const w = envOf('n8n-worker');
    assert.equal(w.NODE_FUNCTION_ALLOW_BUILTIN, 'crypto');
    assert.equal(w.N8N_BLOCK_ENV_ACCESS_IN_NODE, 'false');
    const m = envOf('n8n');
    assert.equal(m.NODE_FUNCTION_ALLOW_BUILTIN, undefined);
    assert.notEqual(m.N8N_BLOCK_ENV_ACCESS_IN_NODE, 'false');
  });

  test('LINKEDIN_DRY_RUN fica true por padrão', () => {
    assert.equal(envOf('n8n-worker').LINKEDIN_DRY_RUN, 'true');
    assert.match(raw, /LINKEDIN_DRY_RUN: \$\{LINKEDIN_DRY_RUN:-true\}/);
  });

  test('N8N_ENCRYPTION_KEY e senhas são obrigatórias no compose', () => {
    assert.match(raw, /\$\{N8N_ENCRYPTION_KEY:\?/);
    assert.match(raw, /\$\{POSTGRES_PASSWORD:\?/);
    assert.match(raw, /\$\{APPROVAL_HMAC_SECRET:\?/);
    assert.match(raw, /\$\{GITHUB_WEBHOOK_SECRET:\?/);
  });

  test('o main publica a UI somente em loopback e monta os workflows', () => {
    const [port] = services.n8n.ports;
    assert.equal(port.host_ip, '127.0.0.1');
    assert.equal(port.target, 5678);
    assert.ok(services.n8n.volumes.some((v) => v.target === '/workflows' && v.read_only === true));
  });
});

describe('isolamento de ambiente entre main e worker (ADR 0002)', () => {
  const workflowText = readdirSync('workflows')
    .filter((f) => f.endsWith('.json'))
    .map((f) => readFileSync(`workflows/${f}`, 'utf8'))
    .join('\n');
  const used = new Set([...workflowText.matchAll(/\$env\.([A-Z][A-Z0-9_]*)/g)].map((m) => m[1]));
  // Infra do n8n que o worker precisa e que não é lida pelos workflows.
  const infra = new Set([
    'DB_TYPE', 'DB_POSTGRESDB_HOST', 'DB_POSTGRESDB_PORT', 'DB_POSTGRESDB_DATABASE', 'DB_POSTGRESDB_USER', 'DB_POSTGRESDB_PASSWORD',
    'EXECUTIONS_MODE', 'QUEUE_BULL_REDIS_HOST', 'QUEUE_BULL_REDIS_PORT', 'OFFLOAD_MANUAL_EXECUTIONS_TO_WORKERS',
    'N8N_ENCRYPTION_KEY', 'GENERIC_TIMEZONE', 'TZ', 'N8N_DIAGNOSTICS_ENABLED', 'WEBHOOK_URL',
    'N8N_BLOCK_ENV_ACCESS_IN_NODE', 'NODE_FUNCTION_ALLOW_BUILTIN',
  ]);

  test('os workflows leem variáveis $env (sanidade do teste)', () => {
    assert.ok(used.size >= 10);
    assert.ok(used.has('GITHUB_WEBHOOK_SECRET') && used.has('APPROVAL_HMAC_SECRET'));
  });

  test('o main não recebe nenhuma variável lida pelos workflows', () => {
    for (const k of Object.keys(envOf('n8n'))) assert.ok(!used.has(k), `main recebe ${k}`);
  });

  test('o worker recebe todas as variáveis dos workflows, inclusive o segredo do webhook (nós Code rodam no worker)', () => {
    const w = envOf('n8n-worker');
    for (const k of used) assert.ok(w[k] !== undefined, `worker sem ${k}`);
  });

  test('nenhum serviço recebe variável que não usa', () => {
    for (const k of Object.keys(envOf('n8n-worker'))) assert.ok(used.has(k) || infra.has(k), `worker recebe ${k} sem uso`);
    const mainOnly = new Set([...infra].filter((k) => !/^(N8N_BLOCK_ENV|NODE_FUNCTION)/.test(k)));
    for (const k of Object.keys(envOf('n8n'))) assert.ok(mainOnly.has(k) || k === 'N8N_SECURE_COOKIE', `main recebe ${k} sem uso`);
  });

  test('segredos de infra ficam só em main e worker, nunca em renderer, stubs, kroki ou redis', () => {
    for (const s of ['renderer', 'stubs', 'kroki', 'kroki-mermaid', 'redis']) {
      const e = envOf(s);
      for (const k of ['N8N_ENCRYPTION_KEY', 'DB_POSTGRESDB_PASSWORD', 'POSTGRES_PASSWORD', 'APPROVAL_HMAC_SECRET', 'GITHUB_WEBHOOK_SECRET']) {
        assert.equal(e[k], undefined, `${s} recebe ${k}`);
      }
    }
  });
});

describe('integração com renderer e stubs', () => {
  test('os defaults do compose apontam para os stubs internos', () => {
    const e = envOf('n8n-worker');
    assert.equal(e.LLM_BASE_URL, 'http://stubs:8099/llm');
    assert.equal(e.DISCORD_WEBHOOK_URL, 'http://stubs:8099/discord/webhook');
    assert.equal(e.LINKEDIN_API_BASE_URL, 'http://stubs:8099/linkedin');
    assert.equal(e.GITHUB_API_BASE_URL, 'http://stubs:8099/github');
    assert.equal(e.LANGSMITH_API_BASE_URL, 'http://stubs:8099/langsmith');
    assert.equal(e.RENDERER_URL, 'http://renderer:8088');
  });

  test('renderer fala com o kroki interno e stubs escuta na rede interna', () => {
    assert.equal(envOf('renderer').KROKI_URL, 'http://kroki:8000');
    assert.equal(envOf('stubs').HOST, '0.0.0.0');
    assert.equal(envOf('renderer').HOST, '0.0.0.0');
  });

  test('nenhum host real de LinkedIn ou Discord no compose', () => {
    assert.doesNotMatch(raw, /api\.linkedin\.com/);
    assert.doesNotMatch(raw, /discord\.com\/api\/webhooks/);
    assert.doesNotMatch(JSON.stringify(compose), /api\.linkedin\.com|discord\.com\/api\/webhooks/);
  });
});
