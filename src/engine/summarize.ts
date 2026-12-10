import type { Episode, HypState, Result } from './types';

export type Metric = 'evidence' | 'full' | 'output';

/** Value of a metric for hypothesis h at step t; NaN when the hypothesis does not exist then. */
export function valueAt(ep: Episode, res: Result, metric: Metric, h: number, t: number): number {
  const i = h * ep.width + t;
  const e = ep.evidence[i];
  if (e !== e) return NaN;
  if (metric === 'evidence') return e;
  return metric === 'full' ? res.full[i] : res.full[i] * res.discount[t];
}

export function stateAt(ep: Episode, res: Result, h: number, t: number): HypState {
  if (t < ep.birth[h]) return 'unborn';
  if (ep.death[h] >= 0 && t >= ep.death[h]) return 'deleted';
  const i = h * ep.width + t;
  if (res.sent[i] === 1) return 'sent';
  return res.inTop[i] === 1 ? 'held' : 'alive';
}

/** Display order of the states a living hypothesis can be in. */
export const LIVE_STATES = ['alive', 'held', 'sent'] as const;

export interface Series {
  /** Object index or group index. */
  key: number;
  /** Largest value per step (NaN when the category has no living member). */
  top: Float32Array;
  /** Hypothesis holding the largest value per step. */
  topId: Int32Array;
  count: Int32Array;
}

/** Top line (best member per step) of each object or group, over the hypotheses in `mask`. */
export function summarize(
  ep: Episode,
  res: Result,
  metric: Metric,
  by: 'object' | 'group',
  mask: Uint8Array | null,
): Series[] {
  const { width, count } = ep;
  const nCat = by === 'object' ? ep.objects.length : ep.groups.length;
  const catOf = by === 'object' ? ep.objectOf : ep.groupOf;
  const members: number[][] = Array.from({ length: nCat }, () => []);
  for (let h = 0; h < count; h++) if (!mask || mask[h] === 1) members[catOf[h]].push(h);
  return members.map((ids, key) => {
    const top = new Float32Array(width).fill(NaN);
    const topId = new Int32Array(width).fill(-1);
    const n = new Int32Array(width);
    for (let t = 0; t < width; t++) {
      let k = 0;
      let best = -Infinity;
      let bestId = -1;
      for (const h of ids) {
        const v = valueAt(ep, res, metric, h, t);
        if (v !== v) continue;
        k++;
        if (v > best) {
          best = v;
          bestId = h;
        }
      }
      n[t] = k;
      if (k === 0) continue;
      top[t] = best;
      topId[t] = bestId;
    }
    return { key, top, topId, count: n };
  });
}

/** Largest and smallest finite value of a metric over the masked hypotheses, all steps. */
export function metricExtent(
  ep: Episode,
  res: Result,
  metric: Metric,
  mask: Uint8Array | null,
): [number, number] {
  if (metric !== 'evidence') return [0, 1];
  let lo = Infinity;
  let hi = -Infinity;
  const { width, count } = ep;
  for (let h = 0; h < count; h++) {
    if (mask && mask[h] === 0) continue;
    for (let t = ep.birth[h]; t < width; t++) {
      const v = ep.evidence[h * width + t];
      if (v !== v) break;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  for (let t = 0; t < width; t++) {
    const p = res.baselineEvidence[t];
    if (p > hi) hi = p;
  }
  return lo === Infinity ? [0, 1] : [Math.min(lo, 0), hi];
}
