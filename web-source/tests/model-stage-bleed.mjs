// Real-browser check that the sax and oboe 3D stages are not framed on a
// phone: the stage runs edge to edge on a 412 px screen, has no border, no
// rounded corners and no boxed background, is about 70% of the screen tall
// (with a px floor when vh reads 0), keeps its overlays apart, sizes the
// WebGL canvas to the element, and on touch lets a vertical swipe scroll the
// page while a sideways swipe still turns the model.
// Run `npm run preview:standalone` first.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchChromium } from "./browser.mjs";
import { servePreview } from "./preview-server.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const html = path.resolve(HERE, "../preview-dist/index.html");
assert.ok(existsSync(html), "Build preview:standalone before browser tests.");
const preview = await servePreview(html);
const failures = [];
let checks = 0;

const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

async function openLab(browser, { instrumentId, theme, width, height }) {
  const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.addInitScript(({ instrumentId, theme }) => {
    localStorage.setItem("bocal-onboarding-v2", "complete");
    localStorage.setItem("bocal-theme", theme);
    localStorage.setItem("bocal-instrument", instrumentId);
  }, { instrumentId, theme });
  await page.goto(preview.url);
  await page.locator(".app-shell").waitFor();
  await page.locator('.mobile-nav button[aria-keyshortcuts="2"]').click();
  await page.locator(".model-stage canvas").waitFor();
  await page.waitForTimeout(1200);
  return { context, page };
}

const measure = (page) => page.evaluate(() => {
  const stage = document.querySelector(".model-stage");
  const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
  const cs = getComputedStyle(stage);
  const before = getComputedStyle(stage, "::before");
  const canvas = stage.querySelector("canvas");
  const overlays = [...stage.children]
    .filter((el) => !el.classList.contains("imported-instrument-canvas") && getComputedStyle(el).display !== "none")
    .map((el) => ({ name: el.className, ...box(el) }));
  return {
    stage: box(stage),
    border: [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth],
    radius: cs.borderTopLeftRadius,
    background: cs.backgroundImage,
    backgroundColor: cs.backgroundColor,
    mask: before.webkitMaskImage || before.maskImage,
    canvas: { css: box(canvas), buffer: [canvas.width, canvas.height], dpr: devicePixelRatio },
    overlays,
    touchAction: getComputedStyle(stage.querySelector(".imported-instrument-canvas")).touchAction,
    scrollWidth: document.documentElement.scrollWidth,
  };
});

async function swipe(page, from, to) {
  const cdp = await page.context().newCDPSession(page);
  const steps = 12;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: from.x, y: from.y }] });
  for (let i = 1; i <= steps; i++) {
    const x = from.x + ((to.x - from.x) * i) / steps;
    const y = from.y + ((to.y - from.y) * i) / steps;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] });
    await page.waitForTimeout(16);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(500);
}

const browser = await launchChromium();
try {
  for (const instrumentId of ["alto-sax", "oboe"]) for (const theme of ["dark", "light"]) {
    const width = 412, height = 915;
    const label = `${instrumentId}-${theme}-${width}x${height}`;
    const { context, page } = await openLab(browser, { instrumentId, theme, width, height });
    try {
      await page.locator(".model-stage").scrollIntoViewIfNeeded();
      const m = await measure(page);
      assert.ok(Math.abs(m.stage.x) <= 0.5, `${label}: stage starts at x=${m.stage.x}, not the screen edge`);
      assert.ok(Math.abs(m.stage.width - width) <= 0.5, `${label}: stage is ${m.stage.width}px wide, not ${width}`);
      assert.ok(m.scrollWidth <= width, `${label}: the stage causes horizontal scroll (${m.scrollWidth})`);
      assert.deepEqual(m.border, ["0px", "0px", "0px", "0px"], `${label}: stage has a border`);
      assert.equal(m.radius, "0px", `${label}: stage has rounded corners`);
      assert.equal(m.background, "none", `${label}: stage paints a boxed background`);
      assert.equal(m.backgroundColor, "rgba(0, 0, 0, 0)", `${label}: stage paints a boxed background colour`);
      assert.match(m.mask, /gradient/, `${label}: the backdrop must fade out at its edges`);
      assert.ok(m.stage.height >= height * 0.65 && m.stage.height <= height * 0.8, `${label}: stage height ${m.stage.height} is not about 70% of ${height}`);
      // Renderer size equals the element size.
      assert.ok(Math.abs(m.canvas.css.width - m.stage.width) <= 1 && Math.abs(m.canvas.css.height - m.stage.height) <= 1, `${label}: canvas ${JSON.stringify(m.canvas.css)} does not fill the stage`);
      // The renderer draws at the device pixel ratio capped at 1.5x
      // (ImportedInstrumentCanvas: an idle full-bleed Lab must stay cheap).
      const ratio = Math.min(m.canvas.dpr, 1.5);
      assert.equal(m.canvas.buffer[0], Math.round(m.canvas.css.width * ratio), `${label}: drawing buffer width`);
      assert.equal(m.canvas.buffer[1], Math.round(m.canvas.css.height * ratio), `${label}: drawing buffer height`);
      // Overlays inside the stage, apart from each other.
      assert.ok(m.overlays.length >= 2, `${label}: overlays missing`);
      for (const o of m.overlays) {
        assert.ok(o.x >= m.stage.x && o.x + o.width <= m.stage.x + m.stage.width && o.y >= m.stage.y && o.y + o.height <= m.stage.y + m.stage.height, `${label}: ${o.name} leaves the stage`);
      }
      for (let i = 0; i < m.overlays.length; i++) for (let j = i + 1; j < m.overlays.length; j++) {
        assert.ok(!overlap(m.overlays[i], m.overlays[j]), `${label}: ${m.overlays[i].name} overlaps ${m.overlays[j].name}`);
      }
      assert.equal(m.touchAction, "pan-y", `${label}: touch on the model must allow vertical page scroll`);
      checks++;

      if (theme === "dark") {
        // Vertical swipe on the model scrolls the page.
        const cx = m.stage.x + m.stage.width / 2;
        const cy = m.stage.y + m.stage.height / 2;
        const scrollBefore = await page.evaluate(() => (document.scrollingElement || document.documentElement).scrollTop);
        await swipe(page, { x: cx, y: cy + 120 }, { x: cx, y: cy - 120 });
        const scrollAfter = await page.evaluate(() => (document.scrollingElement || document.documentElement).scrollTop);
        assert.ok(scrollAfter > scrollBefore + 40, `${label}: a vertical swipe on the model did not scroll the page (${scrollBefore} -> ${scrollAfter})`);
        // Sideways swipe still turns the model.
        await page.locator(".model-stage").scrollIntoViewIfNeeded();
        await page.waitForTimeout(300);
        const r = (await measure(page)).stage;
        const clip = { x: r.x, y: Math.max(r.y, 0), width: r.width, height: Math.min(r.height, 400) };
        const shotBefore = await page.screenshot({ clip });
        const y = clip.y + clip.height / 2;
        await swipe(page, { x: r.x + 80, y }, { x: r.x + r.width - 80, y });
        await page.waitForTimeout(800);
        const shotAfter = await page.screenshot({ clip });
        assert.ok(!shotBefore.equals(shotAfter), `${label}: a sideways swipe did not turn the model`);
        checks++;
      }
      console.log(`PASS ${label}`);
    } catch (e) {
      failures.push(e.message);
    } finally { await context.close(); }
  }
} finally { await browser.close(); }

// When the WebView reports a layout height of 0, vh reads 0: the stage keeps
// a usable px height instead of collapsing.
const zeroBrowser = await launchChromium({ args: ["--blink-settings=forceZeroLayoutHeight=true"] });
try {
  const label = "alto-sax-zero-layout-height";
  const { context, page } = await openLab(zeroBrowser, { instrumentId: "alto-sax", theme: "dark", width: 412, height: 915 });
  try {
    assert.ok(await page.evaluate(() => matchMedia("(max-height: 0px)").matches), `${label}: forceZeroLayoutHeight not applied`);
    const m = await measure(page);
    assert.ok(m.stage.height >= 440, `${label}: stage collapsed to ${m.stage.height}px`);
    assert.ok(Math.abs(m.stage.width - 412) <= 0.5, `${label}: stage not full width`);
    checks++;
    console.log(`PASS ${label}`);
  } catch (e) {
    failures.push(e.message);
  } finally { await context.close(); }
} finally { await zeroBrowser.close(); await preview.close(); }

assert.deepEqual(failures, [], "model stage failures");
console.log(`${checks} model stage checks passed.`);
