import type { EpisodeKnobs, Experiment, Group, Knobs } from '../engine/types';

export const DEFAULT_KNOBS: Knobs = {
  tempMode: 'relative',
  d: 1,
  dRel: 0.05,
  baselineEnabled: true,
  e0: 2,
  r0: 0,
  projectLateBorn: false,
  trustSteps: 5,
  settleSteps: 5,
  topRule: 'tau',
  tauTop: 0.2,
  xPercent: 10,
  objectEvidenceThreshold: 1,
  overlapThreshold: 0.7,
  discountEnabled: true,
  curve: 'linear',
  floor: 0,
  gamma: 0.81,
  power: 2,
  onReset: 'snap',
  tauSend: 0.5,
  tauDone: 0.9,
  minSteps: 0,
};

export const DEFAULT_EPISODE: EpisodeKnobs = {
  steps: 50,
  deletionEnabled: true,
  deletionSlope: 0.5,
  burstSlope: 1,
  burstDuration: 5,
  slopeWindow: 10,
  minAge: 5,
};

export function newGroup(id: string, object: string): Group {
  return {
    id,
    name: 'new group',
    object,
    count: 100,
    rateMean: 0.8,
    rateSpread: 0.2,
    noise: 0.1,
    startEvidence: 0,
    born: { kind: 'start' },
    rateChange: null,
  };
}

/** Starting point of "New experiment": one object with a single group, default settings. */
export function blankExperiment(id: string, name: string, description: string): Experiment {
  return {
    id,
    name,
    description,
    expected: '',
    seed: 1,
    episode: DEFAULT_EPISODE,
    groups: [newGroup('group-1', 'object')],
    knobs: DEFAULT_KNOBS,
  };
}
