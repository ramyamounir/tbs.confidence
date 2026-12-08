import { memo, useMemo, useState, type ReactNode } from 'react';
import { catVar, STATE_LABEL, STATE_TOKEN } from '../../charts/colors';
import { EVENT_STYLE } from '../../charts/eventStyle';
import { stateAt, valueAt } from '../../engine/summarize';
import type { Episode, Result } from '../../engine/types';
import { useEpisode, useEvents, useMask, useResult } from '../../state/derived';
import { useHover } from '../../state/hover';
import { useAppStore, type RowFilter, type TableTab } from '../../state/store';
import { fmt, fmtInt, hypId } from '../../util/format';
import { PanelTabs, TabPanel } from '../ui/PanelTabs';
import { SegmentedControl } from '../ui/SegmentedControl';

/** In the right column (`data-compact`) the table keeps name, evidence, full, output and state. */
const GRID =
  'grid grid-cols-[minmax(190px,1.6fr)_84px_78px_78px_78px_74px_minmax(130px,1fr)_118px] items-center gap-x-2 group-data-[compact]/table:grid-cols-[minmax(0,1fr)_58px_62px_46px_70px]';
/** Columns the compact table leaves out: alive, top set, discount. */
const WIDE = 'group-data-[compact]/table:hidden';
const PAGE = 100;

function passes(ep: Episode, res: Result, h: number, t: number, f: RowFilter): boolean {
  const i = h * ep.width + t;
  if (f === 'topset') return res.inTop[i] === 1;
  if (f === 'sent') return res.sent[i] === 1;
  if (f === 'deleted') return ep.death[h] >= 0 && t >= ep.death[h];
  return true;
}

/** Output confidence with a bar and the send gate marked on it. */
function OutputCell({ value, tauSend }: { value: number; tauSend: number }) {
  if (value !== value) return <span className="text-faint">–</span>;
  return (
    <span className="flex items-center gap-2">
      <span className="w-[40px] shrink-0 text-right">{fmt(value, 2)}</span>
      <span className={`relative h-[6px] min-w-0 flex-1 rounded-sm bg-row-alt ${WIDE}`}>
        <span
          className={`absolute inset-y-0 left-0 rounded-sm ${value >= tauSend ? 'bg-st-sent' : 'bg-st-alive'}`}
          style={{ width: `${Math.min(100, value * 100)}%` }}
        />
        <span
          className="absolute -inset-y-[2px] w-px bg-warn"
          style={{ left: `${tauSend * 100}%` }}
        />
      </span>
    </span>
  );
}

function StateChip({ state }: { state: keyof typeof STATE_LABEL }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-muted">
      <span
        className="h-2 w-2 rounded-full"
        style={{ background: `var(${STATE_TOKEN[state]})` }}
        aria-hidden="true"
      />
      {state === 'held' ? (
        <>
          <span className={WIDE}>top set, </span>held
        </>
      ) : (
        STATE_LABEL[state]
      )}
    </span>
  );
}

/** One hypothesis. Hovering it highlights its line in every chart; clicking selects it. */
const HypRow = memo(function HypRow({
  h,
  showGroup,
  indent,
}: {
  h: number;
  showGroup: boolean;
  indent: boolean;
}) {
  const ep = useEpisode();
  const res = useResult();
  const t = useAppStore((s) => s.view.step);
  const tauSend = useAppStore((s) => s.experiment.knobs.tauSend);
  const selected = useAppStore((s) => s.selection.includes(h));
  const primary = useAppStore((s) => s.primary === h);
  const select = useAppStore((s) => s.select);
  const hovered = useHover((s) => s.id === h);
  const state = stateAt(ep, res, h, t);
  const e = valueAt(ep, res, 'evidence', h, t);
  const full = valueAt(ep, res, 'full', h, t);
  const out = valueAt(ep, res, 'output', h, t);
  const inTop = res.inTop[h * ep.width + t] === 1;
  return (
    <div
      role="row"
      tabIndex={0}
      aria-selected={selected}
      onClick={(ev) =>
        select([h], ev.shiftKey || ev.metaKey || ev.ctrlKey ? 'toggle' : 'replace', h)
      }
      onKeyDown={(ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          select([h], ev.shiftKey ? 'toggle' : 'replace', h);
        }
      }}
      onMouseEnter={() => useHover.getState().setHover(h, null)}
      onMouseLeave={() => useHover.getState().setHover(null, null)}
      className={`${GRID} min-h-[28px] cursor-pointer border-b border-l-2 border-border px-3 font-mono text-[12px] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${
        selected ? 'border-l-select' : 'border-l-transparent'
      } ${primary ? 'bg-warn-bg' : hovered ? 'bg-accent-bg' : selected ? 'bg-row-alt' : 'hover:bg-row-alt'} ${state === 'deleted' || state === 'unborn' ? 'text-faint' : 'text-text'}`}
    >
      <span className={`flex min-w-0 items-center gap-2 ${indent ? 'pl-5' : ''}`}>
        <span className={selected ? 'font-medium' : ''}>{hypId(h)}</span>
        {showGroup && (
          <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted">
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ background: catVar(ep.objectOf[h]) }}
              aria-hidden="true"
            />
            <span className="truncate">{ep.groups[ep.groupOf[h]].name}</span>
          </span>
        )}
      </span>
      <span className={`text-right text-[11px] text-muted ${WIDE}`}>
        {state === 'deleted'
          ? `deleted @${ep.death[h]}`
          : state === 'unborn'
            ? `born @${ep.birth[h]}`
            : ep.birth[h] > 0
              ? `since ${ep.birth[h]}`
              : 'yes'}
      </span>
      <span className="text-right">{fmt(e, 2)}</span>
      <span className="text-right">{fmt(full, 3)}</span>
      <span className={`text-right ${WIDE}`}>{inTop ? '● in' : e === e ? '–' : ''}</span>
      <span className={`text-right text-muted ${WIDE}`}>
        {e === e ? `×${fmt(res.discount[t], 2)}` : ''}
      </span>
      <OutputCell value={out} tauSend={tauSend} />
      <span>{state !== 'unborn' && <StateChip state={state} />}</span>
    </div>
  );
});

interface Stat {
  total: number;
  alive: number;
  inTop: number;
  sent: number;
  bestE: number;
  bestFull: number;
  bestId: number;
}

function stats(
  ep: Episode,
  res: Result,
  t: number,
  by: 'object' | 'group',
  mask: Uint8Array | null,
): Stat[] {
  const n = by === 'object' ? ep.objects.length : ep.groups.length;
  const cat = by === 'object' ? ep.objectOf : ep.groupOf;
  const out: Stat[] = Array.from({ length: n }, () => ({
    total: 0,
    alive: 0,
    inTop: 0,
    sent: 0,
    bestE: NaN,
    bestFull: NaN,
    bestId: -1,
  }));
  for (let h = 0; h < ep.count; h++) {
    if (mask && mask[h] === 0) continue;
    const s = out[cat[h]];
    s.total++;
    const i = h * ep.width + t;
    const e = ep.evidence[i];
    if (e !== e) continue;
    s.alive++;
    if (res.inTop[i] === 1) s.inTop++;
    if (res.sent[i] === 1) s.sent++;
    if (!(e <= s.bestE)) {
      s.bestE = e;
      s.bestFull = res.full[i];
      s.bestId = h;
    }
  }
  return out;
}

/** Summary row of an object or a group: counts, and the values of its best hypothesis. */
function SummaryRow({
  name,
  sub,
  color,
  s,
  expanded,
  onToggle,
  onSelectAll,
}: {
  name: string;
  sub?: string;
  color: string;
  s: Stat;
  expanded?: boolean;
  onToggle?: () => void;
  onSelectAll: (add: boolean) => void;
}) {
  const res = useResult();
  const t = useAppStore((st) => st.view.step);
  const tauSend = useAppStore((st) => st.experiment.knobs.tauSend);
  const out = s.bestFull * res.discount[t];
  return (
    <div
      className={`${GRID} min-h-[30px] border-b border-l-2 border-border px-3 font-mono text-[12px] ${expanded ? 'border-l-accent bg-row-alt' : 'border-l-transparent hover:bg-row-alt'}`}
    >
      <span className="flex min-w-0 items-center gap-2">
        {onToggle ? (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={expanded}
            aria-label={`${expanded ? 'Collapse' : 'Expand'} ${name}`}
            className="flex h-5 w-4 shrink-0 items-center justify-center text-[10px] text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
          >
            {expanded ? '▾' : '▸'}
          </button>
        ) : (
          <span className="w-4 shrink-0" />
        )}
        <span
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ background: color }}
          aria-hidden="true"
        />
        <button
          type="button"
          onClick={(e) => onSelectAll(e.shiftKey)}
          title="Select all of its hypotheses"
          className={`min-w-0 truncate text-left hover:underline focus-visible:outline-2 focus-visible:outline-accent ${expanded ? 'font-medium text-accent' : 'text-text'}`}
        >
          {name}
        </button>
        {sub && <span className="shrink-0 text-[10px] text-faint">{sub}</span>}
      </span>
      <span className={`text-right ${WIDE}`}>
        {fmtInt(s.alive)}
        <span className="text-faint"> / {fmtInt(s.total)}</span>
      </span>
      <span className="text-right">{fmt(s.bestE, 2)}</span>
      <span className="text-right">{fmt(s.bestFull, 3)}</span>
      <span className={`text-right ${WIDE}`}>{s.inTop > 0 ? fmtInt(s.inTop) : '–'}</span>
      <span className={`text-right text-muted ${WIDE}`}>
        {s.alive > 0 ? `×${fmt(res.discount[t], 2)}` : ''}
      </span>
      <OutputCell value={s.alive > 0 ? out : NaN} tauSend={tauSend} />
      <span className="text-[11px] text-muted">
        {s.sent > 0
          ? `${fmtInt(s.sent)} sent`
          : s.inTop > 0
            ? `${fmtInt(s.inTop)} held`
            : s.alive === 0
              ? 'none alive'
              : ''}
      </span>
    </div>
  );
}

function Header({ first }: { first: string }) {
  const cell = 'text-right';
  return (
    <div
      className={`${GRID} sticky top-0 z-10 h-[32px] border-b border-l-2 border-border border-l-transparent bg-panel px-3 text-[11px] font-semibold tracking-wide whitespace-nowrap text-muted uppercase`}
    >
      <span className="truncate">{first}</span>
      <span className={`${cell} ${WIDE}`}>Alive</span>
      <span className={cell}>Evidence</span>
      <span className={cell}>Full conf</span>
      <span className={`${cell} ${WIDE}`}>Top set</span>
      <span className={`${cell} ${WIDE}`}>Discount</span>
      <span>Output</span>
      <span>State</span>
    </div>
  );
}

/** Up to PAGE rows at a time; "Show more" adds a page. Enough here: rows are sorted best first. */
function HypList({
  ids,
  showGroup,
  indent,
}: {
  ids: number[];
  showGroup: boolean;
  indent: boolean;
}) {
  const [limit, setLimit] = useState(indent ? 25 : PAGE);
  return (
    <>
      {ids.slice(0, limit).map((h) => (
        <HypRow key={h} h={h} showGroup={showGroup} indent={indent} />
      ))}
      {ids.length > limit && (
        <button
          type="button"
          onClick={() => setLimit(limit + PAGE)}
          className={`w-full border-b border-border py-1.5 text-center text-[12px] text-accent hover:bg-row-alt ${indent ? 'pl-5' : ''}`}
        >
          Show {Math.min(PAGE, ids.length - limit)} more of {fmtInt(ids.length - limit)}
        </button>
      )}
      {ids.length === 0 && (
        <p
          className={`border-b border-border px-3 py-2 text-[12px] text-faint ${indent ? 'pl-10' : ''}`}
        >
          No hypotheses match here.
        </p>
      )}
    </>
  );
}

/** Visible hypotheses of one group (or all), optionally limited to a set, best evidence first. */
function useSortedIds(group: number | null, only: Set<number> | null): number[] {
  const ep = useEpisode();
  const res = useResult();
  const mask = useMask();
  const t = useAppStore((s) => s.view.step);
  const filter = useAppStore((s) => s.ui.rowFilter);
  return useMemo(() => {
    const ids: number[] = [];
    for (let h = 0; h < ep.count; h++) {
      if (mask && mask[h] === 0) continue;
      if (group !== null && ep.groupOf[h] !== group) continue;
      if (only && !only.has(h)) continue;
      if (passes(ep, res, h, t, filter)) ids.push(h);
    }
    const key = (h: number) => {
      const e = ep.evidence[h * ep.width + t];
      return e === e ? e : -Infinity;
    };
    return ids.sort((a, b) => key(b) - key(a) || a - b);
  }, [ep, res, mask, t, filter, group, only]);
}

function GroupMembers({ gi }: { gi: number }) {
  const ids = useSortedIds(gi, null);
  return <HypList ids={ids} showGroup={false} indent />;
}

function GroupsTab() {
  const ep = useEpisode();
  const res = useResult();
  const mask = useMask();
  const t = useAppStore((s) => s.view.step);
  const select = useAppStore((s) => s.select);
  const selectGroup = useAppStore((s) => s.selectGroup);
  const primaryGroup = useAppStore((s) =>
    s.primary !== null && s.primary < ep.count ? ep.groupOf[s.primary] : -1,
  );
  const [open, setOpen] = useState<Set<number>>(new Set());
  const st = useMemo(() => stats(ep, res, t, 'group', mask), [ep, res, t, mask]);
  // The group of the inspected hypothesis is always open, so the selected row is visible.
  const isOpen = (gi: number) => open.has(gi) || gi === primaryGroup;
  return (
    <>
      <Header first="Group / hypothesis" />
      {ep.groups.map((g, gi) =>
        st[gi].total === 0 ? null : (
          <div key={g.id}>
            <SummaryRow
              name={g.name}
              sub={g.object}
              color={catVar(ep.groupObject[gi])}
              s={st[gi]}
              expanded={isOpen(gi)}
              onToggle={() => {
                const next = new Set(open);
                if (next.has(gi)) next.delete(gi);
                else next.add(gi);
                setOpen(next);
              }}
              onSelectAll={(add) => {
                selectGroup(g.id);
                const ids: number[] = [];
                for (let h = 0; h < ep.count; h++)
                  if (ep.groupOf[h] === gi && (!mask || mask[h] === 1)) ids.push(h);
                select(ids, add ? 'add' : 'replace');
              }}
            />
            {isOpen(gi) && <GroupMembers gi={gi} />}
          </div>
        ),
      )}
    </>
  );
}

function ObjectsTab() {
  const ep = useEpisode();
  const res = useResult();
  const mask = useMask();
  const t = useAppStore((s) => s.view.step);
  const select = useAppStore((s) => s.select);
  const phantom = useAppStore((s) => s.experiment.knobs.phantomEnabled);
  const st = useMemo(() => stats(ep, res, t, 'object', mask), [ep, res, t, mask]);
  return (
    <>
      <Header first="Object" />
      {ep.objects.map((o, oi) => (
        <SummaryRow
          key={o}
          name={o}
          sub={res.topObject[t] === oi ? 'most likely' : undefined}
          color={catVar(oi)}
          s={st[oi]}
          onSelectAll={(add) => {
            const ids: number[] = [];
            for (let h = 0; h < ep.count; h++)
              if (ep.objectOf[h] === oi && (!mask || mask[h] === 1)) ids.push(h);
            select(ids, add ? 'add' : 'replace');
          }}
        />
      ))}
      {phantom && (
        <div
          className={`${GRID} min-h-[30px] border-b border-l-2 border-border border-l-transparent px-3 font-mono text-[12px] text-muted`}
        >
          <span className="flex items-center gap-2 pl-6">
            <span className="w-3 border-t border-dashed border-muted" aria-hidden="true" />
            none of these (phantom)
          </span>
          <span className={WIDE} />
          <span className="text-right">{fmt(res.phantomEvidence[t], 2)}</span>
          <span className="text-right">{fmt(res.phantomConf[t], 3)}</span>
          <span className={WIDE} />
          <span className={WIDE} />
          <span />
          <span />
        </div>
      )}
    </>
  );
}

function HypothesesTab() {
  const ids = useSortedIds(null, null);
  return (
    <>
      <Header first={`Hypothesis · ${fmtInt(ids.length)} · best first`} />
      <HypList key={ids.length} ids={ids} showGroup indent={false} />
    </>
  );
}

function SelectionTab() {
  const selection = useAppStore((s) => s.selection);
  const set = useMemo(() => new Set(selection), [selection]);
  const ids = useSortedIds(null, set);
  if (set.size === 0) {
    return (
      <p className="px-4 py-6 text-center text-[12px] text-faint">
        Nothing selected. Click a line, drag a box in a chart, or use Quick sets.
      </p>
    );
  }
  return (
    <>
      <Header first={`Selected · ${fmtInt(ids.length)}`} />
      <HypList key={ids.length} ids={ids} showGroup indent={false} />
    </>
  );
}

function EventsTab() {
  const events = useEvents();
  const step = useAppStore((s) => s.view.step);
  const setStep = useAppStore((s) => s.setStep);
  return (
    <ul>
      {events.map((e, i) => (
        <li key={i}>
          <button
            type="button"
            onClick={() => setStep(e.step)}
            className={`flex min-h-[28px] w-full items-center gap-3 border-b border-l-2 border-border px-3 text-left text-[12px] hover:bg-row-alt focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${
              e.step === step ? 'border-l-accent bg-row-alt' : 'border-l-transparent'
            }`}
          >
            <span className="w-[52px] shrink-0 font-mono text-muted">step {e.step}</span>
            <span
              className={`w-4 shrink-0 text-center ${EVENT_STYLE[e.kind].cls}`}
              aria-hidden="true"
            >
              {EVENT_STYLE[e.kind].glyph}
            </span>
            <span className="w-[120px] shrink-0 text-[11px] text-faint">
              {EVENT_STYLE[e.kind].label}
            </span>
            <span className="min-w-0 truncate text-text">{e.text}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const FILTERS: { value: RowFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'topset', label: 'Top set' },
  { value: 'sent', label: 'Sent' },
  { value: 'deleted', label: 'Deleted' },
];

/**
 * Everything at the cursor step as numbers: objects, groups that expand to hypotheses, the
 * selection, events. `compact` is the version docked in the right column: fewer columns, and it
 * fills the height it is given and scrolls inside it.
 */
export function TablePanel({ compact = false }: { compact?: boolean }) {
  const tab = useAppStore((s) => s.ui.tableTab);
  const filter = useAppStore((s) => s.ui.rowFilter);
  const step = useAppStore((s) => s.view.step);
  const nSel = useAppStore((s) => s.selection.length);
  const nEvents = useEvents().length;
  const setUi = useAppStore((s) => s.setUi);
  const tabs: { id: TableTab; label: string }[] = [
    { id: 'objects', label: 'Objects' },
    { id: 'groups', label: 'Groups' },
    { id: 'hypotheses', label: 'Hypotheses' },
    { id: 'selection', label: `Selection · ${fmtInt(nSel)}` },
    { id: 'events', label: `Events · ${nEvents}` },
  ];
  let body: ReactNode;
  if (tab === 'objects') body = <ObjectsTab />;
  else if (tab === 'groups') body = <GroupsTab />;
  else if (tab === 'hypotheses') body = <HypothesesTab />;
  else if (tab === 'selection') body = <SelectionTab />;
  else body = <EventsTab />;
  const rowTabs = tab === 'groups' || tab === 'hypotheses' || tab === 'selection';
  return (
    <div
      data-compact={compact || undefined}
      className={`group/table bg-panel ${compact ? 'flex min-h-0 flex-1 flex-col' : 'rounded-lg border border-border'}`}
    >
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 px-3 pt-2.5">
        <PanelTabs<TableTab>
          tabs={tabs}
          value={tab}
          onChange={(tableTab) => setUi({ tableTab })}
          ariaLabel="Table"
          idPrefix="table"
        />
        <div className="flex items-center gap-2 pb-1.5">
          <span className="font-mono text-[11px] text-faint">
            {compact ? `step ${step}` : `values at step ${step}`}
          </span>
          <SegmentedControl<RowFilter>
            ariaLabel="Which hypotheses to list"
            value={filter}
            onChange={(rowFilter) => setUi({ rowFilter })}
            options={FILTERS}
            dense
            className={rowTabs ? '' : 'pointer-events-none opacity-40'}
          />
        </div>
      </div>
      <TabPanel
        idPrefix="table"
        id={tab}
        className={
          compact ? 'min-h-0 flex-1 overflow-auto' : 'max-h-[420px] min-h-[120px] overflow-auto'
        }
      >
        <div className={tab === 'events' || compact ? '' : 'min-w-[900px]'}>{body}</div>
      </TabPanel>
    </div>
  );
}
