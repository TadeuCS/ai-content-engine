import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer, type ServerOptions } from '../src/server.ts';

const require = createRequire(import.meta.url);
const Ajv2020 = require('ajv/dist/2020').default;
const addFormats = require('ajv-formats');

const schemaPath = fileURLToPath(new URL('../../contracts/renderer-api.schema.json', import.meta.url));
const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));

const ajv = new Ajv2020({ allErrors: true });
addFormats(ajv);
ajv.addSchema(schema);

/** Valida um valor contra uma definição de `$defs` do contrato C3. */
export function validateContract(def: string, value: unknown): { valid: boolean; errors: string } {
  const validate = ajv.getSchema(`${schema.$id}#/$defs/${def}`);
  const valid = validate(value) as boolean;
  return { valid, errors: ajv.errorsText(validate.errors) };
}

export const KROKI_SVG = '<svg xmlns="http://www.w3.org/2000/svg"><g/></svg>';

export type FakeFetch = typeof fetch;

export async function startServer(options: ServerOptions): Promise<{ url: string; close: () => Promise<void> }> {
  const server: Server = createServer(options);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

export const sampleDigest = {
  weekStart: '2026-12-07',
  weekEnd: '2026-12-13',
  github: {
    commits: 42,
    pullRequestsMerged: 7,
    releases: 1,
    topRepositories: [
      { name: 'TadeuCS/guardian-crm', commits: 30 },
      { name: 'TadeuCS/llm-router', commits: 12 },
    ],
  },
  langsmith: { runs: 1234, errorRate: 0.0123, p95LatencyMs: 850.5, totalCostUsd: 3.456 },
};
