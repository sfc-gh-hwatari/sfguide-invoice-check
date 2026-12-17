'use client';

import { Empty, ErrorState, Loading, PageHeader, SfChip, Stat, StatusStamp } from '@/components/bits';
import { useApi } from '@/lib/api-client';
import { jpDate, man, md, mdTime, yen } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { DocStatus, Inbox, InboxDoc } from '@/lib/types';
import { Search } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';

const FILTERS: { key: string; label: string; test: (d: InboxDoc) => boolean }[] = [
  { key: 'all', label: 'すべて', test: () => true },
  { key: 'open', label: '要対応', test: (d) => ['要確認', '支払保留', '検収待ち'].includes(d.status) },
  { key: 'ok', label: '照合OK（未承認）', test: (d) => d.status === '照合OK' },
  { key: 'done', label: '判断済み', test: (d) => ['承認済', '保留', '差し戻し'].includes(d.status) },
  { key: 'other', label: '対象外', test: (d) => d.status === '対象外' },
];

const TYPE_STYLE: Record<string, string> = {
  請求書: 'border-primary/30 text-primary',
  見積書: 'border-wait/40 text-wait',
  納品書: 'border-wait/40 text-wait',
};

export function InboxView() {
  const q = useApi<Inbox>('/api/inbox');
  const [filter, setFilter] = useState('all');
  const [text, setText] = useState('');
  const docs = q.data?.docs ?? [];
  const shown = useMemo(() => {
    const f = FILTERS.find((x) => x.key === filter) ?? FILTERS[0];
    const t = text.trim();
    return docs.filter((d) => f.test(d) && (!t || `${d.vendorName ?? ''} ${d.invoiceNumber ?? ''} ${d.fileName}`.includes(t)));
  }, [docs, filter, text]);

  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState message={q.error.message} />;
  if (!q.data) return null;
  const { config } = q.data;
  const invoices = docs.filter((d) => d.docType === '請求書');
  const sum = (s: DocStatus[]) => {
    const xs = invoices.filter((d) => s.includes(d.status));
    return { n: xs.length, amount: xs.reduce((a, d) => a + (d.total ?? 0), 0) };
  };
  const ok = sum(['照合OK']);
  const review = sum(['要確認']);
  const hold = sum(['支払保留', '保留', '差し戻し']);
  const wait = sum(['検収待ち']);
  const done = sum(['承認済']);
  // This week = from the Monday of the as-of date's week
  const asOfMs = Date.parse(`${config.asOf}T00:00:00Z`);
  const monday = new Date(asOfMs - ((new Date(asOfMs).getUTCDay() + 6) % 7) * 86400000).toISOString().slice(0, 10);
  const today = docs.filter((d) => d.receivedAt.slice(0, 10) >= monday).length;

  return (
    <div className="mx-auto max-w-[1280px]">
      <PageHeader
        title="受領一覧"
        sub={<>{jpDate(config.asOf)}時点・11月納品分の請求書（11/25〜12/10 受領）</>}
        chips={<><SfChip>AI_CLASSIFY で書類を仕分け</SfChip><SfChip>AI_EXTRACT で項目と明細を読み取り</SfChip><SfChip>Snowflake Scripting で照合</SfChip></>}
      />
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <Stat label="受領した書類" value={`${docs.length} 件`} sub={`請求書 ${invoices.length}・対象外 ${docs.length - invoices.length}・今週 ${today}`} tone="ink" />
        <Stat label="照合OK（承認待ち）" value={`${ok.n} 件`} sub={man(ok.amount)} tone="ok" />
        <Stat label="要確認" value={`${review.n} 件`} sub={man(review.amount)} tone="hl" />
        <Stat label="支払保留" value={`${hold.n} 件`} sub={man(hold.amount)} tone="stamp" />
        <Stat label="検収待ち" value={`${wait.n} 件`} sub={man(wait.amount)} tone="wait" />
        <Stat label="承認済" value={`${done.n} 件`} sub={man(done.amount)} tone="ok" />
      </div>

      <div className="sheet">
        <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2.5">
          <div className="scroll-x flex gap-1" role="tablist" aria-label="絞り込み">
            {FILTERS.map((f) => {
              const n = docs.filter(f.test).length;
              return (
                <button
                  key={f.key}
                  type="button"
                  role="tab"
                  aria-selected={filter === f.key}
                  onClick={() => setFilter(f.key)}
                  className={cn('shrink-0 rounded-md px-2.5 py-1 text-xs', filter === f.key ? 'bg-primary text-primary-foreground' : 'text-foreground/80 hover:bg-accent')}
                >
                  {f.label} <span className="num opacity-80">{n}</span>
                </button>
              );
            })}
          </div>
          <label className="ml-auto flex w-full items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-xs sm:w-60">
            <Search className="h-3.5 w-3.5 text-muted-foreground" />
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="請求元・請求書番号で探す" className="w-full bg-transparent outline-none placeholder:text-muted-foreground" />
          </label>
        </div>
        {shown.length === 0 ? (
          <div className="p-4"><Empty>この条件に合う書類はありません。</Empty></div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="scroll-x hidden md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="px-3 py-2 font-medium">受領</th>
                    <th className="px-3 py-2 font-medium">種別</th>
                    <th className="px-3 py-2 font-medium">請求元</th>
                    <th className="px-3 py-2 font-medium">請求書番号</th>
                    <th className="px-3 py-2 text-right font-medium">金額（税込）</th>
                    <th className="px-3 py-2 font-medium">支払予定</th>
                    <th className="px-3 py-2 font-medium">照合の結果</th>
                    <th className="px-3 py-2 font-medium">状態</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((d) => (
                    <tr key={d.docId} className="border-b last:border-0 hover:bg-hl-soft">
                      <td className="whitespace-nowrap px-3 py-2">
                        <Link href={`/invoices/${d.docId}/`} className="block">
                          <span className="num text-[13px]">{mdTime(d.receivedAt)}</span>
                          <span className="block text-[11px] text-muted-foreground">{d.channel}</span>
                        </Link>
                      </td>
                      <td className="px-3 py-2"><span className={cn('rounded border px-1.5 py-0.5 text-[11px]', TYPE_STYLE[d.docType] ?? 'text-muted-foreground')}>{d.docType}</span></td>
                      <td className="max-w-[240px] px-3 py-2">
                        {d.vendorName ? (
                          <Link href={`/invoices/${d.docId}/`} className="font-medium text-foreground hover:text-primary hover:underline">{d.vendorName}</Link>
                        ) : (
                          <Link href={`/invoices/${d.docId}/`} className="num break-all text-[12px] text-muted-foreground hover:text-primary hover:underline">{d.fileName}</Link>
                        )}
                      </td>
                      <td className="num whitespace-nowrap px-3 py-2 text-[13px]">{d.invoiceNumber ?? <span className="text-muted-foreground">—</span>}</td>
                      <td className="num whitespace-nowrap px-3 py-2 text-right">{d.total !== null ? yen(d.total) : '—'}</td>
                      <td className="num whitespace-nowrap px-3 py-2 text-[13px]">{d.payRun ? md(d.payRun) : '—'}</td>
                      <td className="px-3 py-2 text-xs">
                        {d.status === '対象外' ? <span className="text-muted-foreground">{d.docType}のため照合しない</span>
                          : d.issues > 0 ? <span className="marker">{d.issueNames}</span> : <span className="text-ok">すべて一致</span>}
                      </td>
                      <td className="px-3 py-2"><StatusStamp status={d.status} size="sm" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Mobile list */}
            <ul className="divide-y md:hidden">
              {shown.map((d) => (
                <li key={d.docId}>
                  <Link href={`/invoices/${d.docId}/`} className="flex items-start gap-3 px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{d.vendorName ?? d.fileName}</div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground"><span className="num">{mdTime(d.receivedAt)}</span>・{d.docType}{d.issues > 0 ? `・${d.issueNames}` : ''}</div>
                    </div>
                    <div className="text-right">
                      <div className="num text-sm">{d.total !== null ? yen(d.total) : '—'}</div>
                      <div className="mt-1"><StatusStamp status={d.status} size="sm" /></div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <p className="mt-3 text-[11px] text-muted-foreground">
        受領日時は経理部の受付（メール・郵送スキャン・FAX）に届いた時刻です。行を押すと、書類と読み取り結果・照合の詳細を開きます。
      </p>
    </div>
  );
}
