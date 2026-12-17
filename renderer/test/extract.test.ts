import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { extractMermaidBlocks } from '../src/extract.ts';

describe('extractMermaidBlocks', () => {
  it('retorna lista vazia sem blocos mermaid', () => {
    assert.deepEqual(extractMermaidBlocks('# Título\n\ntexto'), []);
  });

  it('extrai blocos na ordem do documento', () => {
    const md = '```mermaid\nA-->B\n```\n\ntexto\n\n```mermaid\nC-->D\nD-->E\n```\n';
    assert.deepEqual(extractMermaidBlocks(md), ['A-->B', 'C-->D\nD-->E']);
  });

  it('ignora blocos de outras linguagens', () => {
    assert.deepEqual(extractMermaidBlocks('```js\nconst a = 1;\n```\n'), []);
  });

  it('aceita cercas com 4 crases e til', () => {
    const md = '````mermaid\nA-->B\n````\n\n~~~mermaid\nC-->D\n~~~\n';
    assert.deepEqual(extractMermaidBlocks(md), ['A-->B', 'C-->D']);
  });

  it('não fecha a cerca com delimitador mais curto ou de outro tipo', () => {
    const md = '````mermaid\nA-->B\n```\n~~~~\nC-->D\n````\n';
    assert.deepEqual(extractMermaidBlocks(md), ['A-->B\n```\n~~~~\nC-->D']);
  });

  it('normaliza CRLF', () => {
    assert.deepEqual(extractMermaidBlocks('```mermaid\r\nA-->B\r\n```\r\n'), ['A-->B']);
  });

  it('ignora bloco não fechado', () => {
    assert.deepEqual(extractMermaidBlocks('```mermaid\nA-->B\n'), []);
  });

  it('ignora bloco mermaid vazio', () => {
    assert.deepEqual(extractMermaidBlocks('```mermaid\n```\n'), []);
  });

  it('não trata mermaid dentro de outro bloco como bloco novo', () => {
    const md = '````md\n```mermaid\nA-->B\n```\n````\n';
    assert.deepEqual(extractMermaidBlocks(md), []);
  });
});
