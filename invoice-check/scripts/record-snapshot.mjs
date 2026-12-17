// Records the Live app's API responses into lib/sample/snapshot.json for the browser-only sample.
//   1. Start the Live dev server (see README): ... npx next dev -p 3514
//   2. RECORD_REDACT_USER=<your Snowflake user> npm run record   (BASE_URL defaults to http://localhost:3514)
// Calls every GET the screens use, for every document and contract, and asks the AI draft endpoint
// once for every (invoice, finding, audience) the UI can request. Re-run after any Live change.
import { writeFileSync } from 'node:fs';

const BASE = process.env.BASE_URL ?? 'http://localhost:3514';
const OUT = new URL('../lib/sample/snapshot.json', import.meta.url);

async function call(path, body) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(BASE + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    const json = await res.json().catch(() => null);
    if (res.ok) return json;
    console.warn(`  ${path} -> ${res.status} ${JSON.stringify(json)} (attempt ${attempt})`);
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error(`failed: ${path}`);
}

const t0 = Date.now();
const log = (s) => console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s ${s}`);

const snap = { recordedAt: new Date().toISOString().slice(0, 10) };
for (const k of ['inbox', 'exceptions', 'contracts', 'payments', 'vendors']) {
  snap[k] = await call(`/api/${k}`);
  log(k);
}

snap.invoices = {};
for (const d of snap.inbox.docs) snap.invoices[d.docId] = await call(`/api/invoices/${d.docId}`);
log(`invoices ${Object.keys(snap.invoices).length}`);

snap.contractDetails = {};
for (const c of snap.contracts.contracts) snap.contractDetails[c.contractId] = await call(`/api/contracts/${c.contractId}`);
log(`contracts ${Object.keys(snap.contractDetails).length}`);

// AI drafts: one per finding type on each invoice, for both audiences (the two buttons on screen)
snap.drafts = {};
for (const [docId, inv] of Object.entries(snap.invoices)) {
  const codes = [...new Set(inv.checks.filter((c) => c.severity !== 'OK').map((c) => c.code))];
  for (const code of codes) {
    for (const audience of ['vendor', 'approver']) {
      const r = await call('/api/drafts', { docId, checkCode: code, audience });
      snap.drafts[`${docId}:${code}:${audience}`] = r.text;
      log(`draft ${docId} ${code} ${audience} (${r.text.length} chars)`);
    }
  }
}

// The recorded JSON must not carry the real user name: RECORD_REDACT_USER=<your Snowflake user>.
let json = JSON.stringify(snap);
const redact = (process.env.RECORD_REDACT_USER ?? '').trim();
if (/^[A-Za-z0-9_.@-]+$/.test(redact)) json = json.replace(new RegExp(redact.replace(/[.]/g, '\\.'), 'gi'), '<YOUR_USER>');
else console.warn('RECORD_REDACT_USER is not set: check the snapshot for your user name before committing.');
writeFileSync(OUT, json);
log(`wrote ${OUT.pathname} (${(json.length / 1024).toFixed(0)} KB)`);
