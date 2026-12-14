import { useState } from 'react';
import type { Experiment } from '../engine/types';
import { BUILTIN_EXPERIMENTS } from '../experiments/builtin';
import { exportExperiment } from '../experiments/file';
import { confirmDelete, importFromFile } from '../state/experimentActions';
import { LIMITS } from '../experiments/schema';
import { isEdited, isOwn, useAppStore } from '../state/store';
import { fmtInt } from '../util/format';
import { Button } from './ui/Button';
import { EquationsDialog } from './Equations/EquationsDialog';
import { Modal } from './ui/Modal';
import { TextInput } from './ui/TextInput';

function ExperimentRow({
  p,
  active,
  onDelete,
}: {
  p: Experiment;
  active: boolean;
  onDelete?: () => void;
}) {
  const load = useAppStore((s) => s.loadExperiment);
  const total = p.groups.reduce((n, g) => n + g.count, 0);
  const objects = new Set(p.groups.map((g) => g.object)).size;
  return (
    <li
      className={`flex items-start gap-3 border-l-2 px-4 py-2.5 ${active ? 'border-accent bg-accent-bg' : 'border-transparent hover:bg-row-alt'}`}
    >
      <button
        type="button"
        onClick={() => load(p)}
        className="min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-accent"
      >
        <div className="flex items-baseline gap-2">
          <span
            className={`font-mono text-[13px] ${active ? 'font-medium text-accent' : 'text-text'}`}
          >
            {p.name}
          </span>
          <span className="font-mono text-[10px] text-faint">
            {objects} objects · {p.groups.length} groups · {fmtInt(total)} hyp. · up to{' '}
            {p.episode.steps} steps · seed {p.seed}
          </span>
        </div>
        {p.description && (
          <p className="mt-0.5 text-[12px] leading-snug text-text">{p.description}</p>
        )}
        {p.expected && <p className="mt-0.5 text-[12px] leading-snug text-muted">{p.expected}</p>}
      </button>
      {onDelete && (
        <Button
          size="sm"
          variant="ghost"
          onClick={onDelete}
          aria-label={`Delete experiment ${p.name}`}
        >
          Delete
        </Button>
      )}
    </li>
  );
}

function ExperimentLibrary({ onClose }: { onClose(): void }) {
  const saved = useAppStore((s) => s.saved);
  const activeId = useAppStore((s) => s.base.id);
  const edited = useAppStore(isEdited);
  const setUi = useAppStore((s) => s.setUi);
  const head = 'px-4 pt-3 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase';
  return (
    <Modal
      title="Experiments"
      onClose={onClose}
      width={760}
      footer={
        <>
          <Button onClick={() => void importFromFile()}>Import…</Button>
          <Button variant="primary" onClick={() => setUi({ modal: 'new' })}>
            New experiment…
          </Button>
        </>
      }
    >
      {edited && (
        <p className="px-4 text-[12px] text-muted">Opening one discards your unsaved edits.</p>
      )}
      <h3 className={head}>My experiments</h3>
      {saved.length === 0 ? (
        <p className="px-4 pb-3 text-[12px] text-faint">
          None yet. Create one, import a file, or open a built-in one and use Save as…
        </p>
      ) : (
        <ul>
          {saved.map((p) => (
            <ExperimentRow
              key={p.id}
              p={p}
              active={p.id === activeId}
              onDelete={() => confirmDelete(p)}
            />
          ))}
        </ul>
      )}
      <h3 className={head}>Built in</h3>
      <ul>
        {BUILTIN_EXPERIMENTS.map((p) => (
          <ExperimentRow key={p.id} p={p} active={p.id === activeId} />
        ))}
      </ul>
    </Modal>
  );
}

type NameKind = 'new' | 'saveAs' | 'rename' | 'export';

const NAME_DIALOG: Record<NameKind, { title: string; action: string; note: string }> = {
  new: {
    title: 'New experiment',
    action: 'Create',
    note: 'Starts with one hypothesis group and default settings. Kept in this browser.',
  },
  saveAs: {
    title: 'Save as new experiment',
    action: 'Save',
    note: 'Kept in this browser, under My experiments. Export it to share it.',
  },
  rename: { title: 'Rename experiment', action: 'Rename', note: '' },
  export: {
    title: 'Export experiment',
    action: 'Export',
    note: 'Writes a JSON file with the groups, settings and seed. Anyone can import it.',
  },
};

/** Name (and description) for a new, copied, renamed or exported experiment. */
function NameDialog({ kind, onClose }: { kind: NameKind; onClose(): void }) {
  const current = useAppStore((s) => s.experiment);
  const own = useAppStore(isOwn);
  const [name, setName] = useState(
    kind === 'new' ? 'my experiment' : kind === 'saveAs' ? `${current.name} copy` : current.name,
  );
  const [description, setDescription] = useState(kind === 'new' ? '' : current.description);
  const text = NAME_DIALOG[kind];
  const ok = name.trim() !== '';
  const submit = () => {
    if (!ok) return;
    const s = useAppStore.getState();
    if (kind === 'new') s.newExperiment(name, description);
    else if (kind === 'saveAs') s.saveExperimentAs(name, description);
    else if (kind === 'rename') s.renameExperiment(name, description);
    else {
      exportExperiment({ ...s.experiment, description: description.trim() }, name.trim());
      onClose();
    }
  };
  return (
    <Modal
      title={text.title}
      onClose={onClose}
      width={440}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={submit} disabled={!ok}>
            {text.action}
          </Button>
        </>
      }
    >
      <div className="px-4 py-3">
        <label className="block text-[12px] text-text" htmlFor="experiment-name">
          Name
        </label>
        <TextInput
          id="experiment-name"
          mono
          value={name}
          onChange={setName}
          maxLength={LIMITS.name}
          className="mt-1 w-full"
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit();
          }}
        />
        <label className="mt-3 block text-[12px] text-text" htmlFor="experiment-description">
          Description <span className="text-faint">(optional)</span>
        </label>
        <textarea
          id="experiment-description"
          value={description}
          onChange={(e) => setDescription(e.currentTarget.value)}
          maxLength={LIMITS.text}
          rows={3}
          placeholder="What this case shows"
          className="mt-1 w-full resize-y rounded-md border border-border bg-panel px-2.5 py-1.5 text-[13px] text-text placeholder:text-faint focus-visible:outline-2 focus-visible:outline-accent"
        />
        {text.note && <p className="mt-2 text-[12px] text-muted">{text.note}</p>}
        {kind === 'export' && !own && (
          <p className="mt-1 text-[12px] text-muted">
            The name is used for the file only; the built-in experiment is not changed.
          </p>
        )}
      </div>
    </Modal>
  );
}

const SHORTCUTS: [string, string][] = [
  ['← / →', 'Previous / next step'],
  ['Home / End', 'First / last step'],
  ['Space', 'Play or pause'],
  ['Click a line', 'Select the hypothesis (Shift adds)'],
  ['Drag in a chart', 'Select every hypothesis passing through the box'],
  ['Mouse wheel', 'Zoom all charts around the pointer (Shift: steps only)'],
  ['Middle-button drag', 'Pan when zoomed'],
  ['0', 'Reset zoom'],
  ['Esc', 'Clear the selection'],
  ['[ / ]', 'Previous / next knob tab'],
  ['1 – 4', 'Show: top per object, one object, all, selection'],
  ['?', 'This list'],
];

function Shortcuts({ onClose }: { onClose(): void }) {
  return (
    <Modal title="Keyboard and mouse" onClose={onClose} width={440}>
      <dl className="grid grid-cols-[130px_1fr] gap-x-3 gap-y-1.5 px-4 py-3 text-[12px]">
        {SHORTCUTS.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="font-mono text-text">{k}</dt>
            <dd className="text-muted">{v}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}

export function Dialogs() {
  const modal = useAppStore((s) => s.ui.modal);
  const setUi = useAppStore((s) => s.setUi);
  const close = () => setUi({ modal: null });
  if (modal === 'experiments') return <ExperimentLibrary onClose={close} />;
  if (modal === 'new' || modal === 'saveAs' || modal === 'rename' || modal === 'export')
    return <NameDialog key={modal} kind={modal} onClose={close} />;
  if (modal === 'shortcuts') return <Shortcuts onClose={close} />;
  if (modal === 'equations') return <EquationsDialog onClose={close} />;
  return null;
}

/** One-line message at the bottom of the window; disappears by itself. */
export function ToastHost() {
  const text = useAppStore((s) => s.ui.toast);
  const toast = useAppStore((s) => s.toast);
  if (!text) return null;
  return (
    <div
      role="status"
      // Re-mounting on a new text restarts the fade timer.
      key={text}
      onAnimationEnd={() => toast(null)}
      className="pointer-events-none fixed bottom-4 left-1/2 z-50 -translate-x-1/2 animate-[toast_4s_ease-in-out_forwards] rounded-md bg-text px-3 py-2 text-[12.5px] text-panel shadow-lg"
    >
      {text}
    </div>
  );
}
