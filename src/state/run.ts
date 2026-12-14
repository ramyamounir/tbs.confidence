import { computeConfidence } from '../engine/confidence';
import { generate } from '../engine/generate';
import { truncate } from '../engine/truncate';
import type { Episode, EpisodeKnobs, Experiment, Group, Knobs, Result } from '../engine/types';
import { LIMITS } from '../experiments/schema';

/*
 * The episode on screen, cached on object identity (store updates are immutable, so identity is
 * exact). Evidence is generated up to the step limit; the episode then ends at the step the done
 * gate opens, as a Monty episode does. Knobs of the Confidence / Persistence / Gates tabs never
 * regenerate evidence.
 */

/**
 * Steps of evidence to generate: the step limit, or one step past `min_eval_steps` when that is
 * later, so that a high `min_eval_steps` makes the episode run longer.
 */
export function stepLimit(episode: EpisodeKnobs, knobs: Knobs): number {
  return Math.min(LIMITS.steps[1], Math.max(episode.steps, knobs.minSteps + 1));
}

let fullKey: { groups: Group[]; episode: EpisodeKnobs; seed: number; limit: number } | null = null;
let fullVal: Episode | null = null;
function fullEpisode(groups: Group[], episode: EpisodeKnobs, seed: number, limit: number): Episode {
  if (
    !fullVal ||
    !fullKey ||
    fullKey.groups !== groups ||
    fullKey.episode !== episode ||
    fullKey.seed !== seed ||
    fullKey.limit !== limit
  ) {
    fullVal = generate(groups, { ...episode, steps: limit }, seed);
    fullKey = { groups, episode, seed, limit };
  }
  return fullVal;
}

let cutKey: { full: Episode; steps: number } | null = null;
let cutVal: Episode | null = null;
/** Cached, so the episode keeps its identity while knob changes leave the last step where it was. */
function cut(full: Episode, steps: number): Episode {
  if (!cutVal || !cutKey || cutKey.full !== full || cutKey.steps !== steps) {
    cutVal = truncate(full, steps);
    cutKey = { full, steps };
  }
  return cutVal;
}

export interface Run {
  ep: Episode;
  res: Result;
}

let runKey: { full: Episode; knobs: Knobs } | null = null;
let runVal: Run | null = null;
export function runFor(e: Pick<Experiment, 'groups' | 'episode' | 'seed' | 'knobs'>): Run {
  const full = fullEpisode(e.groups, e.episode, e.seed, stepLimit(e.episode, e.knobs));
  if (!runVal || !runKey || runKey.full !== full || runKey.knobs !== e.knobs) {
    const res = computeConfidence(full, e.knobs);
    if (res.doneStep >= 0 && res.doneStep < full.steps) {
      // What happens at a step depends only on the steps before it, so the result is the same.
      const ep = cut(full, res.doneStep);
      runVal = { ep, res: computeConfidence(ep, e.knobs) };
    } else {
      runVal = { ep: full, res };
    }
    runKey = { full, knobs: e.knobs };
  }
  return runVal;
}

/** Last step of the episode on screen. */
export function runSteps(e: Pick<Experiment, 'groups' | 'episode' | 'seed' | 'knobs'>): number {
  return runFor(e).ep.steps;
}
