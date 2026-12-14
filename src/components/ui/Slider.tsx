import { useState, type ReactNode } from 'react';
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

/** A number as short as it can be written (0.1, 20, 0.0035), for a box that takes any value. */
const plain = (v: number) => String(+v.toPrecision(8));

/**
 * A knob as one row: its name and a box that takes any number inside `min..max`. A knob that
 * differs from the loaded experiment gets a dot and a reset button.
 */
export function KnobField({
  label,
  value,
  defaultValue,
  integer,
  min = -Infinity,
  max = Infinity,
  mono,
  unit,
  title,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  /** The value in the experiment as it was loaded. */
  defaultValue: number;
  integer?: boolean;
  min?: number;
  max?: number;
  /** Set the label in the monospace face (names taken from a Monty config). */
  mono?: boolean;
  unit?: string;
  title?: string;
  disabled?: boolean;
  onChange(v: number): void;
}) {
  const edited = Math.abs(value - defaultValue) > 1e-12;
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    if (text !== null) {
      const v = Number(text);
      if (text.trim() !== '' && Number.isFinite(v))
        onChange(Math.min(max, Math.max(min, integer ? Math.round(v) : v)));
    }
    setText(null);
  };
  return (
    <div
      className={`relative flex h-[26px] items-center justify-between gap-2 ${disabled ? 'opacity-50' : ''}`}
      title={title}
    >
      {edited && (
        <span
          aria-hidden="true"
          className="absolute top-1/2 -left-2.5 h-[5px] w-[5px] -translate-y-1/2 rounded-full bg-accent"
        />
      )}
      <span
        className={`min-w-0 truncate text-[12px] text-text ${mono ? 'font-mono' : ''}`}
        title={title ?? label}
      >
        {label}
        {unit && <span className="text-faint"> ({unit})</span>}
      </span>
      <span className="flex shrink-0 items-center gap-1">
        {edited && !disabled && (
          <button
            type="button"
            onClick={() => onChange(defaultValue)}
            title={`Back to the loaded value, ${plain(defaultValue)}`}
            aria-label={`Reset ${label}`}
            className="h-5 w-5 rounded text-[13px] leading-none text-accent hover:bg-accent-bg focus-visible:outline-2 focus-visible:outline-accent"
          >
            ↺
          </button>
        )}
        <input
          type="text"
          inputMode="decimal"
          aria-label={label}
          disabled={disabled}
          value={text ?? plain(value)}
          onChange={(e) => setText(e.currentTarget.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') setText(null);
          }}
          className={`h-[22px] w-[72px] rounded-[5px] border bg-panel px-1.5 text-right font-mono text-[12px] focus-visible:outline-2 focus-visible:outline-accent ${
            edited ? 'border-accent text-accent' : 'border-border text-text'
          }`}
        />
      </span>
    </div>
  );
}
