import type { SimpleGit } from 'simple-git';

import type { CommitDiffOptions, GitCommandOptions, GitCommandResult } from './service-contracts.js';

interface CommitRange {
  from: string;
  to: string;
}

interface CommitRangeContext {
  git: SimpleGit;
  repoRoot: string;
  runGit: (cwd: string, args: string[], options?: GitCommandOptions) => Promise<GitCommandResult>;
}

const PATCH_FLAGS = ['--no-color', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/'];

export async function resolveCommitHash(git: SimpleGit, hash: CommitDiffOptions['hash']) {
  if (!/^[0-9a-f]{7,64}$/i.test(String(hash))) throw new Error('A commit hash is required');
  return (await git.raw(['rev-parse', '--verify', '--end-of-options', `${hash}^{commit}`])).trim();
}

export const commitShowArgs = (hash: string) => ['show', '--format=', '--root', '--diff-merges=first-parent', '--find-renames', hash];

export async function readCommitDiff(git: SimpleGit, { hash, path: filePath, previousPath, contextLines = 3 }: CommitDiffOptions) {
  const commit = await resolveCommitHash(git, hash);
  const paths = [filePath, previousPath].filter(Boolean).map((value) => `:(literal)${value}`);
  return git.raw([...commitShowArgs(commit), ...PATCH_FLAGS, `-U${Math.max(0, contextLines)}`, '--', ...paths]);
}

export async function readCommitRangeDiff({ git, repoRoot, runGit }: CommitRangeContext, range: CommitRange) {
  const from = await resolveCommitHash(git, range.from);
  const to = await resolveCommitHash(git, range.to);
  const mergeBase = (await git.raw(['merge-base', from, to])).trim();
  if (mergeBase !== from) {
    throw Object.assign(new Error(`Commit ${from.slice(0, 8)} is not part of the history of ${to.slice(0, 8)}. Choose a first commit that comes before the last one.`), { statusCode: 400 });
  }
  const [, firstParent] = (await git.raw(['rev-list', '--parents', '-n', '1', from])).trim().split(' ');
  const base = firstParent ?? await readEmptyTree(repoRoot, runGit);
  return git.raw(['diff', '--find-renames', ...PATCH_FLAGS, '-U3', base, to, '--']);
}

async function readEmptyTree(repoRoot: string, runGit: CommitRangeContext['runGit']) {
  const result = await runGit(repoRoot, ['hash-object', '-t', 'tree', '--stdin'], { input: '' });
  if (!result.success) throw new Error(result.message || 'Failed to read the empty tree');
  return result.stdout.trim();
}
