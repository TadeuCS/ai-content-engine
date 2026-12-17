import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { WORKFLOW_FILES, loadWorkflow, publishGuardViolations, edges } from './graph.mjs';

const GUARD = { target: 'Publish to LinkedIn', mustPass: 'Verify approval token', guardIf: 'Dry run?' };

for (const file of WORKFLOW_FILES) {
  describe(`segurança do grafo de ${file}`, () => {
    const wf = loadWorkflow(file);

    it('só chega ao LinkedIn passando pelo token de aprovação e pelo ramo false de Dry run?', () => {
      assert.deepEqual(publishGuardViolations(wf, GUARD), []);
    });

    it('detecta a mutação que liga o trigger direto à publicação', () => {
      const mutated = structuredClone(wf);
      const trigger = mutated.nodes.find((n) => /\.(webhook|scheduleTrigger)$/.test(n.type)).name;
      mutated.connections[trigger].main[0].push({ node: GUARD.target, type: 'main', index: 0 });
      assert.notDeepEqual(publishGuardViolations(mutated, GUARD), []);
    });

    it('detecta a mutação que liga o ramo true (dry-run) à publicação', () => {
      const mutated = structuredClone(wf);
      mutated.connections['Dry run?'].main[0].push({ node: GUARD.target, type: 'main', index: 0 });
      assert.notDeepEqual(publishGuardViolations(mutated, GUARD), []);
    });
  });
}

describe('token de aprovação', () => {
  it('só segue para a decisão quando Valid decision? é verdadeiro', () => {
    for (const file of WORKFLOW_FILES) {
      const wf = loadWorkflow(file);
      const out = edges(wf).filter((e) => e.from === 'Verify approval token');
      assert.deepEqual(out.map((e) => e.to), ['Valid decision?']);
      const invalid = edges(wf).filter((e) => e.from === 'Valid decision?' && e.output === 1).map((e) => e.to);
      assert.deepEqual(invalid, ['Invalid or expired token']);
    }
  });
});
