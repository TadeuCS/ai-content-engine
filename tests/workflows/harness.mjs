// Executa o `jsCode` dos nós Code do N8N em node:vm, com fakes das variáveis do N8N.
import vm from 'node:vm';
import crypto from 'node:crypto';
import inspector from 'node:inspector';
import { loadWorkflow, nodeByName } from './graph.mjs';

const scripts = new Map(); // url -> { source, name }
let session = null;

function startCoverage() {
  if (session) return;
  session = new inspector.Session();
  session.connect();
  session.post('Profiler.enable');
  session.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
}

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
  startCoverage();
  const source = getCodeSource(file, nodeName);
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
  const url = `n8n-code://${file}/${nodeName}.js`;
  scripts.set(url, { source, name: `${file}:${nodeName}` });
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

/** Token de aprovação esperado pelos workflows. */
export function approvalToken(secret, executionId, decision) {
  return crypto.createHmac('sha256', secret).update(`${executionId}:${decision}`).digest('hex');
}

/** Cobertura (por caractere) dos trechos Code executados, via V8 precise coverage. */
export function codeCoverageReport() {
  if (!session) return { percent: 0, perNode: [] };
  let coverage;
  session.post('Profiler.takePreciseCoverage', (err, res) => {
    if (err) throw err;
    coverage = res.result;
  });
  const perNode = [];
  for (const entry of coverage.filter((c) => scripts.has(c.url))) {
    const { source, name } = scripts.get(entry.url);
    const offset = '(async function () {\n'.length;
    const counts = new Int32Array(source.length + offset + 64).fill(-1);
    for (const fn of entry.functions) {
      for (const r of fn.ranges) counts.fill(r.count, r.startOffset, r.endOffset);
    }
    let total = 0;
    let covered = 0;
    for (let i = 0; i < source.length; i += 1) {
      if (/\s/.test(source[i])) continue;
      total += 1;
      if (counts[i + offset] !== 0) covered += 1;
    }
    perNode.push({ name, total, covered });
  }
  const total = perNode.reduce((a, n) => a + n.total, 0);
  const covered = perNode.reduce((a, n) => a + n.covered, 0);
  return { percent: total ? (covered / total) * 100 : 0, perNode };
}
