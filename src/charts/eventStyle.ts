import type { EventKind } from '../engine/types';

/** Glyph and colour class per event kind (the same glyphs label the Events tab). */
export const EVENT_STYLE: Record<EventKind, { glyph: string; cls: string; label: string }> = {
  deletion: { glyph: '▾', cls: 'text-worse', label: 'deletion' },
  burst: { glyph: '✦', cls: 'text-muted', label: 'sampling burst' },
  born: { glyph: '▴', cls: 'text-muted', label: 'added' },
  'topset-start': { glyph: '◆', cls: 'text-st-held', label: 'top set forms' },
  'topset-switch': { glyph: '⇄', cls: 'text-worse', label: 'top set switches' },
  'topset-empty': { glyph: '◇', cls: 'text-worse', label: 'top set empty' },
  'counter-reset': { glyph: '✕', cls: 'text-worse', label: 'counter reset' },
  settled: { glyph: '✓', cls: 'text-text', label: 'settled' },
  'first-send': { glyph: '➤', cls: 'text-st-sent', label: 'first message' },
  done: { glyph: '■', cls: 'text-text', label: 'done' },
};
