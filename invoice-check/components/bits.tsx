'use client';

import { cn } from '@/lib/utils';
import type { DocStatus, Severity } from '@/lib/types';
import { LoaderCircle, TriangleAlert } from 'lucide-react';
import type React from 'react';

/** 状態の印。承認は緑の丸印、保留・差し戻し・支払保留は朱の角印、要確認は蛍光ペン */
export function StatusStamp({ status, size = 'md' }: { status: DocStatus; size?: 'sm' | 'md' | 'lg' }) {
  const sz = size === 'lg' ? 'h-14 w-14 text-[13px]' : size === 'sm' ? 'h-auto px-1.5 py-0.5 text-[11px]' : 'h-auto px-2 py-0.5 text-xs';
  if (status === '承認済' && size === 'lg') {
    return (
      <span className={cn('mincho inline-flex -rotate-6 items-center justify-center rounded-full border-[2.5px] border-double border-ok text-ok', sz)} aria-label="承認済">
        承認
      </span>
    );
  }
  const style: Record<DocStatus, string> = {
    照合OK: 'border-ok/60 bg-ok-soft text-ok',
    要確認: 'border-hl-edge/70 bg-hl text-foreground',
    支払保留: 'border-stamp bg-stamp-soft text-stamp font-semibold',
    保留: 'border-stamp bg-stamp-soft text-stamp font-semibold',
    差し戻し: 'border-stamp bg-stamp-soft text-stamp font-semibold',
    検収待ち: 'border-wait/50 bg-wait-soft text-wait',
    承認済: 'border-ok bg-card text-ok font-semibold',
    対象外: 'border-border bg-muted text-muted-foreground',
  };
  return <span className={cn('inline-flex shrink-0 items-center whitespace-nowrap rounded border', style[status], sz)}>{status === '承認済' ? '◎ 承認済' : status}</span>;
}

export const SEVERITY_LABEL: Record<Severity, string> = { HOLD: '支払保留', REVIEW: '要確認', WAIT: '検収待ち', OK: 'OK' };
export function SeverityBadge({ severity }: { severity: Severity }) {
  const style: Record<Severity, string> = {
    HOLD: 'border-stamp bg-stamp-soft text-stamp font-semibold',
    REVIEW: 'border-hl-edge/70 bg-hl text-foreground',
    WAIT: 'border-wait/50 bg-wait-soft text-wait',
    OK: 'border-ok/50 bg-ok-soft text-ok',
  };
  return <span className={cn('inline-flex shrink-0 items-center whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px]', style[severity])}>{SEVERITY_LABEL[severity]}</span>;
}

/** Snowflake の機能が働いている場所を示す小さな札 */
export function SfChip({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-primary/25 bg-ink-soft px-2 py-0.5 text-[11px] text-primary', className)}>
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M5 0.6v8.8M0.6 5h8.8M1.9 1.9l6.2 6.2M8.1 1.9L1.9 8.1" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>
      {children}
    </span>
  );
}

export function PageHeader({ title, sub, chips, right }: { title: string; sub?: React.ReactNode; chips?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="mincho text-2xl text-foreground sm:text-[26px]">{title}</h1>
        {sub && <p className="mt-1 text-sm text-muted-foreground">{sub}</p>}
        {chips && <div className="mt-2 flex flex-wrap gap-1.5">{chips}</div>}
      </div>
      {right}
    </div>
  );
}

export function Loading({ label = '読み込んでいます…', className }: { label?: string; className?: string }) {
  return (
    <div className={cn('flex items-center gap-2 py-10 text-sm text-muted-foreground', className)} role="status">
      <LoaderCircle className="h-4 w-4 animate-spin" />
      {label}
    </div>
  );
}

export function ErrorState({ message, className }: { message: string; className?: string }) {
  return (
    <div className={cn('flex items-start gap-2 rounded-md border border-stamp/40 bg-stamp-soft px-4 py-3 text-sm text-stamp', className)} role="alert">
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-md border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">{children}</div>;
}

export function Stat({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: 'ok' | 'hl' | 'stamp' | 'wait' | 'ink' }) {
  const bar = { ok: 'bg-ok', hl: 'bg-hl-edge', stamp: 'bg-stamp', wait: 'bg-wait', ink: 'bg-primary' }[tone ?? 'ink'];
  return (
    <div className="sheet relative overflow-hidden px-4 py-3">
      <span className={cn('absolute inset-y-0 left-0 w-1', bar)} />
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="num mt-1 text-xl font-medium text-foreground">{value}</div>
      {sub && <div className="mt-0.5 text-[11px] text-muted-foreground">{sub}</div>}
    </div>
  );
}
