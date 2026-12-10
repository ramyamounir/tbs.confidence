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
  return {
    d: num(k.d, d.d, 0.1, 20),
    // `phantomEnabled` is the name this knob had in files saved before the rename.
    baselineEnabled: bool(k.baselineEnabled ?? k.phantomEnabled, d.baselineEnabled),
    e0: num(k.e0, d.e0, -20, 50),
    r0: num(k.r0, d.r0, 0, 2),
    projectLateBorn: bool(k.projectLateBorn, d.projectLateBorn),
    trustSteps: int(k.trustSteps, d.trustSteps, 1, 50),
    settleSteps: int(k.settleSteps, d.settleSteps, 1, 50),
    topRule: oneOf(k.topRule, ['tau', 'xpercent'] as const, d.topRule),
    tauTop: num(k.tauTop, d.tauTop, 0, 1),
    xPercent: num(k.xPercent, d.xPercent, 0, 100),
    objectEvidenceThreshold: num(k.objectEvidenceThreshold, d.objectEvidenceThreshold, -50, 200),
    overlapThreshold: num(k.overlapThreshold, d.overlapThreshold, 0, 0.99),
    discountEnabled: bool(k.discountEnabled, d.discountEnabled),
    curve: oneOf(k.curve, ['linear', 'exponential', 'power', 'step'] as const, d.curve),
    floor: num(k.floor, d.floor, 0, 1),
    gamma: num(k.gamma, d.gamma, 0.05, 0.99),
    power: num(k.power, d.power, 0.1, 8),
    onReset: oneOf(k.onReset, ['snap', 'ramp'] as const, d.onReset),
    tauSend: num(k.tauSend, d.tauSend, 0, 1),
    tauDone: num(k.tauDone, d.tauDone, 0, 1),
  };
}

export function cleanEpisode(v: unknown): EpisodeKnobs {
  const e = isObj(v) ? v : {};
  const d = DEFAULT_EPISODE;
  const steps = int(e.steps, d.steps, LIMITS.steps[0], LIMITS.steps[1]);
  return {
    steps,
    deletionEnabled: bool(e.deletionEnabled, d.deletionEnabled),
    deletionSlope: num(e.deletionSlope, d.deletionSlope, -1, 2),
    burstSlope: num(e.burstSlope, d.burstSlope, -1, 2),
    burstDuration: int(e.burstDuration, d.burstDuration, 1, 20),
    slopeWindow: int(e.slopeWindow, d.slopeWindow, 1, 50),
    minAge: int(e.minAge, d.minAge, 1, 50),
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
