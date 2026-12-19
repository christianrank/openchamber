import type { GitLogEntry } from '@/lib/api/types';

export const commitsUpTo = (commits: readonly GitLogEntry[], to: GitLogEntry): GitLogEntry[] => {
  const byHash = new Map(commits.map((commit) => [commit.hash, commit]));
  const reachable = new Set([to.hash]);
  const pending = [...to.parents];
  for (let hash = pending.pop(); hash !== undefined; hash = pending.pop()) {
    const commit = byHash.get(hash);
    if (!commit || reachable.has(hash)) continue;
    reachable.add(hash);
    pending.push(...commit.parents);
  }
  const listed = commits.filter((commit) => reachable.has(commit.hash));
  return byHash.has(to.hash) ? listed : [to, ...listed];
};
