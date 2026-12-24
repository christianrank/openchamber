import React, { act } from 'react';
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import type { GitLogEntry } from '@/lib/api/types';
import type { WalkthroughTarget } from '@/lib/walkthrough/types';
import type { useWalkthroughCommitRange } from './useWalkthroughCommitRange';

const dom = new Window({ url: 'http://localhost' });
const originals = new Map<string, PropertyDescriptor | undefined>();
const originalFetch = globalThis.fetch;

const commit = (name: string, ...parents: string[]): GitLogEntry => ({
  hash: name, message: name, parents, date: '2026-09-09T09:22:00Z', refs: '', body: '',
  author_name: 'Test Author', author_email: 'test@example.com', filesChanged: 1, insertions: 1, deletions: 0,
});
// root - first - second - merge - last, where the merge brings in `side`, cut from `first`.
const HISTORY = [
  commit('last', 'merge'), commit('merge', 'second', 'side'), commit('side', 'first'),
  commit('second', 'first'), commit('first', 'root'), commit('root'),
];
let history = HISTORY;
const entry = (name: string) => HISTORY.find((candidate) => candidate.hash === name) ?? commit(name);

beforeAll(() => {
  const globals = {
    window: dom, document: dom.document, navigator: dom.navigator, location: dom.location, localStorage: dom.localStorage,
    Element: dom.Element, HTMLElement: dom.HTMLElement, Node: dom.Node, customElements: dom.customElements,
    CSSStyleSheet: dom.CSSStyleSheet, Event: dom.Event, CustomEvent: dom.CustomEvent,
    requestAnimationFrame: dom.requestAnimationFrame.bind(dom), cancelAnimationFrame: dom.cancelAnimationFrame.bind(dom),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const [name, value] of Object.entries(globals)) {
    originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  globalThis.fetch = Object.assign(async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost');
    if (url.pathname !== '/api/git/log') return new Promise<Response>(() => {});
    return Response.json({ all: history, latest: history[0] ?? null, total: history.length });
  }, originalFetch);
});

afterAll(async () => {
  globalThis.fetch = originalFetch;
  await dom.happyDOM.abort();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

beforeEach(async () => {
  history = HISTORY;
  const { useCommitSelectionStore } = await import('@/stores/useCommitSelectionStore');
  useCommitSelectionStore.setState({ selections: new Map(), ranges: new Map() });
});

interface Captured {
  current: ReturnType<typeof useWalkthroughCommitRange> | null;
}

const mount = async () => {
  const { createRoot } = await import('react-dom/client');
  const { I18nProvider } = await import('@/lib/i18n');
  const { RuntimeAPIContext } = await import('@/contexts/runtimeAPIContext');
  const { createWebAPIs } = await import('../../../../../web/src/api/index');
  const module = await import('./useWalkthroughCommitRange');
  const apis = createWebAPIs();
  const captured: Captured = { current: null };
  const chosen: string[] = [];
  const Harness = ({ branch }: { branch: string }) => {
    captured.current = module.useWalkthroughCommitRange('/repo', branch, true, (source) => { chosen.push(`${source.from}..${source.to}`); });
    return null;
  };
  const root = createRoot(document.createElement('div'));
  const range = () => {
    if (!captured.current) throw new Error('The range did not render');
    return captured.current;
  };
  return {
    range,
    chosen,
    show: (branch: string) => act(async () => {
      root.render(<I18nProvider><RuntimeAPIContext.Provider value={apis}><Harness branch={branch} /></RuntimeAPIContext.Provider></I18nProvider>);
    }),
    selectFrom: (name: string) => act(async () => range().selectFrom(entry(name))),
    selectTo: (name: string) => act(async () => range().selectTo(entry(name))),
    refresh: () => act(async () => range().refresh()),
    unmount: () => act(async () => root.unmount()),
  };
};
const names = (commits: readonly GitLogEntry[]) => commits.map((entry) => entry.hash);

test('the range ends at the newest commit and waits for its first one', async () => {
  const { useCommitSelectionStore } = await import('@/stores/useCommitSelectionStore');
  const view = await mount();
  await view.show('feature');
  expect(view.range().to?.hash).toBe('last');
  expect(view.range().source).toBeNull();

  await view.selectFrom('second');
  expect(view.range().source).toEqual({ kind: 'range', from: 'second', to: 'last' });
  // Commit mode and Changes keep their own choice.
  expect(useCommitSelectionStore.getState().selections.size).toBe(0);

  // A commit made meanwhile does not move the range on screen.
  history = [commit('newer', 'last'), ...HISTORY];
  await view.refresh();
  expect(names(view.range().commits)[0]).toBe('newer');
  expect(view.range().source).toEqual({ kind: 'range', from: 'second', to: 'last' });
  await view.unmount();
});

test('only commits the last one contains can start the range', async () => {
  const view = await mount();
  await view.show('feature');
  expect(names(view.range().fromCommits)).toEqual(names(HISTORY));
  await view.selectTo('second');
  expect(names(view.range().fromCommits)).toEqual(['second', 'first', 'root']);

  // An amended commit has left the history but still stands for itself.
  history = [commit('amended', 'first'), commit('first', 'root'), commit('root')];
  await view.refresh();
  expect(names(view.range().fromCommits)).toEqual(['second', 'first', 'root']);
  await view.unmount();
});

test('a new last commit keeps the first one only while it still contains it', async () => {
  const view = await mount();
  await view.show('feature');
  await view.selectFrom('side');
  await view.selectTo('merge');
  expect(view.range().source).toEqual({ kind: 'range', from: 'side', to: 'merge' });

  await view.selectTo('second');
  expect(view.range().from).toBeNull();
  expect(view.chosen).toEqual(['side..last', 'side..merge']);
  expect(view.range().to?.hash).toBe('second');
  expect(view.range().source).toBeNull();
  await view.unmount();
});

test('each list previews the commits the range diff would cover', async () => {
  const view = await mount();
  await view.show('feature');
  const from = (name: string) => [...view.range().rangeFrom(entry(name)) ?? []];
  const to = (name: string) => [...view.range().rangeTo(entry(name)) ?? []];
  // The merge brings `side` into the diff, although it was cut before `second`.
  expect(from('second')).toEqual(['last', 'merge', 'side', 'second']);
  expect(to('merge')).toEqual([]);

  await view.selectFrom('second');
  expect(to('merge')).toEqual(['merge', 'side', 'second']);
  expect(to('second')).toEqual(['second']);
  // These do not contain the first commit, so choosing them would ask for it again.
  expect(to('side')).toEqual([]);
  expect(to('first')).toEqual([]);
  await view.unmount();
});

test('each branch gets its last range back, also after the panel closed', async () => {
  const view = await mount();
  await view.show('feature');
  await view.selectFrom('first');
  await view.show('other');
  expect(view.range().source).toBeNull();
  await view.unmount();

  const reopened = await mount();
  await reopened.show('feature');
  expect(reopened.range().source).toEqual({ kind: 'range', from: 'first', to: 'last' });
  await reopened.unmount();
});

test('a branch without commits offers nothing to choose', async () => {
  history = [];
  const view = await mount();
  await view.show('feature');
  expect(view.range().to).toBeNull();
  expect(view.range().fromCommits).toEqual([]);
  expect(view.range().source).toBeNull();
  await view.unmount();
});

test('a range that waits for its first commit does not show the generation of another source', async () => {
  const { createRoot } = await import('react-dom/client');
  const { I18nProvider } = await import('@/lib/i18n');
  const { useWalkthroughStore } = await import('@/stores/useWalkthroughStore');
  const { useWalkthroughReview } = await import('./useWalkthroughReview');
  const target: WalkthroughTarget = { source: { kind: 'working-tree', scope: 'all' } };
  const shown: boolean[] = [];
  const Harness = ({ waiting }: { waiting: boolean }) => {
    shown.push(useWalkthroughReview({ directory: '/repo', target, visible: false, needsSourceSelection: waiting, revision: '' }).isGenerating);
    return null;
  };
  const root = createRoot(document.createElement('div'));
  const show = (waiting: boolean) => act(async () => root.render(<I18nProvider><Harness waiting={waiting} /></I18nProvider>));
  void useWalkthroughStore.getState().generate('/repo', target, { force: false, language: 'en' });
  await show(false);
  expect(shown.at(-1)).toBe(true);
  await show(true);
  expect(shown.at(-1)).toBe(false);
  await show(false);
  expect(shown.at(-1)).toBe(true);
  await act(async () => root.unmount());
});
