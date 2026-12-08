import { useEffect, useMemo } from 'react';
import { catVar, STATE_TOKEN } from '../charts/colors';
import { parseQuery, runQuery } from '../engine/query';
import { stateAt } from '../engine/summarize';
import { countMask, useEpisode, useMask, useQuery, useResult } from '../state/derived';
import { QUICK_SETS } from '../state/quickSets';
import { objectsShown, quoted } from '../state/rules';
import { useAppStore, type ColorBy, type Show } from '../state/store';
import { fmtInt } from '../util/format';
import { Button } from './ui/Button';
import { DropMenu } from './ui/DropMenu';
import { SegmentedControl } from './ui/SegmentedControl';
import { Select } from './ui/Select';
import { TextInput } from './ui/TextInput';

const label = 'shrink-0 text-[11px] font-semibold tracking-wide text-muted uppercase';

const row = 'flex flex-wrap items-center gap-x-3 gap-y-1.5';

/** Which hypotheses are drawn, then one chip per object to switch it on and off. */
function ShowRow() {
  const ep = useEpisode();
  const view = useAppStore((s) => s.view);
  const nSel = useAppStore((s) => s.selection.length);
  const setView = useAppStore((s) => s.setView);
  return (
    <div className={`${row}`}>
      <span className={label}>Show</span>
      <SegmentedControl<Show>
        ariaLabel="Which hypotheses to show"
        value={view.show}
        onChange={(show) => setView({ show })}
        dense
        options={[
          {
            value: 'top',
            label: 'Top per object',
            title: 'One line per object: its best hypothesis at each step',
          },
          { value: 'object', label: 'One object', title: 'Every hypothesis of one object' },
          {
            value: 'all',
            label: `All ${fmtInt(ep.count)}`,
            title: 'Every hypothesis of every object',
          },
          {
            value: 'selection',
            label: `Selection · ${fmtInt(nSel)}`,
            disabled: nSel === 0,
            title: 'Only the selected hypotheses',
          },
        ]}
      />
      {view.show === 'object' && (
        <Select
          aria-label="Object"
          mono
          value={view.object}
          onChange={(object) => setView({ object })}
          options={ep.objects.map((o) => ({ value: o, label: o }))}
          className="h-7 text-[12px]"
        />
      )}
      <ObjectChips />
      <ShowRule />
    </div>
  );
}

const RULE_HELP =
  'Terms are combined with AND and read at the cursor step.\nobject:mug  group:similar  state:alive|held|sent|deleted\nobject:"mug"  group:"mug similar poses" (exact name)\ntopset  entered  left  sent  alive  deleted\nev>10  full>=0.5  out<0.3  born>5  died=9  #17  #3,17,40\nPrefix a term with - to exclude.';

/** The Show rule: what One object, the object chips and Show: Selection set, and anything typed on top. */
function ShowRule() {
  const ep = useEpisode();
  const mask = useMask();
  const query = useQuery();
  const text = useAppStore((s) => s.view.query);
  const setView = useAppStore((s) => s.setView);
  return (
    <div className="ml-auto flex min-w-0 items-center gap-2">
      <span
        className={`shrink-0 font-mono text-[11px] ${query.error ? 'text-danger' : 'text-faint'}`}
      >
        {query.error ?? `${fmtInt(countMask(mask, ep.count))} of ${fmtInt(ep.count)}`}
      </span>
      <TextInput
        mono
        value={text}
        onChange={(query) => setView({ query })}
        placeholder="everything · e.g. full>0.1"
        aria-label="Show rule: which hypotheses are drawn"
        invalid={query.error !== null}
        title={`Which hypotheses are drawn. Also: selected\n${RULE_HELP}`}
        className="h-7 w-[240px] min-w-0 text-[12px]"
      />
    </div>
  );
}

/** What colour means, then the legend of that colour mode. */
function ColorRow() {
  const color = useAppStore((s) => s.view.color);
  const setView = useAppStore((s) => s.setView);
  return (
    <div className={`${row}`}>
      <span className={label}>Color</span>
      <SegmentedControl<ColorBy>
        ariaLabel="What colour means"
        value={color}
        onChange={(color) => setView({ color })}
        dense
        options={[
          { value: 'object', label: 'Object' },
          { value: 'group', label: 'Group' },
          { value: 'state', label: 'State', title: 'alive / in the top set but held / sent' },
        ]}
      />
      <ColorLegend />
    </div>
  );
}

const chip =
  'flex h-6 shrink-0 items-center gap-1.5 rounded-full border px-2 font-mono text-[11px] focus-visible:outline-2 focus-visible:outline-accent';

function ObjectChips() {
  const ep = useEpisode();
  const view = useAppStore((s) => s.view);
  const toggleObject = useAppStore((s) => s.toggleObject);
  const t = view.step;
  const shown = objectsShown(view.query, ep.objects);
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
      {ep.objects.map((o, i) => {
        const off = !shown[i];
        return (
          <button
            key={o}
            type="button"
            onClick={() => toggleObject(o)}
            aria-pressed={!off}
            title={off ? `Show ${o}` : `Hide ${o}`}
            className={`${chip} ${off ? 'border-border text-faint line-through' : 'border-border bg-panel text-text hover:bg-row-alt'}`}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ background: off ? 'var(--border)' : catVar(i) }}
              aria-hidden="true"
            />
            {o}
            <span className="text-faint">{fmtInt(ep.aliveByObject[i * ep.width + t])}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Group or state legend; clicking an entry selects those hypotheses. */
function ColorLegend() {
  const ep = useEpisode();
  const res = useResult();
  const view = useAppStore((s) => s.view);
  const select = useAppStore((s) => s.select);
  const selectGroup = useAppStore((s) => s.selectGroup);
  const t = view.step;
  const states = useMemo(() => {
    const n = { alive: 0, held: 0, sent: 0, deleted: 0 };
    for (let h = 0; h < ep.count; h++) {
      const s = stateAt(ep, res, h, t);
      if (s !== 'unborn') n[s]++;
    }
    return n;
  }, [ep, res, t]);
  const setSelectRule = useAppStore((s) => s.setSelectRule);
  /** A click selects by rule, so the Select box says what was picked; Shift adds by hand. */
  const pick = (rule: string, test: (h: number) => boolean, add: boolean) => {
    if (!add) return setSelectRule(rule);
    const ids: number[] = [];
    for (let h = 0; h < ep.count; h++) if (test(h)) ids.push(h);
    select(ids, 'add');
  };
  if (view.color === 'object') return null;
  return (
    <div className="flex max-h-[84px] min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-0.5 overflow-y-auto">
      {view.color === 'group' &&
        ep.groups.map((g, gi) =>
          view.show === 'object' && g.object !== view.object ? null : (
            <button
              key={g.id}
              type="button"
              onClick={(e) => {
                selectGroup(g.id);
                pick(`group:${quoted(g.name)}`, (h) => ep.groupOf[h] === gi, e.shiftKey);
              }}
              title="Select this group's hypotheses"
              className={`${chip} border-transparent text-muted hover:bg-row-alt`}
            >
              <span
                className="h-[3px] w-3 rounded"
                style={{ background: catVar(gi) }}
                aria-hidden="true"
              />
              {g.name}
            </button>
          ),
        )}
      {view.color === 'state' &&
        (['alive', 'held', 'sent', 'deleted'] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={(e) => pick(`state:${s}`, (h) => stateAt(ep, res, h, t) === s, e.shiftKey)}
            title={`Select the hypotheses that are ${s} at step ${t}`}
            className={`${chip} border-transparent text-muted hover:bg-row-alt`}
          >
            <span
              className="h-[3px] w-3 rounded"
              style={{ background: `var(${STATE_TOKEN[s]})` }}
              aria-hidden="true"
            />
            {s === 'held' ? 'in top set, held' : s}
            <span className="text-faint">{fmtInt(states[s])}</span>
          </button>
        ))}
    </div>
  );
}

/** The Select rule on the first line; quick sets and what to do with the selection on the second. */
function Picking() {
  const ep = useEpisode();
  const res = useResult();
  const text = useAppStore((s) => s.view.selectRule);
  const step = useAppStore((s) => s.view.step);
  const selection = useAppStore((s) => s.selection);
  const select = useAppStore((s) => s.select);
  const setSelectRule = useAppStore((s) => s.setSelectRule);
  const applySelectRule = useAppStore((s) => s.applySelectRule);
  const clearSelection = useAppStore((s) => s.clearSelection);
  const toast = useAppStore((s) => s.toast);
  const rule = useMemo(() => parseQuery(text, ep, res), [text, ep, res]);
  // While the box has a rule, the selection follows it: through steps, knobs and new data.
  useEffect(() => {
    if (rule.test) applySelectRule(runQuery(rule, ep, step));
  }, [rule, ep, step, applySelectRule]);
  const byHand = text === '' && selection.length > 0;
  return (
    <>
      <div className="flex min-w-0 items-center gap-2">
        <span className={label}>Select</span>
        <TextInput
          mono
          value={text}
          onChange={setSelectRule}
          placeholder={
            byHand ? `${fmtInt(selection.length)} picked by hand` : 'e.g. group:similar state:sent'
          }
          aria-label="Select rule: which hypotheses are selected"
          invalid={rule.error !== null}
          title={`Which hypotheses are selected.\n${RULE_HELP}`}
          className="h-7 min-w-0 flex-1 text-[12px]"
        />
        {rule.error && (
          <span className="shrink-0 font-mono text-[11px] text-danger">{rule.error}</span>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1.5">
        <DropMenu
          label="Quick sets ▾"
          size="sm"
          align="right"
          items={QUICK_SETS.map((q) => ({
            key: q.key,
            label: q.label,
            description: q.description,
            onSelect: () => {
              const ids = q.ids(ep, res, step);
              if (ids.length === 0) toast(`${q.label}: none at step ${step}.`);
              else if (q.rule) setSelectRule(q.rule(step));
              else select(ids);
            },
          }))}
        />
        <span className="font-mono text-[11px] text-muted">
          <span
            className="inline-block h-2 w-2 rounded-full bg-select align-middle"
            aria-hidden="true"
          />{' '}
          {fmtInt(selection.length)} selected
        </span>
        <Button
          size="sm"
          variant="ghost"
          disabled={selection.length === 0}
          onClick={clearSelection}
          title="Clear the selection (Esc)"
        >
          Clear
        </Button>
      </div>
    </>
  );
}

/** Two boxes above the charts: what is drawn (Show, Color) and picking hypotheses (filter, selection). */
export function ViewToolbar() {
  const box = 'flex flex-col gap-2.5 rounded-lg border border-border bg-panel px-3 py-2.5';
  return (
    <div className="@container">
      <div className="flex flex-col gap-2 @min-[1000px]:grid @min-[1000px]:grid-cols-[minmax(0,1fr)_484px]">
        <div className={box}>
          <ShowRow />
          <ColorRow />
        </div>
        <div className={box}>
          <Picking />
        </div>
      </div>
    </div>
  );
}
