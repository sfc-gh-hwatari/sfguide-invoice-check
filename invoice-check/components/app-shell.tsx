'use client';

import { BrandMark } from '@/components/brand-mark';
import { SampleBanner } from '@/components/sample-banner';
import { useTheme } from '@/components/theme-provider';
import { useApi } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import type { Inbox } from '@/lib/types';
import { Building2, CalendarClock, FileSignature, Inbox as InboxIcon, Moon, Sun, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type React from 'react';

const NAV = [
  { href: '/', label: '受領一覧', icon: InboxIcon, match: (p: string) => p === '/' || p.startsWith('/invoices') },
  { href: '/exceptions/', label: '例外', icon: TriangleAlert, match: (p: string) => p.startsWith('/exceptions') },
  { href: '/contracts/', label: '契約書', icon: FileSignature, match: (p: string) => p.startsWith('/contracts') },
  { href: '/payments/', label: '支払予定', icon: CalendarClock, match: (p: string) => p.startsWith('/payments') },
  { href: '/vendors/', label: '取引先', icon: Building2, match: (p: string) => p.startsWith('/vendors') },
];

function ThemeSwitch({ compact = false }: { compact?: boolean }) {
  const { resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme === 'dark';
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      className={cn('inline-flex items-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground', compact && 'px-1.5')}
      aria-label={dark ? 'ライトモードに切り替える' : 'ダークモードに切り替える'}
    >
      {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      {!compact && <span>{dark ? 'ライト' : 'ダーク'}</span>}
    </button>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const raw = usePathname() ?? '/';
  const path = raw.replace(/^\/sfguide-invoice-check\/try/, '') || '/';
  const inbox = useApi<Inbox>('/api/inbox');
  const docs = inbox.data?.docs ?? [];
  const open = docs.filter((d) => ['要確認', '支払保留', '検収待ち'].includes(d.status)).length;
  const counts: Record<string, number | null> = { '/': inbox.data ? docs.length : null, '/exceptions/': inbox.data ? open : null };

  return (
    <div className="flex min-h-screen flex-col">
      <SampleBanner />
      <div className="flex min-h-0 flex-1">
        {/* Sidebar (desktop) */}
        <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r bg-card/70 lg:flex">
          <Link href="/" className="flex items-center gap-2.5 px-5 pb-4 pt-5">
            <BrandMark size={32} />
            <span className="leading-tight">
              <span className="mincho block text-[17px] text-primary">請求書チェック</span>
              <span className="block text-[10.5px] text-muted-foreground">サンプル工業株式会社 経理部</span>
            </span>
          </Link>
          <nav className="flex flex-col gap-0.5 px-3" aria-label="画面">
            {NAV.map((n) => {
              const active = n.match(path);
              const Icon = n.icon;
              const c = counts[n.href];
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  className={cn(
                    'group flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors',
                    active ? 'bg-ink-soft font-semibold text-primary' : 'text-foreground/80 hover:bg-accent hover:text-foreground',
                  )}
                  aria-current={active ? 'page' : undefined}
                >
                  <Icon className={cn('h-4 w-4', active ? 'text-primary' : 'text-muted-foreground')} />
                  <span className="flex-1">{n.label}</span>
                  {c !== null && c !== undefined && (
                    <span className={cn('num rounded px-1.5 text-[11px]', n.href === '/exceptions/' ? 'bg-stamp-soft text-stamp' : 'bg-muted text-muted-foreground')}>{c}</span>
                  )}
                </Link>
              );
            })}
          </nav>
          <div className="mt-auto space-y-2 border-t px-4 py-4 text-[11px] leading-relaxed text-muted-foreground">
            <p>
              書類は <span className="font-medium text-foreground/80">AI_CLASSIFY</span> で仕分け、
              <span className="font-medium text-foreground/80">AI_EXTRACT</span> で読み取り、Snowflake の照合ルールで確かめています。
            </p>
            <ThemeSwitch />
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Header + nav (mobile and tablet) */}
          <header className="sticky top-0 z-20 border-b bg-card/95 backdrop-blur lg:hidden">
            <div className="flex items-center gap-2 px-4 py-2.5">
              <Link href="/" className="flex items-center gap-2">
                <BrandMark size={26} />
                <span className="mincho text-base text-primary">請求書チェック</span>
              </Link>
              <div className="ml-auto">
                <ThemeSwitch compact />
              </div>
            </div>
            <nav className="scroll-x flex gap-1 px-3 pb-2" aria-label="画面">
              {NAV.map((n) => {
                const active = n.match(path);
                return (
                  <Link
                    key={n.href}
                    href={n.href}
                    className={cn('shrink-0 rounded-full border px-3 py-1 text-xs', active ? 'border-primary bg-primary text-primary-foreground' : 'bg-card text-foreground/80')}
                  >
                    {n.label}
                  </Link>
                );
              })}
            </nav>
          </header>
          <main className="min-w-0 flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-7">{children}</main>
        </div>
      </div>
    </div>
  );
}
