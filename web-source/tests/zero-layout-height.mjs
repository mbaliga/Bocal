// Real-browser regression for the Android phone bug of December 2026: the
// shell's WebView ran with a forced layout height of 0 (a WRAP_CONTENT
// WebView inside Compose's AndroidView), so vh/dvh and media-query heights
// read 0 while the screen was full size. A portrait phone then matched the
// short-landscape rules: the arc dock collapsed to a 0x0 box with one pill
// at the left edge, and onboarding shrank to its header strip mid-screen.
// The shell now sets MATCH_PARENT; this test keeps the web layout safe even
// if the height ever reads 0 again. Chromium's real switch is used, not a
// CSS rewrite. Run `npm run preview:standalone` first.
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const here = path.dirname(fileURLToPath(import.meta.url));
const url = `file://${path.resolve(here, "../preview-dist/index.html")}`;
const failures = [];
let checks = 0;

async function launch() {
  const args = ["--blink-settings=forceZeroLayoutHeight=true"];
  try {
    return await chromium.launch({ args });
  } catch {
    return await chromium.launch({ args, executablePath: "/opt/pw-browsers/chromium" });
  }
}

const rect = (page, selector) => page.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height, bottom: r.bottom, right: r.right };
}, selector);

const browser = await launch();
try {
  for (const [width, height] of [[405, 896], [412, 915], [360, 740], [740, 360], [915, 412]]) {
    const label = `${width}x${height}`;
    const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
    const page = await context.newPage();
    await page.goto(url);
    await page.locator(".app-shell").waitFor();
    await page.waitForTimeout(600);

    // The bug's precondition must hold, or this test proves nothing.
    const zeroHeight = await page.evaluate(() => matchMedia("(max-height: 0px)").matches);
    assert.ok(zeroHeight, `${label}: Chromium did not apply forceZeroLayoutHeight; the test cannot reproduce the bug`);

    // Onboarding (first run): the guide fills the screen and its gallery is visible.
    const guide = await rect(page, ".onboarding-guide");
    const gallery = await rect(page, ".onboarding-gallery");
    if (!guide || guide.height < height * 0.8) failures.push(`${label} onboarding: guide collapsed ${JSON.stringify(guide)}`);
    if (!gallery || gallery.height < Math.min(200, height * 0.25)) failures.push(`${label} onboarding: gallery hidden ${JSON.stringify(gallery)}`);
    checks++;

    // Dock (after onboarding): a full-width bar at the bottom, every seat on screen.
    await page.evaluate(() => localStorage.setItem("bocal-onboarding-v2", "complete"));
    await page.reload();
    await page.locator(".app-shell").waitFor();
    await page.waitForTimeout(600);
    const dock = await rect(page, ".mobile-dock");
    const wide = width > 680;
    // Phones: a full-width bar at the bottom. Wide screens: the side bar.
    if (!wide && (!dock || dock.width < width * 0.75 || dock.bottom < height * 0.85)) failures.push(`${label} dock: collapsed or misplaced ${JSON.stringify(dock)}`);
    const seats = await page.evaluate(() => [...document.querySelectorAll(".mobile-nav button")].map((b) => {
      const r = b.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    }));
    assert.equal(seats.length, 5, `${label}: expected 5 nav seats`);
    for (const [i, s] of seats.entries()) {
      if (s.x < 0 || s.x + s.width > width || s.y < 0 || s.y + s.height > height || (!wide && s.y < height * 0.6) || s.width < 30) failures.push(`${label} dock seat ${i + 1} off-screen or tiny ${JSON.stringify(s)}`);
    }
    checks++;
    await context.close();
  }
} finally {
  await browser.close();
}

assert.deepEqual(failures, [], "zero layout height failures");
console.log(`zero layout height: ${checks} checks passed (dock and onboarding survive a 0 px viewport height).`);
