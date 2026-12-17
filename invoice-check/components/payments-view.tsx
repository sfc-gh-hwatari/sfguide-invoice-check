'use client';

import { ErrorState, Loading, PageHeader, SfChip, Stat, StatusStamp } from '@/components/bits';
import { useApi } from '@/lib/api-client';
import { jpDate, man, md, yen } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { DocStatus, Payments } from '@/lib/types';
import Link from 'next/link';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

// How each status counts for a payment run
const BUCKETS: { key: string; label: string; statuses: DocStatus[]; color: string }[] = [
  { key: 'approved', label: '承認済（支払う）', statuses: ['承認済'], color: 'var(--ok)' },
  { key: 'ready', label: '照合OK（承認待ち）', statuses: ['照合OK'], color: 'var(--chart-1)' },
  { key: 'review', label: '要確認', statuses: ['要確認'], color: 'var(--hl-edge)' },
  { key: 'wait', label: '検収待ち', statuses: ['検収待ち'], color: 'var(--wait)' },
  { key: 'hold', label: '保留・差し戻し', statuses: ['支払保留', '保留', '差し戻し'], color: 'var(--stamp)' },
];

export function PaymentsView() {
  const q = useApi<Payments>('/api/payments');
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState message={q.error.message} />;
  if (!q.data) return null;
  const { config, rows } = q.data;
  const runs = [...new Set(rows.map((r) => r.payRun))].sort();
  const total = (run: string | null, statuses?: DocStatus[]) =>
    rows.filter((r) => (run === null || r.payRun === run) && (!statuses || statuses.includes(r.status))).reduce((a, r) => a + r.total, 0);
  const chart = runs.map((run) => ({
    run: md(run),
    ...Object.fromEntries(BUCKETS.map((b) => [b.key, Math.round(total(run, b.statuses) / 10000)])),
  }));
  const approved = total(null, ['承認済']);
  const ready = total(null, ['照合OK']);
  const blocked = total(null, ['要確認', '検収待ち', '支払保留', '保留', '差し戻し']);

  return (
    <div className="mx-auto max-w-[1280px]">
      <PageHeader
        title="支払予定"
        sub={<>{jpDate(config.asOf)}時点・取引先マスタの支払条件で決まる支払日ごとに、承認の状況をまとめています。</>}
        chips={<SfChip>照合の結果と判断（AP.DECISIONS）から集計</SfChip>}
      />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="請求の合計" value={man(total(null))} sub={`${rows.length} 件・支払日 ${runs.length} 回`} tone="ink" />
        <Stat label="承認済" value={man(approved)} sub={`${rows.filter((r) => r.status === '承認済').length} 件`} tone="ok" />
        <Stat label="照合OK（承認待ち）" value={man(ready)} sub={`${rows.filter((r) => r.status === '照合OK').length} 件`} tone="ink" />
        <Stat label="確認が済むまで払わない" value={man(blocked)} sub={`${rows.filter((r) => !['承認済', '照合OK'].includes(r.status)).length} 件`} tone="stamp" />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <section className="sheet min-w-0 p-4 lg:sticky lg:top-4 lg:self-start">
          <h2 className="mincho text-[15px]">支払日ごとの金額（万円）</h2>
          <div className="mt-3 h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                <XAxis dataKey="run" tick={{ fill: 'var(--chart-axis)', fontSize: 12 }} axisLine={{ stroke: 'var(--chart-grid)' }} tickLine={false} />
                <YAxis tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} axisLine={false} tickLine={false} width={48} />
                <Tooltip
                  cursor={{ fill: 'var(--hl-soft)' }}
                  contentStyle={{ background: 'var(--popover)', border: '1px solid var(--border)', borderRadius: 6, fontSize: 12, color: 'var(--foreground)' }}
                  formatter={(v, name) => [`${Number(v).toLocaleString('ja-JP')} 万円`, String(name)]}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                {BUCKETS.map((b) => <Bar key={b.key} dataKey={b.key} name={b.label} stackId="a" fill={b.color} maxBarSize={72} isAnimationActive={false} />)}
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
            支払日は、取引先マスタの支払条件（月末締め翌月 25 日払い・月末締め翌々月 10 日払い）で決まります。承認済だけが支払の対象です。
          </p>
          <div className="scroll-x mt-4">
          <table className="w-full min-w-[320px] text-[12.5px]">
            <thead>
              <tr className="border-b text-left text-[11px] text-muted-foreground">
                <th className="py-1.5 font-medium">支払日</th>
                <th className="py-1.5 text-right font-medium">支払う（承認済）</th>
                <th className="py-1.5 text-right font-medium">承認待ち</th>
                <th className="py-1.5 text-right font-medium">止めている</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => (
                <tr key={run} className="border-b last:border-0">
                  <td className="num py-1.5">{md(run)}</td>
                  <td className="num py-1.5 text-right text-ok">{yen(total(run, ['承認済']))}</td>
                  <td className="num py-1.5 text-right">{yen(total(run, ['照合OK']))}</td>
                  <td className="num py-1.5 text-right text-stamp">{yen(total(run, ['要確認', '検収待ち', '支払保留', '保留', '差し戻し']))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </section>

        <div className="min-w-0 space-y-5">
          {runs.map((run) => {
            const list = rows.filter((r) => r.payRun === run);
            return (
              <section key={run} className="sheet">
                <div className="flex flex-wrap items-baseline gap-2 border-b px-4 py-2.5">
                  <h2 className="mincho text-[15px]">{jpDate(run)} 支払</h2>
                  <span className="text-xs text-muted-foreground">{list.length} 件</span>
                  <span className="num ml-auto text-sm">{yen(total(run))}</span>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 border-b px-4 py-2 text-[11.5px]">
                  {BUCKETS.map((b) => {
                    const v = total(run, b.statuses);
                    if (v === 0) return null;
                    return <span key={b.key} className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: b.color }} />{b.label} <span className="num">{yen(v)}</span></span>;
                  })}
                </div>
                <ul className="divide-y">
                  {list.map((r) => (
                    <li key={r.docId}>
                      <Link href={`/invoices/${r.docId}/`} className={cn('flex items-center gap-3 px-4 py-2 text-[13px] hover:bg-hl-soft')}>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{r.vendorName}</span>
                          <span className="num block text-[11px] text-muted-foreground">{r.invoiceNumber}</span>
                        </span>
                        <span className="num shrink-0">{yen(r.total)}</span>
                        <span className="w-[4.8rem] shrink-0 text-right"><StatusStamp status={r.status} size="sm" /></span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
