import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

// The Worker bundle imports Cloudflare's own `cloudflare:workers` module for
// optional tracing. Node has no such module, so stand in for it the way
// vinext's own Node runners do: present, with tracing switched off.
register(`data:text/javascript,${encodeURIComponent(`
  export async function resolve(specifier, context, nextResolve) {
    if (specifier === "cloudflare:workers") return { shortCircuit: true, url: "data:text/javascript,export const tracing = undefined;" };
    return nextResolve(specifier, context);
  }
`)}`);

test("renders Bocal metadata without the temporary preview marker", async () => {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  const response = await worker.fetch(
    new Request("http://localhost/", {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );

  assert.equal(response.status, 200);
  assert.match(
    response.headers.get("content-type") ?? "",
    /^text\/html\b/i,
  );
  const html = await response.text();
  assert.match(html, /<title>Bocal — The clearer way to practise<\/title>/i);
  assert.match(html, /<meta(?=[^>]*\bname=["']description["'])(?=[^>]*woodwind players)[^>]*>/i);
  assert.doesNotMatch(html, /codex-preview/i);
});
