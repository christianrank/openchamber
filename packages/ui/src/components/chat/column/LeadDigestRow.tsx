import React from 'react';
import { create } from 'zustand';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { isVSCodeRuntime } from '@/lib/desktop';
import { MobileWorkspaceContext, openMobileWorkspaceAfterLeave } from '@/lib/mobileWorkspaceTabs';
import { useLeaveWorkStatus } from '../work-status/leaveWorkStatus';
import { useContextWindowStore } from '@/lib/contextWindow/store';
import { shownContextModes } from '@/lib/workspace/zones';
import { normalizeContextPanelDirectoryKey, useUIStore } from '@/stores/useUIStore';
import { ContextPanelHeaderToolbar } from '@/components/layout/contextPanelHeaderSlot';
import { PanelViewHeader } from '@/components/layout/PanelViewHeader';
import { SubagentsPanel } from '../subagents/SubagentsPanel';
import { LeadSettings } from './LeadResults';
import { useOverview } from './useOverview';
import { LeadScope } from './LeadScope';
import { useLeadView } from '@/hooks/useLeadView';
import { useMinuteTickerNow } from '@/hooks/useDurationTicker';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { useSessionSelector } from '@/sync/live-session-hooks';
import type { Session } from '@/lib/opencode/model';
import { useSessionUIStore } from '@/sync/session-ui-store';
import { requestLeadQuestions, useLeadQuestionsRequest, useLeadVisible } from '@/hooks/useLeadOverview';
import { LeadQuestions, LeadSuggestions } from './LeadAnswers';
import { useDigest, useLeadAnswers } from './useLeadAnswers';
import { LeadTrackRow } from './LeadTrackRow';
import { useLeadChildren, type LeadChild } from './leadTracks';

const SectionTitle: React.FC<{ waiting?: boolean; children: React.ReactNode }> = ({ waiting = false, children }) => (
  <h3 className={cn('typography-micro font-medium', waiting ? 'text-status-warning' : 'text-muted-foreground')}>{children}</h3>
);

const useAgentsKey = create<string | null>(() => null);

type LeadProps = { sessionId: string; directory: string; owner: string };

export function LeadContextPanel({ directory }: { directory: string | null }) {
  const sessionId = useSessionUIStore((state) => state.currentSessionId);
  const { key } = useLeadView(sessionId, directory ?? undefined);
  if (!key || !sessionId || !directory) return <SubagentsPanel directory={directory} />;
  return <div className="flex h-full min-h-0 flex-col"><LeadPanel key={key} owner={key} sessionId={sessionId} directory={directory} /></div>;
}

const LEAD_TABS = [
  { id: 'overview', icon: 'lead', labelKey: 'overview.title' },
  { id: 'agents', icon: 'ai-agent', labelKey: 'contextPanel.mode.subagents' },
] as const;
const DRAWER_TABS = [
  { id: 'overview', icon: 'stack', labelKey: 'chat.questionCard.summaryTab' },
  LEAD_TABS[1],
] as const;

const selectTitle = (session: Session | undefined) => session?.title;

function LeadPanel({ onNavigate, ...props }: LeadProps & { onNavigate?: () => void }) {
  const { t } = useI18n();
  const leaveWorkspace = useLeaveWorkStatus();
  const title = useSessionSelector(props.sessionId, props.directory, selectTitle);
  const agents = useAgentsKey((key) => key === props.owner);
  const state = useDigest(props.sessionId, props.directory, props.owner, useLeadVisible() && !agents);
  const overview = useOverview({
    ...props, agents, digestAt: state.digest?.updatedAt,
    sent: state.current.sentAnswers.size + state.current.sentSuggestions.size,
  });
  const tabs = (
    <PanelViewHeader tabs={leaveWorkspace ? DRAWER_TABS : LEAD_TABS} selected={agents ? 'agents' : 'overview'} label={t('sessions.sidebar.session.leadMark')}
      leading={!leaveWorkspace && title ? <span dir="auto" title={title} className="workflows-header__run-name hidden min-w-24 max-w-[40%] truncate typography-meta font-medium @min-[34rem]:block">{title}</span> : null}
      onSelect={(id) => useAgentsKey.setState(id === 'agents' ? props.owner : null)}>
      <LeadSettings overview={overview} />
    </PanelViewHeader>
  );
  return (
    <>
      {onNavigate ? <div className="flex min-w-0 shrink-0 ps-2 pe-12 py-2">{tabs}</div> : <ContextPanelHeaderToolbar>{tabs}</ContextPanelHeaderToolbar>}
      {agents ? <SubagentsPanel directory={props.directory} /> : <Overview {...props} summaryTab={!!leaveWorkspace} state={state} overview={overview} onNavigate={onNavigate ?? leaveWorkspace ?? undefined} />}
    </>
  );
}

export function LeadDigestRow({ sessionId, directory, compact, visible = true }: { sessionId: string | null; directory: string | undefined; compact?: boolean; visible?: boolean }) {
  const { key, activity, toggle } = useLeadView(sessionId, directory);
  return key && sessionId && directory
    ? <LeadEntry key={key} owner={key} sessionId={sessionId} directory={directory} compact={compact} visible={visible} activity={activity} toggle={toggle} />
    : null;
}

const stripButton = 'h-full min-w-0 cursor-pointer px-1.5 text-muted-foreground hover:text-foreground aria-pressed:text-foreground focus-visible:bg-none! focus-visible:underline underline-offset-4';

function LeadEntry({ compact, activity, toggle, visible, ...props }: LeadProps & { compact?: boolean; visible: boolean; activity: boolean; toggle: () => void }) {
  const { t } = useI18n();
  const { sessionId, directory, owner } = props;
  const mobile = useUIStore((state) => state.isMobile);
  const detached = useContextWindowStore((state) => state.detached);
  const workspace = React.useContext(MobileWorkspaceContext);
  const standalone = workspace === undefined && (compact || mobile || detached || isVSCodeRuntime());
  const [dialog, setDialog] = React.useState(false);
  const { openQuestions } = useDigest(sessionId, directory, owner, visible && !dialog);
  const dir = normalizeContextPanelDirectoryKey(directory);
  const panelOpen = useUIStore((state) => !standalone && shownContextModes(state.contextPanelByDirectory[dir], state.contextSurfaceZones).has('subagents'));
  const agents = useAgentsKey((key) => key === owner);
  const open = standalone ? dialog : (workspace === undefined ? panelOpen : workspace === 'lead') && !agents;
  const openOverview = () => {
    useAgentsKey.setState(null);
    if (workspace !== undefined) {
      void openMobileWorkspaceAfterLeave({ tab: 'lead' })?.then((opened) => {
        if (!opened) requestLeadQuestions(null);
      });
    } else if (standalone) setDialog(true);
    else if (!panelOpen) useUIStore.getState().openContextSurface(dir, 'subagents');
  };
  useLeadQuestionsRequest(owner, openOverview);
  const waiting = openQuestions.length;
  const needsYou = waiting === 1 ? t('chat.leadDigest.needsYouOne') : t('chat.leadDigest.needsYouMany', { count: waiting });
  return (
    <>
      <div className={cn('relative z-20 flex min-w-0 shrink-0 items-center justify-between gap-1 px-2.5 typography-meta', mobile ? 'h-9' : 'h-7')}>
        <button type="button" data-lead-digest="" aria-expanded={open} onClick={openOverview}
          className={cn(stripButton, 'flex items-center gap-1.5')}>
          <span className="truncate">{t('sessions.sidebar.run.menu.openOverview')}</span>
          {waiting > 0 ? <span className="shrink-0 typography-micro text-status-warning" title={needsYou}>
            <span aria-hidden="true">{waiting}</span><span className="sr-only">{needsYou}</span>
          </span> : null}
        </button>
        <div className="flex h-full shrink-0 items-center whitespace-nowrap">
          <button type="button" data-lead-chat="" className={stripButton} aria-pressed={!activity} onClick={activity ? toggle : undefined}>
            {t('layout.mainTab.chat')}
          </button>
          <span aria-hidden="true" className="text-muted-foreground">/</span>
          <button type="button" data-lead-activity="" className={stripButton} aria-pressed={activity} onClick={!activity ? toggle : undefined}>
            {t('references.picker.preview.activity')}
          </button>
        </div>
      </div>
      {standalone ? <Dialog open={dialog} onOpenChange={setDialog}>
        <DialogContent className="h-[85dvh] gap-0 overflow-hidden p-0" initialFocus={false}>
          <DialogTitle className="sr-only">{t('overview.title')}</DialogTitle>
          {dialog ? <LeadPanel {...props} onNavigate={() => setDialog(false)} /> : null}
        </DialogContent>
      </Dialog> : null}
    </>
  );
}

const Overview = ({ sessionId, directory, owner, onNavigate, state, overview, summaryTab }: LeadProps & {
  summaryTab: boolean;
  onNavigate?: () => void;
  state: ReturnType<typeof useDigest>;
  overview: ReturnType<typeof useOverview>;
}) => {
  const { t } = useI18n();
  const { digest, sending, replies, openQuestions } = state;
  const { tracks, childIds } = React.useMemo(() => {
    const directions = new Set(overview.data?.directions?.map(({ id }) => id));
    const tracks = digest?.tracks.filter((track) => !directions.has(track.id)) ?? [];
    const childIds = [...new Set([...tracks, ...digest?.questions ?? []].flatMap((item) => item.sessionId ? [item.sessionId] : []))];
    return { tracks, childIds };
  }, [digest, overview.data?.directions]);
  const childrenById = useLeadChildren(childIds);
  const now = useMinuteTickerNow(true);
  const answers = useLeadAnswers({ sessionId, directory, owner }, state);
  const suggestions = digest?.suggestions ?? [];
  const news = digest?.news.filter((item) => replies.lastOwnAt === null || item.at > replies.lastOwnAt) ?? [];
  const openChild = (child: LeadChild) => {
    onNavigate?.();
    useSessionUIStore.getState().setCurrentSession(child.session.id, child.session.directory ?? null);
  };

  const questions = (
    <>
        {openQuestions.length + answers.sentCards.length > 0 ? (
          <section className="flex flex-col gap-1.5">
            <SectionTitle waiting={openQuestions.length > 0}>{t('chat.leadDigest.needsYou')}</SectionTitle>
            <LeadQuestions answers={answers} sent={answers.sentCards} childrenById={childrenById} now={now} />
          </section>
        ) : null}
        {suggestions.length > 0 ? (
          <section className="flex flex-col gap-1">
            <SectionTitle>{t('chat.leadDigest.suggestions')}</SectionTitle>
            <LeadSuggestions items={suggestions} answers={answers} />
          </section>
        ) : null}
    </>
  );
  const sendButton = answers.staged > 0 || sending ? (
    <div className="flex shrink-0 justify-end border-t border-[var(--interactive-border)] px-4 py-2">
      <Button size="sm" disabled={answers.staged === 0 || sending} onClick={answers.sendStaged}>
        {t('chat.leadDigest.send')}
      </Button>
    </div>
  ) : null;
  return (
    <LeadScope owner={owner} sessionId={sessionId} directory={directory} overview={overview} onNavigate={onNavigate} count={openQuestions.length}
      questions={questions} send={sendButton} news={news} summaryTab={summaryTab}>
        {tracks.length > 0 ? (
          <section className="flex flex-col gap-1">
            <SectionTitle>{t('chat.leadDigest.now')}</SectionTitle>
            <ul className="-mx-2 flex flex-col">
              {tracks.map((track) => (
                <LeadTrackRow
                  key={track.id}
                  track={track}
                  child={track.sessionId ? childrenById.get(track.sessionId) : undefined}
                  now={now}
                  onOpen={openChild}
                />
              ))}
            </ul>
          </section>
        ) : null}
    </LeadScope>
  );
};
