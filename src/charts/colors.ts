/*
 * Chart colours. Chart SVGs and canvases never use classes or CSS variables: components set
 * `fill` / `stroke` from these token names, resolved to literal values by `useTokens()` (so an
 * exported PNG, rendered outside the page, keeps its colours).
 *
 * Colour never identifies a single hypothesis: categories are objects, groups or states. Amber
 * (`--select`) always means selected, the accent blue always means hovered.
 */

/** Every token a chart may draw with; also the list PNG export resolves. */
export const CHART_TOKENS = [
  '--panel',
  '--viewport',
  '--border',
  '--text',
  '--muted',
  '--faint',
  '--accent',
  '--accent-bg',
  '--row-alt',
  '--select',
  '--warn',
  '--worse',
  '--cat-1',
  '--cat-2',
  '--cat-3',
  '--cat-4',
  '--cat-5',
  '--cat-6',
  '--cat-7',
  '--cat-8',
  '--st-alive',
  '--st-held',
  '--st-sent',
  '--st-deleted',
] as const;

export type ChartToken = (typeof CHART_TOKENS)[number];
export type ChartTokens = Record<ChartToken, string>;

/** The same value as `--font-mono` (not read from CSS: `@theme inline` may not emit it). */
export const CHART_FONT = "'JetBrains Mono', ui-monospace, monospace";

export const CAT_COUNT = 8;
const CAT_TOKENS = [
  '--cat-1',
  '--cat-2',
  '--cat-3',
  '--cat-4',
  '--cat-5',
  '--cat-6',
  '--cat-7',
  '--cat-8',
] as const;

/** CSS variable of category i (for HTML swatches). */
export function catVar(i: number): string {
  return `var(${CAT_TOKENS[((i % CAT_COUNT) + CAT_COUNT) % CAT_COUNT]})`;
}

/** Literal colour of category i (for charts). */
export function catColor(tokens: ChartTokens, i: number): string {
  return tokens[CAT_TOKENS[((i % CAT_COUNT) + CAT_COUNT) % CAT_COUNT]];
}

export const STATE_TOKEN = {
  alive: '--st-alive',
  held: '--st-held',
  sent: '--st-sent',
  deleted: '--st-deleted',
  unborn: '--st-deleted',
} as const;

export const STATE_LABEL = {
  alive: 'alive',
  held: 'in top set, held',
  sent: 'sent',
  deleted: 'deleted',
  unborn: 'not born yet',
} as const;
