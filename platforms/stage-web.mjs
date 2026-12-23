#!/usr/bin/env node
// Copies the tested static web build (web-source/site-dist, from `npm run
// build:site`) into a folder an app ships: the same files, without the four
// that only make sense on a web server (the offline worker, its loader, the
// install manifest and the hosting headers). An app has every file already, and
// a stored offline copy would keep showing the old version after an update.
//
//   node platforms/stage-web.mjs <site-dist> <destination>
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const [from, to] = process.argv.slice(2);
if (!from || !to) throw new Error("usage: stage-web.mjs <site-dist> <destination>");
if (!existsSync(path.join(from, "index.html"))) throw new Error(`${from} is not the static web build: run npm run build:site first`);

const HOSTING_ONLY = ["sw.js", "register-sw.js", "manifest.webmanifest", "_headers"];
rmSync(to, { recursive: true, force: true });
cpSync(from, to, { recursive: true });
for (const name of HOSTING_ONLY) rmSync(path.join(to, name), { force: true });

const page = path.join(to, "index.html");
const before = readFileSync(page, "utf8");
const after = before
  .replace(/\s*<link rel="manifest"[^>]*>/, "")
  .replace(/\s*<script defer src="\.\/register-sw\.js"><\/script>/, "");
if (/rel="manifest"|\.webmanifest|register-sw/.test(after)) throw new Error("stage-web: the page still names a hosting-only file");
if (!after.includes('name="bocal-build" content="site"')) throw new Error("stage-web: this is not the player build");
if (!after.includes("Content-Security-Policy")) throw new Error("stage-web: the page lost its content security policy");
writeFileSync(page, after);

// Ubuntu 24.04 (Chromium 102) and Ubuntu Touch (87) don't know the dvh unit:
// without a vh line before it the whole declaration is dropped there.
for (const name of readdirSync(path.join(to, "assets")).filter((file) => file.endsWith(".css"))) {
  for (const [, body] of readFileSync(path.join(to, "assets", name), "utf8").matchAll(/\{([^{}]*)\}/g)) {
    const seen = new Set();
    for (const line of body.split(";")) {
      const [property, value = ""] = line.split(/:(.*)/s);
      if (!/\ddvh/.test(value)) seen.add(property.trim());
      else if (!seen.has(property.trim())) throw new Error(`stage-web: ${line.trim()} in ${name} has no vh line before it`);
    }
  }
}

const files = readdirSync(to, { recursive: true }).filter((name) => statSync(path.join(to, name)).isFile());
for (const need of [/^index\.html$/, /^compat\.js$/, /^assets[\\/].+\.js$/, /^models[\\/].+\.glb$/, /^images[\\/].+\.webp$/]) {
  if (!files.some((name) => need.test(name))) throw new Error(`stage-web: nothing matches ${need}`);
}
console.log(`stage-web: ${files.length} files in ${to}`);
