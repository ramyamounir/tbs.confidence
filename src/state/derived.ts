import { useMemo } from 'react';
import { computeConfidence } from '../engine/confidence';
import { buildEvents } from '../engine/events';
import { generate } from '../engine/generate';
import { parseQuery, type Query } from '../engine/query';
import { hasSelected } from './rules';
import type { Episode, EpisodeKnobs, Group, Knobs, Result, SimEvent } from '../engine/types';
import { useAppStore } from './store';

/*
 * Derived data, cached on object identity (store updates are immutable, so identity is exact).
 * Two stages: knobs of the Confidence / Symmetry / Discount / Gates tabs never regenerate evidence.
 */

let epKey: { groups: Group[]; episode: EpisodeKnobs; seed: number } | null = null;
let epVal: Episode | null = null;
export function episodeFor(groups: Group[], episode: EpisodeKnobs, seed: number): Episode {
  if (
    !epVal ||
    !epKey ||
    epKey.groups !== groups ||
    epKey.episode !== episode ||
    epKey.seed !== seed
  ) {
    epVal = generate(groups, episode, seed);
    epKey = { groups, episode, seed };
  }
  return epVal;
}

let resKey: { ep: Episode; knobs: Knobs } | null = null;
let resVal: Result | null = null;
export function resultFor(ep: Episode, knobs: Knobs): Result {
  if (!resVal || !resKey || resKey.ep !== ep || resKey.knobs !== knobs) {
    resVal = computeConfidence(ep, knobs);
    resKey = { ep, knobs };
  }
  return resVal;
}

export function useEpisode(): Episode {
  const groups = useAppStore((s) => s.experiment.groups);
  const episode = useAppStore((s) => s.experiment.episode);
  const seed = useAppStore((s) => s.experiment.seed);
  return episodeFor(groups, episode, seed);
}

export function useResult(): Result {
  const ep = useEpisode();
  const knobs = useAppStore((s) => s.experiment.knobs);
  return resultFor(ep, knobs);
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
