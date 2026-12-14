import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useEpisode } from '../state/derived';
import { useAppStore } from '../state/store';
import { useZoom } from '../state/zoom';
import { geometry } from './geometry';
import { Timeline } from './Timeline';
import { CounterLane, StepAxis, TopSetSizeLane } from './TopSetLane';
import { useChartSize } from './useChartSize';
import { useTokens } from './useTokens';
import { ValueLane } from './ValueLane';

function Box({ children }: { children: ReactNode }) {
  return <div className="overflow-hidden rounded-lg border border-border bg-panel">{children}</div>;
}

/**
 * Height left over in the scrolling column (`<main>`) below the chart stack, so the charts can
 * grow to use it. 0 when the stack already fills or overflows the column.
 */
function useSpareHeight(ref: { current: HTMLDivElement | null }, on: boolean): number {
  const [extra, setExtra] = useState(0);
  const applied = useRef(0);
  useLayoutEffect(() => {
    const root = ref.current;
    const main = root?.closest('main');
    if (!on || !root || !main) {
      applied.current = 0;
      setExtra(0);
      return;
    }
    const measure = () => {
      const top = root.getBoundingClientRect().top - main.getBoundingClientRect().top;
      const padding = parseFloat(getComputedStyle(main).paddingBottom) || 0;
      const room = main.clientHeight - (top + main.scrollTop) - padding;
      const natural = root.offsetHeight - applied.current;
      // 2 px short, so rounding never leaves the column one pixel scrollable.
      const next = Math.max(0, Math.floor(room - natural) - 2);
      if (next !== applied.current) {
        applied.current = next;
        setExtra(next);
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(main);
    ro.observe(root);
    if (root.previousElementSibling) ro.observe(root.previousElementSibling);
    return () => ro.disconnect();
  }, [ref, on]);
  return extra;
}

/**
 * The pipeline top to bottom, one box per figure on a shared step axis: evidence -> full
 * confidence -> top set size -> persistence counter -> output confidence. Hover, selection and the
 * cursor step are shared, and so is the zoomed step range.
 */
export function ChartStack({ fill = false }: { fill?: boolean }) {
  const [ref, width] = useChartSize<HTMLDivElement>();
  const extra = useSpareHeight(ref, fill && width > 0);
  // The three line charts share the spare height in proportion to their normal heights.
  const tall = (base: number) => base + Math.floor((extra * base) / (200 + 140 + 140));
  const tokens = useTokens();
  const steps = useEpisode().steps;
  const k = useAppStore((s) => s.experiment.knobs);
  // Each box has a 1 px border on both sides.
  const inner = Math.max(0, width - 2);
  const xView = useZoom((z) => z.x);
  const g = useMemo(() => geometry(inner, steps, xView), [inner, steps, xView]);
  /** The scrubber always spans the whole episode. */
  const gFull = useMemo(() => geometry(inner, steps), [inner, steps]);
  const baseId = useAppStore((s) => s.base.id);
  useEffect(() => useZoom.getState().reset(), [steps, baseId]);
  return (
    <div ref={ref} data-chart-root className="flex flex-col gap-2">
      {width > 0 && (
        <>
          <Box>
            <ValueLane
              metric="evidence"
              title="Evidence"
              hint="Best hypothesis of each object. Dotted: the baseline, E0 + r0 per step."
              height={tall(200)}
              g={g}
              tokens={tokens}
            />
          </Box>
          <Box>
            <ValueLane
              metric="full"
              title="Full confidence"
              hint="Weight of a hypothesis divided by the total (best weight of each object plus the baseline). Stays inside the LM and picks the top set."
              height={tall(140)}
              g={g}
              tokens={tokens}
              thresholds={k.topRule === 'tau' ? [{ value: k.tauTop, label: 'τ_top' }] : []}
            />
          </Box>
          <Box>
            <TopSetSizeLane g={g} tokens={tokens} />
          </Box>
          <Box>
            <CounterLane g={g} tokens={tokens} />
          </Box>
          <Box>
            <ValueLane
              metric="output"
              title="Output confidence"
              hint="Full confidence times the discount. This is what other LMs and the recognition strategy read."
              height={tall(140)}
              g={g}
              tokens={tokens}
              thresholds={
                Math.abs(k.tauSend - k.tauDone) < 1e-9
                  ? [{ value: k.tauSend, label: 'τ_send = τ_done' }]
                  : [
                      { value: k.tauSend, label: 'τ_send' },
                      { value: k.tauDone, label: 'τ_done' },
                    ]
              }
            />
            <StepAxis g={g} tokens={tokens} />
          </Box>
          <Box>
            <Timeline g={gFull} />
          </Box>
        </>
      )}
    </div>
  );
}
