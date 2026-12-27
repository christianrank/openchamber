import React from 'react';
import { create } from 'zustand';

import { Button, ButtonFeedback } from '@/components/ui/button';
import { PauseClock } from '@/components/ui/pause-clock';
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
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { useSessionSelector } from '@/sync/live-session-hooks';
import { useSessionRecordDemand } from '@/sync/use-sync';
import type { Session } from '@/lib/opencode/model';
import { useSessionUIStore } from '@/sync/session-ui-store';
import { requestLeadQuestions, useLeadQuestionsRequest, useLeadVisible } from '@/hooks/useLeadOverview';
import { DigestItems, LeadQuestions, LeadSuggestions } from './LeadAnswers';
import { useDigest, useLeadAnswers } from './useLeadAnswers';
import { LeadTrackRow } from './LeadTrackRow';
import type { LeadChild } from './leadTracks';
import { CHAT_STRIP_BUTTON_CLASS, chatStripClass } from './chatStrip';
import { useShownSession } from './useShownSession';

const SectionTitle: React.FC<{ waiting?: boolean; children: React.ReactNode }> = ({ waiting = false, children }) => (
  <h3 className={cn('typography-micro font-medium', waiting ? 'text-status-warning' : 'text-muted-foreground')}>{children}</h3>
);

const useAgentsKey = create<string | null>(() => null);

type LeadProps = { sessionId: string; directory: string; owner: string };

export const LeadContextPanel = React.memo(function LeadContextPanel({ directory }: { directory: string | null }) {
  const sessionId = useSessionUIStore((state) => state.currentSessionId);
  const { key } = useLeadView(sessionId, directory ?? undefined);
  if (!key || !sessionId || !directory) return <SubagentsPanel directory={directory} />;
  return <div className="flex h-full min-h-0 flex-col"><LeadPanel key={key} owner={key} sessionId={sessionId} directory={directory} /></div>;
});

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
  const visible = useLeadVisible();
  const state = useDigest(props.sessionId, props.directory, props.owner, visible && !agents);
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
    <PauseClock paused={!visible}>
      {onNavigate ? <div className="flex min-w-0 shrink-0 ps-2 pe-12 py-2">{tabs}</div> : <ContextPanelHeaderToolbar>{tabs}</ContextPanelHeaderToolbar>}
      {agents ? <SubagentsPanel directory={props.directory} /> : <Overview {...props} summaryTab={!!leaveWorkspace} state={state} overview={overview} onNavigate={onNavigate ?? leaveWorkspace ?? undefined} />}
    </PauseClock>
  );
}

export function LeadDigestRow({ sessionId, directory, compact, visible = true }: { sessionId: string | null; directory: string | undefined; compact?: boolean; visible?: boolean }) {
  const { key, activity, toggle } = useLeadView(sessionId, directory);
  return key && sessionId && directory
    ? <LeadEntry key={key} owner={key} sessionId={sessionId} directory={directory} compact={compact} visible={visible} activity={activity} toggle={toggle} />
    : null;
}

export function ShownLeadStrip({ directory: columnDirectory, ...props }: { directory: string | undefined; compact: boolean; visible: boolean }) {
  const { session, early } = useShownSession();
  const directory = early ? session.directory ?? undefined : columnDirectory;
  return <LeadDigestRow key={session.sessionId ?? ''} {...props} sessionId={session.sessionId} directory={directory} />;
}

const stripButton = CHAT_STRIP_BUTTON_CLASS;

function LeadEntry({ compact, activity, toggle, visible, ...props }: LeadProps & { compact?: boolean; visible: boolean; activity: boolean; toggle: () => void }) {
  const { t } = useI18n();
  const { sessionId, directory, owner } = props;
  useSessionRecordDemand(sessionId, visible);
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
      <div data-chat-strip="" className={chatStripClass(mobile)}>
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
  const tracks = React.useMemo(() => {
    const directions = new Set(overview.data?.directions?.map(({ id }) => id));
    return digest?.tracks.filter((track) => !directions.has(track.id)) ?? [];
  }, [digest, overview.data?.directions]);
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
            <LeadQuestions answers={answers} sent={answers.sentCards} />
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
      <Button size="sm" disabled={answers.staged === 0 || sending} aria-busy={sending} onClick={answers.sendStaged}>
        <ButtonFeedback state={sending ? 'pending' : null}>{t('chat.leadDigest.send')}</ButtonFeedback>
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
              <DigestItems items={tracks}>{(childrenById, now) => tracks.map((track) => (
                <LeadTrackRow
                  key={track.id}
                  track={track}
                  child={track.sessionId ? childrenById.get(track.sessionId) : undefined}
                  now={now}
                  onOpen={openChild}
                />
              ))}</DigestItems>
            </ul>
          </section>
        ) : null}
    </LeadScope>
  );
};
