// Synthetic accounts-payable data for 請求書チェック (fixed seed, fixed as-of date).
//   node data/generate.mjs
// Writes the master CSVs that sql/02_load.sql loads, the expected values used to score AI_EXTRACT,
// and data/docs-spec.json, which data/make-docs.mjs renders into the invoice and contract PDFs.
// Every company, bank and registration number here is fictional (registration numbers start with
// T99 and are not checked against the National Tax Agency's publication site).
import { writeFileSync } from 'node:fs';

const SEED = 20261210;
const AS_OF = '2026-12-10';
const HERE = new URL('.', import.meta.url);

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(SEED);
const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
const pick = (xs) => xs[Math.floor(rnd() * xs.length)];
const digits = (n) => Array.from({ length: n }, () => int(0, 9)).join('');

// ---------------------------------------------------------------------------
// Vendors (取引先マスタ)
// ---------------------------------------------------------------------------
const BANKS = [
  ['サンプル銀行', '本店営業部'], ['サンプル銀行', '中央支店'], ['サンプル銀行', '港町支店'],
  ['みほん信用金庫', '本店'], ['みほん信用金庫', '中央支店'], ['みほん信用金庫', '駅前支店'],
];
const V = [
  // id, name, kana holder, industry, account (default), pay run, contact, layout, registered
  ['V01', 'みなと路便株式会社', 'ミナトロビン（カ', '物流', '荷造運賃', '2026-12-25', 'minato', 'A'],
  ['V02', 'かさね梱包資材株式会社', 'カサネコンポウシザイ（カ', '梱包資材', '消耗品費', '2026-12-25', 'kasane', 'B'],
  ['V03', '穂波パーツ工業株式会社', 'ホナミパーツコウギョウ（カ', '部品', '仕入高', '2027-01-10', 'honami', 'C'],
  ['V04', 'ゆうなぎ電材株式会社', 'ユウナギデンザイ（カ', '電材', '消耗品費', '2027-01-10', 'yunagi', 'A'],
  ['V05', 'すずかぜ清掃サービス株式会社', 'スズカゼセイソウサービス（カ', '清掃', '外注費', '2026-12-25', 'suzukaze', 'E'],
  ['V06', 'ルリボシ・システムサポート株式会社', 'ルリボシシステムサポート（カ', 'IT 保守', '支払手数料', '2027-01-10', 'ruriboshi', 'B'],
  ['V07', 'みずかがみクラウド株式会社', 'ミズカガミクラウド（カ', 'SaaS', '通信費', '2026-12-25', 'mizukagami', 'E'],
  ['V08', 'ささぶねスタッフ株式会社', 'ササブネスタッフ（カ', '人材派遣', '外注費', '2027-01-10', 'sasabune', 'C'],
  ['V09', 'ほしかげ食材株式会社', 'ホシカゲショクザイ（カ', '食品（社員食堂）', '福利厚生費', '2026-12-25', 'hoshikage', 'D'],
  ['V10', 'しおさい印刷株式会社', 'シオサイインサツ（カ', '印刷', '広告宣伝費', '2026-12-25', 'shiosai', 'A'],
  ['V11', 'かがり火警備保障株式会社', 'カガリビケイビホショウ（カ', '警備', '外注費', '2026-12-25', 'kagaribi', 'E'],
  ['V12', 'アトリエ・ほしくず', 'アトリエホシクズ　モリカワ　トオル', 'デザイン（個人事業）', '広告宣伝費', '2026-12-25', 'hoshikuzu', 'B'],
  ['V13', 'ひなげし機器リース株式会社', 'ヒナゲシキキリース（カ', 'リース', '賃借料', '2026-12-25', 'hinageshi', 'E'],
  ['V14', '野分機工株式会社', 'ノワキキコウ（カ', '機械部品', '仕入高', '2027-01-10', 'nowaki', 'C'],
];
const vendors = V.map(([id, name, holder, industry, account, payRun, slug, layout], i) => {
  const [bank, branch] = BANKS[i % BANKS.length];
  return {
    id, name, holder, industry, account, payRun, layout,
    // V12 is a sole proprietor that is not a registered invoice issuer (no registration number).
    reg: id === 'V12' ? '' : `T99${digits(11)}`,
    bank, branch, type: i % 5 === 3 ? '当座' : '普通', accountNo: digits(7),
    terms: payRun === '2026-12-25' ? '月末締め翌月25日払い' : '月末締め翌々月10日払い',
    email: `${slug}@example.com`,
  };
});
const vendor = Object.fromEntries(vendors.map((v) => [v.id, v]));

// ---------------------------------------------------------------------------
// Items (品目マスタ): tax category and account per item
// ---------------------------------------------------------------------------
const I = [];
const item = (code, vendorId, name, unit, price, rate = 10, account) =>
  I.push({ code, vendorId, name, unit, price, rate, account: account ?? vendor[vendorId].account });
item('MR-2T', 'V01', '2t車 配送（市内）', '便', 18000);
item('MR-4T', 'V01', '4t車 配送（県内）', '便', 26000);
item('MR-CH', 'V01', 'チャーター便（10t）', '便', 68000);
item('PK-A3', 'V02', '段ボール箱 A-3（10枚束）', '束', 1200);
item('PK-B2', 'V02', '段ボール箱 B-2（10枚束）', '束', 980);
item('PK-SF', 'V02', 'ストレッチフィルム 500mm', '巻', 2400);
item('PK-AC', 'V02', 'エアキャップ 1200mm×42m', '巻', 3600);
item('PK-KT', 'V02', 'クラフトテープ 50mm', '巻', 260);
item('PK-PL', 'V02', '木製パレット 1100×1100', '枚', 2900);
item('HN-BRG', 'V03', 'ベアリング 6204ZZ', '個', 420);
item('HN-SHF', 'V03', 'シャフト φ20×300', '本', 2850);
item('HN-GER', 'V03', '平歯車 M2 Z40', '個', 3600);
item('HN-BLT', 'V03', '六角ボルト M10×40（100本入）', '箱', 1980);
item('HN-CPL', 'V03', 'カップリング CJ-25', '個', 4200);
item('HN-SEA', 'V03', 'オイルシール 25×40×7', '個', 310);
item('YN-CBL', 'V04', 'VCTケーブル 2sq×4C（100m）', '巻', 18600);
item('YN-BRK', 'V04', '配線用遮断器 2P 20A', '個', 2300);
item('YN-TRM', 'V04', '圧着端子 R2-4（100個入）', '袋', 650);
item('YN-LED', 'V04', 'LED投光器 50W', '台', 12800);
item('YN-DCT', 'V04', '配線ダクト 40×60（2m）', '本', 1150);
item('YN-SW', 'V04', '押しボタンスイッチ φ22', '個', 1480);
item('SZ-MON', 'V05', '定期清掃（本社・工場事務棟）11月分', '月', 180000);
item('SZ-WIN', 'V05', '窓ガラス清掃（本社 1〜3階）', '回', 64000);
item('RS-MON', 'V06', 'システム保守（月額）11月分', '月', 250000);
item('RS-ADD', 'V06', 'ネットワーク機器 入替作業', '式', 180000);
item('MZ-ID', 'V07', 'クラウド勤怠 利用料 11月分', 'ID', 3000);
item('MZ-OPT', 'V07', '電子申請オプション 11月分', '月', 20000);
item('SB-RCP', 'V08', '派遣料（受付）11月分', '時間', 2800);
item('SB-ACC', 'V08', '派遣料（経理事務）11月分', '時間', 3100);
item('SB-OT', 'V08', '時間外（経理事務）11月分', '時間', 3875);
const FOOD = [
  ['HK-RICE', '精米 国産（10kg）', '袋', 5200], ['HK-CHK', '鶏もも肉（2kg）', 'パック', 2380],
  ['HK-PRK', '豚ロース切り落とし（2kg）', 'パック', 2960], ['HK-SAL', '塩鮭 切身（20切）', 'ケース', 3400],
  ['HK-EGG', '鶏卵 L（10kg）', 'ケース', 3900], ['HK-CAB', 'キャベツ（10玉）', 'ケース', 2100],
  ['HK-ONI', '玉ねぎ（20kg）', '箱', 2600], ['HK-CAR', 'にんじん（10kg）', '箱', 1980],
  ['HK-POT', 'じゃがいも（10kg）', '箱', 2200], ['HK-TOF', '豆腐 業務用（20丁）', 'ケース', 1600],
  ['HK-MIS', '味噌（4kg）', '個', 2450], ['HK-SOY', 'しょうゆ（18L）', '缶', 4800],
  ['HK-OIL', '食用油（16.5kg）', '缶', 6900], ['HK-MLK', '牛乳（1L×12）', 'ケース', 2640],
  ['HK-NOD', '冷凍うどん（200g×40）', 'ケース', 3200], ['HK-CUR', 'カレールウ（1kg）', '袋', 1350],
  ['HK-TEA', '麦茶ティーバッグ（50袋）', '袋', 980], ['HK-NOR', '焼のり（100枚）', '袋', 1850],
  ['HK-SPN', '冷凍ほうれん草（1kg×10）', 'ケース', 3800], ['HK-BAN', 'バナナ（13kg）', '箱', 3300],
  ['HK-YOG', 'ヨーグルト（70g×48）', 'ケース', 2880],
];
for (const [code, name, unit, price] of FOOD) item(code, 'V09', name, unit, price, 8);
item('HK-DET', 'V09', '食器用洗剤（18L）', '缶', 4600, 10);
item('HK-WRP', 'V09', '業務用ラップ 30cm', '本', 1280, 10);
item('HK-GLV', 'V09', '使い捨て手袋（100枚）', '箱', 680, 10);
item('HK-PPR', 'V09', 'ペーパータオル（200枚×40）', 'ケース', 3600, 10);
item('SS-CAT', 'V10', '製品カタログ A4 16P', '部', 180);
item('SS-FLY', 'V10', '展示会チラシ A4 両面', '枚', 9);
item('SS-BIZ', 'V10', '名刺（100枚）', '箱', 1100);
item('SS-ENV', 'V10', '社名入り封筒 長3', '枚', 18);
item('KG-MON', 'V11', '常駐警備（月額）11月分', '月', 420000);
item('KG-EVT', 'V11', '臨時警備（工場見学会 11/14）', '人時', 3200);
item('DS-BRO', 'V12', '会社案内パンフレット デザイン一式', '式', 150000);
item('DS-ILL', 'V12', '製品イラスト', '点', 12000);
item('HN-MFP', 'V13', '複合機 リース料 11月分', '台', 38500);
item('NW-MTR', 'V14', 'ギアードモーター 0.4kW', '台', 38000);
item('NW-CYL', 'V14', 'エアシリンダー φ32×100', '本', 6800);
item('NW-VLV', 'V14', '電磁弁 5ポート', '個', 5400);
item('NW-SNS', 'V14', '近接センサー M12', '個', 3100);
item('NW-FTG', 'V14', 'ワンタッチ継手 φ8（10個入）', '袋', 1450);
const itemBy = Object.fromEntries(I.map((x) => [x.code, x]));

// ---------------------------------------------------------------------------
// Contracts (契約書): register + terms printed in the PDF (the app reads the terms with AI_EXTRACT)
// ---------------------------------------------------------------------------
const contracts = [
  { id: 'C01', vendorId: 'V01', title: '運送業務委託契約書', dept: '物流部', start: '2025-04-01', end: '2026-03-31', auto: true, renewal: '1年', notice: 2,
    pay: '月末締め翌月25日払い', prices: [['MR-2T'], ['MR-4T'], ['MR-CH']], revision: '燃料価格が著しく変動したときは、甲乙協議のうえ運賃を改定することができる。', cap: null },
  { id: 'C02', vendorId: 'V02', title: '取引基本契約書（梱包資材）', dept: '購買部', start: '2024-10-01', end: '2025-09-30', auto: true, renewal: '1年', notice: 1,
    pay: '月末締め翌月25日払い', prices: [['PK-A3'], ['PK-B2'], ['PK-SF'], ['PK-AC'], ['PK-KT'], ['PK-PL']],
    revision: '乙が別紙の単価を改定するときは、改定日の60日前までに書面で甲に申し入れ、甲乙協議のうえ合意した単価を適用する。合意するまでは、従前の単価を適用する。', cap: null },
  { id: 'C03', vendorId: 'V05', title: '清掃業務委託契約書', dept: '総務部', start: '2025-12-01', end: '2026-11-30', auto: true, renewal: '1年', notice: 1,
    pay: '月末締め翌月25日払い', prices: [['SZ-MON', '定期清掃（本社・工場事務棟）', '月'], ['SZ-WIN']], revision: null, cap: null },
  { id: 'C04', vendorId: 'V06', title: 'システム保守契約書', dept: '情報システム部', start: '2024-04-01', end: '2025-03-31', auto: true, renewal: '1年', notice: 2,
    pay: '月末締め翌々月10日払い', prices: [['RS-MON', 'システム保守（月額）', '月']],
    revision: '2027年4月1日以降の保守料は、第5条の月額を5％引き上げた額（月額262,500円、税抜）とする。', cap: '時間外の障害対応は月10時間を上限とし、超える分は別途協議とする。' },
  { id: 'C05', vendorId: 'V07', title: 'クラウドサービス利用契約書', dept: '人事部', start: '2025-03-01', end: '2026-02-28', auto: true, renewal: '1年', notice: 2,
    pay: '月末締め翌月25日払い', prices: [['MZ-ID', 'クラウド勤怠 利用料', 'ID'], ['MZ-OPT', '電子申請オプション', '月']], revision: null,
    cap: '契約期間中の利用ID数は150IDを上限とし、年間の利用料（税抜）は5,640,000円を上限とする。' },
  { id: 'C06', vendorId: 'V08', title: '労働者派遣個別契約書', dept: '総務部', start: '2026-10-01', end: '2026-12-31', auto: false, renewal: null, notice: 1,
    pay: '月末締め翌々月10日払い', prices: [['SB-RCP', '派遣料（受付）', '時間'], ['SB-ACC', '派遣料（経理事務）', '時間'], ['SB-OT', '時間外（経理事務）', '時間']], revision: null,
    cap: '派遣料の月額（税抜）は1,000,000円を上限とし、超える見込みのときは乙は事前に甲に通知する。' },
  { id: 'C07', vendorId: 'V11', title: '警備業務委託契約書', dept: '総務部', start: '2025-01-01', end: '2025-12-31', auto: true, renewal: '1年', notice: 1,
    pay: '月末締め翌月25日払い', prices: [['KG-MON', '常駐警備（月額）', '月'], ['KG-EVT', '臨時警備', '人時']], revision: null, cap: null },
  { id: 'C08', vendorId: 'V13', title: '物品賃貸借契約書（複合機）', dept: '総務部', start: '2023-07-01', end: '2028-06-30', auto: false, renewal: null, notice: null,
    pay: '月末締め翌月25日払い', prices: [['HN-MFP', '複合機 リース料', '台']], revision: null, cap: '本契約は中途解約できない。' },
  { id: 'C09', vendorId: 'V09', title: '食材供給契約書（社員食堂）', dept: '総務部', start: '2025-04-01', end: '2026-03-31', auto: true, renewal: '1年', notice: 1,
    pay: '月末締め翌月25日払い', prices: [], revision: '単価は毎月の見積書により定め、発注書に記載した単価を適用する。', cap: null },
  { id: 'C10', vendorId: 'V03', title: '取引基本契約書（部品）', dept: '購買部', start: '2023-07-01', end: '2024-06-30', auto: true, renewal: '1年', notice: 3,
    pay: '月末締め翌々月10日払い', prices: [], revision: '単価は個別契約（注文書）で定める。',
    cap: null, bankClause: '乙が代金の振込先口座を変更するときは、変更日の30日前までに、届出印を押印した書面で甲に届け出なければならない。請求書の記載のみによる変更は認めない。' },
];

// ---------------------------------------------------------------------------
// Purchase orders, receipts and invoices (with the scripted story)
// ---------------------------------------------------------------------------
const pos = []; const poLines = []; const receipts = []; const invoices = [];
let poSeq = 0; let rcSeq = 0;
const dayAdd = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);

function makePO(vendorId, orderDate, lines, dept) {
  const no = `PO-2611-${String(++poSeq).padStart(4, '0')}`;
  pos.push({ no, vendorId, orderDate, dept });
  lines.forEach((l, i) => poLines.push({ no, lineNo: i + 1, code: l.code, name: itemBy[l.code].name, qty: l.qty, unit: itemBy[l.code].unit, price: l.poPrice ?? itemBy[l.code].price, rate: itemBy[l.code].rate }));
  return no;
}
function receive(no, lines, date, skip = false) {
  if (skip) return;
  lines.forEach((l, i) => receipts.push({ no: `RC-${String(++rcSeq).padStart(5, '0')}`, poNo: no, lineNo: i + 1, code: l.code, qty: l.recvQty ?? l.qty, date, by: pick(['倉庫 中村', '倉庫 小林', '総務 石井', '製造 松田']) }));
}

let invSeq = 0;
function invoice(o) {
  const v = vendor[o.vendorId];
  const lines = o.lines.map((l) => {
    const it = itemBy[l.code];
    const price = l.billPrice ?? it.price;
    const rate = l.billRate ?? it.rate;
    return { code: l.code, name: it.name, qty: l.billQty ?? l.qty, unit: it.unit, price, amount: (l.billQty ?? l.qty) * price, rate };
  });
  const base10 = lines.filter((l) => l.rate === 10).reduce((a, l) => a + l.amount, 0);
  const base8 = lines.filter((l) => l.rate === 8).reduce((a, l) => a + l.amount, 0);
  const tax10 = Math.floor(base10 * 0.1);
  const tax8 = Math.floor(base8 * 0.08);
  const inv = {
    seq: ++invSeq, vendorId: o.vendorId, layout: o.layout ?? v.layout, file: o.file, number: o.number,
    issueDate: o.issueDate, dueDate: v.payRun, receivedAt: o.receivedAt, channel: o.channel ?? 'メール添付',
    poNo: o.poNo ?? '', contractNo: o.contractNo ?? '', lines, base10, tax10, base8, tax8,
    subtotal: base10 + base8, total: base10 + tax10 + base8 + tax8,
    reg: o.noReg ? '' : v.reg,
    bank: o.bank ?? { bank: v.bank, branch: v.branch, type: v.type, no: v.accountNo, holder: v.holder },
    note: o.note ?? '', resent: !!o.resent, story: o.story ?? '',
  };
  invoices.push(inv);
  return inv;
}
const L = (code, qty, extra = {}) => ({ code, qty, ...extra });
const goods = (vendorId, orderDate, recvDate, lines, inv, opts = {}) => {
  const poNo = makePO(vendorId, orderDate, lines, opts.dept ?? '購買部');
  receive(poNo, lines, recvDate, opts.noReceipt);
  return invoice({ vendorId, poNo, lines, ...inv });
};

// V01 物流（契約単価）
invoice({ vendorId: 'V01', contractNo: 'C01', file: 'minato_seikyu_2611a.pdf', number: 'MR-2611-0118', issueDate: '2026-11-30', receivedAt: '2026-12-01 09:12', lines: [L('MR-2T', 22), L('MR-4T', 9)] });
invoice({ vendorId: 'V01', contractNo: 'C01', file: 'minato_seikyu_2611b.pdf', number: 'MR-2611-0119', issueDate: '2026-11-30', receivedAt: '2026-12-01 09:12', lines: [L('MR-CH', 3)] });
invoice({ vendorId: 'V01', contractNo: 'C01', file: 'minato_seikyu_2611c.pdf', number: 'MR-2611-0120', issueDate: '2026-11-30', receivedAt: '2026-12-01 09:13', lines: [L('MR-2T', 6), L('MR-4T', 2)] });
// V02 梱包資材: story 1 (単価相違 1,250 vs 1,200) on the third invoice
goods('V02', '2026-11-02', '2026-11-06', [L('PK-A3', 120), L('PK-SF', 40), L('PK-KT', 200)], { file: 'kasane_2611_01.pdf', number: 'KS-26110071', issueDate: '2026-11-25', receivedAt: '2026-11-26 10:41' });
goods('V02', '2026-11-09', '2026-11-13', [L('PK-B2', 150), L('PK-AC', 12)], { file: 'kasane_2611_02.pdf', number: 'KS-26110084', issueDate: '2026-11-30', receivedAt: '2026-12-01 11:05' });
goods('V02', '2026-11-16', '2026-11-20', [L('PK-A3', 200, { billPrice: 1250 }), L('PK-SF', 30), L('PK-PL', 40)], { file: 'kasane_2611_03.pdf', number: 'KS-26110097', issueDate: '2026-11-30', receivedAt: '2026-12-02 14:20', story: '単価相違' });
goods('V02', '2026-11-24', '2026-11-27', [L('PK-KT', 150), L('PK-AC', 8)], { file: 'kasane_2611_04.pdf', number: 'KS-26110102', issueDate: '2026-11-30', receivedAt: '2026-12-02 14:21' });
// V03 部品: story 3 (振込先の変更) on the last invoice
goods('V03', '2026-11-04', '2026-11-10', [L('HN-BRG', 400), L('HN-SEA', 600), L('HN-BLT', 30)], { file: 'HP_invoice_1130_1.pdf', number: 'HP-11-0871', issueDate: '2026-11-30', receivedAt: '2026-12-03 08:55' });
goods('V03', '2026-11-11', '2026-11-18', [L('HN-SHF', 80), L('HN-GER', 60)], { file: 'HP_invoice_1130_2.pdf', number: 'HP-11-0872', issueDate: '2026-11-30', receivedAt: '2026-12-03 08:55' });
goods('V03', '2026-11-18', '2026-11-25', [L('HN-CPL', 45), L('HN-BRG', 300)], { file: 'HP_invoice_1130_3.pdf', number: 'HP-11-0873', issueDate: '2026-11-30', receivedAt: '2026-12-03 08:56' });
goods('V03', '2026-11-25', '2026-11-28', [L('HN-GER', 40), L('HN-SHF', 50), L('HN-SEA', 400)], {
  file: 'HP_invoice_1130_4.pdf', number: 'HP-11-0874', issueDate: '2026-11-30', receivedAt: '2026-12-08 16:02', story: '振込先の変更',
  bank: { bank: 'みほん信用金庫', branch: '駅前支店', type: '普通', no: digits(7), holder: 'ホナミパーツコウギョウ（カ' },
  note: '振込先が変更になりました。今回のお支払いから、下記の口座へお振込みください。',
});
// V04 電材: story 6 (検収なし) on the third invoice; a 納品書 also arrives
goods('V04', '2026-11-05', '2026-11-12', [L('YN-CBL', 6), L('YN-BRK', 40), L('YN-TRM', 30)], { file: 'yunagi_inv_261130_A.pdf', number: 'YD-2611-305', issueDate: '2026-11-30', receivedAt: '2026-12-02 09:30' });
goods('V04', '2026-11-12', '2026-11-19', [L('YN-LED', 12), L('YN-DCT', 60)], { file: 'yunagi_inv_261130_B.pdf', number: 'YD-2611-306', issueDate: '2026-11-30', receivedAt: '2026-12-02 09:31' });
goods('V04', '2026-11-26', '2026-12-11', [L('YN-SW', 80), L('YN-LED', 6), L('YN-BRK', 20)], { file: 'yunagi_inv_261130_C.pdf', number: 'YD-2611-307', issueDate: '2026-11-30', receivedAt: '2026-12-04 13:15', story: '検収なし' }, { noReceipt: true, dept: '工務部' });
goods('V04', '2026-11-19', '2026-11-26', [L('YN-CBL', 3), L('YN-TRM', 20)], { file: 'yunagi_inv_261130_D.pdf', number: 'YD-2611-308', issueDate: '2026-11-30', receivedAt: '2026-12-04 13:16' });
// V05 清掃（契約）
invoice({ vendorId: 'V05', contractNo: 'C03', file: 'suzukaze_202611.pdf', number: 'SZ-202611-01', issueDate: '2026-11-30', receivedAt: '2026-12-01 15:40', lines: [L('SZ-MON', 1)] });
invoice({ vendorId: 'V05', contractNo: 'C03', file: 'suzukaze_202611_spot.pdf', number: 'SZ-202611-02', issueDate: '2026-11-30', receivedAt: '2026-12-01 15:41', lines: [L('SZ-WIN', 1)] });
// V06 IT 保守（契約）+ スポット作業（発注）; a 見積書 for next year also arrives
invoice({ vendorId: 'V06', contractNo: 'C04', file: 'RSS_seikyu_2611.pdf', number: 'RSS-26-1130', issueDate: '2026-11-30', receivedAt: '2026-12-02 10:02', lines: [L('RS-MON', 1)] });
goods('V06', '2026-11-06', '2026-11-21', [L('RS-ADD', 1)], { file: 'RSS_seikyu_2611_add.pdf', number: 'RSS-26-1131', issueDate: '2026-11-30', receivedAt: '2026-12-02 10:03' }, { dept: '情報システム部' });
// V07 SaaS（契約）
invoice({ vendorId: 'V07', contractNo: 'C05', file: 'mizukagami_invoice_2026-11.pdf', number: 'MZK-INV-26110482', issueDate: '2026-11-30', receivedAt: '2026-11-30 07:00', lines: [L('MZ-ID', 128), L('MZ-OPT', 1)] });
// V08 派遣（契約）
invoice({ vendorId: 'V08', contractNo: 'C06', file: 'sasabune_2611_somu.pdf', number: 'SBS-2611-0217', issueDate: '2026-11-30', receivedAt: '2026-12-03 11:20', lines: [L('SB-RCP', 152), L('SB-ACC', 160), L('SB-OT', 12)] });
invoice({ vendorId: 'V08', contractNo: 'C06', file: 'sasabune_2611_keiri.pdf', number: 'SBS-2611-0218', issueDate: '2026-11-30', receivedAt: '2026-12-03 11:21', lines: [L('SB-ACC', 144)] });
// V09 食材（発注・8%）: story 5 (税率区分の誤り) on the 2-page invoice
const foodLines = (codes) => codes.map(([c, q]) => L(c, q));
goods('V09', '2026-10-31', '2026-11-07', foodLines([['HK-RICE', 18], ['HK-CHK', 24], ['HK-PRK', 16], ['HK-SAL', 6], ['HK-EGG', 4], ['HK-CAB', 8], ['HK-ONI', 6], ['HK-CAR', 5], ['HK-POT', 5], ['HK-TOF', 10], ['HK-MIS', 4], ['HK-SOY', 2], ['HK-OIL', 2], ['HK-MLK', 12], ['HK-NOD', 6], ['HK-CUR', 8], ['HK-DET', 2], ['HK-WRP', 10]]),
  { file: 'hoshikage_1107.pdf', number: 'HKG-1107-022', issueDate: '2026-11-25', receivedAt: '2026-11-25 17:30' }, { dept: '総務部' });
goods('V09', '2026-11-07', '2026-11-14', foodLines([['HK-RICE', 20], ['HK-CHK', 26], ['HK-PRK', 14], ['HK-SAL', 8], ['HK-EGG', 4], ['HK-CAB', 9], ['HK-ONI', 6], ['HK-CAR', 6], ['HK-POT', 6], ['HK-TOF', 12], ['HK-MIS', 3], ['HK-SOY', 1], ['HK-MLK', 12], ['HK-NOD', 8], ['HK-TEA', 10], ['HK-NOR', 4], ['HK-SPN', 6], ['HK-BAN', 4], ['HK-YOG', 6], ['HK-GLV', 12]]),
  { file: 'hoshikage_1114.pdf', number: 'HKG-1114-023', issueDate: '2026-11-30', receivedAt: '2026-12-01 08:10' }, { dept: '総務部' });
goods('V09', '2026-11-14', '2026-11-21', [
  L('HK-RICE', 20, { billRate: 10 }), L('HK-CHK', 28, { billRate: 10 }), L('HK-PRK', 16), L('HK-SAL', 8), L('HK-EGG', 5), L('HK-CAB', 10, { billRate: 10 }),
  L('HK-ONI', 6), L('HK-CAR', 6), L('HK-POT', 6), L('HK-TOF', 12), L('HK-MIS', 4), L('HK-SOY', 2), L('HK-OIL', 2), L('HK-MLK', 14), L('HK-NOD', 8),
  L('HK-CUR', 10), L('HK-TEA', 8), L('HK-NOR', 4), L('HK-SPN', 6), L('HK-BAN', 5), L('HK-YOG', 6), L('HK-DET', 2), L('HK-WRP', 8), L('HK-GLV', 10), L('HK-PPR', 4),
], { file: 'hoshikage_1121.pdf', number: 'HKG-1121-024', issueDate: '2026-11-30', receivedAt: '2026-12-01 08:11', story: '税率区分の誤り' }, { dept: '総務部' });
goods('V09', '2026-11-21', '2026-11-28', foodLines([['HK-RICE', 18], ['HK-CHK', 22], ['HK-PRK', 16], ['HK-SAL', 6], ['HK-EGG', 4], ['HK-CAB', 8], ['HK-ONI', 5], ['HK-CAR', 5], ['HK-POT', 6], ['HK-TOF', 10], ['HK-MIS', 3], ['HK-MLK', 12], ['HK-NOD', 6], ['HK-CUR', 8], ['HK-SPN', 5], ['HK-BAN', 4], ['HK-YOG', 6], ['HK-PPR', 3]]),
  { file: 'hoshikage_1128.pdf', number: 'HKG-1128-025', issueDate: '2026-11-30', receivedAt: '2026-12-01 08:12' }, { dept: '総務部' });
// V10 印刷: story 2 (二重請求) — the same invoice is sent again on 12/5 with another file name
goods('V10', '2026-11-02', '2026-11-12', [L('SS-CAT', 3000), L('SS-FLY', 8000)], { file: 'shiosai_seikyusho_42.pdf', number: 'SS-2611-0042', issueDate: '2026-11-27', receivedAt: '2026-11-28 10:15' }, { dept: '営業企画部' });
const dupSource = invoices[invoices.length - 1];
goods('V10', '2026-11-10', '2026-11-17', [L('SS-BIZ', 60), L('SS-ENV', 5000)], { file: 'shiosai_seikyusho_43.pdf', number: 'SS-2611-0043', issueDate: '2026-11-27', receivedAt: '2026-11-28 10:16' }, { dept: '総務部' });
invoices.push({ ...structuredClone(dupSource), seq: ++invSeq, file: 'scan_20261205_0931.pdf', receivedAt: '2026-12-05 09:31', channel: '郵送（スキャン）', resent: true, story: '二重請求' });
goods('V10', '2026-11-18', '2026-11-26', [L('SS-FLY', 5000), L('SS-BIZ', 20)], { file: 'shiosai_seikyusho_44.pdf', number: 'SS-2611-0044', issueDate: '2026-11-30', receivedAt: '2026-12-02 16:45' }, { dept: '営業企画部' });
// V11 警備（契約）+ 臨時警備
invoice({ vendorId: 'V11', contractNo: 'C07', file: 'kagaribi_11gatsu.pdf', number: 'KGB-1130-07', issueDate: '2026-11-30', receivedAt: '2026-12-02 12:00', lines: [L('KG-MON', 1)] });
invoice({ vendorId: 'V11', contractNo: 'C07', file: 'kagaribi_11gatsu_rinji.pdf', number: 'KGB-1130-08', issueDate: '2026-11-30', receivedAt: '2026-12-02 12:01', lines: [L('KG-EVT', 16)] });
// V12 デザイン（個人事業）: story 4 (登録番号の記載なし)
goods('V12', '2026-10-15', '2026-11-20', [L('DS-BRO', 1), L('DS-ILL', 5)], { file: 'hoshikuzu_seikyu.pdf', number: '2026-031', issueDate: '2026-11-30', receivedAt: '2026-12-07 21:48', noReg: true, story: '登録番号の記載なし' }, { dept: '営業企画部' });
// V13 リース（契約）
invoice({ vendorId: 'V13', contractNo: 'C08', file: 'hinageshi_lease_2611.pdf', number: 'HNG-L-2611-0093', issueDate: '2026-11-25', receivedAt: '2026-11-26 09:00', lines: [L('HN-MFP', 3)] });
// V14 機械部品: story 7 (数量相違 120 vs 100) on the FAX invoice
goods('V14', '2026-11-04', '2026-11-11', [L('NW-CYL', 24), L('NW-VLV', 30), L('NW-FTG', 40)], { file: 'nowaki_1130_01.pdf', number: 'NWK-26-1188', issueDate: '2026-11-30', receivedAt: '2026-12-03 14:22' });
goods('V14', '2026-11-13', '2026-11-27', [L('NW-SNS', 120, { recvQty: 100 }), L('NW-MTR', 2)], { file: 'fax_20261203_1424.pdf', number: 'NWK-26-1189', issueDate: '2026-11-30', receivedAt: '2026-12-03 14:24', channel: 'FAX', layout: 'F', story: '数量相違' });
goods('V14', '2026-11-20', '2026-11-27', [L('NW-MTR', 4), L('NW-FTG', 30)], { file: 'nowaki_1130_03.pdf', number: 'NWK-26-1190', issueDate: '2026-11-30', receivedAt: '2026-12-03 14:25', layout: 'A' });

// Non-invoices that reached the AP inbox by mistake (AI_CLASSIFY routes them away)
const others = [
  { kind: '見積書', vendorId: 'V06', file: 'RSS_mitsumori_2027.pdf', number: 'RSS-Q-2612-004', issueDate: '2026-12-04', receivedAt: '2026-12-04 17:05', channel: 'メール添付',
    lines: [['RS-MON', 'システム保守（月額）2027年4月〜', '月', 12, 262500]], note: '2027年度の保守料のお見積りです。契約書第8条に基づき、月額を5％改定しております。' },
  { kind: '納品書', vendorId: 'V04', file: 'yunagi_nohin_1211.pdf', number: 'YD-N-2612-118', issueDate: '2026-12-09', receivedAt: '2026-12-09 18:20', channel: 'メール添付',
    lines: [['YN-SW', '押しボタンスイッチ φ22', '個', 80, null], ['YN-LED', 'LED投光器 50W', '台', 6, null], ['YN-BRK', '配線用遮断器 2P 20A', '個', 20, null]], note: '12月11日に納品予定です（注文番号 PO-2611-0015）。' },
];
// Point the 納品書 at the PO of the 検収なし invoice
others[1].note = `12月11日に納品予定です（ご注文番号 ${invoices.find((i) => i.story === '検収なし').poNo}）。`;

// Decisions already made before the as-of date (earlier inbox, clean invoices)
const decisions = invoices
  .filter((i) => !i.story && i.receivedAt < '2026-12-02')
  .map((i, k) => ({ file: i.file, decision: '承認', comment: '照合 OK', by: k % 2 ? '経理課 高橋' : '経理課 山本', at: `${dayAdd(i.receivedAt.slice(0, 10), 1)} 1${k % 8}:${String(10 + k).padStart(2, '0')}` }));

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------
const csv = (rows, cols) => [cols.join(','), ...rows.map((r) => cols.map((c) => {
  const v = r[c] ?? '';
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}).join(','))].join('\n') + '\n';
const out = (name, text) => writeFileSync(new URL(name, HERE), text);

out('vendors.csv', csv(vendors.map((v) => ({ VENDOR_ID: v.id, VENDOR_NAME: v.name, INDUSTRY: v.industry, REGISTRATION_NO: v.reg, BANK_NAME: v.bank, BANK_BRANCH: v.branch, ACCOUNT_TYPE: v.type, ACCOUNT_NO: v.accountNo, ACCOUNT_HOLDER: v.holder, PAYMENT_TERMS: v.terms, PAY_RUN: v.payRun, DEFAULT_ACCOUNT: v.account, CONTACT_EMAIL: v.email })),
  ['VENDOR_ID', 'VENDOR_NAME', 'INDUSTRY', 'REGISTRATION_NO', 'BANK_NAME', 'BANK_BRANCH', 'ACCOUNT_TYPE', 'ACCOUNT_NO', 'ACCOUNT_HOLDER', 'PAYMENT_TERMS', 'PAY_RUN', 'DEFAULT_ACCOUNT', 'CONTACT_EMAIL']));
out('items.csv', csv(I.map((x) => ({ ITEM_CODE: x.code, VENDOR_ID: x.vendorId, ITEM_NAME: x.name, UNIT: x.unit, STD_PRICE: x.price, TAX_RATE: x.rate, ACCOUNT: x.account })),
  ['ITEM_CODE', 'VENDOR_ID', 'ITEM_NAME', 'UNIT', 'STD_PRICE', 'TAX_RATE', 'ACCOUNT']));
out('purchase_orders.csv', csv(pos.map((p) => ({ PO_NO: p.no, VENDOR_ID: p.vendorId, ORDER_DATE: p.orderDate, DEPARTMENT: p.dept })), ['PO_NO', 'VENDOR_ID', 'ORDER_DATE', 'DEPARTMENT']));
out('po_lines.csv', csv(poLines.map((l) => ({ PO_NO: l.no, LINE_NO: l.lineNo, ITEM_CODE: l.code, ITEM_NAME: l.name, QTY: l.qty, UNIT: l.unit, UNIT_PRICE: l.price, TAX_RATE: l.rate })),
  ['PO_NO', 'LINE_NO', 'ITEM_CODE', 'ITEM_NAME', 'QTY', 'UNIT', 'UNIT_PRICE', 'TAX_RATE']));
out('receipts.csv', csv(receipts.map((r) => ({ RECEIPT_NO: r.no, PO_NO: r.poNo, LINE_NO: r.lineNo, ITEM_CODE: r.code, RECEIVED_QTY: r.qty, RECEIVED_DATE: r.date, INSPECTOR: r.by })),
  ['RECEIPT_NO', 'PO_NO', 'LINE_NO', 'ITEM_CODE', 'RECEIVED_QTY', 'RECEIVED_DATE', 'INSPECTOR']));
out('contracts.csv', csv(contracts.map((c) => ({ CONTRACT_ID: c.id, VENDOR_ID: c.vendorId, FILE_NAME: `contract_${c.id}.pdf`, TITLE: c.title, OWNER_DEPT: c.dept })), ['CONTRACT_ID', 'VENDOR_ID', 'FILE_NAME', 'TITLE', 'OWNER_DEPT']));
const inbox = [...invoices.map((i) => ({ file: i.file, at: i.receivedAt, channel: i.channel, from: vendor[i.vendorId].email })),
  ...others.map((o) => ({ file: o.file, at: o.receivedAt, channel: o.channel, from: vendor[o.vendorId].email }))]
  .sort((a, b) => a.at.localeCompare(b.at))
  .map((x, k) => ({ DOC_ID: `D${String(k + 1).padStart(3, '0')}`, FILE_NAME: x.file, RECEIVED_AT: x.at, CHANNEL: x.channel, SENDER: x.channel === 'FAX' ? 'FAX 受信' : x.channel === '郵送（スキャン）' ? '郵送（経理課でスキャン）' : x.from }));
out('inbox.csv', csv(inbox, ['DOC_ID', 'FILE_NAME', 'RECEIVED_AT', 'CHANNEL', 'SENDER']));
out('decisions_seed.csv', csv(decisions.map((d) => ({ DOC_ID: inbox.find((x) => x.FILE_NAME === d.file).DOC_ID, DECISION: d.decision, COMMENT: d.comment, DECIDED_BY: d.by, DECIDED_AT: d.at })), ['DOC_ID', 'DECISION', 'COMMENT', 'DECIDED_BY', 'DECIDED_AT']));
// Expected header values (what is printed on each invoice), to score AI_EXTRACT in sql/04_extract.sql
const exp = [];
for (const i of invoices) {
  const f = { invoice_number: i.number, invoice_date: i.issueDate, due_date: i.dueDate, registration_number: i.reg, po_number: i.poNo, bank_account_number: i.bank.no, subtotal: i.subtotal, base_10: i.base10, tax_10: i.tax10, base_8: i.base8, tax_8: i.tax8, total: i.total };
  for (const [k, v] of Object.entries(f)) exp.push({ FILE_NAME: i.file, FIELD: k, EXPECTED: v });
  exp.push({ FILE_NAME: i.file, FIELD: 'line_count', EXPECTED: i.lines.length });
}
out('expected_fields.csv', csv(exp, ['FILE_NAME', 'FIELD', 'EXPECTED']));

const buyer = { name: 'サンプル工業株式会社', dept: '経理部 買掛金担当' };
writeFileSync(new URL('docs-spec.json', HERE), JSON.stringify({ seed: SEED, asOf: AS_OF, buyer, vendors, items: I, contracts, invoices, others }, null, 1));

const story = invoices.filter((i) => i.story).map((i) => `${i.story}: ${vendor[i.vendorId].name} ${i.number} (${i.file})`);
console.log(`vendors ${vendors.length}, items ${I.length}, POs ${pos.length} (${poLines.length} lines), receipts ${receipts.length}, invoices ${invoices.length}, other docs ${others.length}, contracts ${contracts.length}, seeded decisions ${decisions.length}`);
console.log(story.join('\n'));
