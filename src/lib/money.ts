/** Money is integer minor units (paisa/cents). No floating-point arithmetic on amounts. */
export function parseMoney(input: string): number | null {
  const s = input.replace(/,/g, '').trim();
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(s)) return null;
  const [w, f = ''] = s.split('.');
  return Number(w) * 100 + Number((f + '00').slice(0, 2));
}
export function formatMoney(minor: number | null | undefined, currency = 'NPR'): string {
  const v = minor ?? 0; const neg = v < 0; const abs = Math.abs(v);
  const whole = Math.floor(abs / 100), frac = abs % 100;
  const base = new Intl.NumberFormat('en-NP', { maximumFractionDigits: 0 }).format(whole) + (frac ? '.' + String(frac).padStart(2, '0') : '');
  return `${neg ? '-' : ''}${currency} ${base}`;
}
export const minorToInput = (minor: number) => (minor / 100).toFixed(2);
export function sumBy<T>(rows: T[], key: (r: T) => string, val: (r: T) => number): Record<string, number> {
  const o: Record<string, number> = {};
  for (const r of rows) o[key(r)] = (o[key(r)] ?? 0) + val(r);
  return o;
}
/** "13" -> 1300, "13.5" -> 1350 (basis points) without floats. */
export function pctToBps(s: string): number { const [w, f = ''] = s.split('.'); return Number(w) * 100 + Number((f + '00').slice(0, 2)); }
export const bpsToPct = (bps: number) => (bps / 100).toString();
