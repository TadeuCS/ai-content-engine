import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const REDACTED = '[REDACTED]';
const SENSITIVE_HEADERS = new Set(['authorization', 'proxy-authorization', 'cookie', 'x-api-key', 'x-hub-signature', 'x-hub-signature-256']);
const SENSITIVE_PARAMS = 'token|access_token|api_key|apikey|key|secret|signature|sig';
const QUERY_SECRET = new RegExp(`((?:^|[?&\\s])(?:${SENSITIVE_PARAMS})=)[^&\\s)"'<>]+`, 'gi');

export interface CallRecord {
  at: string;
  method: string;
  path: string;
  headersRedacted: Record<string, string>;
  body: unknown;
}

export interface CallInput {
  method: string;
  path: string;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
}

export function redactHeaders(headers: CallInput['headers']): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) {
    if (value === undefined) continue;
    out[name] = SENSITIVE_HEADERS.has(name.toLowerCase()) ? REDACTED : [value].flat().join(', ');
  }
  return out;
}

export function redactPath(path: string): string {
  return path.replace(QUERY_SECRET, `$1${REDACTED}`);
}

export function redactValue(value: unknown): unknown {
  if (typeof value === 'string') return redactPath(value);
  if (Array.isArray(value)) return value.map(redactValue);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redactValue(v)]));
  }
  return value;
}

export class CallLog {
  private readonly entries: CallRecord[] = [];
  private readonly max: number;
  private readonly dataDir?: string;

  constructor(options: { max?: number; dataDir?: string } = {}) {
    this.max = options.max ?? 1000;
    this.dataDir = options.dataDir;
    if (this.dataDir) mkdirSync(this.dataDir, { recursive: true });
  }

  record(input: CallInput): void {
    const call: CallRecord = {
      at: new Date().toISOString(),
      method: input.method,
      path: redactPath(input.path),
      headersRedacted: redactHeaders(input.headers),
      body: redactValue(input.body),
    };
    this.entries.push(call);
    if (this.entries.length > this.max) this.entries.shift();
    if (this.dataDir) appendFileSync(join(this.dataDir, 'calls.jsonl'), JSON.stringify(call) + '\n');
  }

  list(): CallRecord[] {
    return [...this.entries];
  }

  clear(): void {
    this.entries.length = 0;
  }
}
