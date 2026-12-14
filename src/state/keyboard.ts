import { runSteps } from './run';
import { KNOB_TABS, useAppStore, type Show } from './store';
import { useZoom } from './zoom';

function isTyping(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return (
    el.tagName === 'INPUT' ||
    el.tagName === 'TEXTAREA' ||
    el.tagName === 'SELECT' ||
    el.isContentEditable
  );
}

const SHOWS: Show[] = ['top', 'object', 'all', 'selection'];

/** The single global key handler; see the "?" dialog for the list. Returns the uninstaller. */
export function installKeyboard(): () => void {
  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const s = useAppStore.getState();
    if (s.ui.modal !== null) return;
    // Sliders and text boxes keep their own arrow keys.
    if (isTyping(e.target)) return;
    const steps = runSteps(s.experiment);
    switch (e.key) {
      case 'ArrowLeft':
        s.setStep(s.view.step - 1);
        break;
      case 'ArrowRight':
        s.setStep(s.view.step + 1);
        break;
      case 'Home':
        s.setStep(0);
        break;
      case 'End':
        s.setStep(steps);
        break;
      case ' ':
        if (e.target instanceof HTMLButtonElement) return;
        if (!s.ui.playing && s.view.step >= steps) s.setStep(0);
        s.setUi({ playing: !s.ui.playing });
        break;
      case 'Escape':
        s.clearSelection();
        break;
      case '[':
      case ']': {
        const i = KNOB_TABS.indexOf(s.ui.knobTab) + (e.key === ']' ? 1 : -1);
        s.setUi({ knobTab: KNOB_TABS[(i + KNOB_TABS.length) % KNOB_TABS.length] });
        break;
      }
      case '1':
      case '2':
      case '3':
      case '4': {
        const show = SHOWS[Number(e.key) - 1];
        if (show !== 'selection' || s.selection.length > 0) s.setView({ show });
        break;
      }
      case '0':
        useZoom.getState().reset();
        break;
      case '?':
        s.setUi({ modal: 'shortcuts' });
        break;
      default:
        return;
    }
    e.preventDefault();
  };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}
