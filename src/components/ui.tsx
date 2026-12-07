import Link from 'next/link';
import type { ReactNode } from 'react';

const TONES: Record<string, string> = {
  neutral: 'bg-paper text-mute ring-line', brand: 'bg-brand-soft text-brand-dark ring-brand/20', ok: 'bg-ok-soft text-ok ring-ok/20',
  warn: 'bg-mari-soft text-mari-ink ring-mari/30', bad: 'bg-bad-soft text-bad ring-bad/20',
};
export function Badge({ tone = 'neutral', children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${TONES[tone]}`}>{children}</span>;
}
const STATUS_TONE: Record<string, string> = {
  active: 'brand', completed: 'ok', done: 'ok', paid: 'ok', customer: 'ok', won: 'ok', issued: 'brand', in_progress: 'brand',
  on_hold: 'warn', blocked: 'warn', partially_paid: 'warn', proposed: 'warn', qualified: 'brand', proposal_sent: 'brand',
  overdue: 'bad', cancelled: 'bad', void: 'bad', lost: 'bad', urgent: 'bad', high: 'warn',
};
export const StatusBadge = ({ value, text }: { value: string; text?: string }) => <Badge tone={(STATUS_TONE[value] ?? 'neutral') as keyof typeof TONES}>{text ?? value.replace(/_/g, ' ')}</Badge>;

export function PageHeader({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-2xl font-semibold tracking-tight">{title}</h1>{sub && <p className="mt-1 text-sm text-mute">{sub}</p>}</div>
      <div className="flex flex-wrap gap-2">{actions}</div>
    </div>
  );
}
export const Card = ({ title, children, actions, className = '' }: { title?: string; children: ReactNode; actions?: ReactNode; className?: string }) => (
  <section className={`card ${className}`}>
    {title && <header className="flex items-center justify-between border-b border-line px-4 py-3"><h2 className="text-sm font-semibold">{title}</h2>{actions}</header>}
    <div className="p-4">{children}</div>
  </section>
);
export const Empty = ({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) => (
  <div className="rounded-lg border border-dashed border-line bg-white px-6 py-10 text-center">
    <p className="font-medium">{title}</p>{hint && <p className="mx-auto mt-1 max-w-md text-sm text-mute">{hint}</p>}{action && <div className="mt-4">{action}</div>}
  </div>
);
export const Table = ({ head, children }: { head: string[]; children: ReactNode }) => (
  <div className="card overflow-x-auto">
    <table className="w-full min-w-[640px] border-collapse">
      <thead className="border-b border-line bg-paper/60"><tr>{head.map((h) => <th key={h} scope="col" className="th">{h}</th>)}</tr></thead>
      <tbody className="divide-y divide-line">{children}</tbody>
    </table>
  </div>
);
export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'bad' | 'ok' | 'warn' }) {
  const c = tone === 'bad' ? 'text-bad' : tone === 'ok' ? 'text-ok' : tone === 'warn' ? 'text-mari-ink' : '';
  return <div className="card px-4 py-3"><p className="text-xs font-medium text-mute">{label}</p><p className={`mt-1 text-xl font-semibold tabular-nums ${c}`}>{value}</p>{sub && <p className="mt-0.5 text-xs text-mute">{sub}</p>}</div>;
}
export function Pager({ base, page, total, size }: { base: string; page: number; total: number; size: number }) {
  const pages = Math.max(1, Math.ceil(total / size)); if (pages <= 1) return <p className="mt-3 text-xs text-mute">{total} record{total === 1 ? '' : 's'}</p>;
  const href = (p: number) => `${base}${base.includes('?') ? '&' : '?'}page=${p}`;
  return (
    <nav aria-label="Pagination" className="mt-3 flex items-center justify-between text-sm">
      <span className="text-mute">{total} records · page {page} of {pages}</span>
      <span className="flex gap-2">
        {page > 1 && <Link className="btn-ghost" href={href(page - 1)}>Previous</Link>}
        {page < pages && <Link className="btn-ghost" href={href(page + 1)}>Next</Link>}
      </span>
    </nav>
  );
}
export const qs = (params: Record<string, string | undefined>) => {
  const u = new URLSearchParams(); Object.entries(params).forEach(([k, v]) => v && u.set(k, v)); const s = u.toString(); return s ? '?' + s : '';
};
export function Notice({ tone = 'warn', children }: { tone?: 'warn' | 'bad' | 'ok'; children: ReactNode }) {
  const c = tone === 'bad' ? 'bg-bad-soft text-bad' : tone === 'ok' ? 'bg-ok-soft text-ok' : 'bg-mari-soft text-mari-ink';
  return <p role="status" className={`mb-4 rounded-md px-3 py-2 text-sm ${c}`}>{children}</p>;
}
export function FilterBar({ children, action }: { children: ReactNode; action: string }) {
  return <form action={action} method="get" className="mb-4 flex flex-wrap items-end gap-2">{children}<button className="btn-ghost">Apply</button></form>;
}
export function Select({ name, value, options, all }: { name: string; value?: string; options: { value: string; label: string }[]; all: string }) {
  return (
    <label className="text-xs text-mute"><span className="sr-only">{all}</span>
      <select name={name} defaultValue={value ?? ''} className="input !w-auto" aria-label={all}>
        <option value="">{all}</option>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select></label>
  );
}

export function Progress({ value, tone = 'brand', label, className = '' }: { value: number | null; tone?: 'brand' | 'ok' | 'warn' | 'bad'; label?: string; className?: string }) {
  const v = value === null ? 0 : Math.max(0, Math.min(100, Math.round(value)));
  const c = { brand: 'bg-brand', ok: 'bg-ok', warn: 'bg-mari', bad: 'bg-bad' }[tone];
  return (
    <div className={`h-2 w-full overflow-hidden rounded-full bg-line ${className}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v} aria-label={label ?? 'Progress'}>
      <div className={`h-full rounded-full ${c}`} style={{ width: `${v}%` }} />
    </div>
  );
}
export const pctOf = (done: number, total: number) => (total > 0 ? (done / total) * 100 : null);

export function Avatar({ name, size = 8 }: { name: string; size?: 7 | 8 | 9 }) {
  const initials = name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('');
  const dim = size === 7 ? 'h-7 w-7 text-[11px]' : size === 9 ? 'h-9 w-9 text-sm' : 'h-8 w-8 text-xs';
  return <span aria-hidden className={`grid shrink-0 place-items-center rounded-full bg-brand-soft font-semibold text-brand-dark ${dim}`}>{initials || '?'}</span>;
}

const ICONS: Record<string, string> = {
  home: 'M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  check: 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h9',
  receipt: 'M6 2h12v20l-3-2-3 2-3-2-3 2zM9 7h6M9 11h6M9 15h4',
  wallet: 'M3 7a2 2 0 0 1 2-2h13v4M3 7v10a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-3M21 9h-5a2 2 0 0 0 0 4h5z',
  box: 'M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  sliders: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4',
  trend: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  alert: 'M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
};
export function Icon({ name, className = 'h-5 w-5' }: { name: keyof typeof ICONS | string; className?: string }) {
  return <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}><path d={ICONS[name] ?? ICONS.home} /></svg>;
}

/** KPI tile with an icon chip: the building block of the dashboards. */
export function Kpi({ icon, label, value, sub, tone = 'brand', href }: { icon: string; label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: 'brand' | 'ok' | 'warn' | 'bad'; href?: string }) {
  const chip = { brand: 'bg-brand-soft text-brand', ok: 'bg-ok-soft text-ok', warn: 'bg-mari-soft text-mari-ink', bad: 'bg-bad-soft text-bad' }[tone];
  const body = (
    <div className="flex items-start gap-3">
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg ${chip}`}><Icon name={icon} /></span>
      <div className="min-w-0"><p className="text-sm text-mute">{label}</p><p className="mt-0.5 break-words text-xl font-semibold tabular-nums">{value}</p>{sub && <p className="mt-0.5 text-xs text-mute">{sub}</p>}</div>
    </div>);
  return href ? <Link href={href} className="card block p-4 transition-shadow hover:shadow-md">{body}</Link> : <div className="card p-4">{body}</div>;
}

export type PayKey = 'none' | 'unpaid' | 'partial' | 'paid';
/** Payment state from money actually received vs the agreed price. Recomputed on every page load, so it changes the moment a payment is recorded. */
export function payState(paid: number, agreed: number): PayKey {
  if (agreed <= 0 && paid <= 0) return 'none';
  if (paid <= 0) return 'unpaid';
  return paid >= agreed ? 'paid' : 'partial';
}
export function PayBadge({ paid, agreed }: { paid: number; agreed: number }) {
  const k = payState(paid, agreed);
  if (k === 'none') return <span className="text-mute" title="No agreed price set yet">—</span>;
  const tone = { unpaid: 'bad', partial: 'warn', paid: 'ok' }[k] as 'bad' | 'warn' | 'ok';
  return <Badge tone={tone}>{{ unpaid: 'Not paid', partial: 'Partly paid', paid: 'Paid' }[k]}</Badge>;
}
