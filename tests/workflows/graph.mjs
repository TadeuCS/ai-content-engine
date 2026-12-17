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
 * Verifica a regra de segurança: todo caminho de um trigger até `target`
 * precisa passar por `mustPass` e entrar no alvo pelo ramo `falseOutputOf`
 * (saída 1 do IF) quando informado. Retorna a lista de violações.
 */
export function publishGuardViolations(workflow, { target, mustPass, guardIf }) {
  const all = edges(workflow);
  const violations = [];
  // Caminho que contorna `mustPass`: busca sem atravessá-lo.
  const withoutGate = { ...workflow, connections: structuredClone(workflow.connections) };
  withoutGate.connections = Object.fromEntries(
    Object.entries(withoutGate.connections).filter(([from]) => from !== mustPass),
  );
  if (reachableFrom(withoutGate, triggerNames(workflow)).has(target)) {
    violations.push(`${target} alcançável sem passar por ${mustPass}`);
  }
  // Toda aresta que chega no alvo precisa sair do ramo false (1) do IF guardIf.
  for (const e of all.filter((x) => x.to === target)) {
    if (e.from !== guardIf || e.output !== 1) {
      violations.push(`${e.from}[${e.output}] -> ${target} fora do ramo false de ${guardIf}`);
    }
  }
  return violations;
}
