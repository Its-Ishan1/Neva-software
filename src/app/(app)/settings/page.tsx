import Link from 'next/link';
import { requireSession, ROLE_LABEL } from '@/lib/auth';
import { PageHeader, Card, Table, Badge, StatusBadge } from '@/components/ui';
import { ActionForm, Field, Submit } from '@/components/ActionForm';
import { ROLES, CURRENCIES } from '@/lib/constants';
import { bpsToPct } from '@/lib/money';
import { changeRole, setActive, inviteStaff, saveBusinessSettings } from './actions';
export const metadata = { title: 'Owner settings' };
export default async function Settings() {
  const { supabase, profile } = await requireSession('admin');
  const [staff, st] = await Promise.all([supabase.from('profiles').select('id,full_name,email,role,is_active').order('full_name'), supabase.from('app_settings').select('key,value')]);
  const cfg = Object.fromEntries((st.data ?? []).map((r: any) => [r.key, r.value]));
  return (
    <>
      <PageHeader title="Owner settings" sub="Only owners can see this page. Every change here is written to the activity log." actions={<Link className="btn-ghost" href="/activity">Activity log</Link>} />
      <div className="space-y-5">
        <Card title="Staff accounts">
          <Table head={['Name', 'Email', 'Role', 'Status', '']}>{(staff.data ?? []).map((u: any) => { const me = u.id === profile.id; return (
            <tr key={u.id}><td className="td font-medium">{u.full_name} {me && <Badge>You</Badge>}</td><td className="td">{u.email}</td>
              <td className="td">{me ? ROLE_LABEL[u.role as 'admin'] : <form action={changeRole} className="flex gap-1"><input type="hidden" name="id" value={u.id} />
                <select name="role" defaultValue={u.role} aria-label={`Role of ${u.full_name}`} className="input !w-auto !py-1">{ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</select><Submit variant="ghost" confirm={`Change ${u.full_name}'s role?`}>Save</Submit></form>}</td>
              <td className="td"><StatusBadge value={u.is_active ? 'active' : 'cancelled'} text={u.is_active ? 'Active' : 'Deactivated'} /></td>
              <td className="td">{!me && <form action={setActive}><input type="hidden" name="id" value={u.id} /><input type="hidden" name="active" value={u.is_active ? '0' : '1'} />
                <Submit variant={u.is_active ? 'danger' : 'ghost'} confirm={u.is_active ? `Deactivate ${u.full_name}? They will lose all access immediately.` : `Reactivate ${u.full_name}?`}>{u.is_active ? 'Deactivate' : 'Reactivate'}</Submit></form>}</td></tr>); })}</Table>
        </Card>
        <div className="grid gap-5 lg:grid-cols-2">
          <Card title="Invite a staff member"><p className="mb-3 text-sm text-mute">They receive an email to set a password. There is no public sign-up.</p>
            <ActionForm action={inviteStaff} className="space-y-3" resetOnSuccess><Field name="full_name" label="Full name" required /><Field name="email" label="Work email" type="email" required />
              <Field name="role" label="Role" type="select" options={ROLES} defaultValue="staff" required hint="Staff: assigned work only. Manager: customers, projects, money. Owner: everything + this page." /><Submit>Send invitation</Submit></ActionForm></Card>
          <Card title="Business defaults"><ActionForm action={saveBusinessSettings} className="space-y-3">
            <Field name="default_currency" label="Default currency" type="select" options={CURRENCIES} defaultValue={cfg.default_currency ?? 'NPR'} required />
            <Field name="tax_label" label="Tax label on invoices" defaultValue={cfg.tax_label ?? 'Tax'} required />
            <Field name="tax_rate" label="Default tax rate %" inputMode="decimal" defaultValue={bpsToPct(Number(cfg.default_tax_rate_bps ?? 0))} required hint="Not validated against Nepal tax law. Confirm the correct rate with your accountant." />
            <Submit>Save defaults</Submit></ActionForm></Card>
        </div>
        <Card title="Access rules in force"><ul className="list-disc space-y-1 pl-5 text-sm">
          <li><b>Staff</b> see only customers, projects and tasks they are assigned to, plus company stock. They cannot see invoices, payments or expenses.</li>
          <li><b>Managers</b> manage customers, projects, tasks, invoices, payments and expenses, and can read the activity log.</li>
          <li><b>Owners</b> additionally manage staff, roles and these settings. You cannot change your own role or deactivate yourself.</li>
          <li>Deactivated users are blocked at the database level and their sign-in is disabled.</li>
          <li>Payments and stock movements are never edited or deleted; mistakes are voided or corrected with a new entry.</li></ul></Card>
      </div>
    </>
  );
}
