// The built Worker imports Cloudflare's own `cloudflare:workers` module for
// optional tracing. Node has no such module, so importing the bundle to check
// it would fail there. Stand in for it the way vinext's own Node runners do:
// present, with tracing switched off. Load with `node --import`, or import it.
import { register } from "node:module";

register(`data:text/javascript,${encodeURIComponent(`
  export async function resolve(specifier, context, nextResolve) {
    if (specifier === "cloudflare:workers") return { shortCircuit: true, url: "data:text/javascript,export const tracing = undefined;" };
    return nextResolve(specifier, context);
  }
`)}`);
