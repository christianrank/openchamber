import { useCallback, useEffect, useRef, useState } from 'react';
import type { GitLogEntry } from '@/lib/api/types';
import { getRuntimeKey } from '@/lib/runtime-switch';
import { useI18n } from '@/lib/i18n';
import { useGitStore } from '@/stores/useGitStore';
import { commitSelectionKey } from '@/stores/useCommitSelectionStore';
import { useRuntimeAPIs } from './useRuntimeAPIs';

type CommitHistory =
  | { key: string; status: 'loading' }
  | { key: string; status: 'ready'; commits: GitLogEntry[]; loadingMore?: boolean }
  | { key: string; status: 'error'; message: string };
const NO_COMMITS: GitLogEntry[] = [];

interface CommitHistoryOptions {
  maxCount?: number;
  onLoaded?: (key: string, commits: GitLogEntry[]) => void;
}

export function useCommitHistory(directory: string | null, branch: string | null, enabled: boolean, { maxCount = 50, onLoaded }: CommitHistoryOptions = {}) {
  const { git } = useRuntimeAPIs();
  const { t } = useI18n();
  const runtimeKey = useGitStore((state) => state.runtimeKey);
  const key = commitSelectionKey(directory ?? '', branch, runtimeKey);
  const [history, setHistory] = useState<CommitHistory | null>(null);
  const requestId = useRef(0);
  const refresh = useCallback(async () => {
    if (!directory || !enabled) return;
    const id = ++requestId.current;
    const requestRuntime = getRuntimeKey();
    setHistory((previous) => (previous?.key === key && previous.status === 'ready'
      ? { ...previous, loadingMore: true }
      : { key, status: 'loading' }));
    try {
      const to = branch && branch !== 'HEAD' ? `refs/heads/${branch}` : 'HEAD';
      if (!git.getGitLog) {
        setHistory({ key, status: 'error', message: t('commitComparison.loadError') });
        return;
      }
      const result = await git.getGitLog(directory, { maxCount, to });
      if (requestId.current !== id || getRuntimeKey() !== requestRuntime) return;
      const commits = result.all.slice(0, maxCount);
      setHistory({ key, status: 'ready', commits });
      onLoaded?.(key, commits);
    } catch (error) {
      if (requestId.current !== id || getRuntimeKey() !== requestRuntime) return;
      setHistory({ key, status: 'error', message: error instanceof Error ? error.message : t('commitComparison.loadError') });
    }
  }, [branch, directory, enabled, git, key, maxCount, onLoaded, t]);

  useEffect(() => {
    void refresh();
    return () => { requestId.current += 1; };
  }, [refresh]);

  const current = history?.key === key ? history : null;
  return {
    key,
    commits: current?.status === 'ready' ? current.commits : NO_COMMITS,
    loading: enabled && (!current || current.status === 'loading' || (current.status === 'ready' && current.loadingMore === true)),
    hasMore: current?.status === 'ready' && current.commits.length >= maxCount,
    error: current?.status === 'error' ? current.message : null,
    refresh,
  };
}
