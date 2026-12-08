import { outcomeLabel } from '../engine/confidence';
import { useEpisode, useResult } from '../state/derived';
import { isEdited, isOwn, useAppStore } from '../state/store';
import { fmtInt } from '../util/format';
import { screenshotCharts } from '../charts/exportPng';
import { confirmDelete, importFromFile } from '../state/experimentActions';
import { ThemeToggle } from './ThemeToggle';
import { Button } from './ui/Button';
import { DropMenu } from './ui/DropMenu';

const LOGO_SRC = `${import.meta.env.BASE_URL}logo.png`;

function SidebarIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
    </svg>
  );
}

/** experiment › name [edited] · 3 objects · 7 groups · 4,700 hypotheses · seed 11 */
function Breadcrumb() {
  const experiment = useAppStore((s) => s.experiment);
  const edited = useAppStore(isEdited);
  const setUi = useAppStore((s) => s.setUi);
  const ep = useEpisode();
  return (
    <div className="flex min-w-0 items-center gap-2 font-mono text-[12px] text-muted">
      <span className="shrink-0 text-faint">experiment ›</span>
      <button
        type="button"
        onClick={() => setUi({ modal: 'experiments' })}
        title="Open the experiment library"
        className="min-w-0 truncate rounded px-1 text-text hover:bg-row-alt focus-visible:outline-2 focus-visible:outline-accent"
      >
        {experiment.name} ▾
      </button>
      {edited && (
        <span
          className="shrink-0 rounded border border-warn px-1 text-[10px] font-semibold text-warn"
          title="Differs from the loaded experiment"
        >
          edited
        </span>
      )}
      <span className="min-w-0 truncate text-faint max-[1200px]:hidden">
        · {ep.objects.length} objects · {ep.groups.length} groups · {fmtInt(ep.count)} hypotheses ·
        seed {experiment.seed}
      </span>
    </div>
  );
}

/** Result of the episode. */
function OutcomeBadge() {
  const res = useResult();
  const ok = res.outcome.kind === 'unique' || res.outcome.kind === 'symmetric';
  return (
    <span
      className={`min-w-0 shrink truncate rounded px-1.5 py-0.5 text-[11px] font-medium max-[1500px]:hidden ${
        ok ? 'bg-better-bg text-better' : 'bg-warn-bg text-warn'
      }`}
    >
      {outcomeLabel(res.outcome)}
    </span>
  );
}

/** 52 px top bar: sidebar toggle, logo, title, experiment breadcrumb, outcome, actions. */
export function TopBar() {
  const sidebarOpen = useAppStore((s) => s.ui.sidebarOpen);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const setUi = useAppStore((s) => s.setUi);
  const own = useAppStore(isOwn);
  const edited = useAppStore(isEdited);
  const save = useAppStore((s) => s.saveExperiment);
  const ownHint = 'Built-in experiments stay as they are. Use Save as…';
  const screenshot = () => {
    const s = useAppStore.getState();
    screenshotCharts(`confidence-${s.experiment.name}-step-${s.view.step}.png`).catch(() =>
      s.toast('Screenshot failed.'),
    );
  };

  return (
    <header className="flex h-[52px] min-w-0 shrink-0 items-center gap-2 border-b border-border bg-panel px-3 mid:gap-3 mid:px-4">
      <button
        type="button"
        onClick={toggleSidebar}
        aria-pressed={sidebarOpen}
        aria-controls="app-sidebar"
        title={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
        aria-label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border hover:bg-row-alt focus-visible:outline-2 focus-visible:outline-accent ${
          sidebarOpen ? 'bg-panel text-muted' : 'bg-accent-bg text-accent'
        }`}
      >
        <SidebarIcon />
      </button>
      <div className="flex shrink-0 items-center gap-2 max-[420px]:hidden">
        <img src={LOGO_SRC} alt="" width={26} height={26} className="h-[26px] w-[26px]" />
        <h1 className="text-[15px] font-semibold tracking-tight whitespace-nowrap text-brand-navy max-[900px]:hidden">
          TBP Confidence Simulator
        </h1>
      </div>
      <div className="h-6 w-px shrink-0 bg-border max-[700px]:hidden" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 items-center gap-3 max-[700px]:hidden">
        <Breadcrumb />
      </div>
      <OutcomeBadge />
      <div className="flex shrink-0 items-center gap-1.5 max-[700px]:ml-auto mid:gap-2">
        <Button variant="primary" onClick={() => setUi({ modal: 'experiments' })}>
          Experiments…
        </Button>
        <DropMenu
          label="Experiment ▾"
          align="right"
          items={[
            {
              key: 'new',
              label: 'New…',
              description: 'Start from scratch',
              onSelect: () => setUi({ modal: 'new' }),
            },
            {
              key: 'save',
              label: 'Save',
              disabled: !own || !edited,
              hint: own ? 'No changes to save' : ownHint,
              onSelect: save,
            },
            {
              key: 'saveAs',
              label: 'Save as…',
              description: 'Keep a copy under My experiments',
              onSelect: () => setUi({ modal: 'saveAs' }),
            },
            {
              key: 'rename',
              label: 'Rename…',
              disabled: !own,
              hint: ownHint,
              onSelect: () => setUi({ modal: 'rename' }),
            },
            {
              key: 'export',
              label: 'Export…',
              description: 'Write a JSON file to share',
              onSelect: () => setUi({ modal: 'export' }),
            },
            {
              key: 'import',
              label: 'Import…',
              description: 'Add a JSON file to My experiments',
              onSelect: () => void importFromFile(),
            },
            {
              key: 'delete',
              label: 'Delete',
              disabled: !own,
              hint: ownHint,
              onSelect: () => confirmDelete(useAppStore.getState().base),
            },
          ]}
        />
        <Button
          onClick={screenshot}
          title="Save the charts as a PNG"
          className="max-[1100px]:hidden"
        >
          Screenshot
        </Button>
        <Button
          onClick={() => setUi({ modal: 'shortcuts' })}
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts"
          className="w-8 px-0"
        >
          ?
        </Button>
        <ThemeToggle />
      </div>
    </header>
  );
}
