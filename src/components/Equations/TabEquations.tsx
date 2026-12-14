import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Knobs } from '../../engine/types';
import { useAppStore, type KnobTab } from '../../state/store';
import {
  ConfidenceEq,
  DiscountEq,
  GatesEq,
  OutputEq,
  ProjectionEq,
  PersistenceEq,
  TopSetEq,
  WeightEq,
} from './formulas';

/** One labeled group of equations: what the lines in it compute together. */
function Block({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <section className="mt-3 first:mt-0">
      <h4 className="mb-1 flex items-baseline gap-2 text-[11px] font-semibold tracking-wide text-muted uppercase">
        {label}
        {hint && <span className="font-normal tracking-normal text-faint normal-case">{hint}</span>}
      </h4>
      <div className="overflow-x-auto overflow-y-hidden rounded-md border border-border bg-row-alt px-4 py-3 text-[16px]">
        {children}
      </div>
    </section>
  );
}

/** Title and equation groups of one knob tab; `null` for a tab without equations. */
function content(tab: KnobTab, k: Knobs): { title: string; body: ReactNode } | null {
  const e = k.projectLateBorn ? 'Ê' : 'E';
  if (tab === 'confidence')
    return {
      title: 'Full confidence',
      body: (
        <>
          {k.projectLateBorn && (
            <Block label="1 · Evidence used" hint="late-born projection">
              <ProjectionEq k={k} />
            </Block>
          )}
          <Block
            label={`${k.projectLateBorn ? 2 : 1} · Weights`}
            hint={k.baselineEnabled ? `from ${e}, and for the baseline` : `from ${e}`}
          >
            <WeightEq k={k} />
          </Block>
          <Block label={`${k.projectLateBorn ? 3 : 2} · Full confidence`} hint="share of the total">
            <ConfidenceEq k={k} />
          </Block>
        </>
      ),
    };
  if (tab === 'persistence')
    return {
      title: 'Persistence discount',
      body: (
        <>
          <Block label="1 · Top set" hint="from the full confidence c">
            <TopSetEq k={k} />
          </Block>
          <Block label="2 · Persistence counter" hint="steps the top set has been stable">
            <PersistenceEq k={k} />
          </Block>
          <Block label="3 · Discount" hint={k.discountEnabled ? `${k.curve} curve` : 'off'}>
            <DiscountEq k={k} />
          </Block>
          <Block label="4 · Output confidence">
            <OutputEq />
          </Block>
        </>
      ),
    };
  if (tab === 'gates')
    return {
      title: 'Gates',
      body: (
        <>
          <Block label="1 · Output confidence">
            <OutputEq />
          </Block>
          <Block label="2 · Gates">
            <GatesEq k={k} />
          </Block>
        </>
      ),
    };
  return null;
}

/**
 * "?" at the end of the knob tab row. Hovering previews the equations of the tab; a click keeps
 * them open until Esc, the close button or a second click. The window sits beside the sidebar,
 * so the knobs stay usable while it is open.
 */
export function TabEquations({ tab }: { tab: KnobTab }) {
  const k = useAppStore((s) => s.experiment.knobs);
  const [pinned, setPinned] = useState(false);
  const [hover, setHover] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const c = content(tab, k);
  const open = c !== null && (pinned || hover);

  useLayoutEffect(() => {
    if (!open || !button.current) return;
    const place = () => {
      const el = button.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const side = el.closest('aside')?.getBoundingClientRect();
      setPos({ left: (side?.right ?? r.right) + 8, top: Math.max(8, r.top - 6) });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!pinned) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPinned(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pinned]);

  if (c === null) return null;
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label="Equations of this tab"
        aria-expanded={pinned}
        onClick={() => setPinned((p) => !p)}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        className={`flex h-5 w-5 items-center justify-center rounded-full border text-[11px] font-semibold ${
          open
            ? 'border-accent bg-accent-bg text-accent'
            : 'border-border text-muted hover:border-accent hover:text-accent'
        }`}
      >
        ?
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            role="note"
            aria-label={`Equations: ${c.title}`}
            style={{ left: pos.left, top: pos.top }}
            className={`fixed z-40 max-w-[calc(100vw-360px)] rounded-lg border border-border bg-panel px-6 py-5 shadow-xl ${
              pinned ? '' : 'pointer-events-none'
            }`}
          >
            <div className="mb-4 flex items-center justify-between gap-6">
              <h3 className="text-[14px] font-semibold text-text">{c.title}</h3>
              {pinned && (
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => setPinned(false)}
                  className="flex h-5 w-5 items-center justify-center rounded text-muted hover:bg-row-alt hover:text-text"
                >
                  ×
                </button>
              )}
            </div>
            <div>{c.body}</div>
            <p className="mt-4 text-[11px] text-faint">
              Blue symbols are knobs.{pinned ? '' : ' Click “?” to keep this open.'}
            </p>
          </div>,
          document.body,
        )}
    </>
  );
}
