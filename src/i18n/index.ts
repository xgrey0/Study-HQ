import { useMemo } from 'react';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  formatLongDate,
  formatMinutesCompact,
  formatMonthYear,
  formatShortDate,
  formatTimeDisplay,
  getLocalizedMonthName,
  getLocalizedWeekdayShort,
} from '../lib/dateUtils';
import type { AppLanguage, TimeFormat } from '../types/study';
import { arMessages } from './ar';
import { ckbMessages } from './ckb';
import { enMessages } from './en';
import type { TranslationDictionary, TranslationKey } from './types';

export interface LanguageOption {
  id: AppLanguage;
  label: string;
  nativeLabel: string;
  dir: 'ltr' | 'rtl';
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { id: 'en', label: 'English', nativeLabel: 'English', dir: 'ltr' },
  { id: 'ar', label: 'Arabic', nativeLabel: 'العربية', dir: 'rtl' },
  { id: 'ckb', label: 'Kurdish (Sorani)', nativeLabel: 'کوردیی سۆرانی', dir: 'rtl' },
];

export const TRANSLATIONS: Record<AppLanguage, TranslationDictionary> = {
  en: enMessages,
  ar: arMessages,
  ckb: ckbMessages,
};

export function normalizeLanguage(raw: unknown): AppLanguage {
  if (raw === 'ar' || raw === 'ckb') return raw;
  return 'en';
}

export function getLanguageDirection(language: AppLanguage): 'ltr' | 'rtl' {
  return language === 'ar' || language === 'ckb' ? 'rtl' : 'ltr';
}

function getNestedValue(dict: TranslationDictionary, key: string): string | undefined {
  const parts = key.split('.');
  let current: unknown = dict;
  for (const part of parts) {
    if (!current || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === 'string' ? current : undefined;
}

export function translate(
  language: AppLanguage,
  key: TranslationKey,
  vars?: Record<string, string | number>
): string {
  const dict = TRANSLATIONS[language] || enMessages;
  let template = getNestedValue(dict, key) ?? getNestedValue(enMessages, key) ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      template = template.replaceAll(`{${k}}`, String(v));
    }
  }
  return template;
}

export function useI18n() {
  const { language, setLanguage, dir, assistantName, workspace } = useWorkspace();
  const timeFormat: TimeFormat = workspace.preferences.timeFormat || '24h';

  return useMemo(
    () => ({
      language,
      setLanguage,
      dir,
      isRtl: dir === 'rtl',
      assistantName,
      t: (key: TranslationKey, vars?: Record<string, string | number>) =>
        translate(language, key, { assistantName, ...vars }),
      formatDateShort: (dateStr: string) => formatShortDate(dateStr, language),
      formatDateLong: (dateStr: string) => formatLongDate(dateStr, language),
      formatMonthYear: (date: Date) => formatMonthYear(date, language),
      formatWeekdayShort: (dayIndex: number) => getLocalizedWeekdayShort(dayIndex, language),
      formatMonthName: (monthIndex: number, style: 'long' | 'short' = 'long') =>
        getLocalizedMonthName(monthIndex, language, style),
      formatTime: (timeStr: string, fmt: TimeFormat = timeFormat) =>
        formatTimeDisplay(timeStr, fmt, language),
      formatDuration: (mins: number) => formatMinutesCompact(mins, language),
    }),
    [language, setLanguage, dir, assistantName, timeFormat]
  );
}

export type { TranslationDictionary, TranslationKey };
