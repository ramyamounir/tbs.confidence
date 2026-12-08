import type { Knobs } from './types';

/**
 * Shape of the discount between counter 0 and counter N, normalized so g(0) = 0 and g(1) = 1.
 * `x` is counter / N, clamped to [0, 1].
 */
export function curveShape(
  knobs: Pick<Knobs, 'curve' | 'gamma' | 'power' | 'settleSteps'>,
  x: number,
): number {
  const v = Math.min(1, Math.max(0, x));
  switch (knobs.curve) {
    case 'linear':
      return v;
    case 'power':
      return Math.pow(v, knobs.power);
    case 'step':
      return v >= 1 ? 1 : 0;
    case 'exponential': {
      // gamma^(N - counter), rescaled to start at 0. With floor = gamma^N this is exactly gamma^(N - counter).
      const n = Math.max(1, knobs.settleSteps);
      const lo = Math.pow(knobs.gamma, n);
      if (lo >= 1) return v;
      return (Math.pow(knobs.gamma, n * (1 - v)) - lo) / (1 - lo);
    }
  }
}

/** Factor the full confidence is multiplied with, for a (possibly fractional) counter value. */
export function discountFor(knobs: Knobs, counter: number): number {
  if (!knobs.discountEnabled) return 1;
  const n = Math.max(1, knobs.settleSteps);
  return knobs.floor + (1 - knobs.floor) * curveShape(knobs, counter / n);
}
