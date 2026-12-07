const TZ = 'Asia/Kathmandu';
export const todayNP = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date()); // YYYY-MM-DD
export const addDays = (iso: string, n: number) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const fmtDate = (v: string | null | undefined) => v ? new Intl.DateTimeFormat('en-GB', { timeZone: v.length > 10 ? TZ : 'UTC', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(v)) : '—';
export const fmtDateTime = (v: string | null | undefined) => v ? new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(v)) : '—';
