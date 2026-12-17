// Serves a GitHub Pages publishing folder (docs/) the way github.io serves a project site, so a pack
// can be checked before it is pushed:
//   - /<repo>/... maps to <docs>/...; a directory answers with its index.html (/dir -> 301 /dir/),
//     and /page answers with page.html when only that exists
//   - a missing path answers with <docs>/404.html and status 404, as Pages does. Pages only ever
//     uses the 404.html at the root of the site: one in a subfolder (docs/try/404.html) is ignored
//   node serve-pages.mjs <docs-dir> <repo-name> [port]
//   e.g. node serve-pages.mjs ../docs sfguide-<name> 4390
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";

const [docs, repo, port = "4390"] = process.argv.slice(2);
if (!docs || !repo) {
  console.error("usage: node serve-pages.mjs <docs-dir> <repo-name> [port]");
  process.exit(1);
}
const ROOT = path.resolve(docs);
const BASE = `/${repo}`;
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".txt": "text/plain; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2",
  ".wasm": "application/wasm", ".tgz": "application/gzip", ".gz": "application/gzip", ".pdf": "application/pdf",
  ".mp4": "video/mp4", ".wav": "audio/wav",
};
const isFile = (f) => existsSync(f) && statSync(f).isFile();

function send(res, file, status = 200) {
  res.writeHead(status, {
    "content-type": TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream",
    "content-length": statSync(file).size,
    "cache-control": "no-store",
  });
  createReadStream(file).pipe(res);
}

createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  const p = decodeURIComponent(url.pathname);
  if (p === "/") {
    res.writeHead(302, { location: `${BASE}/` });
    return res.end();
  }
  if (p === BASE || p.startsWith(`${BASE}/`)) {
    const file = path.join(ROOT, p.slice(BASE.length) || "/");
    if (file === ROOT || file.startsWith(ROOT + path.sep)) {
      if (existsSync(file) && statSync(file).isDirectory()) {
        if (!p.endsWith("/")) {
          res.writeHead(301, { location: `${p}/${url.search}` });
          return res.end();
        }
        if (isFile(path.join(file, "index.html"))) return send(res, path.join(file, "index.html"));
      } else if (isFile(file)) {
        return send(res, file);
      } else if (isFile(`${file}.html`)) {
        return send(res, `${file}.html`);
      }
    }
  }
  if (isFile(path.join(ROOT, "404.html"))) return send(res, path.join(ROOT, "404.html"), 404);
  res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
  res.end("404: GitHub Pages would show its default \"Page not found\" page here");
}).listen(Number(port), () => console.log(`http://localhost:${port}${BASE}/  (docs: ${ROOT})`));
