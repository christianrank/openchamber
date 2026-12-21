import { useCallback, useRef } from 'react';
import type { GitLogEntry } from '@/lib/api/types';
import { useCommitSelectionStore } from '@/stores/useCommitSelectionStore';
import { useCommitHistory } from './useCommitHistory';

export function useCommitComparison(directory: string | null, branch: string | null, enabled: boolean, preferredHash?: string, maxCount = 50, allRefs = false) {
  const selectCommit = useCommitSelectionStore((state) => state.select);
  const preferredHashRef = useRef(preferredHash);
  preferredHashRef.current = preferredHash;
  const selectInitial = useCallback((loadedKey: string, commits: GitLogEntry[]) => {
    if (useCommitSelectionStore.getState().selections.has(loadedKey)) return;
    const initial = preferredHashRef.current
      ? commits.find((commit) => commit.hash === preferredHashRef.current)
      : commits.find((commit) => /(?:^|, )HEAD(?: -> |,|$)/.test(commit.refs)) ?? commits[0];
    if (initial) selectCommit(loadedKey, initial);
  }, [selectCommit]);
  const { key, ...history } = useCommitHistory(directory, branch, enabled, { maxCount, allRefs, onLoaded: selectInitial });
  const selectedCommit = useCommitSelectionStore((state) => state.selections.get(key) ?? null);
  return { ...history, selectedCommit, select: (commit: GitLogEntry) => selectCommit(key, commit) };
}
