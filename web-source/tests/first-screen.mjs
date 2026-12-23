// Real-browser test of the first screen: the control that starts each tool is
// in view, whole and tappable, before any scrolling, on tablets held either
// way and in computer windows down to 1024x640; the metronome's on phones too.
// Once started, the button in the same place stops it, and beside its settings the metronome
// stays in sight while they scroll. A failure prints its picture into the log
// (FIRST_SCREEN_SURVEY=1 prints every one).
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

const SCREENS = [
  { name: "computer", width: 1024, height: 640 },
  { name: "computer", width: 1280, height: 720 },
  { name: "computer", width: 1366, height: 657 },
  { name: "computer", width: 1440, height: 900 },
  { name: "computer", width: 1920, height: 1080 },
  { name: "tablet", width: 768, height: 1024, touch: true },
  { name: "tablet", width: 1024, height: 768, touch: true },
  { name: "tablet", width: 800, height: 1280, touch: true },
  { name: "tablet", width: 1280, height: 800, touch: true },
  { name: "tablet", width: 744, height: 1133, touch: true },
  { name: "tablet", width: 1133, height: 744, touch: true },
  { name: "tablet", width: 1024, height: 640, touch: true },
  { name: "tablet", width: 960, height: 600, touch: true },
  { name: "phone", width: 360, height: 640, touch: true },
  { name: "phone", width: 390, height: 844, touch: true },
  { name: "phone", width: 412, height: 915, touch: true },
  { name: "phone sideways", width: 640, height: 360, touch: true },
  { name: "phone sideways", width: 844, height: 390, touch: true },
  { name: "phone sideways", width: 915, height: 412, touch: true },
];
// `stop` is what the control says once running; the analysis and the two labs
// share the tuner's microphone and are only looked at.
const TOOLS = [
  { name: "tuner", tab: 1, instrument: "alto-sax", start: "Start live tuner", stop: "Stop listening" },
  { name: "metronome", tab: 3, instrument: "alto-sax", start: "Start", stop: "Pause", phones: true },
  { name: "analysis", tab: 4, instrument: "alto-sax", start: "Start analysis" },
  { name: "guitar tuner", tab: 2, instrument: "guitar", start: "Tune with microphone" },
  { name: "vocal", tab: 2, instrument: "vocal", start: "Start microphone" },
];
const survey = process.env.FIRST_SCREEN_SURVEY === "1";

const preview = await servePreview(html);
const browser = await launchChromium({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
const failures = [];
let checks = 0;

// Every visible button with this name, and whether all of it can be tapped: a
// bar or the dock may lie over a button that is inside the window.
const find = (page, name) => page.evaluate((name) => [...document.querySelectorAll("button")]
  .filter((node) => (node.getAttribute("aria-label") ?? node.textContent).trim() === name && node.getClientRects().length > 0)
  .map((node) => {
    const box = node.getBoundingClientRect();
    const x = box.left + box.width / 2, y = box.top + box.height / 2, inset = 6;
    const points = [[x, box.top + inset], [x, box.bottom - inset], [box.left + inset, y], [box.right - inset, y]];
    return {
      top: Math.round(box.top), bottom: Math.round(box.bottom),
      inside: box.top >= 0 && box.left >= 0 && box.bottom <= innerHeight && box.right <= innerWidth,
      uncovered: points.every(([px, py]) => node.contains(document.elementFromPoint(px, py))),
    };
  }), name);

async function inView(page, label, name) {
  const found = await find(page, name);
  const ok = found.some((button) => button.inside && button.uncovered);
  checks++;
  console.log(`${ok ? "PASS" : "FAIL"} ${label}: "${name}" ${JSON.stringify(found)}`);
  if (!ok) failures.push(`${label}: "${name}" is not in view: ${JSON.stringify(found)}`);
  if (survey || !ok) console.log(`PICTURE ${label.replaceAll(/[ ,]+/g, "-")}\n${(await page.screenshot({ type: "jpeg", quality: 45, scale: "css" })).toString("base64")}`);
  return found[0]?.top;
}

try {
  for (const screen of SCREENS) for (const instrument of new Set(TOOLS.map((tool) => tool.instrument))) {
    const phone = screen.name.startsWith("phone");
    const tools = TOOLS.filter((tool) => tool.instrument === instrument && (!phone || tool.phones || survey));
    if (tools.length === 0) continue;
    const context = await browser.newContext({ viewport: { width: screen.width, height: screen.height }, hasTouch: Boolean(screen.touch), isMobile: Boolean(screen.touch), permissions: ["microphone"] });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    try {
      await page.addInitScript(({ id, theme }) => {
        localStorage.setItem("bocal-onboarding-v2", "complete");
        localStorage.setItem("bocal-theme", theme);
        localStorage.setItem("bocal-instrument", id);
      }, { id: instrument, theme: screen.width === 1280 ? "light" : "dark" });
      await page.goto(preview.url);
      await page.locator(".app-shell").waitFor();
      for (const tool of tools) {
        const label = `${screen.name} ${screen.width}x${screen.height}, ${tool.name}`;
        const tab = `.mobile-nav button[aria-keyshortcuts="${tool.tab}"]`;
        await page.locator(tab).click();
        await page.waitForFunction((selector) => document.querySelector(selector)?.getAttribute("aria-current") === "page", tab);
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(400);
        const before = await inView(page, label, tool.start);
        if (tool.stop && !phone) {
          const button = (name) => page.getByRole("button", { name, exact: true }).first();
          await button(tool.start).click();
          await button(tool.stop).waitFor();
          await page.waitForTimeout(600);
          assert.equal(await page.evaluate(() => window.scrollY), 0, `${label}: pressing ${tool.start} needed no scrolling`);
          const after = await inView(page, `${label}, running`, tool.stop);
          checks++;
          if (Math.abs(after - before) > 1) failures.push(`${label}: the button moved from ${before} to ${after} px when pressed`);
          await button(tool.stop).click();
          await button(tool.start).waitFor();
        }
        if (tool.name === "metronome" && screen.width > 680) {
          await page.getByRole("switch", { name: "Gap trainer" }).evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
          await page.waitForTimeout(200);
          assert.ok(await page.evaluate(() => window.scrollY) > 200, `${label}: the settings scroll`);
          await inView(page, `${label}, among the settings`, tool.start);
        }
      }
    } finally { await context.close(); }
  }
} finally { await browser.close(); await preview.close(); }

assert.deepEqual(failures, [], "a start control is out of view");
console.log(`first screen: ${checks} checks passed.`);
