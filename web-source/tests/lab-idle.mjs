// An idle 3D Lab must not keep redrawing. The key-glow pulse used to redraw
// the whole scene every frame for as long as a note was selected; on software
// GL (the CI emulator, some low-end phones) one frame costs ~200 ms, so the
// page stayed saturated, taps took seconds and the Android emulator stopped
// responding. The pulse now runs for a few seconds after the lit keys change
// and the 3D canvas draws at most at 1.5x pixel density.
// Run `npm run preview:standalone` first.
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchChromium } from "./browser.mjs";
import { servePreview } from "./preview-server.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const preview = await servePreview(path.resolve(HERE, "../preview-dist/index.html"));
const browser = await launchChromium();
try {
  const context = await browser.newContext({ viewport: { width: 411, height: 731 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.addInitScript(() => {
    localStorage.setItem("bocal-onboarding-v2", "complete");
    localStorage.setItem("bocal-instrument", "alto-sax");
  });
  await page.goto(preview.url);
  await page.locator(".app-shell").waitFor();
  await page.locator('.mobile-nav button[aria-keyshortcuts="2"]').click();
  await page.locator(".mobile-dock canvas, .sax-lab-view canvas, canvas").first().waitFor({ timeout: 30000 });
  // Let the model load and the pulse run out.
  await page.waitForTimeout(9000);
  const busy = await page.evaluate(() => new Promise((resolve) => {
    let total = 0;
    const observer = new PerformanceObserver((list) => { for (const entry of list.getEntries()) total += entry.duration; });
    observer.observe({ type: "longtask" });
    setTimeout(() => { observer.disconnect(); resolve(Math.round(total)); }, 4000);
  }));
  assert.ok(busy < 600, `an idle Lab kept the main thread busy for ${busy} ms of 4000 ms`);
  const pixelRatio = await page.evaluate(() => {
    const canvas = [...document.querySelectorAll("canvas")].find((c) => c.getContext && c.width > 300);
    return canvas ? canvas.width / canvas.getBoundingClientRect().width : null;
  });
  assert.ok(pixelRatio !== null && pixelRatio <= 1.51, `the 3D canvas draws at ${pixelRatio}x, above the 1.5x cap`);
  const t0 = Date.now();
  await page.locator('.mobile-nav button[aria-keyshortcuts="1"]').click();
  const tap = Date.now() - t0;
  assert.ok(tap < 2000, `leaving an idle Lab took ${tap} ms`);
  console.log(`lab idle: ${busy} ms busy over 4 s, canvas ${pixelRatio.toFixed(2)}x, next tap ${tap} ms`);
  await context.close();
} finally {
  await browser.close();
  await preview.close?.();
}
