import React, { act } from 'react';
import { expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import type { WalkthroughTarget } from '@/lib/walkthrough/types';
import type { DesktopSettings } from '@/lib/settings/registry';
import type { WalkthroughReview } from './useWalkthroughReview';

type SeenReview = { review: WalkthroughReview | null };

const branch = (headRef: string): WalkthroughTarget => ({ source: { kind: 'branch', baseRef: 'main', headRef } });

// The picked language becomes the default for reviews with nothing generated,
// through the settings the server returns, and never relabels a written one.
test('a picked walkthrough language is remembered until Interface language is picked again', async () => {
  const dom = new Window({ url: 'http://localhost' });
  const originals = new Map<string, PropertyDescriptor | undefined>();
  const globals = {
    window: dom, document: dom.document, navigator: dom.navigator, location: dom.location, localStorage: dom.localStorage,
    Element: dom.Element, HTMLElement: dom.HTMLElement, Node: dom.Node, Event: dom.Event, CustomEvent: dom.CustomEvent,
    MutationObserver: dom.MutationObserver, IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const [name, value] of Object.entries(globals)) {
    originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  let stored: Pick<DesktopSettings, 'walkthroughLanguage'> = {};
  const originalFetch = globalThis.fetch;
  const respond = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.includes('/api/walkthrough')) {
      return Response.json({ source: branch('written').source, walkthrough: null, language: 'en', hunks: [], hunkCount: 0 });
    }
    if (!url.includes('/api/config/settings')) return Response.json({});
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    if (method === 'PUT') {
      const body = input instanceof Request ? await input.text() : String(init?.body);
      stored = { ...stored, ...JSON.parse(body) };
    }
    return Response.json(stored);
  };
  globalThis.fetch = Object.assign(respond, originalFetch);

  const { createRoot } = await import('react-dom/client');
  const { I18nProvider } = await import('@/lib/i18n');
  const { useWalkthroughStore } = await import('@/stores/useWalkthroughStore');
  const { useWalkthroughReview } = await import('./useWalkthroughReview');

  const seen: SeenReview = { review: null };
  const Probe = ({ target }: { target: WalkthroughTarget }) => {
    const review = useWalkthroughReview({ directory: '/repo', target, visible: false, needsSourceSelection: false, revision: '' });
    React.useEffect(() => { seen.review = review; });
    return null;
  };
  const container = document.createElement('div');
  const root = createRoot(container);
  const show = async (target: WalkthroughTarget) => {
    await act(async () => root.render(<I18nProvider><Probe target={target} /></I18nProvider>));
    return { choice: seen.review?.languageChoice, active: seen.review?.activeLanguage };
  };

  try {
    const written = branch('written');
    await useWalkthroughStore.getState().load('/repo', written);

    expect(await show(branch('first'))).toEqual({ choice: 'interface', active: 'en' });

    await act(async () => { await seen.review?.selectLanguage('de'); });
    expect(stored.walkthroughLanguage).toBe('de');
    expect(await show(branch('first'))).toEqual({ choice: 'de', active: 'de' });
    expect(await show(branch('second'))).toEqual({ choice: 'de', active: 'de' });
    expect(await show(written)).toEqual({ choice: 'en', active: 'en' });

    await show(branch('second'));
    await act(async () => { await seen.review?.selectLanguage('interface'); });
    expect(stored.walkthroughLanguage).toBe('interface');
    expect(await show(branch('second'))).toEqual({ choice: 'interface', active: 'en' });
    expect(await show(branch('third'))).toEqual({ choice: 'interface', active: 'en' });
  } finally {
    await act(async () => root.unmount());
    useWalkthroughStore.getState().reset();
    globalThis.fetch = originalFetch;
    await dom.happyDOM.abort();
    for (const [name, value] of originals) {
      if (value) Object.defineProperty(globalThis, name, value);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
}, 30_000);
