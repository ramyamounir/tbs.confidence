import type { ReactNode } from 'react';
import { fmt } from '../../util/format';

/** Native range slider with the label on the left and the value in mono on the right. */
export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  decimals,
  unit,
  title,
  disabled,
  onChange,
  hint,
}: {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** Decimals of the readout; derived from `step` when omitted. */
  decimals?: number;
  unit?: string;
  title?: string;
  disabled?: boolean;
  onChange(v: number): void;
  /** Small note under the slider. */
  hint?: ReactNode;
}) {
  const dec = decimals ?? (step >= 1 ? 0 : step >= 0.1 ? 1 : 2);
  return (
    <label className={`block pt-1 ${disabled ? 'opacity-50' : ''}`} title={title}>
      <span className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate text-[12px] text-text">{label}</span>
        <span className="shrink-0 font-mono text-[11px] text-muted">
          {fmt(value, dec)}
          {unit ? ` ${unit}` : ''}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.currentTarget.value))}
        className="mt-1 block w-full accent-accent"
      />
      {hint !== undefined && (
        <span className="block text-[11px] leading-snug text-faint">{hint}</span>
      )}
    </label>
  );
}

/** Compact number box for values a slider is too coarse for (counts, steps, seed). */
export function NumberField({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  title,
  className,
}: {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange(v: number): void;
  title?: string;
  className?: string;
}) {
  return (
    <label className={`flex items-center justify-between gap-2 ${className ?? ''}`} title={title}>
      <span className="min-w-0 truncate text-[12px] text-text">{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => {
          const v = Number(e.currentTarget.value);
          if (e.currentTarget.value !== '' && Number.isFinite(v))
            onChange(Math.min(max, Math.max(min, v)));
        }}
        className="h-7 w-[84px] shrink-0 rounded-md border border-border bg-panel px-2 text-right font-mono text-[12px] text-text focus-visible:outline-2 focus-visible:outline-accent"
      />
    </label>
  );
}
