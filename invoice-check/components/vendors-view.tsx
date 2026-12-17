'use client';

import { ErrorState, Loading, PageHeader, SfChip, Stat } from '@/components/bits';
import { useApi } from '@/lib/api-client';
import { jpDate, man, maskAccount, md } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Vendors } from '@/lib/types';
import Link from 'next/link';

function RegNo({ no }: { no: string | null }) {
  if (!no) return <span className="inline-flex rounded border border-hl-edge/70 bg-hl px-1.5 py-0.5 text-[11px]">登録番号なし</span>;
  return <span className="num text-[12px]">{no}</span>;
}

export function VendorsView() {
  const q = useApi<Vendors>('/api/vendors');
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState message={q.error.message} />;
  if (!q.data) return null;
  const { config, vendors } = q.data;
  const withReg = vendors.filter((v) => v.registrationNo).length;
  const open = vendors.filter((v) => v.openIssues > 0);
  const billed = vendors.reduce((a, v) => a + v.billed, 0);

  return (
    <div className="mx-auto max-w-[1280px]">
      <PageHeader
        title="取引先"
        sub={<>{jpDate(config.asOf)}時点・取引先マスタ（登録番号・振込先・支払条件）と、11 月分の請求の状況です。</>}
        chips={<><SfChip>照合の基準になるマスタ（AP.VENDORS）</SfChip><SfChip>登録番号・振込先の照合</SfChip></>}
      />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="取引先" value={`${vendors.length} 社`} sub={`契約あり ${vendors.filter((v) => v.contractId).length} 社`} tone="ink" />
        <Stat label="登録番号あり（マスタ）" value={`${withReg} 社`} sub={`なし ${vendors.length - withReg} 社`} tone="ok" />
        <Stat label="確認中の指摘がある" value={`${open.length} 社`} sub={open.map((v) => v.issueNames).filter(Boolean).slice(0, 3).join('・')} tone="stamp" />
        <Stat label="11 月分の請求" value={man(billed)} sub={`${vendors.reduce((a, v) => a + v.invoices, 0)} 件（二重請求を含む）`} tone="ink" />
      </div>

      <div className="sheet">
        <div className="scroll-x hidden md:block">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="px-3 py-2 font-medium">取引先</th>
                <th className="px-3 py-2 font-medium">登録番号</th>
                <th className="px-3 py-2 font-medium">振込先（マスタ）</th>
                <th className="px-3 py-2 font-medium">支払条件</th>
                <th className="px-3 py-2 text-right font-medium">11 月分の請求</th>
                <th className="px-3 py-2 font-medium">確認中の指摘</th>
              </tr>
            </thead>
            <tbody>
              {vendors.map((v) => (
                <tr key={v.vendorId} className={cn('border-b last:border-0', v.openIssues > 0 && 'bg-hl-soft/50')}>
                  <td className="max-w-[260px] px-3 py-2">
                    <div className="font-medium">{v.vendorName}</div>
                    <div className="text-[11px] text-muted-foreground">
                      <span className="num">{v.vendorId}</span>・{v.industry}
                      {v.contractId && <>・<Link href={`/contracts/${v.contractId}/`} className="text-primary hover:underline">{v.contractTitle}</Link></>}
                    </div>
                  </td>
                  <td className="px-3 py-2"><RegNo no={v.registrationNo} /></td>
                  <td className="px-3 py-2 text-[12px]">
                    {v.bankName} {v.bankBranch}
                    <div className="text-[11px] text-muted-foreground">{v.accountType} <span className="num">{maskAccount(v.accountNo)}</span></div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-[12px]">{v.paymentTerms}<div className="text-[11px] text-muted-foreground">次の支払 {md(v.payRun)}</div></td>
                  <td className="num whitespace-nowrap px-3 py-2 text-right">{man(v.billed)}<div className="text-[11px] text-muted-foreground">{v.invoices} 件</div></td>
                  <td className="px-3 py-2 text-[12px]">{v.openIssues > 0 ? <span className="marker">{v.issueNames}</span> : <span className="text-muted-foreground">なし</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="divide-y md:hidden">
          {vendors.map((v) => (
            <li key={v.vendorId} className="px-3 py-2.5">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{v.vendorName}</div>
                  <div className="text-[11px] text-muted-foreground">{v.industry}・{v.paymentTerms}</div>
                </div>
                <div className="num text-right text-sm">{man(v.billed)}</div>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                <RegNo no={v.registrationNo} />
                <span className="text-muted-foreground">{v.bankName} <span className="num">{maskAccount(v.accountNo)}</span></span>
                {v.openIssues > 0 && <span className="marker">{v.issueNames}</span>}
              </div>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
        口座番号は下 4 桁だけを表示しています。登録番号は架空のもので、国税庁の公表サイトとは照合していません（Live 版でも照合しません）。
      </p>
    </div>
  );
}
