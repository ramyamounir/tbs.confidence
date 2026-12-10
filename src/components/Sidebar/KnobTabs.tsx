import { discountFor } from '../../engine/discount';
import { type Curve, type Knobs } from '../../engine/types';
import { KNOB_TABS, useAppStore, type KnobTab } from '../../state/store';
import { fmt } from '../../util/format';
import { TabEquations } from '../Equations/TabEquations';
import { PanelTabs, TabPanel, type PanelTab } from '../ui/PanelTabs';
import { SegmentedControl } from '../ui/SegmentedControl';
import { LIMITS } from '../../experiments/schema';
import { NumberField, Slider } from '../ui/Slider';
import { Toggle } from '../ui/Toggle';

const TABS: PanelTab<KnobTab>[] = KNOB_TABS.map((id) => ({ id, label: id }));

const sub = 'mt-3 mb-1 text-[11px] font-semibold text-muted';

function useKnobs(): [Knobs, (patch: Partial<Knobs>) => void] {
  return [useAppStore((s) => s.experiment.knobs), useAppStore((s) => s.setKnobs)];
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

function EpisodeTab() {
  const ep = useAppStore((s) => s.experiment.episode);
  const seed = useAppStore((s) => s.experiment.seed);
  const setEpisode = useAppStore((s) => s.setEpisode);
  const setSeed = useAppStore((s) => s.setSeed);
  const hasBurst = useAppStore((s) =>
    s.experiment.groups.some((g) => g.enabled !== false && g.born.kind === 'burst'),
  );
  return (
    <>
      <Slider
        label="Steps"
        value={ep.steps}
        min={LIMITS.steps[0]}
        max={100}
        onChange={(steps) => setEpisode({ steps })}
      />
      <NumberField
        className="mt-1"
        label="Seed"
        value={seed}
        min={0}
        max={999999}
        onChange={setSeed}
      />
      <Toggle
        className="mt-3"
        label={<span className="text-[12px]">Delete slow hypotheses</span>}
        checked={ep.deletionEnabled}
        onChange={(deletionEnabled) => setEpisode({ deletionEnabled })}
      />
      <Slider
        label="deletion_trigger_slope"
        value={ep.deletionSlope}
        min={-0.5}
        max={1.5}
        step={0.05}
        disabled={!ep.deletionEnabled}
        onChange={(deletionSlope) => setEpisode({ deletionSlope })}
      />
      <Slider
        label="Slope window"
        value={ep.slopeWindow}
        min={1}
        max={30}
        unit="steps"
        disabled={!ep.deletionEnabled && !hasBurst}
        onChange={(slopeWindow) => setEpisode({ slopeWindow })}
        title="Steps the evidence slope is averaged over. Monty: 10 (EvidenceSlopeTracker window_size, hardcoded)"
      />
      <Slider
        label="Minimum age"
        value={ep.minAge}
        min={1}
        max={30}
        unit="steps"
        disabled={!ep.deletionEnabled && !hasBurst}
        onChange={(minAge) => setEpisode({ minAge })}
        title="A hypothesis younger than this is never deleted. Monty: 5 (EvidenceSlopeTracker min_age, hardcoded)"
      />
      <div className="mt-3 flex items-baseline justify-between text-[12px]">
        <span className="text-text">Sampling bursts</span>
        <span className="font-mono text-[11px] text-faint">
          {!hasBurst && 'no group is born in bursts'}
        </span>
      </div>
      {hasBurst && (
        <>
          <Slider
            label="burst_trigger_slope"
            value={ep.burstSlope}
            min={0}
            max={2}
            step={0.05}
            onChange={(burstSlope) => setEpisode({ burstSlope })}
            title="A burst starts when the best slope falls below this"
          />
          <Slider
            label="sampling_burst_duration"
            value={ep.burstDuration}
            min={1}
            max={10}
            unit="steps"
            onChange={(burstDuration) => setEpisode({ burstDuration })}
          />
        </>
      )}
    </>
  );
}

function ConfidenceTab() {
  const [k, set] = useKnobs();
  return (
    <>
      <Slider
        label="Temperature d"
        value={k.d}
        min={0.25}
        max={8}
        step={0.25}
        onChange={(d) => set({ d })}
        title="A hypothesis d evidence behind the best has half its weight"
      />
      <Toggle
        className="mt-3 mb-1"
        label={<span className="text-[11px] font-semibold text-muted">Baseline</span>}
        checked={k.baselineEnabled}
        onChange={(baselineEnabled) => set({ baselineEnabled })}
      />
      {k.baselineEnabled ? (
        <>
          <Slider
            label="Start evidence E0"
            value={k.e0}
            min={-5}
            max={20}
            step={0.5}
            onChange={(e0) => set({ e0 })}
          />
          <Slider
            label="Growth per step r0"
            value={k.r0}
            min={0}
            max={2}
            step={0.05}
            onChange={(r0) => set({ r0 })}
          />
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
        <Slider
          label="Trust ramp T"
          value={k.trustSteps}
          min={1}
          max={30}
          unit="steps"
          onChange={(trustSteps) => set({ trustSteps })}
          title="Steps a late-born hypothesis must live before its projected evidence counts in full"
        />
      )}
    </>
  );
}

function SymmetryTab() {
  const [k, set] = useKnobs();
  return (
    <>
      <Slider
        label="Settle steps N"
        value={k.settleSteps}
        min={1}
        max={20}
        onChange={(settleSteps) => set({ settleSteps })}
        title="Monty: required_symmetry_evidence"
      />
      <h4 className={sub}>Top set rule</h4>
      <SegmentedControl
        ariaLabel="Top set rule"
        value={k.topRule}
        onChange={(topRule) => set({ topRule })}
        options={[
          { value: 'tau', label: 'Confidence ≥ τ_top' },
          { value: 'xpercent', label: 'Within x% of max', title: "Monty's current rule" },
        ]}
      />
      {k.topRule === 'tau' ? (
        <Slider
          label="τ_top (full confidence)"
          value={k.tauTop}
          min={0.05}
          max={0.95}
          step={0.01}
          onChange={(tauTop) => set({ tauTop })}
        />
      ) : (
        <>
          <Slider
            label="x_percent_threshold"
            value={k.xPercent}
            min={0}
            max={50}
            step={1}
            unit="%"
            onChange={(xPercent) => set({ xPercent })}
          />
          <Slider
            label="object_evidence_threshold"
            value={k.objectEvidenceThreshold}
            min={0}
            max={40}
            step={0.5}
            onChange={(objectEvidenceThreshold) => set({ objectEvidenceThreshold })}
          />
        </>
      )}
      <h4 className={sub}>Counter</h4>
      <Slider
        label="Ticks when overlap >"
        value={k.overlapThreshold}
        min={0}
        max={0.99}
        step={0.01}
        onChange={(overlapThreshold) => set({ overlapThreshold })}
        title="Share of the current top set that was also in the previous one. Monty hardcodes 0.90. An empty top set resets the counter."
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

/** Discount of the output confidence by the symmetry counter; part of the Symmetry tab. */
function DiscountSettings() {
  const [k, set] = useKnobs();
  return (
    <>
      <Toggle
        className="mt-4"
        label={<span className="text-[12px]">Discount output by the symmetry counter</span>}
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
          <Slider
            label="Floor (at counter 0)"
            value={k.floor}
            min={0}
            max={0.9}
            step={0.01}
            onChange={(floor) => set({ floor })}
          />
          {k.curve === 'exponential' && (
            <Slider
              label="Shape γ"
              value={k.gamma}
              min={0.3}
              max={0.99}
              step={0.01}
              onChange={(gamma) => set({ gamma })}
              title={`Floor ${fmt(Math.pow(k.gamma, k.settleSteps))} gives exactly γ^(N − counter)`}
            />
          )}
          {k.curve === 'power' && (
            <Slider
              label="Shape p"
              value={k.power}
              min={0.25}
              max={4}
              step={0.05}
              onChange={(power) => set({ power })}
              title="p < 1 rises early, p > 1 rises late"
            />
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
  const [k, set] = useKnobs();
  return (
    <>
      <Slider
        label="τ_send (message to other LMs)"
        value={k.tauSend}
        min={0.05}
        max={1}
        step={0.01}
        onChange={(tauSend) => set({ tauSend })}
      />
      <Slider
        label="τ_done (recognition strategy)"
        value={k.tauDone}
        min={0.05}
        max={1}
        step={0.01}
        onChange={(tauDone) => set({ tauDone })}
      />
    </>
  );
}

/** Episode and confidence configuration, organized like the style tabs of the model viewer. */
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
        {tab === 'episode' && <EpisodeTab />}
        {tab === 'confidence' && <ConfidenceTab />}
        {tab === 'symmetry' && <SymmetryTab />}
        {tab === 'gates' && <GatesTab />}
      </TabPanel>
    </section>
  );
}
