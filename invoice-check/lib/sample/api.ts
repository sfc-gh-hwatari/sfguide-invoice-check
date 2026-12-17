/**
 * サンプル版の API。Live 版（Snowflake のビューとプロシージャ）の応答を一度記録した snapshot.json から、
 * 同じ形の JSON を返す。書き込み（判断・読み取り値の修正）はブラウザのメモリ上の状態だけを変え、
 * 再読み込みで初期状態に戻る。AI の下書きは Live 版で一度作ったものに【サンプル】を付けて返す。
 */
import {
  DECISIONS, DRAFT_AUDIENCES, EDITABLE_FIELDS,
  type ContractDetail, type Contracts, type Decision, type DocStatus, type Exceptions, type Inbox, type InboxDoc,
  type InvoiceDetail, type Payments, type Vendors,
} from '@/lib/types';

import snapshotJson from './snapshot.json';

interface Snapshot {
  recordedAt: string;
  inbox: Inbox;
  exceptions: Exceptions;
  contracts: Contracts;
  payments: Payments;
  vendors: Vendors;
  invoices: Record<string, InvoiceDetail>;
  contractDetails: Record<string, ContractDetail>;
  drafts: Record<string, string>;
}

const S = snapshotJson as unknown as Snapshot;
export const SAMPLE_PREFIX = '【サンプル】';
const sample = (text: string) => (text.startsWith(SAMPLE_PREFIX) ? text : /^\s*(#|-|\*|・|\d+\.)/.test(text) ? `${SAMPLE_PREFIX}\n${text}` : `${SAMPLE_PREFIX}${text}`);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

// ---------------------------------------------------------------------------
// ブラウザ内の状態（再読み込みで初期化）
// ---------------------------------------------------------------------------
const decisions: Record<string, { decision: Decision; comment: string | null; decidedBy: string; decidedAt: string }> = {};
const corrections: Record<string, Record<string, { value: string; correctedBy: string; correctedAt: string }>> = {};
const OPEN: DocStatus[] = ['要確認', '支払保留', '検収待ち', '保留', '差し戻し'];

function nowJst(): string {
  const t = new Date(Date.now() + 9 * 3600_000).toISOString().slice(11, 16);
  return `${S.inbox.config.asOf} ${t}`;
}

/** Live 版の V_DOC_STATUS と同じ規則で、判断を状態に反映する */
function applyDoc(doc: InboxDoc): InboxDoc {
  const d = decisions[doc.docId];
  if (!d || doc.docType !== '請求書') return doc;
  const status: DocStatus = d.decision === '承認' ? '承認済' : d.decision;
  return { ...doc, decision: d.decision, decisionComment: d.comment, decidedBy: d.decidedBy, decidedAt: d.decidedAt, status };
}
const statusOf = (docId: string, fallback: DocStatus): DocStatus => {
  const doc = S.inbox.docs.find((x) => x.docId === docId);
  return doc ? applyDoc(doc).status : fallback;
};

function inbox(): Inbox {
  const r = clone(S.inbox);
  r.docs = r.docs.map(applyDoc);
  return r;
}

function invoice(id: string): InvoiceDetail | null {
  const base = S.invoices[id];
  if (!base) return null;
  const d = clone(base);
  d.doc = applyDoc(d.doc);
  const c = corrections[id] ?? {};
  d.fields = d.fields.map((f) => (c[f.key] ? { ...f, value: c[f.key].value, correctedBy: c[f.key].correctedBy, correctedAt: c[f.key].correctedAt } : f));
  return d;
}

function exceptions(): Exceptions {
  const r = clone(S.exceptions);
  for (const g of r.groups) g.items = g.items.map((i) => ({ ...i, status: statusOf(i.docId, i.status) }));
  return r;
}

function payments(): Payments {
  const r = clone(S.payments);
  r.rows = r.rows.map((x) => {
    const d = decisions[x.docId];
    return { ...x, status: statusOf(x.docId, x.status), decidedBy: d ? d.decidedBy : x.decidedBy };
  });
  return r;
}

function vendors(): Vendors {
  const r = clone(S.vendors);
  const docs = inbox().docs.filter((d) => d.docType === '請求書');
  r.vendors = r.vendors.map((v) => {
    const open = docs.filter((d) => d.vendorId === v.vendorId && OPEN.includes(d.status));
    return { ...v, openIssues: open.length, issueNames: open.length ? v.issueNames : null };
  });
  return r;
}

function contract(id: string): ContractDetail | null {
  const base = S.contractDetails[id];
  if (!base) return null;
  const d = clone(base);
  d.billing = d.billing.map((b) => ({ ...b, status: statusOf(b.docId, b.status) }));
  return d;
}

// ---------------------------------------------------------------------------
// ルート
// ---------------------------------------------------------------------------
type Res = { json: unknown; status?: number };
const bad = (error: string): Res => ({ json: { error }, status: 400 });
const notFound = (error: string): Res => ({ json: { error }, status: 404 });

export function handleApi(method: string, path: string, body: unknown): Res {
  const b = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  if (method === 'GET') {
    if (path === '/api/inbox') return { json: inbox() };
    if (path === '/api/exceptions') return { json: exceptions() };
    if (path === '/api/contracts') return { json: clone(S.contracts) };
    if (path === '/api/payments') return { json: payments() };
    if (path === '/api/vendors') return { json: vendors() };
    const inv = path.match(/^\/api\/invoices\/([^/]+)$/);
    if (inv) {
      const d = invoice(decodeURIComponent(inv[1]));
      return d ? { json: d } : notFound('この書類は見つかりませんでした。');
    }
    const ct = path.match(/^\/api\/contracts\/([^/]+)$/);
    if (ct) {
      const d = contract(decodeURIComponent(ct[1]));
      return d ? { json: d } : notFound('この契約は見つかりませんでした。');
    }
    return notFound('データが見つかりませんでした。');
  }
  if (method !== 'POST') return notFound('データが見つかりませんでした。');

  switch (path) {
    case '/api/decisions': {
      const id = String(b.docId ?? '');
      const doc = S.inbox.docs.find((d) => d.docId === id && d.docType === '請求書');
      if (!doc) return bad('書類の ID の形式が正しくありません。');
      const decision = String(b.decision ?? '') as Decision;
      if (!DECISIONS.includes(decision)) return bad('判断は 承認・保留・差し戻し のいずれかです。');
      const comment = String(b.comment ?? '').trim().slice(0, 500);
      if (decision !== '承認' && comment === '') return bad('保留・差し戻しには理由を書いてください。');
      decisions[id] = { decision, comment: comment || null, decidedBy: S.inbox.config.viewer, decidedAt: nowJst() };
      return { json: { ok: true, doc: applyDoc(doc) } };
    }
    case '/api/corrections': {
      const id = String(b.docId ?? '');
      if (!S.invoices[id]) return bad('書類の ID の形式が正しくありません。');
      const field = String(b.field ?? '');
      if (b.lineNo !== null && b.lineNo !== undefined) return bad('サンプル版では、明細の行は修正できません。');
      if (!(EDITABLE_FIELDS as readonly string[]).includes(field)) return bad('この項目は修正できません。');
      const value = String(b.value ?? '').trim().slice(0, 200);
      if (value === '') return bad('修正する値を入力してください。');
      corrections[id] = { ...(corrections[id] ?? {}), [field]: { value, correctedBy: S.inbox.config.viewer, correctedAt: nowJst() } };
      return { json: invoice(id) };
    }
    case '/api/drafts': {
      const audience = String(b.audience ?? '');
      if (!(DRAFT_AUDIENCES as readonly string[]).includes(audience)) return bad('下書きの種類が正しくありません。');
      const text = S.drafts[`${String(b.docId)}:${String(b.checkCode)}:${audience}`];
      return text ? { json: { text: sample(text) } } : bad('この指摘の下書きは、サンプル版に入っていません。');
    }
  }
  return notFound('データが見つかりませんでした。');
}
