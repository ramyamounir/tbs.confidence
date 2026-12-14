import type { Birth, EpisodeKnobs, Group, Knobs, Experiment } from '../engine/types';
import { DEFAULT_EPISODE, DEFAULT_KNOBS } from './defaults';

/** Hard limits, so an imported file cannot freeze the page. */
export const LIMITS = {
  steps: [2, 200],
  groups: 40,
  groupCount: 20000,
  total: 60000,
  name: 80,
  text: 600,
} as const;

/**
 * What the engine can use, not what is sensible: a knob box takes any number inside these. A
 * threshold above 1 simply never passes.
 */
const FREE = 1e12;
export const KNOB_RANGES = {
  d: [1e-6, FREE],
  dRel: [1e-6, FREE],
  e0: [-FREE, FREE],
  r0: [-FREE, FREE],
  trustSteps: [1, 1e6],
  settleSteps: [1, 1e6],
  tauTop: [-FREE, FREE],
  xPercent: [-FREE, FREE],
  objectEvidenceThreshold: [-FREE, FREE],
  overlapThreshold: [-FREE, FREE],
  floor: [0, 1],
  gamma: [1e-6, 1],
  power: [1e-6, FREE],
  tauSend: [-FREE, FREE],
  tauDone: [-FREE, FREE],
  minSteps: [0, 1e6],
} as const satisfies Partial<Record<keyof Knobs, readonly [number, number]>>;

/** Limits of the episode settings, which decide how much is generated. */
export const EPISODE_RANGES = {
  deletionSlope: [-1, 2],
  burstSlope: [-1, 2],
  burstDuration: [1, 20],
  slopeWindow: [1, 50],
  minAge: [1, 50],
} as const;

export const FORMAT = 'tbp-confidence-experiment';
export const VERSION = 1;
/** Files written before experiments were called experiments. */
const LEGACY_FORMAT = 'tbp-confidence-preset';

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function num(v: unknown, fallback: number, min: number, max: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
}
function int(v: unknown, fallback: number, min: number, max: number): number {
  return Math.round(num(v, fallback, min, max));
}
function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}
function str(v: unknown, fallback: string, max: number): string {
  return typeof v === 'string' && v.trim() !== '' ? v.slice(0, max) : fallback;
}
function oneOf<T extends string>(v: unknown, options: readonly T[], fallback: T): T {
  return options.includes(v as T) ? (v as T) : fallback;
}

export function cleanKnobs(v: unknown): Knobs {
  const k = isObj(v) ? v : {};
  const d = DEFAULT_KNOBS;
  const r = KNOB_RANGES;
  const n = (key: keyof typeof KNOB_RANGES) => num(k[key], d[key], r[key][0], r[key][1]);
  const i = (key: keyof typeof KNOB_RANGES) => Math.round(n(key));
  return {
    tempMode: oneOf(k.tempMode, ['absolute', 'relative'] as const, d.tempMode),
    d: n('d'),
    dRel: n('dRel'),
    // `phantomEnabled` is the name this knob had in files saved before the rename.
    baselineEnabled: bool(k.baselineEnabled ?? k.phantomEnabled, d.baselineEnabled),
    e0: n('e0'),
    r0: n('r0'),
    projectLateBorn: bool(k.projectLateBorn, d.projectLateBorn),
    trustSteps: i('trustSteps'),
    settleSteps: i('settleSteps'),
    topRule: oneOf(k.topRule, ['tau', 'xconf', 'xpercent'] as const, d.topRule),
    tauTop: n('tauTop'),
    xPercent: n('xPercent'),
    objectEvidenceThreshold: n('objectEvidenceThreshold'),
    overlapThreshold: n('overlapThreshold'),
    discountEnabled: bool(k.discountEnabled, d.discountEnabled),
    curve: oneOf(k.curve, ['linear', 'exponential', 'power', 'step'] as const, d.curve),
    floor: n('floor'),
    gamma: n('gamma'),
    power: n('power'),
    onReset: oneOf(k.onReset, ['snap', 'ramp'] as const, d.onReset),
    tauSend: n('tauSend'),
    tauDone: n('tauDone'),
    minSteps: i('minSteps'),
  };
}

export function cleanEpisode(v: unknown): EpisodeKnobs {
  const e = isObj(v) ? v : {};
  const d = DEFAULT_EPISODE;
  const steps = int(e.steps, d.steps, LIMITS.steps[0], LIMITS.steps[1]);
  return {
    steps,
    deletionEnabled: bool(e.deletionEnabled, d.deletionEnabled),
    deletionSlope: num(e.deletionSlope, d.deletionSlope, ...EPISODE_RANGES.deletionSlope),
    burstSlope: num(e.burstSlope, d.burstSlope, ...EPISODE_RANGES.burstSlope),
    burstDuration: int(e.burstDuration, d.burstDuration, ...EPISODE_RANGES.burstDuration),
    slopeWindow: int(e.slopeWindow, d.slopeWindow, ...EPISODE_RANGES.slopeWindow),
    minAge: int(e.minAge, d.minAge, ...EPISODE_RANGES.minAge),
  };
}

function cleanBirth(v: unknown, steps: number): Birth {
  if (isObj(v) && v.kind === 'burst') return { kind: 'burst' };
  if (isObj(v) && v.kind === 'range') {
    const from = int(v.from, 0, 0, steps);
    return { kind: 'range', from, to: int(v.to, from, from, steps) };
  }
  return { kind: 'start' };
}

export function cleanGroup(v: unknown, index: number, steps: number): Group {
  const g = isObj(v) ? v : {};
  const rc = isObj(g.rateChange) ? g.rateChange : null;
  return {
    id: str(g.id, `group-${index + 1}`, LIMITS.name),
    name: str(g.name, `group ${index + 1}`, LIMITS.name),
    object: str(g.object, 'object', LIMITS.name),
    count: int(g.count, 1, 0, LIMITS.groupCount),
    rateMean: num(g.rateMean, 0.5, -1, 2),
    rateSpread: num(g.rateSpread, 0, 0, 2),
    noise: num(g.noise, 0, 0, 2),
    startEvidence: num(g.startEvidence, 0, -50, 100),
    born: cleanBirth(g.born, steps),
    rateChange: rc
      ? { step: int(rc.step, 1, 1, steps), rateMean: num(rc.rateMean, 0.5, -1, 2) }
      : null,
    ...(g.enabled === false ? { enabled: false } : {}),
  };
}

export type ParseResult = { ok: true; experiment: Experiment } | { ok: false; error: string };

/** Validate anything (an imported file, localStorage) into a safe Experiment. Out-of-range numbers are clamped. */
export function parseExperiment(v: unknown): ParseResult {
  if (!isObj(v)) return { ok: false, error: 'Not an experiment file.' };
  if (v.format !== FORMAT && v.format !== LEGACY_FORMAT)
    return { ok: false, error: 'Not a TBP Confidence Simulator experiment.' };
  if (!Array.isArray(v.groups) || v.groups.length === 0)
    return { ok: false, error: 'The experiment has no groups.' };
  if (v.groups.length > LIMITS.groups)
    return { ok: false, error: `More than ${LIMITS.groups} groups.` };
  const episode = cleanEpisode(v.episode);
  const groups = v.groups.map((g, i) => cleanGroup(g, i, episode.steps));
  const ids = new Set<string>();
  for (const g of groups) {
    while (ids.has(g.id)) g.id += '-2';
    ids.add(g.id);
  }
  const total = groups.reduce((s, g) => s + g.count, 0);
  if (total > LIMITS.total)
    return { ok: false, error: `More than ${LIMITS.total.toLocaleString('en-US')} hypotheses.` };
  if (new Set(groups.map((g) => g.object)).size > 12)
    return { ok: false, error: 'More than 12 objects.' };
  const name = str(v.name, 'imported', LIMITS.name);
  return {
    ok: true,
    experiment: {
      id: str(v.id, name, LIMITS.name),
      name,
      description: str(v.description, '', LIMITS.text),
      expected: str(v.expected, '', LIMITS.text),
      seed: int(v.seed, 1, 0, 2 ** 31 - 1),
      episode,
      groups,
      knobs: cleanKnobs(v.knobs),
    },
  };
}

/** The JSON written by "Export experiment": rules and a seed, never the generated data. */
export function serializeExperiment(p: Experiment): string {
  return JSON.stringify({ format: FORMAT, version: VERSION, ...p }, null, 2) + '\n';
}

export function parseExperimentText(text: string): ParseResult {
  if (text.length > 1_000_000) return { ok: false, error: 'File is larger than 1 MB.' };
  try {
    return parseExperiment(JSON.parse(text));
  } catch {
    return { ok: false, error: 'Not valid JSON.' };
  }
}

/** `name`, or `name (2)`, `name (3)`… when it is already taken. */
export function uniqueName(name: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  if (!used.has(name)) return name;
  let n = 2;
  while (used.has(`${name} (${n})`)) n++;
  return `${name} (${n})`;
}
