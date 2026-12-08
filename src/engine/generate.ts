import { makeRng, mixSeed } from './prng';
import {
  STEP_EVIDENCE_MAX,
  STEP_EVIDENCE_MIN,
  type Episode,
  type EpisodeKnobs,
  type Group,
} from './types';

interface Hyp {
  group: number;
  birth: number;
  death: number;
  rate: number;
  rng: ReturnType<typeof makeRng>;
  row: Float32Array;
  /** Steps lived. */
  age: number;
  /** Ring buffer of the last `slopeWindow` deltas. */
  deltas: Float32Array;
  sum: number;
}

/** How many of a group's hypotheses are born at each step for a `range` birth. */
function spread(count: number, slots: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < slots; i++) {
    out.push(Math.floor(((i + 1) * count) / slots) - Math.floor((i * count) / slots));
  }
  return out;
}

/**
 * Simulate the evidence of every hypothesis. Follows Monty's rules: per-step evidence is clamped
 * to [-1, 2]; the slope is the mean evidence change over the last `slopeWindow` steps; a hypothesis
 * at least `minAge` steps old is deleted when its slope is below `deletionSlope`; a sampling burst starts
 * when the best slope falls below `burstSlope` and lasts `burstDuration` steps.
 */
export function generate(allGroups: Group[], episode: EpisodeKnobs, seed: number): Episode {
  const groups = allGroups.filter((g) => g.enabled !== false);
  const steps = Math.max(1, Math.floor(episode.steps));
  const width = steps + 1;
  const objects: string[] = [];
  for (const g of groups) if (!objects.includes(g.object)) objects.push(g.object);
  const slopeWindow = Math.max(1, Math.floor(episode.slopeWindow));
  const minAge = Math.max(1, Math.floor(episode.minAge));
  const burst = new Uint8Array(width);
  const hyps: Hyp[] = [];
  const made = groups.map(() => 0);

  const spawn = (gi: number, t: number, n: number) => {
    const g = groups[gi];
    for (let k = 0; k < n; k++) {
      const rng = makeRng(mixSeed(seed, gi, made[gi]++));
      const row = new Float32Array(width).fill(NaN);
      row[t] = g.startEvidence;
      hyps.push({
        group: gi,
        birth: t,
        death: -1,
        rate: g.rateSpread * rng.normal(),
        rng,
        row,
        age: 0,
        deltas: new Float32Array(slopeWindow),
        sum: 0,
      });
    }
  };

  const rangePlan = groups.map((g) => {
    if (g.born.kind !== 'range') return null;
    const from = Math.max(0, Math.min(steps, Math.floor(g.born.from)));
    const to = Math.max(from, Math.min(steps, Math.floor(g.born.to)));
    return { from, per: spread(g.count, to - from + 1) };
  });
  const burstGroups = groups
    .map((g, i) => (g.born.kind === 'burst' ? i : -1))
    .filter((i) => i >= 0);
  const perBurstStep = (gi: number, k: number) =>
    spread(groups[gi].count, Math.max(1, episode.burstDuration))[k] ?? 0;

  groups.forEach((g, gi) => {
    if (g.born.kind === 'start') spawn(gi, 0, g.count);
    else if (g.born.kind === 'range' && rangePlan[gi]!.from === 0)
      spawn(gi, 0, rangePlan[gi]!.per[0]);
  });

  let burstLeft = 0;
  let burstIndex = 0;
  for (let t = 1; t <= steps; t++) {
    let bestSlope = -Infinity;
    let aliveOld = 0;
    const n = hyps.length;
    for (let i = 0; i < n; i++) {
      const h = hyps[i];
      if (h.death >= 0) continue;
      const prev = h.row[t - 1];
      const g = groups[h.group];
      const mean = g.rateChange && t >= g.rateChange.step ? g.rateChange.rateMean : g.rateMean;
      let delta = mean + h.rate + g.noise * h.rng.normal();
      if (delta < STEP_EVIDENCE_MIN) delta = STEP_EVIDENCE_MIN;
      else if (delta > STEP_EVIDENCE_MAX) delta = STEP_EVIDENCE_MAX;
      const slot = h.age % slopeWindow;
      h.sum += delta - (h.age >= slopeWindow ? h.deltas[slot] : 0);
      h.deltas[slot] = delta;
      h.age++;
      const slope = h.sum / Math.min(h.age, slopeWindow);
      if (h.age >= minAge) {
        aliveOld++;
        if (episode.deletionEnabled && slope < episode.deletionSlope) {
          h.death = t;
          continue;
        }
        if (slope > bestSlope) bestSlope = slope;
      }
      h.row[t] = prev + delta;
    }
    // Births happen after the update, so a hypothesis born at t starts with its start evidence.
    groups.forEach((_g, gi) => {
      const plan = rangePlan[gi];
      if (!plan || t < plan.from) return;
      const k = t - plan.from;
      if (k < plan.per.length && plan.per[k] > 0) spawn(gi, t, plan.per[k]);
    });
    if (burstGroups.length > 0) {
      if (burstLeft === 0 && aliveOld > 0 && bestSlope < episode.burstSlope) {
        burstLeft = Math.max(1, Math.floor(episode.burstDuration));
        burstIndex = 0;
      } else if (burstLeft === 0 && aliveOld === 0 && hyps.every((h) => h.death >= 0)) {
        burstLeft = Math.max(1, Math.floor(episode.burstDuration));
        burstIndex = 0;
      }
      if (burstLeft > 0) {
        burst[t] = 1;
        for (const gi of burstGroups) spawn(gi, t, perBurstStep(gi, burstIndex));
        burstIndex++;
        burstLeft--;
      }
    }
  }

  const count = hyps.length;
  const evidence = new Float32Array(count * width);
  const groupOf = new Uint16Array(count);
  const objectOf = new Uint8Array(count);
  const birth = new Int32Array(count);
  const death = new Int32Array(count);
  const groupObject = new Uint8Array(groups.length);
  groups.forEach((g, gi) => (groupObject[gi] = objects.indexOf(g.object)));
  const bornAt = new Int32Array(width);
  const deletedAt = new Int32Array(width);
  const aliveByObject = new Int32Array(objects.length * width);
  const alive = new Int32Array(width);
  // Stable order: by group, then by birth order (ids stay put when another group changes size... within a group).
  const order = hyps.map((_, i) => i).sort((a, b) => hyps[a].group - hyps[b].group || a - b);
  order.forEach((src, h) => {
    const hyp = hyps[src];
    evidence.set(hyp.row, h * width);
    groupOf[h] = hyp.group;
    const o = groupObject[hyp.group];
    objectOf[h] = o;
    birth[h] = hyp.birth;
    death[h] = hyp.death;
    bornAt[hyp.birth]++;
    if (hyp.death >= 0) deletedAt[hyp.death]++;
    const end = hyp.death >= 0 ? hyp.death : width;
    for (let t = hyp.birth; t < end; t++) {
      aliveByObject[o * width + t]++;
      alive[t]++;
    }
  });
  return {
    steps,
    width,
    count,
    objects,
    groups,
    evidence,
    groupOf,
    objectOf,
    groupObject,
    birth,
    death,
    burst,
    bornAt,
    deletedAt,
    aliveByObject,
    alive,
  };
}
