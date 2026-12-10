import { useMemo, type MouseEvent, type ReactNode } from 'react';
import { catVar, STATE_LABEL, STATE_TOKEN } from '../../charts/colors';
import { outcomeLabel } from '../../engine/confidence';
import { discountFor } from '../../engine/discount';
import { stateAt } from '../../engine/summarize';
import type { Episode, Knobs, Result } from '../../engine/types';
import { useEpisode, useResult } from '../../state/derived';
import { useHover } from '../../state/hover';
import { useAppStore } from '../../state/store';
import { fmt, fmtInt, hypId } from '../../util/format';
import { Button } from '../ui/Button';
import { SectionHeading } from '../ui/SectionHeading';

interface RowSpec {
  label: string;
  sub?: string;
  value: ReactNode;
}

function Table({ rows }: { rows: RowSpec[] }) {
  return (
    <div className="overflow-hidden rounded-md border border-border">
      {rows.map((r, i) => (
        <div
          key={r.label}
          className={`grid grid-cols-[124px_1fr] gap-2 px-2.5 py-1.5 font-mono text-[12px] ${i % 2 === 0 ? 'bg-row-alt' : 'bg-panel'}`}
        >
          <span className="text-muted">
            {r.label}
            {r.sub && (
              <span className="block font-sans text-[10px] leading-tight text-faint">{r.sub}</span>
            )}
          </span>
          <span className="min-w-0 break-words text-text">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

/** A 0..1 bar with gate marks. */
function Bar({
  label,
  value,
  color,
  marks = [],
}: {
  label: string;
  value: number;
  color: string;
  marks?: { at: number; label: string }[];
}) {
  return (
    <div className="grid grid-cols-[96px_1fr_40px] items-center gap-2 text-[11px]">
      <span className="text-muted">{label}</span>
      <span className="relative h-[10px] rounded-sm bg-row-alt">
        <span
          className="absolute inset-y-0 left-0 rounded-sm"
          style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, background: color }}
        />
        {marks.map((m) => (
          <span
            key={m.label}
            title={`${m.label} ${fmt(m.at, 2)}`}
            className="absolute -inset-y-[3px] w-px bg-warn"
            style={{ left: `${m.at * 100}%` }}
          />
        ))}
      </span>
      <span className="text-right font-mono text-text">{fmt(value, 2)}</span>
    </div>
  );
}

/** Plain-language reason a hypothesis is or is not sent at this step. */
function explain(
  ep: Episode,
  res: Result,
  k: Knobs,
  h: number,
  t: number,
): { title: string; tone: 'ok' | 'wait' | 'off'; text: string } {
  const state = stateAt(ep, res, h, t);
  const i = h * ep.width + t;
  if (state === 'unborn')
    return {
      title: 'Not born yet',
      tone: 'off',
      text: `This hypothesis is added at step ${ep.birth[h]}.`,
    };
  if (state === 'deleted') {
    return {
      title: 'Deleted',
      tone: 'off',
      text: `Removed at step ${ep.death[h]}: its evidence slope over the last steps fell below the deletion slope.`,
    };
  }
  const full = res.full[i];
  const disc = res.discount[t];
  const out = full * disc;
  if (res.sent[i] === 1) {
    return {
      title: 'Sent',
      tone: 'ok',
      text: `Output ${fmt(out)} = full ${fmt(full)} × discount ${fmt(disc)} is at or above τ_send ${fmt(k.tauSend)}.`,
    };
  }
  if (full < k.tauSend) {
    const best = res.mlh[t];
    const gap = best >= 0 ? ep.evidence[best * ep.width + t] - ep.evidence[i] : NaN;
    return {
      title: 'Why is it not sent?',
      tone: 'wait',
      text: `Full confidence ${fmt(full)} is below τ_send ${fmt(k.tauSend)} even without any discount.${
        gap === gap && gap > 0
          ? ` It is ${fmt(gap)} evidence behind the best hypothesis (${hypId(best)}).`
          : k.baselineEnabled
            ? ' The baseline and the other objects hold the rest of the weight.'
            : ' The other objects hold the rest of the weight.'
      }`,
    };
  }
  let need = -1;
  for (let c = 0; c <= k.settleSteps; c++) {
    if (full * discountFor(k, c) >= k.tauSend) {
      need = c;
      break;
    }
  }
  const c = res.counter[t];
  return {
    title: 'Why is it not sent yet?',
    tone: 'wait',
    text: `Full confidence ${fmt(full)} would pass, but the discount ×${fmt(disc)} (counter ${c} of ${k.settleSteps}) holds output at ${fmt(out)}, ${fmt(k.tauSend - out)} below τ_send. ${
      need > c
        ? `It passes at counter ${need}: ${need - c} more step${need - c === 1 ? '' : 's'} with the same top set.`
        : 'The counter has to rise first.'
    }`,
  };
}

/** Milestones in the life of one hypothesis. */
function lifeEvents(ep: Episode, res: Result, h: number): { step: number; text: string }[] {
  const out: { step: number; text: string }[] = [
    { step: ep.birth[h], text: ep.birth[h] === 0 ? 'Present from the start' : 'Added' },
  ];
  const end = ep.death[h] >= 0 ? ep.death[h] : ep.width;
  let inTop = false;
  let sent = false;
  for (let t = ep.birth[h]; t < end; t++) {
    const i = h * ep.width + t;
    const top = res.inTop[i] === 1;
    const s = res.sent[i] === 1;
    if (top !== inTop)
      out.push({ step: t, text: top ? 'Enters the top set' : 'Leaves the top set' });
    if (s !== sent) out.push({ step: t, text: s ? 'Message sent' : 'Message withdrawn' });
    inTop = top;
    sent = s;
  }
  if (ep.death[h] >= 0) out.push({ step: ep.death[h], text: 'Deleted' });
  return out.slice(0, 14);
}

/** Where the hypothesis sits among the top set (or its group): one tick per member by full confidence. */
function StripPlot({ h }: { h: number }) {
  const ep = useEpisode();
  const res = useResult();
  const t = useAppStore((s) => s.view.step);
  const select = useAppStore((s) => s.select);
  const { ids, title } = useMemo(() => {
    const i = h * ep.width + t;
    const inTop = res.inTop[i] === 1;
    const out: number[] = [];
    for (let j = 0; j < ep.count; j++) {
      const e = ep.evidence[j * ep.width + t];
      if (e !== e) continue;
      if (inTop ? res.inTop[j * ep.width + t] === 1 : ep.groupOf[j] === ep.groupOf[h]) out.push(j);
    }
    return { ids: out, title: inTop ? 'Same top set' : 'Same group' };
  }, [ep, res, h, t]);
  const hovered = useHover((s) => s.id);
  if (ids.length < 2 || !ids.includes(h)) return null;
  const vals = ids.map((j) => ep.evidence[j * ep.width + t]);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const span = hi - lo || 1;
  const w = 308;
  const x = (v: number) => 6 + ((v - lo) / span) * (w - 12);
  const mine = ep.evidence[h * ep.width + t];
  const rank = vals.filter((v) => v > mine).length + 1;
  /** The member whose tick is closest to the pointer: the whole strip is the click target. */
  const nearest = (e: MouseEvent<SVGSVGElement>): number => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * w;
    let best = ids[0];
    let dist = Infinity;
    ids.forEach((j, n) => {
      const d = Math.abs(x(vals[n]) - px);
      if (d < dist) {
        dist = d;
        best = j;
      }
    });
    return best;
  };
  return (
    <div>
      <SectionHeading as="h3" aside={`${fmtInt(ids.length)} members`} className="mb-1.5">
        {title}
      </SectionHeading>
      <svg
        width="100%"
        viewBox={`0 0 ${w} 40`}
        role="img"
        aria-label={`Evidence of the ${ids.length} members`}
        className="cursor-pointer font-mono"
        onMouseMove={(e) => useHover.getState().setHover(nearest(e), null)}
        onMouseLeave={() => useHover.getState().setHover(null, null)}
        onClick={(e) => {
          const j = nearest(e);
          select([j], 'replace', j);
        }}
      >
        <line x1={6} x2={w - 6} y1={20} y2={20} stroke="var(--border)" />
        {ids
          .slice(0, 600)
          .map((j) =>
            j === h ? null : (
              <line
                key={j}
                x1={x(ep.evidence[j * ep.width + t])}
                x2={x(ep.evidence[j * ep.width + t])}
                y1={12}
                y2={28}
                stroke="var(--muted)"
                strokeOpacity={0.45}
              />
            ),
          )}
        {hovered !== null && hovered !== h && ids.includes(hovered) && (
          <line
            x1={x(ep.evidence[hovered * ep.width + t])}
            x2={x(ep.evidence[hovered * ep.width + t])}
            y1={9}
            y2={31}
            stroke="var(--accent)"
            strokeWidth={2}
          />
        )}
        <line x1={x(mine)} x2={x(mine)} y1={7} y2={33} stroke="var(--select)" strokeWidth={2.5} />
        <text x={6} y={39} fontSize={9} fill="var(--faint)">
          {fmt(lo, 2)}
        </text>
        <text x={w - 6} y={39} fontSize={9} textAnchor="end" fill="var(--faint)">
          {fmt(hi, 2)} evidence
        </text>
      </svg>
      <p className="mt-1.5 text-[11px] text-faint">
        Rank {rank} of {fmtInt(ids.length)}; the set spans {fmt(span, 2)} evidence. Click near a
        tick to inspect that member.
      </p>
    </div>
  );
}

function HypothesisView({ h }: { h: number }) {
  const ep = useEpisode();
  const res = useResult();
  const k = useAppStore((s) => s.experiment.knobs);
  const t = useAppStore((s) => s.view.step);
  const selection = useAppStore((s) => s.selection);
  const select = useAppStore((s) => s.select);
  const setStep = useAppStore((s) => s.setStep);
  const setUi = useAppStore((s) => s.setUi);
  const i = h * ep.width + t;
  const state = stateAt(ep, res, h, t);
  const live = state !== 'unborn' && state !== 'deleted';
  const e = ep.evidence[i];
  const full = res.full[i];
  const disc = res.discount[t];
  const out = full * disc;
  const g = ep.groups[ep.groupOf[h]];
  const why = explain(ep, res, k, h, t);
  const totalLog = live ? e / k.d - Math.log2(full) : NaN;
  const parts = ep.objects
    .map((o, oi) => ({ o, v: res.objectBest[oi * ep.width + t] }))
    .filter((p) => p.v === p.v)
    .map((p) => `${p.o} ${fmt(p.v, 1)}`)
    .concat(k.baselineEnabled ? [`baseline ${fmt(res.baselineEvidence[t], 1)}`] : []);
  const at = selection.indexOf(h);
  const step = (d: number) => {
    const next = selection[(at + d + selection.length) % selection.length];
    select(selection, 'replace', next);
  };
  const rows: RowSpec[] = live
    ? [
        { label: 'Evidence E', value: fmt(e, 2) },
        { label: 'Weight', sub: '2^(E / d)', value: `2^${fmt(e / k.d, 2)}` },
        {
          label: 'Total',
          sub: k.baselineEnabled ? 'best of each object + baseline' : 'best of each object',
          value: (
            <>
              2^{fmt(totalLog, 2)}{' '}
              <span className="block text-[10px] text-faint">{parts.join(' · ')}</span>
            </>
          ),
        },
        { label: 'Full confidence', sub: 'weight ÷ total', value: fmt(full, 3) },
        {
          label: 'Top set',
          sub:
            k.topRule === 'tau' ? `full ≥ τ_top ${fmt(k.tauTop)}` : `within ${k.xPercent}% of max`,
          value:
            res.inTop[i] === 1
              ? `in · ${fmtInt(res.topSize[t])} members`
              : ep.objectOf[h] !== res.topObject[t]
                ? 'out · not the most likely object'
                : 'out · below the cut',
        },
        {
          label: 'Counter',
          sub: 'steps unchanged',
          value: `${res.counter[t]} of ${k.settleSteps}`,
        },
        { label: 'Discount', sub: k.discountEnabled ? k.curve : 'off', value: `×${fmt(disc, 2)}` },
        {
          label: 'Output confidence',
          sub: 'full × discount',
          value: <span className="font-medium">{fmt(out, 3)}</span>,
        },
      ]
    : [];
  const tone =
    why.tone === 'ok' ? 'bg-better-bg' : why.tone === 'wait' ? 'bg-warn-bg' : 'bg-row-alt';
  return (
    <>
      <div className="shrink-0 border-b border-border px-5 py-4">
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-muted">
            Hypothesis
            {selection.length > 1 ? ` ${at + 1} of ${fmtInt(selection.length)} selected` : ''}
          </span>
          <span className="flex gap-1">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setUi({ modal: 'equations' })}
              title="The equations, with the numbers of this hypothesis at this step"
            >
              Equations
            </Button>
            {selection.length > 1 && (
              <>
                <Button
                  size="sm"
                  onClick={() => step(-1)}
                  aria-label="Previous selected hypothesis"
                  className="w-7 px-0"
                >
                  ‹
                </Button>
                <Button
                  size="sm"
                  onClick={() => step(1)}
                  aria-label="Next selected hypothesis"
                  className="w-7 px-0"
                >
                  ›
                </Button>
              </>
            )}
          </span>
        </div>
        <div className="mt-0.5 flex items-baseline gap-2">
          <span className="font-mono text-[22px] leading-tight font-medium text-text">
            {hypId(h)}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[11px] text-muted">
            <span
              className="h-2 w-2 rounded-full"
              style={{ background: `var(${STATE_TOKEN[state]})` }}
              aria-hidden="true"
            />
            {STATE_LABEL[state]}
          </span>
        </div>
        <div className="mt-1 flex items-center gap-1.5 font-mono text-[12px] text-muted">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ background: catVar(ep.objectOf[h]) }}
            aria-hidden="true"
          />
          <span className="min-w-0 truncate">
            {g.name} · {g.object} · step {t}
          </span>
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
        <div className={`rounded-md px-3 py-2.5 ${tone}`}>
          <div className="text-[12px] font-semibold text-text">{why.title}</div>
          <p className="mt-0.5 text-[12px] leading-snug text-text">{why.text}</p>
        </div>
        {live && (
          <>
            <Table rows={rows} />
            <div className="space-y-1.5">
              <SectionHeading as="h3" className="mb-1.5">
                From weight to output
              </SectionHeading>
              <Bar
                label="Full confidence"
                value={full}
                color="var(--st-held)"
                marks={k.topRule === 'tau' ? [{ at: k.tauTop, label: 'τ_top' }] : []}
              />
              <Bar label="× discount" value={disc} color="var(--muted)" />
              <Bar
                label="= Output"
                value={out}
                color={out >= k.tauSend ? 'var(--st-sent)' : 'var(--st-alive)'}
                marks={[
                  { at: k.tauSend, label: 'τ_send' },
                  { at: k.tauDone, label: 'τ_done' },
                ]}
              />
            </div>
            <StripPlot h={h} />
          </>
        )}
        <div>
          <SectionHeading as="h3" className="mb-1.5">
            Its history
          </SectionHeading>
          <ul className="space-y-0.5">
            {lifeEvents(ep, res, h).map((ev, n) => (
              <li key={n}>
                <button
                  type="button"
                  onClick={() => setStep(ev.step)}
                  className={`flex w-full gap-3 rounded px-1 py-0.5 text-left text-[12px] hover:bg-row-alt ${ev.step === t ? 'bg-row-alt' : ''}`}
                >
                  <span className="w-[52px] shrink-0 font-mono text-muted">step {ev.step}</span>
                  <span className="text-text">{ev.text}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}

/** Nothing selected: the state of the whole LM at the cursor step. */
function EpisodeView() {
  const ep = useEpisode();
  const res = useResult();
  const k = useAppStore((s) => s.experiment.knobs);
  const t = useAppStore((s) => s.view.step);
  const select = useAppStore((s) => s.select);
  const top = res.topObject[t];
  return (
    <>
      <div className="shrink-0 border-b border-border px-5 py-4">
        <span className="text-[11px] text-muted">Learning module at</span>
        <div className="mt-0.5 font-mono text-[22px] leading-tight font-medium text-text">
          step {t}
        </div>
        <div className="mt-1 text-[12px] text-muted">{outcomeLabel(res.outcome)}</div>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
        <div className="space-y-1.5">
          <SectionHeading as="h3" className="mb-1.5">
            Share of the total weight
          </SectionHeading>
          {ep.objects.map((o, oi) => (
            <Bar
              key={o}
              label={o}
              value={res.objectConf[oi * ep.width + t]}
              color={catVar(oi)}
              marks={k.topRule === 'tau' ? [{ at: k.tauTop, label: 'τ_top' }] : []}
            />
          ))}
          {k.baselineEnabled && (
            <Bar label="baseline" value={res.baselineConf[t]} color="var(--faint)" />
          )}
          <p className="text-[11px] text-faint">
            Each object counts once, with its best hypothesis. Shares add up to 1.
          </p>
        </div>
        <Table
          rows={[
            { label: 'Alive', value: `${fmtInt(ep.alive[t])} of ${fmtInt(ep.count)}` },
            { label: 'Most likely object', value: top >= 0 ? ep.objects[top] : '–' },
            {
              label: 'Top set',
              value: res.topSize[t] > 0 ? `${fmtInt(res.topSize[t])} hypotheses` : 'empty',
            },
            {
              label: 'Overlap',
              sub: 'with the previous step',
              value: res.overlap[t] === res.overlap[t] ? fmt(res.overlap[t], 2) : '–',
            },
            { label: 'Counter', value: `${res.counter[t]} of ${k.settleSteps}` },
            { label: 'Discount', value: `×${fmt(res.discount[t], 2)}` },
            { label: 'Best output', value: fmt(res.bestOutput[t], 3) },
            {
              label: 'Sent',
              sub: `output ≥ τ_send ${fmt(k.tauSend)}`,
              value: fmtInt(res.sentCount[t]),
            },
          ]}
        />
        <p className="text-[12px] leading-snug text-muted">
          Click a line or a table row to inspect one hypothesis. Drag a box in a chart to select
          many.
        </p>
        {res.mlh[t] >= 0 && (
          <Button size="sm" onClick={() => select([res.mlh[t]], 'replace', res.mlh[t])}>
            Inspect the most likely hypothesis {hypId(res.mlh[t])}
          </Button>
        )}
      </div>
    </>
  );
}

/** 348 px right panel: every number behind one hypothesis at the cursor step. */
/**
 * `docked`: the top of the right column, above the table. It is as tall as its content, or
 * `height` px once the divider was dragged, and scrolls when that is less than the content.
 * Not docked, it is its own 348 px column.
 */
export function Inspector({
  docked = false,
  height = null,
}: {
  docked?: boolean;
  height?: number | null;
}) {
  const ep = useEpisode();
  const primary = useAppStore((s) => s.primary);
  const open = useAppStore((s) => s.ui.inspectorOpen);
  const select = useAppStore((s) => s.select);
  const clear = useAppStore((s) => s.clearSelection);
  const selectGroup = useAppStore((s) => s.selectGroup);
  if (!open) return null;
  const h = primary !== null && primary < ep.count ? primary : null;
  return (
    <aside
      aria-label="Inspector"
      className={
        docked
          ? 'flex min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-panel'
          : 'flex w-[348px] shrink-0 flex-col border-l border-border bg-panel max-[1300px]:hidden'
      }
      style={
        docked ? (height === null ? { flex: '0 1 auto' } : { flex: 'none', height }) : undefined
      }
    >
      {h === null ? <EpisodeView /> : <HypothesisView h={h} />}
      {h !== null && (
        <div className="flex shrink-0 flex-wrap gap-2 border-t border-border px-5 py-3">
          <Button
            size="sm"
            onClick={() => {
              const gi = ep.groupOf[h];
              selectGroup(ep.groups[gi].id);
              const ids: number[] = [];
              for (let j = 0; j < ep.count; j++) if (ep.groupOf[j] === gi) ids.push(j);
              select(ids, 'replace', h);
            }}
          >
            Select its group
          </Button>
          <Button size="sm" variant="ghost" onClick={clear}>
            Clear
          </Button>
        </div>
      )}
    </aside>
  );
}
