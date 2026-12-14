import { valueAt, type Metric } from '../engine/summarize';
import type { Episode, Result } from '../engine/types';

/** Above this many lines only every k-th hypothesis is drawn (the summaries still use all). */
export const MAX_LINES = 100_000;

export function lineStride(visible: number): number {
  return Math.max(1, Math.ceil(visible / MAX_LINES));
}

export interface LineStyle {
  /** Colour per category index. */
  colors: string[];
  /** Category of a hypothesis, or of a hypothesis at a step when `perStep` is set. */
  categoryOf(h: number, t: number): number;
  perStep: boolean;
}

function prepare(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
): CanvasRenderingContext2D | null {
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  const w = Math.round(width * dpr);
  const h = Math.round(height * dpr);
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return ctx;
}

export function clearCanvas(canvas: HTMLCanvasElement, width: number, height: number): void {
  prepare(canvas, width, height);
}

/** One thin line per hypothesis, batched into one path per colour. */
export function drawLines(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  ep: Episode,
  res: Result,
  metric: Metric,
  mask: Uint8Array | null,
  visible: number,
  x: (t: number) => number,
  y: (v: number) => number,
  style: LineStyle,
  clip: { x: number; y: number; width: number; height: number },
): void {
  const ctx = prepare(canvas, width, height);
  if (!ctx) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(clip.x, clip.y, clip.width, clip.height);
  ctx.clip();
  const stride = lineStride(visible);
  const drawn = visible / stride;
  ctx.lineWidth = 1;
  ctx.lineJoin = 'round';
  ctx.globalAlpha = Math.max(0.08, Math.min(0.75, 22 / Math.sqrt(Math.max(1, drawn))));
  const nCat = style.colors.length;
  const paths = Array.from({ length: nCat }, () => new Path2D());
  let seen = 0;
  for (let h = 0; h < ep.count; h++) {
    if (mask && mask[h] === 0) continue;
    if (seen++ % stride !== 0) continue;
    const end = ep.death[h] >= 0 ? ep.death[h] : ep.width;
    const b = ep.birth[h];
    if (style.perStep) {
      let px = x(b);
      let py = y(valueAt(ep, res, metric, h, b));
      for (let t = b + 1; t < end; t++) {
        const nx = x(t);
        const ny = y(valueAt(ep, res, metric, h, t));
        const p = paths[style.categoryOf(h, t)];
        if (p) {
          p.moveTo(px, py);
          p.lineTo(nx, ny);
        }
        px = nx;
        py = ny;
      }
    } else {
      const p = paths[style.categoryOf(h, b)];
      if (!p) continue;
      p.moveTo(x(b), y(valueAt(ep, res, metric, h, b)));
      for (let t = b + 1; t < end; t++) p.lineTo(x(t), y(valueAt(ep, res, metric, h, t)));
    }
  }
  for (let c = 0; c < nCat; c++) {
    ctx.strokeStyle = style.colors[c];
    ctx.stroke(paths[c]);
  }
  ctx.restore();
}
