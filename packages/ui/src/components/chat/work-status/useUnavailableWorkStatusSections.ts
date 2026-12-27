import React from 'react';

import { useLeadView } from '@/hooks/useLeadView';
import { useUIStore } from '@/stores/useUIStore';
import { selectWorkflowsShown } from '@/lib/workflows/availability';
import { selectSessionTodosOn, useSessionTodosStore } from '@/stores/useSessionTodosStore';
import { useSessionUIStore } from '@/sync/session-ui-store';
import type { WorkStatusSectionId } from './sections';

export const useUnavailableWorkStatusSections = (): readonly WorkStatusSectionId[] => {
  const workflows = useUIStore(selectWorkflowsShown);
  const recap = useUIStore((state) => state.sessionRecapEnabled);
  const isMobile = useUIStore((state) => state.isMobile);
  const sessionId = useSessionUIStore((state) => state.currentSessionId);
  const tasks = useSessionTodosStore(selectSessionTodosOn(sessionId));
  const directory = useSessionUIStore((state) => state.currentSessionDirectory);
  const lead = useLeadView(sessionId, directory ?? undefined).key !== null;
  return React.useMemo(() => [
    ...(lead ? [] : ['lead' as const]),
    ...(isMobile ? ['usage' as const] : []),
    ...(recap ? [] : ['recap' as const]),
    ...(workflows ? [] : ['workflows' as const]),
    ...(tasks ? [] : ['tasks' as const]),
  ], [isMobile, lead, recap, tasks, workflows]);
};
