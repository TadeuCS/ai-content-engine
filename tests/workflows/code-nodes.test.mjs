import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runCode, runSource, signGithub, approvalToken } from './harness.mjs';
import { codeCoverageReport } from './coverage.mjs';

const GH = 'github-event-to-post.json';
const WK = 'weekly-metrics-digest.json';
const fixture = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), 'utf8'));
const SECRET = 'change-me-dev-only';
const long = (n) => 'Texto técnico em português. '.repeat(Math.ceil(n / 28)).slice(0, n);

async function verify(payload, { secret = SECRET, signWith = SECRET, headers = {}, tamper = false } = {}) {
  const raw = Buffer.from(JSON.stringify(payload));
  const h = { 'x-hub-signature-256': signGithub(signWith, raw), 'x-github-event': 'push', 'x-github-delivery': 'd-1', ...headers };
  const body = tamper ? Buffer.concat([raw, Buffer.from(' ')]) : raw;
  return runCode(GH, 'Verify signature', {
    input: [{ json: { headers: h }, binary: { data: { data: body.toString('base64') } } }],
    env: { GITHUB_WEBHOOK_SECRET: secret },
  });
}

describe('Verify signature', () => {
  it('aceita assinatura HMAC válida e devolve o payload', async () => {
    const [{ json }] = await verify(fixture('push-feat'));
    assert.equal(json.valid, true);
    assert.equal(json.event, 'push');
    assert.equal(json.deliveryId, 'd-1');
    assert.equal(json.payload.repository.full_name, 'example-org/sample-service');
  });
  it('rejeita assinatura feita com outro segredo', async () => {
    const [{ json }] = await verify(fixture('push-feat'), { signWith: 'other' });
    assert.equal(json.valid, false);
    assert.equal(json.payload, null);
  });
  it('rejeita corpo adulterado', async () => {
    const [{ json }] = await verify(fixture('push-feat'), { tamper: true });
    assert.equal(json.valid, false);
  });
  it('rejeita cabeçalho ausente', async () => {
    const [{ json }] = await verify(fixture('push-feat'), { headers: { 'x-hub-signature-256': '' } });
    assert.equal(json.valid, false);
  });
  it('rejeita quando o segredo não está configurado', async () => {
    const [{ json }] = await verify(fixture('push-feat'), { secret: '' });
    assert.equal(json.valid, false);
  });
  it('rejeita assinatura válida sobre corpo que não é JSON', async () => {
    const raw = Buffer.from('not json');
    const [{ json }] = await runCode(GH, 'Verify signature', {
      input: [{ json: { headers: { 'x-hub-signature-256': signGithub(SECRET, raw) } }, binary: { data: { data: raw.toString('base64') } } }],
      env: { GITHUB_WEBHOOK_SECRET: SECRET },
    });
    assert.equal(json.valid, false);
    assert.equal(json.deliveryId, null);
  });
  it('rejeita requisição sem corpo binário', async () => {
    await assert.rejects(() => runCode(GH, 'Verify signature', { input: [{ json: {} }], env: { GITHUB_WEBHOOK_SECRET: SECRET } }));
  });
});

async function filter(event, payload, deliveryId = 'd-1', staticData = {}) {
  const [{ json }] = await runCode(GH, 'Filter event', {
    input: [{ json: { valid: true, event, deliveryId, payload } }],
    staticData,
  });
  return json;
}

describe('Filter event', () => {
  it('aceita push com commit feat: na branch default', async () => {
    const r = await filter('push', fixture('push-feat'));
    assert.equal(r.accepted, true);
    assert.equal(r.source, 'push');
    assert.equal(r.repository, 'example-org/sample-service');
  });
  it('classifica push com arquivo em docs/adr/ como adr', async () => {
    const r = await filter('push', fixture('push-adr'));
    assert.equal(r.accepted, true);
    assert.equal(r.source, 'adr');
  });
  it('ignora push chore sem ADR', async () => {
    const r = await filter('push', fixture('push-chore'));
    assert.equal(r.accepted, false);
  });
  it('ignora push fora da branch default', async () => {
    const p = fixture('push-feat');
    p.ref = 'refs/heads/feature/x';
    assert.equal((await filter('push', p)).accepted, false);
  });
  it('aceita pull_request fechado e mesclado', async () => {
    const r = await filter('pull_request', fixture('pull-request-merged'));
    assert.equal(r.accepted, true);
    assert.equal(r.source, 'pull_request');
  });
  it('ignora pull_request fechado sem merge', async () => {
    const p = fixture('pull-request-merged');
    p.pull_request.merged = false;
    assert.equal((await filter('pull_request', p)).accepted, false);
  });
  it('aceita release publicada e ignora release em rascunho', async () => {
    assert.equal((await filter('release', fixture('release-published'))).source, 'release');
    const draft = fixture('release-published');
    draft.action = 'created';
    assert.equal((await filter('release', draft)).accepted, false);
  });
  it('ignora eventos de outros tipos', async () => {
    assert.equal((await filter('issues', {})).accepted, false);
  });
  it('ignora a segunda entrega com o mesmo X-GitHub-Delivery', async () => {
    const store = {};
    assert.equal((await filter('push', fixture('push-feat'), 'dup', store)).accepted, true);
    const second = await filter('push', fixture('push-feat'), 'dup', store);
    assert.equal(second.accepted, false);
    assert.equal(second.reason, 'duplicate');
  });
  it('guarda no máximo 500 ids em ordem FIFO', async () => {
    const store = { seen: Array.from({ length: 500 }, (_, i) => `old-${i}`) };
    await filter('push', fixture('push-feat'), 'new', store);
    assert.equal(store.seen.length, 500);
    assert.equal(store.seen[0], 'old-1');
    assert.equal(store.seen.at(-1), 'new');
  });
  it('propaga a rejeição quando a assinatura não foi válida', async () => {
    const [{ json }] = await runCode(GH, 'Filter event', { input: [{ json: { valid: false } }] });
    assert.equal(json.accepted, false);
  });
});

async function redact(source, payload) {
  const [{ json }] = await runCode(GH, 'Redact', {
    input: [{ json: { accepted: true, source, deliveryId: 'd-1', repository: 'example-org/sample-service', payload } }],
  });
  return json;
}

describe('Redact', () => {
  it('remove tokens do contexto e do markdown de PR', async () => {
    const r = await redact('pull_request', fixture('pull-request-merged'));
    assert.doesNotMatch(r.context, /ghp_/);
    assert.doesNotMatch(r.markdown, /ghp_/);
    assert.match(r.context, /\[REDACTED\]/);
    assert.equal(r.link, 'https://github.com/example-org/sample-service/pull/7');
    assert.match(r.markdown, /```mermaid/);
    assert.equal(r.revision, 0);
  });
  it('resume push com mensagens e arquivos de ADR', async () => {
    const r = await redact('adr', fixture('push-adr'));
    assert.match(r.context, /docs\/adr\/0001-queue-mode\.md/);
    assert.equal(r.link, 'https://github.com/example-org/sample-service/commit/def456');
  });
  it('cai no compare quando não há head_commit e descarta links não https', async () => {
    const p = fixture('push-feat');
    delete p.head_commit;
    assert.equal((await redact('push', p)).link, p.compare);
    p.compare = 'http://insecure';
    assert.equal((await redact('push', p)).link, null);
  });
  it('resume release com tag e corpo', async () => {
    const r = await redact('release', fixture('release-published'));
    assert.match(r.context, /v1\.2\.0/);
    assert.equal(r.link, 'https://github.com/example-org/sample-service/releases/tag/v1.2.0');
  });
  it('limita o contexto a 6000 caracteres', async () => {
    const p = fixture('pull-request-merged');
    p.pull_request.body = 'x'.repeat(20000);
    assert.ok((await redact('pull_request', p)).context.length <= 6000);
  });
  it('remove os principais formatos de segredo', async () => {
    const p = fixture('pull-request-merged');
    p.pull_request.body = [
      'sk-abcdefghijklmnopqrstuvwxyz', 'AKIA' + 'ABCDEFGHIJKLMNOP', 'Bearer abcdefghijklmnop.qrstuv', 'password: hunter2hunter2',
      'xoxb-123456789012-abcdefghij', '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----',
      'https://discord.com/api/webhooks/123/abcdefghijklmnop', 'github_pat_ABCDEFGHIJKLMNOPQRSTUVWX',
    ].join('\n');
    const r = await redact('pull_request', p);
    for (const leak of ['sk-abc', 'AKIA', 'abcdefghijklmnop.qrstuv', 'hunter2', 'xoxb-', 'BEGIN PRIVATE', 'webhooks/123', 'github_pat_']) {
      assert.ok(!r.context.includes(leak), `vazou ${leak}`);
    }
  });
});

const base = { source: 'push', deliveryId: 'd-1', repository: 'example-org/sample-service', link: 'https://github.com/example-org/sample-service', context: 'commit feat: retry', markdown: '', revision: 0, note: '' };

describe('Prepare prompt', () => {
  it('monta o prompt com system prompt do doc 03 e o evento, usando taskType padrão', async () => {
    const [{ json }] = await runCode(GH, 'Prepare prompt', { input: [{ json: base }], nodes: { Redact: [{ json: base }] }, env: {} });
    assert.match(json.prompt, /AI Engineer Specialist brasileiro/);
    assert.match(json.prompt, /commit feat: retry/);
    assert.equal(json.taskType, 'summarization');
    assert.equal(json.revision, 0);
  });
  it('inclui rascunho anterior e nota redigida na revisão e respeita LLM_TASK_TYPE', async () => {
    const input = { json: { draft: { body: 'rascunho antigo' }, note: 'mais detalhe token=abcdefghijkl', revision: 1 } };
    const [{ json }] = await runCode(GH, 'Prepare prompt', { input: [input], nodes: { Redact: [{ json: base }] }, env: { LLM_TASK_TYPE: 'reasoning' } });
    assert.match(json.prompt, /rascunho antigo/);
    assert.match(json.prompt, /mais detalhe/);
    assert.doesNotMatch(json.prompt, /abcdefghijkl/);
    assert.equal(json.taskType, 'reasoning');
    assert.equal(json.revision, 1);
  });
});

async function buildDraft(content, env = {}, src = base, revision = 0, file = GH, srcName = 'Redact') {
  const [{ json }] = await runCode(file, 'Build draft', {
    input: [{ json: { content } }],
    nodes: { 'Prepare prompt': [{ json: { revision } }], [srcName]: [{ json: src }] },
    env,
  });
  return json;
}

describe('Build draft', () => {
  const post = `Hook forte sobre retry com jitter\n\n${long(900)}\n\nQual estratégia você usa?\n\n#AIEngineering #Java #Java #retry-x`;
  it('gera um PostDraft C2 com 4 hashtags normalizadas e dryRun true por padrão', async () => {
    const r = await buildDraft(post);
    assert.equal(r.draft.title, 'Hook forte sobre retry com jitter');
    assert.equal(r.draft.hashtags.length, 4);
    assert.deepEqual(r.draft.hashtags.slice(0, 3), ['#AIEngineering', '#Java', '#retry']);
    assert.ok(r.draft.hashtags.every((h) => /^#[A-Za-z0-9]+$/.test(h)));
    assert.equal(r.draft.dryRun, true);
    assert.equal(r.draft.source, 'push');
    assert.equal(r.draft.revision, 0);
    assert.equal(r.draft.imageUrl, null);
    assert.doesNotMatch(r.draft.body, /#AIEngineering/);
    assert.deepEqual(Object.keys(r.draft).sort(), ['body', 'deliveryId', 'dryRun', 'hashtags', 'imageUrl', 'link', 'repository', 'revision', 'source', 'title']);
  });
  it('só desliga dryRun com LINKEDIN_DRY_RUN exatamente "false"', async () => {
    assert.equal((await buildDraft(post, { LINKEDIN_DRY_RUN: 'false' })).draft.dryRun, false);
    assert.equal((await buildDraft(post, { LINKEDIN_DRY_RUN: 'FALSE' })).draft.dryRun, true);
    assert.equal((await buildDraft(post, { LINKEDIN_DRY_RUN: '0' })).draft.dryRun, true);
  });
  it('corta o corpo em 3000 caracteres e o título em 120', async () => {
    const r = await buildDraft(`${'T'.repeat(200)}\n${long(5000)}`);
    assert.equal(r.draft.body.length, 3000);
    assert.equal(r.draft.title.length, 120);
  });
  it('falha quando o conteúdo é curto demais para o contrato', async () => {
    await assert.rejects(() => buildDraft('curto demais #A'));
  });
  it('falha quando o LLM não devolve content', async () => {
    await assert.rejects(() => buildDraft(undefined));
  });
  it('marca hasMarkdown quando o contexto tem bloco mermaid', async () => {
    const r = await buildDraft(post, {}, { ...base, markdown: '```mermaid\nflowchart LR\nA-->B\n```' });
    assert.equal(r.hasMarkdown, true);
    assert.equal((await buildDraft(post)).hasMarkdown, false);
  });
  it('propaga a revisão do Prepare prompt', async () => {
    assert.equal((await buildDraft(post, {}, base, 2)).draft.revision, 2);
  });
  it('gera draft do digest semanal sem repositório nem link', async () => {
    const weekly = { ...base, source: 'weekly', repository: null, link: null };
    const r = await buildDraft(post, {}, weekly, 0, WK, 'Aggregate metrics');
    assert.equal(r.draft.source, 'weekly');
    assert.equal(r.draft.link, null);
  });
});

describe('Pick diagram', () => {
  it('escolhe o primeiro bloco não vazio', async () => {
    const [{ json }] = await runCode(GH, 'Pick diagram', { input: [{ json: { blocks: ['  ', 'flowchart LR\nA-->B', 'graph TD'] } }] });
    assert.deepEqual(json, { source: 'flowchart LR\nA-->B', hasDiagram: true });
  });
  it('indica ausência de diagrama', async () => {
    const [{ json }] = await runCode(GH, 'Pick diagram', { input: [{ json: { blocks: [] } }] });
    assert.deepEqual(json, { source: null, hasDiagram: false });
    const [{ json: none }] = await runCode(GH, 'Pick diagram', { input: [{ json: {} }] });
    assert.equal(none.hasDiagram, false);
  });
});

const draftOf = (over = {}) => ({
  source: 'push', deliveryId: 'd-1', repository: 'example-org/sample-service', title: 'Titulo', body: long(600),
  hashtags: ['#A', '#B', '#C', '#D'], link: 'https://github.com/example-org/sample-service', imageUrl: null, revision: 0, dryRun: true, ...over,
});

async function preview(file, { binary, draft = draftOf(), env = { APPROVAL_HMAC_SECRET: SECRET } } = {}) {
  const [item] = await runCode(file, 'Build preview', {
    input: [{ json: {}, binary }],
    nodes: { 'Build draft': [{ json: { draft } }] },
    env,
  });
  return item;
}

describe('Build preview', () => {
  it('cria embed com três links assinados e respeita os limites do Discord', async () => {
    const { json } = await preview(GH);
    const payload = JSON.parse(json.payloadJson);
    const embed = payload.embeds[0];
    assert.ok(embed.title.length <= 256 && embed.description.length <= 4096);
    const links = [...embed.fields[0].value.matchAll(/\(([^)]+)\)/g)].map((m) => new URL(m[1]));
    assert.equal(links.length, 3);
    for (const url of links) {
      const decision = url.searchParams.get('decision');
      assert.equal(url.searchParams.get('token'), approvalToken(SECRET, '42', decision, 0, draftOf().body));
      assert.ok(url.href.startsWith('http://n8n.local/webhook-waiting/42?'));
    }
    assert.deepEqual(links.map((u) => u.searchParams.get('decision')), ['approve', 'discard', 'revise']);
    assert.ok(links[2].searchParams.get('note').length > 0);
    assert.equal(json.hasImage, false);
    assert.equal(embed.image, undefined);
  });
  it('anexa a imagem PNG e referencia attachment://', async () => {
    const binary = { data: { data: 'AAAA', mimeType: 'image/png', fileName: 'x.png' } };
    const item = await preview(GH, { binary });
    assert.equal(item.json.hasImage, true);
    assert.equal(JSON.parse(item.json.payloadJson).embeds[0].image.url, 'attachment://diagram.png');
    assert.equal(item.binary.data.fileName, 'diagram.png');
  });
  it('anexa SVG sem referenciar como imagem do embed', async () => {
    const item = await preview(WK, { binary: { data: { data: 'AAAA', mimeType: 'image/svg+xml' } } });
    assert.equal(item.json.hasImage, true);
    assert.equal(JSON.parse(item.json.payloadJson).embeds[0].image, undefined);
    assert.equal(item.binary.data.fileName, 'card.svg');
  });
  it('mostra o aviso de dry-run e a revisão no rodapé', async () => {
    const f = JSON.parse((await preview(GH, { draft: draftOf({ revision: 1, dryRun: false }) })).json.payloadJson).embeds[0].footer.text;
    assert.match(f, /revisão 1\/2/);
    assert.doesNotMatch(f, /dry-run/);
    const g = JSON.parse((await preview(GH)).json.payloadJson).embeds[0].footer.text;
    assert.match(g, /dry-run/);
  });
  it('desativa menções e nunca coloca texto do LLM em content', async () => {
    const draft = draftOf({ title: '@everyone Titulo do LLM' });
    for (const file of [GH, WK]) {
      const payload = JSON.parse((await preview(file, { draft })).json.payloadJson);
      assert.deepEqual(payload.allowed_mentions, { parse: [] });
      assert.equal(payload.content.includes('@everyone'), false);
      assert.equal(payload.embeds[0].title, '@everyone Titulo do LLM');
    }
  });
  it('falha sem APPROVAL_HMAC_SECRET', async () => {
    await assert.rejects(() => preview(GH, { env: {} }));
  });
});

async function approval(query, { draft = draftOf(), execId = '42', env = { APPROVAL_HMAC_SECRET: SECRET } } = {}) {
  const [{ json }] = await runCode(GH, 'Verify approval token', {
    input: [{ json: { query } }],
    execution: { id: execId },
    nodes: { 'Build preview': [{ json: { draft } }] },
    env,
  });
  return json;
}

const BODY = draftOf().body;

describe('Verify approval token', () => {
  it('aceita token válido para cada decisão', async () => {
    for (const decision of ['approve', 'discard', 'revise']) {
      const r = await approval({ decision, token: approvalToken(SECRET, '42', decision, 0, BODY), note: 'ajuste' });
      assert.equal(r.valid, true);
      assert.equal(r.decision, decision);
      assert.equal(r.draft.title, 'Titulo');
    }
  });
  it('rejeita token de outra decisão (replay entre ações)', async () => {
    const r = await approval({ decision: 'approve', token: approvalToken(SECRET, '42', 'discard', 0, BODY) });
    assert.equal(r.valid, false);
    assert.equal(r.decision, null);
  });
  it('rejeita token adulterado, vazio ou de outra execução', async () => {
    const good = approvalToken(SECRET, '42', 'approve', 0, BODY);
    assert.equal((await approval({ decision: 'approve', token: `${good.slice(0, -1)}z` })).valid, false);
    assert.equal((await approval({ decision: 'approve', token: '' })).valid, false);
    assert.equal((await approval({ decision: 'approve', token: approvalToken(SECRET, '43', 'approve', 0, BODY) })).valid, false);
  });
  it('rejeita decisão desconhecida mesmo com token coerente', async () => {
    assert.equal((await approval({ decision: 'publish', token: approvalToken(SECRET, '42', 'publish', 0, BODY) })).valid, false);
  });
  it('rejeita o link da revisão anterior depois de uma nova revisão (replay)', async () => {
    const old = approvalToken(SECRET, '42', 'approve', 0, BODY);
    const current = draftOf({ revision: 1, body: 'corpo revisado' });
    assert.equal((await approval({ decision: 'approve', token: old }, { draft: current })).valid, false);
    assert.equal((await approval({ decision: 'approve', token: approvalToken(SECRET, '42', 'approve', 1, 'corpo revisado') }, { draft: current })).valid, true);
  });
  it('rejeita token quando o corpo do rascunho atual foi alterado', async () => {
    const token = approvalToken(SECRET, '42', 'approve', 0, BODY);
    assert.equal((await approval({ decision: 'approve', token }, { draft: draftOf({ body: `${BODY} alterado` }) })).valid, false);
  });
  it('rejeita token da mesma revisão com decisão trocada', async () => {
    const token = approvalToken(SECRET, '42', 'revise', 0, BODY);
    assert.equal((await approval({ decision: 'approve', token })).valid, false);
  });
  it('trata expiração (sem query) como inválido', async () => {
    assert.equal((await approval(undefined)).valid, false);
  });
  it('rejeita tudo sem segredo configurado', async () => {
    const r = await approval({ decision: 'approve', token: approvalToken('', '42', 'approve', 0, BODY) }, { env: {} });
    assert.equal(r.valid, false);
  });
  it('limita o tamanho da nota', async () => {
    const r = await approval({ decision: 'revise', token: approvalToken(SECRET, '42', 'revise', 0, BODY), note: 'n'.repeat(900) });
    assert.equal(r.note.length, 500);
  });
});

describe('Check revisions', () => {
  const run = (revision) => runCode(GH, 'Check revisions', { input: [{ json: { decision: 'revise', note: 'x', draft: draftOf({ revision }), revision } }] });
  it('permite revisar e incrementa o contador', async () => {
    const [{ json }] = await run(0);
    assert.equal(json.canRevise, true);
    assert.equal(json.revision, 1);
    assert.equal(json.note, 'x');
  });
  it('permite a segunda revisão', async () => {
    assert.equal((await run(1))[0].json.revision, 2);
  });
  it('bloqueia depois de 2 revisões', async () => {
    const [{ json }] = await run(2);
    assert.equal(json.canRevise, false);
  });
});

describe('Log dry run e confirmação', () => {
  it('registra o dry-run sem montar nenhuma chamada de rede', async () => {
    const [{ json }] = await runCode(GH, 'Log dry run', { input: [{ json: { draft: draftOf() } }] });
    assert.equal(json.published, false);
    assert.equal(json.dryRun, true);
    assert.match(json.message, /dry-run/i);
  });
  it('confirma dry-run no Discord sem afirmar publicação', async () => {
    const [{ json }] = await runCode(GH, 'Build confirmation', {
      input: [{ json: { published: false, dryRun: true, message: 'm' } }],
      nodes: { 'Verify approval token': [{ json: { draft: draftOf() } }] },
    });
    assert.match(JSON.parse(json.payloadJson).content, /dry-run/i);
  });
  it('mantém o título do LLM fora de content e desativa menções na confirmação', async () => {
    const draft = draftOf({ title: '@everyone @here Titulo' });
    for (const file of [GH, WK]) {
      const [{ json }] = await runCode(file, 'Build confirmation', {
        input: [{ json: { published: false, dryRun: true } }],
        nodes: { 'Verify approval token': [{ json: { draft } }] },
      });
      const payload = JSON.parse(json.payloadJson);
      assert.deepEqual(payload.allowed_mentions, { parse: [] });
      assert.doesNotMatch(payload.content, /@everyone|@here|Titulo/);
      assert.equal(payload.embeds[0].title, '@everyone @here Titulo');
    }
  });
  it('confirma publicação com o id devolvido pelo LinkedIn', async () => {
    const [{ json }] = await runCode(GH, 'Build confirmation', {
      input: [{ json: { statusCode: 201, headers: { 'x-restli-id': 'urn:li:share:stub-1' } } }],
      nodes: { 'Verify approval token': [{ json: { draft: draftOf({ dryRun: false }) } }] },
    });
    assert.match(JSON.parse(json.payloadJson).content, /urn:li:share:stub-1/);
  });
  it('confirma publicação mesmo sem o cabeçalho x-restli-id', async () => {
    const [{ json }] = await runCode(GH, 'Build confirmation', {
      input: [{ json: { statusCode: 201, headers: {} } }],
      nodes: { 'Verify approval token': [{ json: { draft: draftOf({ dryRun: false }) } }] },
    });
    assert.match(JSON.parse(json.payloadJson).content, /n\/d/);
  });
});

describe('List repos', () => {
  it('gera um item por repositório com janela de 7 dias', async () => {
    const out = await runCode(WK, 'List repos', {
      input: [{ json: {} }],
      env: { GITHUB_DIGEST_REPOS: ' a/b, c/d ,,' },
      execution: { now: '2026-12-14T12:00:00.000Z' },
    });
    assert.deepEqual(out.map((i) => i.json.repo), ['a/b', 'c/d']);
    assert.match(out[0].json.since, /^\d{4}-\d{2}-\d{2}T/);
    assert.ok(out[0].json.weekStart < out[0].json.weekEnd);
  });
  it('não gera itens sem GITHUB_DIGEST_REPOS', async () => {
    assert.deepEqual(await runCode(WK, 'List repos', { env: {} }), []);
  });
  it('ignora nomes de repositório fora do formato owner/name', async () => {
    const out = await runCode(WK, 'List repos', { env: { GITHUB_DIGEST_REPOS: 'ok/repo,../etc/passwd,x' } });
    assert.deepEqual(out.map((i) => i.json.repo), ['ok/repo']);
  });
});

const window = { weekStart: '2026-12-07', weekEnd: '2026-12-14', since: '2026-12-07T00:00:00.000Z' };
const commit = (repo) => ({ commit: { message: 'm' }, html_url: `https://github.com/${repo}/commit/1` });
const pr = (repo, mergedAt) => ({ merged_at: mergedAt, base: { repo: { full_name: repo } } });
const rel = (repo, at) => ({ tag_name: 'v1', published_at: at, html_url: `https://github.com/${repo}/releases/tag/v1` });

async function aggregate(github, input) {
  const [{ json }] = await runCode(WK, 'Aggregate metrics', {
    input: input ?? github.map((json) => ({ json })),
    nodes: { 'List repos': [{ json: window }], 'Merge GitHub data': github.map((json) => ({ json })) },
    env: {},
  });
  return json;
}

describe('Aggregate metrics', () => {
  it('conta commits, PRs mesclados na semana e releases; ordena os top repositórios', async () => {
    const r = await aggregate([
      commit('o/a'), commit('o/a'), commit('o/b'), pr('o/a', '2026-12-10T10:00:00Z'), pr('o/a', '2026-11-01T10:00:00Z'), pr('o/a', null),
      rel('o/a', '2026-12-09T10:00:00Z'), rel('o/a', '2026-10-01T10:00:00Z'), {},
    ]);
    assert.equal(r.digest.github.commits, 3);
    assert.equal(r.digest.github.pullRequestsMerged, 1);
    assert.equal(r.digest.github.releases, 1);
    assert.deepEqual(r.digest.github.topRepositories, [{ name: 'o/a', commits: 2 }, { name: 'o/b', commits: 1 }]);
    assert.equal(r.digest.weekStart, '2026-12-07');
    assert.equal(r.digest.langsmith, null);
    assert.equal(r.source, 'weekly');
    assert.match(r.context, /3 commits/);
  });
  it('lida com semana vazia', async () => {
    const r = await aggregate([{}]);
    assert.deepEqual(r.digest.github, { commits: 0, pullRequestsMerged: 0, releases: 0, topRepositories: [] });
    assert.match(r.context, /sem atividade/i);
  });
  it('limita top repositórios a 5', async () => {
    const items = Array.from({ length: 7 }, (_, i) => commit(`o/r${i}`));
    assert.equal((await aggregate(items)).digest.github.topRepositories.length, 5);
  });
  it('inclui LangSmith quando a resposta chega no input', async () => {
    const r = await aggregate([commit('o/a')], [{ json: { run_count: 120, error_rate: 1.4, latency_p95_ms: 850.5, total_cost: 0.1234 } }]);
    assert.deepEqual(r.digest.langsmith, { runs: 120, errorRate: 1, p95LatencyMs: 850.5, totalCostUsd: 0.1234 });
    assert.match(r.context, /120 execuções/);
  });
  it('ignora resposta LangSmith malformada', async () => {
    const r = await aggregate([commit('o/a')], [{ json: { run_count: 'x' } }]);
    assert.equal(r.digest.langsmith, null);
  });
});

describe('Build LinkedIn request', () => {
  it('monta o corpo da API com texto, link e hashtags, só texto', async () => {
    const [{ json }] = await runCode(GH, 'Build LinkedIn request', {
      input: [{ json: { draft: draftOf({ dryRun: false }) } }],
      env: { LINKEDIN_AUTHOR_URN: 'urn:li:person:change-me-dev-only' },
    });
    const body = JSON.parse(json.requestBody);
    assert.equal(body.author, 'urn:li:person:change-me-dev-only');
    assert.equal(body.lifecycleState, 'PUBLISHED');
    assert.equal(body.visibility, 'PUBLIC');
    assert.match(body.commentary, /#A #B #C #D/);
    assert.match(body.commentary, /https:\/\/github\.com/);
    assert.equal(body.content, undefined);
  });
  it('omite o link quando não há e usa placeholder de autor ausente', async () => {
    const [{ json }] = await runCode(GH, 'Build LinkedIn request', { input: [{ json: { draft: draftOf({ link: null }) } }], env: {} });
    const body = JSON.parse(json.requestBody);
    assert.doesNotMatch(body.commentary, /https:/);
    assert.equal(body.author, '');
  });
});

describe('harness', () => {
  it('falha ao pedir um nó Code que não existe', async () => {
    await assert.rejects(() => runCode(GH, 'Nó inexistente'), /Nó Code não encontrado/);
  });
  it('falha ao consultar a saída de um nó não simulado', async () => {
    await assert.rejects(() => runCode(GH, 'Prepare prompt', { input: [{ json: base }] }), /sem saída simulada/);
  });
  it('aceita itens já no formato { json } e itens crus', async () => {
    const [{ json }] = await runCode(GH, 'Pick diagram', { input: [{ blocks: ['graph TD'] }] });
    assert.equal(json.hasDiagram, true);
  });
  it('bloqueia módulos além de crypto', async () => {
    await assert.rejects(() => runSource("return require('fs');", 'avulso'), /módulo não permitido/);
    assert.deepEqual(await runSource("return [{ json: { ok: typeof require('crypto').createHmac } }];", 'avulso-ok'), [{ json: { ok: 'function' } }]);
  });
});

describe('cobertura dos nós Code', () => {
  it('executa pelo menos 90% do harness e dos trechos Code', () => {
    const { percent, perNode } = codeCoverageReport();
    console.log(perNode.map((n) => `${n.name}: ${((n.covered / n.total) * 100).toFixed(0)}%`).join('\n'));
    console.log(`cobertura total (harness + nós Code): ${percent.toFixed(1)}%`);
    assert.ok(percent >= 90, `cobertura ${percent.toFixed(1)}% < 90%`);
  });
});
