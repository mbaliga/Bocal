// Real-browser test of the phone portrait arc dock (ArcDock.tsx).
//  - Walks every (workspace, instrument) pair: the second level appears on
//    exactly the three decided screens (Tune for a transposing instrument,
//    the saxophone Lab, the chromatic harmonica Lab) and the floating button
//    on Tune only; the page's bottom padding follows the dock height.
//  - Tapping and dragging along either arc switches, the indicator slides on
//    its spring (and jumps under prefers-reduced-motion).
//  - The floating button is the tuner's one start control on a phone; phone
//    landscape and wide screens keep the tuner card's own button.
//  - Icons and labels keep their contrast against their own fill.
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

const INSTRUMENTS = [
  ["soprano-sax", true], ["alto-sax", true], ["tenor-sax", true], ["bari-sax", true],
  ["flute", false], ["clarinet", true], ["oboe", false], ["cor-anglais", true], ["bassoon", false],
  ["diatonic-harmonica", false], ["chromatic-harmonica", false], ["guitar", false], ["vocal", false],
];
const SAXES = ["soprano-sax", "alto-sax", "tenor-sax", "bari-sax"];
const WORKSPACES = ["tune", "sax", "pulse", "analyze", "practice"];
const expectedPair = (mode, id, transposing) => {
  if (mode === "tune" && transposing) return ["Written", "Concert"];
  if (mode === "sax" && SAXES.includes(id)) return ["Learn", "Challenge"];
  if (mode === "sax" && id === "chromatic-harmonica") return ["Slide out", "Slide in"];
  return null;
};
const UNITS = { tabs: 114, button: 140, segments: 152 };

const preview = await servePreview(html);
const browser = await launchChromium();
const failures = [];
let checks = 0;

async function open({ instrumentId = "alto-sax", theme = "dark", viewport = { width: 412, height: 915 }, reducedMotion = "no-preference" } = {}) {
  const context = await browser.newContext({ viewport, reducedMotion });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.addInitScript(({ theme, instrumentId }) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("bocal-onboarding-v2", "complete");
    localStorage.setItem("bocal-theme", theme);
    localStorage.setItem("bocal-instrument", instrumentId);
  }, { theme, instrumentId });
  await page.goto(preview.url);
  await page.locator(".app-shell").waitFor();
  await page.waitForTimeout(300);
  return { context, page, errors };
}
const tab = (page, digit) => page.locator(`.mobile-nav button[aria-keyshortcuts="${digit}"]`);
async function go(page, digit) {
  await tab(page, digit).click();
  await page.waitForFunction((d) => document.querySelector(`.mobile-nav button[aria-keyshortcuts="${d}"]`)?.getAttribute("aria-current") === "page", digit);
}
const indicator = (page, which) => page.evaluate((w) => document.querySelector(`.arc-dock-art .arc-${w}-indicator`)?.getAttribute("d") ?? null, which);

async function step(label, fn) {
  try { await fn(); checks++; console.log(`PASS ${label}`); } catch (e) { failures.push(`${label}: ${e.message}`); }
}

try {
  // 1. Every (workspace, instrument) pair.
  await step("second level and floating button on exactly the decided screens", async () => {
    const { context, page, errors } = await open();
    try {
      for (const [id, transposing] of INSTRUMENTS) {
        await page.evaluate((id) => localStorage.setItem("bocal-instrument", id), id);
        await page.reload();
        await page.locator(".app-shell").waitFor();
        await page.waitForTimeout(150);
        for (const [i, mode] of WORKSPACES.entries()) {
          const where = `${mode} / ${id}`;
          await go(page, i + 1);
          const state = await page.evaluate(() => {
            const seg = document.querySelector(".arc-seg");
            const dock = document.querySelector(".mobile-dock");
            return {
              labels: seg ? [...seg.querySelectorAll("button")].map((b) => b.getAttribute("aria-label")) : null,
              group: seg?.getAttribute("aria-label") ?? null,
              drawnLabels: [...document.querySelectorAll(".arc-dock-art .arc-seg-label")].map((t) => t.textContent),
              segBand: document.querySelectorAll(".arc-dock-art .arc-seg-band").length,
              fab: [...document.querySelectorAll(".mobile-dock .arc-fab")].map((b) => b.getAttribute("aria-label")),
              fabArt: document.querySelectorAll(".arc-dock-art .arc-fab-art").length,
              buttons: document.querySelectorAll(".mobile-dock button").length,
              dockHeight: dock.getBoundingClientRect().height,
              dockWidth: dock.getBoundingClientRect().width,
              padding: parseFloat(getComputedStyle(document.querySelector(".app-shell")).paddingBottom),
            };
          });
          const pair = expectedPair(mode, id, transposing);
          assert.deepEqual(state.labels, pair, `${where}: second level`);
          assert.deepEqual(state.drawnLabels, pair ?? [], `${where}: drawn labels`);
          assert.equal(state.segBand, pair ? 1 : 0, `${where}: segment band`);
          if (pair) assert.ok(state.group, `${where}: the segment group has a name`);
          assert.deepEqual(state.fab, mode === "tune" ? ["Start live tuner"] : [], `${where}: floating button`);
          assert.equal(state.fabArt, mode === "tune" ? 1 : 0, `${where}: floating button drawing`);
          assert.equal(state.buttons, 5 + (pair ? 2 : 0) + (mode === "tune" ? 1 : 0), `${where}: no other buttons in the dock`);
          const units = UNITS[pair ? "segments" : mode === "tune" ? "button" : "tabs"];
          assert.ok(Math.abs(state.dockHeight - (state.dockWidth * units) / 420) < 1, `${where}: dock height ${state.dockHeight}`);
          assert.ok(Math.abs(state.padding - state.dockHeight) < 1, `${where}: page padding ${state.padding} = dock height ${state.dockHeight}`);
        }
      }
      assert.deepEqual(errors, [], "page errors");
    } finally { await context.close(); }
  });

  // 2. Tapping segments and the floating button.
  await step("segments switch the real modes; the floating button is the one start control", async () => {
    const { context, page, errors } = await open({ instrumentId: "alto-sax" });
    try {
      const seat = (name) => page.locator(".arc-seg").getByRole("button", { name, exact: true });
      assert.equal(await seat("Written").getAttribute("aria-pressed"), "true");
      await seat("Concert").click();
      assert.equal(await seat("Concert").getAttribute("aria-pressed"), "true");
      await page.locator(".calibration-toggle").click();
      const readout = page.getByRole("radiogroup", { name: "Readout pitch space" });
      assert.equal(await readout.getByRole("radio", { name: "Concert" }).getAttribute("aria-checked"), "true", "the in-view Readout control follows");
      await readout.getByRole("radio", { name: "Written" }).click();
      assert.equal(await seat("Written").getAttribute("aria-pressed"), "true", "the dock follows the in-view control");
      // One start control, in the dock.
      const starts = page.getByRole("button", { name: "Start live tuner", exact: true });
      assert.equal(await starts.count(), 1, "exactly one Start live tuner button");
      assert.equal(await starts.evaluate((b) => b.classList.contains("arc-fab")), true, "it is the dock's floating button");
      assert.equal(await page.locator(".tuner-card .listen-button-top, .tuner-card .listen-button-main").evaluateAll((els) => els.filter((el) => getComputedStyle(el).display !== "none").length), 0, "the tuner card's own start buttons are gone on a phone");
      const box = await starts.boundingBox();
      assert.ok(box.width >= 44 && box.height >= 44, "the floating button is at least 44 px");
      // Lab: Learn / Challenge, kept over a reload.
      await go(page, 2);
      await page.getByRole("heading", { name: "See exactly which keys to press." }).waitFor();
      await seat("Challenge").click();
      await page.getByText("Build this fingering").first().waitFor();
      // The in-page switch is hidden on phones (lab-clarity.css), where the
      // dock is the one Learn / Challenge control; it still follows the dock.
      await page.locator(".lab-mode-switch button.is-active", { hasText: "Challenge" }).waitFor({ state: "attached" });
      await page.reload();
      await page.locator(".app-shell").waitFor();
      await go(page, 2);
      await page.getByText("Build this fingering").first().waitFor();
      assert.equal(await seat("Challenge").getAttribute("aria-pressed"), "true", "the Lab keeps Challenge after a reload");
      await seat("Learn").click();
      // Chromatic harmonica: Slide out / Slide in.
      await page.evaluate(() => localStorage.setItem("bocal-instrument", "chromatic-harmonica"));
      await page.reload();
      await page.locator(".app-shell").waitFor();
      await go(page, 2);
      assert.equal(await seat("Slide out").getAttribute("aria-pressed"), "true");
      await seat("Slide in").click();
      assert.equal(await seat("Slide in").getAttribute("aria-pressed"), "true");
      assert.deepEqual(errors, [], "page errors");
    } finally { await context.close(); }
  });

  // 3. Dragging along the arcs, and the spring.
  await step("dragging along either arc switches; the indicator slides, or jumps with reduced motion", async () => {
    const { context, page, errors } = await open({ instrumentId: "alto-sax" });
    try {
      const centre = async (locator) => { const b = await locator.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
      const drag = async (from, to) => {
        const [x1, y1] = await centre(from);
        const [x2, y2] = await centre(to);
        await page.mouse.move(x1, y1);
        await page.mouse.down();
        for (let i = 1; i <= 8; i++) await page.mouse.move(x1 + ((x2 - x1) * i) / 8, y1 + ((y2 - y1) * i) / 8);
        await page.mouse.up();
      };
      await drag(tab(page, 1), tab(page, 4));
      await page.waitForFunction(() => document.querySelector('.mobile-nav button[aria-keyshortcuts="4"]')?.getAttribute("aria-current") === "page");
      await go(page, 2);
      const seg = (name) => page.locator(".arc-seg").getByRole("button", { name, exact: true });
      await seg("Learn").waitFor();
      await drag(seg("Learn"), seg("Challenge"));
      await page.waitForFunction(() => document.querySelector('.arc-seg button[aria-label="Challenge"]')?.getAttribute("aria-pressed") === "true");
      await seg("Learn").click();
      // Spring: mid-flight the indicator is between tabs; it settles on the target.
      await go(page, 1);
      await page.waitForTimeout(1200);
      const start = await indicator(page, "tab");
      await tab(page, 5).click();
      await page.waitForTimeout(60);
      const mid = await indicator(page, "tab");
      await page.waitForTimeout(1500);
      const end = await indicator(page, "tab");
      assert.notEqual(mid, start, "the indicator has started moving");
      assert.notEqual(mid, end, "the indicator slides rather than jumps");
      const iconOn = await page.evaluate(() => [...document.querySelectorAll(".arc-dock-art .arc-tab-icon")].map((g) => g.getAttribute("data-on")).join(""));
      assert.equal(iconOn, "00001", "the active icon follows the indicator");
      assert.deepEqual(errors, [], "page errors");
    } finally { await context.close(); }
    const reduced = await open({ instrumentId: "alto-sax", reducedMotion: "reduce" });
    try {
      const before = await indicator(reduced.page, "tab");
      await tab(reduced.page, 5).click();
      const after = await indicator(reduced.page, "tab");
      await reduced.page.waitForTimeout(600);
      assert.notEqual(after, before, "reduced motion: the indicator moved");
      assert.equal(await indicator(reduced.page, "tab"), after, "reduced motion: the indicator jumps straight to the tab");
    } finally { await reduced.context.close(); }
  });

  // 4. Contrast of every icon and label against its own fill.
  for (const theme of ["dark", "light"]) await step(`${theme}: icons and labels keep their contrast`, async () => {
    const { context, page } = await open({ instrumentId: "alto-sax", theme });
    try {
      const colours = await page.evaluate(() => {
        const css = (sel, prop) => getComputedStyle(document.querySelector(sel))[prop];
        const icons = [...document.querySelectorAll(".arc-dock-art .arc-tab-icon")];
        const labels = [...document.querySelectorAll(".arc-dock-art .arc-seg-label textPath")];
        return {
          tabBand: css(".arc-tab-band", "stroke"), tabInd: css(".arc-tab-indicator", "stroke"),
          iconOn: getComputedStyle(icons.find((g) => g.getAttribute("data-on") === "1")).color,
          iconOff: getComputedStyle(icons.find((g) => g.getAttribute("data-on") === "0")).color,
          segBand: css(".arc-seg-band", "stroke"), segInd: css(".arc-seg-indicator", "stroke"),
          labelOn: getComputedStyle(labels.find((t) => t.getAttribute("data-on") === "1")).color,
          labelOff: getComputedStyle(labels.find((t) => t.getAttribute("data-on") === "0")).color,
          weightOn: getComputedStyle(labels.find((t) => t.getAttribute("data-on") === "1")).fontWeight,
          weightOff: getComputedStyle(labels.find((t) => t.getAttribute("data-on") === "0")).fontWeight,
          fab: css(".arc-fab-art circle", "fill"), fabInk: css(".arc-fab-art", "color"),
        };
      });
      const rgb = (c) => c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
      const lum = (c) => { const [r, g, b] = rgb(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
      const need = (what, fg, bg, min) => assert.ok(ratio(fg, bg) >= min, `${what}: ${ratio(fg, bg).toFixed(2)}:1 (${fg} on ${bg}), need ${min}`);
      // Labels are 17.4 px text: 4.5:1. Icons are graphics: 3:1.
      need("active label", colours.labelOn, colours.segInd, 4.5);
      need("other label", colours.labelOff, colours.segBand, 4.5);
      need("inactive icon", colours.iconOff, colours.tabBand, 3);
      need("floating button icon", colours.fabInk, colours.fab, 3);
      assert.equal(colours.weightOn, "600");
      assert.equal(colours.weightOff, "500");
      if (theme === "dark") need("active icon", colours.iconOn, colours.tabInd, 3);
      else {
        // Light keeps the owner's prototype colours exactly: a white icon on
        // the #acabb0 indicator (2.3:1). The active tab is also carried by the
        // indicator itself and by aria-current.
        assert.equal(colours.iconOn, "rgb(255, 255, 255)");
        assert.equal(colours.tabInd, "rgb(172, 171, 176)");
        assert.equal(colours.tabBand, "rgb(250, 250, 251)");
        assert.equal(colours.segBand, "rgb(249, 249, 251)");
        assert.equal(colours.segInd, "rgb(213, 212, 217)");
        assert.equal(colours.fab, "rgb(248, 247, 252)");
      }
    } finally { await context.close(); }
  });

  // 5. Outside phone portrait the card keeps its own start button.
  for (const viewport of [{ width: 915, height: 412 }, { width: 1280, height: 800 }]) await step(`${viewport.width}x${viewport.height}: no arc dock parts, the tuner card's start button stays`, async () => {
    const { context, page } = await open({ instrumentId: "alto-sax", viewport });
    try {
      const shown = await page.evaluate(() => [...document.querySelectorAll(".arc-dock-art, .arc-seg, .arc-fab")].filter((el) => getComputedStyle(el).display !== "none").length);
      assert.equal(shown, 0, "the arc dock's own parts are hidden");
      const starts = page.getByRole("button", { name: "Start live tuner", exact: true });
      assert.ok(await starts.count() >= 1, "the tuner card offers Start live tuner");
      assert.equal(await starts.first().evaluate((b) => b.closest(".tuner-card") !== null), true, "and it is the card's own button");
      assert.equal(await page.locator(".mobile-nav button").count(), 5);
    } finally { await context.close(); }
  });
} finally { await browser.close(); await preview.close(); }

assert.deepEqual(failures, [], "arc dock failures");
console.log(`arc dock: ${checks} checks passed.`);
