import { create } from 'zustand';
import type { EpisodeKnobs, Group, Knobs, Experiment } from '../engine/types';
import { BUILTIN_EXPERIMENTS, DEFAULT_EXPERIMENT_ID } from '../experiments/builtin';
import { blankExperiment, newGroup } from '../experiments/defaults';
import { LIMITS, uniqueName } from '../experiments/schema';
import { MAX_SAVED, readSavedExperiments, writeSavedExperiments } from '../experiments/storage';
import {
  hasSelected,
  idRule,
  onlyObject,
  toggleObjectHidden,
  withOnlyObject,
  withSelected,
} from './rules';
import { runSteps } from './run';
import { readStoredTheme, readSystemPrefersDark, resolveTheme } from '../theme/themeStorage';

export type Theme = 'light' | 'dark' | 'system';
export type KnobTab = 'confidence' | 'persistence' | 'gates' | 'sampling';
export type Show = 'top' | 'object' | 'all' | 'selection';
export type ColorBy = 'object' | 'group' | 'state';
export type TableTab = 'objects' | 'groups' | 'hypotheses' | 'selection' | 'events';
export type RowFilter = 'all' | 'topset' | 'sent' | 'deleted';
export type ModalKind =
  'experiments' | 'new' | 'saveAs' | 'rename' | 'export' | 'shortcuts' | 'equations';
export type SelectMode = 'replace' | 'add' | 'toggle';

export const KNOB_TABS: KnobTab[] = ['confidence', 'persistence', 'gates', 'sampling'];

export interface ViewState {
  show: Show;
  /** Object shown by "One object". */
  object: string;
  color: ColorBy;
  /**
   * Show rule (see engine/query.ts): the only record of which hypotheses are drawn. One object,
   * the object chips and Show: Selection edit this text, and read their state back from it.
   */
  query: string;
  /** Select rule: while it has text, the selection is whatever matches it at the cursor step. */
  selectRule: string;
  /** Cursor step: the table and the inspector read values here. */
  step: number;
}

export interface AppState {
  ui: {
    theme: Theme;
    systemPrefersDark: boolean;
    resolvedTheme: 'light' | 'dark';
    sidebarOpen: boolean;
    inspectorOpen: boolean;
    modal: ModalKind | null;
    knobTab: KnobTab;
    tableTab: TableTab;
    rowFilter: RowFilter;
    toast: string | null;
    playing: boolean;
  };
  /** The working copy everything is computed from. */
  experiment: Experiment;
  /** Pristine copy of the experiment that was loaded, to detect edits and to reset. */
  base: Experiment;
  saved: Experiment[];
  view: ViewState;
  groupId: string | null;
  /** Selected hypothesis ids, ascending. */
  selection: number[];
  primary: number | null;

  setTheme(theme: Theme): void;
  setSystemPrefersDark(v: boolean): void;
  toggleSidebar(): void;
  setUi(patch: Partial<AppState['ui']>): void;
  toast(text: string | null): void;

  loadExperiment(experiment: Experiment): void;
  resetExperiment(): void;
  setKnobs(patch: Partial<Knobs>): void;
  setEpisode(patch: Partial<EpisodeKnobs>): void;
  setSeed(seed: number): void;
  updateGroup(id: string, patch: Partial<Group>): void;
  addGroup(): void;
  duplicateGroup(id: string): void;
  removeGroup(id: string): void;
  /** Leave a group out of the episode without deleting it. At least one stays enabled. */
  setGroupEnabled(id: string, on: boolean): void;
  selectGroup(id: string | null): void;
  /** Create an experiment from scratch, store it and open it. */
  newExperiment(name: string, description: string): void;
  /** Store the edits of one of your own experiments. */
  saveExperiment(): void;
  /** Store the working copy as a new experiment of your own. */
  saveExperimentAs(name: string, description: string): void;
  /** Rename one of your own experiments; unsaved edits stay unsaved. */
  renameExperiment(name: string, description: string): void;
  /** Add an experiment read from a file to your own and open it. */
  importExperiment(experiment: Experiment): void;
  deleteSaved(id: string): void;

  setView(patch: Partial<ViewState>): void;
  setStep(step: number): void;
  /** Object chip: hide or show one object by editing the Show rule. */
  toggleObject(object: string): void;
  /** Select by hand; the Select rule becomes the id list (or empty for a long one). */
  select(ids: number[], mode?: SelectMode, primary?: number | null): void;
  /** Type or set the Select rule; an empty rule clears the selection. */
  setSelectRule(rule: string): void;
  /** The ids matching the Select rule right now; called when the rule, the step or the data change. */
  applySelectRule(ids: number[]): void;
  clearSelection(): void;
}

function uniqueSorted(ids: number[]): number[] {
  return Array.from(new Set(ids)).sort((a, b) => a - b);
}

const clampStep = (step: number, steps: number) => Math.max(0, Math.min(steps, Math.round(step)));

/** State reset whenever the generated hypotheses change (ids are no longer the same hypotheses). */
function freshIds() {
  return { selection: [] as number[], primary: null };
}

/** Objects in the order the episode lists them. */
function objectsOf(e: Experiment): string[] {
  const out: string[] = [];
  for (const g of e.groups) if (g.enabled !== false && !out.includes(g.object)) out.push(g.object);
  return out;
}

/** Keep the Show mode true to the Show rule after the rule changed. */
function settle(view: ViewState, objects: string[]): ViewState {
  if (view.show === 'object') {
    const object = onlyObject(view.query, objects);
    if (object !== null) return { ...view, object };
    return { ...view, show: 'all', color: view.color === 'group' ? 'object' : view.color };
  }
  if (view.show === 'selection' && !hasSelected(view.query)) return { ...view, show: 'all' };
  return view;
}

/** Nothing selected: nothing can be drawn "selected only". */
function dropSelected(view: ViewState): ViewState {
  return {
    ...view,
    query: withSelected(view.query, false),
    show: view.show === 'selection' ? 'all' : view.show,
  };
}

const sameIds = (a: number[], b: number[]) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

function initialView(p: Experiment): ViewState {
  return {
    show: 'top',
    object: p.groups[0]?.object ?? '',
    color: 'object',
    query: '',
    selectRule: '',
    step: Math.min(runSteps(p), 13),
  };
}

const newId = () => `user:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const cleanText = (v: string) => v.trim().slice(0, LIMITS.text);
/** A name no built-in or stored experiment has yet. */
function freeName(name: string, saved: Experiment[]): string {
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, LIMITS.name) || 'experiment';
  return uniqueName(
    clean,
    [...BUILTIN_EXPERIMENTS, ...saved].map((p) => p.name),
  );
}

/** `storage` is injectable so tests get an isolated store. */
export function createAppStore(storage?: Storage) {
  const start =
    BUILTIN_EXPERIMENTS.find((p) => p.id === DEFAULT_EXPERIMENT_ID) ?? BUILTIN_EXPERIMENTS[0];
  const theme = readStoredTheme();
  const systemPrefersDark = readSystemPrefersDark();
  return create<AppState>()((set, get) => {
    /** Change the rules that generate hypotheses. */
    const regen = (patch: Partial<Experiment>) => {
      const s = get();
      const experiment = { ...s.experiment, ...patch };
      const active = experiment.groups.filter((g) => g.enabled !== false);
      const objects = new Set(active.map((g) => g.object));
      set({
        experiment,
        ...freshIds(),
        view: settle(
          {
            ...dropSelected(s.view),
            // An id list names hypotheses that no longer exist; a rule by name is applied again.
            selectRule: s.view.selectRule.startsWith('#') ? '' : s.view.selectRule,
            step: clampStep(s.view.step, runSteps(experiment)),
            object: objects.has(s.view.object) ? s.view.object : (active[0]?.object ?? ''),
          },
          objectsOf(experiment),
        ),
      });
    };
    /** Store the user's experiments; on refusal nothing changes and a message is shown. */
    const persist = (saved: Experiment[]): boolean => {
      if (saved.length > MAX_SAVED) {
        get().toast(`At most ${MAX_SAVED} experiments of your own. Delete one first.`);
        return false;
      }
      if (!writeSavedExperiments(saved, storage)) {
        get().toast('This browser refused to store the experiment. Export it instead.');
        return false;
      }
      set({ saved });
      return true;
    };
    return {
      ui: {
        theme,
        systemPrefersDark,
        resolvedTheme: resolveTheme(theme, systemPrefersDark),
        sidebarOpen: typeof innerWidth !== 'number' || innerWidth >= 900,
        inspectorOpen: true,
        modal: null,
        knobTab: 'confidence',
        tableTab: 'groups',
        rowFilter: 'all',
        toast: null,
        playing: false,
      },
      experiment: start,
      base: start,
      saved: readSavedExperiments(storage),
      view: initialView(start),
      groupId: null,
      ...freshIds(),

      setTheme: (t) =>
        set((s) => ({
          ui: { ...s.ui, theme: t, resolvedTheme: resolveTheme(t, s.ui.systemPrefersDark) },
        })),
      setSystemPrefersDark: (v) =>
        set((s) => ({
          ui: { ...s.ui, systemPrefersDark: v, resolvedTheme: resolveTheme(s.ui.theme, v) },
        })),
      toggleSidebar: () => set((s) => ({ ui: { ...s.ui, sidebarOpen: !s.ui.sidebarOpen } })),
      setUi: (patch) => set((s) => ({ ui: { ...s.ui, ...patch } })),
      toast: (text) => set((s) => ({ ui: { ...s.ui, toast: text } })),

      loadExperiment: (experiment) =>
        set((s) => ({
          experiment,
          base: experiment,
          view: initialView(experiment),
          groupId: null,
          ...freshIds(),
          ui: { ...s.ui, modal: null, playing: false },
        })),
      resetExperiment: () => get().loadExperiment(get().base),
      setKnobs: (patch) =>
        set((s) => {
          const experiment = { ...s.experiment, knobs: { ...s.experiment.knobs, ...patch } };
          // The episode ends where the done gate opens, which the knobs move.
          const step = clampStep(s.view.step, runSteps(experiment));
          return { experiment, view: step === s.view.step ? s.view : { ...s.view, step } };
        }),
      setEpisode: (patch) => regen({ episode: { ...get().experiment.episode, ...patch } }),
      setSeed: (seed) => regen({ seed: Math.max(0, Math.round(seed)) }),
      updateGroup: (id, patch) => {
        const groups = get().experiment.groups.map((g) => (g.id === id ? { ...g, ...patch } : g));
        const total = groups.reduce((n, g) => n + g.count, 0);
        if (total > LIMITS.total) {
          get().toast(`At most ${LIMITS.total.toLocaleString('en-US')} hypotheses in total.`);
          return;
        }
        regen({ groups });
      },
      addGroup: () => {
        const s = get();
        if (s.experiment.groups.length >= LIMITS.groups) return;
        const ids = new Set(s.experiment.groups.map((g) => g.id));
        let n = s.experiment.groups.length + 1;
        while (ids.has(`group-${n}`)) n++;
        const g = newGroup(`group-${n}`, s.view.object || 'object');
        regen({ groups: [...s.experiment.groups, g] });
        set({ groupId: g.id });
      },
      duplicateGroup: (id) => {
        const s = get();
        const src = s.experiment.groups.find((g) => g.id === id);
        if (!src || s.experiment.groups.length >= LIMITS.groups) return;
        const ids = new Set(s.experiment.groups.map((g) => g.id));
        let n = 2;
        while (ids.has(`${id}-${n}`)) n++;
        const copy = { ...src, id: `${id}-${n}`, name: `${src.name} copy` };
        const at = s.experiment.groups.indexOf(src);
        const groups = [
          ...s.experiment.groups.slice(0, at + 1),
          copy,
          ...s.experiment.groups.slice(at + 1),
        ];
        if (groups.reduce((t, g) => t + g.count, 0) > LIMITS.total) return;
        regen({ groups });
        set({ groupId: copy.id });
      },
      removeGroup: (id) => {
        const s = get();
        if (s.experiment.groups.length <= 1) return;
        const groups = s.experiment.groups.filter((g) => g.id !== id);
        regen({ groups });
        if (s.groupId === id) set({ groupId: null });
      },
      selectGroup: (id) => set({ groupId: id }),
      setGroupEnabled: (id, on) => {
        const groups = get().experiment.groups.map((g) => {
          if (g.id !== id) return g;
          const next = { ...g };
          if (on) delete next.enabled;
          else next.enabled = false;
          return next;
        });
        if (!groups.some((g) => g.enabled !== false)) return;
        regen({ groups });
      },
      newExperiment: (name, description) => {
        const e = blankExperiment(newId(), freeName(name, get().saved), cleanText(description));
        if (!persist([...get().saved, e])) return;
        get().loadExperiment(e);
        set({ groupId: e.groups[0].id });
      },
      saveExperiment: () => {
        const s = get();
        if (!s.saved.some((p) => p.id === s.experiment.id)) return;
        if (!persist(s.saved.map((p) => (p.id === s.experiment.id ? s.experiment : p)))) return;
        set({ base: s.experiment });
        s.toast(`Saved "${s.experiment.name}".`);
      },
      saveExperimentAs: (name, description) => {
        const s = get();
        const e: Experiment = {
          ...s.experiment,
          id: newId(),
          name: freeName(name, s.saved),
          description: cleanText(description),
        };
        if (!persist([...s.saved, e])) return;
        set({ experiment: e, base: e, ui: { ...get().ui, modal: null } });
        s.toast(`Saved "${e.name}" in My experiments.`);
      },
      renameExperiment: (name, description) => {
        const s = get();
        const id = s.experiment.id;
        if (!s.saved.some((p) => p.id === id)) return;
        const patch = {
          name: freeName(
            name,
            s.saved.filter((p) => p.id !== id),
          ),
          description: cleanText(description),
        };
        if (!persist(s.saved.map((p) => (p.id === id ? { ...p, ...patch } : p)))) return;
        set({
          experiment: { ...s.experiment, ...patch },
          base: { ...s.base, ...patch },
          ui: { ...get().ui, modal: null },
        });
      },
      importExperiment: (experiment) => {
        const s = get();
        const e = { ...experiment, id: newId(), name: freeName(experiment.name, s.saved) };
        if (!persist([...s.saved, e])) return;
        s.loadExperiment(e);
        s.toast(`Imported "${e.name}" into My experiments.`);
      },
      deleteSaved: (id) => {
        const s = get();
        if (!persist(s.saved.filter((p) => p.id !== id))) return;
        if (s.base.id === id) s.loadExperiment(start);
      },

      setView: (patch) =>
        set((s) => {
          let view = { ...s.view, ...patch };
          if (patch.show !== undefined && patch.show !== s.view.show) {
            const query = withSelected(view.query, view.show === 'selection');
            view.query = withOnlyObject(query, view.show === 'object' ? view.object : null);
          } else if (patch.object !== undefined && view.show === 'object') {
            view.query = withOnlyObject(view.query, view.object);
          } else if (patch.query !== undefined) {
            view = settle(view, objectsOf(s.experiment));
          }
          // One object is most useful split by group; coming back, split by object again.
          if (
            patch.show === 'object' &&
            s.view.show !== 'object' &&
            patch.color === undefined &&
            view.color === 'object'
          ) {
            view.color = 'group';
          }
          if (
            patch.show !== undefined &&
            patch.show !== 'object' &&
            s.view.show === 'object' &&
            patch.color === undefined &&
            view.color === 'group'
          ) {
            view.color = 'object';
          }
          return { view };
        }),
      setStep: (step) =>
        set((s) => ({ view: { ...s.view, step: clampStep(step, runSteps(s.experiment)) } })),
      toggleObject: (object) =>
        set((s) => {
          const objects = objectsOf(s.experiment);
          const query =
            s.view.show === 'object'
              ? withOnlyObject(s.view.query, object)
              : toggleObjectHidden(s.view.query, object, objects);
          return { view: settle({ ...s.view, query }, objects) };
        }),
      select: (ids, mode = 'replace', primary) =>
        set((s) => {
          let selection: number[];
          if (mode === 'replace') selection = uniqueSorted(ids);
          else if (mode === 'add') selection = uniqueSorted([...s.selection, ...ids]);
          else {
            const cur = new Set(s.selection);
            for (const id of ids) {
              if (cur.has(id)) cur.delete(id);
              else cur.add(id);
            }
            selection = Array.from(cur).sort((a, b) => a - b);
          }
          let p = primary === undefined ? s.primary : primary;
          if (p === null || !selection.includes(p))
            p =
              selection.length > 0
                ? (ids.find((i) => selection.includes(i)) ?? selection[0])
                : null;
          const base = selection.length === 0 ? dropSelected(s.view) : s.view;
          // Stepping through the same selection (inspector arrows) keeps the rule that made it.
          const selectRule = sameIds(selection, s.selection) ? base.selectRule : idRule(selection);
          return { selection, primary: p, view: { ...base, selectRule } };
        }),
      setSelectRule: (rule) => {
        if (rule.trim() === '') get().clearSelection();
        else set((s) => ({ view: { ...s.view, selectRule: rule } }));
      },
      applySelectRule: (ids) =>
        set((s) => {
          if (sameIds(ids, s.selection)) return s;
          const primary =
            s.primary !== null && ids.includes(s.primary) ? s.primary : (ids[0] ?? null);
          return { selection: ids, primary };
        }),
      clearSelection: () =>
        set((s) => ({
          selection: [],
          primary: null,
          view: { ...dropSelected(s.view), selectRule: '' },
        })),
    };
  });
}

export const useAppStore = createAppStore();

/** True when the working experiment differs from the one that was loaded. */
export function isEdited(s: Pick<AppState, 'experiment' | 'base'>): boolean {
  const a = s.experiment;
  const b = s.base;
  return (
    a.groups !== b.groups || a.knobs !== b.knobs || a.episode !== b.episode || a.seed !== b.seed
  );
}

/** True for experiments the user created or imported; built-in ones cannot be overwritten. */
export function isOwn(s: Pick<AppState, 'experiment' | 'saved'>): boolean {
  return s.saved.some((p) => p.id === s.experiment.id);
}
