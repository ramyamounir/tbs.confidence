import type { Birth, Group, Experiment } from '../engine/types';
import { DEFAULT_EPISODE, DEFAULT_KNOBS } from './defaults';

/** Short group constructor: g(name, object, count, rate, spread, noise, extras). */
function g(
  name: string,
  object: string,
  count: number,
  rateMean: number,
  rateSpread: number,
  noise: number,
  extra: Partial<Pick<Group, 'startEvidence' | 'born' | 'rateChange'>> = {},
): Group {
  return {
    id: name.replace(/[^a-z0-9]+/gi, '-').toLowerCase(),
    name,
    object,
    count,
    rateMean,
    rateSpread,
    noise,
    startEvidence: 0,
    born: { kind: 'start' } as Birth,
    rateChange: null,
    ...extra,
  };
}

/** Background hypotheses that never match well; most are deleted once they reach the minimum age. */
const background = (object: string, count: number) =>
  g(`${object} background`, object, count, 0.1, 0.15, 0.2);

/**
 * Built-in edge cases. An experiment stores only rules and a seed; the hypotheses are regenerated in
 * the browser. `expected` says what the episode should show, and the experiment tests check it.
 */
export const BUILTIN_EXPERIMENTS: Experiment[] = [
  {
    id: 'clear-winner',
    name: 'clear-winner',
    description: 'One hypothesis accumulates evidence faster than every other hypothesis.',
    expected:
      'The correct mug hypothesis becomes the most likely hypothesis and forms a top set of one at step 2. The persistence counter reaches N without a reset. The LM sends its first message at step 5, while the discount is still rising, and the mug is recognized at step 7 with a unique pose.',
    seed: 3,
    episode: DEFAULT_EPISODE,
    groups: [
      g('mug correct', 'mug', 1, 1.6, 0, 0.08),
      g('mug similar poses', 'mug', 300, 0.7, 0.2, 0.15),
      background('mug', 1500),
      background('bowl', 1500),
      background('cup', 1500),
    ],
    knobs: DEFAULT_KNOBS,
  },
  {
    id: 'close-race',
    name: 'close-race',
    description: 'Hypotheses of two objects accumulate evidence at almost the same rate.',
    expected:
      'The most likely object alternates between mug and bowl. Each change of object replaces the top set and resets the counter. The LM sends messages for some steps and then stops. Neither object reaches the done gate within the 50 steps, so the episode times out.',
    seed: 5,
    episode: DEFAULT_EPISODE,
    groups: [
      g('mug best hypothesis', 'mug', 1, 1.5, 0, 0.3),
      g('bowl best hypothesis', 'bowl', 1, 1.4, 0, 0.3),
      g('mug similar poses', 'mug', 200, 0.7, 0.2, 0.15),
      background('mug', 1000),
      background('bowl', 1200),
    ],
    knobs: DEFAULT_KNOBS,
  },
  {
    id: 'symmetric-object-overtakes',
    name: 'symmetric-object-overtakes',
    description:
      'A wrong object has the most evidence at first. 40 symmetric hypotheses of the target object then overtake it.',
    expected:
      'The bowl forms the first top set, settles, and the LM sends messages for it. The counter resets at step 9, when the mug hypotheses overtake the bowl. The 40 symmetric mug hypotheses then stay in the top set for N steps, and the mug is recognized at step 14 with 40 symmetric poses.',
    seed: 11,
    episode: DEFAULT_EPISODE,
    groups: [
      g('mug symmetric poses', 'mug', 40, 1.45, 0, 0.03),
      g('mug similar poses', 'mug', 400, 0.8, 0.12, 0.12),
      background('mug', 1200),
      g('bowl fast until step 8', 'bowl', 60, 1.7, 0, 0.03, {
        rateChange: { step: 8, rateMean: 0.56 },
      }),
      background('bowl', 1500),
      background('cup', 1200),
      g('mug born at steps 10 to 14', 'mug', 300, 0.9, 0.25, 0.15, {
        born: { kind: 'range', from: 10, to: 14 },
      }),
    ],
    knobs: DEFAULT_KNOBS,
  },
  {
    id: 'unknown-object',
    name: 'unknown-object',
    description: 'The sensed object has no model in the learning module.',
    expected:
      'The baseline grows by 0.8 evidence per step (r0), faster than any hypothesis, so it holds most of the confidence for the first 30 steps. Sampling bursts keep adding hypotheses and the top set keeps changing. The LM sends nothing before step 39, and the mug is not recognized within the 50 steps. Set r0 to 0 in the Confidence tab: every object then passes the baseline within a few steps, and the mug is recognized at step 28 with 4 poses although the object is unknown.',
    seed: 13,
    episode: DEFAULT_EPISODE,
    groups: [
      g('mug best matches', 'mug', 200, 0.55, 0.1, 0.15),
      background('mug', 1500),
      background('bowl', 1500),
      background('cup', 1500),
      g('mug born in bursts', 'mug', 400, 0.45, 0.15, 0.15, { born: { kind: 'burst' } }),
    ],
    knobs: { ...DEFAULT_KNOBS, r0: 0.8 },
  },
  {
    id: 'single-object',
    name: 'single-object',
    description:
      'The learning module has a model of one object only, and the sensed object matches it poorly. Compare the result with and without the baseline.',
    expected:
      'The default baseline does not grow (r0 is 0), so the mug passes it by step 4 and the result is the same with and without the baseline. The top set shrinks as slower hypotheses fall out of it, and every change resets the counter. Once two hypotheses are left the counter runs, and the mug is recognized at step 16 with 2 symmetric poses and about 11 evidence. Set r0 to 0.8 in the Confidence tab: the best mug hypothesis gains only 0.7 evidence per step, so the baseline holds the confidence and the episode ends with no match.',
    seed: 29,
    episode: { ...DEFAULT_EPISODE, burstSlope: 0 },
    groups: [
      g('mug best hypothesis', 'mug', 1, 0.7, 0, 0.04),
      g('mug similar poses', 'mug', 300, 0.3, 0.1, 0.1),
      background('mug', 1500),
    ],
    knobs: DEFAULT_KNOBS,
  },
  {
    id: 'top-set-deleted',
    name: 'top-set-deleted',
    description:
      'The hypotheses in the top set stop gaining evidence and are deleted. A sampling burst adds new hypotheses.',
    expected:
      'The 20 hypotheses of the first top set stay the same for N steps and the mug is recognized at step 7 with 20 poses, one step before their evidence slows to 0.2 per step. Raising min_eval_steps in the Gates tab makes the episode run past step 8, but with a baseline that does not grow (r0 is 0) the same 20 hypotheses keep the confidence. Set r0 to 0.8 as well to see their confidence fall, the top set empty, and a sampling burst bring a new one.',
    seed: 19,
    episode: DEFAULT_EPISODE,
    groups: [
      g('mug first top set', 'mug', 20, 1.5, 0, 0.03, { rateChange: { step: 8, rateMean: 0.2 } }),
      background('mug', 1500),
      background('bowl', 1500),
      g('mug born in bursts', 'mug', 250, 1.2, 0.3, 0.1, { born: { kind: 'burst' } }),
    ],
    knobs: DEFAULT_KNOBS,
  },
  {
    id: 'late-born-vs-older-hypothesis',
    name: 'late-born-vs-older-hypothesis',
    description:
      'Two hypotheses: a bowl hypothesis that exists from step 0, and a mug hypothesis that is added at step 5 and gains evidence faster.',
    expected:
      'The bowl hypothesis is alone until step 5 and is recognized at step 7, two steps after the mug hypothesis is added. Set min_eval_steps to 10 in the Gates tab: the mug gains 1.8 evidence per step and the bowl 1.5, but the mug started 5 steps later, so the bowl is still recognized, at step 11. Then turn on "Project late-born hypotheses" in the Confidence tab to credit the mug with the evidence it would have gained in the steps before it existed. The mug then overtakes the bowl at step 9 and is recognized at step 14.',
    seed: 31,
    episode: { ...DEFAULT_EPISODE, burstSlope: 0 },
    groups: [
      g('bowl born at step 0', 'bowl', 1, 1.5, 0, 0.03),
      g('mug born at step 5', 'mug', 1, 1.8, 0, 0.03, { born: { kind: 'range', from: 5, to: 5 } }),
    ],
    knobs: DEFAULT_KNOBS,
  },
  {
    id: 'late-born-vs-baseline',
    name: 'late-born-vs-baseline',
    description:
      'The correct hypotheses are only added at step 10, for example by a sampling burst.',
    expected:
      'The default baseline does not grow (r0 is 0), so the older mug hypotheses pass it early, and the mug is recognized at step 15 with 12 of their poses, before the 5 hypotheses added at step 10 can take the lead. Set r0 to 0.8 in the Confidence tab: the late hypotheses then start 10 steps behind the baseline and the mug is only recognized at step 26. Turn on "Project late-born hypotheses" as well to credit them with the evidence they would have gained in the steps before they existed. The mug is then recognized at step 18 with those 5 poses.',
    seed: 23,
    episode: { ...DEFAULT_EPISODE, burstSlope: 0 },
    groups: [
      g('mug born at step 0', 'mug', 300, 0.7, 0.08, 0.1),
      background('mug', 1500),
      background('bowl', 1500),
      g('mug born at step 10', 'mug', 5, 1.7, 0, 0.03, {
        born: { kind: 'range', from: 10, to: 10 },
      }),
    ],
    knobs: DEFAULT_KNOBS,
  },
  {
    id: 'noisy-tie',
    name: 'noisy-tie',
    description: 'Two symmetric hypotheses with noisy evidence.',
    expected:
      'The evidence of the two hypotheses moves apart and back, so the top set alternates between one, two and three members. Each change resets the counter, four times, and the mug is recognized only at step 23. Raise the temperature d to 0.1 to keep more hypotheses in the top set: the counter then resets once and the mug is recognized at step 15.',
    seed: 29,
    episode: DEFAULT_EPISODE,
    groups: [
      g('mug two symmetric poses', 'mug', 2, 1.5, 0, 0.45),
      g('mug similar poses', 'mug', 300, 0.7, 0.2, 0.15),
      background('mug', 1500),
      background('bowl', 1500),
    ],
    knobs: DEFAULT_KNOBS,
  },
];

export const DEFAULT_EXPERIMENT_ID = 'clear-winner';
