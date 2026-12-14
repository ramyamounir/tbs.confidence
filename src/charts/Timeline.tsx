import { useEffect, useRef } from 'react';
import type { SimEvent } from '../engine/types';
import { EVENT_STYLE } from './eventStyle';
import { useEvents } from '../state/derived';
import { runSteps } from '../state/run';
import { useAppStore } from '../state/store';
import { isZoomed, useZoom } from '../state/zoom';
import { stepAt, type Geometry } from './geometry';

/** Events that deserve a mark on the scrubber (small deletions and births would be noise). */
function marked(e: SimEvent): boolean {
  if (e.kind === 'born') return false;
  if (e.kind === 'deletion')
    return /\((\d+)%/.test(e.text) && Number(/\((\d+)%/.exec(e.text)![1]) >= 20;
  return true;
}

const btn =
  'flex h-7 w-7 items-center justify-center rounded-md border border-border bg-panel text-[11px] text-text hover:bg-row-alt disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-accent';

/**
 * Step scrubber over the whole episode, with a mark for every notable event. When the charts are
 * zoomed, the visible step range is highlighted on the track.
 */
export function Timeline({ g }: { g: Geometry }) {
  const events = useEvents();
  const step = useAppStore((s) => s.view.step);
  const playing = useAppStore((s) => s.ui.playing);
  const setStep = useAppStore((s) => s.setStep);
  const setUi = useAppStore((s) => s.setUi);
  const track = useRef<HTMLDivElement>(null);
  const xView = useZoom((z) => z.x);
  const zoomed = useZoom(isZoomed);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      const s = useAppStore.getState();
      if (s.view.step >= runSteps(s.experiment)) s.setUi({ playing: false });
      else s.setStep(s.view.step + 1);
    }, 450);
    return () => clearInterval(id);
  }, [playing]);

  const scrub = (clientX: number) => {
    const r = track.current?.getBoundingClientRect();
    if (r) setStep(stepAt(g, clientX - r.left));
  };
  const here = events.filter((e) => e.step === step);
  const marks = events.filter(marked);
  const play = () => {
    if (!playing && step >= g.steps) setStep(0);
    setUi({ playing: !playing });
  };
  return (
    <div className="bg-panel">
      <div
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label="Cursor step"
        aria-valuemin={0}
        aria-valuemax={g.steps}
        aria-valuenow={step}
        className="relative h-[34px] cursor-ew-resize touch-none select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
        style={{ width: g.width }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          scrub(e.clientX);
        }}
        onPointerMove={(e) => e.buttons === 1 && scrub(e.clientX)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') setStep(step - 1);
          else if (e.key === 'ArrowRight') setStep(step + 1);
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <div
          className="absolute top-[24px] h-[3px] rounded bg-border"
          style={{ left: g.left, width: g.right - g.left }}
        />
        {xView && (
          <div
            className="absolute top-[22px] h-[7px] rounded border border-accent bg-accent-bg"
            style={{ left: g.x(xView[0]), width: g.x(xView[1]) - g.x(xView[0]) }}
            title={`Charts show steps ${xView[0].toFixed(1)} to ${xView[1].toFixed(1)}`}
          />
        )}
        {marks.map((e, i) => {
          const st = EVENT_STYLE[e.kind];
          const same = marks.slice(0, i).filter((m) => m.step === e.step).length;
          return (
            <span
              key={i}
              title={`Step ${e.step}: ${e.text}`}
              className={`absolute top-[3px] -translate-x-1/2 text-[11px] leading-none ${st.cls}`}
              style={{ left: g.x(e.step) + same * 9 }}
            >
              {st.glyph}
            </span>
          );
        })}
        <div
          className="absolute top-[17px] h-[16px] w-[16px] -translate-x-1/2 rounded-full border-2 border-panel bg-text shadow"
          style={{ left: g.x(step) }}
        />
      </div>
      <div className="flex min-h-[40px] items-center gap-2 px-3 py-1.5">
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            className={btn}
            onClick={() => setStep(0)}
            aria-label="First step"
            title="First step (Home)"
          >
            ⏮
          </button>
          <button
            type="button"
            className={btn}
            onClick={() => setStep(step - 1)}
            disabled={step <= 0}
            aria-label="Previous step"
            title="Previous step (←)"
          >
            ◀
          </button>
          <button
            type="button"
            className={`${btn} ${playing ? 'border-accent bg-accent-bg text-accent' : ''}`}
            onClick={play}
            aria-pressed={playing}
            aria-label={playing ? 'Pause' : 'Play'}
            title="Play / pause (Space)"
          >
            {playing ? '❚❚' : '▶'}
          </button>
          <button
            type="button"
            className={btn}
            onClick={() => setStep(step + 1)}
            disabled={step >= g.steps}
            aria-label="Next step"
            title="Next step (→)"
          >
            ▶▏
          </button>
        </div>
        <span className="shrink-0 font-mono text-[12px] font-medium text-text">
          step {step}
          <span className="font-normal text-faint"> / {g.steps}</span>
        </span>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-muted">
          {here.length === 0 ? (
            <span className="text-faint">Nothing notable at this step.</span>
          ) : (
            here.map((e, i) => (
              <span key={i} className="min-w-0 truncate">
                <span className={EVENT_STYLE[e.kind].cls} aria-hidden="true">
                  {EVENT_STYLE[e.kind].glyph}
                </span>{' '}
                {e.text}
              </span>
            ))
          )}
        </div>
        {zoomed && (
          <button
            type="button"
            onClick={() => useZoom.getState().reset()}
            title="Show the whole episode and the full value range (0)"
            className="h-7 shrink-0 rounded-md border border-accent bg-accent-bg px-2.5 text-[12px] font-medium text-accent hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent"
          >
            Reset zoom
          </button>
        )}
      </div>
    </div>
  );
}
