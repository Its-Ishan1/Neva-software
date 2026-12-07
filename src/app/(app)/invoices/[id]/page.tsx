import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireSession } from '@/lib/auth';
import { PageHeader, Card, StatusBadge, Stat, Empty, Table, Notice } from '@/components/ui';
import { ActionForm, Field, Submit } from '@/components/ActionForm';
import { staffOptions } from '@/lib/data';
import { PAY_METHODS, label } from '@/lib/constants';
import { formatMoney } from '@/lib/money';
import { fmtDate, fmtDateTime, todayNP, addDays } from '@/lib/dates';
import { uuid } from '@/lib/schemas';
import { issueInvoice, voidInvoice, recordPayment, voidPayment } from '../actions';

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; if (!uuid.safeParse(id).success) notFound();
  const { supabase: sb, profile } = await requireSession('manager'); const today = todayNP();
  const { data: inv } = await sb.from('invoices').select('*, customers(id,name), projects(id,name)').eq('id', id).maybeSingle(); if (!inv) notFound();
  const [items, pays, bal, staff] = await Promise.all([
    sb.from('invoice_items').select('*').eq('invoice_id', id).order('sort_order'),
    sb.from('payments').select('*, receiver:profiles!payments_received_by_fkey(full_name)').eq('invoice_id', id).order('paid_at'),
    sb.from('invoice_balances').select('*').eq('invoice_id', id).single(), staffOptions(sb)]);
  const b: any = bal.data; const c = inv.currency;
  return (
    <>
      <PageHeader title={inv.invoice_number} sub={<span className="flex flex-wrap items-center gap-2"><Link className="text-brand hover:underline" href={`/customers/${inv.customers?.id}`}>{inv.customers?.name}</Link>
        {inv.projects && <Link className="text-brand hover:underline" href={`/projects/${inv.projects.id}`}>· {inv.projects.name}</Link>}<StatusBadge value={b.payment_status} text={b.payment_status.replace('_', ' ')} /></span>}
        actions={inv.status !== 'void' && <form action={voidInvoice}><input type="hidden" name="id" value={id} /><Submit variant="danger" confirm="Void this invoice? This cannot be undone. Void its payments first if any exist.">Void invoice</Submit></form>} />
      {inv.status === 'void' && <Notice tone="bad">This invoice is void and excluded from receivables.</Notice>}
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Invoice total" value={formatMoney(inv.total_minor, c)} sub={`Issued ${fmtDate(inv.issue_date)} · due ${fmtDate(inv.due_date)}`} />
        <Stat label="Received" value={formatMoney(b.paid_minor, c)} tone="ok" /><Stat label="Outstanding" value={inv.status === 'issued' ? formatMoney(b.balance_minor, c) : '—'} tone={b.payment_status === 'overdue' ? 'bad' : undefined} />
        <Stat label={inv.tax_label} value={formatMoney(inv.tax_minor, c)} sub={`${inv.tax_rate_bps / 100}% · discount ${formatMoney(inv.discount_minor, c)}`} /></div>
      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Card title="Line items"><Table head={['Description', 'Qty', 'Unit price', 'Amount']}>{(items.data ?? []).map((i: any) => (
            <tr key={i.id}><td className="td">{i.description}</td><td className="td">{Number(i.quantity)}</td><td className="td tabular-nums">{formatMoney(i.unit_price_minor, c)}</td><td className="td tabular-nums">{formatMoney(i.line_total_minor, c)}</td></tr>))}</Table>
            <p className="mt-3 text-right text-sm text-mute">Subtotal {formatMoney(inv.subtotal_minor, c)}</p></Card>
          <Card title="Payments">{!pays.data?.length ? <Empty title="No payments recorded" /> : (
            <ul className="divide-y divide-line text-sm">{pays.data.map((p: any) => (
              <li key={p.id} className="py-2.5"><div className="flex flex-wrap items-center justify-between gap-2">
                <span className={p.voided_at ? 'text-mute line-through' : 'font-medium'}>{formatMoney(p.amount_minor, p.currency)} · {label(PAY_METHODS, p.method)}</span>
                <span className="text-xs text-mute">{fmtDate(p.paid_at)} · received by {p.receiver?.full_name} {p.reference && `· ref ${p.reference}`}</span></div>
                {p.voided_at ? <p className="text-xs text-bad">Voided: {p.void_reason}</p> : (
                  <details className="mt-1"><summary className="cursor-pointer text-xs text-bad">Void this payment</summary>
                    <ActionForm action={voidPayment} className="mt-2 flex flex-wrap items-end gap-2"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="invoice_id" value={id} />
                      <Field name="reason" label="Reason" required /><Submit variant="danger" confirm="Void this payment? Received totals will drop by this amount.">Void payment</Submit></ActionForm></details>)}</li>))}</ul>)}
            {inv.status === 'issued' && b.balance_minor > 0 && (
              <div className="mt-4 border-t border-line pt-4"><h3 className="mb-3 text-sm font-semibold">Record a payment</h3>
                <ActionForm action={recordPayment} className="grid gap-3 sm:grid-cols-2" resetOnSuccess><input type="hidden" name="invoice_id" value={id} />
                  <Field name="amount" label={`Amount (${c}) — max ${formatMoney(b.balance_minor, c)}`} inputMode="decimal" required />
                  <Field name="paid_on" label="Date received" type="date" defaultValue={today} required />
                  <Field name="method" label="Method" type="select" options={PAY_METHODS} defaultValue="bank_transfer" required />
                  <Field name="reference" label="Reference / transaction ID" />
                  <Field name="received_by" label="Received by" type="select" options={staff} defaultValue={profile.id} required />
                  <Field name="notes" label="Notes" />
                  <div className="sm:col-span-2"><Submit confirm="Record this payment? It will count as money received.">Record payment</Submit></div></ActionForm></div>)}
          </Card>
        </div>
        <div className="space-y-5">
          {inv.status === 'draft' && <Card title="Issue invoice"><p className="mb-3 text-sm text-mute">Issuing locks amounts and lets you record payments.</p>
            <ActionForm action={issueInvoice} className="space-y-3"><input type="hidden" name="invoice_id" value={id} />
              <Field name="issue_date" label="Issue date" type="date" defaultValue={today} required /><Field name="due_date" label="Due date" type="date" defaultValue={addDays(today, 14)} required />
              <Submit confirm="Issue this invoice? It can no longer be edited.">Issue invoice</Submit></ActionForm></Card>}
          {inv.notes && <Card title="Notes"><p className="whitespace-pre-wrap text-sm">{inv.notes}</p></Card>}
          <p className="text-xs text-mute">Created {fmtDateTime(inv.created_at)}</p>
        </div>
      </div>
    </>
  );
}
