import { scaleLinear, type ScaleLinear } from 'd3-scale';

/** Shared horizontal layout of every chart, so one step is the same x everywhere. */
export interface Geometry {
  width: number;
  /** Plot area: x of the first and of the last visible step. */
  left: number;
  right: number;
  steps: number;
  /** Visible step range (the whole episode unless zoomed). */
  t0: number;
  t1: number;
  x: ScaleLinear<number, number>;
}

export const LEFT = 60;
const RIGHT_PAD = 20;

export function geometry(
  width: number,
  steps: number,
  view: [number, number] | null = null,
): Geometry {
  const left = LEFT;
  const right = Math.max(left + 40, width - RIGHT_PAD);
  const t0 = view ? Math.max(0, view[0]) : 0;
  const t1 = view ? Math.min(steps, Math.max(t0 + 1e-6, view[1])) : steps;
  return {
    width,
    left,
    right,
    steps,
    t0,
    t1,
    x: scaleLinear().domain([t0, t1]).range([left, right]),
  };
}

/** Step under a pointer x, clamped to the episode. */
export function stepAt(g: Geometry, px: number): number {
  return Math.max(0, Math.min(g.steps, Math.round(g.x.invert(px))));
}

/** Visible step values to label: at most ~12 labels. */
export function stepTicks(g: Geometry): number[] {
  const span = g.t1 - g.t0;
  const every = span <= 12 ? 1 : span <= 30 ? 2 : span <= 60 ? 5 : 10;
  const out: number[] = [];
  for (let t = Math.ceil(g.t0 / every) * every; t <= g.t1 + 1e-9; t += every) out.push(t);
  return out;
}

/** "M x y L x y ..." through the defined points of a series; gaps break the line. */
export function linePath(
  values: ArrayLike<number>,
  x: (t: number) => number,
  y: (v: number) => number,
  from = 0,
  to = values.length,
): string {
  let d = '';
  let pen = false;
  for (let t = from; t < to; t++) {
    const v = values[t];
    if (v !== v) {
      pen = false;
      continue;
    }
    d += `${pen ? 'L' : 'M'}${x(t).toFixed(1)} ${y(v).toFixed(1)}`;
    pen = true;
  }
  return d;
}
