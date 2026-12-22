/**
 * True in the copies players get: the Android app and the hosted site
 * (build-site.mjs marks its page). The working preview and the dev server show
 * project material too: the planned instrument families, model candidates, the
 * handoff file and release status. Call it in the browser only.
 */
export function isPlayerBuild(): boolean {
  return Boolean(window.bocalHost) || document.querySelector('meta[name="bocal-build"][content="site"]') !== null;
}
