// Real-browser regression for the phone dock and the instrument picker:
//  (1) every tab button sits on the arc dock, inside the dock box,
//  (2) the instrument picker never opens as a blank sheet,
//  (3) at common phone widths every part of the dock stays at least 6 px
//      inside the screen, and page content scrolls clear of the dock.
// Run `npm run preview:standalone` first. Screenshots go to $SCREENSHOT_DIR
// (default qa/reports/browser-matrix).
import assert from "node:assert/strict";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchChromium } from "./browser.mjs";
import { servePreview } from "./preview-server.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const html = path.resolve(HERE, "../preview-dist/index.html");
assert.ok(existsSync(html), "Build preview:standalone before browser tests.");
const shots = process.env.SCREENSHOT_DIR || path.resolve(HERE, "../../qa/reports/browser-matrix");
mkdirSync(shots, { recursive: true });
const preview = await servePreview(html);
const browser = await launchChromium();
const failures = [];
let checks = 0;

// Opening the Lab loads and compiles the 3D model, which keeps the main
// thread busy for a few seconds (much longer on a slow CI runner or software
// GL). A person waits for the model before moving on; so does this test, so a
// following tap is not measured against a page still busy loading.
async function settleAfterLab(page) {
  await page.evaluate(() => new Promise((resolve) => {
    let quietSince = performance.now();
    const deadline = quietSince + 20000;
    let observer;
    try {
      observer = new PerformanceObserver((list) => { if (list.getEntries().length) quietSince = performance.now(); });
      observer.observe({ type: "longtask" });
    } catch { /* No Long Tasks API: fall back to a fixed wait below. */ }
    const tick = () => {
      const now = performance.now();
      if (now - quietSince >= 800 || now >= deadline) { observer?.disconnect(); resolve(); return; }
      setTimeout(tick, 100);
    };
    setTimeout(tick, observer ? 100 : 3000);
  }));
}

// Dock units (arc-dock-geometry.ts): the drawing's horizontal extent. The tab
// bar's round caps reach x 8..412 of the 420-unit stage, the floating
// button's circle ends at x 406.
const DRAWN = { left: 8, right: 412 };

try {
  for (const theme of ["dark", "light"]) for (const instrumentId of ["alto-sax", "vocal"]) {
    const label = `${instrumentId}-${theme}`;
    const context = await browser.newContext({ viewport: { width: 412, height: 915 } });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const errs = [];
    page.on("pageerror", (e) => errs.push(String(e)));
    try {
      await page.addInitScript(({ theme, instrumentId }) => {
        localStorage.setItem("bocal-onboarding-v2", "complete");
        localStorage.setItem("bocal-theme", theme);
        localStorage.setItem("bocal-instrument", instrumentId);
      }, { theme, instrumentId });
      await page.goto(preview.url);
      await page.locator(".app-shell").waitFor();
      await page.waitForTimeout(300);
      for (let digit = 1; digit <= 5; digit++) {
        await page.locator(`.mobile-nav button[aria-keyshortcuts="${digit}"]`).click();
        if (digit === 2) await settleAfterLab(page);
        await page.waitForTimeout(digit === 2 ? 500 : 200);
        const geo = await page.evaluate(() => {
          const dock = document.querySelector(".mobile-dock").getBoundingClientRect();
          const buttons = [...document.querySelectorAll(".mobile-nav button")].map((b) => b.getBoundingClientRect());
          const art = document.querySelector(".arc-dock-art").getBoundingClientRect();
          return { dock: dock.toJSON(), art: art.toJSON(), buttons: buttons.map((r) => r.toJSON()) };
        });
        assert.equal(geo.buttons.length, 5, `${label} ws${digit}: expected 5 .mobile-nav buttons, got ${geo.buttons.length}`);
        assert.ok(geo.dock.width > 200 && geo.dock.height > 40, `${label} ws${digit}: the dock has a real size (${JSON.stringify(geo.dock)})`);
        assert.ok(Math.abs(geo.art.width - geo.dock.width) < 1 && Math.abs(geo.art.height - geo.dock.height) < 1, `${label} ws${digit}: the drawing fills the dock`);
        for (const [i, r] of geo.buttons.entries()) {
          assert.ok(r.width >= 44 && r.height >= 44, `${label} ws${digit}: nav button ${i + 1} is at least 44 px (${r.width}x${r.height})`);
          // Rotated buttons: their bounding box may overhang the dock top a little.
          assert.ok(r.left >= geo.dock.left && r.right <= geo.dock.right && r.top >= geo.dock.top - 8 && r.bottom <= geo.dock.bottom,
            `${label} ws${digit}: nav button ${i + 1} is outside .mobile-dock (${JSON.stringify(r)} vs ${JSON.stringify(geo.dock)})`);
        }
        // The tab bar is one SVG band with an indicator and five icons.
        assert.equal(await page.locator(".arc-dock-art .arc-tab-band").count(), 1, `${label} ws${digit}: tab band`);
        assert.equal(await page.locator(".arc-dock-art .arc-tab-icon").count(), 5, `${label} ws${digit}: five tab icons`);
        assert.equal(await page.locator('.arc-dock-art .arc-tab-icon[data-on="1"]').count(), 1, `${label} ws${digit}: one icon reads as active`);
        // The landscape arc stays in the markup for phone landscape.
        assert.equal(await page.locator(".mobile-nav .arc-shape > path").count(), 4, `${label} ws${digit}: landscape arc path count`);
        checks++;
        if (digit === 5) await page.screenshot({ path: path.join(shots, `nav-practice-${label}.png`) });
      }
      await page.getByRole("button", { name: "Choose instrument", exact: true }).click();
      await page.locator(".experience-overlay").waitFor();
      await page.waitForTimeout(300);
      const gallery = await page.evaluate(() => ({
        sections: [...document.querySelectorAll(".experience-overlay .instrument-gallery-section")].map((s) => ({ title: s.querySelector(".instrument-gallery-heading")?.textContent ?? "", h: s.getBoundingClientRect().height })),
        cards: [...document.querySelectorAll(".experience-overlay .instrument-panel")].map((c) => c.getBoundingClientRect().height),
      }));
      const titles = gallery.sections.map((s) => s.title).join("|");
      assert.match(titles, /Woodwinds/, `${label}: Woodwinds section missing (${titles})`);
      assert.match(titles, /Strings/, `${label}: Strings section missing (${titles})`);
      assert.ok(gallery.sections.every((s) => s.h > 0), `${label}: a gallery section has zero height`);
      assert.ok(gallery.cards.length >= 10 && gallery.cards.every((h) => h > 0), `${label}: gallery cards missing or zero-height (${gallery.cards.length})`);
      await page.screenshot({ path: path.join(shots, `picker-${label}.png`) });
      assert.deepEqual(errs, [], `${label}: page errors`);
      checks++;
      console.log(`PASS ${label}`);
    } catch (e) {
      failures.push(`${label}: ${e.message}`);
      await page.screenshot({ path: path.join(shots, `nav-picker-${label}-failure.png`) }).catch(() => undefined);
    } finally { await context.close(); }
  }

  // Dock edges at common phone widths (portrait). Every painted part of the
  // dock, every tab, segment and the floating button stay at least EDGE px
  // inside the viewport. The page's bottom padding equals the dock height,
  // and after scrolling to the end the last content ends above the dock.
  const EDGE = 6;
  for (const width of [360, 393, 412, 430]) for (const theme of ["dark", "light"]) {
    const label = `edges-${width}-${theme}`;
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    try {
      await page.addInitScript(({ theme }) => {
        localStorage.setItem("bocal-onboarding-v2", "complete");
        localStorage.setItem("bocal-theme", theme);
        localStorage.setItem("bocal-instrument", "alto-sax");
      }, { theme });
      await page.goto(preview.url);
      await page.locator(".app-shell").waitFor();
      // No settings circle, lock badge or instrument circle in the dock: the header has those.
      assert.equal(await page.locator(".mobile-dock").getByRole("button", { name: /settings|instrument|local/i }).count(), 0, `${label}: no extra circles in the dock`);
      for (let digit = 1; digit <= 5; digit++) {
        await page.locator(`.mobile-nav button[aria-keyshortcuts="${digit}"]`).click();
        if (digit === 2) await settleAfterLab(page);
        await page.waitForTimeout(digit === 2 ? 500 : 300);
        const geo = await page.evaluate(async (drawn) => {
          const box = (el) => el.getBoundingClientRect().toJSON();
          const dockEl = document.querySelector(".mobile-dock");
          const dock = box(dockEl);
          const scale = dock.width / 420;
          const out = {
            vw: document.documentElement.clientWidth,
            vh: innerHeight,
            dock,
            drawn: { left: dock.left + drawn.left * scale, right: dock.left + drawn.right * scale },
            seats: [...document.querySelectorAll(".mobile-nav button, .arc-seg button, .arc-fab")].map(box),
            padding: parseFloat(getComputedStyle(document.querySelector(".app-shell")).paddingBottom),
          };
          const scroller = document.scrollingElement;
          scroller.scrollTop = scroller.scrollHeight;
          await new Promise((resolve) => setTimeout(resolve, 150));
          const dockTop = dockEl.getBoundingClientRect().top;
          let lastBottom = -Infinity;
          let last = "";
          for (const el of document.querySelectorAll("main *")) {
            if (el.closest("svg") && el.tagName.toLowerCase() !== "svg") continue;
            if (el.children.length && !/^(button|input|select|textarea|canvas|svg|p|h1|h2|h3|label|a)$/i.test(el.tagName)) continue;
            const style = getComputedStyle(el);
            if (style.visibility === "hidden" || style.position === "fixed") continue;
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) continue;
            if (r.bottom > lastBottom) { lastBottom = r.bottom; last = `${el.tagName}.${typeof el.className === "string" ? el.className : ""}`; }
          }
          out.clearance = { dockTop, lastBottom, last };
          scroller.scrollTop = 0;
          return out;
        }, DRAWN);
        const inside = (r, what) => assert.ok(r.left >= EDGE && r.right <= geo.vw - EDGE,
          `${label} ws${digit}: ${what} is within ${EDGE}px of the screen edge (left ${r.left.toFixed(1)}, right ${r.right.toFixed(1)}, viewport ${geo.vw})`);
        assert.ok(Math.abs(geo.dock.width - geo.vw) < 1 && Math.abs(geo.dock.bottom - geo.vh) < 1, `${label} ws${digit}: the dock spans the screen width at the bottom`);
        inside(geo.drawn, "the drawn dock");
        geo.seats.forEach((r, i) => {
          inside(r, `dock button ${i + 1}`);
          assert.ok(r.bottom <= geo.vh, `${label} ws${digit}: dock button ${i + 1} is below the screen`);
        });
        assert.ok(Math.abs(geo.padding - geo.dock.height) < 1, `${label} ws${digit}: page bottom padding ${geo.padding} equals the dock height ${geo.dock.height}`);
        assert.ok(geo.clearance.lastBottom <= geo.clearance.dockTop,
          `${label} ws${digit}: last content (${geo.clearance.last}) ends at ${geo.clearance.lastBottom.toFixed(1)}, under the dock top ${geo.clearance.dockTop.toFixed(1)}`);
        checks++;
      }
      await page.screenshot({ path: path.join(shots, `dock-${label}.png`) });
      console.log(`PASS ${label}`);
    } catch (e) {
      failures.push(`${label}: ${e.message}`);
      await page.screenshot({ path: path.join(shots, `dock-${label}-failure.png`) }).catch(() => undefined);
    } finally { await context.close(); }
  }
} finally { await browser.close(); await preview.close(); }
assert.deepEqual(failures, [], "nav/picker geometry failures");
console.log(`${checks} nav/picker geometry checks passed.`);
