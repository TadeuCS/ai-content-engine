import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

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
