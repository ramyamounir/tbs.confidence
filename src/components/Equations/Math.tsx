import { useContext, type ReactNode } from 'react';
import { useAppStore, type KnobTab } from '../../state/store';
import { VarContext } from './vars';

/** One line of an equation, in the monospace face of the numbers. */
export function Eq({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={`font-mono whitespace-nowrap text-text ${className ?? ''}`}>{children}</div>
  );
}

/** Space between two equations on one line. */
export const Gap = () => <span className="inline-block w-[4ch]" />;

export function Frac({ num, den }: { num: ReactNode; den: ReactNode }) {
  return (
    <span className="inline-flex flex-col items-center align-middle text-[0.92em] leading-tight">
      <span className="px-1">{num}</span>
      <span className="self-stretch border-t border-text px-1 text-center">{den}</span>
    </span>
  );
}

export const Sup = ({ children }: { children: ReactNode }) => (
  <sup className="text-[0.78em] leading-none">{children}</sup>
);
export const Sub = ({ children }: { children: ReactNode }) => (
  <sub className="text-[0.78em] leading-none">{children}</sub>
);

/** Hover behavior of a variable `n` where values are known (the dialog); nothing elsewhere. */
function useVar(n: string | undefined) {
  const ctx = useContext(VarContext);
  if (!ctx || n === undefined || !(n in ctx.values)) return { cls: '', props: {} };
  return {
    cls: `cursor-help rounded-sm ${ctx.hover === n ? 'bg-accent-bg outline outline-1 outline-accent' : ''}`,
    props: {
      title: `= ${ctx.values[n]}`,
      onMouseEnter: () => ctx.setHover(n),
      onMouseLeave: () => ctx.setHover(null),
    },
  };
}

/** A variable in an equation. Where its value is known, hovering shows it and marks its row. */
export function V({ n, children }: { n: string; children: ReactNode }) {
  const v = useVar(n);
  return (
    <span className={v.cls} {...v.props}>
      {children}
    </span>
  );
}

/**
 * A knob in an equation. With `tab` it is a button that shows the knob tab holding its slider
 * (and closes the dialog it is in). `n` links it to its value like `V`.
 */
export function K({ children, tab, n }: { children: ReactNode; tab?: KnobTab; n?: string }) {
  const setUi = useAppStore((s) => s.setUi);
  const v = useVar(n);
  if (!tab)
    return (
      <span className={`font-medium text-accent ${v.cls}`} {...v.props}>
        {children}
      </span>
    );
  return (
    <button
      type="button"
      onClick={() => setUi({ knobTab: tab, modal: null })}
      {...v.props}
      title={`${v.props.title ? `${v.props.title} · ` : ''}click to show its slider (${tab} tab)`}
      className={`rounded-sm font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent ${v.cls.replace('cursor-help', '')}`}
    >
      {children}
    </button>
  );
}
