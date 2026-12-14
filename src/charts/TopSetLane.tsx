import { useRef, type ReactNode } from 'react';
import { useEpisode, useResult } from '../state/derived';
import { useAppStore } from '../state/store';
import { fmtInt } from '../util/format';
import { catColor, CHART_FONT, type ChartTokens } from './colors';
import { stepAt, stepTicks, type Geometry } from './geometry';
import { useZoomPan } from './useZoomPan';

const TOP = 24;
const PLOT = 48;
export const BAR_LANE_HEIGHT = TOP + PLOT + 8;
const BASE = TOP + PLOT;

interface LaneProps {
  g: Geometry;
  tokens: ChartTokens;
}

const barWidth = (g: Geometry) => Math.min(28, Math.max(2, (g.x(1) - g.x(0)) * 0.62));

/** Shared frame of the two bar lanes: title, 0 and max on the left, baseline, cursor. */
function BarLane({
  g,
  tokens,
  title,
  hint,
  max,
  id,
  onPickStep,
  children,
}: LaneProps & {
  title: string;
  hint: string;
  max: number;
  /** Unique within the page (names the clip path). */
  id: string;
  onPickStep?: (t: number, add: boolean) => void;
  children: ReactNode;
}) {
  const step = useAppStore((s) => s.view.step);
  const ref = useRef<SVGSVGElement>(null);
  useZoomPan(ref, g);
  const zoomed = g.t0 > 0 || g.t1 < g.steps;
  const tick = (v: number, y: number) => (
    <text x={g.left - 6} y={y} dy="0.32em" textAnchor="end" fontSize={10} fill={tokens['--faint']}>
      {fmtInt(v)}
    </text>
  );
  return (
    <svg
      ref={ref}
      data-export
      width={g.width}
      height={BAR_LANE_HEIGHT}
      viewBox={`0 0 ${g.width} ${BAR_LANE_HEIGHT}`}
      fontFamily={CHART_FONT}
      role="img"
      aria-label={`${title} by step`}
      className="block select-none"
      style={onPickStep ? { cursor: 'pointer' } : undefined}
      onClick={
        onPickStep &&
        ((e) => {
          const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
          if (px >= g.left - 16 && px <= g.right + 16) onPickStep(stepAt(g, px), e.shiftKey);
        })
      }
    >
      <text x={g.left} y={14} fontSize={11} fontWeight={600} fill={tokens['--text']}>
        <title>{hint}</title>
        {title}
      </text>
      {tick(max, TOP + 1)}
      {tick(0, BASE)}
      <line x1={g.left} x2={g.right} y1={BASE} y2={BASE} stroke={tokens['--border']} />
      <defs>
        <clipPath id={`plot-${id}`}>
          <rect x={g.left - 1} y={0} width={g.right - g.left + 2} height={BAR_LANE_HEIGHT} />
        </clipPath>
      </defs>
      {/* Unzoomed, the first and last bars may stick out half a bar. */}
      <g clipPath={zoomed ? `url(#plot-${id})` : undefined}>
        {children}
        <line x1={g.x(step)} x2={g.x(step)} y1={TOP - 4} y2={BASE} stroke={tokens['--text']} />
      </g>
    </svg>
  );
}

/** How many hypotheses are in the top set at each step, colored by the object they belong to. */
export function TopSetSizeLane({ g, tokens }: LaneProps) {
  const ep = useEpisode();
  const res = useResult();
  const setStep = useAppStore((s) => s.setStep);
  const select = useAppStore((s) => s.select);
  const bw = barWidth(g);
  const max = Math.max(1, ...res.topSize);
  const h = (v: number) => Math.max(2, (v / max) * (PLOT - 1));
  return (
    <BarLane
      g={g}
      tokens={tokens}
      title="Top set size"
      hint="Hypotheses of the most likely object that pass the top set rule. Bar color is the object. Click a step to select its members."
      max={max}
      id="topsize"
      onPickStep={(t, add) => {
        const ids: number[] = [];
        for (let i = 0; i < ep.count; i++) if (res.inTop[i * ep.width + t] === 1) ids.push(i);
        setStep(t);
        if (ids.length > 0) select(ids, add ? 'add' : 'replace');
      }}
    >
      {Array.from(res.topSize).map((v, t) =>
        v === 0 ? null : (
          <rect
            key={t}
            x={g.x(t) - bw / 2}
            width={bw}
            y={BASE - h(v)}
            height={h(v)}
            rx={1}
            fill={catColor(tokens, res.topObject[t])}
          >
            <title>{`step ${t}: ${fmtInt(v)} ${ep.objects[res.topObject[t]] ?? ''}`}</title>
          </rect>
        ),
      )}
    </BarLane>
  );
}

/** Steps in a row that the top set stayed the same, up to N; a cross marks each reset. */
export function CounterLane({ g, tokens }: LaneProps) {
  const res = useResult();
  const n = useAppStore((s) => s.experiment.knobs.settleSteps);
  const overlapThreshold = useAppStore((s) => s.experiment.knobs.overlapThreshold);
  const bw = barWidth(g);
  const h = (c: number) => (Math.min(c, n) / n) * (PLOT - 1);
  return (
    <BarLane
      g={g}
      tokens={tokens}
      title="Persistence counter"
      hint={`Steps in a row that the top set stayed the same (intersection over union with the previous step above ${overlapThreshold.toFixed(2)}). The discount reaches 1 when the counter reaches N = ${n}.`}
      max={n}
      id="counter"
    >
      {Array.from(res.counter).map((c, t) =>
        c === 0 ? null : (
          <rect
            key={t}
            x={g.x(t) - bw / 2}
            width={bw}
            y={BASE - h(c)}
            height={h(c)}
            rx={1}
            fill={tokens['--text']}
            fillOpacity={c >= n ? 0.85 : 0.4}
          >
            <title>{`step ${t}: counter ${Math.min(c, n)} of ${n}`}</title>
          </rect>
        ),
      )}
      {Array.from(res.counter).map((c, t) =>
        t > 0 && c === 0 && res.counter[t - 1] > 0 ? (
          <path
            key={t}
            d={`M${g.x(t) - 3.5} ${BASE - 10}l7 7m0 -7l-7 7`}
            stroke={tokens['--worse']}
            strokeWidth={1.5}
            fill="none"
          >
            <title>
              {`step ${t}: counter reset` +
                (res.overlap[t] === res.overlap[t]
                  ? ` (overlap ${res.overlap[t].toFixed(2)})`
                  : '')}
            </title>
          </path>
        ) : null,
      )}
    </BarLane>
  );
}

/** Step labels under the last lane; every lane shares this axis. */
export function StepAxis({ g, tokens }: LaneProps) {
  return (
    <svg
      data-export
      width={g.width}
      height={18}
      viewBox={`0 0 ${g.width} 18`}
      fontFamily={CHART_FONT}
      aria-hidden="true"
      className="block select-none"
    >
      {stepTicks(g).map((t) => (
        <text key={t} x={g.x(t)} y={11} textAnchor="middle" fontSize={10} fill={tokens['--faint']}>
          {t}
        </text>
      ))}
      <text x={g.left - 6} y={11} textAnchor="end" fontSize={10} fill={tokens['--faint']}>
        step
      </text>
    </svg>
  );
}
