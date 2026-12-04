import { computed, signal } from '@preact/signals';

export type Locale = 'fr' | 'en';

/** French is the source language: its keys define the message catalogue. */
const fr = {
  'app.name': 'Junxions',
  'title.number': 'N° {n}',
} as const;

export type MessageKey = keyof typeof fr;

const en: Record<MessageKey, string> = {
  'app.name': 'Junxions',
  'title.number': 'No. {n}',
};

const catalogues: Record<Locale, Record<MessageKey, string>> = { fr, en };

/** French for French-speaking browsers, English otherwise. */
function detectLocale(): Locale {
  const lang = typeof navigator === 'undefined' ? 'fr' : navigator.language;
  return lang.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

/** Current UI language. Components reading t() re-render when it changes. */
export const locale = signal<Locale>(detectLocale());

const catalogue = computed(() => catalogues[locale.value]);

/** Translates a key, replacing {name} placeholders with params. */
export function t(key: MessageKey, params?: Record<string, string | number>): string {
  const template = catalogue.value[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}
