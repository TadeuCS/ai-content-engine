// Relatório de cobertura por caractere (V8 precise coverage) do harness e dos nós Code.
import { scripts, session } from './harness.mjs';

/** Cobertura (por caractere) do harness e dos trechos Code executados, via V8 precise coverage. */
export function codeCoverageReport() {
  let coverage;
  session.post('Profiler.takePreciseCoverage', (_err, res) => {
    coverage = res.result;
  });
  const perNode = [];
  for (const entry of coverage.filter((c) => scripts.has(c.url))) {
    const { source, name, offset } = scripts.get(entry.url);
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
