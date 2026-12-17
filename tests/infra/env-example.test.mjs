import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const text = readFileSync('.env.example', 'utf8');
const vars = Object.fromEntries(
  text.split('\n').filter((l) => /^[A-Z0-9_]+=/.test(l)).map((l) => l.split(/=(.*)/s).slice(0, 2)),
);

describe('.env.example', () => {
  test('declara todas as variáveis do contrato C1', () => {
    const c1 = [
      'GITHUB_WEBHOOK_SECRET', 'APPROVAL_HMAC_SECRET', 'LLM_BASE_URL', 'LLM_TASK_TYPE', 'RENDERER_URL',
      'DISCORD_WEBHOOK_URL', 'LINKEDIN_API_BASE_URL', 'LINKEDIN_AUTHOR_URN', 'LINKEDIN_ACCESS_TOKEN',
      'LINKEDIN_DRY_RUN', 'GITHUB_API_BASE_URL', 'GITHUB_TOKEN', 'GITHUB_DIGEST_REPOS',
      'LANGSMITH_API_BASE_URL', 'LANGSMITH_API_KEY', 'PUBLIC_BASE_URL',
    ];
    for (const k of c1) assert.ok(k in vars, `faltando ${k}`);
  });

  test('mantém dry-run ligado e segredos só de desenvolvimento', () => {
    assert.equal(vars.LINKEDIN_DRY_RUN, 'true');
    for (const k of ['N8N_ENCRYPTION_KEY', 'POSTGRES_PASSWORD', 'APPROVAL_HMAC_SECRET', 'GITHUB_WEBHOOK_SECRET']) {
      assert.match(vars[k], /^change-me-dev-only/, `${k} não é placeholder`);
    }
  });

  test('não contém host real nem token com formato de segredo', () => {
    assert.doesNotMatch(text, /api\.linkedin\.com|discord\.com\/api\/webhooks/);
    assert.doesNotMatch(text, /ghp_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,}/);
  });

  test('LANGSMITH_API_KEY vem vazia para pular o LangSmith', () => {
    assert.equal(vars.LANGSMITH_API_KEY, '');
  });
});
