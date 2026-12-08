import type { Episode, Result } from '../engine/types';
import type { ColorBy } from '../state/store';
import { catColor, type ChartTokens } from './colors';

export interface Coloring {
  /** Summary series are per object, or per group when colouring by group. */
  by: 'object' | 'group';
  /** Literal colour per category (objects, groups, or the three live states). */
  colors: string[];
  labels: string[];
  /** Category of hypothesis h at step t (the step only matters for states). */
  categoryOf(h: number, t: number): number;
  perStep: boolean;
  seriesColor(key: number): string;
}

export const LIVE_STATE_LABELS = ['alive', 'in top set, held', 'sent'];

/** How hypotheses map to colours. Colour is never one hypothesis: only object, group or state. */
export function coloring(ep: Episode, res: Result, tokens: ChartTokens, color: ColorBy): Coloring {
  if (color === 'state') {
    const w = ep.width;
    return {
      by: 'object',
      colors: [tokens['--st-alive'], tokens['--st-held'], tokens['--st-sent']],
      labels: LIVE_STATE_LABELS,
      categoryOf: (h, t) => (res.sent[h * w + t] === 1 ? 2 : res.inTop[h * w + t] === 1 ? 1 : 0),
      perStep: true,
      seriesColor: () => tokens['--text'],
    };
  }
  if (color === 'group') {
    const colors = ep.groups.map((_, i) => catColor(tokens, i));
    return {
      by: 'group',
      colors,
      labels: ep.groups.map((g) => g.name),
      categoryOf: (h) => ep.groupOf[h],
      perStep: false,
      seriesColor: (k) => colors[k],
    };
  }
  const colors = ep.objects.map((_, i) => catColor(tokens, i));
  return {
    by: 'object',
    colors,
    labels: ep.objects,
    categoryOf: (h) => ep.objectOf[h],
    perStep: false,
    seriesColor: (k) => colors[k],
  };
}
