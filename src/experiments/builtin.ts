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
    description: 'One hypothesis gains evidence faster than everything else.',
    expected:
      'The correct mug pose pulls ahead, forms a top set of one, and the counter climbs to N without a reset. Messages start partway up the ramp; the episode ends as a unique pose.',
    seed: 3,
    episode: { ...DEFAULT_EPISODE, steps: 20 },
    groups: [
      g('mug correct', 'mug', 1, 1.6, 0, 0.08),
      g('mug near-miss', 'mug', 300, 0.7, 0.2, 0.15),
      background('mug', 1500),
      background('bowl', 1500),
      background('cup', 1500),
    ],
    knobs: DEFAULT_KNOBS,
  },
  {
    id: 'close-race',
    name: 'close-race',
    description: 'Two objects gain evidence at almost the same rate.',
    expected:
      'Full confidence of the leader hovers just above 0.5 and the lead changes hands, so the top set keeps switching object and the counter resets each time. Messages are sent for a while and then withdrawn. Within 48 steps neither object reaches the done gate: time out.',
    seed: 5,
    episode: { ...DEFAULT_EPISODE, steps: 48 },
    groups: [
      g('mug best', 'mug', 1, 1.5, 0, 0.3),
      g('bowl rival', 'bowl', 1, 1.4, 0, 0.3),
      g('mug near-miss', 'mug', 200, 0.7, 0.2, 0.15),
      background('mug', 1000),
      background('bowl', 1200),
    ],
    knobs: DEFAULT_KNOBS,
  },
  {
    id: 'symmetric-object-with-decoy',
    name: 'symmetric-object-with-decoy',
    description:
      'A decoy object leads early, then 40 symmetric poses of the right object take over.',
    expected:
      'The bowl forms a top set first and its counter starts. It resets when the mug overtakes. The 40 symmetric mug poses then hold the top set for N steps and the episode ends as symmetric.',
    seed: 11,
    episode: DEFAULT_EPISODE,
    groups: [
      g('mug symmetric', 'mug', 40, 1.45, 0, 0.03),
      g('mug near-miss', 'mug', 400, 0.8, 0.12, 0.12),
      background('mug', 1200),
      g('bowl early leader', 'bowl', 60, 1.7, 0, 0.03, { rateChange: { step: 8, rateMean: 0.56 } }),
      background('bowl', 1500),
      background('cup', 1200),
      g('mug burst resampled', 'mug', 300, 0.9, 0.25, 0.15, {
        born: { kind: 'range', from: 10, to: 14 },
      }),
    ],
    knobs: DEFAULT_KNOBS,
  },
  {
    id: 'continuous-symmetry',
    name: 'continuous-symmetry',
    description: 'A rotationally symmetric object: hundreds of poses fit equally well.',
    expected:
      'About 600 poses share the top set. A few drift in and out every step, but overlap stays above 0.9, so the counter still reaches N and the episode ends as symmetric.',
    seed: 7,
    episode: { ...DEFAULT_EPISODE, steps: 20 },
    groups: [
      g('can symmetric ring', 'can', 600, 1.4, 0, 0.05),
      g('can tilted', 'can', 800, 0.75, 0.15, 0.15),
      background('can', 1500),
      background('mug', 1500),
      background('bowl', 1500),
    ],
    knobs: DEFAULT_KNOBS,
  },
  {
    id: 'unknown-object',
    name: 'unknown-object',
    description: 'Nothing in memory matches what is sensed.',
    expected:
      'Every hypothesis gains evidence slower than the phantom, so "none of these" takes almost all of the confidence. Bursts keep resampling, no top set forms, nothing is sent: no match.',
    seed: 13,
    episode: { ...DEFAULT_EPISODE, steps: 30 },
    groups: [
      g('mug best effort', 'mug', 200, 0.55, 0.1, 0.15),
      background('mug', 1500),
      background('bowl', 1500),
      background('cup', 1500),
      g('resampled', 'mug', 400, 0.45, 0.15, 0.15, { born: { kind: 'burst' } }),
    ],
    knobs: DEFAULT_KNOBS,
  },
  {
    id: 'wrong-survivor',
    name: 'wrong-survivor',
    description:
      'The correct pose is deleted early; a wrong object survives just above the phantom rate.',
    expected:
      'The mug pose starts slowly and is deleted at step 5. A bowl pose gaining 1.0 per step outgrows the phantom (0.8 per step) and is recognized, wrongly and late. Raise r0 above 1.0 and the result becomes no match.',
    seed: 17,
    episode: { ...DEFAULT_EPISODE, steps: 44, burstSlope: 0 },
    groups: [
      g('mug correct, slow start', 'mug', 1, 0.2, 0, 0.05, {
        rateChange: { step: 7, rateMean: 1.7 },
      }),
      g('bowl wrong survivor', 'bowl', 1, 1.0, 0, 0.04),
      background('mug', 1500),
      background('bowl', 1500),
      background('cup', 1500),
    ],
    knobs: DEFAULT_KNOBS,
  },
  {
    id: 'top-set-deleted',
    name: 'top-set-deleted',
    description: 'The leading hypotheses stall, are deleted, and a sampling burst replaces them.',
    expected:
      'The first top set settles and messages are sent. Then its evidence stalls: full confidence decays as the phantom catches up, the set empties and the counter resets. A sampling burst adds hypotheses that start at zero evidence, so they need several steps to pass the phantom before a new top set forms and settles.',
    seed: 19,
    episode: { ...DEFAULT_EPISODE, steps: 48 },
    groups: [
      g('mug first leaders', 'mug', 20, 1.5, 0, 0.03, { rateChange: { step: 8, rateMean: 0.2 } }),
      background('mug', 1500),
      background('bowl', 1500),
      g('mug resampled', 'mug', 250, 1.2, 0.3, 0.1, { born: { kind: 'burst' } }),
    ],
    knobs: DEFAULT_KNOBS,
  },
  {
    id: 'late-newcomer',
    name: 'late-newcomer',
    description: 'The right hypothesis only appears at step 10, for example from a top-down burst.',
    expected:
      'The newcomers gain 1.7 per step but start 10 steps behind the phantom, so recognition is late. Turn on "Project late-born hypotheses" in the Confidence tab to credit the missed steps and see it recognized much earlier.',
    seed: 23,
    episode: { ...DEFAULT_EPISODE, steps: 40, burstSlope: 0 },
    groups: [
      g('mug incumbents', 'mug', 300, 0.7, 0.08, 0.1),
      background('mug', 1500),
      background('bowl', 1500),
      g('mug newcomers', 'mug', 5, 1.7, 0, 0.03, { born: { kind: 'range', from: 10, to: 10 } }),
    ],
    knobs: DEFAULT_KNOBS,
  },
  {
    id: 'noisy-tie',
    name: 'noisy-tie',
    description: 'Two symmetric poses with noisy evidence.',
    expected:
      'The two poses drift more than one bit apart and back, so the top set flips between one and two members. Each flip drops overlap to 0.5 and resets the counter. Raise the temperature d to keep both in the set.',
    seed: 29,
    episode: { ...DEFAULT_EPISODE, steps: 40 },
    groups: [
      g('mug two poses', 'mug', 2, 1.5, 0, 0.45),
      g('mug near-miss', 'mug', 300, 0.7, 0.2, 0.15),
      background('mug', 1500),
      background('bowl', 1500),
    ],
    knobs: DEFAULT_KNOBS,
  },
];

export const DEFAULT_EXPERIMENT_ID = 'symmetric-object-with-decoy';
