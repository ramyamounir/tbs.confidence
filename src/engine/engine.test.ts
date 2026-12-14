import { describe, expect, it } from 'vitest';
import { DEFAULT_EPISODE, DEFAULT_KNOBS } from '../experiments/defaults';

/** The knobs these tests do their arithmetic with, whatever the defaults are. */
const BASE: Knobs = {
  ...DEFAULT_KNOBS,
  tempMode: 'absolute',
  d: 1,
  r0: 0.8,
  tauTop: 0.5,
  overlapThreshold: 0.9,
};
import { computeConfidence } from './confidence';
import { curveShape, discountFor } from './discount';
import { buildEvents } from './events';
import { generate } from './generate';
import { parseQuery, runQuery } from './query';
import { stateAt, summarize, valueAt } from './summarize';
import type { Episode, Group, Knobs } from './types';

const group = (over: Partial<Group>): Group => ({
  id: 'g',
  name: 'g',
  object: 'mug',
  count: 1,
  rateMean: 1,
  rateSpread: 0,
  noise: 0,
  startEvidence: 0,
  born: { kind: 'start' },
  rateChange: null,
  ...over,
});
const noDelete = { ...DEFAULT_EPISODE, deletionEnabled: false, burstSlope: -1 };

/** Hand-built episode: rows[h] = evidence per step (NaN = not alive), objects by index. */
function episode(rows: number[][], objectOf: number[], objects: string[]): Episode {
  const width = rows[0].length;
  const count = rows.length;
  const evidence = new Float32Array(count * width);
  rows.forEach((r, h) => evidence.set(r, h * width));
  const groups = objects.map((o, i) => group({ id: `g${i}`, name: `g${i}`, object: o }));
  const birth = new Int32Array(count);
  const death = new Int32Array(count).fill(-1);
  rows.forEach((r, h) => {
    birth[h] = r.findIndex((v) => !Number.isNaN(v));
    const d = r.findIndex((v, t) => t > birth[h] && Number.isNaN(v));
    death[h] = d;
  });
  return {
    steps: width - 1,
    width,
    count,
    objects,
    groups,
    evidence,
    groupOf: Uint16Array.from(objectOf),
    objectOf: Uint8Array.from(objectOf),
    groupObject: Uint8Array.from(objects.map((_, i) => i)),
    birth,
    death,
    burst: new Uint8Array(width),
    bornAt: new Int32Array(width),
    deletedAt: new Int32Array(width),
    aliveByObject: new Int32Array(objects.length * width),
    alive: new Int32Array(width),
  };
}

describe('generate', () => {
  it('is deterministic for a seed and changes with it', () => {
    const gs = [group({ count: 50, rateSpread: 0.3, noise: 0.2 })];
    const a = generate(gs, noDelete, 7);
    const b = generate(gs, noDelete, 7);
    const c = generate(gs, noDelete, 8);
    expect(Array.from(a.evidence)).toEqual(Array.from(b.evidence));
    expect(Array.from(a.evidence)).not.toEqual(Array.from(c.evidence));
  });

  it('adds the rate each step without noise', () => {
    const ep = generate(
      [group({ rateMean: 1.25, startEvidence: 3 })],
      { ...noDelete, steps: 4 },
      1,
    );
    expect(Array.from(ep.evidence)).toEqual([3, 4.25, 5.5, 6.75, 8]);
  });

  it("clamps the step evidence to Monty's range [-1, 2]", () => {
    const ep = generate(
      [
        group({ rateMean: 2, noise: 2, count: 20 }),
        group({ id: 'b', rateMean: -1, noise: 2, count: 20 }),
      ],
      { ...noDelete, steps: 10 },
      3,
    );
    for (let h = 0; h < ep.count; h++) {
      for (let t = 1; t < ep.width; t++) {
        const delta = ep.evidence[h * ep.width + t] - ep.evidence[h * ep.width + t - 1];
        expect(delta).toBeGreaterThanOrEqual(-1 - 1e-5);
        expect(delta).toBeLessThanOrEqual(2 + 1e-5);
      }
    }
  });

  it('deletes a slow hypothesis once it is 5 steps old, never earlier', () => {
    const ep = generate(
      [group({ rateMean: 0.2 }), group({ id: 'b', rateMean: 1 })],
      { ...DEFAULT_EPISODE, steps: 8 },
      1,
    );
    expect(ep.death[0]).toBe(5);
    expect(ep.death[1]).toBe(-1);
    expect(Number.isNaN(ep.evidence[5])).toBe(true);
    expect(ep.evidence[4]).toBeCloseTo(0.8);
    expect(ep.deletedAt[5]).toBe(1);
    expect(ep.alive[4]).toBe(2);
    expect(ep.alive[5]).toBe(1);
  });

  it('uses a 10-step slope window', () => {
    // 1.5 per step for 7 steps, then 0.2: the mean of the last 10 drops below 0.5 at step 15 (8 slow steps).
    const ep = generate(
      [group({ rateMean: 1.5, rateChange: { step: 8, rateMean: 0.2 } })],
      { ...DEFAULT_EPISODE, steps: 20, burstSlope: -1 },
      1,
    );
    expect(ep.death[0]).toBe(15);
  });

  it('spreads range births over the step range', () => {
    const ep = generate(
      [group({ count: 6, born: { kind: 'range', from: 2, to: 4 } })],
      { ...noDelete, steps: 8 },
      1,
    );
    expect(Array.from(ep.bornAt.slice(0, 6))).toEqual([0, 0, 2, 2, 2, 0]);
    const w = ep.width;
    expect(ep.evidence[4]).toBe(2); // born at 2, steps 3 and 4
    expect(ep.evidence[7]).toBe(5);
    expect(w).toBe(9);
  });

  it('starts a sampling burst when the best slope falls below the burst slope', () => {
    const ep = generate(
      [group({ rateMean: 0.8 }), group({ id: 'b', count: 10, born: { kind: 'burst' } })],
      { ...DEFAULT_EPISODE, steps: 12, burstSlope: 1, burstDuration: 5 },
      1,
    );
    expect(Array.from(ep.burst.slice(0, 11))).toEqual([0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 0]);
    expect(Array.from(ep.bornAt.slice(5, 10))).toEqual([2, 2, 2, 2, 2]);
  });
});

describe('discount', () => {
  const k = BASE;
  it('linear is counter / N, capped at 1', () => {
    expect(discountFor(k, 0)).toBe(0);
    expect(discountFor(k, 3)).toBeCloseTo(0.6);
    expect(discountFor(k, 9)).toBe(1);
  });
  it('exponential with floor gamma^N is exactly gamma^(N - counter)', () => {
    const e: Knobs = { ...k, curve: 'exponential', gamma: 0.81, floor: Math.pow(0.81, 5) };
    for (let c = 0; c <= 5; c++) expect(discountFor(e, c)).toBeCloseTo(Math.pow(0.81, 5 - c), 6);
  });
  it('power and step shapes', () => {
    expect(curveShape({ ...k, curve: 'power', power: 2 }, 0.5)).toBeCloseTo(0.25);
    expect(curveShape({ ...k, curve: 'step' }, 0.99)).toBe(0);
    expect(curveShape({ ...k, curve: 'step' }, 1)).toBe(1);
  });
  it('floor lifts counter 0 and disabling returns 1', () => {
    expect(discountFor({ ...k, floor: 0.3 }, 0)).toBeCloseTo(0.3);
    expect(discountFor({ ...k, floor: 0.3 }, 5)).toBe(1);
    expect(discountFor({ ...k, discountEnabled: false }, 0)).toBe(1);
  });
});

describe('computeConfidence', () => {
  it('matches the formula by hand: weight 2^E, each object counted once, growing baseline', () => {
    // step 1: mug hyps at 5 and 4, bowl at 3, baseline 2 + 0.8 = 2.8
    const ep = episode(
      [
        [0, 5],
        [0, 4],
        [0, 3],
      ],
      [0, 0, 1],
      ['mug', 'bowl'],
    );
    const r = computeConfidence(ep, BASE);
    const total = 2 ** 5 + 2 ** 3 + 2 ** 2.8;
    expect(r.full[1]).toBeCloseTo(2 ** 5 / total, 5);
    expect(r.full[3]).toBeCloseTo(2 ** 4 / total, 5);
    expect(r.full[5]).toBeCloseTo(2 ** 3 / total, 5);
    expect(r.baselineConf[1]).toBeCloseTo(2 ** 2.8 / total, 5);
    expect(r.objectConf[1]).toBeCloseTo(2 ** 5 / total, 5);
    expect(r.topObject[1]).toBe(0);
    expect(r.mlh[1]).toBe(0);
    // step 0: three objects' worth of weight 1 is wrong: two objects (1 each) + baseline 4
    expect(r.full[0]).toBeCloseTo(1 / 6, 5);
  });

  it('applies the temperature d', () => {
    const ep = episode(
      [
        [0, 6],
        [0, 2],
      ],
      [0, 1],
      ['mug', 'bowl'],
    );
    const r = computeConfidence(ep, { ...BASE, d: 2 });
    const total = 2 ** 3 + 2 ** 1 + 2 ** 1.4;
    expect(r.full[1]).toBeCloseTo(2 ** 3 / total, 5);
  });

  it('does not overflow at very large evidence', () => {
    const ep = episode(
      [
        [0, 5000],
        [0, 4999],
      ],
      [0, 0],
      ['mug'],
    );
    const r = computeConfidence(ep, BASE);
    expect(r.full[1]).toBeCloseTo(1, 5);
    expect(r.full[3]).toBeCloseTo(0.5, 5);
    expect(Number.isFinite(r.baselineConf[1])).toBe(true);
  });

  it('counts unchanged top sets, discounts the output and opens the gates', () => {
    const row = Array.from({ length: 9 }, (_, t) => 4 * t);
    const ep = episode([row, row.map((v) => v - 0.2), row.map((v) => v - 6)], [0, 0, 0], ['mug']);
    const r = computeConfidence(ep, BASE);
    // baseline is 2 + 0.8t: at step 1 the two best hypotheses (4 and 3.8) already hold 0.5 or more each
    expect(Array.from(r.topSize)).toEqual([0, 2, 2, 2, 2, 2, 2, 2, 2]);
    expect(Array.from(r.counter)).toEqual([0, 0, 1, 2, 3, 4, 5, 6, 7]);
    expect(r.discount[4]).toBeCloseTo(0.6);
    expect(r.overlap[2]).toBe(1);
    const out4 = r.full[4] * r.discount[4];
    expect(r.sent[4]).toBe(out4 >= 0.5 ? 1 : 0);
    expect(r.doneStep).toBe(6);
    expect(r.outcome).toEqual({ kind: 'symmetric', step: 6, object: 'mug', poses: 2 });
    expect(r.inTop[2 * ep.width + 6]).toBe(0);
  });

  it('resets when overlap is not above 0.9 (10 of 11 shared is not enough to tick)', () => {
    const base = [0, 20, 40, 60];
    const rows = Array.from({ length: 11 }, () => base.slice());
    rows[10] = [0, 0, 40, 60]; // joins the top set at step 2: overlap 10 / 11 = 0.909 > 0.9, ticks
    const r = computeConfidence(
      episode(
        rows,
        rows.map(() => 0),
        ['mug'],
      ),
      BASE,
    );
    expect(Array.from(r.counter)).toEqual([0, 0, 1, 2]);
    rows[9] = [0, 0, 40, 60]; // two join: overlap 9 / 11 = 0.82, resets
    const r2 = computeConfidence(
      episode(
        rows,
        rows.map(() => 0),
        ['mug'],
      ),
      BASE,
    );
    expect(Array.from(r2.counter)).toEqual([0, 0, 0, 1]);
    expect(r2.overlap[2]).toBeCloseTo(9 / 11);
  });

  it('resets the counter across an empty top set', () => {
    // bowl has the most evidence for 3 steps, a tie empties the top set, then the mug has the most
    const mug = [0, 0, 0, 0, 40, 60, 80];
    const bowl = [0, 10, 20, 30, 40, 41, 42];
    const ep = episode([mug, bowl], [0, 1], ['mug', 'bowl']);
    const reset = computeConfidence(ep, BASE);
    expect(Array.from(reset.topSize)).toEqual([0, 1, 1, 1, 0, 1, 1]);
    expect(Array.from(reset.counter)).toEqual([0, 0, 1, 2, 0, 0, 1]);
  });

  it('counts members that leave: the overlap is intersection over union', () => {
    // three equal hypotheses, then one falls far behind: 2 shared of 3 in either set
    const rows = [
      [0, 20, 40, 60],
      [0, 20, 40, 60],
      [0, 20, 20, 20],
    ];
    const r = computeConfidence(episode(rows, [0, 0, 0], ['mug']), BASE);
    expect(Array.from(r.topSize)).toEqual([0, 3, 2, 2]);
    expect(r.overlap[2]).toBeCloseTo(2 / 3);
    expect(Array.from(r.counter)).toEqual([0, 0, 0, 1]);
  });

  it('relative temperature: the same fraction below the best gives the same confidence', () => {
    // the second hypothesis is 3% below the best at evidence 10 and at evidence 100
    const ep = episode(
      [
        [0, 10, 100],
        [0, 9.7, 97],
      ],
      [0, 0],
      ['mug'],
    );
    const k = {
      ...BASE,
      tempMode: 'relative' as const,
      dRel: 0.03,
      baselineEnabled: false,
    };
    const r = computeConfidence(ep, k);
    expect(r.temp[1]).toBeCloseTo(0.3);
    expect(r.temp[2]).toBeCloseTo(3);
    expect(r.full[1 * ep.width + 1]).toBeCloseTo(0.5, 4);
    expect(r.full[1 * ep.width + 2]).toBeCloseTo(0.5, 4);
    // the divisor never goes below d itself (best evidence floored at 1)
    expect(r.temp[0]).toBeCloseTo(0.03);
    // absolute: the gap grows from 0.3 to 3, so the second one falls away
    const abs = computeConfidence(ep, { ...k, tempMode: 'absolute' });
    expect(abs.temp[2]).toBe(1);
    expect(abs.full[1 * ep.width + 2]).toBeCloseTo(0.125, 4);
  });

  it('relative temperature divides the baseline by the same number', () => {
    const ep = episode([[0, 10]], [0], ['mug']);
    const r = computeConfidence(ep, {
      ...BASE,
      tempMode: 'relative',
      dRel: 0.1,
      e0: 9,
      r0: 0,
    });
    // weights 2^(10 / 1) and 2^(9 / 1)
    expect(r.full[1]).toBeCloseTo(2 / 3, 5);
    expect(r.baselineConf[1]).toBeCloseTo(1 / 3, 5);
  });

  it('x% conf keeps hypotheses within x percent of the best full confidence', () => {
    const ep = episode(
      [
        [0, 20],
        [0, 19.5],
        [0, 18],
      ],
      [0, 0, 0],
      ['mug'],
    );
    // full confidence relative to the best: 1, 2^-0.5 = 0.71, 2^-2 = 0.25
    const k = { ...BASE, topRule: 'xconf' as const };
    expect(computeConfidence(ep, { ...k, xPercent: 0 }).topSize[1]).toBe(1);
    expect(computeConfidence(ep, { ...k, xPercent: 30 }).topSize[1]).toBe(2);
    expect(computeConfidence(ep, { ...k, xPercent: 80 }).topSize[1]).toBe(3);
  });

  it('min_eval_steps holds the done gate until the step is past it', () => {
    const ep = episode([[0, 20, 40, 60, 80, 100, 120, 140, 160, 180]], [0], ['mug']);
    expect(computeConfidence(ep, BASE).doneStep).toBe(6);
    expect(computeConfidence(ep, { ...BASE, minSteps: 6 }).doneStep).toBe(7);
    expect(computeConfidence(ep, { ...BASE, minSteps: 20 }).outcome.kind).toBe('time-out');
  });

  it("supports Monty's x-percent top set rule", () => {
    const ep = episode(
      [
        [0, 20],
        [0, 18.5],
        [0, 17],
      ],
      [0, 0, 0],
      ['mug'],
    );
    const r = computeConfidence(ep, { ...BASE, topRule: 'xpercent', xPercent: 10 });
    expect(r.topSize[1]).toBe(2); // within 10% of 20
    const low = computeConfidence(ep, {
      ...BASE,
      topRule: 'xpercent',
      objectEvidenceThreshold: 25,
    });
    expect(low.topSize[1]).toBe(0);
  });

  it('ramps the discount down after a reset instead of snapping', () => {
    const mug = [0, 10, 20, 30, 40, 40, 40, 40];
    const bowl = [0, 0, 0, 0, 0, 60, 80, 100];
    const ep = episode([mug, bowl], [0, 1], ['mug', 'bowl']);
    const snap = computeConfidence(ep, BASE);
    const ramp = computeConfidence(ep, { ...BASE, onReset: 'ramp' });
    expect(Array.from(snap.counter)).toEqual([0, 0, 1, 2, 3, 0, 1, 2]);
    expect(snap.discount[5]).toBe(0);
    expect(ramp.discount[5]).toBeCloseTo(0.4);
    expect(ramp.discount[6]).toBeCloseTo(0.2);
    expect(ramp.discount[7]).toBeCloseTo(0.4);
  });

  it('sends exactly when output reaches the send gate', () => {
    const ep = episode([[0, 0, 0, 0]], [0], ['mug']);
    const base = { ...BASE, discountEnabled: false, e0: 0, r0: 0 };
    // full is 0.5 at every step
    expect(Array.from(computeConfidence(ep, base).sent)).toEqual([1, 1, 1, 1]);
    expect(Array.from(computeConfidence(ep, { ...base, tauSend: 0.52 }).sent)).toEqual([
      0, 0, 0, 0,
    ]);
  });

  it('reports no match when the baseline wins and time out otherwise', () => {
    const slow = episode([[0, 0.1, 0.2, 0.3, 0.4, 0.5]], [0], ['mug']);
    expect(computeConfidence(slow, BASE).outcome).toEqual({ kind: 'no-match' });
    const tie = episode(
      [
        [0, 10, 20, 30],
        [0, 10, 20, 30],
      ],
      [0, 1],
      ['mug', 'bowl'],
    );
    expect(computeConfidence(tie, BASE).outcome).toEqual({ kind: 'time-out' });
  });

  it('projects late-born hypotheses forward when asked', () => {
    const ep = episode(
      [
        [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
        [NaN, NaN, NaN, NaN, NaN, 0, 2, 4, 6, 8, 10],
      ],
      [0, 1],
      ['mug', 'bowl'],
    );
    const plain = computeConfidence(ep, BASE);
    const proj = computeConfidence(ep, { ...BASE, projectLateBorn: true });
    expect(plain.objectBest[ep.width + 10]).toBe(10);
    // age 5, slope 2, full trust, missed 5 steps: 10 + 2 * 5
    expect(proj.objectBest[ep.width + 10]).toBe(20);
    expect(proj.topObject[10]).toBe(1);
  });
});

describe('summaries, events and queries', () => {
  const groups = [
    group({ id: 'a', name: 'mug good', count: 30, rateMean: 1.5, noise: 0.02 }),
    group({
      id: 'b',
      name: 'bowl bad',
      object: 'bowl',
      count: 200,
      rateMean: 0.1,
      rateSpread: 0.1,
    }),
  ];
  const ep = generate(groups, { ...DEFAULT_EPISODE, steps: 16 }, 2);
  const res = computeConfidence(ep, BASE);

  it('summarizes each object with a top line', () => {
    const [mug, bowl] = summarize(ep, res, 'evidence', 'object', null);
    expect(mug.count[10]).toBe(30);
    expect(valueAt(ep, res, 'evidence', mug.topId[10], 10)).toBe(mug.top[10]);
    expect(bowl.count[10]).toBe(0);
    expect(Number.isNaN(bowl.top[10])).toBe(true);
  });

  it('reports states and the story', () => {
    expect(stateAt(ep, res, 40, 10)).toBe('deleted');
    expect(stateAt(ep, res, 0, res.doneStep)).toBe('sent');
    const kinds = buildEvents(ep, res, 5).map((e) => e.kind);
    expect(kinds).toContain('deletion');
    expect(kinds).toContain('topset-start');
    expect(kinds).toContain('settled');
    expect(kinds.at(-1) === 'done' || kinds.includes('done')).toBe(true);
  });

  it('filters with the query language', () => {
    const q = (s: string, t = 10) => runQuery(parseQuery(s, ep, res), ep, t);
    expect(q('object:mug alive').length).toBe(30);
    expect(q('group:bad deleted').length).toBe(200);
    expect(q('topset').length).toBe(res.topSize[10]);
    expect(q('-object:mug alive').length).toBe(0);
    expect(q('#3')).toEqual([3]);
    expect(q('ev>14 full>=0').every((h) => ep.evidence[h * ep.width + 10] > 14)).toBe(true);
    expect(parseQuery('object:zebra', ep, res).error).toMatch(/No object/);
    expect(parseQuery('wat', ep, res).error).toMatch(/Cannot read/);
    expect(parseQuery('  ', ep, res).test).toBeNull();
    // exact names, id lists, the selection, top set changes
    expect(q('group:"mug good"').length).toBe(30);
    expect(parseQuery('group:"good"', ep, res).error).toMatch(/No group/);
    expect(q('#0,2')).toEqual([0, 2]);
    expect(parseQuery('selected', ep, res).error).toMatch(/cannot be used/);
    expect(runQuery(parseQuery('selected', ep, res, new Set([1])), ep, 10)).toEqual([1]);
    for (let t = 1; t <= ep.steps; t++) {
      const now = q('topset', t);
      const before = q('topset', t - 1);
      expect(q('entered', t)).toEqual(now.filter((h) => !before.includes(h)));
      expect(q('left', t)).toEqual(before.filter((h) => !now.includes(h)));
    }
  });
});
