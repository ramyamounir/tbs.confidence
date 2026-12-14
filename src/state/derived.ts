import { useMemo } from 'react';
import { buildEvents } from '../engine/events';
import { parseQuery, type Query } from '../engine/query';
import { hasSelected } from './rules';
import type { Episode, Result, SimEvent } from '../engine/types';
import { runFor, type Run } from './run';
import { useAppStore } from './store';

/** The episode on screen: generated evidence up to the step the done gate opens (see `run.ts`). */
function useRun(): Run {
  const groups = useAppStore((s) => s.experiment.groups);
  const episode = useAppStore((s) => s.experiment.episode);
  const seed = useAppStore((s) => s.experiment.seed);
  const knobs = useAppStore((s) => s.experiment.knobs);
  return runFor({ groups, episode, seed, knobs });
}

export function useEpisode(): Episode {
  return useRun().ep;
}

export function useResult(): Result {
  return useRun().res;
}

export function useEvents(): SimEvent[] {
  const ep = useEpisode();
  const res = useResult();
  const n = useAppStore((s) => s.experiment.knobs.settleSteps);
  return useMemo(() => buildEvents(ep, res, n), [ep, res, n]);
}

/** The parsed Show rule. */
export function useQuery(): Query {
  const ep = useEpisode();
  const res = useResult();
  const text = useAppStore((s) => s.view.query);
  // Only a rule that says `selected` has to be read again when the selection changes.
  const selection = useAppStore((s) => (hasSelected(text) ? s.selection : EMPTY));
  return useMemo(() => parseQuery(text, ep, res, new Set(selection)), [text, ep, res, selection]);
}

const EMPTY: number[] = [];

/**
 * Which hypotheses the charts and the table show: 1 per visible hypothesis, or null when the
 * Show rule lets everything through.
 */
export function useMask(): Uint8Array | null {
  const ep = useEpisode();
  const query = useQuery();
  const step = useAppStore((s) => (query.test ? s.view.step : 0));
  return useMemo(() => {
    const test = query.test;
    if (!test) return null;
    const mask = new Uint8Array(ep.count);
    for (let h = 0; h < ep.count; h++) mask[h] = test(h, step) ? 1 : 0;
    return mask;
  }, [ep, query, step]);
}

export function countMask(mask: Uint8Array | null, total: number): number {
  if (!mask) return total;
  let n = 0;
  for (let i = 0; i < mask.length; i++) n += mask[i];
  return n;
}
