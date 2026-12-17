'use client';

import { ErrorState, Loading, PageHeader, SfChip, Stat } from '@/components/bits';
import { useApi } from '@/lib/api-client';
import { daysLabel, jpDate, md, man, ymd } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ContractRow, Contracts } from '@/lib/types';
import Link from 'next/link';

const SPAN = 180;
const dayMs = 86400000;
const diff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / dayMs);

export function flagTone(flag: string | null): string {
  if (!flag) return '';
  if (flag.includes('過ぎた') || flag.includes('解約予告')) return 'border-stamp bg-stamp-soft text-stamp font-semibold';
  return 'border-hl-edge/70 bg-hl text-foreground';
}

export function FlagBadge({ flag }: { flag: string | null }) {
  if (!flag) return null;
  return <span className={cn('inline-flex whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px]', flagTone(flag))}>{flag}</span>;
}

function Timeline({ asOf, contracts }: { asOf: string; contracts: ContractRow[] }) {
  const pos = (d: string) => (diff(asOf, d) / SPAN) * 100;
  const inRange = (d: string | null) => d !== null && diff(asOf, d) >= 0 && diff(asOf, d) <= SPAN;
  const [y, m] = asOf.split('-').map(Number);
  const ticks: { label: string; at: number }[] = [];
  for (let k = 1; k <= 6; k++) {
    const dt = new Date(Date.UTC(y, m - 1 + k, 1));
    const iso = dt.toISOString().slice(0, 10);
    if (diff(asOf, iso) <= SPAN) ticks.push({ label: `${dt.getUTCMonth() + 1}月`, at: pos(iso) });
  }
  const rows = contracts.filter((c) => [c.noticeDeadline, c.nextRenewal, c.termEnd, c.priceRevisionDate].some(inRange) || (c.noticeDaysLeft ?? 1) < 0);
  return (
    <div className="sheet p-4">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-muted-foreground">
        <span className="mincho text-[15px] text-foreground">これから 180 日の期限</span>
        <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rotate-45 bg-stamp" />解約予告の期限</span>
        <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full bg-primary" />自動更新</span>
        <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-wait bg-card" />期間満了</span>
        <span className="inline-flex items-center gap-1"><span className="inline-block h-0 w-0 border-x-[5px] border-b-[9px] border-x-transparent border-b-hl-edge" />価格改定</span>
      </div>
      <div className="relative">
        <div className="ml-0 sm:ml-[13.5rem]">
          <div className="relative h-5 border-b text-[10.5px] text-muted-foreground">
            <span className="absolute left-0 -translate-x-0"><span className="hidden sm:inline">{md(asOf)} </span>今日</span>
            {ticks.map((t) => <span key={t.label} className="absolute -translate-x-1/2" style={{ left: `${t.at}%` }}>{t.label}</span>)}
          </div>
        </div>
        <ul className="mt-1 space-y-1">
          {rows.map((c) => {
            const overdue = (c.noticeDaysLeft ?? 1) < 0;
            return (
              <li key={c.contractId} className="grid items-center gap-x-2 sm:grid-cols-[13rem_minmax(0,1fr)]">
                <Link href={`/contracts/${c.contractId}/`} className="min-w-0 py-1 text-[12.5px] hover:text-primary hover:underline">
                  <span className="block truncate">{c.title}</span>
                  <span className="block truncate text-[10.5px] text-muted-foreground">{c.vendorName}</span>
                </Link>
                <div className="relative h-7 rounded bg-muted/60">
                  {ticks.map((t) => <span key={t.label} className="absolute inset-y-0 w-px bg-border" style={{ left: `${t.at}%` }} />)}
                  {overdue && (
                    <span className="absolute right-1.5 top-1/2 -translate-y-1/2 whitespace-nowrap rounded bg-stamp-soft px-1.5 text-[10.5px] font-medium text-stamp">
                      予告期限 {md(c.noticeDeadline)} は経過
                    </span>
                  )}
                  {c.autoRenewal && inRange(c.noticeDeadline) && (
                    <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-stamp" style={{ left: `${pos(c.noticeDeadline!)}%` }} title={`解約予告の期限 ${ymd(c.noticeDeadline)}`} />
                  )}
                  {c.autoRenewal && inRange(c.nextRenewal) && (
                    <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary" style={{ left: `${pos(c.nextRenewal!)}%` }} title={`自動更新 ${ymd(c.nextRenewal)}`} />
                  )}
                  {!c.autoRenewal && inRange(c.termEnd) && (
                    <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-wait bg-card" style={{ left: `${pos(c.termEnd!)}%` }} title={`期間満了 ${ymd(c.termEnd)}`} />
                  )}
                  {inRange(c.priceRevisionDate) && (
                    <span className="absolute top-[3px] h-0 w-0 -translate-x-1/2 border-x-[6px] border-b-[10px] border-x-transparent border-b-hl-edge" style={{ left: `${pos(c.priceRevisionDate!) + 1.6}%` }} title={`価格改定 ${ymd(c.priceRevisionDate)}`} />
                  )}
                  {c.autoRenewal && inRange(c.noticeDeadline) && (
                    <span className={cn('absolute top-1/2 -translate-y-1/2 whitespace-nowrap text-[10.5px]', pos(c.noticeDeadline!) > 62 ? '-translate-x-[calc(100%+10px)]' : 'translate-x-[10px]', (c.noticeDaysLeft ?? 99) <= 30 ? 'font-medium text-stamp' : 'text-muted-foreground')} style={{ left: `${pos(c.noticeDeadline!)}%` }}>
                      {md(c.noticeDeadline)}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

export function ContractsView() {
  const q = useApi<Contracts>('/api/contracts');
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState message={q.error.message} />;
  if (!q.data) return null;
  const { config, contracts, events } = q.data;
  const soon = contracts.filter((c) => c.autoRenewal && c.noticeDaysLeft !== null && c.noticeDaysLeft >= 0 && c.noticeDaysLeft <= 60);
  const overdue = contracts.filter((c) => c.autoRenewal && (c.noticeDaysLeft ?? 1) < 0);
  const auto = contracts.filter((c) => c.autoRenewal).length;
  const revisions = contracts.filter((c) => c.priceRevisionDate).length;

  return (
    <div className="mx-auto max-w-[1280px]">
      <PageHeader
        title="契約書"
        sub={<>{jpDate(config.asOf)}時点・契約書 {contracts.length} 件から、期間・自動更新・解約予告・価格改定の条項を読み取りました。</>}
        chips={<><SfChip>AI_EXTRACT で条項を読み取り</SfChip><SfChip>次の更新日・予告期限は SQL で計算</SfChip></>}
      />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="自動更新の契約" value={`${auto} 件`} sub={`全 ${contracts.length} 件`} tone="ink" />
        <Stat label="予告期限まで 60 日以内" value={`${soon.length} 件`} sub={soon.map((c) => `${md(c.noticeDeadline)}`).join('・') || '—'} tone="stamp" />
        <Stat label="予告期限を過ぎた" value={`${overdue.length} 件`} sub={overdue.map((c) => `${c.vendorName.replace('株式会社', '')}`).join('・') || '—'} tone="hl" />
        <Stat label="価格改定の予定" value={`${revisions} 件`} sub={`180 日以内の期限 ${events.length} 件`} tone="wait" />
      </div>

      <Timeline asOf={config.asOf} contracts={contracts} />

      <div className="sheet mt-5">
        <div className="scroll-x hidden md:block">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="px-3 py-2 font-medium">契約</th>
                <th className="px-3 py-2 font-medium">期間（現在）</th>
                <th className="px-3 py-2 font-medium">更新</th>
                <th className="px-3 py-2 font-medium">解約予告の期限</th>
                <th className="px-3 py-2 text-right font-medium">今月の請求</th>
                <th className="px-3 py-2 font-medium">注意</th>
              </tr>
            </thead>
            <tbody>
              {contracts.map((c) => (
                <tr key={c.contractId} className="border-b last:border-0 hover:bg-hl-soft">
                  <td className="max-w-[300px] px-3 py-2">
                    <Link href={`/contracts/${c.contractId}/`} className="font-medium hover:text-primary hover:underline">{c.title}</Link>
                    <div className="text-[11px] text-muted-foreground">{c.vendorName}・{c.ownerDept}</div>
                  </td>
                  <td className="num whitespace-nowrap px-3 py-2 text-[12px]">〜 {ymd(c.termEnd)}<div className="text-[10.5px] text-muted-foreground">開始 {ymd(c.startDate)}</div></td>
                  <td className="whitespace-nowrap px-3 py-2 text-[12px]">{c.autoRenewal ? <>自動更新（{c.renewalMonths} か月）</> : '更新なし'}<div className="text-[10.5px] text-muted-foreground">{c.autoRenewal ? `予告 ${c.noticeMonths} か月前まで` : '期間満了で終了'}</div></td>
                  <td className="whitespace-nowrap px-3 py-2 text-[12px]">
                    {c.autoRenewal ? <><span className="num">{ymd(c.noticeDeadline)}</span><div className={cn('text-[10.5px]', (c.noticeDaysLeft ?? 99) <= 30 ? 'font-medium text-stamp' : 'text-muted-foreground')}>{daysLabel(c.noticeDaysLeft)}</div></> : <span className="text-muted-foreground">—</span>}
                  </td>
                  <td className="num whitespace-nowrap px-3 py-2 text-right">{man(c.billedThisMonth)}<div className="text-[10.5px] text-muted-foreground">{c.invoices} 件</div></td>
                  <td className="px-3 py-2"><FlagBadge flag={c.flag} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="divide-y md:hidden">
          {contracts.map((c) => (
            <li key={c.contractId}>
              <Link href={`/contracts/${c.contractId}/`} className="block px-3 py-2.5">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{c.title}</div>
                    <div className="truncate text-[11px] text-muted-foreground">{c.vendorName}</div>
                  </div>
                  <FlagBadge flag={c.flag} />
                </div>
                <div className="mt-1 text-[11px] text-muted-foreground">
                  {c.autoRenewal ? <>予告期限 <span className="num">{ymd(c.noticeDeadline)}</span>（{daysLabel(c.noticeDaysLeft)}）</> : <>期間満了 <span className="num">{ymd(c.termEnd)}</span></>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-3 text-[11px] text-muted-foreground">解約予告の期限は「現在の期間の満了日から、予告の月数をさかのぼった日」として SQL で計算しています。契約書の文言どおりかは、契約の担当部署で確かめてください。</p>
    </div>
  );
}
