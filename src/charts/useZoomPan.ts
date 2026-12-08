import type { ScaleLinear } from 'd3-scale';
import { useEffect, useRef, type RefObject } from 'react';
import type { Metric } from '../engine/summarize';
import { panRange, useZoom, zoomRange, type Range } from '../state/zoom';
import type { Geometry } from './geometry';

export interface ValueAxis {
  metric: Metric;
  scale: ScaleLinear<number, number>;
  /** The whole value axis; zoom and pan stay inside it. */
  full: Range;
}

interface Pan {
  px: number;
  py: number;
  x: ScaleLinear<number, number>;
  y: ScaleLinear<number, number> | null;
}

/**
 * Wheel zooms around the pointer and dragging with the middle button pans. Steps are shared by
 * every chart; a chart with a value axis also zooms and pans its values (Shift + wheel: steps only).
 */
export function useZoomPan(
  ref: RefObject<SVGSVGElement | null>,
  g: Geometry,
  axis?: ValueAxis,
): void {
  const pan = useRef<Pan | null>(null);
  const metric = axis?.metric;
  const scale = axis?.scale;
  const lo = axis?.full[0];
  const hi = axis?.full[1];
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const steps: Range = [0, g.steps];
    const full: Range | null = lo !== undefined && hi !== undefined ? [lo, hi] : null;
    const local = (e: MouseEvent) => {
      const r = el.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top] as const;
    };
    const onWheel = (e: WheelEvent) => {
      const [px, py] = local(e);
      if (px < g.left || px > g.right) return;
      e.preventDefault();
      // Shift + wheel arrives as a horizontal scroll in some browsers.
      const delta = (e.deltaY || e.deltaX) * (e.deltaMode === 1 ? 16 : 1);
      const factor = Math.exp(Math.max(-120, Math.min(120, delta)) * 0.0015);
      const z = useZoom.getState();
      z.setX(zoomRange([g.t0, g.t1], steps, g.x.invert(px), factor, 2));
      if (metric && scale && full && !e.shiftKey) {
        const d = scale.domain();
        const min = (full[1] - full[0]) / 500;
        z.setY(metric, zoomRange([d[0], d[1]], full, scale.invert(py), factor, min));
      }
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 1) return;
      e.preventDefault();
      const [px, py] = local(e);
      pan.current = { px, py, x: g.x.copy(), y: scale ? scale.copy() : null };
      el.setPointerCapture(e.pointerId);
      el.style.cursor = 'grabbing';
    };
    const onMove = (e: PointerEvent) => {
      const p = pan.current;
      if (!p) return;
      const [px, py] = local(e);
      const z = useZoom.getState();
      const dx = p.x.domain();
      if (z.x !== null) z.setX(panRange([dx[0], dx[1]], steps, p.x.invert(p.px) - p.x.invert(px)));
      if (metric && p.y && full && z.y[metric] !== null) {
        const dy = p.y.domain();
        z.setY(metric, panRange([dy[0], dy[1]], full, p.y.invert(p.py) - p.y.invert(py)));
      }
    };
    const onUp = (e: PointerEvent) => {
      if (!pan.current) return;
      pan.current = null;
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      el.style.cursor = '';
    };
    // Stops the browser's own middle-button scrolling.
    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 1) e.preventDefault();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.addEventListener('mousedown', onMouseDown);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      el.removeEventListener('mousedown', onMouseDown);
    };
  }, [ref, g, metric, scale, lo, hi]);
}
