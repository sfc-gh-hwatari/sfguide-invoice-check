'use client';

import { ErrorState, Loading, SfChip, StatusStamp } from '@/components/bits';
import { FlagBadge } from '@/components/contracts-view';
import { DocViewer } from '@/components/doc-viewer';
import { useApi } from '@/lib/api-client';
import { daysLabel, num, ymd } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ContractDetail } from '@/lib/types';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import type React from 'react';
import { useEffect, useState } from 'react';

export const CONTRACT_LABELS: Record<string, string> = {
  title: '表題', counterparty: '相手方', start_date: '開始日', end_date: '終了日', auto_renewal: '自動更新',
  renewal_months: '更新の期間', notice_months: '解約予告の期間', renewal_clause: '契約期間・更新', termination_clause: '解約',
  payment_terms: '支払条件', price_revision: '価格改定', price_revision_date: '価格改定の日', cap: '上限', prices: '料金表',
  bank_change: '振込先の変更',
};

export function ContractView({ contractId }: { contractId: string }) {
  const q = useApi<ContractDetail>(`/api/contracts/${contractId}`);
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => { window.scrollTo(0, 0); }, [contractId]);
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState message={q.error.message} />;
  if (!q.data) return null;
  const d = q.data;
  const c = d.contract;
  const terms: [string, string, React.ReactNode][] = [
    ['start_date', '開始日', <span key="s" className="num">{ymd(c.startDate)}</span>],
    ['end_date', '当初の終了日', <span key="e" className="num">{ymd(c.endDate)}</span>],
    ['auto_renewal', '自動更新', c.autoRenewal ? `あり（${c.renewalMonths} か月ごと）` : 'なし'],
    ['notice_months', '解約予告', c.noticeMonths ? `満了の ${c.noticeMonths} か月前まで` : '—'],
  ];
  const mismatches = d.billing.filter((b) => b.contractPrice !== null && b.unitPrice !== null && b.unitPrice !== b.contractPrice);

  return (
    <div className="mx-auto max-w-[1440px]">
      <Link href="/contracts/" className="mb-3 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary">
        <ArrowLeft className="h-3.5 w-3.5" />契約書の一覧へ戻る
      </Link>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs text-muted-foreground">{c.vendorName}・担当 {c.ownerDept}</div>
          <h1 className="mincho mt-1 text-xl sm:text-2xl">{c.title}</h1>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <SfChip>AI_EXTRACT で条項を読み取り</SfChip>
            <SfChip>読み取り位置の表示はプレビュー機能</SfChip>
          </div>
        </div>
        <FlagBadge flag={c.flag} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="sheet order-2 overflow-hidden lg:order-1 lg:sticky lg:top-4 lg:h-[calc(100vh-6rem)] lg:self-start" aria-label="契約書">
          <DocViewer fileName={d.fileName} pages={d.pages} boxes={d.boxes} active={active} onPick={setActive} labels={CONTRACT_LABELS} />
        </section>

        <div className="order-1 min-w-0 space-y-5 lg:order-2">
          <section className="sheet p-4">
            <h2 className="mincho text-[15px]">期限</h2>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-md border px-3 py-2">
                <div className="text-[11px] text-muted-foreground">現在の期間の満了</div>
                <div className="num mt-0.5 text-[15px]">{ymd(c.termEnd)}</div>
                <div className="text-[11px] text-muted-foreground">{daysLabel(c.termDaysLeft)}</div>
              </div>
              {c.autoRenewal && (
                <div className={cn('rounded-md border px-3 py-2', (c.noticeDaysLeft ?? 99) <= 30 && 'border-stamp/60 bg-stamp-soft')}>
                  <div className="text-[11px] text-muted-foreground">解約予告の期限</div>
                  <div className="num mt-0.5 text-[15px]">{ymd(c.noticeDeadline)}</div>
                  <div className={cn('text-[11px]', (c.noticeDaysLeft ?? 99) <= 30 ? 'font-medium text-stamp' : 'text-muted-foreground')}>{daysLabel(c.noticeDaysLeft)}</div>
                </div>
              )}
              {c.autoRenewal && (
                <div className="rounded-md border px-3 py-2">
                  <div className="text-[11px] text-muted-foreground">次の更新日</div>
                  <div className="num mt-0.5 text-[15px]">{ymd(c.nextRenewal)}</div>
                  <div className="text-[11px] text-muted-foreground">申し出がなければ自動で更新</div>
                </div>
              )}
              {c.priceRevisionDate && (
                <div className="rounded-md border border-hl-edge/60 bg-hl-soft px-3 py-2">
                  <div className="text-[11px] text-muted-foreground">価格改定</div>
                  <div className="num mt-0.5 text-[15px]">{ymd(c.priceRevisionDate)}</div>
                  <div className="text-[11px] text-muted-foreground">条項どおり改定</div>
                </div>
              )}
            </div>
            <dl className="mt-3 grid grid-cols-[6.5rem_1fr] gap-y-1 text-[13px]">
              {terms.map(([k, label, v]) => (
                <div key={k} className="contents">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd><button type="button" className="text-left hover:underline" onClick={() => setActive(k)}>{v}</button></dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="sheet">
            <div className="border-b px-4 py-2.5"><h2 className="mincho text-[15px]">読み取った条項</h2></div>
            <ul className="divide-y">
              {d.clauses.filter((x) => x.text).map((x) => (
                <li key={x.key}>
                  <button type="button" onClick={() => setActive(x.key)} className={cn('block w-full px-4 py-2.5 text-left hover:bg-hl-soft', active === x.key && 'bg-hl-soft')}>
                    <div className="text-[11px] font-medium text-muted-foreground">{x.label}</div>
                    <div className="mt-0.5 text-[13px] leading-relaxed">{x.text}</div>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          {d.prices.length > 0 && (
            <section className="sheet">
              <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
                <h2 className="mincho text-[15px]">料金表と今月の請求</h2>
                <SfChip>単価（契約）の照合</SfChip>
                {mismatches.length > 0 && <span className="ml-auto text-xs font-medium text-stamp">単価の違い {mismatches.length} 行</span>}
              </div>
              <div className="scroll-x">
                <table className="w-full min-w-[520px] text-[12.5px]">
                  <thead>
                    <tr className="border-b text-left text-[11px] text-muted-foreground">
                      <th className="px-4 py-2 font-medium">品目（契約の料金表）</th>
                      <th className="px-2 py-2 text-right font-medium">契約単価</th>
                      <th className="px-2 py-2 font-medium">請求書</th>
                      <th className="px-2 py-2 text-right font-medium">請求単価</th>
                      <th className="px-4 py-2 text-right font-medium">数量</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.prices.map((p) => {
                      const bills = d.billing.filter((b) => b.contractItem === p.item);
                      if (bills.length === 0) {
                        return (
                          <tr key={p.rowNo} className="border-b last:border-0">
                            <td className="px-4 py-1.5">{p.item}</td>
                            <td className="num px-2 py-1.5 text-right">{num(p.unitPrice)}<span className="text-muted-foreground">/{p.unit}</span></td>
                            <td className="px-2 py-1.5 text-muted-foreground" colSpan={3}>今月の請求なし</td>
                          </tr>
                        );
                      }
                      return bills.map((b, i) => {
                        const bad = b.unitPrice !== null && b.unitPrice !== p.unitPrice;
                        return (
                          <tr key={`${p.rowNo}-${i}`} className={cn('border-b last:border-0', bad && 'bg-stamp-soft')}>
                            <td className="px-4 py-1.5">{i === 0 ? p.item : ''}</td>
                            <td className="num px-2 py-1.5 text-right">{i === 0 ? <>{num(p.unitPrice)}<span className="text-muted-foreground">/{p.unit}</span></> : ''}</td>
                            <td className="px-2 py-1.5"><Link href={`/invoices/${b.docId}/`} className="num text-primary hover:underline">{b.invoiceNumber}</Link> <StatusStamp status={b.status} size="sm" /></td>
                            <td className={cn('num px-2 py-1.5 text-right', bad && 'font-semibold text-stamp')}>{num(b.unitPrice)}</td>
                            <td className="num px-4 py-1.5 text-right">{num(b.qty)}</td>
                          </tr>
                        );
                      });
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
