// Executa o `jsCode` dos nós Code do N8N em node:vm, com fakes das variáveis do N8N.
import vm from 'node:vm';
import crypto from 'node:crypto';
import inspector from 'node:inspector';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadWorkflow, nodeByName } from './graph.mjs';

export const scripts = new Map(); // url -> { source, name, offset }
scripts.set(import.meta.url, { source: readFileSync(fileURLToPath(import.meta.url), 'utf8'), name: 'harness.mjs', offset: 0 });
export const session = new inspector.Session();
session.connect();
session.post('Profiler.enable');
session.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true });

export function getCodeSource(file, nodeName) {
  const node = nodeByName(loadWorkflow(file), nodeName);
  if (!node || node.type !== 'n8n-nodes-base.code') throw new Error(`Nó Code não encontrado: ${nodeName}`);
  return node.parameters.jsCode;
}

function wrapItems(items) {
  return items.map((it) => ({ json: it.json ?? it, binary: it.binary }));
}

function nodeAccessor(nodes) {
  return (name) => {
    if (!(name in nodes)) throw new Error(`Nó sem saída simulada: ${name}`);
    const items = wrapItems(nodes[name]);
    return { first: () => items[0], all: () => items, last: () => items.at(-1) };
  };
}

/**
 * Roda um nó Code. `input` é uma lista de itens ({json, binary}); `nodes` mapeia
 * nome de nó -> itens de saída (para `$('Nome')`). Retorna o resultado em JSON puro
 * (evita comparação entre realms do vm).
 */
export async function runCode(file, nodeName, { input = [{ json: {} }], env = {}, execution = {}, nodes = {}, staticData = {} } = {}) {
  return runSource(getCodeSource(file, nodeName), `${file}/${nodeName}`, { input, env, execution, nodes, staticData });
}

/** Executa um trecho de código N8N avulso (usado por runCode e pelos testes do próprio harness). */
export async function runSource(source, label, { input = [{ json: {} }], env = {}, execution = {}, nodes = {}, staticData = {} } = {}) {
  const items = wrapItems(input);
  const sandbox = {
    $input: { first: () => items[0], all: () => items, item: items[0] },
    $: nodeAccessor(nodes),
    $env: env,
    $execution: { id: '42', resumeUrl: 'http://n8n.local/webhook-waiting/42', ...execution },
    $getWorkflowStaticData: () => staticData,
    require: (id) => {
      if (id !== 'crypto') throw new Error(`módulo não permitido: ${id}`);
      return crypto;
    },
    Buffer,
    console,
    Error,
  };
  const context = vm.createContext(sandbox);
  const url = `n8n-code://${label}.js`;
  scripts.set(url, { source, name: label, offset: '(async function () {\n'.length });
  const helpers = {
    getBinaryDataBuffer: async (index, prop) => {
      const bin = items[index]?.binary?.[prop];
      if (!bin) throw new Error('binário ausente');
      return Buffer.from(bin.data, 'base64');
    },
  };
  sandbox.__helpers = helpers;
  const wrapped = `(async function () {\n${source}\n}).call({ helpers: __helpers })`;
  const script = new vm.Script(wrapped, { filename: url });
  const result = await script.runInContext(context);
  return JSON.parse(JSON.stringify(result ?? null));
}

/** Assina um corpo como o GitHub faz (X-Hub-Signature-256). */
export function signGithub(secret, rawBody) {
  return `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`;
}

/** Token de aprovação esperado pelos workflows: amarrado a execução, decisão, revisão e hash do corpo. */
export function approvalToken(secret, executionId, decision, revision, body) {
  const bodyHash = crypto.createHash('sha256').update(String(body)).digest('hex');
  return crypto.createHmac('sha256', secret).update(`${executionId}:${decision}:${revision}:${bodyHash}`).digest('hex');
}
