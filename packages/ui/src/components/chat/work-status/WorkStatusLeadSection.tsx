import React from 'react';

import { ensureKitStyles } from '@/components/chat/lib/visualKit';
import { Button, ButtonFeedback } from '@/components/ui/button';
import { PauseClock } from '@/components/ui/pause-clock';
import { useMinuteTickerNow } from '@/hooks/useDurationTicker';
import { requestLeadQuestions, useLeadVisible } from '@/hooks/useLeadOverview';
import { useLeadView } from '@/hooks/useLeadView';
import { isVSCodeRuntime } from '@/lib/desktop';
import { useI18n } from '@/lib/i18n';
import { answeredQuestionKey } from '@/lib/sessionLead';
import { cn } from '@/lib/utils';
import { LeadQuestions, LeadSuggestions } from '../column/LeadAnswers';
import { relativeTime, useDigest, useLeadAnswers, type LeadAnswers } from '../column/useLeadAnswers';
import { WorkStatusCollapsibleSection, WorkStatusRow, WorkStatusValue } from './WorkStatusPrimitives';
import { useReportWorkStatusPresence } from './presenceContext';
import { WorkStatusTouchContext } from './touchContext';

const SECTION_ID = 'lead';
const DESKTOP_BOXES_CLASS = 'pb-1 [--oc-tile-tone:var(--oc-tile-inset-tone)] [&_.oc-box]:rounded-lg! [&_.oc-box]:px-2!';

const Rows: React.FC<{ answers: LeadAnswers; now: number; onOpen: () => void }> = ({ answers, now, onOpen }) => {
  const { t } = useI18n();
  return (
    <>
      {answers.openQuestions.map((item) => (
        <WorkStatusRow
          key={answeredQuestionKey(item)}
          icon="question"
          iconColor="var(--status-warning)"
          label={<span className="text-foreground" data-lead-section-row="question">{item.title}</span>}
          labelDir="auto"
          tooltip={<span dir="auto">{item.title}</span>}
          value={<WorkStatusValue tone="muted">{relativeTime(t, item.at, now)}</WorkStatusValue>}
          onClick={onOpen}
        />
      ))}
      {answers.openSuggestions.map((item) => (
        <WorkStatusRow
          key={item}
          icon="lightbulb"
          label={<span className="text-foreground" data-lead-section-row="suggestion">{item}</span>}
          labelDir="auto"
          tooltip={<span dir="auto">{item}</span>}
          onClick={onOpen}
        />
      ))}
    </>
  );
};

const Cards: React.FC<{ answers: LeadAnswers; onOpen: () => void }> = ({ answers, onOpen }) => {
  const { t } = useI18n();
  React.useInsertionEffect(ensureKitStyles, []);
  const touch = React.useContext(WorkStatusTouchContext);
  const sent = answers.sentCards.filter(({ item }) => answers.isCurrent(item));
  const hasQuestions = answers.openQuestions.length + sent.length > 0;
  return (
    <>
      <div className={cn('flex flex-col gap-2', touch ? 'p-1.5' : DESKTOP_BOXES_CLASS)}>
        {hasQuestions ? <LeadQuestions answers={answers} sent={sent} /> : null}
        {answers.currentSuggestions.length > 0 ? (
          <div className="oc-box flex flex-col gap-1.5">
            {hasQuestions ? <h4 className="typography-micro font-medium text-muted-foreground">{t('chat.leadDigest.suggestions')}</h4> : null}
            <LeadSuggestions items={answers.currentSuggestions} answers={answers} />
          </div>
        ) : null}
        {answers.staged > 0 ? (
          <div className={cn('flex items-center justify-between gap-2', touch ? 'ps-3' : 'ps-2')} data-lead-section-unsent="">
            <span className="typography-meta text-status-warning">{t('chat.sharePage.status.draft')}</span>
            <Button size="sm" className="shrink-0" disabled={answers.sending} aria-busy={answers.sending} onClick={answers.sendStaged}>
              <ButtonFeedback state={answers.sending ? 'pending' : null}>{t('chat.leadDigest.send')}</ButtonFeedback>
            </Button>
          </div>
        ) : null}
      </div>
      <WorkStatusRow
        muted
        icon="lead"
        label={<span data-lead-section-overview="">{t('sessions.sidebar.run.menu.openOverview')}</span>}
        onClick={onOpen}
      />
    </>
  );
};

const LeadSection: React.FC<{ owner: string; sessionId: string; directory: string; visible: boolean }> = ({ owner, sessionId, directory, visible }) => {
  const { t } = useI18n();
  const active = useLeadVisible() && visible;
  const now = useMinuteTickerNow(active);
  const answers = useLeadAnswers({ sessionId, directory, owner }, useDigest(sessionId, directory, owner, active));
  const waiting = answers.openQuestions.length;
  const suggestions = answers.openSuggestions.length;
  const shown = waiting + answers.currentSuggestions.length > 0 || answers.sentCards.some(({ item }) => answers.isCurrent(item));
  useReportWorkStatusPresence(SECTION_ID, shown);
  if (!shown) return null;
  const onOpen = () => requestLeadQuestions(owner);
  return (
    <WorkStatusCollapsibleSection
      id={SECTION_ID}
      title={t('sessions.sidebar.session.leadMark')}
      icon="lead"
      defaultExpanded
      summary={waiting > 0 ? (
        <WorkStatusValue tone="warning">
          {waiting === 1 ? t('chat.leadDigest.needsYouOne') : t('chat.leadDigest.needsYouMany', { count: waiting })}
        </WorkStatusValue>
      ) : suggestions > 0 ? (
        <WorkStatusValue tone="muted">{t('chat.leadDigest.suggestions')} · {suggestions}</WorkStatusValue>
      ) : undefined}
    >
      <PauseClock paused={!active}>
        {isVSCodeRuntime() ? <Rows answers={answers} now={now} onOpen={onOpen} /> : <Cards answers={answers} onOpen={onOpen} />}
      </PauseClock>
    </WorkStatusCollapsibleSection>
  );
};

export const WorkStatusLeadSection: React.FC<{ sessionId: string | null; directory: string | null; visible: boolean }> = ({ sessionId, directory, visible }) => {
  const { key } = useLeadView(sessionId, directory ?? undefined);
  return key && sessionId && directory
    ? <LeadSection key={key} owner={key} sessionId={sessionId} directory={directory} visible={visible} />
    : null;
};
