import { useMemo, useState, type ReactNode } from 'react';
import { projected } from '../../engine/confidence';
import { stateAt } from '../../engine/summarize';
import { useEpisode, useResult } from '../../state/derived';
import { useAppStore } from '../../state/store';
import { fmt, hypId } from '../../util/format';
import { Modal } from '../ui/Modal';
import {
  ConfidenceEq,
  DiscountEq,
  GatesEq,
  OutputEq,
  ProjectionEq,
  PersistenceEq,
  TopSetEq,
  WeightEq,
} from './formulas';
import { Sub } from './Math';
import { VarContext, type VarState } from './vars';

/** One value next to the equations. `n`: the variable it belongs to in the equations. */
interface Row {
  n?: string;
  sym: ReactNode;
  val: string;
  /** A knob: drawn in the accent color, like in the equations. */
  knob?: boolean;
  /** What the step computes: drawn stronger, under a rule. */
  res?: boolean;
}

function Values({ rows, state }: { rows: (Row | string)[]; state: VarState }) {
  return (
    <div className="self-start rounded-md border border-border bg-row-alt py-1.5 font-mono text-[11px] leading-[18px]">
      {rows.map((r, i) =>
        typeof r === 'string' ? (
          <div key={i} className="px-3 text-faint">
            {r}
          </div>
        ) : (
          <div
            key={i}
            onMouseEnter={() => r.n && state.setHover(r.n)}
            onMouseLeave={() => r.n && state.setHover(null)}
            className={`flex items-baseline justify-between gap-3 px-3 ${
              r.res ? 'mt-1 border-t border-border pt-1 font-medium' : ''
            } ${r.n && state.hover === r.n ? 'bg-accent-bg' : ''}`}
          >
            <span className={r.knob ? 'text-accent' : r.res ? 'text-text' : 'text-muted'}>
              {r.sym}
            </span>
            <span className="text-right text-text">{r.val}</span>
          </div>
        ),
      )}
    </div>
  );
}

function Step({
  n,
  title,
  note,
  rows,
  state,
  children,
}: {
  n: number;
  title: string;
  note: ReactNode;
  rows: (Row | string)[];
  state: VarState;
  children: ReactNode;
}) {
  return (
    <section className="grid grid-cols-[minmax(0,1fr)_270px] gap-5 border-t border-border py-3 max-[760px]:grid-cols-1">
      <div className="min-w-0">
        <h3 className="flex items-center gap-2.5 text-[12px] font-semibold text-text">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent-bg text-[11px] text-accent">
            {n}
          </span>
          {title}
        </h3>
        <div className="mt-2.5 ml-[30px] overflow-x-auto overflow-y-hidden py-0.5 text-[13px]">
          {children}
        </div>
        <p className="mt-2 ml-[30px] text-[11px] leading-snug text-muted">{note}</p>
      </div>
      <Values rows={rows} state={state} />
    </section>
  );
}

const pow = (x: number) => `2^${fmt(x, 2)}`;
const wBase = (
  <>
    w<Sub>base</Sub>
  </>
);

const emax = (
  <>
    E<Sub>max</Sub> (best evidence)
  </>
);
const dtSym = (
  <>
    d<Sub>t</Sub>
  </>
);

/**
 * The confidence pipeline as six steps, each with its equation (for the current options) and the
 * values of its variables for the inspected hypothesis at the cursor step. Hovering a variable in
 * an equation marks its value in the list, and the other way round.
 */
export function EquationsDialog({ onClose }: { onClose(): void }) {
  const ep = useEpisode();
  const res = useResult();
  const k = useAppStore((s) => s.experiment.knobs);
  const t = useAppStore((s) => s.view.step);
  const primary = useAppStore((s) => s.primary);
  const [hover, setHover] = useState<string | null>(null);
  const h = primary !== null && primary < ep.count ? primary : res.mlh[t];

  const steps = useMemo(() => {
    if (h < 0) return null;
    const i = h * ep.width + t;
    const state = stateAt(ep, res, h, t);
    const live = state !== 'unborn' && state !== 'deleted';
    const dead = 'not alive at this step';
    const e = ep.evidence[i];
    const b = ep.birth[h];
    const age = t - b;
    const proj = k.projectLateBorn;
    const used = live && proj ? projected(ep, h, t, e, k.trustSteps) : e;
    const full = live ? res.full[i] : NaN;
    const disc = res.discount[t];
    const out = full * disc;
    const top = res.topObject[t];
    const bestOut = top >= 0 ? res.objectConf[top * ep.width + t] * disc : NaN;
    const s = res.counter[t];
    const n = k.settleSteps;
    const usedRow: Row = proj
      ? { n: 'Ehat', sym: 'Ê', val: fmt(used, 2) }
      : { n: 'E', sym: 'E', val: fmt(e, 2) };

    let projection: (Row | string)[];
    if (!live) projection = [dead];
    else if (!proj)
      projection = [
        { n: 'E', sym: 'E', val: fmt(e, 2) },
        { n: 'Ehat', sym: 'Ê', val: fmt(e, 2), res: true },
      ];
    else {
      const late = b > 0 && age > 0;
      const eBirth = ep.evidence[h * ep.width + b];
      const slope = late ? (e - eBirth) / age : NaN;
      const trust = late ? Math.min(age, k.trustSteps) / k.trustSteps : NaN;
      projection = [
        { n: 'E', sym: 'E', val: fmt(e, 2) },
        {
          n: 'Ebirth',
          sym: (
            <>
              E<Sub>birth</Sub>
            </>
          ),
          val: fmt(eBirth, 2),
        },
        { n: 'b', sym: 'b (birth step)', val: String(b) },
        { n: 'age', sym: 'age (t − b)', val: String(age) },
        { n: 'T', sym: 'T (trust ramp)', val: String(k.trustSteps), knob: true },
        { n: 'trust', sym: 'trust', val: late ? fmt(trust, 2) : '–' },
        { n: 'slope', sym: 'slope', val: late ? fmt(slope, 2) : '–' },
        ...(late ? [] : ['born at step 0: nothing to project']),
        { n: 'Ehat', sym: 'Ê', val: fmt(used, 2), res: true },
      ];
    }

    const rel = k.tempMode === 'relative';
    const dt = res.temp[t];
    let eMax = -Infinity;
    for (let o = 0; o < ep.objects.length; o++) {
      const v = res.objectBest[o * ep.width + t];
      if (v > eMax) eMax = v;
    }
    const temp: Row[] = rel
      ? [
          { n: 'd', sym: 'd', val: fmt(k.dRel, 3), knob: true },
          { n: 'Emax', sym: emax, val: fmt(eMax, 2) },
          { n: 'dt', sym: dtSym, val: fmt(dt, 2) },
        ]
      : [{ n: 'd', sym: 'd', val: fmt(k.d, 2), knob: true }];
    const weights: (Row | string)[] = live ? [usedRow, ...temp] : [dead, ...temp];
    if (k.baselineEnabled)
      weights.push(
        { n: 'E0', sym: 'E0', val: fmt(k.e0, 1), knob: true },
        { n: 'r0', sym: 'r0', val: fmt(k.r0, 2), knob: true },
        { n: 't', sym: 't (step)', val: String(t) },
      );
    if (live) weights.push({ n: 'w', sym: 'w', val: pow(used / dt), res: true });
    if (k.baselineEnabled)
      weights.push({
        n: 'wbase',
        sym: wBase,
        val: pow(res.baselineEvidence[t] / dt),
        res: !live,
      });

    const confidence: (Row | string)[] = live
      ? [{ n: 'w', sym: 'w', val: pow(used / dt) }]
      : [dead];
    ep.objects.forEach((o, oi) => {
      const v = res.objectBest[oi * ep.width + t];
      if (v === v) confidence.push({ n: 'bests', sym: `best w of ${o}`, val: pow(v / dt) });
    });
    if (k.baselineEnabled)
      confidence.push({ n: 'wbase', sym: wBase, val: pow(res.baselineEvidence[t] / dt) });
    if (live) confidence.push({ n: 'c', sym: 'c', val: fmt(full, 3), res: true });

    const inTop = live && res.inTop[i] === 1;
    const overlap = res.overlap[t];
    const topSet: (Row | string)[] = [
      { n: 'top', sym: 'top object', val: top >= 0 ? ep.objects[top] : '–' },
    ];
    if (k.topRule === 'tau') {
      if (live) topSet.push({ n: 'c', sym: 'c', val: fmt(full, 3) });
      topSet.push({ n: 'tauTop', sym: 'τ_top', val: fmt(k.tauTop, 2), knob: true });
    } else if (k.topRule === 'xconf') {
      if (live) topSet.push({ n: 'c', sym: 'c', val: fmt(full, 3) });
      topSet.push(
        {
          n: 'cmax',
          sym: (
            <>
              c<Sub>max</Sub>
            </>
          ),
          val: top >= 0 ? fmt(res.objectConf[top * ep.width + t], 3) : '–',
        },
        { n: 'xPercent', sym: 'x%', val: `${fmt(k.xPercent, 0)}%`, knob: true },
      );
    } else {
      if (live) topSet.push(usedRow);
      topSet.push(
        {
          n: 'Emax',
          sym: (
            <>
              {proj ? 'Ê' : 'E'}
              <Sub>max</Sub>
            </>
          ),
          val: top >= 0 ? fmt(res.objectBest[top * ep.width + t], 2) : '–',
        },
        { n: 'xPercent', sym: 'x%', val: `${fmt(k.xPercent, 0)}%`, knob: true },
        {
          n: 'oet',
          sym: 'object_evidence_thr.',
          val: fmt(k.objectEvidenceThreshold, 1),
          knob: true,
        },
      );
    }
    topSet.push(
      { n: 'S', sym: '|S|', val: String(res.topSize[t]) },
      { sym: `${hypId(h)} in S`, val: inTop ? 'yes' : 'no' },
      {
        n: 'overlap',
        sym: 'overlap',
        val: t === 0 ? 'first step' : overlap === overlap ? fmt(overlap, 2) : 'a set is empty',
      },
      { n: 'ovt', sym: 'overlap threshold', val: fmt(k.overlapThreshold, 2), knob: true },
      { n: 's', sym: 's', val: String(s), res: true },
    );

    let discount: (Row | string)[];
    if (!k.discountEnabled)
      discount = ['discount is off', { n: 'D', sym: 'D', val: '1', res: true }];
    else {
      discount = [
        { n: 's', sym: 's', val: String(s) },
        { n: 'N', sym: 'N', val: String(n), knob: true },
        { n: 'floor', sym: 'floor', val: fmt(k.floor, 2), knob: true },
      ];
      if (k.curve === 'power')
        discount.push({ n: 'p', sym: 'p', val: fmt(k.power, 2), knob: true });
      if (k.curve === 'exponential')
        discount.push({ n: 'gamma', sym: 'γ', val: fmt(k.gamma, 2), knob: true });
      if (k.onReset === 'ramp' && s < n) discount.push('ramping down after a reset');
      discount.push({ n: 'D', sym: 'D', val: fmt(disc, 2), res: true });
    }

    const gates: (Row | string)[] = live
      ? [
          { n: 'c', sym: 'c', val: fmt(full, 3) },
          { n: 'D', sym: 'D', val: fmt(disc, 2) },
          { n: 'out', sym: 'out', val: fmt(out, 3), res: true },
          { n: 'tauSend', sym: 'τ_send', val: fmt(k.tauSend, 2), knob: true },
          { n: 'sent', sym: 'sent', val: out >= k.tauSend ? 'yes' : 'no' },
        ]
      : [dead, { n: 'D', sym: 'D', val: fmt(disc, 2) }];
    gates.push(
      { n: 'bestOut', sym: 'best out', val: fmt(bestOut, 3), res: true },
      { n: 'tauDone', sym: 'τ_done', val: fmt(k.tauDone, 2), knob: true },
      ...(k.minSteps > 0
        ? [{ n: 'minSteps', sym: 'min_eval_steps', val: String(k.minSteps), knob: true }]
        : []),
      { n: 'done', sym: 'done', val: bestOut >= k.tauDone && t > k.minSteps ? 'yes' : 'no' },
    );

    const all = { projection, weights, confidence, topSet, discount, gates };
    const values: Record<string, string> = {};
    for (const rows of Object.values(all))
      for (const r of rows)
        if (typeof r !== 'string' && r.n && !(r.n in values) && r.n !== 'bests')
          values[r.n] = r.val;
    values.bests = 'the sum of the “best w” rows';
    return { ...all, values };
  }, [ep, res, k, t, h]);

  if (steps === null) {
    return (
      <Modal title="Equations" onClose={onClose} width={480}>
        No hypothesis is alive at step {t}.
      </Modal>
    );
  }
  const state: VarState = { values: steps.values, hover, setHover };

  return (
    <Modal title="Equations" onClose={onClose} width={900}>
      <VarContext.Provider value={state}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="max-w-[520px] text-[11px] text-muted">
            How a hypothesis gets its output confidence at one step. Hover a symbol to find its
            value on the right. Blue symbols are knobs; click one to jump to its box.
          </p>
          <span className="rounded-md border border-border bg-row-alt px-2.5 py-1 text-[11px] font-semibold text-muted">
            At step {t} · hypothesis {hypId(h)} ({ep.objects[ep.objectOf[h]]})
            {primary === null ? ' · most likely' : ''}
          </span>
        </div>
        <Step
          n={1}
          title="Evidence used"
          rows={steps.projection}
          state={state}
          note={
            k.projectLateBorn ? (
              <>
                For a hypothesis born at step b &gt; 0. It is credited the evidence it would have
                gained over the steps it missed, trusted in full once it is T steps old.
              </>
            ) : (
              <>
                “Project late-born hypotheses” is off, so the evidence is used as it is. Turned on,
                a late-born hypothesis is credited the evidence it would have gained over the steps
                it missed.
              </>
            )
          }
        >
          <ProjectionEq k={k} link />
        </Step>
        <Step
          n={2}
          title="Weight"
          rows={steps.weights}
          state={state}
          note={
            <>
              d is the temperature: a hypothesis d evidence behind another has half its weight.
              {k.baselineEnabled
                ? ' The baseline starts at E0 and gains r0 every step t.'
                : ' The baseline is off.'}
            </>
          }
        >
          <WeightEq k={k} link />
        </Step>
        <Step
          n={3}
          title="Full confidence"
          rows={steps.confidence}
          state={state}
          note="Each object counts once, with its best hypothesis. Symmetric poses of one object do not split its confidence, and the number of hypotheses does not matter."
        >
          <ConfidenceEq k={k} />
        </Step>
        <Step
          n={4}
          title="Top set and persistence counter"
          rows={steps.topSet}
          state={state}
          note={`s is the persistence counter. The top object is the one with the highest ${k.projectLateBorn ? 'Ê' : 'E'}. An empty top set, now or on the previous step, also resets s to 0.`}
        >
          <TopSetEq k={k} link />
          <div className="mt-2">
            <PersistenceEq k={k} link />
          </div>
        </Step>
        <Step
          n={5}
          title="Persistence discount"
          rows={steps.discount}
          state={state}
          note={
            k.discountEnabled
              ? 'D stays low while the top set is still changing and reaches 1 after N stable steps (N is required_symmetry_evidence in Monty).'
              : '“Discount output by the persistence counter” is off, so the output confidence equals the full confidence.'
          }
        >
          <DiscountEq k={k} link />
        </Step>
        <Step
          n={6}
          title="Output confidence and gates"
          rows={steps.gates}
          state={state}
          note="“Best out” is the highest output confidence among the hypotheses of the top object."
        >
          <OutputEq />
          <div className="mt-1.5">
            <GatesEq k={k} link />
          </div>
        </Step>
      </VarContext.Provider>
    </Modal>
  );
}
