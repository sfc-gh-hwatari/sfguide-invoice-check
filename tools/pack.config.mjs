// Settings for the checks and screenshots in this folder (請求書チェック, sfguide-invoice-check).
// smoke.mjs, deeplink.mjs and capture-screenshots.mjs only read this file.
// Live check: BASE_URL=http://localhost:3514/ node smoke.mjs (Live dev server, see README).
export default {
  repo: "sfguide-invoice-check",
  port: 4414, // node serve-pages.mjs ../docs sfguide-invoice-check 4414

  // Text on screen once the app has booted (the sidebar brand).
  ready: "受領一覧",

  // Opens a screen the way a person would. Plain labels are sidebar links; "A > B" opens A and then
  // clicks the first link in the content that contains B (a row of a list).
  async open(page, label) {
    const [navLabel, row] = label.split(" > ");
    const link = page.locator("aside nav a", { hasText: navLabel }).first();
    if (!(await link.count())) return false;
    await link.click();
    if (!row) return true;
    const target = page.locator("main a", { hasText: row }).first();
    await target.waitFor({ timeout: 30000 });
    await target.click();
    await page.waitForTimeout(400);
    await page.evaluate(() => window.scrollTo(0, 0));
    return true;
  },

  main: "main",
  minChars: 80,
  errorText: /エラーが発生|失敗しました|Failed to|取得できません|Internal Server Error|Cannot read|undefined is not|NaN|Invalid Date|undefined|null/,

  users: [
    {
      id: "ap",
      screens: [
        "受領一覧",
        "受領一覧 > 穂波パーツ工業株式会社",
        "受領一覧 > RSS_mitsumori_2027.pdf",
        "例外 > かさね梱包資材株式会社",
        "例外",
        "例外 > しおさい印刷株式会社",
        "契約書",
        "契約書 > クラウドサービス利用契約書",
        "契約書 > 取引基本契約書（梱包資材）",
        "支払予定",
        "取引先",
      ],
    },
  ],

  deeplinks: [
    ["exceptions/", "指摘の種類ごと"],
    ["invoices/D022/", "かさね梱包資材株式会社"],
    ["invoices/D038/", "振込先"],
    ["contracts/C05/", "クラウドサービス利用契約書"],
    ["payments/", "支払日ごとの金額"],
  ],

  shots: [
    {
      name: "invoice-price", open: "例外 > かさね梱包資材株式会社",
      async run(page) {
        await page.locator("main button", { hasText: "取引先への確認メールの下書き" }).first().click();
        await page.locator("main div[aria-live=polite]", { hasText: "【サンプル】" }).first().waitFor({ timeout: 20000 });
        await page.mouse.move(1, 1);
      },
    },
    { name: "inbox" },
    { name: "exceptions", open: "例外" },
    {
      name: "invoice-bank", open: "受領一覧 > 穂波パーツ工業株式会社",
      async run(page) {
        await page.locator("main button", { hasText: "電話で確認するときのメモの下書き" }).first().click();
        await page.locator("main div[aria-live=polite]", { hasText: "【サンプル】" }).first().waitFor({ timeout: 20000 });
        await page.mouse.move(1, 1);
      },
    },
    { name: "contracts", open: "契約書" },
    { name: "contract-detail", open: "契約書 > クラウドサービス利用契約書" },
    { name: "payments", open: "支払予定" },
    { name: "vendors", open: "取引先" },
    { name: "invoice-tax", open: "例外 > ほしかげ食材株式会社" },
    {
      name: "invoice-dup", open: "例外 > しおさい印刷株式会社",
      async run(page) {
        await page.locator("main button", { hasText: "課長への報告メモの下書き" }).first().click();
        await page.locator("main div[aria-live=polite]", { hasText: "【サンプル】" }).first().waitFor({ timeout: 20000 });
        await page.mouse.move(1, 1);
      },
    },
  ],
};
