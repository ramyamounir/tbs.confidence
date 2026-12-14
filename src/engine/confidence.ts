import { discountFor } from './discount';
import { type Episode, type Knobs, type Outcome, type Result } from './types';

/**
 * Evidence with the optional late-born projection: a hypothesis born late is credited the evidence
 * it would have gained at its own average rate over the steps it missed, trusted in proportion to
 * its age (full trust from `trustSteps` steps).
 */
export function projected(
  ep: Episode,
  h: number,
  t: number,
  e: number,
  trustSteps: number,
): number {
  const b = ep.birth[h];
  if (b === 0) return e;
  const age = t - b;
  if (age <= 0) return e;
  const slope = (e - ep.evidence[h * ep.width + b]) / age;
  const trust = Math.min(age, trustSteps) / trustSteps;
  return e + trust * slope * b;
}

/**
 * The confidence pipeline, per step:
 *   weight = 2^(E / d); total = best weight of each object + baseline weight 2^((E0 + r0 * clock) / d)
 *   (without the baseline the total is the best weights alone)
 *   full confidence = weight / total
 *   (with the relative temperature, d is multiplied by the best evidence of the step, at least 1)
 *   top set = hypotheses of the top object with full confidence >= tauTop (or within x percent of
 *   the best full confidence, or of the highest evidence as Monty does)
 *   counter += 1 if overlap(previous top set, top set) > 0.9, else reset; the overlap is their
 *   intersection over their union
 *   output confidence = full confidence * discount(counter)
 *   sent if output >= tauSend; done when the best output of the top object >= tauDone
 *   and the step is past minSteps
 * Everything is done on exponents (log2 space), so large evidence cannot overflow.
 */
export function computeConfidence(ep: Episode, knobs: Knobs): Result {
  const { width, count } = ep;
  const nObj = ep.objects.length;
  const full = new Float32Array(count * width);
  const inTop = new Uint8Array(count * width);
  const sent = new Uint8Array(count * width);
  const topObject = new Int16Array(width).fill(-1);
  const topSize = new Int32Array(width);
  const overlap = new Float32Array(width).fill(NaN);
  const counter = new Int32Array(width);
  const discount = new Float32Array(width);
  const temp = new Float32Array(width);
  const baselineEvidence = new Float32Array(width);
  const baselineConf = new Float32Array(width);
  const mlh = new Int32Array(width).fill(-1);
  const objectBest = new Float32Array(nObj * width).fill(NaN);
  const objectConf = new Float32Array(nObj * width);
  const sentCount = new Int32Array(width);
  const bestOutput = new Float32Array(width);
  const eff = new Float32Array(count);
  const best = new Float64Array(nObj);

  let clock = 0;
  let prevTop: number[] = [];
  let prevCounter = 0;
  let ramp = 0;
  let doneStep = -1;
  let firstSendStep = -1;
  let doneObject = -1;
  let donePoses = 0;
  const cur: number[] = [];

  for (let t = 0; t < width; t++) {
    if (t > 0) clock++;
    const pe = knobs.baselineEnabled ? knobs.e0 + knobs.r0 * clock : -Infinity;
    baselineEvidence[t] = knobs.baselineEnabled ? pe : NaN;

    best.fill(-Infinity);
    let top = -1;
    let topE = -Infinity;
    let mlhId = -1;
    for (let h = 0; h < count; h++) {
      const e = ep.evidence[h * width + t];
      if (e !== e) {
        eff[h] = NaN;
        continue;
      }
      const v = knobs.projectLateBorn ? projected(ep, h, t, e, knobs.trustSteps) : e;
      eff[h] = v;
      const o = ep.objectOf[h];
      if (v > best[o]) best[o] = v;
      if (v > topE) {
        topE = v;
        top = o;
        mlhId = h;
      }
    }
    mlh[t] = mlhId;
    topObject[t] = top;

    // Relative temperature scales with the best evidence of the step, floored at 1.
    const d =
      knobs.tempMode === 'relative'
        ? Math.max(1e-6, knobs.dRel) * Math.max(1, topE)
        : Math.max(1e-6, knobs.d);
    temp[t] = d;
    // log2(total), shifted by the largest exponent.
    let m = pe / d;
    for (let o = 0; o < nObj; o++) if (best[o] / d > m) m = best[o] / d;
    let sum = pe > -Infinity ? Math.pow(2, pe / d - m) : 0;
    for (let o = 0; o < nObj; o++) if (best[o] > -Infinity) sum += Math.pow(2, best[o] / d - m);
    const logTotal = m + Math.log2(sum);
    baselineConf[t] = pe > -Infinity ? Math.pow(2, pe / d - logTotal) : 0;
    for (let o = 0; o < nObj; o++) {
      if (best[o] > -Infinity) {
        objectBest[o * width + t] = best[o];
        objectConf[o * width + t] = Math.pow(2, best[o] / d - logTotal);
      }
    }

    cur.length = 0;
    const useX = knobs.topRule === 'xpercent';
    const xCut = topE - (Math.abs(topE) * knobs.xPercent) / 100;
    const xOk = topE > knobs.objectEvidenceThreshold;
    const useC = knobs.topRule === 'xconf';
    const cCut = Math.pow(2, topE / d - logTotal) * (1 - knobs.xPercent / 100);
    for (let h = 0; h < count; h++) {
      const v = eff[h];
      if (v !== v) continue;
      const f = Math.pow(2, v / d - logTotal);
      full[h * width + t] = f;
      if (ep.objectOf[h] !== top) continue;
      if (useX ? xOk && v >= xCut : f >= (useC ? cCut : knobs.tauTop)) {
        cur.push(h);
        inTop[h * width + t] = 1;
      }
    }
    topSize[t] = cur.length;

    // Persistence counter.
    let c = prevCounter;
    if (t > 0) {
      if (cur.length === 0 || prevTop.length === 0) {
        c = 0;
      } else {
        let shared = 0;
        let i = 0;
        let j = 0;
        while (i < prevTop.length && j < cur.length) {
          if (prevTop[i] === cur[j]) {
            shared++;
            i++;
            j++;
          } else if (prevTop[i] < cur[j]) i++;
          else j++;
        }
        const ov = shared / (prevTop.length + cur.length - shared);
        overlap[t] = ov;
        c = ov > knobs.overlapThreshold ? prevCounter + 1 : 0;
      }
      prevTop = cur.slice();
    } else if (t === 0) {
      prevTop = cur.slice();
    }
    counter[t] = c;
    prevCounter = c;
    // "Ramp down": after a reset the effective counter falls by one per step instead of snapping.
    ramp = knobs.onReset === 'ramp' ? Math.max(c, ramp - 1) : c;
    const disc = discountFor(knobs, Math.min(ramp, knobs.settleSteps));
    discount[t] = disc;

    let nSent = 0;
    let bo = 0;
    let bestTopOut = 0;
    for (let h = 0; h < count; h++) {
      if (eff[h] !== eff[h]) continue;
      const out = full[h * width + t] * disc;
      if (out > bo) bo = out;
      if (ep.objectOf[h] === top && out > bestTopOut) bestTopOut = out;
      if (out >= knobs.tauSend) {
        sent[h * width + t] = 1;
        nSent++;
      }
    }
    sentCount[t] = nSent;
    bestOutput[t] = bo;
    if (firstSendStep < 0 && nSent > 0) firstSendStep = t;
    if (doneStep < 0 && t > knobs.minSteps && bestTopOut >= knobs.tauDone) {
      doneStep = t;
      doneObject = top;
      donePoses = Math.max(1, cur.length);
    }
  }

  let outcome: Outcome;
  if (doneStep >= 0) {
    const object = ep.objects[doneObject];
    outcome =
      donePoses > 1
        ? { kind: 'symmetric', step: doneStep, object, poses: donePoses }
        : { kind: 'unique', step: doneStep, object };
  } else {
    const last = width - 1;
    let maxObj = 0;
    for (let o = 0; o < nObj; o++) maxObj = Math.max(maxObj, objectConf[o * width + last]);
    outcome = baselineConf[last] > maxObj ? { kind: 'no-match' } : { kind: 'time-out' };
  }

  return {
    full,
    inTop,
    sent,
    topObject,
    topSize,
    overlap,
    counter,
    discount,
    temp,
    baselineEvidence,
    baselineConf,
    mlh,
    objectBest,
    objectConf,
    sentCount,
    bestOutput,
    doneStep,
    firstSendStep,
    outcome,
  };
}

/** Human-readable outcome, used in the top bar, the experiment tests and the events list. */
export function outcomeLabel(o: Outcome): string {
  switch (o.kind) {
    case 'unique':
      return `Recognized ${o.object} at step ${o.step} (unique pose)`;
    case 'symmetric':
      return `Recognized ${o.object} at step ${o.step} (symmetric, ${o.poses} poses)`;
    case 'no-match':
      return 'No match: the baseline wins';
    case 'time-out':
      return 'Time out: never confident enough';
  }
}
