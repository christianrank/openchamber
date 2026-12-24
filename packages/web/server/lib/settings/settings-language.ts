import { z } from 'zod';
import type { SettingsDocument } from './settings-helpers.js';

const uiLocaleSchema = z.enum(['en', 'de', 'fr', 'nl', 'zh-CN', 'zh-TW', 'uk', 'es', 'pt-BR', 'ko', 'pl', 'ja', 'tr', 'ar', 'he', 'it', 'gl']);

const languageSettingsSchema = z.object({
  locale: uiLocaleSchema.optional().catch(undefined),
  walkthroughLanguage: z.union([z.literal('interface'), uiLocaleSchema]).optional().catch(undefined),
});

type LanguageSettings = z.infer<typeof languageSettingsSchema>;

export const sanitizeLanguageSettings = (candidate: SettingsDocument): LanguageSettings => {
  const { locale, walkthroughLanguage } = languageSettingsSchema.parse(candidate);
  const result: LanguageSettings = {};
  if (locale) result.locale = locale;
  if (walkthroughLanguage) result.walkthroughLanguage = walkthroughLanguage;
  return result;
};
