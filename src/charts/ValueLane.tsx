import { scaleLinear } from 'd3-scale';
import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { metricExtent, summarize, valueAt, type Metric, type Series } from '../engine/summarize';
import type { Episode, Result } from '../engine/types';
import { countMask, useEpisode, useMask, useResult } from '../state/derived';
import { useHover } from '../state/hover';
import { useAppStore } from '../state/store';
import { useZoom } from '../state/zoom';
import { fmt, hypId } from '../util/format';
import { coloring } from './coloring';
import { CHART_FONT, type ChartTokens } from './colors';
import { clearCanvas, drawLines, lineStride } from './drawCanvas';
import { linePath, stepAt, stepTicks, type Geometry } from './geometry';
import { useZoomPan } from './useZoomPan';

const TOP = 24;
const BOTTOM = 8;
/** Most individual lines drawn in SVG for the selection. */
const MAX_SVG_LINES = 150;
const HIT_PX = 14;

export interface Threshold {
  value: number;
  label: string;
}

interface LaneProps {
  metric: Metric;
  title: string;
  /** Explanation shown as the title's tooltip. */
  hint: string;
  height: number;
  g: Geometry;
  tokens: ChartTokens;
  thresholds?: Threshold[];
}

function hypPath(
  ep: Episode,
  res: Result,
  metric: Metric,
  h: number,
  x: (t: number) => number,
  y: (v: number) => number,
): string {
  const end = ep.death[h] >= 0 ? ep.death[h] : ep.width;
  let d = '';
  for (let t = ep.birth[h]; t < end; t++) {
    d += `${t === ep.birth[h] ? 'M' : 'L'}${x(t).toFixed(1)} ${y(valueAt(ep, res, metric, h, t)).toFixed(1)}`;
  }
  return d;
}

/** Hovered hypothesis: accent blue line, dot and label. Re-renders alone on mouse move. */
const HoverLayer = memo(function HoverLayer({
  metric,
  g,
  y,
  height,
  tokens,
}: {
  metric: Metric;
  g: Geometry;
  y: (v: number) => number;
  height: number;
  tokens: ChartTokens;
}) {
  const ep = useEpisode();
  const res = useResult();
  const id = useHover((s) => s.id);
  const step = useHover((s) => s.step);
  const cursor = useAppStore((s) => s.view.step);
  if (id !== null && id >= ep.count) return null;
  const t = step ?? cursor;
  const v = id !== null ? valueAt(ep, res, metric, id, t) : NaN;
  const lx = g.x(t);
  const flip = lx > (g.left + g.right) / 2;
  return (
    <g pointerEvents="none">
      {step !== null && step !== cursor && (
        <line
          x1={g.x(step)}
          x2={g.x(step)}
          y1={TOP}
          y2={height - BOTTOM}
          stroke={tokens['--accent']}
          strokeOpacity={0.35}
        />
      )}
      {id !== null && (
        <path
          d={hypPath(ep, res, metric, id, g.x, y)}
          fill="none"
          stroke={tokens['--accent']}
          strokeWidth={2}
          strokeLinejoin="round"
        />
      )}
      {id !== null && v === v && (
        <>
          <circle cx={lx} cy={y(v)} r={3.5} fill={tokens['--accent']} stroke={tokens['--panel']} />
          <text
            x={lx + (flip ? -8 : 8)}
            y={Math.max(TOP + 8, y(v) - 8)}
            textAnchor={flip ? 'end' : 'start'}
            fontSize={10}
            fill={tokens['--accent']}
            stroke={tokens['--panel']}
            strokeWidth={3}
            paintOrder="stroke"
          >
            {hypId(id)} · {ep.groups[ep.groupOf[id]].name} · {fmt(v, metric === 'evidence' ? 2 : 3)}
          </text>
        </>
      )}
    </g>
  );
});

/** Selected (amber) hypotheses as individual lines. */
const MarkedLines = memo(function MarkedLines({
  metric,
  g,
  y,
  tokens,
}: {
  metric: Metric;
  g: Geometry;
  y: (v: number) => number;
  tokens: ChartTokens;
}) {
  const ep = useEpisode();
  const res = useResult();
  const selection = useAppStore((s) => s.selection);
  const primary = useAppStore((s) => s.primary);
  const step = useAppStore((s) => s.view.step);
  const sel =
    selection.length > MAX_SVG_LINES
      ? selection.filter((_, i) => i % Math.ceil(selection.length / MAX_SVG_LINES) === 0)
      : selection;
  const pv = primary !== null && primary < ep.count ? valueAt(ep, res, metric, primary, step) : NaN;
  return (
    <g pointerEvents="none" fill="none" strokeLinejoin="round">
      {sel.map(
        (h) =>
          h < ep.count &&
          h !== primary && (
            <path
              key={`s${h}`}
              d={hypPath(ep, res, metric, h, g.x, y)}
              stroke={tokens['--select']}
              strokeWidth={1.25}
              strokeOpacity={0.8}
            />
          ),
      )}
      {primary !== null && primary < ep.count && (
        <path
          d={hypPath(ep, res, metric, primary, g.x, y)}
          stroke={tokens['--select']}
          strokeWidth={2.5}
        />
      )}
      {pv === pv && (
        <circle
          cx={g.x(step)}
          cy={y(pv)}
          r={4}
          fill={tokens['--select']}
          stroke={tokens['--panel']}
          strokeWidth={1.5}
        />
      )}
    </g>
  );
});

/**
 * One value lane (evidence, full confidence or output confidence) on the shared step axis.
 * Bulk marks (thousands of lines) are on a canvas; summaries, thresholds and highlights are SVG
 * on top of it. Everything inside the plot is clipped, so it can be zoomed and panned.
 */
export function ValueLane({ metric, title, hint, height, g, tokens, thresholds = [] }: LaneProps) {
  const ep = useEpisode();
  const res = useResult();
  const mask = useMask();
  const show = useAppStore((s) => s.view.show);
  const colorBy = useAppStore((s) => s.view.color);
  const step = useAppStore((s) => s.view.step);
  const phantom = useAppStore((s) => s.experiment.knobs.phantomEnabled);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const yView = useZoom((z) => z.y[metric]);
  const [brush, setBrush] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(
    null,
  );
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  const col = useMemo(() => coloring(ep, res, tokens, colorBy), [ep, res, tokens, colorBy]);
  const visible = useMemo(() => countMask(mask, ep.count), [mask, ep]);
  const full = useMemo(() => {
    const [lo, hi] = metricExtent(ep, res, metric, mask);
    const d = scaleLinear().domain([lo, hi]).nice(5).domain();
    return [d[0], d[1]] as [number, number];
  }, [ep, res, metric, mask]);
  const domain = useMemo((): [number, number] => {
    if (!yView) return full;
    const lo = Math.max(full[0], yView[0]);
    const hi = Math.min(full[1], yView[1]);
    return hi > lo ? [lo, hi] : full;
  }, [full, yView]);
  const y = useMemo(
    () =>
      scaleLinear()
        .domain(domain)
        .range([height - BOTTOM, TOP]),
    [domain, height],
  );
  const series: Series[] = useMemo(
    () => (show === 'selection' ? [] : summarize(ep, res, metric, col.by, mask)),
    [ep, res, metric, col.by, mask, show],
  );
  /** One thin line per hypothesis (instead of only the best of each object). */
  const bulk = show !== 'top' && show !== 'selection';

  const axis = useMemo(() => ({ metric, scale: y, full }), [metric, y, full]);
  useZoomPan(svgRef, g, axis);
  const plot = {
    x: g.left - 1,
    y: TOP,
    width: g.right - g.left + 2,
    height: height - TOP - BOTTOM,
  };
  const clipId = `plot-${metric}`;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || g.width <= 0) return;
    if (!bulk) clearCanvas(canvas, g.width, height);
    else
      drawLines(canvas, g.width, height, ep, res, metric, mask, visible, g.x, y, col, {
        x: g.left - 1,
        y: TOP,
        width: g.right - g.left + 2,
        height: height - TOP - BOTTOM,
      });
  }, [bulk, ep, res, metric, mask, visible, g, y, height, col]);

  /** Hypothesis whose value at step t is nearest to the pointer, within HIT_PX. */
  const nearest = (t: number, py: number): number | null => {
    let best = -1;
    let bestD = HIT_PX;
    const tryId = (h: number) => {
      const v = valueAt(ep, res, metric, h, t);
      if (v !== v) return;
      const d = Math.abs(y(v) - py);
      if (d < bestD) {
        bestD = d;
        best = h;
      }
    };
    if (show === 'top') {
      for (const s of series) if (s.topId[t] >= 0) tryId(s.topId[t]);
      const st = useAppStore.getState();
      for (const h of st.selection) if (h < ep.count) tryId(h);
    } else {
      for (let h = 0; h < ep.count; h++) if (!mask || mask[h] === 1) tryId(h);
    }
    return best >= 0 ? best : null;
  };

  const local = (e: ReactPointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { px: e.clientX - r.left, py: e.clientY - r.top };
  };
  const inPlot = (px: number) => px >= g.left - 6 && px <= g.right + 6;
  const tickFormat = y.tickFormat(metric === 'evidence' ? 5 : 4);

  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const { px, py } = local(e);
    const d = drag.current;
    if (d) {
      if (Math.abs(px - d.x) + Math.abs(py - d.y) > 5) d.moved = true;
      if (d.moved) {
        setBrush({
          x0: d.x,
          y0: d.y,
          x1: Math.max(g.left, Math.min(g.right, px)),
          y1: Math.max(TOP, Math.min(height - BOTTOM, py)),
        });
        useHover.getState().setHover(null, null);
        return;
      }
    }
    if (!inPlot(px)) {
      useHover.getState().setHover(null, null);
      return;
    }
    const t = stepAt(g, px);
    useHover.getState().setHover(nearest(t, py), t);
  };
  const onDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    const { px, py } = local(e);
    if (e.button !== 0 || !inPlot(px)) return;
    drag.current = { x: px, y: py, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const { px, py } = local(e);
    const st = useAppStore.getState();
    if (d.moved && brush) {
      const t0 = stepAt(g, Math.min(brush.x0, brush.x1));
      const t1 = stepAt(g, Math.max(brush.x0, brush.x1));
      const hi = y.invert(Math.min(brush.y0, brush.y1));
      const lo = y.invert(Math.max(brush.y0, brush.y1));
      const ids: number[] = [];
      for (let h = 0; h < ep.count; h++) {
        if (mask && mask[h] === 0) continue;
        for (let t = t0; t <= t1; t++) {
          const v = valueAt(ep, res, metric, h, t);
          if (v === v && v >= lo && v <= hi) {
            ids.push(h);
            break;
          }
        }
      }
      st.select(ids, e.shiftKey ? 'add' : 'replace');
      setBrush(null);
      return;
    }
    setBrush(null);
    const t = stepAt(g, px);
    const id = nearest(t, py);
    st.setStep(t);
    if (id !== null) st.select([id], e.shiftKey ? 'toggle' : 'replace', id);
  };

  const ticks = y.ticks(metric === 'evidence' ? 5 : 4);
  const stride = bulk ? lineStride(visible) : 1;

  return (
    <div className="relative" style={{ height }}>
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0"
        style={{ width: g.width, height }}
      />
      <svg
        ref={svgRef}
        data-export
        width={g.width}
        height={height}
        viewBox={`0 0 ${g.width} ${height}`}
        fontFamily={CHART_FONT}
        role="img"
        aria-label={`${title} by step`}
        className="absolute inset-0 touch-none select-none"
        style={{ cursor: 'crosshair' }}
        onPointerMove={onMove}
        onPointerDown={onDown}
        onPointerUp={onUp}
        onPointerLeave={() => !drag.current && useHover.getState().setHover(null, null)}
      >
        <text x={g.left} y={14} fontSize={11} fontWeight={600} fill={tokens['--text']}>
          <title>{hint}</title>
          {title}
          {stride > 1 && (
            <tspan fontWeight={400} fill={tokens['--faint']} fontSize={10}>
              {`  1 line in ${stride}`}
            </tspan>
          )}
        </text>
        <defs>
          <clipPath id={clipId}>
            <rect {...plot} />
          </clipPath>
        </defs>
        {ticks.map((v) => (
          <text
            key={v}
            x={g.left - 6}
            y={y(v)}
            dy="0.32em"
            textAnchor="end"
            fontSize={10}
            fill={tokens['--faint']}
          >
            {tickFormat(v)}
          </text>
        ))}
        {stepTicks(g).map((t) => (
          <line
            key={t}
            x1={g.x(t)}
            x2={g.x(t)}
            y1={height - BOTTOM}
            y2={height - BOTTOM + 3}
            stroke={tokens['--border']}
          />
        ))}
        <line
          x1={g.left}
          x2={g.right}
          y1={height - BOTTOM}
          y2={height - BOTTOM}
          stroke={tokens['--border']}
        />
        <g clipPath={`url(#${clipId})`}>
          {res.doneStep >= 0 && (
            <rect
              x={g.x(res.doneStep)}
              width={Math.max(0, g.right - g.x(res.doneStep))}
              y={TOP}
              height={height - TOP - BOTTOM}
              fill={tokens['--row-alt']}
              fillOpacity={0.6}
            />
          )}
          {series.map((s) => (
            <path
              key={`t${s.key}`}
              d={linePath(s.top, g.x, y)}
              fill="none"
              stroke={col.seriesColor(s.key)}
              strokeWidth={colorBy === 'state' ? 1.25 : 1.75}
              strokeLinejoin="round"
            />
          ))}
          {metric !== 'output' && phantom && (
            <path
              d={linePath(metric === 'evidence' ? res.phantomEvidence : res.phantomConf, g.x, y)}
              fill="none"
              stroke={tokens['--muted']}
              strokeWidth={1.25}
              strokeDasharray="2 3"
            >
              <title>Phantom: "none of these"</title>
            </path>
          )}
          {thresholds.map((th) => (
            <g key={th.label} pointerEvents="none">
              <line
                x1={g.left}
                x2={g.right}
                y1={y(th.value)}
                y2={y(th.value)}
                stroke={tokens['--warn']}
                strokeDasharray="5 3"
              />
              <text
                x={g.right - 4}
                y={y(th.value) - 4}
                textAnchor="end"
                fontSize={10}
                fill={tokens['--warn']}
                stroke={tokens['--panel']}
                strokeWidth={3}
                paintOrder="stroke"
              >
                {th.label} {th.value.toFixed(2)}
              </text>
            </g>
          ))}
          {res.doneStep >= 0 && (
            <g pointerEvents="none">
              <line
                x1={g.x(res.doneStep)}
                x2={g.x(res.doneStep)}
                y1={TOP}
                y2={height - BOTTOM}
                stroke={tokens['--text']}
                strokeDasharray="2 2"
              />
              {metric === 'evidence' && (
                <text x={g.x(res.doneStep) + 4} y={TOP + 9} fontSize={10} fill={tokens['--muted']}>
                  done · step {res.doneStep}
                </text>
              )}
            </g>
          )}
          <line
            x1={g.x(step)}
            x2={g.x(step)}
            y1={TOP - 4}
            y2={height - BOTTOM}
            stroke={tokens['--text']}
            strokeWidth={1}
            pointerEvents="none"
          />
          <MarkedLines metric={metric} g={g} y={y} tokens={tokens} />
          <HoverLayer metric={metric} g={g} y={y} height={height} tokens={tokens} />
        </g>
        {brush && (
          <rect
            x={Math.min(brush.x0, brush.x1)}
            y={Math.min(brush.y0, brush.y1)}
            width={Math.abs(brush.x1 - brush.x0)}
            height={Math.abs(brush.y1 - brush.y0)}
            fill={tokens['--select']}
            fillOpacity={0.12}
            stroke={tokens['--select']}
            strokeDasharray="3 2"
            pointerEvents="none"
          />
        )}
      </svg>
    </div>
  );
}
