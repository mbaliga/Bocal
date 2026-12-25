#!/usr/bin/env node
// Finishes the hosted static build after `vite build --config
// vite.site.config.ts`: copies the images, 3D models, icons and manifest,
// moves the page's inline scripts into files (the content security policy
// allows no inline script), and writes the offline service worker with the
// exact list of files in this release. Fails if anything would load from
// another site or a listed file is missing. HOSTING.md says what to upload.
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "site-dist");
const site = path.join(root, "site");

export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  // React sets style attributes; nothing loads a stylesheet from elsewhere.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  // blob: is how the 3D loader reads the textures inside a model file.
  "connect-src 'self' blob: data:",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join("; ");

for (const [dir, keep] of [["images", /\.(webp|png|jpe?g|svg)$/i], ["models", /\.glb$/i]]) {
  mkdirSync(path.join(out, dir), { recursive: true });
  for (const name of readdirSync(path.join(root, "public", dir))) {
    if (keep.test(name)) cpSync(path.join(root, "public", dir, name), path.join(out, dir, name));
  }
}
for (const name of ["favicon.png", "favicon.svg"]) cpSync(path.join(root, "public", name), path.join(out, name));
for (const name of ["manifest.webmanifest", "register-sw.js", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png"]) {
  cpSync(path.join(site, name), path.join(out, name));
}

// index.html: real title and description, manifest, icons, no inline script.
let html = readFileSync(path.join(out, "index.html"), "utf8");
const inline = [];
html = html.replace(/<!--[\s\S]*?-->\s*/g, "").replace(/<script>([\s\S]*?)<\/script>\s*/g, (_all, code) => { inline.push(code.trim()); return ""; });
if (inline.length === 0) throw new Error("build-site: expected the page's compatibility scripts");
writeFileSync(path.join(out, "compat.js"), `${inline.join("\n")}\n`);
const head = `<meta http-equiv="Content-Security-Policy" content="${CSP}" />
    <meta name="bocal-build" content="site" />
    <title>Bocal — The clearer way to practise</title>
    <meta name="description" content="A private tuner and practice room for woodwinds, harmonica, guitar and voice. No account, works offline, nothing you play is uploaded." />
    <link rel="manifest" href="./manifest.webmanifest" />
    <link rel="icon" href="./favicon.svg" type="image/svg+xml" />
    <link rel="icon" href="./favicon.png" type="image/png" sizes="64x64" />
    <link rel="apple-touch-icon" href="./apple-touch-icon.png" />
    <script src="./compat.js"></script>
    <script defer src="./register-sw.js"></script>`;
if (!/<title>[^<]*<\/title>/.test(html)) throw new Error("build-site: no <title> to replace");
html = html.replace(/<title>[^<]*<\/title>/, () => head);
if (/<script(?![^>]*\bsrc=)[^>]*>/.test(html)) throw new Error("build-site: an inline script is left; the content security policy would block it");
writeFileSync(path.join(out, "index.html"), html);

writeFileSync(path.join(out, "_headers"), readFileSync(path.join(site, "_headers"), "utf8").replace("__BOCAL_CSP__", CSP));

function walk(dir, prefix = "") {
  return readdirSync(dir).sort().flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full, `${prefix}${name}/`) : [`${prefix}${name}`];
  });
}
const files = walk(out).filter((name) => name !== "_headers" && name !== "sw.js");

// Nothing may be fetched from another site: no remote URL in a loading position.
for (const name of files.filter((file) => /\.(html|css|js)$/.test(file))) {
  const text = readFileSync(path.join(out, name), "utf8");
  const remote = text.match(/(?:url\(\s*["']?|@import\s+["']|<(?:script|img|iframe|link)[^>]+(?:src|href)=["']|import\(\s*["']|fetch\(\s*["'`])https?:\/\/[^"')\s]+/i);
  if (remote) throw new Error(`build-site: ${name} would load ${remote[0]}`);
  const absolute = text.match(/["'`(]\/(?:images|models)\/[^"'`)\s]*/);
  if (absolute) throw new Error(`build-site: ${name} still names ${absolute[0]} by absolute path`);
}

const hash = createHash("sha256");
for (const name of files) hash.update(name).update(readFileSync(path.join(out, name)));
// "./" is the page itself; index.html is the same bytes and hosts often redirect it.
const precache = ["./", ...files.filter((name) => name !== "index.html").map((name) => `./${name}`)];
const worker = readFileSync(path.join(site, "sw.js"), "utf8")
  .replace("__BOCAL_VERSION__", hash.digest("hex").slice(0, 16))
  .replace('["__BOCAL_FILES__"]', JSON.stringify(precache, null, 2));
if (worker.includes("__BOCAL_")) throw new Error("build-site: the service worker template was not filled in");
writeFileSync(path.join(out, "sw.js"), worker);

const bytes = walk(out).reduce((sum, name) => sum + statSync(path.join(out, name)).size, 0);
console.log(`build-site: ${walk(out).length} files, ${(bytes / 1048576).toFixed(1)} MB in site-dist/`);
