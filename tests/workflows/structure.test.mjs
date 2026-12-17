import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { WORKFLOW_FILES, loadWorkflow, edges, triggerNames, reachableFrom, nodeByName } from './graph.mjs';

const ALLOWED_TYPES = new Set(
  ['webhook', 'respondToWebhook', 'code', 'httpRequest', 'if', 'switch', 'wait', 'scheduleTrigger', 'merge', 'noOp', 'set'].map(
    (t) => `n8n-nodes-base.${t}`,
  ),
);

for (const file of WORKFLOW_FILES) {
  describe(`estrutura de ${file}`, () => {
    const wf = loadWorkflow(file);

    it('exporta os campos obrigatórios do N8N', () => {
      assert.equal(typeof wf.name, 'string');
      assert.ok(Array.isArray(wf.nodes) && wf.nodes.length > 0);
      assert.equal(typeof wf.connections, 'object');
      assert.equal(typeof wf.settings, 'object');
    });

    it('usa ids e nomes de nó únicos', () => {
      const ids = wf.nodes.map((n) => n.id);
      const names = wf.nodes.map((n) => n.name);
      assert.equal(new Set(ids).size, ids.length);
      assert.equal(new Set(names).size, names.length);
    });

    it('conecta apenas nós existentes', () => {
      const names = new Set(wf.nodes.map((n) => n.name));
      for (const e of edges(wf)) {
        assert.ok(names.has(e.from), `origem inexistente: ${e.from}`);
        assert.ok(names.has(e.to), `destino inexistente: ${e.to}`);
      }
    });

    it('alcança todos os nós a partir do trigger', () => {
      const triggers = triggerNames(wf);
      assert.equal(triggers.length, 1);
      const reached = reachableFrom(wf, triggers);
      const orphans = wf.nodes.filter((n) => !reached.has(n.name)).map((n) => n.name);
      assert.deepEqual(orphans, []);
    });

    it('usa apenas tipos de nó da allowlist com typeVersion numérico', () => {
      for (const n of wf.nodes) {
        assert.ok(ALLOWED_TYPES.has(n.type), `tipo fora da allowlist: ${n.type}`);
        assert.equal(typeof n.typeVersion, 'number');
      }
    });

    it('não usa o bloco credentials nem pinData preenchido (D2)', () => {
      assert.ok(wf.nodes.every((n) => !('credentials' in n)));
      assert.deepEqual(wf.pinData ?? {}, {});
    });

    it('exporta inativo, com fuso de São Paulo e executionOrder v1', () => {
      assert.equal(wf.active, false);
      assert.equal(wf.settings.timezone, 'America/Sao_Paulo');
      assert.equal(wf.settings.executionOrder, 'v1');
    });

    it('não contém hosts reais nem segredos literais', () => {
      const text = JSON.stringify(wf);
      assert.doesNotMatch(text, /api\.linkedin\.com/);
      assert.doesNotMatch(text, /discord\.com\/api\/webhooks/);
      assert.doesNotMatch(text, /ghp_[A-Za-z0-9]{10,}/);
      assert.doesNotMatch(text, /sk-[A-Za-z0-9]{10,}/);
      assert.doesNotMatch(text, /Bearer (?!\{\{)\S/);
    });

    it('configura toda URL de HTTP Request a partir de $env (C1)', () => {
      const http = wf.nodes.filter((n) => n.type === 'n8n-nodes-base.httpRequest');
      assert.ok(http.length > 0);
      for (const n of http) {
        assert.match(n.parameters.url, /^=\{\{\$env\./, `URL fora do padrão em ${n.name}`);
      }
    });
  });
}

describe('nós exigidos pela spec (C5)', () => {
  it('github-event-to-post contém os nós nomeados da regra C5', () => {
    const wf = loadWorkflow('github-event-to-post.json');
    for (const name of [
      'Verify signature', 'Filter event', 'Redact', 'Draft with LLM', 'Build draft', 'Discord preview',
      'Await approval', 'Verify approval token', 'Dry run?', 'Log dry run', 'Publish to LinkedIn',
    ]) {
      assert.ok(nodeByName(wf, name), `faltou o nó ${name}`);
    }
  });

  it('weekly-metrics-digest contém Schedule em segunda 09:00 e Aggregate metrics', () => {
    const wf = loadWorkflow('weekly-metrics-digest.json');
    assert.ok(nodeByName(wf, 'Aggregate metrics'));
    const schedule = wf.nodes.find((n) => n.type === 'n8n-nodes-base.scheduleTrigger');
    assert.match(JSON.stringify(schedule.parameters), /0 9 \* \* 1/);
  });
});

describe('payloads do Discord', () => {
  for (const file of WORKFLOW_FILES) {
    const wf = loadWorkflow(file);
    const discordNodes = wf.nodes.filter((n) => JSON.stringify(n.parameters).includes('DISCORD_WEBHOOK_URL'));
    it(`${file}: todo envio ao Discord usa o payloadJson dos nós construtores`, () => {
      assert.ok(discordNodes.length >= 3);
      for (const n of discordNodes) assert.match(JSON.stringify(n.parameters), /\$json\.payloadJson/);
    });
    it(`${file}: os construtores desativam menções`, () => {
      for (const name of ['Build preview', 'Build confirmation']) {
        const code = nodeByName(wf, name).parameters.jsCode;
        assert.match(code, /allowed_mentions:\s*\{\s*parse:\s*\[\]\s*\}/, `${name} sem allowed_mentions`);
      }
    });
  }
});
