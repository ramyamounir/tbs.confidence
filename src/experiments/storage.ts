import type { Experiment } from '../engine/types';
import { FORMAT, parseExperiment, VERSION } from './schema';

export const MAX_SAVED = 100;
export const EXPERIMENTS_KEY = 'tbp-confidence-experiments';

/** Experiments the user saved in this browser. Unreadable entries are dropped. */
export function readSavedExperiments(
  storage: Storage | undefined = globalThis.localStorage,
): Experiment[] {
  try {
    const raw = storage?.getItem(EXPERIMENTS_KEY);
    if (!raw) return [];
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    const out: Experiment[] = [];
    for (const item of list.slice(0, MAX_SAVED)) {
      const r = parseExperiment(item);
      if (r.ok) out.push(r.experiment);
    }
    return out;
  } catch {
    return [];
  }
}

/** Returns false when the browser refused to store (private mode, quota). */
export function writeSavedExperiments(
  list: Experiment[],
  storage: Storage | undefined = globalThis.localStorage,
): boolean {
  try {
    storage?.setItem(
      EXPERIMENTS_KEY,
      JSON.stringify(list.map((p) => ({ format: FORMAT, version: VERSION, ...p }))),
    );
    return true;
  } catch {
    return false;
  }
}
