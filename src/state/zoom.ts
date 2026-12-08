import { create } from 'zustand';
import type { Metric } from '../engine/summarize';

export type Range = [number, number];

/**
 * Visible window of the charts. Kept apart from the main store because it changes on every wheel
 * tick. The step range is shared by every chart; each value chart has its own value range.
 * `null` means the whole axis.
 */
export interface ZoomState {
  x: Range | null;
  y: Record<Metric, Range | null>;
  setX(x: Range | null): void;
  setY(metric: Metric, y: Range | null): void;
  reset(): void;
}

const same = (a: Range | null, b: Range | null) =>
  a === b || (a !== null && b !== null && a[0] === b[0] && a[1] === b[1]);

const NO_Y: Record<Metric, Range | null> = { evidence: null, full: null, output: null };

export const useZoom = create<ZoomState>()((set, get) => ({
  x: null,
  y: NO_Y,
  setX: (x) => {
    if (!same(get().x, x)) set({ x });
  },
  setY: (metric, y) => {
    if (!same(get().y[metric], y)) set({ y: { ...get().y, [metric]: y } });
  },
  reset: () => {
    const s = get();
    if (s.x !== null || s.y !== NO_Y) set({ x: null, y: NO_Y });
  },
}));

export function isZoomed(s: ZoomState): boolean {
  return s.x !== null || s.y.evidence !== null || s.y.full !== null || s.y.output !== null;
}

/**
 * Scale `range` by `factor` around `anchor` (factor < 1 zooms in), kept inside `full` and at least
 * `minSpan` wide. Returns null when the result is the whole axis.
 */
export function zoomRange(
  range: Range,
  full: Range,
  anchor: number,
  factor: number,
  minSpan: number,
): Range | null {
  const fullSpan = full[1] - full[0];
  const span = Math.max(Math.min(minSpan, fullSpan), (range[1] - range[0]) * factor);
  if (span >= fullSpan * 0.999) return null;
  const a = Math.max(range[0], Math.min(range[1], anchor));
  const at = (a - range[0]) / (range[1] - range[0] || 1);
  return panRange([a - at * span, a + (1 - at) * span], full, 0);
}

/** Shift `range` by `delta`, stopping at the ends of `full`. */
export function panRange(range: Range, full: Range, delta: number): Range {
  const span = Math.min(range[1] - range[0], full[1] - full[0]);
  const lo = Math.max(full[0], Math.min(full[1] - span, range[0] + delta));
  return [lo, lo + span];
}
