import { useMemo } from 'react';
import { catVar } from '../../charts/colors';
import { makeRng, mixSeed } from '../../engine/prng';
import { STEP_EVIDENCE_MAX, STEP_EVIDENCE_MIN, type Birth, type Group } from '../../engine/types';
import { LIMITS } from '../../experiments/schema';
import { useEpisode } from '../../state/derived';
import { isEdited, isOwn, useAppStore } from '../../state/store';
import { fmt, fmtInt } from '../../util/format';
import { Button } from '../ui/Button';
import { SegmentedControl } from '../ui/SegmentedControl';
import { KnobField, NumberField, Slider } from '../ui/Slider';
import { TextInput } from '../ui/TextInput';
import { Toggle } from '../ui/Toggle';
import { KnobTabs } from './KnobTabs';
import { SidebarSection } from './SidebarSection';

const BIRTH_LABEL: Record<Birth['kind'], string> = {
  start: 'step 0',
  range: 'range',
  burst: 'bursts',
};

/** The experiment: its name and the hypothesis groups that define it. */
function ExperimentSection() {
  const experiment = useAppStore((s) => s.experiment);
  const edited = useAppStore(isEdited);
  const setUi = useAppStore((s) => s.setUi);
  const reset = useAppStore((s) => s.resetExperiment);
  const own = useAppStore(isOwn);
  const save = useAppStore((s) => s.saveExperiment);
  const chip =
    'rounded border border-warn px-1 text-warn hover:bg-warn-bg focus-visible:outline-2 focus-visible:outline-accent';
  const groupId = useAppStore((s) => s.groupId);
  const selectGroup = useAppStore((s) => s.selectGroup);
  const setGroupEnabled = useAppStore((s) => s.setGroupEnabled);
  const addGroup = useAppStore((s) => s.addGroup);
  const baseSeed = useAppStore((s) => s.base.seed);
  const setSeed = useAppStore((s) => s.setSeed);
  const ep = useEpisode();
  const counts = useMemo(() => {
    const per = new Array<number>(ep.groups.length).fill(0);
    for (let h = 0; h < ep.count; h++) per[ep.groupOf[h]]++;
    return new Map(ep.groups.map((g, gi) => [g.id, per[gi]]));
  }, [ep]);
  const groups = experiment.groups;
  const enabledCount = groups.filter((g) => g.enabled !== false).length;
  return (
    <SidebarSection
      title="Experiment"
      aside={
        edited ? (
          <span className="flex items-center gap-1 text-[10px] font-semibold">
            <span className="text-warn">edited</span>
            <button
              type="button"
              onClick={own ? save : () => setUi({ modal: 'saveAs' })}
              title={
                own
                  ? 'Save the changes to this experiment'
                  : 'Built-in experiments stay as they are: save a copy under My experiments'
              }
              className={chip}
            >
              {own ? 'save' : 'save as…'}
            </button>
            <button type="button" onClick={reset} title="Discard the changes" className={chip}>
              reset
            </button>
          </span>
        ) : undefined
      }
    >
      <button
        type="button"
        onClick={() => setUi({ modal: 'experiments' })}
        title={
          [experiment.description, experiment.expected].filter(Boolean).join('\n\n') || undefined
        }
        className="flex h-8 w-full items-center justify-between gap-2 rounded-md border border-border bg-panel px-2.5 text-left hover:bg-row-alt focus-visible:outline-2 focus-visible:outline-accent"
      >
        <span className="min-w-0 truncate font-mono text-[12px] text-text">{experiment.name}</span>
        <span className="shrink-0 text-[11px] text-faint">change ▾</span>
      </button>
      <div className="mt-2">
        <KnobField
          integer
          label="Seed"
          value={experiment.seed}
          defaultValue={baseSeed}
          min={0}
          max={999999}
          onChange={setSeed}
          title="Same seed, same hypotheses: change it to draw the groups again"
        />
      </div>
      <div className="mt-3 flex items-baseline justify-between text-[11px]">
        <span className="font-semibold text-muted">Hypothesis groups</span>
        <span className="font-mono text-faint">{fmtInt(ep.count)} hypotheses</span>
      </div>
      <ul className="-mx-4 mt-1">
        {groups.map((g) => {
          const on = g.enabled !== false;
          const editing = g.id === groupId;
          return (
            <li key={g.id} className={editing ? 'bg-row-alt' : ''}>
              <div
                className={`flex h-[30px] items-center gap-2 border-l-2 pr-2 pl-3.5 ${
                  editing ? 'border-accent' : 'border-transparent'
                }`}
              >
                <input
                  type="checkbox"
                  checked={on}
                  disabled={on && enabledCount <= 1}
                  onChange={(e) => setGroupEnabled(g.id, e.currentTarget.checked)}
                  aria-label={`Include ${g.name} in the episode`}
                  title={on ? 'Leave this group out of the episode' : 'Include this group'}
                  className="h-3.5 w-3.5 shrink-0 accent-accent"
                />
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${on ? '' : 'opacity-30'}`}
                  style={{ background: on ? catVar(ep.objects.indexOf(g.object)) : 'var(--muted)' }}
                  aria-hidden="true"
                />
                <span
                  className={`min-w-0 flex-1 truncate font-mono text-[12px] ${
                    on ? 'text-text' : 'text-faint line-through'
                  }`}
                >
                  {g.name}
                </span>
                <span className="shrink-0 font-mono text-[10px] text-faint">
                  {g.born.kind !== 'start' && `${BIRTH_LABEL[g.born.kind]} · `}
                  {fmt(g.rateMean, 2)}/step
                </span>
                <span className="w-[38px] shrink-0 text-right font-mono text-[11px] text-muted">
                  {on ? fmtInt(counts.get(g.id) ?? 0) : 'off'}
                </span>
                <button
                  type="button"
                  onClick={() => selectGroup(editing ? null : g.id)}
                  aria-expanded={editing}
                  aria-label={`Edit ${g.name}`}
                  title={editing ? 'Close' : 'Edit group'}
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded text-[12px] focus-visible:outline-2 focus-visible:outline-accent ${
                    editing
                      ? 'bg-accent-bg text-accent'
                      : 'text-muted hover:bg-row-alt hover:text-text'
                  }`}
                >
                  ✎
                </button>
              </div>
              {editing && <GroupEditor g={g} />}
            </li>
          );
        })}
      </ul>
      <Button
        size="sm"
        className="mt-2 w-full"
        onClick={addGroup}
        disabled={groups.length >= LIMITS.groups}
      >
        + Add group
      </Button>
    </SidebarSection>
  );
}

/** A few sample trajectories of the group being edited (same generator as the real episode). */
function GroupPreview({ g, steps }: { g: Group; steps: number }) {
  const lines = useMemo(() => {
    const out: number[][] = [];
    for (let i = 0; i < 12; i++) {
      const rng = makeRng(mixSeed(99, i));
      const rate = g.rateSpread * rng.normal();
      let e = g.startEvidence;
      const row = [e];
      for (let t = 1; t <= steps; t++) {
        const mean = g.rateChange && t >= g.rateChange.step ? g.rateChange.rateMean : g.rateMean;
        e += Math.min(
          STEP_EVIDENCE_MAX,
          Math.max(STEP_EVIDENCE_MIN, mean + rate + g.noise * rng.normal()),
        );
        row.push(e);
      }
      out.push(row);
    }
    return out;
  }, [g, steps]);
  const w = 288;
  const h = 64;
  const flat = lines.flat();
  const lo = Math.min(0, ...flat);
  const hi = Math.max(1, ...flat);
  const x = (t: number) => 2 + (t / steps) * (w - 4);
  const y = (v: number) => h - 3 - ((v - lo) / (hi - lo)) * (h - 6);
  return (
    <div className="mt-3">
      <svg
        width="100%"
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label="Sample evidence trajectories of this group"
        className="rounded-md border border-border bg-viewport"
      >
        <line x1={0} x2={w} y1={y(0)} y2={y(0)} stroke="var(--border)" />
        {lines.map((row, i) => (
          <polyline
            key={i}
            points={row.map((v, t) => `${x(t).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}
            fill="none"
            stroke="var(--muted)"
            strokeOpacity={0.55}
            strokeWidth={1}
          />
        ))}
      </svg>
    </div>
  );
}

function GroupEditor({ g }: { g: Group }) {
  const steps = useAppStore((s) => s.experiment.episode.steps);
  const count = useAppStore((s) => s.experiment.groups.length);
  const update = useAppStore((s) => s.updateGroup);
  const duplicate = useAppStore((s) => s.duplicateGroup);
  const remove = useAppStore((s) => s.removeGroup);
  const set = (patch: Partial<Group>) => update(g.id, patch);
  const clean = (v: string, fallback: string) =>
    v.replace(/\s+/g, ' ').slice(0, LIMITS.name) || fallback;
  return (
    <div className="border-l-2 border-accent px-3.5 pt-1 pb-3">
      <div className="grid grid-cols-[56px_1fr] items-center gap-x-2 gap-y-1.5">
        <span className="text-[12px] text-text">Name</span>
        <TextInput
          mono
          value={g.name}
          onChange={(v) => set({ name: clean(v, g.name.slice(0, 1) || 'g') })}
          aria-label="Group name"
          className="h-7 text-[12px]"
        />
        <span className="text-[12px] text-text">Object</span>
        <TextInput
          mono
          value={g.object}
          onChange={(v) => set({ object: clean(v.trim(), g.object.slice(0, 1) || 'o') })}
          aria-label="Object of this group"
          className="h-7 text-[12px]"
        />
      </div>
      <NumberField
        className="mt-2"
        label="Count"
        value={g.count}
        min={0}
        max={LIMITS.groupCount}
        onChange={(v) => set({ count: Math.round(v) })}
        title={`Up to ${fmtInt(LIMITS.groupCount)} per group`}
      />
      <Slider
        label="Rate mean"
        value={g.rateMean}
        min={-1}
        max={2}
        step={0.01}
        unit="/step"
        onChange={(rateMean) => set({ rateMean })}
      />
      <Slider
        label="Rate spread"
        value={g.rateSpread}
        min={0}
        max={1}
        step={0.01}
        onChange={(rateSpread) => set({ rateSpread })}
        title="Each hypothesis keeps its own rate, drawn once"
      />
      <Slider
        label="Step noise"
        value={g.noise}
        min={0}
        max={1}
        step={0.01}
        onChange={(noise) => set({ noise })}
      />
      <Slider
        label="Start evidence"
        value={g.startEvidence}
        min={-5}
        max={30}
        step={0.5}
        onChange={(startEvidence) => set({ startEvidence })}
      />
      <div className="mt-2 mb-1 text-[12px] text-text">Born</div>
      <SegmentedControl
        ariaLabel="When the group is born"
        value={g.born.kind}
        onChange={(kind) =>
          set({
            born:
              kind === 'range'
                ? { kind, from: Math.min(steps, 10), to: Math.min(steps, 14) }
                : { kind },
          })
        }
        options={[
          { value: 'start', label: 'At step 0' },
          { value: 'range', label: 'Step range' },
          {
            value: 'burst',
            label: 'Each burst',
            title: 'Count is spread over every sampling burst',
          },
        ]}
      />
      {g.born.kind === 'range' && (
        <div className="mt-2 grid grid-cols-2 gap-3">
          <NumberField
            label="From"
            value={g.born.from}
            min={0}
            max={steps}
            onChange={(v) =>
              g.born.kind === 'range' &&
              set({
                born: {
                  kind: 'range',
                  from: Math.round(v),
                  to: Math.max(Math.round(v), g.born.to),
                },
              })
            }
          />
          <NumberField
            label="To"
            value={g.born.to}
            min={g.born.from}
            max={steps}
            onChange={(v) =>
              g.born.kind === 'range' && set({ born: { ...g.born, to: Math.round(v) } })
            }
          />
        </div>
      )}
      <Toggle
        className="mt-3"
        label={<span className="text-[12px]">Rate changes mid-episode</span>}
        checked={g.rateChange !== null}
        onChange={(on) =>
          set({ rateChange: on ? { step: Math.min(steps, 8), rateMean: 0.4 } : null })
        }
      />
      {g.rateChange && (
        <>
          <Slider
            label="From step"
            value={g.rateChange.step}
            min={1}
            max={steps}
            onChange={(step) => g.rateChange && set({ rateChange: { ...g.rateChange, step } })}
          />
          <Slider
            label="New rate mean"
            value={g.rateChange.rateMean}
            min={-1}
            max={2}
            step={0.01}
            unit="/step"
            onChange={(rateMean) =>
              g.rateChange && set({ rateChange: { ...g.rateChange, rateMean } })
            }
          />
        </>
      )}
      <GroupPreview g={g} steps={steps} />
      <div className="mt-2 flex justify-end gap-1">
        <Button size="sm" variant="ghost" onClick={() => duplicate(g.id)}>
          Duplicate
        </Button>
        <Button size="sm" variant="ghost" onClick={() => remove(g.id)} disabled={count <= 1}>
          Delete
        </Button>
      </div>
    </div>
  );
}

/** 336 px left panel: the experiment with its hypothesis groups, then the configuration tabs. */
export function Sidebar() {
  const open = useAppStore((s) => s.ui.sidebarOpen);
  if (!open) return null;
  return (
    <aside
      id="app-sidebar"
      aria-label="Scenario and knobs"
      className="flex w-[336px] shrink-0 flex-col overflow-x-hidden overflow-y-auto border-r border-border bg-panel max-[900px]:absolute max-[900px]:inset-y-0 max-[900px]:left-0 max-[900px]:z-30 max-[900px]:shadow-lg"
    >
      <ExperimentSection />
      <KnobTabs />
    </aside>
  );
}
