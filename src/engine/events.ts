import { outcomeLabel } from './confidence';
import type { Episode, Result, SimEvent } from './types';

const n = (v: number) => v.toLocaleString('en-US');

/** The notable moments of an episode, in step order: what the timeline marks and the Events tab list. */
export function buildEvents(ep: Episode, res: Result, settleSteps: number): SimEvent[] {
  const out: SimEvent[] = [];
  const { width } = ep;
  for (let t = 1; t < width; t++) {
    if (ep.burst[t] === 1 && ep.burst[t - 1] === 0) {
      out.push({ step: t, kind: 'burst', text: 'Sampling burst starts' });
    }
    if (ep.bornAt[t] > 0)
      out.push({ step: t, kind: 'born', text: `${n(ep.bornAt[t])} hypotheses added` });
    if (ep.deletedAt[t] > 0) {
      const share = ep.deletedAt[t] / Math.max(1, ep.alive[t - 1]);
      out.push({
        step: t,
        kind: 'deletion',
        text: `${n(ep.deletedAt[t])} hypotheses deleted (${share < 0.01 ? 'under 1' : Math.round(share * 100)}% of those alive)`,
      });
    }
    const size = res.topSize[t];
    const prevSize = res.topSize[t - 1];
    const obj = res.topObject[t] >= 0 ? ep.objects[res.topObject[t]] : '';
    if (size > 0 && prevSize === 0) {
      out.push({ step: t, kind: 'topset-start', text: `Top set forms: ${n(size)} of ${obj}` });
    } else if (size > 0 && prevSize > 0 && res.topObject[t] !== res.topObject[t - 1]) {
      out.push({ step: t, kind: 'topset-switch', text: `Top set switches to ${obj} (${n(size)})` });
    } else if (size === 0 && prevSize > 0) {
      out.push({ step: t, kind: 'topset-empty', text: 'Top set becomes empty' });
    }
    if (res.counter[t] === 0 && res.counter[t - 1] > 0) {
      out.push({
        step: t,
        kind: 'counter-reset',
        text: `Counter resets (was ${res.counter[t - 1]})`,
      });
    }
    if (res.counter[t] >= settleSteps && res.counter[t - 1] < settleSteps) {
      out.push({
        step: t,
        kind: 'settled',
        text: `Top set settled (${settleSteps} steps unchanged)`,
      });
    }
    if (t === res.firstSendStep) {
      out.push({
        step: t,
        kind: 'first-send',
        text: `First message sent (${n(res.sentCount[t])} hypotheses)`,
      });
    }
    if (t === res.doneStep) out.push({ step: t, kind: 'done', text: outcomeLabel(res.outcome) });
  }
  return out;
}
