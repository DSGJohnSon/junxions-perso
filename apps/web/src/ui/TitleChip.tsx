import { t } from '../i18n';

interface TitleChipProps {
  /** Puzzle number; 0 until the daily puzzle exists. */
  number: number;
}

/** Top-left identity chip: puzzle number and name, light-glass style. */
export function TitleChip({ number }: TitleChipProps) {
  return (
    <h1 class="title-chip glass">
      <span class="title-chip__number">{t('title.number', { n: number })}</span>
      <span class="title-chip__sep" aria-hidden="true">
        ·
      </span>
      <span class="title-chip__name">{t('app.name')}</span>
    </h1>
  );
}
