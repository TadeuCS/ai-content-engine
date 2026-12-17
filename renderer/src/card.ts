export interface MetricsDigest {
  weekStart: string;
  weekEnd: string;
  github: {
    commits: number;
    pullRequestsMerged: number;
    releases: number;
    topRepositories: { name: string; commits: number }[];
  };
  langsmith: { runs: number; errorRate: number; p95LatencyMs: number; totalCostUsd: number } | null;
}

const XML_ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };

export const escapeXml = (text: string): string => text.replace(/[&<>"']/g, (c) => XML_ENTITIES[c] as string);

export const formatDate = (iso: string): string => iso.split('-').reverse().join('/');

const int = new Intl.NumberFormat('pt-BR');
const dec = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pct = new Intl.NumberFormat('pt-BR', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 });
const usd = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const BG = '#0F172A';
const ACCENT = '#38BDF8';
const TEXT = '#E2E8F0';
const MUTED = '#94A3B8';
const FONT = 'font-family="DejaVu Sans, Arial, sans-serif"';

const text = (x: number, y: number, size: number, fill: string, value: string, extra = ''): string =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${FONT} ${extra}>${escapeXml(value)}</text>`;

const stat = (x: number, label: string, value: string): string =>
  text(x, 250, 56, ACCENT, value, 'font-weight="bold"') + text(x, 285, 24, MUTED, label);

/** Gera o card 1200x627 (SVG, sem recursos remotos) do resumo semanal. */
export function renderMetricsCard(d: MetricsDigest): string {
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="627" viewBox="0 0 1200 627">`,
    `<rect width="1200" height="627" fill="${BG}"/>`,
    `<rect x="60" y="60" width="8" height="64" fill="${ACCENT}"/>`,
    text(88, 92, 40, TEXT, 'Resumo semanal', 'font-weight="bold"'),
    text(88, 124, 24, MUTED, `${formatDate(d.weekStart)} a ${formatDate(d.weekEnd)}`),
    stat(60, 'commits', int.format(d.github.commits)),
    stat(460, 'PRs mesclados', int.format(d.github.pullRequestsMerged)),
    stat(860, 'releases', int.format(d.github.releases)),
    text(60, 360, 28, TEXT, 'Repositórios mais ativos', 'font-weight="bold"'),
  ];
  if (d.github.topRepositories.length === 0) parts.push(text(60, 400, 24, MUTED, 'Sem atividade na semana'));
  d.github.topRepositories.forEach((r, i) =>
    parts.push(text(60, 400 + i * 32, 24, TEXT, `${r.name}: ${int.format(r.commits)} commits`)),
  );
  const ls = d.langsmith;
  if (ls) {
    parts.push(
      text(700, 360, 28, TEXT, 'LangSmith', 'font-weight="bold"'),
      text(700, 400, 24, TEXT, `${int.format(ls.runs)} execuções`),
      text(700, 432, 24, TEXT, `Taxa de erro: ${pct.format(ls.errorRate)}`),
      text(700, 464, 24, TEXT, `p95: ${dec.format(ls.p95LatencyMs)} ms`),
      text(700, 496, 24, TEXT, `Custo: US$ ${usd.format(ls.totalCostUsd)}`),
    );
  } else {
    parts.push(text(700, 360, 24, MUTED, 'LangSmith não configurado'));
  }
  parts.push('</svg>');
  return parts.join('\n');
}
