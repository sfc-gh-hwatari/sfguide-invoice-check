// Opens every screen of the sample as every demo user, through the navigation like a person would,
// and reports page errors, console errors, failed requests and error text on screen. Screens with
// little text are listed for a look (they may be empty by mistake, or rightly empty).
// Screenshots of each screen go to OUT (default /tmp/<repo>-smoke).
//   BASE_URL=http://localhost:4390/<repo>/try/ node smoke.mjs     (BASE_URL defaults to pack.config.mjs)
import { mkdirSync } from "node:fs";
import { boot, config, launch, mainText, newPage, settle } from "./lib.mjs";

const OUT = process.env.OUT ?? `/tmp/${config.repo}-smoke`;
mkdirSync(OUT, { recursive: true });

const browser = await launch();
let problems = 0;
const look = [];
for (const user of config.users) {
  const { page, errors } = await newPage(browser);
  await boot(page, user.login);
  const bootErrors = errors.splice(0);
  for (const e of bootErrors) console.log(`${user.id.padEnd(8)} (boot)  ${e}`);
  if (bootErrors.length) problems++;
  for (const [i, label] of user.screens.entries()) {
    const before = errors.length;
    const opened = (await config.open(page, label).catch((e) => (errors.push(`open: ${e.message.split("\n")[0]}`), false))) !== false;
    if (!opened) {
      problems++;
      console.log(`${user.id.padEnd(8)} ${label.padEnd(10, "　")} NO LINK in the navigation (fix pack.config.mjs open() or the label)`);
      continue;
    }
    await settle(page, 2500);
    const text = await mainText(page);
    const bad = text.match(config.errorText)?.[0];
    const file = `${OUT}/${user.id}-${String(i + 1).padStart(2, "0")}.png`;
    await page.screenshot({ path: file });
    if (text.length < (config.minChars ?? 80)) look.push(`${file}  (${label}: ${text.replace(/\s+/g, " ").slice(0, 40)})`);
    const found = errors.slice(before);
    if (bad || found.length) problems++;
    console.log(`${user.id.padEnd(8)} ${label.padEnd(10, "　")} chars=${String(text.length).padStart(5)}${bad ? `  TEXT:"${bad}"` : ""}${found.length ? `  errors=${found.length}` : ""}`);
    for (const e of found.slice(0, 3)) console.log(`           ${e}`);
  }
  await page.close();
}
await browser.close();
if (look.length) console.log(`little text, read these screenshots:\n  ${look.join("\n  ")}`);
console.log(problems ? `${problems} screens with problems (screenshots: ${OUT})` : `all screens clean (screenshots: ${OUT})`);
process.exit(problems ? 1 : 0);
