// Opens screens of the sample by URL, as a reload or a shared link does. Each must show its
// screen, not GitHub's "Page not found" (Pages answers a missing path with docs/404.html, which
// must be the sample app). A missing path outside try/ must end on the pack page.
// Run it against serve-pages.mjs (which serves docs/ as Pages does), or the live site.
//   BASE_URL=http://localhost:4390/<repo>/try/ node deeplink.mjs   (BASE_URL defaults to pack.config.mjs)
import { BASE, boot, config, launch, mainText, newPage } from "./lib.mjs";

const browser = await launch();
const { page } = await newPage(browser);
let failed = 0;

if (config.deeplinks?.length) {
  await boot(page, config.users?.[0]?.login);
  for (const [rel, expected] of config.deeplinks) {
    const res = await page.goto(new URL(rel, BASE).href);
    await page.getByText(expected).first().waitFor({ timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(1000);
    const title = await page.title();
    const text = await mainText(page);
    const ok = !/Page not found/i.test(title) && text.includes(expected);
    if (!ok) failed++;
    console.log(`${ok ? "ok" : "NG"}  ${rel.padEnd(28)} http=${res?.status()}  "${text.slice(0, 40).replace(/\s+/g, " ")}"`);
  }
} else {
  console.log("(no deeplinks in pack.config.mjs: only the 404 page is checked)");
}

const packPage = new URL("../", BASE).href;
await page.goto(new URL("../no-such-page/", BASE).href);
const landed = await page.waitForURL(packPage, { timeout: 15000 }).then(() => true, () => false);
if (!landed) failed++;
console.log(`${landed ? "ok" : "NG"}  outside try/ -> ${page.url()}`);

await browser.close();
console.log(failed ? `${failed} checks failed` : "deep links open their screens");
process.exit(failed ? 1 : 0);
