import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateDiscordPayload } from '../src/discord.ts';
import { validateLinkedInRequest } from '../src/linkedin.ts';

const embed = (n: number) => ({ title: 't', description: 'd'.repeat(n) });

describe('validateDiscordPayload', () => {
  it('aceita payload mínimo com content', () => {
    assert.equal(validateDiscordPayload({ content: 'oi' }), null);
  });
  it('rejeita corpo que não é objeto', () => {
    assert.match(validateDiscordPayload(null) ?? '', /objeto/);
  });
  it('rejeita payload sem content nem embeds', () => {
    assert.match(validateDiscordPayload({}) ?? '', /content ou embeds/);
  });
  it('rejeita content acima de 2000', () => {
    assert.match(validateDiscordPayload({ content: 'a'.repeat(2001) }) ?? '', /2000/);
  });
  it('rejeita content que não é texto', () => {
    assert.match(validateDiscordPayload({ content: 5 }) ?? '', /content/);
  });
  it('rejeita embeds que não é lista', () => {
    assert.match(validateDiscordPayload({ embeds: 'x' }) ?? '', /embeds/);
  });
  it('rejeita mais de 10 embeds', () => {
    assert.match(validateDiscordPayload({ embeds: Array.from({ length: 11 }, () => embed(1)) }) ?? '', /10/);
  });
  it('rejeita embed que não é objeto', () => {
    assert.match(validateDiscordPayload({ embeds: ['x'] }) ?? '', /embed 0/);
  });
  it('rejeita title acima de 256', () => {
    assert.match(validateDiscordPayload({ embeds: [{ title: 't'.repeat(257) }] }) ?? '', /256/);
  });
  it('rejeita description acima de 4096', () => {
    assert.match(validateDiscordPayload({ embeds: [embed(4097)] }) ?? '', /4096/);
  });
  it('rejeita total do embed acima de 6000', () => {
    assert.match(validateDiscordPayload({ embeds: [embed(4000), embed(2100)] }) ?? '', /6000/);
  });
  it('aceita embed no limite de 6000 no total', () => {
    assert.equal(validateDiscordPayload({ embeds: [{ title: 't'.repeat(256), description: 'd'.repeat(3744) }, { title: '', description: 'd'.repeat(2000) }] }), null);
  });
  it('aceita allowed_mentions sem nenhuma menção permitida', () => {
    assert.equal(validateDiscordPayload({ content: 'oi', allowed_mentions: { parse: [] } }), null);
  });
  it('rejeita allowed_mentions que permite menções (@everyone/@here)', () => {
    assert.match(validateDiscordPayload({ content: 'oi', allowed_mentions: { parse: ['everyone'] } }) ?? '', /allowed_mentions/);
    assert.match(validateDiscordPayload({ content: 'oi', allowed_mentions: {} }) ?? '', /allowed_mentions/);
    assert.match(validateDiscordPayload({ content: 'oi', allowed_mentions: 'x' }) ?? '', /allowed_mentions/);
    assert.match(validateDiscordPayload({ content: 'oi', allowed_mentions: { parse: [], users: ['1'] } }) ?? '', /allowed_mentions/);
  });
  it('aceita embed sem title nem description', () => {
    assert.equal(validateDiscordPayload({ embeds: [{ image: { url: 'http://x/i.png' } }] }), null);
  });
});

describe('validateLinkedInRequest', () => {
  const headers = { authorization: 'Bearer qualquer', 'linkedin-version': '202411', 'x-restli-protocol-version': '2.0.0' };
  const body = { author: 'urn:li:person:abc', commentary: 'oi', visibility: 'PUBLIC', distribution: { feedDistribution: 'MAIN_FEED' }, lifecycleState: 'PUBLISHED' };

  it('aceita requisição completa', () => {
    assert.equal(validateLinkedInRequest(headers, body), null);
  });
  it('401 sem Authorization', () => {
    assert.equal(validateLinkedInRequest({ ...headers, authorization: undefined }, body)?.status, 401);
  });
  it('401 com Authorization que não é Bearer', () => {
    assert.equal(validateLinkedInRequest({ ...headers, authorization: 'Basic x' }, body)?.status, 401);
  });
  it('422 sem LinkedIn-Version', () => {
    assert.equal(validateLinkedInRequest({ ...headers, 'linkedin-version': undefined }, body)?.status, 422);
  });
  it('422 com LinkedIn-Version fora do formato YYYYMM', () => {
    assert.equal(validateLinkedInRequest({ ...headers, 'linkedin-version': '2024-11' }, body)?.status, 422);
  });
  it('422 sem X-Restli-Protocol-Version 2.0.0', () => {
    assert.equal(validateLinkedInRequest({ ...headers, 'x-restli-protocol-version': '1.0.0' }, body)?.status, 422);
  });
  it('422 quando o corpo não é objeto', () => {
    assert.equal(validateLinkedInRequest(headers, 'x')?.status, 422);
  });
  for (const field of ['author', 'commentary', 'visibility', 'distribution', 'lifecycleState']) {
    it(`422 sem o campo ${field}`, () => {
      const err = validateLinkedInRequest(headers, { ...body, [field]: undefined });
      assert.equal(err?.status, 422);
      assert.match(err?.message ?? '', new RegExp(field));
    });
  }
  it('422 com lifecycleState diferente de PUBLISHED', () => {
    assert.equal(validateLinkedInRequest(headers, { ...body, lifecycleState: 'DRAFT' })?.status, 422);
  });
});
