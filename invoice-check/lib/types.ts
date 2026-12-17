// Shapes returned by the API routes (Live) and by lib/sample/api.ts (sample). Keep both in sync.

export type DocStatus = '照合OK' | '要確認' | '支払保留' | '検収待ち' | '承認済' | '保留' | '差し戻し' | '対象外';
export type Severity = 'OK' | 'WAIT' | 'REVIEW' | 'HOLD';
export type Decision = '承認' | '保留' | '差し戻し';

export interface AppConfig {
  asOf: string; // YYYY-MM-DD, the demo's "today"
  buyer: string;
  viewer: string;
}

export interface InboxDoc {
  docId: string;
  fileName: string;
  receivedAt: string; // YYYY-MM-DD HH:MM (JST)
  channel: string;
  sender: string;
  docType: string; // AI_CLASSIFY label
  pages: number;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  dueDate: string | null;
  total: number | null;
  tax: number | null;
  poNo: string | null;
  vendorId: string | null;
  vendorName: string | null;
  payRun: string | null;
  contractId: string | null;
  issues: number;
  issueNames: string | null;
  decision: Decision | null;
  decisionComment: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  status: DocStatus;
}

export interface Inbox {
  config: AppConfig;
  docs: InboxDoc[];
}

export interface Box {
  field: string;
  page: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Field {
  key: string;
  label: string;
  value: string | null; // the value in use (after a correction)
  extracted: string | null; // what AI_EXTRACT read
  score: number | null;
  correctedBy: string | null;
  correctedAt: string | null;
  kind: 'text' | 'amount' | 'date';
}

export interface LineMatch {
  lineNo: number;
  item: string | null;
  qty: number | null;
  unit: string | null;
  unitPrice: number | null;
  amount: number | null;
  taxRate: number | null;
  itemCode: string | null;
  masterName: string | null;
  masterRate: number | null;
  account: string | null;
  poNo: string | null;
  poLineNo: number | null;
  poQty: number | null;
  poPrice: number | null;
  receivedQty: number | null;
  receivedDate: string | null;
  receipts: number;
  contractId: string | null;
  contractItem: string | null;
  contractPrice: number | null;
}

export interface CheckResult {
  code: string;
  name: string;
  severity: Severity;
  lineNo: number | null;
  field: string | null;
  expected: string | null;
  actual: string | null;
  amountImpact: number | null;
  evidence: string | null;
  nextAction: string | null;
}

export interface JournalRow {
  side: '借方' | '貸方';
  account: string;
  amount: number;
  memo: string | null;
}

export interface VendorMaster {
  vendorId: string;
  vendorName: string;
  industry: string;
  registrationNo: string | null;
  bankName: string;
  bankBranch: string;
  accountType: string;
  accountNo: string;
  accountHolder: string;
  paymentTerms: string;
  payRun: string;
  defaultAccount: string;
}

export interface InvoiceDetail {
  config: AppConfig;
  doc: InboxDoc;
  fields: Field[];
  boxes: Box[];
  lines: LineMatch[];
  checks: CheckResult[];
  journal: JournalRow[];
  vendor: VendorMaster | null;
  po: { poNo: string; orderDate: string; department: string } | null;
  contract: { contractId: string; title: string } | null;
  notes: string | null;
  extractedAt: string | null;
  lineCorrections: { lineNo: number; field: string; value: string; correctedBy: string }[];
}

export interface ExceptionItem {
  docId: string;
  vendorName: string | null;
  invoiceNumber: string | null;
  total: number | null;
  receivedAt: string;
  expected: string | null;
  actual: string | null;
  amountImpact: number | null;
  evidence: string | null;
  status: DocStatus;
}

export interface ExceptionGroup {
  code: string;
  name: string;
  severity: Severity;
  nextAction: string | null;
  items: ExceptionItem[];
}

export interface Exceptions {
  config: AppConfig;
  groups: ExceptionGroup[];
}

export interface ContractRow {
  contractId: string;
  vendorId: string;
  vendorName: string;
  title: string;
  ownerDept: string;
  startDate: string | null;
  endDate: string | null;
  autoRenewal: boolean;
  renewalMonths: number | null;
  noticeMonths: number | null;
  termEnd: string | null;
  nextRenewal: string | null;
  noticeDeadline: string | null;
  noticeDaysLeft: number | null;
  termDaysLeft: number | null;
  flag: string | null;
  priceRevision: string | null;
  priceRevisionDate: string | null;
  cap: string | null;
  billedThisMonth: number;
  invoices: number;
}

export interface ContractEvent {
  date: string;
  kind: '解約予告の期限' | '自動更新' | '期間満了' | '価格改定';
  contractId: string;
  title: string;
  vendorName: string;
}

export interface Contracts {
  config: AppConfig;
  contracts: ContractRow[];
  events: ContractEvent[];
}

export interface Clause {
  key: string;
  label: string;
  text: string | null;
}

export interface ContractDetail {
  config: AppConfig;
  contract: ContractRow;
  fileName: string;
  pages: number;
  clauses: Clause[];
  boxes: Box[];
  prices: { rowNo: number; item: string; unit: string | null; unitPrice: number | null }[];
  billing: {
    docId: string;
    invoiceNumber: string | null;
    item: string | null;
    qty: number | null;
    unitPrice: number | null;
    contractItem: string | null;
    contractPrice: number | null;
    status: DocStatus;
  }[];
  paymentTerms: string | null;
  bankChange: string | null;
}

export interface PaymentRow {
  docId: string;
  vendorName: string | null;
  invoiceNumber: string | null;
  total: number;
  payRun: string;
  status: DocStatus;
  decidedBy: string | null;
}

export interface Payments {
  config: AppConfig;
  rows: PaymentRow[];
}

export interface VendorRow extends VendorMaster {
  invoices: number;
  billed: number;
  openIssues: number;
  issueNames: string | null;
  contractId: string | null;
  contractTitle: string | null;
}

export interface Vendors {
  config: AppConfig;
  vendors: VendorRow[];
}

export interface Draft {
  text: string;
}

export const FIELD_LABELS: Record<string, string> = {
  invoice_number: '請求書番号',
  invoice_date: '請求日',
  due_date: 'お支払期限',
  vendor_name: '請求元',
  registration_number: '登録番号',
  recipient: '宛先',
  po_number: 'ご注文番号',
  contract_number: '契約番号',
  bank_name: '振込先 金融機関',
  bank_branch: '振込先 支店',
  account_type: '預金種別',
  account_number: '口座番号',
  account_holder: '口座名義',
  subtotal: '小計（税抜）',
  base_10: '10%対象（税抜）',
  tax_10: '消費税（10%）',
  base_8: '8%対象（税抜）',
  tax_8: '消費税（8%）',
  total: '合計（税込）',
  notes: '備考',
  lines: '明細',
};

// Fields a person may correct on the invoice screen (the Live API accepts only these)
export const EDITABLE_FIELDS = [
  'invoice_number', 'invoice_date', 'due_date', 'registration_number', 'po_number', 'bank_name', 'bank_branch',
  'account_number', 'subtotal', 'base_10', 'tax_10', 'base_8', 'tax_8', 'total',
] as const;
export const EDITABLE_LINE_FIELDS = ['quantity', 'unit_price', 'amount', 'tax_rate'] as const;
export const DECISIONS: Decision[] = ['承認', '保留', '差し戻し'];
export const DRAFT_AUDIENCES = ['vendor', 'approver'] as const;
export type DraftAudience = (typeof DRAFT_AUDIENCES)[number];
