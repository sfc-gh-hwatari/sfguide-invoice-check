// Server-side data access for the Live app (route handlers call these). Server code only.
import { snowflake } from '@/lib/snowflake';
import * as Q from '@/lib/sql';
import {
  DECISIONS, DRAFT_AUDIENCES, EDITABLE_FIELDS, EDITABLE_LINE_FIELDS, FIELD_LABELS,
  type AppConfig, type Box, type CheckResult, type ContractDetail, type ContractEvent, type ContractRow, type Contracts,
  type Decision, type DocStatus, type DraftAudience, type Exceptions, type Field, type InboxDoc, type Inbox,
  type InvoiceDetail, type JournalRow, type LineMatch, type Payments, type Severity, type VendorMaster, type Vendors,
} from '@/lib/types';

type Row = Record<string, unknown>;
const s = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v));
const n = (v: unknown): number | null => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const b = (v: unknown): boolean => v === true || v === 'true' || v === 1 || v === '1';

export class BadRequest extends Error {}
export class NotFound extends Error {}

async function rows(sql: string, binds: unknown[] = []): Promise<Row[]> {
  const res = await snowflake.query(sql, { binds: binds as never });
  return res.rows as Row[];
}

export async function getConfig(): Promise<AppConfig> {
  const [r] = await rows(Q.SQL_CONFIG);
  return { asOf: String(r.AS_OF_DATE), buyer: String(r.BUYER_NAME), viewer: String(r.VIEWER_NAME) };
}

function toDoc(r: Row): InboxDoc {
  return {
    docId: String(r.DOC_ID), fileName: String(r.FILE_NAME), receivedAt: String(r.RECEIVED_AT), channel: String(r.CHANNEL),
    sender: String(r.SENDER), docType: String(r.DOC_TYPE), pages: n(r.PAGES) ?? 1, invoiceNumber: s(r.INVOICE_NUMBER),
    invoiceDate: s(r.INVOICE_DATE), dueDate: s(r.DUE_DATE), total: n(r.TOTAL), tax: n(r.TAX), poNo: s(r.PO_NO),
    vendorId: s(r.VENDOR_ID), vendorName: s(r.VENDOR_NAME), payRun: s(r.PAY_RUN), contractId: s(r.CONTRACT_ID),
    issues: n(r.ISSUES) ?? 0, issueNames: s(r.ISSUE_NAMES), decision: s(r.DECISION) as Decision | null,
    decisionComment: s(r.DECISION_COMMENT), decidedBy: s(r.DECIDED_BY), decidedAt: s(r.DECIDED_AT), status: String(r.STATUS) as DocStatus,
  };
}

const DOC_ID = /^D\d{3}$/;
const CONTRACT_ID = /^C\d{2}$/;
function docId(v: unknown): string {
  const id = String(v ?? '');
  if (!DOC_ID.test(id)) throw new BadRequest('書類の ID の形式が正しくありません。');
  return id;
}

export async function getInbox(): Promise<Inbox> {
  const [config, docs] = await Promise.all([getConfig(), rows(Q.SQL_INBOX)]);
  return { config, docs: docs.map(toDoc) };
}

function toVendor(r: Row): VendorMaster {
  return {
    vendorId: String(r.VENDOR_ID), vendorName: String(r.VENDOR_NAME), industry: String(r.INDUSTRY), registrationNo: s(r.REGISTRATION_NO),
    bankName: String(r.BANK_NAME), bankBranch: String(r.BANK_BRANCH), accountType: String(r.ACCOUNT_TYPE), accountNo: String(r.ACCOUNT_NO),
    accountHolder: String(r.ACCOUNT_HOLDER), paymentTerms: String(r.PAYMENT_TERMS), payRun: String(r.PAY_RUN), defaultAccount: String(r.DEFAULT_ACCOUNT),
  };
}
const toBox = (r: Row): Box => ({ field: String(r.FIELD), page: n(r.PAGE) ?? 1, x1: n(r.X1) ?? 0, y1: n(r.Y1) ?? 0, x2: n(r.X2) ?? 0, y2: n(r.Y2) ?? 0 });

// Header fields shown on the invoice screen: [key, column in V_INVOICES, column with the raw extract, kind]
const HEADER: [string, string, string | null, Field['kind']][] = [
  ['invoice_number', 'INVOICE_NUMBER', 'X_INVOICE_NUMBER', 'text'],
  ['invoice_date', 'INVOICE_DATE', 'X_INVOICE_DATE', 'date'],
  ['due_date', 'DUE_DATE', 'X_DUE_DATE', 'date'],
  ['vendor_name', 'VENDOR_NAME', null, 'text'],
  ['registration_number', 'REGISTRATION_NO', 'X_REGISTRATION_NO', 'text'],
  ['recipient', 'RECIPIENT', null, 'text'],
  ['po_number', 'PO_NO', 'X_PO_NO', 'text'],
  ['contract_number', 'CONTRACT_NO', null, 'text'],
  ['bank_name', 'BANK_NAME', 'X_BANK_NAME', 'text'],
  ['bank_branch', 'BANK_BRANCH', 'X_BANK_BRANCH', 'text'],
  ['account_type', 'ACCOUNT_TYPE', null, 'text'],
  ['account_number', 'ACCOUNT_NO', 'X_ACCOUNT_NO', 'text'],
  ['account_holder', 'ACCOUNT_HOLDER', null, 'text'],
  ['subtotal', 'SUBTOTAL', 'X_SUBTOTAL', 'amount'],
  ['base_10', 'BASE_10', 'X_BASE_10', 'amount'],
  ['tax_10', 'TAX_10', 'X_TAX_10', 'amount'],
  ['base_8', 'BASE_8', 'X_BASE_8', 'amount'],
  ['tax_8', 'TAX_8', 'X_TAX_8', 'amount'],
  ['total', 'TOTAL', 'X_TOTAL', 'amount'],
];

export async function getInvoice(idIn: unknown): Promise<InvoiceDetail> {
  const id = docId(idIn);
  const [config, docRows] = await Promise.all([getConfig(), rows(Q.SQL_DOC, [id])]);
  if (!docRows.length) throw new NotFound('この書類は見つかりませんでした。');
  const doc = toDoc(docRows[0]);
  const empty: InvoiceDetail = { config, doc, fields: [], boxes: [], lines: [], checks: [], journal: [], vendor: null, po: null, contract: null, notes: null, extractedAt: null, lineCorrections: [] };
  if (doc.docType !== '請求書') return empty;
  const [inv, cites, lines, checks, journal, corr, vendorRows, poRows, contractRows] = await Promise.all([
    rows(Q.SQL_INVOICE, [id]), rows(Q.SQL_CITATIONS, [id]), rows(Q.SQL_LINES, [id]), rows(Q.SQL_CHECKS, [id]), rows(Q.SQL_JOURNAL, [id]),
    rows(Q.SQL_CORRECTIONS, [id]), doc.vendorId ? rows(Q.SQL_VENDOR, [doc.vendorId]) : Promise.resolve([]),
    doc.poNo ? rows(Q.SQL_PO, [doc.poNo]) : Promise.resolve([]), doc.vendorId ? rows(Q.SQL_CONTRACT_OF_VENDOR, [doc.vendorId]) : Promise.resolve([]),
  ]);
  if (!inv.length) return empty;
  const h = inv[0];
  const scores = (() => { try { return JSON.parse(String(h.SCORES ?? '{}')) as Record<string, { score?: number }>; } catch { return {}; } })();
  const correction = (key: string) => corr.find((c) => c.FIELD === key && (c.LINE_NO === null || c.LINE_NO === undefined));
  const fields: Field[] = HEADER.map(([key, col, raw, kind]) => {
    const c = correction(key);
    return {
      key, label: FIELD_LABELS[key], value: s(h[col]), extracted: raw ? s(h[raw]) : s(h[col]), score: n(scores[key]?.score), kind,
      correctedBy: c ? s(c.CORRECTED_BY) : null, correctedAt: c ? s(c.CORRECTED_AT) : null,
    };
  });
  return {
    config, doc, fields,
    boxes: cites.map(toBox),
    lines: lines.map((r): LineMatch => ({
      lineNo: n(r.LINE_NO) ?? 0, item: s(r.ITEM), qty: n(r.QTY), unit: s(r.UNIT), unitPrice: n(r.UNIT_PRICE), amount: n(r.AMOUNT),
      taxRate: n(r.TAX_RATE), itemCode: s(r.ITEM_CODE), masterName: s(r.MASTER_NAME), masterRate: n(r.MASTER_RATE), account: s(r.ACCOUNT),
      poNo: s(r.PO_NO), poLineNo: n(r.PO_LINE_NO), poQty: n(r.PO_QTY), poPrice: n(r.PO_PRICE), receivedQty: n(r.RECEIVED_QTY),
      receivedDate: s(r.RECEIVED_DATE), receipts: n(r.RECEIPTS) ?? 0, contractId: s(r.CONTRACT_ID), contractItem: s(r.CONTRACT_ITEM),
      contractPrice: n(r.CONTRACT_PRICE),
    })),
    checks: checks.map((r): CheckResult => ({
      code: String(r.CHECK_CODE), name: String(r.CHECK_NAME), severity: String(r.SEVERITY) as Severity, lineNo: n(r.LINE_NO),
      field: s(r.FIELD), expected: s(r.EXPECTED), actual: s(r.ACTUAL), amountImpact: n(r.AMOUNT_IMPACT), evidence: s(r.EVIDENCE),
      nextAction: s(r.NEXT_ACTION),
    })),
    journal: journal.map((r): JournalRow => ({ side: String(r.SIDE) as JournalRow['side'], account: String(r.ACCOUNT), amount: n(r.AMOUNT) ?? 0, memo: s(r.MEMO) })),
    vendor: vendorRows.length ? toVendor(vendorRows[0]) : null,
    po: poRows.length ? { poNo: String(poRows[0].PO_NO), orderDate: String(poRows[0].ORDER_DATE), department: String(poRows[0].DEPARTMENT) } : null,
    contract: contractRows.length ? { contractId: String(contractRows[0].CONTRACT_ID), title: String(contractRows[0].TITLE) } : null,
    notes: s(h.NOTES),
    extractedAt: s(h.EXTRACTED_AT),
    lineCorrections: corr.filter((c) => c.LINE_NO !== null && c.LINE_NO !== undefined)
      .map((c) => ({ lineNo: n(c.LINE_NO) ?? 0, field: String(c.FIELD), value: String(c.VALUE), correctedBy: String(c.CORRECTED_BY) })),
  };
}

export async function getExceptions(): Promise<Exceptions> {
  const [config, list] = await Promise.all([getConfig(), rows(Q.SQL_EXCEPTIONS)]);
  const groups = new Map<string, Exceptions['groups'][number]>();
  for (const r of list) {
    const code = String(r.CHECK_CODE);
    if (!groups.has(code)) groups.set(code, { code, name: String(r.CHECK_NAME), severity: String(r.SEVERITY) as Severity, nextAction: s(r.NEXT_ACTION), items: [] });
    groups.get(code)!.items.push({
      docId: String(r.DOC_ID), vendorName: s(r.VENDOR_NAME), invoiceNumber: s(r.INVOICE_NUMBER), total: n(r.TOTAL), receivedAt: String(r.RECEIVED_AT),
      expected: s(r.EXPECTED), actual: s(r.ACTUAL), amountImpact: n(r.AMOUNT_IMPACT), evidence: s(r.EVIDENCE), status: String(r.STATUS) as DocStatus,
    });
  }
  return { config, groups: [...groups.values()] };
}

function toContract(r: Row): ContractRow {
  return {
    contractId: String(r.CONTRACT_ID), vendorId: String(r.VENDOR_ID), vendorName: String(r.VENDOR_NAME), title: String(r.TITLE),
    ownerDept: String(r.OWNER_DEPT), startDate: s(r.START_DATE), endDate: s(r.END_DATE), autoRenewal: b(r.AUTO_RENEWAL),
    renewalMonths: n(r.RENEWAL_MONTHS), noticeMonths: n(r.NOTICE_MONTHS), termEnd: s(r.TERM_END), nextRenewal: s(r.NEXT_RENEWAL),
    noticeDeadline: s(r.NOTICE_DEADLINE), noticeDaysLeft: n(r.NOTICE_DAYS_LEFT), termDaysLeft: n(r.TERM_DAYS_LEFT), flag: s(r.FLAG),
    priceRevision: s(r.PRICE_REVISION), priceRevisionDate: s(r.PRICE_REVISION_DATE), cap: s(r.CAP), billedThisMonth: n(r.BILLED) ?? 0,
    invoices: n(r.INVOICES) ?? 0,
  };
}

const addDays = (d: string, k: number) => new Date(Date.parse(`${d}T00:00:00Z`) + k * 86400000).toISOString().slice(0, 10);

/** Dates in the next 180 days: notice deadlines, renewals, expiries, price revisions */
export function contractEvents(asOf: string, list: ContractRow[]): ContractEvent[] {
  const until = addDays(asOf, 180);
  const ev: ContractEvent[] = [];
  const push = (date: string | null, kind: ContractEvent['kind'], c: ContractRow) => {
    if (date && date >= asOf && date <= until) ev.push({ date, kind, contractId: c.contractId, title: c.title, vendorName: c.vendorName });
  };
  for (const c of list) {
    if (c.autoRenewal) { push(c.noticeDeadline, '解約予告の期限', c); push(c.nextRenewal, '自動更新', c); } else push(c.termEnd, '期間満了', c);
    push(c.priceRevisionDate, '価格改定', c);
  }
  return ev.sort((a, z) => a.date.localeCompare(z.date) || a.contractId.localeCompare(z.contractId));
}

export async function getContracts(): Promise<Contracts> {
  const [config, list] = await Promise.all([getConfig(), rows(Q.SQL_CONTRACTS)]);
  const contracts = list.map(toContract);
  return { config, contracts, events: contractEvents(config.asOf, contracts) };
}

export async function getContract(idIn: unknown): Promise<ContractDetail> {
  const id = String(idIn ?? '');
  if (!CONTRACT_ID.test(id)) throw new BadRequest('契約の ID の形式が正しくありません。');
  const [config, list] = await Promise.all([getConfig(), rows(Q.SQL_CONTRACT, [id])]);
  if (!list.length) throw new NotFound('この契約は見つかりませんでした。');
  const r = list[0];
  const [pages, prices, cites, billing] = await Promise.all([
    rows(Q.SQL_CONTRACT_PAGES, [String(r.FILE_NAME)]), rows(Q.SQL_CONTRACT_PRICES, [id]), rows(Q.SQL_CONTRACT_CITATIONS, [id]), rows(Q.SQL_CONTRACT_BILLING, [id]),
  ]);
  return {
    config, contract: toContract(r), fileName: String(r.FILE_NAME), pages: n(pages[0]?.PAGES) ?? 1,
    clauses: [
      { key: 'renewal_clause', label: '契約期間・更新', text: s(r.RENEWAL_CLAUSE) },
      { key: 'termination_clause', label: '解約', text: s(r.TERMINATION_CLAUSE) },
      { key: 'payment_terms', label: '支払条件', text: s(r.PAYMENT_TERMS) },
      { key: 'price_revision', label: '価格改定', text: s(r.PRICE_REVISION) },
      { key: 'cap', label: '上限', text: s(r.CAP) },
      { key: 'bank_change', label: '振込先の変更', text: s(r.BANK_CHANGE) },
    ],
    boxes: cites.map(toBox),
    prices: prices.map((p) => ({ rowNo: n(p.ROW_NO) ?? 0, item: String(p.ITEM), unit: s(p.UNIT), unitPrice: n(p.UNIT_PRICE) })),
    billing: billing.map((x) => ({
      docId: String(x.DOC_ID), invoiceNumber: s(x.INVOICE_NUMBER), item: s(x.ITEM), qty: n(x.QTY), unitPrice: n(x.UNIT_PRICE),
      contractItem: s(x.CONTRACT_ITEM), contractPrice: n(x.CONTRACT_PRICE), status: String(x.STATUS) as DocStatus,
    })),
    paymentTerms: s(r.PAYMENT_TERMS), bankChange: s(r.BANK_CHANGE),
  };
}

export async function getPayments(): Promise<Payments> {
  const [config, list] = await Promise.all([getConfig(), rows(Q.SQL_PAYMENTS)]);
  return {
    config,
    rows: list.map((r) => ({ docId: String(r.DOC_ID), vendorName: s(r.VENDOR_NAME), invoiceNumber: s(r.INVOICE_NUMBER), total: n(r.TOTAL) ?? 0, payRun: String(r.PAY_RUN), status: String(r.STATUS) as DocStatus, decidedBy: s(r.DECIDED_BY) })),
  };
}

export async function getVendors(): Promise<Vendors> {
  const [config, list] = await Promise.all([getConfig(), rows(Q.SQL_VENDORS)]);
  return {
    config,
    vendors: list.map((r) => ({ ...toVendor(r), invoices: n(r.INVOICES) ?? 0, billed: n(r.BILLED) ?? 0, openIssues: n(r.OPEN_ISSUES) ?? 0, issueNames: s(r.ISSUE_NAMES), contractId: s(r.CONTRACT_ID), contractTitle: s(r.CONTRACT_TITLE) })),
  };
}

export async function decide(body: Record<string, unknown>): Promise<{ ok: true; doc: InboxDoc }> {
  const id = docId(body.docId);
  const decision = String(body.decision ?? '') as Decision;
  if (!DECISIONS.includes(decision)) throw new BadRequest('判断は 承認・保留・差し戻し のいずれかです。');
  const comment = String(body.comment ?? '').trim().slice(0, 500);
  if (decision !== '承認' && comment === '') throw new BadRequest('保留・差し戻しには理由を書いてください。');
  await rows(Q.SQL_DECIDE, [id, decision, comment || null]);
  const [doc] = await rows(Q.SQL_DOC, [id]);
  return { ok: true, doc: toDoc(doc) };
}

export async function correct(body: Record<string, unknown>): Promise<InvoiceDetail> {
  const id = docId(body.docId);
  const field = String(body.field ?? '');
  const lineNo = body.lineNo === null || body.lineNo === undefined ? null : Number(body.lineNo);
  const okField = lineNo === null ? (EDITABLE_FIELDS as readonly string[]).includes(field) : (EDITABLE_LINE_FIELDS as readonly string[]).includes(field);
  if (!okField || (lineNo !== null && (!Number.isInteger(lineNo) || lineNo < 1 || lineNo > 200))) throw new BadRequest('この項目は修正できません。');
  const value = String(body.value ?? '').trim().slice(0, 200);
  if (value === '') throw new BadRequest('修正する値を入力してください。');
  await rows(Q.SQL_CORRECT, [id, field, lineNo, value]);
  await rows(Q.SQL_RUN_CHECKS);
  return getInvoice(id);
}

const AUDIENCE_TEXT: Record<DraftAudience, string> = {
  vendor: '取引先のご担当者さまへの確認メールの下書き',
  approver: '経理課長への報告メモ（判断を仰ぐ短いメモ）の下書き',
};

/** Prompt for a draft about one exception. Only facts from the check results go in. */
export function draftPrompt(d: InvoiceDetail, code: string, audience: DraftAudience): string {
  const hits = d.checks.filter((c) => c.code === code && c.severity !== 'OK');
  const facts = hits.map((c) => `- ${c.name}：${c.evidence ?? ''}（期待値：${c.expected ?? '—'}／請求書：${c.actual ?? '—'}${c.amountImpact ? `／影響額：${c.amountImpact.toLocaleString('ja-JP')} 円` : ''}）`).join('\n');
  const phone = code === 'BANK' && audience === 'vendor';
  return [
    `あなたは${d.config.buyer} 経理部 買掛金担当のアシスタントです。次の照合結果にもとづいて、${phone ? '取引先マスタに登録済みの電話番号に確認の電話をかけるときのメモ（話す順の箇条書き。メールでは確認しない理由を 1 行添える）' : AUDIENCE_TEXT[audience]}を日本語で書いてください。`,
    '',
    '# 請求書',
    `- 請求元：${d.doc.vendorName ?? '不明'}`,
    `- 請求書番号：${d.doc.invoiceNumber ?? '不明'}　請求日：${d.doc.invoiceDate ?? '不明'}　合計（税込）：${(d.doc.total ?? 0).toLocaleString('ja-JP')} 円`,
    d.po ? `- 発注：${d.po.poNo}（${d.po.department}）` : '',
    d.contract ? `- 契約：${d.contract.title}` : '',
    d.notes ? `- 請求書の備考：${d.notes}` : '',
    '',
    '# 照合で見つかったこと',
    facts,
    '',
    '# 書き方',
    '- 上の情報だけを使い、推測で事実や数字を足さない。分からないことは【要確認】と書く',
    '- 金額は桁区切りで書く。です・ます調。300 字以内',
    phone ? `- 見出しは付けず、箇条書きだけにする。名乗りは「${d.config.buyer} 経理部の${d.config.viewer.replace('経理課 ', '')}」` : `- 1 行目は「件名：」で始める。${audience === 'vendor' ? '宛名は「' + (d.doc.vendorName ?? '') + ' ご担当者さま」、署名は「' + d.config.buyer + ' 経理部 ' + d.config.viewer.replace('経理課 ', '') + '」' : '宛先は「経理課長」、差出人は「' + d.config.viewer + '」'}`,
    '- 相手を責める表現は使わない',
  ].filter((x) => x !== '').join('\n');
}

export async function draft(body: Record<string, unknown>): Promise<{ text: string }> {
  const id = docId(body.docId);
  const code = String(body.checkCode ?? '');
  const audience = String(body.audience ?? '') as DraftAudience;
  if (!/^[A-Z_]{2,20}$/.test(code) || !DRAFT_AUDIENCES.includes(audience)) throw new BadRequest('下書きの種類が正しくありません。');
  const d = await getInvoice(id);
  if (!d.checks.some((c) => c.code === code && c.severity !== 'OK')) throw new BadRequest('この請求書には、その照合結果の指摘がありません。');
  const [r] = await rows(Q.SQL_DRAFT, [Q.AI_MODEL, draftPrompt(d, code, audience)]);
  // AI_COMPLETE's string comes back JSON-encoded ("...\n..."); decode it, and fall back to the raw text
  const raw = String(r.TEXT ?? '').trim();
  let text = raw;
  if (raw.startsWith('"')) {
    try { text = String(JSON.parse(raw)); } catch { text = raw.replace(/^"|"$/g, '').replace(/\\n/g, '\n'); }
  }
  return { text: text.trim() };
}
