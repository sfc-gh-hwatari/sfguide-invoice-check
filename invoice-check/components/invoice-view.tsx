'use client';

import { ErrorState, Loading, SeverityBadge, SfChip, StatusStamp } from '@/components/bits';
import { DocViewer } from '@/components/doc-viewer';
import { DraftBox } from '@/components/draft-box';
import { Button } from '@/components/ui/button';
import { useApi, usePost } from '@/lib/api-client';
import { fmtValue, jpDate, md, mdTime, num, yen } from '@/lib/format';
import { SAMPLE_MODE } from '@/lib/hosted';
import { cn } from '@/lib/utils';
import { DECISIONS, EDITABLE_FIELDS, FIELD_LABELS, type CheckResult, type Decision, type Field, type InboxDoc, type InvoiceDetail, type LineMatch } from '@/lib/types';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Pencil, X } from 'lucide-react';
import Link from 'next/link';
import type React from 'react';
import { useEffect, useState } from 'react';

const RELATED = ['/api/inbox', '/api/exceptions', '/api/payments', '/api/vendors', '/api/contracts'];

type Tab = 'doc' | 'read' | 'check';

export function InvoiceView({ docId }: { docId: string }) {
  const path = `/api/invoices/${docId}`;
  const q = useApi<InvoiceDetail>(path);
  const [tab, setTab] = useState<Tab>('doc');
  const [active, setActive] = useState<string | null>(null);
  // Open a document at the top, even when it was picked far down a list
  useEffect(() => { window.scrollTo(0, 0); }, [docId]);

  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState message={q.error.message} />;
  if (!q.data) return null;
  const d = q.data;
  const doc = d.doc;
  const isInvoice = doc.docType === '請求書' && d.fields.length > 0;
  const alerts = [...new Set(d.checks.filter((c) => c.severity !== 'OK' && c.field).map((c) => c.field as string))];
  const pick = (f: string) => {
    setActive(f);
  };

  return (
    <div className="mx-auto max-w-[1440px]">
      <Link href="/" className="mb-3 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary">
        <ArrowLeft className="h-3.5 w-3.5" />受領一覧へ戻る
      </Link>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="rounded border border-primary/30 px-1.5 py-0.5 text-primary">{doc.docType}</span>
            <span className="num">{mdTime(doc.receivedAt)}</span>
            <span>{doc.channel}で受領</span>
          </div>
          <h1 className="mincho mt-1.5 text-xl text-foreground sm:text-2xl">
            {doc.vendorName ?? doc.fileName}
            {doc.invoiceNumber && <span className="num ml-2 text-base font-normal text-muted-foreground">{doc.invoiceNumber}</span>}
          </h1>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <SfChip>AI_CLASSIFY：{doc.docType}</SfChip>
            {isInvoice && <SfChip>AI_EXTRACT で読み取り（位置の表示はプレビュー機能）</SfChip>}
            {isInvoice && <SfChip>AP.RUN_CHECKS で照合</SfChip>}
          </div>
        </div>
        {isInvoice && (
          <div className="flex items-center gap-4">
            <div className="text-right">
              <div className="text-xs text-muted-foreground">合計（税込）</div>
              <div className="num text-2xl font-medium">{yen(doc.total)}</div>
              <div className="text-[11px] text-muted-foreground">支払予定 {md(doc.payRun)}</div>
            </div>
            <StatusStamp status={doc.status} size={doc.status === '承認済' ? 'lg' : 'md'} />
          </div>
        )}
      </div>

      {isInvoice && (
        <div className="mb-3 grid grid-cols-3 gap-1 rounded-md border bg-card p-1 lg:hidden" role="tablist" aria-label="表示の切り替え">
          {([['doc', '書類'], ['read', '読み取り'], ['check', '照合']] as [Tab, string][]).map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={cn('rounded px-2 py-1.5 text-sm', tab === k ? 'bg-primary text-primary-foreground' : 'text-foreground/80')}>
              {label}
            </button>
          ))}
        </div>
      )}

      <div className={cn('grid gap-5', isInvoice && 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]')}>
        <section className={cn('sheet overflow-hidden lg:sticky lg:top-4 lg:h-[calc(100vh-6rem)] lg:self-start', isInvoice && tab !== 'doc' && 'hidden lg:block')} aria-label="書類">
          <DocViewer fileName={doc.fileName} pages={doc.pages} boxes={d.boxes} active={active} onPick={(f) => { pick(f); }} labels={FIELD_LABELS} alert={alerts} />
        </section>

        {!isInvoice ? (
          <NotInvoice doc={doc} />
        ) : (
          <div className="min-w-0 space-y-5">
            <div className={cn('space-y-5', tab !== 'check' && 'hidden lg:block')}>
              <ChecksPanel d={d} onPick={(f) => setActive(f)} />
              <DecisionPanel d={d} />
            </div>
            <div className={cn('space-y-5', tab !== 'read' && 'hidden lg:block')}>
              <FieldsPanel d={d} path={path} active={active} onPick={setActive} alerts={alerts} />
            </div>
            <div className={cn('space-y-5', tab !== 'check' && tab !== 'read' && 'hidden lg:block')}>
              <LinesPanel d={d} onPick={() => setActive('lines')} />
              <JournalPanel d={d} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function NotInvoice({ doc }: { doc: InboxDoc }) {
  return (
    <div className="sheet order-first p-5 text-sm leading-relaxed">
      <h2 className="mincho text-lg">請求書ではない書類です</h2>
      <p className="mt-2 text-muted-foreground">
        AI_CLASSIFY がこの書類を「{doc.docType}」と判定しました。請求書ではないため、読み取りと照合は行わず、受領一覧では「対象外」として残しています。
        {doc.docType === '見積書' ? '見積書は購買部に回してください。' : doc.docType === '納品書' ? '納品書は検収の記録（受入）を担当する部署に回してください。' : ''}
      </p>
      <dl className="mt-4 grid grid-cols-[7rem_1fr] gap-y-1.5 text-[13px]">
        <dt className="text-muted-foreground">ファイル</dt><dd className="num break-all">{doc.fileName}</dd>
        <dt className="text-muted-foreground">送り主</dt><dd className="break-all">{doc.sender}</dd>
        <dt className="text-muted-foreground">受領</dt><dd className="num">{mdTime(doc.receivedAt)}（{doc.channel}）</dd>
      </dl>
    </div>
  );
}

function Panel({ title, chip, children, right, className }: { title: string; chip?: React.ReactNode; children: React.ReactNode; right?: React.ReactNode; className?: string }) {
  return (
    <section className={cn('sheet', className)}>
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
        <h2 className="mincho text-[15px]">{title}</h2>
        {chip}
        <div className="ml-auto">{right}</div>
      </div>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------------
// 照合の結果
// ---------------------------------------------------------------------------
function ChecksPanel({ d, onPick }: { d: InvoiceDetail; onPick: (f: string) => void }) {
  const issues = d.checks.filter((c) => c.severity !== 'OK');
  const passed = d.checks.filter((c) => c.severity === 'OK');
  const codes = [...new Set(issues.map((c) => c.code))];
  return (
    <Panel
      title="照合の結果"
      chip={<SfChip>発注・検収・取引先マスタ・契約と照合</SfChip>}
      right={<span className="text-xs text-muted-foreground">{new Set(d.checks.map((c) => c.code)).size} 項目のうち {codes.length > 0 ? <span className="font-medium text-stamp">{codes.length} 項目に指摘</span> : 'すべて一致'}</span>}
    >
      <div className="space-y-3 p-4">
        {codes.map((code) => {
          const hits = issues.filter((c) => c.code === code);
          return <IssueCard key={code} d={d} code={code} hits={hits} onPick={onPick} />;
        })}
        <div>
          <div className="mb-1.5 text-xs text-muted-foreground">一致した項目</div>
          <ul className="flex flex-wrap gap-1.5">
            {passed.map((c) => (
              <li key={c.code} title={c.evidence ?? ''} className="inline-flex items-center gap-1 rounded border border-ok/40 bg-ok-soft px-2 py-0.5 text-[11.5px] text-ok">
                <Check className="h-3 w-3" />{c.name}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Panel>
  );
}

function IssueCard({ d, code, hits, onPick }: { d: InvoiceDetail; code: string; hits: CheckResult[]; onPick: (f: string) => void }) {
  const first = hits[0];
  const impact = hits.reduce((a, c) => a + (c.amountImpact ?? 0), 0);
  const hold = first.severity === 'HOLD';
  return (
    <div className={cn('rounded-md border-l-4 border bg-background/60 p-3', hold ? 'border-l-stamp' : first.severity === 'WAIT' ? 'border-l-wait' : 'border-l-hl-edge')}>
      <div className="flex flex-wrap items-center gap-2">
        <SeverityBadge severity={first.severity} />
        <span className="font-medium">{first.name}</span>
        {impact !== 0 && <span className="num ml-auto text-xs text-muted-foreground">影響額 {yen(impact)}</span>}
      </div>
      <ul className="mt-2 space-y-1.5 text-[13px] leading-relaxed">
        {hits.map((c, i) => (
          <li key={i}>
            <button type="button" className="text-left hover:underline" onClick={() => c.field && onPick(c.field)}>
              {c.evidence}
            </button>
            {(c.expected || c.actual) && (
              <div className="mt-1 grid grid-cols-[4.5rem_1fr] gap-x-2 text-xs">
                <span className="text-muted-foreground">{code === 'DUPLICATE' ? '先の受領' : code === 'BANK' ? 'マスタ' : '照合先'}</span>
                <span className="num break-all">{fmtValue(c.expected)}</span>
                <span className="text-muted-foreground">請求書</span>
                <span className="num break-all"><span className="marker">{c.actual === null ? '（記載なし）' : fmtValue(c.actual)}</span></span>
              </div>
            )}
          </li>
        ))}
      </ul>
      {first.nextAction && <p className="mt-2 rounded bg-muted px-2.5 py-1.5 text-xs leading-relaxed"><span className="font-medium">次の対応：</span>{first.nextAction}</p>}
      <DraftBox docId={d.doc.docId} code={code} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 判断（承認・保留・差し戻し）
// ---------------------------------------------------------------------------
function DecisionPanel({ d }: { d: InvoiceDetail }) {
  const qc = useQueryClient();
  const doc = d.doc;
  const [comment, setComment] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const post = usePost<{ docId: string; decision: Decision; comment: string }, { ok: true; doc: InboxDoc }>('/api/decisions', RELATED);
  const hasHold = d.checks.some((c) => c.severity === 'HOLD');
  const hasIssue = d.checks.some((c) => c.severity !== 'OK');
  const decided = doc.decision !== null && !editing;

  const submit = (decision: Decision) => {
    setMsg(null);
    if (decision !== '承認' && comment.trim() === '') {
      setMsg('保留・差し戻しには理由を書いてください。');
      return;
    }
    post.mutate({ docId: doc.docId, decision, comment }, {
      onSuccess: (res) => {
        qc.setQueryData<InvoiceDetail>([`/api/invoices/${doc.docId}`], (old) => (old ? { ...old, doc: res.doc } : old));
        setEditing(false);
        setComment('');
      },
    });
  };

  return (
    <Panel title="判断" chip={<SfChip>AP.DECISIONS に記録（MERGE）</SfChip>}>
      <div className="p-4">
        {decided ? (
          <div className="flex flex-wrap items-center gap-4">
            <StatusStamp status={doc.status} size={doc.status === '承認済' ? 'lg' : 'md'} />
            <div className="min-w-0 flex-1 text-[13px]">
              <div><span className="font-medium">{doc.decision}</span>：{doc.decidedBy}・<span className="num">{mdTime(doc.decidedAt)}</span></div>
              {doc.decisionComment && <div className="mt-1 text-muted-foreground">理由：{doc.decisionComment}</div>}
            </div>
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>判断を変える</Button>
          </div>
        ) : (
          <div className="space-y-3">
            {hasHold ? (
              <p className="text-[13px] text-stamp">支払保留の指摘があります。確認が済むまでは「保留」にしてください。</p>
            ) : hasIssue ? (
              <p className="text-[13px]">指摘があります。確認の結果を理由に書いて判断してください。</p>
            ) : (
              <p className="text-[13px] text-ok">すべての照合が一致しました。内容を確かめて承認してください。</p>
            )}
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={2}
              maxLength={500}
              placeholder="理由・メモ（保留・差し戻しでは必須）"
              className="w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-ring"
              aria-label="理由・メモ"
            />
            <div className="flex flex-wrap gap-2">
              {DECISIONS.map((x) => (
                <Button
                  key={x}
                  size="sm"
                  disabled={post.isPending}
                  onClick={() => submit(x)}
                  className={cn(x === '承認' ? 'bg-ok text-white hover:bg-ok/90' : x === '保留' ? 'bg-stamp text-white hover:bg-stamp/90' : 'border border-stamp bg-transparent text-stamp hover:bg-stamp-soft')}
                >
                  {x}
                </Button>
              ))}
              {editing && <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>やめる</Button>}
              {post.isPending && <span className="self-center text-xs text-muted-foreground">記録しています…</span>}
            </div>
            {msg && <p className="text-xs text-stamp" role="alert">{msg}</p>}
            {post.error && <p className="text-xs text-stamp" role="alert">{post.error.message}</p>}
          </div>
        )}
      </div>
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// 読み取った項目（修正できる）
// ---------------------------------------------------------------------------
const GROUPS: { title: string; keys: string[] }[] = [
  { title: '請求書', keys: ['invoice_number', 'invoice_date', 'due_date', 'vendor_name', 'registration_number', 'recipient', 'po_number', 'contract_number'] },
  { title: '振込先', keys: ['bank_name', 'bank_branch', 'account_type', 'account_number', 'account_holder'] },
  { title: '金額', keys: ['subtotal', 'base_10', 'tax_10', 'base_8', 'tax_8', 'total'] },
];

function show(f: Field, v: string | null): string {
  if (v === null) return '（記載なし）';
  if (f.kind === 'amount') return yen(Number(v));
  if (f.kind === 'date') return jpDate(v);
  return v;
}

function FieldsPanel({ d, path, active, onPick, alerts }: { d: InvoiceDetail; path: string; active: string | null; onPick: (f: string) => void; alerts: string[] }) {
  const qc = useQueryClient();
  const [edit, setEdit] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const post = usePost<{ docId: string; field: string; value: string; lineNo: null }, InvoiceDetail>('/api/corrections', RELATED);
  const byKey = new Map(d.fields.map((f) => [f.key, f]));
  const save = (key: string) => {
    post.mutate({ docId: d.doc.docId, field: key, value, lineNo: null }, {
      onSuccess: (res) => {
        qc.setQueryData([path], res);
        setEdit(null);
      },
    });
  };
  return (
    <Panel
      title="読み取った項目"
      chip={<SfChip>AI_EXTRACT</SfChip>}
      right={<span className="text-[11px] text-muted-foreground">右の数字は AI_EXTRACT のスコア</span>}
    >
      <div className="p-4 pt-2">
        <p className="mb-2 text-[11.5px] leading-relaxed text-muted-foreground">
          項目を押すと、書類の上でその値を読み取った位置が光ります。誤りは鉛筆の印から直せます{SAMPLE_MODE ? '（サンプル版では照合をやり直さず、表示だけが変わります）' : '（直すと照合をやり直します）'}。
        </p>
        {post.error && <p className="mb-2 text-xs text-stamp" role="alert">{post.error.message}</p>}
        {GROUPS.map((g) => (
          <div key={g.title} className="mt-3 first:mt-1">
            <div className="mb-1 text-[11px] font-medium tracking-wide text-muted-foreground">{g.title}</div>
            <dl className="divide-y rounded-md border">
              {g.keys.map((k) => {
                const f = byKey.get(k);
                if (!f) return null;
                if ((k === 'base_8' || k === 'tax_8') && (f.value === null || Number(f.value) === 0)) return null;
                const editable = (EDITABLE_FIELDS as readonly string[]).includes(k);
                const isActive = active === k;
                const alert = alerts.includes(k);
                return (
                  <div key={k} className={cn('grid grid-cols-[7.5rem_minmax(0,1fr)_auto] items-center gap-2 px-3 py-1.5 text-[13px]', isActive && 'bg-hl-soft')}>
                    <dt className="text-xs text-muted-foreground">{f.label}</dt>
                    <dd className="min-w-0">
                      {edit === k ? (
                        <div className="flex items-center gap-1">
                          <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} className="num w-full min-w-0 rounded border bg-background px-2 py-0.5 text-[13px]" aria-label={`${f.label}の修正`} />
                          <button type="button" onClick={() => save(k)} disabled={post.isPending || value.trim() === ''} className="rounded p-1 text-ok hover:bg-ok-soft" aria-label="保存"><Check className="h-4 w-4" /></button>
                          <button type="button" onClick={() => setEdit(null)} className="rounded p-1 text-muted-foreground hover:bg-accent" aria-label="取り消し"><X className="h-4 w-4" /></button>
                        </div>
                      ) : (
                        <button type="button" onClick={() => onPick(k)} className={cn('block max-w-full truncate text-left', (f.kind !== 'text' || /number|po_|account_number/.test(k)) && 'num', alert && 'marker', f.value === null && (alert ? 'text-stamp' : 'text-muted-foreground'))} title={f.value ?? ''}>
                          {show(f, f.value)}
                        </button>
                      )}
                      {f.correctedBy && edit !== k && (
                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                          修正：{f.correctedBy}・読み取り値 <span className="num line-through">{show(f, f.extracted)}</span>
                        </div>
                      )}
                    </dd>
                    <div className="flex items-center gap-1.5">
                      {f.score !== null && <span className={cn('num text-[10.5px]', f.score < 0.8 ? 'text-stamp' : 'text-muted-foreground')} title="AI_EXTRACT のスコア">{f.score.toFixed(2)}</span>}
                      {editable && edit !== k && (
                        <button type="button" onClick={() => { setEdit(k); setValue(f.value ?? ''); }} className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label={`${f.label}を修正する`}>
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </dl>
          </div>
        ))}
        {d.notes && <p className="mt-3 rounded-md border border-stamp/40 bg-stamp-soft px-3 py-2 text-[13px]"><span className="font-medium">請求書の備考：</span>{d.notes}</p>}
        {d.vendor && (
          <div className="mt-3 rounded-md border bg-muted/50 px-3 py-2 text-xs leading-relaxed">
            <div className="font-medium">取引先マスタ（{d.vendor.vendorId}）</div>
            <div className="mt-0.5 text-muted-foreground">
              登録番号 <span className="num">{d.vendor.registrationNo ?? '登録なし'}</span>・振込先 {d.vendor.bankName} {d.vendor.bankBranch} {d.vendor.accountType} <span className="num">{d.vendor.accountNo}</span>・{d.vendor.paymentTerms}
            </div>
          </div>
        )}
      </div>
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// 明細と照合（発注・検収・請求・契約）
// ---------------------------------------------------------------------------
function LinesPanel({ d, onPick }: { d: InvoiceDetail; onPick: () => void }) {
  const lines = d.lines;
  const hasPo = lines.some((l) => l.poLineNo !== null);
  const hasContract = lines.some((l) => l.contractPrice !== null);
  const bad = (l: LineMatch) => ({
    qty: l.receivedQty !== null && l.qty !== null && l.receipts > 0 && l.qty > l.receivedQty,
    noReceipt: l.poLineNo !== null && l.receipts === 0,
    price: l.poPrice !== null && l.unitPrice !== null && l.unitPrice !== l.poPrice,
    rate: l.masterRate !== null && l.taxRate !== null && l.taxRate !== l.masterRate,
    contract: l.contractPrice !== null && l.unitPrice !== null && l.unitPrice !== l.contractPrice,
  });
  return (
    <Panel
      title="明細と 3-way 照合"
      chip={<SfChip>AI_EXTRACT の表の読み取り</SfChip>}
      right={
        <span className="text-[11px] text-muted-foreground">
          {lines.length} 行{d.po ? <>・発注 <span className="num">{d.po.poNo}</span>（{d.po.department}・{md(d.po.orderDate)}）</> : '・発注なし（契約による定額・役務）'}
        </span>
      }
    >
      <div className="scroll-x">
        <table className="w-full min-w-[640px] text-[12.5px]">
          <thead>
            <tr className="border-b text-left text-[11px] text-muted-foreground">
              <th className="px-3 py-2 font-medium">#</th>
              <th className="px-2 py-2 font-medium">品目</th>
              <th className="px-2 py-2 text-right font-medium">請求 数量×単価</th>
              <th className="px-2 py-2 text-right font-medium">金額</th>
              <th className="px-2 py-2 text-right font-medium">税率</th>
              {hasPo && <th className="px-2 py-2 text-right font-medium">発注</th>}
              {hasPo && <th className="px-2 py-2 text-right font-medium">検収</th>}
              {hasContract && <th className="px-3 py-2 text-right font-medium">契約単価</th>}
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => {
              const b = bad(l);
              return (
                <tr key={l.lineNo} className="border-b last:border-0 hover:bg-hl-soft" onClick={onPick}>
                  <td className="num px-3 py-1.5 text-muted-foreground">{l.lineNo}</td>
                  <td className="px-2 py-1.5">
                    <div className="max-w-[220px] truncate" title={l.item ?? ''}>{l.item}</div>
                    {l.account && <div className="text-[10.5px] text-muted-foreground">{l.account}</div>}
                  </td>
                  <td className="num whitespace-nowrap px-2 py-1.5 text-right">
                    <span className={cn((b.qty || b.noReceipt) && 'font-semibold text-stamp')}>{num(l.qty)}</span>
                    <span className="text-muted-foreground"> {l.unit ?? ''} × </span>
                    <span className={cn((b.price || b.contract) && 'marker font-semibold')}>{num(l.unitPrice)}</span>
                  </td>
                  <td className="num whitespace-nowrap px-2 py-1.5 text-right">{num(l.amount)}</td>
                  <td className="num whitespace-nowrap px-2 py-1.5 text-right">
                    <span className={cn(b.rate && 'marker font-semibold')}>{l.taxRate ?? '—'}%</span>
                    {b.rate && <div className="text-[10.5px] text-stamp">マスタ {l.masterRate}%</div>}
                  </td>
                  {hasPo && (
                    <td className="num whitespace-nowrap px-2 py-1.5 text-right text-muted-foreground">
                      {l.poLineNo !== null ? <>{num(l.poQty)} × <span className={cn(b.price && 'font-semibold text-foreground')}>{num(l.poPrice)}</span></> : '—'}
                    </td>
                  )}
                  {hasPo && (
                    <td className="num whitespace-nowrap px-2 py-1.5 text-right">
                      {l.poLineNo === null ? <span className="text-muted-foreground">—</span>
                        : l.receipts === 0 ? <span className="text-wait">未検収</span>
                          : <><span className={cn(b.qty && 'font-semibold text-stamp')}>{num(l.receivedQty)}</span><div className="text-[10.5px] text-muted-foreground">{md(l.receivedDate)}</div></>}
                    </td>
                  )}
                  {hasContract && (
                    <td className="num whitespace-nowrap px-3 py-1.5 text-right">
                      {l.contractPrice !== null ? <span className={cn(b.contract && 'font-semibold text-stamp')}>{num(l.contractPrice)}</span> : <span className="text-muted-foreground">—</span>}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {d.contract && (
        <div className="border-t px-4 py-2 text-xs text-muted-foreground">
          契約：<Link href={`/contracts/${d.contract.contractId}/`} className="text-primary hover:underline">{d.contract.title}</Link>
        </div>
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// 仕訳案
// ---------------------------------------------------------------------------
function JournalPanel({ d }: { d: InvoiceDetail }) {
  if (d.journal.length === 0) return null;
  const debit = d.journal.filter((j) => j.side === '借方');
  const credit = d.journal.filter((j) => j.side === '貸方');
  const sum = (xs: typeof debit) => xs.reduce((a, x) => a + x.amount, 0);
  return (
    <Panel title="仕訳案" chip={<SfChip>品目マスタの勘定科目から SQL で作成</SfChip>}>
      <div className="grid gap-0 sm:grid-cols-2 sm:divide-x">
        {([['借方', debit], ['貸方', credit]] as const).map(([side, xs]) => (
          <div key={side} className="p-4 pt-3">
            <div className="mb-1 text-[11px] font-medium text-muted-foreground">{side}</div>
            <ul className="space-y-1.5 text-[13px]">
              {xs.map((j, i) => (
                <li key={i} className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1">
                    {j.account}
                    {j.memo && <span className="block truncate text-[10.5px] text-muted-foreground" title={j.memo}>{j.memo}</span>}
                  </span>
                  <span className="num">{num(j.amount)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex justify-between border-t pt-1.5 text-xs">
              <span className="text-muted-foreground">計</span>
              <span className="num font-medium">{num(sum(xs))}</span>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}
