/** When the hypotheses of a group come into existence. */
export type Birth =
  | { kind: 'start' }
  /** Spread evenly over the steps `from..to` (inclusive). */
  | { kind: 'range'; from: number; to: number }
  /** `count` new hypotheses spread over every sampling burst the episode triggers. */
  | { kind: 'burst' };

/** A rule that generates `count` hypotheses of one object. */
export interface Group {
  id: string;
  name: string;
  object: string;
  count: number;
  /** Evidence gained per step: each hypothesis draws its own rate from N(rateMean, rateSpread). */
  rateMean: number;
  rateSpread: number;
  /** Standard deviation of the per-step noise added to the rate. */
  noise: number;
  startEvidence: number;
  born: Birth;
  /** `false` leaves the group out of the episode; absent means enabled. */
  enabled?: boolean;
  /** From `step` on, the group's mean rate becomes `rateMean` (each hypothesis keeps its own offset). */
  rateChange: { step: number; rateMean: number } | null;
}

export interface EpisodeKnobs {
  steps: number;
  deletionEnabled: boolean;
  /** Monty `deletion_trigger_slope`. */
  deletionSlope: number;
  /** Monty `burst_trigger_slope`: a burst starts when the best slope falls below it. */
  burstSlope: number;
  /** Monty `sampling_burst_duration`. */
  burstDuration: number;
  /** Steps the evidence slope is averaged over (Monty EvidenceSlopeTracker `window_size`, 10). */
  slopeWindow: number;
  /** Steps a hypothesis must have lived before it can be deleted (Monty `min_age`, 5). */
  minAge: number;
}
/** Monty's per-step evidence range with one input channel. */
export const STEP_EVIDENCE_MIN = -1;
export const STEP_EVIDENCE_MAX = 2;

export type TopRule = 'tau' | 'xpercent';
export type Curve = 'linear' | 'exponential' | 'power' | 'step';

export interface Knobs {
  /** Temperature: weight = 2^(E / d). */
  d: number;
  /** `false` leaves the phantom out of the total: the best object then always has full confidence 1. */
  phantomEnabled: boolean;
  /** Phantom ("none of these") starting evidence and growth per step. */
  e0: number;
  r0: number;
  projectLateBorn: boolean;
  /** Steps a late-born hypothesis must live before its projection counts in full. */
  trustSteps: number;

  /** Steps the top set must stay the same (Monty `required_symmetry_evidence`). */
  settleSteps: number;
  topRule: TopRule;
  tauTop: number;
  /** Monty `x_percent_threshold`. */
  xPercent: number;
  /** Monty `object_evidence_threshold`. */
  objectEvidenceThreshold: number;
  /** The counter ticks when the overlap with the previous top set is above this (Monty hardcodes 0.9). */
  overlapThreshold: number;

  discountEnabled: boolean;
  curve: Curve;
  /** Discount at counter 0. */
  floor: number;
  /** gamma for the exponential curve, exponent p for the power curve. */
  gamma: number;
  power: number;
  onReset: 'snap' | 'ramp';

  tauSend: number;
  tauDone: number;
}

export interface Experiment {
  id: string;
  name: string;
  description: string;
  expected: string;
  seed: number;
  episode: EpisodeKnobs;
  groups: Group[];
  knobs: Knobs;
}

/** Evidence of every hypothesis at every step. Row-major: index = h * (steps + 1) + t. */
export interface Episode {
  steps: number;
  /** steps + 1 */
  width: number;
  count: number;
  objects: string[];
  groups: Group[];
  /** NaN where the hypothesis does not exist (not born yet, or deleted). */
  evidence: Float32Array;
  groupOf: Uint16Array;
  objectOf: Uint8Array;
  /** Object index of each group. */
  groupObject: Uint8Array;
  birth: Int32Array;
  /** First step at which the hypothesis is gone, or -1. */
  death: Int32Array;
  /** burst[t] = 1 on steps of a sampling burst. */
  burst: Uint8Array;
  bornAt: Int32Array;
  deletedAt: Int32Array;
  /** Alive hypotheses per object and step: index = o * width + t. */
  aliveByObject: Int32Array;
  alive: Int32Array;
}

export type Outcome =
  | { kind: 'unique'; step: number; object: string }
  | { kind: 'symmetric'; step: number; object: string; poses: number }
  | { kind: 'no-match' }
  | { kind: 'time-out' };

export type EventKind =
  | 'deletion'
  | 'burst'
  | 'born'
  | 'topset-start'
  | 'topset-switch'
  | 'topset-empty'
  | 'counter-reset'
  | 'settled'
  | 'first-send'
  | 'done';

export interface SimEvent {
  step: number;
  kind: EventKind;
  text: string;
}

/** Output of the confidence stage. Per-hypothesis arrays use the Episode layout. */
export interface Result {
  full: Float32Array;
  /** 1 if in the top set at that step. */
  inTop: Uint8Array;
  /** 1 if output confidence passes the send gate at that step. */
  sent: Uint8Array;
  /** Per step. */
  topObject: Int16Array;
  topSize: Int32Array;
  /** NaN when the current top set is empty. */
  overlap: Float32Array;
  counter: Int32Array;
  discount: Float32Array;
  /** NaN when the phantom is off. */
  phantomEvidence: Float32Array;
  phantomConf: Float32Array;
  /** Most likely hypothesis per step (-1 if none alive). */
  mlh: Int32Array;
  /** index = o * width + t */
  objectBest: Float32Array;
  objectConf: Float32Array;
  sentCount: Int32Array;
  /** Best output confidence over all hypotheses, per step. */
  bestOutput: Float32Array;
  /** -1 when the done gate never opens. */
  doneStep: number;
  firstSendStep: number;
  outcome: Outcome;
}

export type HypState = 'unborn' | 'deleted' | 'alive' | 'held' | 'sent';
