import { requireSession, ROLE_LABEL, isManager } from '@/lib/auth';
import { Nav, type NavItem } from '@/components/Nav';
import { Avatar } from '@/components/ui';
import { signOut } from '../login/actions';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireSession();
  const owner = profile.role === 'admin'; const m = isManager(profile.role);
  // Three different "sides": Owner sees everything, Manager sees operations + billing, Staff sees only their work.
  const items: NavItem[] = [
    { href: '/', label: owner ? 'Overview' : m ? 'Overview' : 'My work', icon: 'home' },
    { href: '/customers', label: 'Customers', icon: 'users', group: 'Work' },
    { href: '/projects', label: 'Projects', icon: 'folder', group: 'Work' },
    { href: '/tasks', label: 'Tasks', icon: 'check', group: 'Work' },
    ...(m ? [{ href: '/invoices', label: 'Invoices & payments', icon: 'receipt', group: 'Money' }] : []),
    ...(owner ? [{ href: '/expenses', label: 'Expenses', icon: 'wallet', group: 'Money' }] : []),
    { href: '/inventory', label: 'Company stock', icon: 'box', group: 'Company' },
    ...(owner ? [{ href: '/activity', label: 'Activity log', icon: 'shield', group: 'Owner only' }, { href: '/settings', label: 'Team & settings', icon: 'sliders', group: 'Owner only' }] : []),
  ];
  const workspace = owner ? 'Owner workspace' : m ? 'Manager workspace' : 'Staff workspace';
  return (
    <div className="min-h-screen flex-col lg:flex lg:flex-row">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">Skip to content</a>
      <Nav items={items} workspace={workspace} footer={
        <div className="mt-4 border-t border-white/10 pt-4">
          <div className="flex items-center gap-3 px-1"><Avatar name={profile.full_name} size={9} />
            <div className="min-w-0"><p className="truncate text-sm font-medium">{profile.full_name}</p><p className="text-xs text-white/50">{ROLE_LABEL[profile.role]}</p></div></div>
          <form action={signOut} className="mt-3"><button className="w-full rounded-lg border border-white/20 px-3 py-2 text-sm text-white/80 hover:bg-white/10">Sign out</button></form>
        </div>} />
      <main id="main" className="min-w-0 flex-1 px-4 py-6 lg:px-10 lg:py-8">{children}</main>
    </div>
  );
}
