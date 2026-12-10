// Dev helper: print the per-step story of each built-in experiment.  npx tsx scripts/story.ts [id]
import { computeConfidence, outcomeLabel } from '../src/engine/confidence';
import { buildEvents } from '../src/engine/events';
import { generate } from '../src/engine/generate';
import { BUILTIN_EXPERIMENTS } from '../src/experiments/builtin';

const only = process.argv[2];
for (const p of BUILTIN_EXPERIMENTS) {
  if (only && p.id !== only) continue;
  const t0 = performance.now();
  const ep = generate(p.groups, p.episode, p.seed);
  const t1 = performance.now();
  const r = computeConfidence(ep, p.knobs);
  const t2 = performance.now();
  console.log(
    `\n== ${p.id}: ${ep.count} hyps, gen ${(t1 - t0).toFixed(0)}ms conf ${(t2 - t1).toFixed(0)}ms -> ${outcomeLabel(r.outcome)}`,
  );
  const rows: string[] = [];
  for (let t = 0; t < ep.width; t++) {
    const o = r.topObject[t];
    rows.push(
      `${String(t).padStart(2)} alive ${String(ep.alive[t]).padStart(5)} top ${(o >= 0 ? ep.objects[o] : '-').padEnd(5)} conf ${(o >= 0 ? r.objectConf[o * ep.width + t] : 0).toFixed(2)} ph ${r.baselineConf[t].toFixed(2)} set ${String(r.topSize[t]).padStart(4)} ov ${Number.isNaN(r.overlap[t]) ? ' -  ' : r.overlap[t].toFixed(2)} c ${r.counter[t]} disc ${r.discount[t].toFixed(2)} out ${r.bestOutput[t].toFixed(2)} sent ${r.sentCount[t]}`,
    );
  }
  if (only) console.log(rows.join('\n'));
  for (const e of buildEvents(ep, r, p.knobs.settleSteps))
    if (e.kind !== 'born') console.log(`   ${e.step}: ${e.text}`);
}
