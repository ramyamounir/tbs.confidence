import { describe, expect, it } from 'vitest';
import { buildEvents } from '../engine/events';
import type { Experiment, Knobs } from '../engine/types';
import { runFor } from '../state/run';
import { BUILTIN_EXPERIMENTS, DEFAULT_EXPERIMENT_ID } from './builtin';
import { parseExperiment, parseExperimentText, serializeExperiment } from './schema';
import { readSavedExperiments, writeSavedExperiments } from './storage';

function run(id: string, patch?: (p: Experiment) => Experiment) {
  let p = BUILTIN_EXPERIMENTS.find((x) => x.id === id)!;
  if (patch) p = patch(p);
  // The episode as the app shows it: it ends at the step the done gate opens.
  const { ep, res } = runFor(p);
  return { p, ep, res, events: buildEvents(ep, res, p.knobs.settleSteps) };
}
const withKnobs = (k: Partial<Knobs>) => (p: Experiment) => ({ ...p, knobs: { ...p.knobs, ...k } });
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
    expect(r.res.outcome).toEqual({ kind: 'symmetric', step: 14, object: 'mug', poses: 40 });
    const first = r.events.find((e) => e.kind === 'topset-start')!;
    expect(first.text).toMatch(/bowl/);
    expect(resets(r)).toBe(1);
    expect(r.res.sentCount[12]).toBeGreaterThan(0);
    expect(r.res.sentCount[12]).toBeLessThan(40);
  });

  it('unknown-object: not recognized against a growing baseline, recognized against a flat one', () => {
    const r = run('unknown-object');
    expect(r.p.knobs.r0).toBe(0.8);
    expect(r.res.outcome.kind).toBe('time-out');
    expect(r.res.firstSendStep).toBe(39);
    expect(r.ep.burst.reduce((s, v) => s + v, 0)).toBeGreaterThan(10);
    const flat = run('unknown-object', withKnobs({ r0: 0 }));
    expect(flat.res.outcome).toEqual({ kind: 'symmetric', step: 28, object: 'mug', poses: 4 });
  });

  it('single-object: a flat baseline changes nothing, a growing one gives no match', () => {
    const r = run('single-object');
    expect(r.ep.objects).toEqual(['mug']);
    expect(r.res.outcome).toEqual({ kind: 'symmetric', step: 16, object: 'mug', poses: 2 });
    const off = run('single-object', withKnobs({ baselineEnabled: false }));
    expect(off.res.outcome).toEqual(r.res.outcome);
    for (let t = 0; t <= off.ep.steps; t++) {
      expect(off.res.objectConf[t]).toBeCloseTo(1, 5);
      expect(off.res.baselineConf[t]).toBe(0);
      expect(off.res.baselineEvidence[t]).toBeNaN();
    }
    const grow = run('single-object', withKnobs({ r0: 0.8 }));
    expect(grow.res.outcome.kind).toBe('no-match');
    expect(grow.res.firstSendStep).toBe(-1);
  });

  it('late-born-vs-older-hypothesis: the older bowl wins; projecting late-born hypotheses lets the mug win', () => {
    const r = run('late-born-vs-older-hypothesis');
    expect(r.ep.count).toBe(2);
    expect(Array.from(r.ep.birth)).toEqual([0, 5]);
    expect(r.res.outcome).toEqual({ kind: 'unique', step: 7, object: 'bowl' });
    const later = run('late-born-vs-older-hypothesis', withKnobs({ minSteps: 10 }));
    expect(later.res.outcome).toEqual({ kind: 'unique', step: 11, object: 'bowl' });
    const on = run(
      'late-born-vs-older-hypothesis',
      withKnobs({ minSteps: 10, projectLateBorn: true }),
    );
    expect(on.res.outcome).toEqual({ kind: 'unique', step: 14, object: 'mug' });
  });

  it('top-set-deleted: recognized before the first set slows down', () => {
    const r = run('top-set-deleted');
    expect(r.res.outcome).toEqual({ kind: 'symmetric', step: 7, object: 'mug', poses: 20 });
    const later = run('top-set-deleted', withKnobs({ minSteps: 12 }));
    expect(later.res.outcome).toEqual({ kind: 'symmetric', step: 13, object: 'mug', poses: 20 });
    expect(resets(later)).toBe(0);
  });

  it('late-born-vs-baseline: against a growing baseline, projection recognizes it earlier', () => {
    const flat = run('late-born-vs-baseline');
    expect(flat.res.outcome).toEqual({ kind: 'symmetric', step: 15, object: 'mug', poses: 12 });
    const plain = run('late-born-vs-baseline', withKnobs({ r0: 0.8 }));
    const proj = run('late-born-vs-baseline', withKnobs({ r0: 0.8, projectLateBorn: true }));
    expect(plain.res.doneStep).toBe(26);
    expect(proj.res.outcome).toEqual({ kind: 'symmetric', step: 18, object: 'mug', poses: 5 });
  });

  it('noisy-tie: the counter keeps resetting; a higher temperature keeps more poses', () => {
    const r = run('noisy-tie');
    expect(resets(r)).toBe(4);
    expect(r.res.doneStep).toBe(23);
    const warm = run('noisy-tie', withKnobs({ dRel: 0.1 }));
    expect(resets(warm)).toBe(1);
    expect(warm.res.doneStep).toBe(15);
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
      knobs: { floor: 7, tauTop: 7, minSteps: 2.6, tempMode: 'hot', curve: 'banana' },
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.experiment.episode.steps).toBe(200);
      expect(ok.experiment.groups[0].rateMean).toBe(2);
      expect(ok.experiment.groups[0].born).toEqual({ kind: 'range', from: 0, to: 200 });
      expect(ok.experiment.knobs.floor).toBe(1);
      // A threshold takes any number: above 1 it simply never passes.
      expect(ok.experiment.knobs.tauTop).toBe(7);
      expect(ok.experiment.knobs.minSteps).toBe(3);
      expect(ok.experiment.knobs.tempMode).toBe('relative');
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
