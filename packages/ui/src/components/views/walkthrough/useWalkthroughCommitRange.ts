import { useMemo } from 'react';
import { useCommitHistory } from '@/hooks/useCommitHistory';
import type { GitLogEntry } from '@/lib/api/types';
import type { WalkthroughSource } from '@/lib/walkthrough/types';
import { useCommitSelectionStore } from '@/stores/useCommitSelectionStore';
import { commitsInRange, commitsUpTo } from './commitRange';

type RangeSource = Extract<WalkthroughSource, { kind: 'range' }>;

const NO_COMMITS: GitLogEntry[] = [];

export function useWalkthroughCommitRange(directory: string | null, branch: string | null, enabled: boolean, onChosen: (source: RangeSource) => void) {
  const { key, commits, loading, error, refresh } = useCommitHistory(directory, branch, enabled);
  const remembered = useCommitSelectionStore((state) => state.ranges.get(key) ?? null);
  const selectRange = useCommitSelectionStore((state) => state.selectRange);

  const to = remembered?.to ?? commits[0] ?? null;
  const from = remembered?.from ?? null;
  const fromCommits = useMemo(() => (to ? commitsUpTo(commits, to) : NO_COMMITS), [commits, to]);
  const included = useMemo(() => (from && to ? commitsInRange(commits, from, to) : undefined), [commits, from, to]);
  const fromHash = from?.hash;
  const toHash = to?.hash;
  const source = useMemo<RangeSource | null>(
    () => (fromHash && toHash ? { kind: 'range', from: fromHash, to: toHash } : null),
    [fromHash, toHash],
  );

  return {
    commits,
    fromCommits,
    included,
    from,
    to,
    source,
    loading,
    error,
    refresh,
    selectFrom: (commit: GitLogEntry) => {
      if (!to) return;
      selectRange(key, { from: commit, to });
      onChosen({ kind: 'range', from: commit.hash, to: to.hash });
    },
    selectTo: (commit: GitLogEntry) => {
      const containsFrom = from !== null && commitsUpTo(commits, commit).some((entry) => entry.hash === from.hash);
      selectRange(key, { from: containsFrom ? from : null, to: commit });
      if (containsFrom) onChosen({ kind: 'range', from: from.hash, to: commit.hash });
    },
  };
}
