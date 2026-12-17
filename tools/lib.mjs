// Shared by smoke.mjs, deeplink.mjs and capture-screenshots.mjs. Pack settings: pack.config.mjs.
import { chromium } from "playwright";
import config from "./pack.config.mjs";

export { config };
export const BASE = process.env.BASE_URL ?? `http://localhost:${config.port}/${config.repo}/try/`;

export function launch() {
  return chromium.launch();
}

// A 1440x900 page that records page errors, console errors and failed requests.
export async function newPage(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message.slice(0, 200)}`));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text().slice(0, 240)}`); });
  page.on("response", (r) => { if (r.status() >= 400 && r.request().resourceType() !== "document") errors.push(`http ${r.status()}: ${r.url()}`); });
  return { page, errors };
}

// Opens the sample and, if `user` is given and the pack has a login, signs in.
export async function boot(page, user) {
  await page.goto(BASE);
  await page.getByText(config.ready).first().waitFor({ timeout: 60000 });
  if (user && config.login) await config.login(page, user);
}

export async function settle(page, ms = 2200) {
  await page.waitForTimeout(ms);
  await page.waitForLoadState("networkidle").catch(() => {});
}

export async function mainText(page) {
  return page.locator(config.main).first().innerText().catch(() => "");
}
