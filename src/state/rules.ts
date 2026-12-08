import { splitRule } from '../engine/query';

/*
 * Edits of the Show rule made by the controls around it (Show mode, object chips), and what
 * those controls read back from it. The rule text is the only record of what is drawn.
 */

/** Exact-name term value: object:"mug". */
export const quoted = (name: string) => `"${name.toLowerCase()}"`;

const SELECTED = 'selected';
const isOnly = (term: string) => /^object:/i.test(term);
const join = (terms: string[]) => terms.join(' ');

function matches(term: string, name: string): boolean {
  const val = term.replace(/^-?object:/i, '').toLowerCase();
  const exact = /^".*"$/.test(val);
  return exact ? name.toLowerCase() === val.slice(1, -1) : name.toLowerCase().includes(val);
}

/** Per object: do the object terms of the rule let it through? */
export function objectsShown(rule: string, objects: string[]): boolean[] {
  const terms = splitRule(rule).filter((t) => /^-?object:/i.test(t));
  return objects.map((o) =>
    terms.every((t) => (t.startsWith('-') ? !matches(t, o) : matches(t, o))),
  );
}

/** The object of "One object": the rule has exactly one `object:` term and it names one object. */
export function onlyObject(rule: string, objects: string[]): string | null {
  const terms = splitRule(rule).filter(isOnly);
  if (terms.length !== 1) return null;
  const hits = objects.filter((o) => matches(terms[0], o));
  return hits.length === 1 ? hits[0] : null;
}

/** Replace every `object:` term by one for `name` (or by none). */
export function withOnlyObject(rule: string, name: string | null): string {
  const rest = splitRule(rule).filter((t) => !isOnly(t));
  return join(name === null ? rest : [`object:${quoted(name)}`, ...rest]);
}

/** Chip click: hide a shown object, or bring back one that a `-object:` term hides. */
export function toggleObjectHidden(rule: string, name: string, objects: string[]): string {
  const terms = splitRule(rule);
  const hiding = terms.filter((t) => /^-object:/i.test(t) && matches(t, name));
  if (hiding.length > 0) return join(terms.filter((t) => !hiding.includes(t)));
  if (!objectsShown(rule, objects)[objects.indexOf(name)]) return rule;
  return join([...terms, `-object:${quoted(name)}`]);
}

export function hasSelected(rule: string): boolean {
  return splitRule(rule).some((t) => t.toLowerCase() === SELECTED);
}

export function withSelected(rule: string, on: boolean): string {
  const rest = splitRule(rule).filter((t) => t.toLowerCase() !== SELECTED);
  return join(on ? [...rest, SELECTED] : rest);
}

/** Longest hand-picked selection that is written into the Select box as an id list. */
export const MAX_LISTED_IDS = 20;

/** The Select rule of a selection made by clicking or dragging: `#3,17,40`, or nothing when long. */
export function idRule(ids: number[]): string {
  return ids.length > 0 && ids.length <= MAX_LISTED_IDS ? `#${ids.join(',')}` : '';
}
