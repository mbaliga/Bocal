// Serves the hosted static build (site-dist/) from a sub-folder with the exact
// headers it ships in _headers, for the browser tests.
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../site-dist");
assert.ok(existsSync(path.join(dist, "sw.js")), "Run npm run build:site first.");

export const FOLDER = "/bocal/";
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".glb": "model/gltf-binary" };
// The headers for every path, exactly as shipped in _headers.
const shipped = readFileSync(path.join(dist, "_headers"), "utf8").split("\n");
const headers = {};
for (const line of shipped.slice(1)) {
  if (!line.startsWith("  ")) break;
  const at = line.indexOf(":");
  headers[line.slice(0, at).trim()] = line.slice(at + 1).trim();
}
assert.match(headers["Permissions-Policy"], /microphone=\(self\)/);
assert.match(headers["Content-Security-Policy"], /script-src 'self';/);

/** Paths a page asked for that the build does not have. */
export const missing = [];
export async function serveSite() {
  const server = createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, "http://x").pathname);
    const name = pathname === FOLDER ? "index.html" : pathname.slice(FOLDER.length);
    const file = path.join(dist, name);
    if (!pathname.startsWith(FOLDER) || !file.startsWith(dist + path.sep) || !existsSync(file) || !statSync(file).isFile()) {
      missing.push(pathname);
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { ...headers, "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream" });
    response.end(readFileSync(file));
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  return { url: `http://127.0.0.1:${server.address().port}${FOLDER}`, stop: () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }) };
}
