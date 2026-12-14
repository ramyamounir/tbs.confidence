import { describe, expect, it } from 'vitest';
import { computeConfidence } from '../engine/confidence';
import { generate } from '../engine/generate';
import { BUILTIN_EXPERIMENTS } from '../experiments/builtin';
import { runFor, stepLimit } from './run';

const get = (id: string) => BUILTIN_EXPERIMENTS.find((e) => e.id === id)!;

describe('the episode on screen', () => {
  it('ends at the step the done gate opens, with the values of the full episode', () => {
    const e = get('clear-winner');
    const full = generate(e.groups, e.episode, e.seed);
    const whole = computeConfidence(full, e.knobs);
    const { ep, res } = runFor(e);
    expect(whole.doneStep).toBeGreaterThan(0);
    expect(ep.steps).toBe(whole.doneStep);
    expect(res.outcome).toEqual(whole.outcome);
    expect(ep.count).toBe(full.count);
    for (let t = 0; t <= ep.steps; t++) {
      expect(res.counter[t]).toBe(whole.counter[t]);
      expect(res.bestOutput[t]).toBe(whole.bestOutput[t]);
      expect(ep.alive[t]).toBe(full.alive[t]);
    }
    for (let h = 0; h < ep.count; h += 97) {
      expect(ep.evidence[h * ep.width + ep.steps]).toBe(full.evidence[h * full.width + ep.steps]);
      // nothing is deleted after the last step
      expect(ep.death[h]).toBeLessThanOrEqual(ep.steps);
    }
  });

  it('runs to the step limit when the done gate never opens', () => {
    const e = get('close-race');
    const { ep, res } = runFor(e);
    expect(res.doneStep).toBe(-1);
    expect(ep.steps).toBe(e.episode.steps);
  });

  it('min_eval_steps makes it run longer, past the step limit if needed', () => {
    const e = get('clear-winner');
    const first = runFor(e).ep.steps;
    const later = runFor({ ...e, knobs: { ...e.knobs, minSteps: first + 5 } });
    expect(later.ep.steps).toBe(first + 6);
    const k = { ...e.knobs, minSteps: e.episode.steps + 10 };
    expect(stepLimit(e.episode, k)).toBe(e.episode.steps + 11);
    expect(runFor({ ...e, knobs: k }).ep.steps).toBe(e.episode.steps + 11);
  });

  it('keeps the same episode object while knob changes leave the last step in place', () => {
    const e = get('clear-winner');
    const a = runFor(e);
    const b = runFor({ ...e, knobs: { ...e.knobs, tauSend: 0.4 } });
    expect(b.ep).toBe(a.ep);
    expect(b.res).not.toBe(a.res);
  });
});
