// Captures the pack page's screenshots (1440x900 JPEG) from the sample build into docs/images.
//   node capture-screenshots.mjs                    all shots in pack.config.mjs
//   ONLY=dashboard,agent node capture-screenshots.mjs
//   OUT=/tmp/shots node capture-screenshots.mjs     somewhere else than ../docs/images
import { mkdirSync } from "node:fs";
import path from "node:path";
import { boot, config, launch, newPage, settle } from "./lib.mjs";

const OUT = path.resolve(process.env.OUT ?? path.join(import.meta.dirname, "../docs/images"));
const ONLY = process.env.ONLY?.split(",");
mkdirSync(OUT, { recursive: true });

const browser = await launch();
for (const shot of config.shots.filter((s) => !ONLY || ONLY.includes(s.name))) {
  const { page, errors } = await newPage(browser);
  await boot(page, shot.login);
  await settle(page, shot.login ? 2000 : 800);
  if (shot.open) {
    if ((await config.open(page, shot.open)) === false) throw new Error(`${shot.name}: no "${shot.open}" in the navigation`);
    await settle(page);
  }
  if (shot.run) {
    await shot.run(page);
    await page.waitForTimeout(700);
  }
  // Park the mouse in a corner so no hover state shows.
  await page.mouse.move(1435, 5);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, `${shot.name}.jpg`), type: "jpeg", quality: 84 });
  console.log(`saved ${shot.name}.jpg${errors.length ? `  (${errors.length} errors: ${errors[0]})` : ""}`);
  await page.close();
}
await browser.close();
console.log(`screenshots in ${OUT}: read them before using them`);
