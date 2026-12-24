import React from 'react';

import { toast } from '@/components/ui';
import { saveDraft, useLeadDraft, useVisibleDigest } from '@/hooks/useLeadOverview';
import { useI18n } from '@/lib/i18n';
import type { Session } from '@/lib/opencode/model';
import { getRuntimeKey } from '@/lib/runtime-switch';
import { answeredQuestionKey, getLeadDigest, getStoredLeadDigest, type LeadQuestion, type LeadReply } from '@/lib/sessionLead';
import { useGlobalSessionsStore } from '@/stores/useGlobalSessionsStore';
import { useLeadSessionSelector } from '@/sync/live-session-hooks';
import { dismissLeadSuggestions, sendLeadReply } from '@/sync/session-lead';
import { sendsOnLastChoice, type DigestDraft, type QuestionDraft } from './leadDigestDraft';
import { useLeadReplies } from './leadReplies';

type Translate = ReturnType<typeof useI18n>['t'];

const MINUTE_MS = 60_000;

export const relativeTime = (t: Translate, at: number, now: number): string => {
  const minutes = Math.floor(Math.max(0, now - at) / MINUTE_MS);
  if (minutes < 1) return t('common.relative.justNow');
  if (minutes < 60) return t('common.relative.minutesAgoShort', { count: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('common.relative.hoursAgoShort', { count: hours });
  return t('common.relative.daysAgoShort', { count: Math.floor(hours / 24) });
};

type LeadItems = { digest: ReturnType<typeof getLeadDigest>; stored: ReturnType<typeof getStoredLeadDigest> };

// `digest` keeps the objects of `stored`, so both are reused or replaced together.
const itemsByMetadata = new WeakMap<NonNullable<Session['metadata']>, LeadItems>();
function leadItemsSelector() {
  let previous: LeadItems | undefined;
  return (session: Session | undefined) => {
    const metadata = session?.metadata;
    if (!metadata) return undefined;
    let items = itemsByMetadata.get(metadata);
    if (!items) {
      const next = { digest: getLeadDigest({ metadata }), stored: getStoredLeadDigest(metadata) };
      items = previous && JSON.stringify(previous) === JSON.stringify(next) ? previous : next;
      itemsByMetadata.set(metadata, items);
    }
    previous = items;
    return items;
  };
}

export function useDigest(sessionId: string, directory: string, owner: string, active = true) {
  const selectItems = React.useMemo(leadItemsSelector, []);
  const live = useLeadSessionSelector(active ? sessionId : null, directory, selectItems);
  const listed = useGlobalSessionsStore((state) => !active || live !== undefined ? undefined : selectItems(state.entityById.get(sessionId)));
  const resolved = active ? live ?? listed : undefined;
  const digest = resolved?.digest ?? null;
  const stored = resolved?.stored;
  const replies = useLeadReplies(active ? sessionId : '', directory, digest?.updatedAt ?? Number.POSITIVE_INFINITY);
  const { current, sending, sendingKeys, isSending } = useLeadDraft(owner, resolved ? { questions: stored?.questions ?? [], suggestions: stored?.suggestions ?? [] } : undefined);
  const openQuestions = stored?.questions.filter((item) => {
    const key = answeredQuestionKey(item);
    if (current.sentAnswers.has(key)) return false;
    if (sendingKeys?.has(key)) return true;
    return digest?.questions.includes(item) === true && !replies.answered.has(key) && !replies.answered.has(item.id) && !replies.answered.has(item.title);
  }) ?? [];
  return useVisibleDigest(active, { digest, stored, current, sending, sendingKeys, isSending, replies, openQuestions });
}

type SentCard = { item: LeadQuestion; draft: QuestionDraft };
type SentHere = { questions: readonly SentCard[]; suggestions: ReadonlySet<string> };
const NOTHING_SENT: SentHere = { questions: [], suggestions: new Set() };

type Draft = Pick<DigestDraft, 'answers' | 'suggestions'>;

const withEntry = <V,>(map: ReadonlyMap<string, V>, key: string, value: V | undefined): Map<string, V> => {
  const next = new Map(map);
  if (value === undefined) next.delete(key);
  else next.set(key, value);
  return next;
};

const merged = <V,>(left: ReadonlyMap<string, V>, right: ReadonlyMap<string, V>) => (right.size === 0 ? left : new Map([...left, ...right]));

export type LeadAnswers = ReturnType<typeof useLeadAnswers>;

export function useLeadAnswers(
  { sessionId, directory, owner }: { sessionId: string; directory: string; owner: string },
  { digest, stored, current, sending, sendingKeys, isSending, replies, openQuestions }: ReturnType<typeof useDigest>,
) {
  const { t } = useI18n();
  const [sentHere, setSentHere] = React.useState<SentHere>(NOTHING_SENT);
  const draft: Draft = current;
  const setDraft = (next: Draft) => {
    if (!isSending()) saveDraft(owner, { ...current, ...next }, null);
  };
  const sentSuggestions = merged(replies.suggestions, current.sentSuggestions);

  const openSuggestions = digest?.suggestions.filter((item) => !sentSuggestions.has(item)) ?? [];
  const replyOf = (next: Draft): LeadReply => ({
    answers: openQuestions.flatMap((item) => {
      const { id, at, title } = item;
      const entry = next.answers.get(answeredQuestionKey(item));
      const note = entry?.note.trim();
      if (!entry?.pick && !note) return [];
      const answer: LeadReply['answers'][number] = { id, at, question: title };
      if (entry?.pick) answer.answer = entry.pick;
      if (note) answer.note = note;
      return [answer];
    }),
    suggestions: openSuggestions.flatMap((item) => {
      const accepted = next.suggestions.get(item);
      return accepted === undefined ? [] : [{ item, accepted }];
    }),
  });
  const reply = replyOf(draft);
  const staged = reply.answers.length + reply.suggestions.length;

  const send = (next: Draft) => {
    const toSend = replyOf(next);
    if (isSending() || toSend.answers.length + toSend.suggestions.length === 0) return;
    const answeredCards = openQuestions.filter((item) => toSend.answers.some(({ id }) => id === item.id));
    const answeredKeys = answeredCards.map(answeredQuestionKey);
    const latest = { ...current, ...next };
    setSentHere((previous) => ({
      questions: [
        ...previous.questions.filter(({ item }) => !answeredKeys.includes(answeredQuestionKey(item))),
        ...answeredCards.map((item) => {
          const answer = next.answers.get(answeredQuestionKey(item));
          return { item, draft: { note: answer?.note ?? '', pick: answer?.pick, noteOnly: answer?.pick === undefined } };
        }),
      ],
      suggestions: new Set([...previous.suggestions, ...toSend.suggestions.map(({ item }) => item)]),
    }));
    saveDraft(owner, latest, new Set(answeredKeys));
    const runtime = getRuntimeKey();
    void sendLeadReply(sessionId, directory, toSend).then(() => {
      saveDraft(owner, {
        ...latest,
        sentAnswers: new Set([...latest.sentAnswers, ...answeredKeys]),
        sentSuggestions: new Map([...latest.sentSuggestions, ...toSend.suggestions.map(({ item, accepted }) => [item, accepted] as const)]),
      }, null);
      const declined = toSend.suggestions.filter((entry) => !entry.accepted).map((entry) => entry.item);
      if (declined.length > 0 && runtime === getRuntimeKey()) {
        void dismissLeadSuggestions(sessionId, directory, declined).catch(() => toast.error(t('chat.leadDigest.dismissFailed')));
      }
    }, () => {
      setSentHere((previous) => ({ ...previous, questions: previous.questions.filter(({ item }) => !answeredKeys.includes(answeredQuestionKey(item))) }));
      saveDraft(owner, latest, null);
      toast.error(t('chat.leadDigest.sendFailed'));
    });
  };
  const decide = (next: Draft) => {
    setDraft(next);
    if (sendsOnLastChoice(next, openQuestions.map(answeredQuestionKey), openSuggestions)) send(next);
  };
  const pick = (key: string, option: string) => {
    const previous = draft.answers.get(key);
    decide({ ...draft, answers: withEntry(draft.answers, key, { note: previous?.note ?? '', pick: option }) });
  };
  const answerWithNote = (key: string) => {
    const note = draft.answers.get(key)?.note ?? '';
    if (note.trim()) decide({ ...draft, answers: withEntry(draft.answers, key, { note, noteOnly: true }) });
  };
  const reopen = (key: string) => {
    const note = draft.answers.get(key)?.note ?? '';
    setDraft({ ...draft, answers: withEntry(draft.answers, key, { note, noteOpen: note !== '' }) });
  };
  const writeNote = (key: string, change: { note?: string; noteOpen?: boolean }) => setDraft({
    ...draft,
    answers: withEntry(draft.answers, key, { note: '', ...draft.answers.get(key), ...change }),
  });
  const judge = (item: string, accepted: boolean) => decide({
    ...draft,
    suggestions: withEntry(draft.suggestions, item, draft.suggestions.get(item) === accepted ? undefined : accepted),
  });
  return {
    draft, sending, staged, openQuestions, openSuggestions, sentSuggestions,
    sentCards: sentHere.questions.filter(({ item }) => !sendingKeys?.has(answeredQuestionKey(item)) && !openQuestions.some((open) => answeredQuestionKey(open) === answeredQuestionKey(item))),
    isCurrent: (item: LeadQuestion) => stored?.questions.some((asked) => answeredQuestionKey(asked) === answeredQuestionKey(item)) ?? false,
    currentSuggestions: stored?.suggestions.filter((item) => openSuggestions.includes(item) || (sentHere.suggestions.has(item) && sentSuggestions.has(item))) ?? [],
    pick, answerWithNote, reopen, writeNote, judge,
    sendStaged: () => send(draft),
  };
}
