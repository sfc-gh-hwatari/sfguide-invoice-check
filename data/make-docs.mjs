// Renders data/docs-spec.json (from generate.mjs) into PDFs and page images with Playwright.
//   cd data && npm install && node make-docs.mjs
// Output:
//   data/docs/inbox/*.pdf        invoices and the 2 non-invoices (PUT to @DOCS.INBOX by sql/02_load.sql)
//   data/docs/contracts/*.pdf    contracts (PUT to @DOCS.CONTRACTS)
//   data/doc_pages.csv           page count per file
//   ../invoice-check/public/docs/<file>-<page>.webp  page images for the document viewer (1191 px wide;
//                                                     WebP keeps them at about a third of the PNG size)
// Fonts: Noto Sans JP / Noto Serif JP from @fontsource (bundled, so the PDFs embed small subsets).
// The FAX invoice is rendered, degraded (rotation, contrast, noise) and wrapped as an image-only PDF,
// so AI_EXTRACT has to read it like a scan.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { contract, deliveryNote, LAYOUTS, quote } from './docs-src/layouts.mjs';

const HERE = new URL('.', import.meta.url);
const spec = JSON.parse(readFileSync(new URL('docs-spec.json', HERE), 'utf8'));
const css = readFileSync(new URL('docs-src/doc.css', HERE), 'utf8');
const OUT_INBOX = new URL('docs/inbox/', HERE);
const OUT_CONTRACTS = new URL('docs/contracts/', HERE);
const OUT_PNG = new URL('../invoice-check/public/docs/', HERE);
const SCALE = Number(process.env.SCALE ?? 1.5); // 794 CSS px (A4) x 1.5 = 1191 px wide
for (const u of [OUT_INBOX, OUT_CONTRACTS, OUT_PNG]) { rmSync(u, { recursive: true, force: true }); mkdirSync(u, { recursive: true }); }

const vendor = Object.fromEntries(spec.vendors.map((v) => [v.id, v]));
const WORK = new URL('.work/', HERE);
mkdirSync(WORK, { recursive: true });
const fonts = ['noto-sans-jp/400.css', 'noto-sans-jp/700.css', 'noto-serif-jp/400.css', 'noto-serif-jp/600.css']
  .map((f) => `<link rel="stylesheet" href="${new URL(`node_modules/@fontsource/${f}`, HERE).href}">`).join('');
const html = (pages) => `<!doctype html><html lang="ja"><head><meta charset="utf-8">${fonts}<style>${css}</style></head><body>${pages.join('')}</body></html>`;

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: SCALE });
const page = await ctx.newPage();
const conv = await (await browser.newContext()).newPage();
const pageCounts = [];

async function show(pages) {
  const file = new URL('doc.html', WORK);
  writeFileSync(file, html(pages));
  await page.goto(file.href, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
}
// PNG screenshot -> WebP, encoded by the browser's canvas.
async function saveWebp(png, base) {
  const dataUrl = await conv.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    return c.toDataURL('image/webp', 0.8);
  }, png.toString('base64'));
  writeFileSync(new URL(`${base}.webp`, OUT_PNG), Buffer.from(dataUrl.split(',')[1], 'base64'));
}

async function render(pages, pdfUrl, base) {
  await show(pages);
  await page.pdf({ path: fileURLToPath(pdfUrl), format: 'A4', printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 }, preferCSSPageSize: true });
  const els = await page.$$('section.page');
  for (const [i, el] of els.entries()) await saveWebp(await el.screenshot({ type: 'png' }), `${base}-${i + 1}`);
  pageCounts.push({ file: pdfUrl.pathname.split('/').pop(), pages: els.length });
}

async function renderFax(pages, pdfUrl, base) {
  await show(pages);
  const clean = await (await page.$('section.page')).screenshot({ type: 'png' });
  const noise = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" style="position:absolute;inset:0;mix-blend-mode:multiply;opacity:.22"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.4 1.1"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>`;
  const degraded = `<section class="page" style="padding:0;background:#f4f4f1"><img alt="" src="data:image/png;base64,${clean.toString('base64')}" style="position:absolute;inset:0;width:100%;height:100%;transform:rotate(.7deg) translate(1.2mm,1.6mm) scale(.985);filter:grayscale(1) contrast(1.9) brightness(1.06) blur(.4px)">${noise}</section>`;
  // First pass: turn the degraded page into one bitmap, so the PDF holds an image and no text layer.
  await show([degraded]);
  const scan = await (await page.$('section.page')).screenshot({ type: 'jpeg', quality: 78 });
  await saveWebp(await (await page.$('section.page')).screenshot({ type: 'png' }), `${base}-1`);
  await show([`<section class="page" style="padding:0"><img alt="" src="data:image/jpeg;base64,${scan.toString('base64')}" style="position:absolute;inset:0;width:100%;height:100%"></section>`]);
  await page.pdf({ path: fileURLToPath(pdfUrl), format: 'A4', printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 }, preferCSSPageSize: true });
  pageCounts.push({ file: pdfUrl.pathname.split('/').pop(), pages: 1 });
}

const stem = (f) => f.replace(/\.pdf$/, '');
for (const inv of spec.invoices) {
  const v = vendor[inv.vendorId];
  const pages = LAYOUTS[inv.layout](inv, v, spec.buyer);
  if (inv.layout === 'F') await renderFax(pages, new URL(inv.file, OUT_INBOX), stem(inv.file));
  else await render(pages, new URL(inv.file, OUT_INBOX), stem(inv.file));
}
for (const doc of spec.others) {
  const v = vendor[doc.vendorId];
  const pages = doc.kind === '見積書' ? quote(doc, v, spec.buyer) : deliveryNote(doc, v, spec.buyer);
  await render(pages, new URL(doc.file, OUT_INBOX), stem(doc.file));
}
for (const c of spec.contracts) {
  const file = `contract_${c.id}.pdf`;
  await render(contract(c, vendor[c.vendorId], spec.buyer, spec.items), new URL(file, OUT_CONTRACTS), stem(file));
}
await browser.close();
writeFileSync(new URL('doc_pages.csv', HERE), ['FILE_NAME,PAGES', ...pageCounts.map((p) => `${p.file},${p.pages}`)].join('\n') + '\n');
console.log(`${pageCounts.length} documents, ${pageCounts.reduce((a, p) => a + p.pages, 0)} pages`);
