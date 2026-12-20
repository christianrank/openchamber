import React from 'react';

import { SimpleMarkdownRenderer } from '@/components/chat/MarkdownRenderer';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/lib/i18n';
import { answeredQuestionKey } from '@/lib/sessionLead';
import { isDecided } from './leadDigestDraft';
import { AnsweredQuestionCard, LeadQuestionCard } from './LeadQuestionCard';
import type { LeadChild } from './leadTracks';
import { relativeTime, type LeadAnswers } from './useLeadAnswers';

const ItemText: React.FC<{ text: string }> = ({ text }) => (
  <SimpleMarkdownRenderer content={text} className="typography-meta text-foreground [&_p]:my-0" enableFileReferences={false} />
);

const SuggestionItem: React.FC<{
  item: string;
  sent: boolean | undefined;
  draft: boolean | undefined;
  disabled: boolean;
  onDecide: (accepted: boolean) => void;
}> = ({ item, sent, draft, disabled, onDecide }) => {
  const { t } = useI18n();
  return (
    <li className="flex flex-wrap items-start gap-2" data-lead-suggestion="">
      <div className="min-w-0 flex-[1_1_10rem] py-0.5"><ItemText text={item} /></div>
      {sent !== undefined ? (
        <span className="shrink-0 py-0.5 typography-micro text-muted-foreground">{t(sent ? 'chat.leadDigest.accepted' : 'chat.leadDigest.declined')}</span>
      ) : (
        <div className="flex shrink-0 items-center gap-1">
          <Button size="xs" variant={draft === true ? 'default' : 'chip'} aria-pressed={draft === true} disabled={disabled} onClick={() => onDecide(true)}>
            {t('chat.leadDigest.accept')}
          </Button>
          <Button size="xs" variant={draft === false ? 'default' : 'chip'} aria-pressed={draft === false} disabled={disabled} onClick={() => onDecide(false)}>
            {t('chat.leadDigest.decline')}
          </Button>
        </div>
      )}
    </li>
  );
};

export const LeadQuestions: React.FC<{
  answers: LeadAnswers;
  sent: LeadAnswers['sentCards'];
  childrenById: ReadonlyMap<string, LeadChild>;
  now: number;
}> = ({ answers, sent, childrenById, now }) => {
  const { t } = useI18n();
  return (
    <ul className="flex flex-col gap-2">
      {answers.openQuestions.map((item) => {
        const key = answeredQuestionKey(item);
        const answer = answers.draft.answers.get(key);
        if (answer && isDecided(answer)) {
          return <AnsweredQuestionCard key={key} item={item} draft={answer} disabled={answers.sending} onChange={() => answers.reopen(key)} />;
        }
        return (
          <LeadQuestionCard
            key={key}
            item={item}
            origin={item.sessionId ? childrenById.get(item.sessionId)?.session.title : undefined}
            age={relativeTime(t, item.at, now)}
            draft={answer}
            disabled={answers.sending}
            onPick={(option) => answers.pick(key, option)}
            onNote={(note) => answers.writeNote(key, { note })}
            onOpenNote={() => answers.writeNote(key, { noteOpen: true })}
            onAnswerWithNote={() => answers.answerWithNote(key)}
          />
        );
      })}
      {sent.map(({ item, draft }) => (
        <AnsweredQuestionCard key={answeredQuestionKey(item)} item={item} draft={draft} disabled />
      ))}
    </ul>
  );
};

export const LeadSuggestions: React.FC<{ items: readonly string[]; answers: LeadAnswers }> = ({ items, answers }) => (
  <ul className="flex flex-col gap-1.5">
    {items.map((item) => (
      <SuggestionItem
        key={item}
        item={item}
        sent={answers.sentSuggestions.get(item)}
        draft={answers.draft.suggestions.get(item)}
        disabled={answers.sending}
        onDecide={(accepted) => answers.judge(item, accepted)}
      />
    ))}
  </ul>
);
