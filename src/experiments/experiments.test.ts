import { describe, expect, it } from 'vitest';
import { computeConfidence } from '../engine/confidence';
import { buildEvents } from '../engine/events';
import { generate } from '../engine/generate';
import type { Experiment } from '../engine/types';
import { BUILTIN_EXPERIMENTS, DEFAULT_EXPERIMENT_ID } from './builtin';
import { parseExperiment, parseExperimentText, serializeExperiment } from './schema';
import { readSavedExperiments, writeSavedExperiments } from './storage';

function run(id: string, patch?: (p: Experiment) => Experiment) {
  let p = BUILTIN_EXPERIMENTS.find((x) => x.id === id)!;
  if (patch) p = patch(p);
  const ep = generate(p.groups, p.episode, p.seed);
  const res = computeConfidence(ep, p.knobs);
  return { p, ep, res, events: buildEvents(ep, res, p.knobs.settleSteps) };
}
const resets = (r: ReturnType<typeof run>) =>
  r.events.filter((e) => e.kind === 'counter-reset').length;

describe('built-in experiments show what their note says', () => {
  it('has 9 experiments with unique ids and the default among them', () => {
    expect(BUILTIN_EXPERIMENTS.length).toBe(9);
    expect(new Set(BUILTIN_EXPERIMENTS.map((p) => p.id)).size).toBe(9);
    expect(BUILTIN_EXPERIMENTS.some((p) => p.id === DEFAULT_EXPERIMENT_ID)).toBe(true);
  });

  it('clear-winner: unique pose, no reset', () => {
    const r = run('clear-winner');
    expect(r.res.outcome).toMatchObject({ kind: 'unique', object: 'mug' });
    expect(resets(r)).toBe(0);
    expect(r.res.firstSendStep).toBeLessThan(r.res.doneStep);
  });

  it('close-race: repeated resets, messages withdrawn, time out', () => {
    const r = run('close-race');
    expect(r.res.outcome.kind).toBe('time-out');
    expect(resets(r)).toBeGreaterThanOrEqual(3);
    expect(r.res.firstSendStep).toBeGreaterThan(0);
    expect(r.res.sentCount[r.ep.steps]).toBe(0);
  });

  it('symmetric-object-overtakes: bowl first, reset, then 40 mug poses', () => {
    const r = run('symmetric-object-overtakes');
    expect(r.ep.count).toBe(4700);
    expect(r.res.outcome).toEqual({ kind: 'symmetric', step: 15, object: 'mug', poses: 40 });
    const first = r.events.find((e) => e.kind === 'topset-start')!;
    expect(first.text).toMatch(/bowl/);
    expect(resets(r)).toBe(1);
    expect(r.res.sentCount[13]).toBeGreaterThan(0);
    expect(r.res.sentCount[13]).toBeLessThan(40);
  });

  it('unknown-object: no match, nothing sent, bursts keep sampling', () => {
    const r = run('unknown-object');
    expect(r.res.outcome.kind).toBe('no-match');
    expect(r.res.firstSendStep).toBe(-1);
    expect(r.ep.burst.reduce((s, v) => s + v, 0)).toBeGreaterThan(10);
  });

  it('single-object: no match with the baseline, recognized on almost no evidence without it', () => {
    const r = run('single-object');
    expect(r.ep.objects).toEqual(['mug']);
    expect(r.res.outcome.kind).toBe('no-match');
    expect(r.res.firstSendStep).toBe(-1);
    const off = run('single-object', (p) => ({
      ...p,
      knobs: { ...p.knobs, baselineEnabled: false },
    }));
    expect(off.res.outcome).toEqual({ kind: 'symmetric', step: 5, object: 'mug', poses: 21 });
    for (let t = 0; t <= off.ep.steps; t++) {
      expect(off.res.objectConf[t]).toBeCloseTo(1, 5);
      expect(off.res.baselineConf[t]).toBe(0);
      expect(off.res.baselineEvidence[t]).toBeNaN();
    }
  });

  it('late-born-vs-older-hypothesis: the older bowl wins; projecting late-born hypotheses lets the mug win', () => {
    const r = run('late-born-vs-older-hypothesis');
    expect(r.ep.count).toBe(2);
    expect(Array.from(r.ep.birth)).toEqual([0, 5]);
    expect(r.res.outcome).toMatchObject({ kind: 'unique', object: 'bowl' });
    const on = run('late-born-vs-older-hypothesis', (p) => ({
      ...p,
      knobs: { ...p.knobs, projectLateBorn: true },
    }));
    expect(on.res.outcome).toMatchObject({ kind: 'unique', object: 'mug' });
  });

  it('top-set-deleted: first set settles, empties, a burst brings a new one', () => {
    const r = run('top-set-deleted');
    const kinds = r.events.map((e) => e.kind);
    const order = ['settled', 'burst', 'topset-empty', 'topset-start', 'done'].map((k) =>
      kinds.lastIndexOf(k as (typeof kinds)[number]),
    );
    expect(order.every((v) => v >= 0)).toBe(true);
    expect(kinds.indexOf('settled')).toBeLessThan(kinds.indexOf('topset-empty'));
    expect(kinds.indexOf('topset-empty')).toBeLessThan(kinds.lastIndexOf('topset-start'));
    expect(r.res.outcome).toMatchObject({ object: 'mug' });
  });

  it('late-born-vs-baseline: projection recognizes it earlier', () => {
    const plain = run('late-born-vs-baseline');
    const proj = run('late-born-vs-baseline', (p) => ({
      ...p,
      knobs: { ...p.knobs, projectLateBorn: true },
    }));
    expect(plain.res.doneStep).toBeGreaterThan(20);
    expect(proj.res.doneStep).toBeGreaterThan(0);
    expect(proj.res.doneStep).toBeLessThan(plain.res.doneStep - 4);
  });

  it('noisy-tie: the counter keeps resetting; a higher temperature keeps both poses', () => {
    const r = run('noisy-tie');
    expect(resets(r)).toBeGreaterThanOrEqual(3);
    const warm = run('noisy-tie', (p) => ({ ...p, knobs: { ...p.knobs, d: 4 } }));
    expect(resets(warm)).toBeLessThan(resets(r));
  });
});

describe('experiment files', () => {
  it('round-trips every built-in experiment', () => {
    for (const p of BUILTIN_EXPERIMENTS) {
      const back = parseExperimentText(serializeExperiment(p));
      expect(back).toEqual({ ok: true, experiment: p });
    }
  });

  it('reads the baseline switch under its old name', () => {
    const file = JSON.parse(serializeExperiment(BUILTIN_EXPERIMENTS[0]));
    delete file.knobs.baselineEnabled;
    file.knobs.phantomEnabled = false;
    const back = parseExperiment(file);
    expect(back.ok && back.experiment.knobs.baselineEnabled).toBe(false);
  });

  it('rejects foreign files and clamps wild numbers', () => {
    expect(parseExperimentText('nope').ok).toBe(false);
    expect(parseExperiment({ format: 'other', groups: [{}] }).ok).toBe(false);
    expect(parseExperiment({ format: 'tbp-confidence-experiment', groups: [] }).ok).toBe(false);
    const ok = parseExperiment({
      format: 'tbp-confidence-experiment',
      groups: [{ count: 50, rateMean: 99, born: { kind: 'range', from: -5, to: 9999 } }],
      episode: { steps: 1e6 },
      knobs: { tauTop: 7, curve: 'banana' },
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.experiment.episode.steps).toBe(200);
      expect(ok.experiment.groups[0].rateMean).toBe(2);
      expect(ok.experiment.groups[0].born).toEqual({ kind: 'range', from: 0, to: 200 });
      expect(ok.experiment.knobs.tauTop).toBe(1);
      expect(ok.experiment.knobs.curve).toBe('linear');
    }
  });

  it('stores saved experiments and survives broken storage', () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    } as unknown as Storage;
    expect(readSavedExperiments(storage)).toEqual([]);
    expect(writeSavedExperiments([BUILTIN_EXPERIMENTS[0]], storage)).toBe(true);
    expect(readSavedExperiments(storage)).toEqual([BUILTIN_EXPERIMENTS[0]]);
    data.set('tbp-confidence-experiments', '{broken');
    expect(readSavedExperiments(storage)).toEqual([]);
    const throwing = {
      getItem: () => {
        throw new Error('x');
      },
      setItem: () => {
        throw new Error('x');
      },
    } as unknown as Storage;
    expect(readSavedExperiments(throwing)).toEqual([]);
    expect(writeSavedExperiments([], throwing)).toBe(false);
  });
});
