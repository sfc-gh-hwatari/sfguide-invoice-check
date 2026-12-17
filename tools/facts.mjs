// Prints every number used on the pack page, README, BUILD-GUIDE and the catalog entry, counted from
// the recorded Live responses (invoice-check/lib/sample/snapshot.json) and the generated CSV (data/).
//   node tools/facts.mjs
import { readFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const S = JSON.parse(readFileSync(new URL('invoice-check/lib/sample/snapshot.json', root), 'utf8'));
const csv = (f) => {
  const [head, ...rows] = readFileSync(new URL(`data/${f}`, root), 'utf8').trim().split('\n');
  const keys = head.split(',');
  return rows.map((r) => Object.fromEntries(r.split(',').map((v, i) => [keys[i], v])));
};
const yen = (n) => `${Math.round(n).toLocaleString('ja-JP')} 円`;
const line = (k, v) => console.log(`${k.padEnd(34, ' ')} ${v}`);

const docs = S.inbox.docs;
const inv = docs.filter((d) => d.docType === '請求書');
const by = (s) => inv.filter((d) => s.includes(d.status));
const sum = (xs) => xs.reduce((a, d) => a + (d.total ?? 0), 0);
console.log(`as-of ${S.inbox.config.asOf} / recorded ${S.recordedAt}`);
line('documents received', `${docs.length}（請求書 ${inv.length}・${docs.filter((d) => d.docType !== '請求書').map((d) => d.docType).join('・')}）`);
line('pages (all documents)', docs.reduce((a, d) => a + d.pages, 0));
for (const s of ['照合OK', '承認済', '要確認', '支払保留', '検収待ち']) line(`  status ${s}`, `${by([s]).length} 件・${yen(sum(by([s])))}`);
const clean = by(['照合OK', '承認済']);
line('invoices all checks matched', `${clean.length} / ${inv.length}（${Math.round((clean.length / inv.length) * 100)}%）`);
line('invoices with findings', `${inv.length - clean.length}`);
line('invoice total (all)', yen(sum(inv)));

// Checks per invoice
const checks = Object.values(S.invoices).filter((x) => x.checks.length);
const nChecks = checks.map((x) => new Set(x.checks.map((c) => c.code)).size);
line('check types per invoice', `${Math.min(...nChecks)}〜${Math.max(...nChecks)}（全 ${new Set(checks.flatMap((x) => x.checks.map((c) => c.code))).size} 種類）`);
line('finding groups (exceptions)', S.exceptions.groups.map((g) => `${g.name}:${g.items.map((i) => i.docId).join('/')}`).join('  '));
const holdAmt = sum(by(['支払保留']));
line('payment hold amount', `${by(['支払保留']).length} 件・${yen(holdAmt)}`);
const impact = (code) => S.exceptions.groups.find((g) => g.code === code)?.items.reduce((a, i) => a + (i.amountImpact ?? 0), 0) ?? 0;
for (const c of ['PRICE', 'CONTRACT_PRICE', 'QTY', 'TAX_RATE', 'REG_NO']) line(`  impact ${c}`, yen(impact(c)));

// AI_EXTRACT accuracy against the values printed on the generated PDFs (same rule as sql/04_extract.sql)
const expected = csv('expected_fields.csv');
const fileToDoc = Object.fromEntries(docs.map((d) => [d.fileName, d.docId]));
let ok = 0;
const miss = [];
for (const x of expected) {
  const d = S.invoices[fileToDoc[x.FILE_NAME]];
  const f = (k) => d.fields.find((y) => y.key === k)?.extracted ?? '';
  const got = x.FIELD === 'line_count' ? String(d.lines.length) : x.FIELD === 'bank_account_number' ? f('account_number') : f(x.FIELD);
  if ((x.EXPECTED ?? '') === (got ?? '')) ok++; else miss.push(`${x.FILE_NAME}:${x.FIELD} expected=${x.EXPECTED} got=${got}`);
}
line('AI_EXTRACT values correct', `${ok} / ${expected.length}（${new Set(expected.map((x) => x.FILE_NAME)).size} 枚 × ${new Set(expected.map((x) => x.FIELD)).size} 項目）`);
for (const m of miss.slice(0, 10)) console.log(`  miss ${m}`);
const lines = Object.values(S.invoices).reduce((a, x) => a + x.lines.length, 0);
line('invoice lines read', lines);
line('citation boxes (invoices)', Object.values(S.invoices).reduce((a, x) => a + x.boxes.length, 0));
line('multi-page invoices', inv.filter((d) => d.pages > 1).map((d) => `${d.vendorName} ${d.pages} ページ`).join('・') || '—');

// Contracts
const C = S.contracts;
line('contracts', `${C.contracts.length}（自動更新 ${C.contracts.filter((c) => c.autoRenewal).length}）`);
line('contract dates in next 180 days', C.events.length);
for (const c of C.contracts.filter((c) => c.flag)) line(`  flag ${c.contractId}`, `${c.title}・${c.flag}・予告期限 ${c.noticeDeadline ?? '—'}（${c.noticeDaysLeft ?? '—'} 日）・満了 ${c.termEnd}`);
for (const e of C.events.filter((e) => e.kind === '価格改定')) line(`  price revision`, `${e.contractId} ${e.date}`);
line('contract pages', Object.values(S.contractDetails).reduce((a, x) => a + x.pages, 0));

// Payments
const runs = {};
for (const r of S.payments.rows) (runs[r.payRun] ??= []).push(r);
for (const [run, rows] of Object.entries(runs)) line(`pay run ${run}`, `${rows.length} 件・${yen(rows.reduce((a, r) => a + r.total, 0))}・承認済 ${yen(rows.filter((r) => r.status === '承認済').reduce((a, r) => a + r.total, 0))}`);

// Vendors
const V = S.vendors.vendors;
line('vendors', `${V.length}（登録番号なし ${V.filter((v) => !v.registrationNo).length}・契約あり ${V.filter((v) => v.contractId).length}）`);

// AI drafts recorded
line('AI drafts recorded', Object.keys(S.drafts).length);
line('snapshot size', `${(readFileSync(new URL('invoice-check/lib/sample/snapshot.json', root)).length / 1024).toFixed(0)} KB`);
