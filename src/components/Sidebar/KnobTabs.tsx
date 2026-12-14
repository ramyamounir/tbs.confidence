import { discountFor } from '../../engine/discount';
import { type Curve, type Knobs } from '../../engine/types';
import { KNOB_TABS, useAppStore, type KnobTab } from '../../state/store';
import { fmt } from '../../util/format';
import { TabEquations } from '../Equations/TabEquations';
import { PanelTabs, TabPanel, type PanelTab } from '../ui/PanelTabs';
import { SegmentedControl } from '../ui/SegmentedControl';
import { EPISODE_RANGES, KNOB_RANGES, LIMITS } from '../../experiments/schema';
import { KnobField } from '../ui/Slider';
import { Toggle } from '../ui/Toggle';

const TABS: PanelTab<KnobTab>[] = KNOB_TABS.map((id) => ({ id, label: id }));

const sub = 'mt-3 mb-1 text-[11px] font-semibold text-muted';

/** The knobs, how to change them, and their values in the experiment as it was loaded. */
function useKnobs(): [Knobs, (patch: Partial<Knobs>) => void, Knobs] {
  return [
    useAppStore((s) => s.experiment.knobs),
    useAppStore((s) => s.setKnobs),
    useAppStore((s) => s.base.knobs),
  ];
}

/** Is the baseline rate between the deletion slope and the fastest group? */
function RateCheck() {
  const r0 = useAppStore((s) => s.experiment.knobs.r0);
  const del = useAppStore((s) => s.experiment.episode.deletionSlope);
  const best = useAppStore((s) =>
    Math.max(...s.experiment.groups.filter((g) => g.enabled !== false).map((g) => g.rateMean)),
  );
  const lowOk = del < r0;
  const highOk = r0 < best;
  const cell = (ok: boolean) => (ok ? 'text-text' : 'font-semibold text-worse');
  return (
    <div
      className="mt-2 rounded-md border border-border bg-row-alt px-2.5 py-1.5"
      title={
        lowOk && highOk
          ? 'The baseline outgrows everything that deletion keeps alive by luck, and the best group outgrows the baseline.'
          : !lowOk
            ? 'r0 is not above the deletion slope: hypotheses that barely survive deletion can still become confident.'
            : 'No group gains evidence faster than the baseline: nothing can become confident.'
      }
    >
      <div className="font-mono text-[11px] text-muted">
        <span className={cell(lowOk)}>deletion {fmt(del)}</span>
        <span className="text-faint"> {lowOk ? '<' : '≥'} </span>
        <span className="text-text">r0 {fmt(r0)}</span>
        <span className="text-faint"> {highOk ? '<' : '≥'} </span>
        <span className={cell(highOk)}>best group {fmt(best)}</span>
      </div>
    </div>
  );
}

/** How hypotheses are deleted and added while the episode runs. */
function SamplingTab() {
  const ep = useAppStore((s) => s.experiment.episode);
  const def = useAppStore((s) => s.base.episode);
  const setEpisode = useAppStore((s) => s.setEpisode);
  const hasBurst = useAppStore((s) =>
    s.experiment.groups.some((g) => g.enabled !== false && g.born.kind === 'burst'),
  );
  const R = EPISODE_RANGES;
  return (
    <>
      <Toggle
        className="mb-1"
        label={<span className="text-[12px]">Delete slow hypotheses</span>}
        checked={ep.deletionEnabled}
        onChange={(deletionEnabled) => setEpisode({ deletionEnabled })}
      />
      <KnobField
        mono
        label="deletion_trigger_slope"
        value={ep.deletionSlope}
        defaultValue={def.deletionSlope}
        min={R.deletionSlope[0]}
        max={R.deletionSlope[1]}
        disabled={!ep.deletionEnabled}
        onChange={(deletionSlope) => setEpisode({ deletionSlope })}
      />
      <KnobField
        integer
        label="Slope window"
        value={ep.slopeWindow}
        defaultValue={def.slopeWindow}
        min={R.slopeWindow[0]}
        max={R.slopeWindow[1]}
        unit="steps"
        disabled={!ep.deletionEnabled && !hasBurst}
        onChange={(slopeWindow) => setEpisode({ slopeWindow })}
        title="Steps the evidence slope is averaged over. Monty: 10 (EvidenceSlopeTracker window_size, hardcoded)"
      />
      <KnobField
        integer
        label="Minimum age"
        value={ep.minAge}
        defaultValue={def.minAge}
        min={R.minAge[0]}
        max={R.minAge[1]}
        unit="steps"
        disabled={!ep.deletionEnabled && !hasBurst}
        onChange={(minAge) => setEpisode({ minAge })}
        title="A hypothesis younger than this is never deleted. Monty: 5 (EvidenceSlopeTracker min_age, hardcoded)"
      />
      <div className="mt-3 mb-1 flex items-baseline justify-between text-[12px]">
        <span className="text-text">Sampling bursts</span>
        <span className="font-mono text-[11px] text-faint">
          {!hasBurst && 'no group is born in bursts'}
        </span>
      </div>
      {hasBurst && (
        <>
          <KnobField
            mono
            label="burst_trigger_slope"
            value={ep.burstSlope}
            defaultValue={def.burstSlope}
            min={R.burstSlope[0]}
            max={R.burstSlope[1]}
            onChange={(burstSlope) => setEpisode({ burstSlope })}
            title="A burst starts when the best slope falls below this"
          />
          <KnobField
            mono
            integer
            label="sampling_burst_duration"
            value={ep.burstDuration}
            defaultValue={def.burstDuration}
            min={R.burstDuration[0]}
            max={R.burstDuration[1]}
            unit="steps"
            onChange={(burstDuration) => setEpisode({ burstDuration })}
          />
        </>
      )}
    </>
  );
}

/** One confidence knob as a number box, limited to what the engine accepts. */
function Knob({
  id,
  label,
  integer,
  mono,
  unit,
  title,
}: {
  id: keyof typeof KNOB_RANGES;
  label: string;
  integer?: boolean;
  mono?: boolean;
  unit?: string;
  title?: string;
}) {
  const [k, set, def] = useKnobs();
  return (
    <KnobField
      label={label}
      value={k[id]}
      defaultValue={def[id]}
      min={KNOB_RANGES[id][0]}
      max={KNOB_RANGES[id][1]}
      integer={integer}
      mono={mono}
      unit={unit}
      title={title}
      onChange={(v) => set({ [id]: v })}
    />
  );
}

function ConfidenceTab() {
  const [k, set] = useKnobs();
  return (
    <>
      <SegmentedControl
        ariaLabel="Temperature"
        value={k.tempMode}
        onChange={(tempMode) => set({ tempMode })}
        options={[
          {
            value: 'absolute',
            label: 'Absolute',
            title: 'Weights depend on how much evidence a hypothesis is behind the best',
          },
          {
            value: 'relative',
            label: 'Relative to best',
            title:
              'Weights depend on the fraction a hypothesis is below the best: the same at any step or evidence scale',
          },
        ]}
        dense
      />
      {k.tempMode === 'relative' ? (
        <Knob
          id="dRel"
          label="Temperature d"
          title="A hypothesis a fraction d below the best evidence has half its weight"
        />
      ) : (
        <Knob
          id="d"
          label="Temperature d"
          title="A hypothesis d evidence behind the best has half its weight"
        />
      )}
      <Toggle
        className="mt-3 mb-1"
        label={<span className="text-[11px] font-semibold text-muted">Baseline</span>}
        checked={k.baselineEnabled}
        onChange={(baselineEnabled) => set({ baselineEnabled })}
      />
      {k.baselineEnabled ? (
        <>
          <Knob id="e0" label="Start evidence E0" />
          <Knob id="r0" label="Growth per step r0" />
          <RateCheck />
        </>
      ) : (
        <p className="text-[11px] text-faint">
          Off: the total contains only the best weight of each object. With one object, its most
          likely hypothesis has full confidence 1.0 whatever its evidence.
        </p>
      )}
      <Toggle
        className="mt-2"
        label={<span className="text-[12px]">Project late-born hypotheses</span>}
        checked={k.projectLateBorn}
        onChange={(projectLateBorn) => set({ projectLateBorn })}
      />
      {k.projectLateBorn && (
        <Knob
          id="trustSteps"
          integer
          label="Trust ramp T"
          unit="steps"
          title="Steps a late-born hypothesis must live before its projected evidence counts in full"
        />
      )}
    </>
  );
}

function PersistenceTab() {
  const [k, set] = useKnobs();
  return (
    <>
      <Knob
        id="settleSteps"
        integer
        label="Settle steps N"
        title="Monty: required_symmetry_evidence"
      />
      <h4 className={sub}>Top set rule</h4>
      <SegmentedControl
        ariaLabel="Top set rule"
        value={k.topRule}
        onChange={(topRule) => set({ topRule })}
        options={[
          { value: 'tau', label: 'Conf ≥ τ_top', title: 'Full confidence at or above τ_top' },
          {
            value: 'xconf',
            label: 'x% conf',
            title: 'Within x% of the best full confidence of the top object',
          },
          {
            value: 'xpercent',
            label: 'x% evidence',
            title: "Within x% of the highest evidence: Monty's current rule",
          },
        ]}
      />
      {k.topRule === 'tau' ? (
        <Knob id="tauTop" label="τ_top (full confidence)" />
      ) : (
        <>
          <Knob
            id="xPercent"
            mono={k.topRule === 'xpercent'}
            label={k.topRule === 'xconf' ? 'x (of the best confidence)' : 'x_percent_threshold'}
            unit="%"
          />
          {k.topRule === 'xpercent' && (
            <Knob id="objectEvidenceThreshold" mono label="object_evidence_threshold" />
          )}
        </>
      )}
      <h4 className={sub}>Persistence counter</h4>
      <Knob
        id="overlapThreshold"
        label="Ticks when IoU >"
        title="Intersection over union of the top set and the previous one: hypotheses in both, divided by hypotheses in either. Falls when members leave as well as when new ones enter. An empty top set resets the counter."
      />
      <DiscountSettings />
    </>
  );
}

const CURVES: { value: Curve; label: string }[] = [
  { value: 'linear', label: 'Linear' },
  { value: 'exponential', label: 'Exponential' },
  { value: 'power', label: 'Power' },
  { value: 'step', label: 'Step' },
];

/** Discount as a function of the counter, with the current N marked. */
function CurvePreview({ k }: { k: Knobs }) {
  const w = 288;
  const h = 84;
  const n = k.settleSteps;
  const x = (c: number) => 26 + (c / (n + 1)) * (w - 34);
  const y = (v: number) => 8 + (1 - v) * (h - 26);
  const pts = Array.from({ length: n + 2 }, (_, c) => [c, discountFor(k, Math.min(c, n))] as const);
  return (
    <svg
      width="100%"
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label="Discount by counter"
      className="mt-2 font-mono"
    >
      {[0, 0.5, 1].map((v) => (
        <g key={v}>
          <line x1={26} x2={w - 4} y1={y(v)} y2={y(v)} stroke="var(--border)" />
          <text x={22} y={y(v)} dy="0.32em" textAnchor="end" fontSize={9} fill="var(--faint)">
            {v.toFixed(1)}
          </text>
        </g>
      ))}
      <polyline
        points={pts.map(([c, v]) => `${x(c)},${y(v)}`).join(' ')}
        fill="none"
        stroke="var(--accent)"
        strokeWidth={1.75}
      />
      {pts.map(([c, v]) => (
        <g key={c}>
          <circle cx={x(c)} cy={y(v)} r={2.5} fill="var(--accent)" />
          <text x={x(c)} y={h - 4} textAnchor="middle" fontSize={9} fill="var(--faint)">
            {c === n ? 'N' : c > n ? `${c}` : c}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** Discount of the output confidence by the persistence counter; part of the Persistence tab. */
function DiscountSettings() {
  const [k, set] = useKnobs();
  return (
    <>
      <Toggle
        className="mt-4"
        label={<span className="text-[12px]">Discount output by the persistence counter</span>}
        checked={k.discountEnabled}
        onChange={(discountEnabled) => set({ discountEnabled })}
      />
      {k.discountEnabled && (
        <>
          <h4 className={sub}>Curve</h4>
          <SegmentedControl
            ariaLabel="Discount curve"
            value={k.curve}
            onChange={(curve) => set({ curve })}
            options={CURVES}
            dense
          />
          <Knob id="floor" label="Floor (at counter 0)" />
          {k.curve === 'exponential' && (
            <Knob
              id="gamma"
              label="Shape γ"
              title={`Floor ${fmt(Math.pow(k.gamma, k.settleSteps))} gives exactly γ^(N − counter)`}
            />
          )}
          {k.curve === 'power' && (
            <Knob id="power" label="Shape p" title="p < 1 rises early, p > 1 rises late" />
          )}
          <CurvePreview k={k} />
          <div className="mt-3 mb-1 text-[12px] text-text">On counter reset</div>
          <SegmentedControl
            ariaLabel="On counter reset"
            value={k.onReset}
            onChange={(onReset) => set({ onReset })}
            options={[
              { value: 'snap', label: 'Snap to floor' },
              { value: 'ramp', label: 'Ramp down', title: 'Lose one counter step per step' },
            ]}
          />
        </>
      )}
    </>
  );
}

function GatesTab() {
  const steps = useAppStore((s) => s.experiment.episode.steps);
  const defSteps = useAppStore((s) => s.base.episode.steps);
  const setEpisode = useAppStore((s) => s.setEpisode);
  return (
    <>
      <h4 className={sub.replace('mt-3', 'mt-0')}>Output gating</h4>
      <Knob id="tauSend" label="τ_send" />
      <h4 className={sub}>Recognition strategy</h4>
      <Knob id="tauDone" label="τ_done" />
      <Knob
        id="minSteps"
        integer
        mono
        label="min_eval_steps"
        title="The episode ends at the first step where the output confidence is at τ_done and more steps than this have been taken. Raise it to make the episode run longer."
      />
      <KnobField
        integer
        mono
        label="max_total_steps"
        value={steps}
        defaultValue={defSteps}
        min={LIMITS.steps[0]}
        max={LIMITS.steps[1]}
        onChange={(v) => setEpisode({ steps: v })}
        title="Time out: the episode ends here when the done gate has not opened. One step past min_eval_steps is always run."
      />
    </>
  );
}

/** Confidence and sampling configuration, organized like the style tabs of the model viewer. */
export function KnobTabs() {
  const tab = useAppStore((s) => s.ui.knobTab);
  const setUi = useAppStore((s) => s.setUi);
  return (
    <section className="relative border-b border-border px-4 py-4">
      <div className="absolute top-[13px] right-4">
        <TabEquations tab={tab} />
      </div>
      <PanelTabs<KnobTab>
        tabs={TABS}
        value={tab}
        onChange={(knobTab) => setUi({ knobTab })}
        ariaLabel="Configuration"
        idPrefix="knobs"
      />
      <TabPanel idPrefix="knobs" id={tab} className="mt-3">
        {tab === 'confidence' && <ConfidenceTab />}
        {tab === 'persistence' && <PersistenceTab />}
        {tab === 'gates' && <GatesTab />}
        {tab === 'sampling' && <SamplingTab />}
      </TabPanel>
    </section>
  );
}
