import { readFileSync } from 'node:fs';

const load = (name: string) => JSON.parse(readFileSync(new URL(`../fixtures/${name}.json`, import.meta.url), 'utf8'));
const iso = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString();

interface GithubFixture {
  commits: { sha: string; message: string; author: string; daysAgo: number }[];
  pulls: { number: number; title: string; daysAgo: number; merged: boolean }[];
  releases: { tag: string; name: string; daysAgo: number }[];
}

const github: GithubFixture = load('github');
export const langsmithStats: Record<string, number> = load('langsmith');

export type GithubResource = 'commits' | 'pulls' | 'releases';

/** Datas das fixtures são relativas a "agora", para o digest semanal sempre ter dados. */
export function githubFixture(resource: GithubResource, owner: string, repo: string, since?: string): unknown[] {
  const base = `https://github.com/${owner}/${repo}`;
  if (resource === 'commits') {
    const floor = since ? Date.parse(since) : 0;
    return github.commits
      .map((c) => ({
        sha: c.sha,
        html_url: `${base}/commit/${c.sha}`,
        commit: { message: c.message, author: { name: c.author, date: iso(c.daysAgo) } },
      }))
      .filter((c) => Date.parse(c.commit.author.date) >= floor);
  }
  if (resource === 'pulls') {
    return github.pulls.map((p) => ({
      number: p.number,
      title: p.title,
      state: 'closed',
      html_url: `${base}/pull/${p.number}`,
      merged_at: p.merged ? iso(p.daysAgo) : null,
      closed_at: iso(p.daysAgo),
    }));
  }
  return github.releases.map((r) => ({
    tag_name: r.tag,
    name: r.name,
    html_url: `${base}/releases/tag/${r.tag}`,
    published_at: iso(r.daysAgo),
  }));
}
