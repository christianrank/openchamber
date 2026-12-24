import React, { act } from 'react';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { plugin } from 'bun';
import { createRoot, type Root } from 'react-dom/client';

import { installDom, type TestDom } from '@/components/chat/engine/native/testing/dom';
import type { Message, Session } from '@/lib/opencode/model';
import type { LeadReply } from '@/lib/sessionLead';
import { resolveWorkStatusSectionOrder } from './sections';

plugin({ name: 'lead-section-worker-url', setup(build) {
  build.onLoad({ filter: /markdown-shiki\.worker\.ts\?worker&url$/ }, () => ({ contents: 'export default "";', loader: 'js' }));
} });

const directory = '/lead-section';
const sessionId = 'ses_lead_section';
const emptyOverview = {
  sessionId, stale: false, summary: '', summaryAt: null,
  refresh: { running: false, needed: false, nextAllowedAt: null, error: null },
  strategy: { enabled: false, running: false, error: null, lastReviewAt: null },
  nextBefore: null, pools: [], evidence: [], decisions: [], directions: [],
};
const question = (id: string) => ({
  id, title: `Question ${id}`, about: '', question: `Which way for ${id}?`, options: [{ label: 'Later' }, { label: 'Now' }], recommended: 'Now', at: 1,
});
type DigestFixture = {
  questions: ReturnType<typeof question>[];
  tracks: { id: string; title: string; line: string; sessionId?: string }[];
  news: { text: string; at: number }[];
  suggestions: string[];
  updatedAt: number;
};
const digest = (over: Partial<DigestFixture> = {}): DigestFixture => ({ questions: [], tracks: [], news: [], suggestions: [], updatedAt: 1, ...over });

let dom: TestDom;
let root: Root;
let host: HTMLElement;
let requests: { action: string; input: { compact?: boolean; directionId?: string; reply?: LeadReply } }[];
let respond: () => Response;
let hold: Promise<Response> | undefined;
let restore: () => void;
let setSession: (metadata: Session['metadata'], messages?: Message[]) => Promise<void>;
let render: (children?: React.ReactNode) => Promise<void>;

const settle = () => act(async () => {});
const reactActs = (enabled: boolean) => Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: enabled });
const until = async (check: () => boolean) => {
  await settle();
  if (check()) return;
  reactActs(false);
  await new Promise<void>((resolve) => {
    const observer = new MutationObserver(() => {
      if (!check()) return;
      observer.disconnect();
      resolve();
    });
    observer.observe(document, { attributes: true, characterData: true, childList: true, subtree: true });
  });
  reactActs(true);
  await settle();
};
const section = () => host.querySelector('[data-work-status-section="lead"]');
const heading = () => section()?.querySelector('[data-work-status-heading]')?.textContent;
const rows = (kind: string) => [...host.querySelectorAll(`[data-lead-section-row="${kind}"]`)].map((node) => node.textContent);
type Surface = 'section' | 'overview';
const surfaceRoot = (surface: Surface) => (surface === 'section' ? section() : document.querySelector('[data-slot="dialog-content"]'));
const card = (surface: Surface, id: string) => surfaceRoot(surface)?.querySelector(`[data-lead-question="${id}"]`) ?? null;
const state = (surface: Surface, id: string) => {
  const found = card(surface, id);
  return found ? found.getAttribute('data-lead-question-state') ?? 'open' : 'gone';
};
const suggestions = (surface: Surface) => [...surfaceRoot(surface)?.querySelectorAll('[data-lead-suggestion]') ?? []];
const buttonIn = (element: Element | null | undefined, name: string) => {
  const button = [...element?.querySelectorAll('button') ?? []].find((item) => item.textContent?.startsWith(name));
  if (!button) throw new Error(`No ${name} button`);
  return button;
};
const press = async (element: Element | null | undefined, name: string) => {
  await act(async () => buttonIn(element, name).click());
  await settle();
};
const openOverview = async () => {
  const button = host.querySelector('[data-lead-section-overview]')?.closest('.relative.transition-colors')?.querySelector('button');
  if (!button) throw new Error('No overview row');
  await act(async () => button.click());
  await settle();
};
const replies = () => requests.flatMap(({ action, input }) => (action === 'lead.answer' && input.reply ? [input.reply] : []));

beforeEach(async () => {
  requests = [];
  respond = () => Response.json(emptyOverview);
  dom = installDom(async (input) => {
    const request = input instanceof Request ? input : null;
    if (!String(request?.url ?? input).includes('/openchamber/control')) return Response.json([]);
    return hold ?? respond();
  });
  const answer = globalThis.fetch;
  globalThis.fetch = Object.assign(async (input: Request | string | URL, init?: RequestInit) => {
    if (String(input instanceof Request ? input.url : input).includes('/openchamber/control')) {
      requests.push(JSON.parse(String(init?.body ?? (input instanceof Request ? await input.clone().text() : '{}'))));
    }
    return answer(input, init);
  }, { preconnect: () => undefined });
  const { ParityProviders } = await import('@/components/chat/engine/native/testing/ParityProviders');
  const { WorkStatusLeadSection } = await import('./WorkStatusLeadSection');
  const { useUIStore } = await import('@/stores/useUIStore');
  const { getSyncChildStores } = await import('@/sync/sync-refs');
  const previous = useUIStore.getState();
  useUIStore.setState({ workStatusExpandedSections: {}, isMobile: false });
  restore = () => useUIStore.setState(previous, true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  render = async (children) => {
    await act(async () => root.render(
      <ParityProviders sessionId={sessionId} directory={directory}>
        {children}
        <WorkStatusLeadSection sessionId={sessionId} directory={directory} visible />
      </ParityProviders>,
    ));
    await settle();
  };
  await act(async () => root.render(<ParityProviders sessionId={sessionId} directory={directory} />));
  setSession = async (metadata, messages = []) => {
    const store = getSyncChildStores().ensureChild(directory, { bootstrap: false });
    await act(async () => store.setState({
      session: [{
        id: sessionId, directory, projectID: 'p', title: 'Release', time: { created: 1, updated: 1 }, metadata,
        cost: 0, tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
      }],
      message: { [sessionId]: messages },
    }));
    await settle();
  };
});

afterEach(async () => {
  await act(async () => root.unmount());
  restore();
  await dom.restore();
});

const lead = (value?: DigestFixture, answered?: string[], dismissed?: string[]): Session['metadata'] => (
  JSON.parse(JSON.stringify({ openchamber: { lead: { at: 1, digest: value, answered, dismissed } } }))
);

test('only a lead with an open question or suggestion has the section, and showing it asks the server for nothing', async () => {
  await setSession({});
  await render();
  expect(section()).toBeNull();
  await setSession(lead());
  expect(section()).toBeNull();
  await setSession(lead(digest({ tracks: [{ id: 't', title: 'Docs', line: '' }], news: [{ text: 'Live', at: 5 }] })));
  expect(section()).toBeNull();

  await setSession(lead(digest({ questions: [question('a'), question('b')], suggestions: ['Add a smoke test'] })));
  expect(heading()).toBe('Lead2 need you');
  await until(() => card('section', 'a')?.textContent?.includes('Which way for a?') === true);
  expect([...card('section', 'a')?.querySelectorAll('button') ?? []].map((item) => item.textContent).filter(Boolean)).toEqual(['Now (Recommended)', 'Later']);
  expect(suggestions('section').map((item) => item.textContent)).toEqual(['Add a smoke testAcceptDecline']);
  await setSession(lead(digest({ suggestions: ['Add a smoke test'] })));
  expect(heading()).toBe('LeadSuggestions · 1');
  expect(requests).toEqual([]);
});

test('the section and the overview hold one draft, and what is being sent cannot be sent again from either', async () => {
  const { LeadDigestRow } = await import('../column/LeadDigestRow');
  const { useContextWindowStore } = await import('@/lib/contextWindow/store');
  const detached = useContextWindowStore.getState().detached;
  useContextWindowStore.setState({ detached: true });
  let fail = () => {};
  const held = new Promise<Response>((resolve) => { fail = () => resolve(new Response('{}', { status: 500 })); });
  try {
    const asked = digest({ questions: [question('a'), question('b')], suggestions: ['Add a smoke test'] });
    await setSession(lead(asked));
    await render(<LeadDigestRow sessionId={sessionId} directory={directory} />);
    await openOverview();
    await until(() => card('overview', 'a') !== null);

    await press(card('section', 'a'), 'Now');
    expect(section()?.querySelector('[data-lead-section-unsent]')?.textContent).toBe('Not sent yetSend');
    await press(card('overview', 'a'), 'Change');
    expect(state('section', 'a')).toBe('open');
    await press(card('overview', 'a'), 'Later');
    await press(suggestions('section')[0], 'Decline');
    expect(buttonIn(suggestions('overview')[0], 'Decline').getAttribute('aria-pressed')).toBe('true');
    expect(replies()).toEqual([]);

    hold = held;
    await press(card('section', 'b'), 'Now');
    const sent = [{
      answers: [{ id: 'a', at: 1, question: 'Question a', answer: 'Later' }, { id: 'b', at: 1, question: 'Question b', answer: 'Now' }],
      suggestions: [{ item: 'Add a smoke test', accepted: false }],
    }];
    expect(replies()).toEqual(sent);
    // The server's record arrives while the reply is still on its way.
    await setSession(lead(asked, ['a@1', 'b@1']));
    for (const surface of ['section', 'overview'] as const) {
      expect(buttonIn(surfaceRoot(surface), 'Send').disabled).toBe(true);
      expect(buttonIn(card(surface, 'a'), 'Change').disabled).toBe(true);
      expect(buttonIn(suggestions(surface)[0], 'Accept').disabled).toBe(true);
    }
    hold = undefined;
    respond = () => new Response('{}', { status: 500 });
    fail();
    await until(() => state('section', 'a') === 'gone');
    await setSession(lead(asked));
    expect([state('section', 'a'), state('overview', 'b')]).toEqual(['staged', 'staged']);
    expect(buttonIn(suggestions('section')[0], 'Decline').getAttribute('aria-pressed')).toBe('true');
    expect(replies()).toEqual(sent);

    respond = () => Response.json(emptyOverview);
    await press(surfaceRoot('overview'), 'Send');
    await until(() => state('overview', 'a') === 'sent');
    await setSession(lead(digest({ updatedAt: 2 })));
    expect(section()).toBeNull();
    expect([state('overview', 'a'), state('overview', 'b')]).toEqual(['sent', 'sent']);
  } finally {
    hold = undefined;
    useContextWindowStore.setState({ detached });
  }
});

test('the overview row opens the questions page, fresh or from another page, and Back returns to the overview', async () => {
  const { LeadDigestRow } = await import('../column/LeadDigestRow');
  const { useContextWindowStore } = await import('@/lib/contextWindow/store');
  const detached = useContextWindowStore.getState().detached;
  useContextWindowStore.setState({ detached: true });
  const complete = 'complete';
  const direction = {
    id: 'docs', title: 'Docs', state: 'active', goal: null, line: '', closedAt: null, updatedAt: 1, sessions: [], results: [], poolIds: [],
    stats: {
      agents: 0, activeAgents: 0, activeMs: 0, tokens: 0, cost: 0,
      coverage: { agents: complete, activeAgents: complete, activeMs: complete, tokens: complete, cost: complete },
    },
  };
  respond = () => Response.json({ ...emptyOverview, directions: [direction] });
  const inOverview = (selector: string) => surfaceRoot('overview')?.querySelector<HTMLElement>(selector) ?? null;
  const back = () => inOverview('button:has(> bdi)');
  try {
    await setSession(lead(digest({ questions: [question('a')] })));
    await render(<LeadDigestRow sessionId={sessionId} directory={directory} />);
    await openOverview();
    await until(() => back() !== null);
    expect([state('overview', 'a'), inOverview('[data-lead-direction]')]).toEqual(['open', null]);
    await act(async () => back()?.click());
    await until(() => inOverview('[data-lead-direction="docs"]') !== null);
    expect(back()).toBeNull();

    await act(async () => inOverview('[data-lead-direction="docs"]')?.click());
    await until(() => back() !== null);
    expect(state('overview', 'a')).toBe('gone');
    await openOverview();
    await until(() => state('overview', 'a') === 'open');
    expect(inOverview('[data-lead-direction]')).toBeNull();
    await act(async () => back()?.click());
    await until(() => inOverview('[data-lead-direction="docs"]') !== null);
    expect(back()).toBeNull();
  } finally {
    useContextWindowStore.setState({ detached });
  }
});

test('what was sent here stays as sent until the lead writes its next digest', async () => {
  const asked = digest({ questions: [question('c')], suggestions: ['Keep the changelog short'] });
  await setSession(lead(asked));
  await render();
  await press(card('section', 'c'), 'Now');
  await press(suggestions('section')[0], 'Decline');
  await until(() => state('section', 'c') === 'sent');
  expect(suggestions('section').map((item) => item.textContent)).toEqual(['Keep the changelog shortDeclined']);
  const recorded = lead(asked, ['c@1'], ['Keep the changelog short']);
  await setSession(recorded);
  expect(state('section', 'c')).toBe('sent');
  expect(suggestions('section')).toHaveLength(1);
  expect(heading()).toBe('Lead');
  await setSession(lead(digest({ updatedAt: 2 })));
  expect(section()).toBeNull();
});

test('an answer recorded by another client stays gone while the rest is sent from here', async () => {
  const asked = digest({ questions: [question('e'), question('f')] });
  await setSession(lead(asked));
  await render();
  await press(card('section', 'e'), 'Now');
  await setSession(lead(asked, ['e@1']));
  expect(state('section', 'e')).toBe('gone');
  let finish = () => {};
  hold = new Promise<Response>((resolve) => { finish = () => resolve(new Response('{}', { status: 500 })); });
  await press(card('section', 'f'), 'Now');
  expect([state('section', 'e'), state('section', 'f')]).toEqual(['gone', 'staged']);
  expect(replies().map(({ answers }) => answers.map(({ id }) => id))).toEqual([['f']]);
  hold = undefined;
  respond = () => new Response('{}', { status: 500 });
  finish();
  await settle();
  await setSession(lead(asked));
  expect(state('section', 'e')).toBe('staged');
});

test('a hidden window freezes the section, its child titles included, and showing it catches up', async () => {
  const { getSyncChildStores } = await import('@/sync/sync-refs');
  const showWindow = (shown: boolean) => act(async () => {
    window.dispatchEvent(new CustomEvent('openchamber:window-visibility', { detail: shown }));
  });
  const update = async (title: string, asked: DigestFixture) => {
    await setSession(lead(asked));
    const store = getSyncChildStores().ensureChild(directory, { bootstrap: false });
    await act(async () => store.setState(({ session }) => ({
      session: session.flatMap((item) => [item, { ...item, id: 'ses_child', title, metadata: undefined }]),
    })));
    await settle();
  };
  const asked = { ...question('g'), sessionId: 'ses_child' };
  await render();
  await update('Child one', digest({ questions: [asked] }));
  expect(card('section', 'g')?.textContent).toContain('Child one');

  await showWindow(false);
  await update('Child two', digest({ questions: [asked, question('h')], updatedAt: 2 }));
  expect(card('section', 'g')?.textContent).toContain('Child one');
  expect(state('section', 'h')).toBe('gone');

  await showWindow(true);
  expect(card('section', 'g')?.textContent).toContain('Child two');
  expect(state('section', 'h')).toBe('open');
});

test('VS Code cannot record an answer, so it lists the items and opens the overview for them', async () => {
  Object.defineProperty(window, '__VSCODE_CONFIG__', { value: {}, configurable: true });
  try {
    await setSession(lead(digest({ questions: [question('d')], suggestions: ['Add a smoke test'] })));
    await render();
    expect([rows('question'), rows('suggestion')]).toEqual([['Question d'], ['Add a smoke test']]);
    expect([state('section', 'd'), suggestions('section').length]).toEqual(['gone', 0]);
  } finally {
    Reflect.deleteProperty(window, '__VSCODE_CONFIG__');
  }
});

test('an order saved before the section existed gets it on top, a saved place stays, and only a lead has it', () => {
  const saved = ['mcp', 'session', 'usage', 'repository'];
  expect(resolveWorkStatusSectionOrder(saved, []).slice(0, 4)).toEqual(['lead', 'mcp', 'session', 'usage']);
  expect(resolveWorkStatusSectionOrder(saved, [], ['lead'])).not.toContain('lead');
  expect(resolveWorkStatusSectionOrder(['session', 'lead', 'repository'], []).slice(0, 3)).toEqual(['session', 'lead', 'repository']);
});
