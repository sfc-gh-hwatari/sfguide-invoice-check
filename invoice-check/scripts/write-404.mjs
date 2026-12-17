// Writes <docs>/404.html for a pack published from docs/ on GitHub Pages. Pages answers every
// missing path with the 404.html at the root of the site and never uses one in a subfolder, so
// this file decides what a reload or a shared link on a sample screen shows.
//   node write-404.mjs <docs-dir> <repo-name> --app   # sample whose router reads the URL (one page)
//   node write-404.mjs <docs-dir> <repo-name>         # sample with one HTML per screen, or no URL routing
// --app: 404.html is the sample app itself (docs/try/index.html), whose router opens the screen of
//        the URL; paths outside try/ go to the pack page.
// otherwise: paths under try/ go to try/, others to the pack page.
// Copy this file into the pack (e.g. app/scripts/) and call it at the end of build-try.mjs.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const [docsArg, repo] = args.filter((a) => !a.startsWith("--"));
if (!docsArg || !repo) {
  console.error("usage: node write-404.mjs <docs-dir> <repo-name> [--app]");
  process.exit(1);
}
const DOCS = path.resolve(docsArg);
const SITE = `/${repo}/`;
const TRY = `${SITE}try/`;
const json = JSON.stringify;

let html;
if (args.includes("--app")) {
  const app = readFileSync(path.join(DOCS, "try/index.html"), "utf8");
  const head = app.match(/<head[^>]*>/i);
  if (!head) throw new Error("docs/try/index.html has no <head>");
  const guard = `<script>if(location.pathname.indexOf(${json(TRY)})!==0)location.replace(${json(SITE)})</script>`;
  html = app.replace(head[0], head[0] + guard);
} else {
  html = `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>ページが見つかりません</title>
<meta name="robots" content="noindex">
<script>location.replace(location.pathname.indexOf(${json(TRY)})===0?${json(TRY)}:${json(SITE)})</script></head>
<body style="font-family:sans-serif;padding:40px"><p>ページが見つかりません。<a href="${SITE}">説明ページへ</a></p></body></html>
`;
}
writeFileSync(path.join(DOCS, "404.html"), html);
console.log(`${path.join(DOCS, "404.html")} is ready (${args.includes("--app") ? "sample app" : "redirect"})`);
