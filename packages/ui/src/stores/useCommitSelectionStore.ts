import { create } from 'zustand';
import type { GitLogEntry } from '@/lib/api/types';
import { getRuntimeKey } from '@/lib/runtime-switch';

export const commitSelectionKey = (directory: string, branch: string | null, runtimeKey = getRuntimeKey()): string =>
  JSON.stringify([runtimeKey, directory, branch]);

interface CommitRangeSelection {
  from: GitLogEntry | null;
  to: GitLogEntry;
}

interface CommitSelectionState {
  selections: Map<string, GitLogEntry>;
  ranges: Map<string, CommitRangeSelection>;
  select: (key: string, commit: GitLogEntry) => void;
  selectRange: (key: string, range: CommitRangeSelection) => void;
}

const MAX_REMEMBERED = 100;

const remember = <Value>(remembered: Map<string, Value>, key: string, value: Value): Map<string, Value> => {
  const next = new Map(remembered);
  next.delete(key);
  next.set(key, value);
  if (next.size > MAX_REMEMBERED) {
    const oldest = next.keys().next().value;
    if (oldest !== undefined) next.delete(oldest);
  }
  return next;
};

export const useCommitSelectionStore = create<CommitSelectionState>((set) => ({
  selections: new Map(),
  ranges: new Map(),
  select: (key, commit) => set((state) => ({ selections: remember(state.selections, key, commit) })),
  selectRange: (key, range) => set((state) => ({ ranges: remember(state.ranges, key, range) })),
}));
