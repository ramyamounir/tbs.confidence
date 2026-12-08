import { stateAt, valueAt } from './summarize';
import type { Episode, Result } from './types';

/*
 * Rule language of the Show and Select boxes. Space-separated terms, all must hold:
 *   object:mug   group:similar   state:sent   (state: alive | held | sent | deleted)
 *   object:"mug"   group:"mug similar poses"   (quoted: the exact name, spaces allowed)
 *   topset   entered   left   sent   alive   deleted   selected
 *   ev>10   full>=0.5   out<0.3   born>5   died=9   #17   #3,17,40 (ids)
 * Values are read at the cursor step. A leading "-" negates a term.
 */

/** Split a rule into terms; a quoted value keeps its spaces. */
export function splitRule(text: string): string[] {
  return text.match(/-?(?:[a-z]+:)?"[^"]*"|\S+/gi) ?? [];
}

type Test = (h: number, t: number) => boolean;

export interface Query {
  /** null for an empty query (everything passes). */
  test: Test | null;
  error: string | null;
}

const OPS: Record<string, (a: number, b: number) => boolean> = {
  '>': (a, b) => a > b,
  '>=': (a, b) => a >= b,
  '<': (a, b) => a < b,
  '<=': (a, b) => a <= b,
  '=': (a, b) => Math.abs(a - b) < 1e-9,
};

/** `selection` gives meaning to the term `selected`; without it that term is an error. */
export function parseQuery(
  text: string,
  ep: Episode,
  res: Result,
  selection: ReadonlySet<number> | null = null,
): Query {
  const terms = splitRule(text.toLowerCase());
  if (terms.length === 0) return { test: null, error: null };
  const tests: Test[] = [];
  for (const raw of terms) {
    const neg = raw.startsWith('-') && raw.length > 1;
    const term = neg ? raw.slice(1) : raw;
    let test: Test | null = null;
    const kv = /^(object|group|state):(.+)$/.exec(term);
    const cmp = /^(ev|evidence|full|out|output|born|died)(>=|<=|>|<|=)(-?\d+(?:\.\d+)?)$/.exec(
      term,
    );
    const id = /^#(\d+(?:,\d+)*)$/.exec(term);
    if (kv) {
      const key = kv[1];
      const exact = /^".*"$/.exec(kv[2]) !== null;
      const val = exact ? kv[2].slice(1, -1) : kv[2];
      const match = (name: string) =>
        exact ? name.toLowerCase() === val : name.toLowerCase().includes(val);
      if (key === 'object') {
        const hit = ep.objects.map(match);
        if (!hit.includes(true)) return { test: null, error: `No object matches "${val}"` };
        test = (h) => hit[ep.objectOf[h]];
      } else if (key === 'group') {
        const hit = ep.groups.map((g) => match(g.name));
        if (!hit.includes(true)) return { test: null, error: `No group matches "${val}"` };
        test = (h) => hit[ep.groupOf[h]];
      } else {
        if (!['alive', 'held', 'sent', 'deleted', 'unborn'].includes(val)) {
          return { test: null, error: `Unknown state "${val}"` };
        }
        test = (h, t) => stateAt(ep, res, h, t) === val;
      }
    } else if (cmp) {
      const [, key, op, num] = cmp;
      const b = Number(num);
      const f = OPS[op];
      if (key === 'born') test = (h) => f(ep.birth[h], b);
      else if (key === 'died') test = (h) => ep.death[h] >= 0 && f(ep.death[h], b);
      else {
        const metric = key.startsWith('ev') ? 'evidence' : key === 'full' ? 'full' : 'output';
        test = (h, t) => {
          const v = valueAt(ep, res, metric, h, t);
          return v === v && f(v, b);
        };
      }
    } else if (id) {
      const want = new Set(id[1].split(',').map(Number));
      test = (h) => want.has(h);
    } else if (term === 'selected') {
      if (!selection) return { test: null, error: '"selected" cannot be used here' };
      test = (h) => selection.has(h);
    } else if (term === 'topset') {
      test = (h, t) => res.inTop[h * ep.width + t] === 1;
    } else if (term === 'entered' || term === 'left') {
      const now = term === 'entered' ? 1 : 0;
      test = (h, t) =>
        t > 0 && res.inTop[h * ep.width + t] === now && res.inTop[h * ep.width + t - 1] === 1 - now;
    } else if (term === 'sent') {
      test = (h, t) => res.sent[h * ep.width + t] === 1;
    } else if (term === 'alive') {
      test = (h, t) => {
        const e = ep.evidence[h * ep.width + t];
        return e === e;
      };
    } else if (term === 'deleted') {
      test = (h, t) => ep.death[h] >= 0 && t >= ep.death[h];
    } else {
      return { test: null, error: `Cannot read "${raw}"` };
    }
    const base = test;
    tests.push(neg ? (h, t) => !base(h, t) : base);
  }
  return { test: (h, t) => tests.every((f) => f(h, t)), error: null };
}

/** Ids passing the query at step t. */
export function runQuery(q: Query, ep: Episode, t: number): number[] {
  const out: number[] = [];
  if (!q.test) return out;
  for (let h = 0; h < ep.count; h++) if (q.test(h, t)) out.push(h);
  return out;
}
