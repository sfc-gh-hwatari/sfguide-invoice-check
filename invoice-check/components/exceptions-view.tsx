'use client';

import { Empty, ErrorState, Loading, PageHeader, SeverityBadge, SfChip, Stat, StatusStamp } from '@/components/bits';
import { useApi } from '@/lib/api-client';
import { fmtValue, jpDate, md, signedYen, yen } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Exceptions } from '@/lib/types';
import Link from 'next/link';

export function ExceptionsView() {
  const q = useApi<Exceptions>('/api/exceptions');
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState message={q.error.message} />;
  if (!q.data) return null;
  const { config, groups } = q.data;
  const docs = new Map<string, { total: number; severity: string }>();
  for (const g of groups) for (const i of g.items) if (!docs.has(i.docId)) docs.set(i.docId, { total: i.total ?? 0, severity: g.severity });
  const bySev = (s: string) => [...docs.values()].filter((x) => x.severity === s);
  const hold = bySev('HOLD');
  const review = bySev('REVIEW');
  const wait = bySev('WAIT');
  const sum = (xs: { total: number }[]) => xs.reduce((a, x) => a + x.total, 0);

  return (
    <div className="mx-auto max-w-[1180px]">
      <PageHeader
        title="例外"
        sub={<>{jpDate(config.asOf)}時点・照合で指摘が出た請求書を、指摘の種類ごとにまとめています。</>}
        chips={<><SfChip>AP.RUN_CHECKS（Snowflake Scripting）</SfChip><SfChip>AI_COMPLETE で確認の下書き</SfChip></>}
      />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="指摘のある請求書" value={`${docs.size} 件`} sub={`指摘の種類 ${groups.length}`} tone="ink" />
        <Stat label="支払保留" value={`${hold.length} 件`} sub={yen(sum(hold))} tone="stamp" />
        <Stat label="要確認" value={`${review.length} 件`} sub={yen(sum(review))} tone="hl" />
        <Stat label="検収待ち" value={`${wait.length} 件`} sub={yen(sum(wait))} tone="wait" />
      </div>
      {groups.length === 0 ? (
        <Empty>指摘はありません。すべての請求書が照合で一致しました。</Empty>
      ) : (
        <div className="space-y-4">
          {groups.map((g) => {
            const impact = g.items.reduce((a, i) => a + (i.amountImpact ?? 0), 0);
            return (
              <section key={g.code} className={cn('sheet border-l-4', g.severity === 'HOLD' ? 'border-l-stamp' : g.severity === 'WAIT' ? 'border-l-wait' : 'border-l-hl-edge')}>
                <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
                  <SeverityBadge severity={g.severity} />
                  <h2 className="mincho text-[16px]">{g.name}</h2>
                  <span className="text-xs text-muted-foreground">{new Set(g.items.map((i) => i.docId)).size} 件</span>
                  {impact !== 0 && <span className="num ml-auto text-xs text-muted-foreground">{g.code === 'BANK' || g.code === 'DUPLICATE' || g.code === 'RECEIPT' ? '対象額' : '影響額'} {yen(impact)}</span>}
                </div>
                {g.nextAction && <p className="border-b bg-muted/50 px-4 py-2 text-xs leading-relaxed"><span className="font-medium">次の対応：</span>{g.nextAction}</p>}
                <ul className="divide-y">
                  {g.items.map((i, k) => (
                    <li key={`${i.docId}-${k}`}>
                      <Link href={`/invoices/${i.docId}/`} className="grid gap-2 px-4 py-3 hover:bg-hl-soft md:grid-cols-[13rem_minmax(0,1fr)_8rem_6.5rem] md:items-center">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium">{i.vendorName}</div>
                          <div className="num text-[11.5px] text-muted-foreground">{i.invoiceNumber}・{md(i.receivedAt)}受領</div>
                        </div>
                        <div className="min-w-0 text-[13px] leading-relaxed">
                          {i.evidence}
                          {(i.expected || i.actual) && g.code !== 'RECEIPT' && (
                            <div className="mt-0.5 text-[11.5px] text-muted-foreground">
                              照合先 <span className="num">{fmtValue(i.expected)}</span> ／ 請求書 <span className="num marker text-foreground">{i.actual === null ? '（記載なし）' : fmtValue(i.actual)}</span>
                            </div>
                          )}
                        </div>
                        <div className="num text-right text-[13px]">
                          {yen(i.total)}
                          {i.amountImpact !== null && g.code !== 'BANK' && g.code !== 'DUPLICATE' && g.code !== 'RECEIPT' && <div className="text-[11px] text-stamp">{signedYen(i.amountImpact)}</div>}
                        </div>
                        <div className="md:text-right"><StatusStamp status={i.status} size="sm" /></div>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      <p className="mt-3 text-[11px] text-muted-foreground">影響額は、照合先（発注・検収・契約・品目マスタ）に合わせたときとの差額です。支払保留・検収待ちは請求額をそのまま示します。</p>
    </div>
  );
}
