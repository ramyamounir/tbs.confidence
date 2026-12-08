import { create } from 'zustand';

/**
 * Hover is kept apart from the main store: it changes on every mouse move, and only the small
 * highlight components (one per chart, the hovered table row) subscribe to it.
 */
export interface HoverState {
  /** Hovered hypothesis. */
  id: number | null;
  /** Step under the pointer in a chart. */
  step: number | null;
  setHover(id: number | null, step?: number | null): void;
}

export const useHover = create<HoverState>()((set, get) => ({
  id: null,
  step: null,
  setHover: (id, step) => {
    const s = get();
    const st = step === undefined ? s.step : step;
    if (s.id !== id || s.step !== st) set({ id, step: st });
  },
}));
