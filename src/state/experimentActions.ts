import type { Experiment } from '../engine/types';
import { pickExperimentFile } from '../experiments/file';
import { useAppStore } from './store';

/** Import a JSON file into My experiments. */
export async function importFromFile() {
  const r = await pickExperimentFile();
  if (!r) return;
  const s = useAppStore.getState();
  if (r.ok) s.importExperiment(r.experiment);
  else s.toast(`Could not import: ${r.error}`);
}

/** Delete one of the user's experiments after asking. */
export function confirmDelete(p: Experiment) {
  if (window.confirm(`Delete "${p.name}"? This cannot be undone.`))
    useAppStore.getState().deleteSaved(p.id);
}
