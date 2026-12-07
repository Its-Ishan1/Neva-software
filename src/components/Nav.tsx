'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/ui';
export type NavItem = { href: string; label: string; icon: string; group?: string };
export function Nav({ items, footer, workspace }: { items: NavItem[]; footer: React.ReactNode; workspace: string }) {
  const path = usePathname(); const [open, setOpen] = useState(false);
  let last: string | undefined;
  return (
    <>
      <header className="flex items-center justify-between bg-side px-4 py-3 text-white lg:hidden">
        <span className="text-lg font-semibold tracking-tight">Neva</span>
        <button className="rounded-md border border-white/20 px-3 py-1.5 text-sm" aria-expanded={open} aria-controls="sidebar" onClick={() => setOpen(!open)}>{open ? 'Close' : 'Menu'}</button>
      </header>
      <aside id="sidebar" className={`${open ? 'block' : 'hidden'} bg-side text-white lg:sticky lg:top-0 lg:block lg:h-screen lg:w-64 lg:shrink-0 lg:overflow-y-auto`}>
        <div className="flex h-full flex-col p-4">
          <div className="hidden px-2 pb-2 pt-1 lg:block"><p className="text-xl font-semibold tracking-tight">Neva</p><p className="mt-0.5 text-xs text-white/50">{workspace}</p></div>
          <nav aria-label="Main" className="flex-1">
            {items.map((i) => {
              const on = i.href === '/' ? path === '/' : path.startsWith(i.href);
              const heading = i.group && i.group !== last ? i.group : null; last = i.group ?? last;
              return (
                <div key={i.href}>
                  {heading && <p className="px-3 pb-1 pt-5 text-[11px] font-semibold uppercase tracking-wider text-white/40">{heading}</p>}
                  <Link href={i.href} onClick={() => setOpen(false)} aria-current={on ? 'page' : undefined}
                    className={`group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${on ? 'bg-white/15 text-white ring-1 ring-white/10' : 'text-white/70 hover:bg-white/10 hover:text-white'}`}>
                    <Icon name={i.icon} className={`h-[18px] w-[18px] ${on ? 'text-mari' : 'text-white/50 group-hover:text-white/80'}`} />{i.label}
                  </Link>
                </div>);
            })}
          </nav>
          {footer}
        </div>
      </aside>
    </>
  );
}
