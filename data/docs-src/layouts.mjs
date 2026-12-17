// HTML templates for the generated documents. Each function returns an array of page HTML strings
// (one <section class="page"> per A4 page). data/make-docs.mjs prints them to PDF and PNG.
const yen = (n) => Number(n).toLocaleString('ja-JP');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const [Y, M, D] = [0, 1, 2];
const parts = (d) => d.split('-').map(Number);
const jpDate = (d) => { const p = parts(d); return `${p[Y]}年${p[M]}月${p[D]}日`; };
const slashDate = (d) => d.replaceAll('-', '/');
const reiwa = (d) => { const p = parts(d); return `令和${p[Y] - 2018}年${p[M]}月${p[D]}日`; };
const rateLabel = (r, mark) => (r === 8 ? `8%${mark ? '※' : ''}` : '10%');

function seal(name, style, round = false) {
  const chars = name.replace(/株式会社|・/g, '').slice(0, 6);
  const half = Math.ceil(chars.length / 2);
  return `<div class="seal${round ? ' round' : ''}" style="${style}">${esc(chars.slice(0, half))}<br>${esc(chars.slice(half))}<br>之印</div>`;
}
const bankLine = (b) => `${esc(b.bank)} ${esc(b.branch)}　${esc(b.type)}預金　口座番号 ${esc(b.no)}<br>口座名義 ${esc(b.holder)}`;
const refLine = (inv) => (inv.poNo ? `ご注文番号 ${inv.poNo}` : inv.contractNo ? `契約番号 ${inv.contractNo.replace('C', 'SK-2026-')}` : '');
const regLine = (inv) => (inv.reg ? `登録番号 ${inv.reg}` : '');
const page = (cls, body, n, of) => `<section class="page ${cls}">${body}${of > 1 ? `<div class="pg">${n} / ${of}</div>` : ''}</section>`;

function linesTable(inv, lines, { mark = false, no = true, startNo = 1, unitCol = true } = {}) {
  const head = `<tr>${no ? '<th style="width:9mm">No.</th>' : ''}<th>品目</th><th style="width:16mm">数量</th>${unitCol ? '<th style="width:13mm">単位</th>' : ''}<th style="width:22mm">単価</th><th style="width:26mm">金額</th><th style="width:14mm">税率</th></tr>`;
  const rows = lines.map((l, i) => `<tr>${no ? `<td class="num">${startNo + i}</td>` : ''}<td>${esc(l.name)}</td><td class="num">${yen(l.qty)}</td>${unitCol ? `<td>${esc(l.unit)}</td>` : ''}<td class="num">${yen(l.price)}</td><td class="num">${yen(l.amount)}</td><td class="num">${rateLabel(l.rate, mark)}</td></tr>`).join('');
  return `<table class="lines"><thead>${head}</thead><tbody>${rows}</tbody></table>`;
}
function sumRows(inv) {
  const r = [['小計（税抜）', inv.subtotal]];
  if (inv.base10) r.push([`10%対象 ${yen(inv.base10)}円　消費税`, inv.tax10]);
  if (inv.base8) r.push([`8%対象 ${yen(inv.base8)}円　消費税`, inv.tax8]);
  return r;
}

// A: classic grid
function layoutA(inv, v, buyer) {
  const body = `
  ${inv.resent ? '<div class="stamp-resent">再送</div>' : ''}
  <h1>請求書</h1>
  <div class="head">
    <div style="flex:1">
      <div class="to">${esc(buyer.name)}　${esc(buyer.dept)} 御中</div>
      <table class="meta"><tr><td>請求書番号</td><td>${esc(inv.number)}</td></tr><tr><td>請求日</td><td>${jpDate(inv.issueDate)}</td></tr>
      <tr><td>お支払期限</td><td>${jpDate(inv.dueDate)}</td></tr>${refLine(inv) ? `<tr><td colspan="2">${refLine(inv)}</td></tr>` : ''}</table>
    </div>
    <div class="issuer"><b style="font-size:11.5pt">${esc(v.name)}</b><br>${regLine(inv)}<br>担当：営業部<br>${esc(v.email)}<br>TEL 00-0000-0000
      ${seal(v.name, 'right:0;top:-2mm')}</div>
  </div>
  <p style="font-size:10pt;margin:6mm 0 0">下記のとおりご請求申し上げます。</p>
  <div class="amount">ご請求金額（税込）<b>¥${yen(inv.total)}-</b></div>
  ${linesTable(inv, inv.lines)}
  <div class="foot">
    <div class="bank"><b>お振込先</b><br>${bankLine(inv.bank)}<br><span class="small muted">振込手数料は貴社にてご負担ください。</span>${inv.note ? `<br><b>備考</b> ${esc(inv.note)}` : ''}</div>
    <table class="totals" style="width:86mm">${sumRows(inv).map(([k, n]) => `<tr><td>${k}</td><td class="num">${yen(n)}</td></tr>`).join('')}
      <tr><td><b>合計（税込）</b></td><td class="num"><b>${yen(inv.total)}</b></td></tr></table>
  </div>`;
  return [page('A', body, 1, 1)];
}

// B: modern band
function layoutB(inv, v, buyer, title = '請求書', sub = 'INVOICE') {
  const body = `
  <div class="band"><h1><small>${sub}</small>${title}</h1><div style="text-align:right;font-size:9pt;line-height:1.6">No. ${esc(inv.number)}<br>発行日 ${slashDate(inv.issueDate)}</div></div>
  ${inv.resent ? '<div class="stamp-resent">再送</div>' : ''}
  <div class="grid">
    <div><div class="to">${esc(buyer.name)} 御中</div><div class="muted">${esc(buyer.dept)}</div>
      <div class="kv" style="margin-top:4mm">${title === '請求書' ? `<span>お支払期限</span><span>${slashDate(inv.dueDate)}</span>` : `<span>有効期限</span><span>2027/01/31</span>`}${refLine(inv) ? `<span>参照</span><span>${refLine(inv)}</span>` : ''}</div></div>
    <div style="position:relative"><b style="font-size:11pt">${esc(v.name)}</b><br>${regLine(inv) || '<span class="muted">　</span>'}<br>${esc(v.email)}
      ${seal(v.name, 'right:4mm;top:0', true)}</div>
  </div>
  <div class="total"><span>${title === '請求書' ? 'ご請求金額（税込）' : 'お見積金額（税込）'}</span><b>¥${yen(inv.total)}</b></div>
  ${linesTable(inv, inv.lines, { no: false })}
  <table class="sum">${sumRows(inv).map(([k, n]) => `<tr><td>${k}</td><td class="num">${yen(n)}</td></tr>`).join('')}<tr class="t"><td>合計（税込）</td><td class="num">¥${yen(inv.total)}</td></tr></table>
  ${title === '請求書' ? `<div class="bank"><b>お振込先</b><br>${bankLine(inv.bank)}</div>` : ''}
  ${inv.note ? `<div class="bank" style="border-color:#c27c0e"><b>備考</b><br>${esc(inv.note)}</div>` : ''}`;
  return [page('B', body, 1, 1)];
}

// C: table left, vertical totals right
function layoutC(inv, v, buyer) {
  const body = `
  <div class="top"><div><h1>御請求書</h1><div style="font-size:12pt;margin-top:4mm">${esc(buyer.name)} 御中</div><div class="small muted">${esc(buyer.dept)}</div></div>
    <div style="font-size:9pt;line-height:1.7;text-align:right;position:relative;padding-right:22mm">${esc(v.name)}<br>${regLine(inv)}<br>${esc(v.email)}${seal(v.name, 'right:0;top:0')}</div></div>
  <div style="display:flex;gap:10mm;font-size:9pt;margin-top:3mm"><span>請求番号：${esc(inv.number)}</span><span>請求日：${reiwa(inv.issueDate)}</span><span>${refLine(inv)}</span></div>
  ${inv.note ? `<div style="margin-top:4mm;padding:2.5mm 4mm;border:1.5px solid #b45309;color:#7c2d12;font-size:10pt;font-weight:600">${esc(inv.note)}</div>` : ''}
  <div class="wrap">
    <div>${linesTable(inv, inv.lines)}</div>
    <div><div class="vbox">
      <div>小計（税抜）<b>${yen(inv.subtotal)}</b></div>
      ${inv.base10 ? `<div>10%対象（税抜）<b>${yen(inv.base10)}</b></div><div>消費税（10%）<b>${yen(inv.tax10)}</b></div>` : ''}
      ${inv.base8 ? `<div>8%対象（税抜）<b>${yen(inv.base8)}</b></div><div>消費税（8%）<b>${yen(inv.tax8)}</b></div>` : ''}
      <div class="total">ご請求金額（税込）<b>¥${yen(inv.total)}</b></div>
      <div>お支払期限<b>${reiwa(inv.dueDate)}</b></div></div>
      <div class="side"><b>お振込先</b><br>${bankLine(inv.bank)}</div></div>
  </div>`;
  return [page('C', body, 1, 1)];
}

// D: dense food invoice; more than 20 lines spills onto a second page
function layoutD(inv, v, buyer) {
  const head = `<h1>請求書（${inv.number.endsWith('024') ? '11/15〜11/21' : inv.number.endsWith('023') ? '11/8〜11/14' : inv.number.endsWith('022') ? '11/1〜11/7' : '11/22〜11/28'} 納品分）</h1>
  <div class="head"><div><b style="font-size:11.5pt">${esc(buyer.name)} 御中</b><br>${esc(buyer.dept)}（社員食堂）<br>請求番号 ${esc(inv.number)}　請求日 ${slashDate(inv.issueDate)}<br>${refLine(inv)}　お支払期限 ${slashDate(inv.dueDate)}</div>
  <div style="text-align:right;position:relative;padding-right:21mm">${esc(v.name)}<br>${regLine(inv)}<br>${esc(v.email)}${seal(v.name, 'right:0;top:0', true)}</div></div>`;
  const tail = `<table class="sum">${sumRows(inv).map(([k, n]) => `<tr><td>${k}</td><td class="num">${yen(n)}</td></tr>`).join('')}<tr class="t"><td>ご請求金額（税込）</td><td class="num">¥${yen(inv.total)}</td></tr></table>
  <div class="small muted" style="text-align:right;margin-top:1mm">※は軽減税率（8%）対象品目です。</div>
  <div class="bank"><b>お振込先</b>　${bankLine(inv.bank)}</div>`;
  if (inv.lines.length <= 20) return [page('D', head + linesTable(inv, inv.lines, { mark: true }) + tail, 1, 1)];
  const first = inv.lines.slice(0, 17);
  const rest = inv.lines.slice(17);
  return [
    page('D', head + linesTable(inv, first, { mark: true }) + '<div class="small muted" style="text-align:right;margin-top:2mm">次ページへ続く</div>', 1, 2),
    page('D', `<div class="small muted">請求番号 ${esc(inv.number)}（続き）</div>` + linesTable(inv, rest, { mark: true, startNo: 18 }) + tail, 2, 2),
  ];
}

// E: monthly service letter
function layoutE(inv, v, buyer) {
  const body = `
  <div style="text-align:right;font-size:9.5pt">${jpDate(inv.issueDate)}<br>No. ${esc(inv.number)}</div>
  <h1 class="mincho">ご請求書</h1>
  <div class="head"><div><span class="to">${esc(buyer.name)}　御中</span><br>${esc(buyer.dept)}</div>
    <div style="position:relative;padding-right:20mm;text-align:right">${esc(v.name)}<br>${regLine(inv)}<br>${esc(v.email)}${seal(v.name, 'right:0;top:-1mm')}</div></div>
  <p class="lead">平素は格別のお引き立てを賜り、厚く御礼申し上げます。${refLine(inv) ? `${refLine(inv)}に基づき、` : ''}下記のとおりご請求申し上げます。</p>
  <div class="big">ご請求金額<b>¥${yen(inv.total)}</b>（税込）</div>
  ${linesTable(inv, inv.lines, { no: false })}
  <table class="lines" style="width:90mm;margin:4mm 0 0 auto">${sumRows(inv).map(([k, n]) => `<tr><td>${k}</td><td class="num">${yen(n)}</td></tr>`).join('')}<tr><td>合計（税込）</td><td class="num">${yen(inv.total)}</td></tr></table>
  <div class="bank">お支払期限：${jpDate(inv.dueDate)}<br>お振込先：${bankLine(inv.bank)}</div>`;
  return [page('E', body, 1, 1)];
}

// F: FAX-like form (make-docs.mjs degrades the rendered page into a scanned-looking image)
function layoutF(inv, v, buyer) {
  const body = `
  <div class="faxhead"><span>2026/12/03 14:24</span><span>FROM: ${esc(v.name)}　FAX 00-0000-0000</span><span>P.001/001</span></div>
  <h1>請求書</h1>
  <div class="head"><div><span style="font-size:13pt">${esc(buyer.name)} 御中</span><br>${esc(buyer.dept)}　FAX 00-0000-0000<br>請求No. ${esc(inv.number)}<br>請求日 ${reiwa(inv.issueDate)}<br>${refLine(inv)}</div>
    <div style="position:relative;padding-right:22mm;text-align:right">${esc(v.name)}<br>${regLine(inv)}<br>${seal(v.name, 'right:0;top:0')}</div></div>
  <table class="lines" style="margin-top:6mm"><thead><tr><th>品　名</th><th style="width:18mm">数量</th><th style="width:12mm">単位</th><th style="width:22mm">単価</th><th style="width:28mm">金額</th><th style="width:14mm">税率</th></tr></thead>
  <tbody>${inv.lines.map((l) => `<tr><td>${esc(l.name)}</td><td class="num hand">${yen(l.qty)}</td><td>${esc(l.unit)}</td><td class="num">${yen(l.price)}</td><td class="num">${yen(l.amount)}</td><td class="num">${l.rate}%</td></tr>`).join('')}
  ${Array.from({ length: 6 - inv.lines.length }, () => '<tr><td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td></tr>').join('')}</tbody></table>
  <table class="sum" style="width:92mm;margin:5mm 0 0 auto">${sumRows(inv).map(([k, n]) => `<tr><td>${k}</td><td class="num">${yen(n)}</td></tr>`).join('')}<tr><td><b>御請求額（税込）</b></td><td class="num"><b>${yen(inv.total)}</b></td></tr></table>
  <div style="margin-top:8mm;font-size:10.5pt;line-height:1.9;border:1.5px solid #000;padding:2mm 4mm">お振込先：${bankLine(inv.bank)}<br>お支払期限：${reiwa(inv.dueDate)}</div>`;
  return [page('F', body, 1, 1)];
}

// 納品書 (delivery note, no prices)
function deliveryNote(doc, v, buyer) {
  const body = `
  <h1>納品書</h1>
  <div class="head"><div style="flex:1"><div class="to">${esc(buyer.name)}　工務部 御中</div>
    <table class="meta"><tr><td>納品書番号</td><td>${esc(doc.number)}</td></tr><tr><td>発行日</td><td>${jpDate(doc.issueDate)}</td></tr></table></div>
    <div class="issuer"><b style="font-size:11.5pt">${esc(v.name)}</b><br>登録番号 ${v.reg}<br>${esc(v.email)}${seal(v.name, 'right:0;top:-2mm')}</div></div>
  <p style="font-size:10pt;margin:8mm 0 4mm">下記のとおり納品いたします。</p>
  <table class="lines"><thead><tr><th>品目</th><th style="width:22mm">数量</th><th style="width:16mm">単位</th><th style="width:40mm">備考</th></tr></thead>
  <tbody>${doc.lines.map(([, name, unit, qty]) => `<tr><td>${esc(name)}</td><td class="num">${yen(qty)}</td><td>${unit}</td><td></td></tr>`).join('')}</tbody></table>
  <p style="font-size:10pt;margin-top:6mm">${esc(doc.note)}</p>
  <p style="font-size:10pt;margin-top:12mm">受領印：＿＿＿＿＿＿＿＿</p>`;
  return [page('A', body, 1, 1)];
}

// 見積書 (quote) on the modern layout
function quote(doc, v, buyer) {
  const lines = doc.lines.map(([, name, unit, qty, price]) => ({ name, unit, qty, price, amount: qty * price, rate: 10 }));
  const subtotal = lines.reduce((a, l) => a + l.amount, 0);
  const q = { number: doc.number, issueDate: doc.issueDate, lines, subtotal, base10: subtotal, tax10: Math.floor(subtotal * 0.1), base8: 0, tax8: 0, total: subtotal + Math.floor(subtotal * 0.1), reg: v.reg, poNo: '', contractNo: 'C04', note: doc.note, bank: null };
  return layoutB(q, v, buyer, '御見積書', 'QUOTATION');
}

// Contracts: articles flow over pages; the price list (別紙) and signatures close the document
function contract(c, v, buyer, items) {
  const a = [];
  const term = `${jpDate(c.start)}から${jpDate(c.end)}までとする`;
  a.push(['目的', `甲は乙に対し、本契約に定める業務（以下「本業務」という。）を委託し、乙はこれを受託する。本業務の内容は別紙に定めるとおりとする。`]);
  a.push(['契約期間', `本契約の有効期間は、${term}。${c.auto ? `ただし、期間満了の${c.notice}か月前までに甲乙いずれからも書面による別段の申し出がないときは、本契約は同一の条件でさらに${c.renewal}間更新されるものとし、以後も同様とする。` : '期間満了後の取扱いは、甲乙協議のうえ定める。'}`]);
  a.push(['料金', c.prices.length ? '本業務の料金（税抜）は、別紙「料金表」に定めるとおりとする。消費税は、法令に定める税率により別途加算する。' : '個別の取引の単価は、甲が発行する発注書（注文書）に記載した単価とする。消費税は、法令に定める税率により別途加算する。']);
  a.push(['支払条件', `甲は、乙が発行する適格請求書に基づき、${c.pay.replace('月末締め', '毎月末日締めで').replace('払い', 'に')}乙の指定する口座へ振り込む方法で支払う。振込手数料は甲の負担とする。`]);
  a.push(['検収', '甲は、納品または業務の完了の報告を受けたときは、速やかに内容を確認し、検収を行う。']);
  if (c.revision) a.push(['価格改定', c.revision]);
  if (c.cap) a.push(['上限', c.cap]);
  if (c.bankClause) a.push(['振込先の変更', c.bankClause]);
  a.push(['再委託', '乙は、甲の書面による事前の承諾を得なければ、本業務の全部または一部を第三者に再委託してはならない。']);
  a.push(['秘密保持', '甲および乙は、本契約に関して知り得た相手方の技術上・営業上の情報を、相手方の書面による承諾なく第三者に開示または漏えいしてはならない。本条の義務は、本契約の終了後も3年間存続する。']);
  a.push(['解約', c.notice ? `甲または乙は、${c.notice}か月前までに書面で相手方に通知することにより、本契約を解約することができる。` : '本契約は、契約期間中に解約することができない。ただし、相手方に重大な契約違反があるときは、この限りでない。']);
  a.push(['損害賠償', '甲または乙は、本契約に違反して相手方に損害を与えたときは、その損害を賠償する。ただし、賠償額は、損害が生じた月の料金の額を上限とする。']);
  a.push(['反社会的勢力の排除', '甲および乙は、自らが反社会的勢力に該当しないことを表明し、将来にわたっても該当しないことを確約する。']);
  a.push(['協議', '本契約に定めのない事項または本契約の解釈について疑義が生じた事項は、甲乙誠実に協議のうえ解決する。']);
  const kanji = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三', '十四', '十五'];
  const arts = a.map(([h, t], i) => `<h2>第${kanji[i]}条（${h}）</h2><p>${esc(t)}</p>`);
  const pre = `<div class="hdr">契約番号 ${c.id.replace('C', 'SK-2026-')}</div><h1>${esc(c.title)}</h1><p>${esc(buyer.name)}（以下「甲」という。）と${esc(v.name)}（以下「乙」という。）は、次のとおり契約（以下「本契約」という。）を締結する。</p>`;
  const pages = [];
  let cur = pre; let len = 260;
  for (const h of arts) {
    const n = h.replace(/<[^>]+>/g, '').length + 30;
    if (len + n > 1050) { pages.push(cur); cur = ''; len = 0; }
    cur += h; len += n;
  }
  const priceRows = c.prices.map(([code, name, unit]) => { const it = items.find((x) => x.code === code); return `<tr><td>${esc(name ?? it.name)}</td><td>${esc(unit ?? it.unit)}</td><td class="num">${yen(it.price)}</td></tr>`; }).join('');
  const sign = `<p style="margin-top:8mm">本契約の成立を証するため、本書2通を作成し、甲乙記名押印のうえ、各1通を保有する。</p><p style="text-indent:0;margin-top:3mm">${jpDate(c.start)}</p>
    <div class="sign"><div>甲　${esc(buyer.name)}<br>　　代表取締役　サンプル 太郎${seal(buyer.name, 'right:4mm;top:0', true)}</div><div>乙　${esc(v.name)}<br>　　代表者${seal(v.name, 'right:4mm;top:0', true)}</div></div>`;
  const annex = c.prices.length ? `<h2 style="margin-top:6mm">別紙　料金表</h2><table class="prices" style="margin-top:2mm"><thead><tr><th>品目</th><th style="width:22mm">単位</th><th style="width:34mm">単価（税抜・円）</th></tr></thead><tbody>${priceRows}</tbody></table>` : '';
  if (len + 500 > 1050) { pages.push(cur); cur = ''; }
  cur += annex + sign;
  pages.push(cur);
  return pages.map((h, i) => page('K', h, i + 1, pages.length));
}

export const LAYOUTS = { A: layoutA, B: layoutB, C: layoutC, D: layoutD, E: layoutE, F: layoutF };
export { contract, deliveryNote, quote };
