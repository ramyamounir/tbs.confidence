import type { Episode, Result } from '../engine/types';

export interface QuickSet {
  key: string;
  label: string;
  description: string;
  /** The same set as a Select rule, when the rule language can say it. */
  rule?(t: number): string;
  ids(ep: Episode, res: Result, t: number): number[];
}

const where = (ep: Episode, test: (h: number) => boolean): number[] => {
  const out: number[] = [];
  for (let h = 0; h < ep.count; h++) if (test(h)) out.push(h);
  return out;
};

/** One-click selections, all read at the cursor step. */
export const QUICK_SETS: QuickSet[] = [
  {
    key: 'topset',
    rule: () => 'topset',
    label: 'Top set now',
    description: 'Every hypothesis in the top set',
    ids: (ep, res, t) => where(ep, (h) => res.inTop[h * ep.width + t] === 1),
  },
  {
    key: 'entered',
    rule: () => 'entered',
    label: 'Entered the top set at this step',
    description: 'In the set now, not one step earlier',
    ids: (ep, res, t) =>
      where(
        ep,
        (h) => t > 0 && res.inTop[h * ep.width + t] === 1 && res.inTop[h * ep.width + t - 1] === 0,
      ),
  },
  {
    key: 'left',
    rule: () => 'left',
    label: 'Left the top set at this step',
    description: 'In the set one step earlier, not now',
    ids: (ep, res, t) =>
      where(
        ep,
        (h) => t > 0 && res.inTop[h * ep.width + t] === 0 && res.inTop[h * ep.width + t - 1] === 1,
      ),
  },
  {
    key: 'sent',
    rule: () => 'sent',
    label: 'Sent now',
    description: 'Output confidence passes the send gate',
    ids: (ep, res, t) => where(ep, (h) => res.sent[h * ep.width + t] === 1),
  },
  {
    key: 'held',
    rule: () => 'state:held',
    label: 'Held back by the discount',
    description: 'In the top set, but output is below τ_send',
    ids: (ep, res, t) =>
      where(ep, (h) => {
        const i = h * ep.width + t;
        const e = ep.evidence[i];
        return e === e && res.sent[i] === 0 && res.inTop[i] === 1;
      }),
  },
  {
    key: 'deleted',
    rule: (t) => `died=${t}`,
    label: 'Deleted at this step',
    description: 'Slope fell below the deletion threshold',
    ids: (ep, _res, t) => where(ep, (h) => ep.death[h] === t),
  },
  {
    key: 'born',
    rule: (t) => `born=${t}`,
    label: 'Added at this step',
    description: 'Born here (burst or step range)',
    ids: (ep, _res, t) => where(ep, (h) => t > 0 && ep.birth[h] === t),
  },
  {
    key: 'best',
    label: 'Best hypothesis of each object',
    description: 'Highest evidence per object',
    ids: (ep, _res, t) => {
      const best = ep.objects.map(() => -1);
      for (let h = 0; h < ep.count; h++) {
        const e = ep.evidence[h * ep.width + t];
        if (e !== e) continue;
        const o = ep.objectOf[h];
        if (best[o] < 0 || e > ep.evidence[best[o] * ep.width + t]) best[o] = h;
      }
      return best.filter((h) => h >= 0);
    },
  },
  {
    key: 'top10',
    label: 'Top 10 of each group',
    description: 'Highest evidence per group',
    ids: (ep, _res, t) => {
      const per: number[][] = ep.groups.map(() => []);
      for (let h = 0; h < ep.count; h++) {
        const e = ep.evidence[h * ep.width + t];
        if (e === e) per[ep.groupOf[h]].push(h);
      }
      return per.flatMap((ids) =>
        ids
          .sort((a, b) => ep.evidence[b * ep.width + t] - ep.evidence[a * ep.width + t])
          .slice(0, 10),
      );
    },
  },
];
