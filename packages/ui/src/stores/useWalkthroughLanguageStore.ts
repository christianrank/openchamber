import { create } from 'zustand';

import { LOCALES, type Locale } from '@/lib/i18n/runtime';
import { getRuntimeKey } from '@/lib/runtime-switch';

export const INTERFACE_LANGUAGE = 'interface';

export type WalkthroughLanguage = typeof INTERFACE_LANGUAGE | Locale;

export const WALKTHROUGH_LANGUAGES = [INTERFACE_LANGUAGE, ...LOCALES] as const;

type WalkthroughLanguageState = {
  walkthroughLanguage: WalkthroughLanguage;
  runtimeKey: string | null;
};

export const useWalkthroughLanguageStore = create<WalkthroughLanguageState>()(() => ({
  walkthroughLanguage: INTERFACE_LANGUAGE,
  runtimeKey: null,
}));

export const selectWalkthroughLanguage = (state: WalkthroughLanguageState): WalkthroughLanguage => (
  state.runtimeKey === getRuntimeKey() ? state.walkthroughLanguage : INTERFACE_LANGUAGE
);

export const readWalkthroughLanguage = (): WalkthroughLanguage => (
  selectWalkthroughLanguage(useWalkthroughLanguageStore.getState())
);

export const setWalkthroughLanguage = (walkthroughLanguage: WalkthroughLanguage): void => {
  useWalkthroughLanguageStore.setState({ walkthroughLanguage, runtimeKey: getRuntimeKey() });
};
