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

export const commitsInRange = (commits: readonly GitLogEntry[], from: GitLogEntry, to: GitLogEntry): Set<string> => {
  const included = new Set(commitsUpTo(commits, to).map((commit) => commit.hash));
  const base = commits.find((commit) => commit.hash === from.parents[0]);
  if (base) for (const commit of commitsUpTo(commits, base)) included.delete(commit.hash);
  return included;
};
