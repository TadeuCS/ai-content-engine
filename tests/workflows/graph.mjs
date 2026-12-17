// Utilitários de leitura dos exports N8N: carga, adjacência e busca de caminhos.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
export const WORKFLOW_FILES = ['github-event-to-post.json', 'weekly-metrics-digest.json'];

export function loadWorkflow(file) {
  return JSON.parse(readFileSync(path.join(here, '..', '..', 'workflows', file), 'utf8'));
}

export function nodeByName(workflow, name) {
  return workflow.nodes.find((n) => n.name === name);
}

/** Arestas { from, to, output } a partir de `connections`. */
export function edges(workflow) {
  const out = [];
  for (const [from, byType] of Object.entries(workflow.connections ?? {})) {
    for (const lists of Object.values(byType)) {
      lists.forEach((targets, output) => {
        for (const t of targets ?? []) out.push({ from, to: t.node, output });
      });
    }
  }
  return out;
}

export function triggerNames(workflow) {
  return workflow.nodes
    .filter((n) => /\.(webhook|scheduleTrigger)$/.test(n.type))
    .map((n) => n.name);
}

export function reachableFrom(workflow, starts) {
  const adj = new Map();
  for (const e of edges(workflow)) adj.set(e.from, [...(adj.get(e.from) ?? []), e.to]);
  const seen = new Set(starts);
  const stack = [...starts];
  while (stack.length) {
    for (const next of adj.get(stack.pop()) ?? []) {
      if (!seen.has(next)) {
        seen.add(next);
        stack.push(next);
      }
    }
  }
  return seen;
}

/**
 * Verifica a regra de segurança: nenhum caminho do trigger até `target` pode
 * contornar `mustPass` nem o ramo false (saída 1) do IF `guardIf`.
 * Retorna a lista de violações (vazia = seguro).
 */
export function publishGuardViolations(workflow, { target, mustPass, guardIf }) {
  const triggers = triggerNames(workflow);
  const violations = [];
  const without = (predicate) => {
    const copy = structuredClone(workflow);
    for (const [from, byType] of Object.entries(copy.connections)) {
      for (const lists of Object.values(byType)) {
        lists.forEach((targets, output) => {
          if (predicate(from, output)) lists[output] = [];
        });
      }
    }
    return copy;
  };
  if (reachableFrom(without((from) => from === mustPass), triggers).has(target)) {
    violations.push(`${target} alcançável sem passar por ${mustPass}`);
  }
  if (reachableFrom(without((from, output) => from === guardIf && output === 1), triggers).has(target)) {
    violations.push(`${target} alcançável sem passar pelo ramo false de ${guardIf}`);
  }
  return violations;
}
