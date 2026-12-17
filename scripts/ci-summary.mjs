// Gera a tabela markdown do Step Summary a partir do log do `node --test` e impõe o gate.
// Uso: node scripts/ci-summary.mjs <pacote> <log> [--min 90] [--note "texto"] >> "$GITHUB_STEP_SUMMARY"
import { readFileSync } from 'node:fs';

const num = (re, text) => {
  const m = text.match(re);
  return m ? Number(m[1]) : null;
};

/** Extrai testes e cobertura do log (reporters spec e TAP, com prefixo `ℹ` ou `#`). */
export function parseLog(text) {
  const count = (name) => num(new RegExp(`^(?:ℹ|#) ${name} (\\d+)`, 'm'), text);
  const all = text.match(/^(?:ℹ|#)\s+all files\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)/m);
  const total = num(/cobertura total[^:]*: ([\d.]+)%/, text);
  return {
    tests: count('tests'),
    pass: count('pass'),
    fail: count('fail'),
    lines: total ?? (all ? Number(all[1]) : null),
    branches: total === null && all ? Number(all[2]) : null,
    funcs: total === null && all ? Number(all[3]) : null,
  };
}

/** Monta a seção markdown e a lista de violações do gate. */
export function summarize(pkg, text, { min = 90, note = '' } = {}) {
  const r = parseLog(text);
  const pct = (v) => (v === null ? '—' : `${v.toFixed(2)}%`);
  const problems = [];
  if (r.tests === null || r.tests === 0) problems.push('nenhum teste executado');
  if (r.fail !== 0) problems.push(`${r.fail ?? '?'} teste(s) falharam`);
  if (r.lines === null) problems.push('cobertura não encontrada no log');
  else if (r.lines < min) problems.push(`cobertura de linhas ${r.lines}% < ${min}%`);
  const status = problems.length ? `FALHOU: ${problems.join('; ')}` : `OK (mínimo ${min}%)`;
  const md = [
    `### ${pkg}`,
    '',
    '| Pacote | Testes | Passaram | Falharam | Linhas | Branches | Funções | Gate |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
    `| ${pkg} | ${r.tests ?? '?'} | ${r.pass ?? '?'} | ${r.fail ?? '?'} | ${pct(r.lines)} | ${pct(r.branches)} | ${pct(r.funcs)} | ${status} |`,
    note ? `\n${note}` : '',
    '',
  ].join('\n');
  return { md, problems };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [pkg, log, ...rest] = process.argv.slice(2);
  const opt = (flag, fallback) => {
    const i = rest.indexOf(flag);
    return i >= 0 ? rest[i + 1] : fallback;
  };
  const { md, problems } = summarize(pkg, readFileSync(log, 'utf8'), {
    min: Number(opt('--min', 90)),
    note: opt('--note', ''),
  });
  process.stdout.write(md);
  process.exit(problems.length ? 1 : 0);
}
