/** Thousands separators: 4,700. */
export const fmtInt = (v: number) => Math.round(v).toLocaleString('en-US');

/** Fixed decimals with a real minus sign; "–" for missing values. */
export function fmt(v: number, decimals = 2): string {
  if (v !== v || v === undefined || v === null) return '–';
  const s = Math.abs(v).toFixed(decimals);
  return v < 0 && Number(s) !== 0 ? `−${s}` : s;
}

/** Hypothesis id as shown everywhere: #0017. */
export const hypId = (h: number) => `#${String(h).padStart(4, '0')}`;

export const plural = (n: number, one: string, many = `${one}s`) =>
  `${fmtInt(n)} ${n === 1 ? one : many}`;
