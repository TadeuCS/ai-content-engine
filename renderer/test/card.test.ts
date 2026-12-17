import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { escapeXml, formatDate, renderMetricsCard } from '../src/card.ts';
import { sampleDigest } from './helpers.ts';

describe('escapeXml', () => {
  it('escapa os cinco caracteres especiais do XML', () => {
    assert.equal(escapeXml(`<a href="x">&'</a>`), '&lt;a href=&quot;x&quot;&gt;&amp;&apos;&lt;/a&gt;');
  });
});

describe('formatDate', () => {
  it('formata YYYY-MM-DD como dd/MM/yyyy', () => {
    assert.equal(formatDate('2026-12-07'), '07/12/2026');
  });
});

describe('renderMetricsCard', () => {
  it('gera SVG 1200x627 com fundo escuro e paleta do projeto', () => {
    const svg = renderMetricsCard(sampleDigest);
    assert.match(svg, /^<svg [^>]*width="1200" height="627"/);
    assert.ok(svg.includes('#0F172A') && svg.includes('#38BDF8'));
  });

  it('formata números em pt-BR', () => {
    const svg = renderMetricsCard(sampleDigest);
    assert.ok(svg.includes('1.234'), 'milhar com ponto');
    assert.ok(svg.includes('1,2%'), 'percentual com vírgula');
    assert.ok(svg.includes('850,5 ms'), 'latência com vírgula');
    assert.ok(svg.includes('US$ 3,46'), 'custo em dólar');
    assert.ok(svg.includes('07/12/2026') && svg.includes('13/12/2026'));
  });

  it('escapa nome de repositório malicioso', () => {
    const digest = structuredClone(sampleDigest);
    digest.github.topRepositories = [{ name: '<script>alert(1)</script>&x', commits: 3 }];
    const svg = renderMetricsCard(digest);
    assert.ok(!svg.includes('<script>'));
    assert.ok(svg.includes('&lt;script&gt;alert(1)&lt;/script&gt;&amp;x'));
  });

  it('indica ausência de dados do LangSmith quando nulo', () => {
    const svg = renderMetricsCard({ ...sampleDigest, langsmith: null });
    assert.ok(svg.includes('LangSmith não configurado'));
    assert.ok(!svg.includes('p95'));
  });

  it('renderiza semana vazia sem repositórios', () => {
    const svg = renderMetricsCard({
      ...sampleDigest,
      github: { commits: 0, pullRequestsMerged: 0, releases: 0, topRepositories: [] },
    });
    assert.ok(svg.includes('Sem atividade'));
  });

  it('não referencia recursos remotos nem scripts', () => {
    const svg = renderMetricsCard(sampleDigest);
    assert.doesNotMatch(svg, /https?:\/\/(?!www\.w3\.org)/);
    assert.doesNotMatch(svg, /<script|@import|<image/);
  });
});
