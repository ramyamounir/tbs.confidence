import { describe, expect, it } from 'vitest';
import { BUILTIN_EXPERIMENTS } from '../experiments/builtin';
import { parseExperimentText, serializeExperiment } from '../experiments/schema';
import { readSavedExperiments } from '../experiments/storage';
import { createAppStore, isEdited, isOwn } from './store';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  } as unknown as Storage;
}

describe('experiments of the user', () => {
  it('creates one from scratch, stores it and opens it', () => {
    const storage = memoryStorage();
    const store = createAppStore(storage);
    store.getState().newExperiment('  edge case  ', 'what it shows');
    const s = store.getState();
    expect(s.experiment.name).toBe('edge case');
    expect(s.experiment.groups).toHaveLength(1);
    expect(isOwn(s)).toBe(true);
    expect(isEdited(s)).toBe(false);
    expect(readSavedExperiments(storage)).toEqual([s.experiment]);
  });

  it('never overwrites a built-in experiment', () => {
    const storage = memoryStorage();
    const store = createAppStore(storage);
    const builtin = store.getState().experiment;
    store.getState().setKnobs({ tauSend: 0.3 });
    store.getState().saveExperiment();
    expect(store.getState().saved).toEqual([]);
    expect(isEdited(store.getState())).toBe(true);

    store.getState().saveExperimentAs(builtin.name, '');
    const s = store.getState();
    expect(s.experiment.name).toBe(`${builtin.name} (2)`);
    expect(s.experiment.knobs.tauSend).toBe(0.3);
    expect(isOwn(s)).toBe(true);
    expect(isEdited(s)).toBe(false);
    expect(BUILTIN_EXPERIMENTS.find((p) => p.id === builtin.id)).toBe(builtin);
  });

  it('saves edits, and renames without saving them', () => {
    const storage = memoryStorage();
    const store = createAppStore(storage);
    store.getState().newExperiment('a', '');
    store.getState().setSeed(7);
    store.getState().renameExperiment('b', 'note');
    expect(isEdited(store.getState())).toBe(true);
    expect(readSavedExperiments(storage)[0]).toMatchObject({ name: 'b', seed: 1 });
    store.getState().saveExperiment();
    expect(isEdited(store.getState())).toBe(false);
    expect(readSavedExperiments(storage)[0]).toMatchObject({
      name: 'b',
      description: 'note',
      seed: 7,
    });
  });

  it('imports an exported file as a separate experiment and deletes it', () => {
    const store = createAppStore(memoryStorage());
    store.getState().newExperiment('shared', '');
    const first = store.getState().experiment;
    const file = parseExperimentText(serializeExperiment(first));
    if (!file.ok) throw new Error(file.error);
    store.getState().importExperiment(file.experiment);
    const s = store.getState();
    expect(s.saved.map((p) => p.name)).toEqual(['shared', 'shared (2)']);
    expect(s.experiment.id).not.toBe(first.id);

    s.deleteSaved(s.experiment.id);
    expect(store.getState().saved.map((p) => p.name)).toEqual(['shared']);
    expect(isOwn(store.getState())).toBe(false);
  });

  it('still reads files exported as presets', () => {
    const text = serializeExperiment(BUILTIN_EXPERIMENTS[0]).replace(
      'tbp-confidence-experiment',
      'tbp-confidence-preset',
    );
    expect(parseExperimentText(text).ok).toBe(true);
  });
});
