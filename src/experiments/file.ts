import type { Experiment } from '../engine/types';
import { downloadBlob, MIME } from '../util/download';
import { parseExperimentText, serializeExperiment, type ParseResult } from './schema';

/** Download the experiment as a JSON file that anyone can import. */
export function exportExperiment(experiment: Experiment, name: string): void {
  const named = { ...experiment, name };
  downloadBlob(
    `${name}.experiment.json`,
    new Blob([serializeExperiment(named)], { type: MIME.json }),
  );
}

/** Ask for a JSON file and validate it. Resolves to null when the dialog is cancelled. */
export function pickExperimentFile(): Promise<ParseResult | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.addEventListener('cancel', () => resolve(null));
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) resolve(null);
      else
        file.text().then(
          (text) => resolve(parseExperimentText(text)),
          () => resolve({ ok: false, error: 'The file could not be read.' }),
        );
    });
    input.click();
  });
}
