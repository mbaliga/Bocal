// Real-browser checks for the navigation, clarity and usability review fixes.
// Run `npm run preview:standalone` first. Each check is named for the finding
// it guards; a failure names the viewport and the measurement.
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
const browser = await launchChromium();
const failures = [];
let passed = 0;

async function open(viewport, { theme = "dark", instrument = "alto-sax", touch = true, targetBrowser = browser } = {}) {
  const context = await targetBrowser.newContext({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.addInitScript(({ theme, instrument }) => {
    if (sessionStorage.getItem("review-seeded")) return;
    sessionStorage.setItem("review-seeded", "1");
    localStorage.setItem("bocal-onboarding-v2", "complete");
    localStorage.setItem("bocal-theme", theme);
    localStorage.setItem("bocal-instrument", instrument);
  }, { theme, instrument });
  await page.goto(preview.url);
  await page.locator(".app-shell").waitFor();
  await page.waitForTimeout(300);
  return { context, page, errors };
}

async function check(name, run) {
  try {
    await run();
    passed += 1;
  } catch (error) {
    failures.push(`${name}: ${error.message}`);
  }
}

const go = async (page, digit) => {
  await page.locator(`.mobile-nav button[aria-keyshortcuts="${digit}"]`).click();
  await page.waitForFunction((s) => document.querySelector(s)?.getAttribute("aria-current") === "page", `.mobile-nav button[aria-keyshortcuts="${digit}"]`);
  await page.waitForTimeout(250);
};
const pill = (page) => page.getByRole("group", { name: "Workspace view" });
const pressedSeat = (page) => page.evaluate(() => [...document.querySelectorAll(".dock-pill button")].find((b) => b.getAttribute("aria-pressed") === "true")?.textContent.trim() ?? null);

try {
  await check("tablet 820x1180: no unstyled upper dock layer at the end of the page", async () => {
    for (const theme of ["dark", "light"]) {
      const { context, page, errors } = await open({ width: 820, height: 1180 }, { theme });
      try {
        for (const digit of [1, 2, 3, 4, 5]) {
          await page.locator(`.mobile-nav button[aria-keyshortcuts="${digit}"]`).click();
          await page.waitForTimeout(250);
          const leftovers = await page.evaluate(() => [".dock-top", ".dock-pill", ".dock-side-button", ".pill-track"].flatMap((selector) =>
            [...document.querySelectorAll(selector)].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }).map(() => selector)));
          assert.deepEqual(leftovers, [], `${theme} ws${digit}: visible dock leftovers`);
        }
        // The side dock names every destination; touch screens never see a hover chip.
        const railText = await page.locator(".mobile-nav button").allInnerTexts();
        assert.deepEqual(railText.map((t) => t.trim()), ["Tune", "Lab", "Pulse", "Analyze", "Practice"]);
        assert.deepEqual(errors, []);
      } finally { await context.close(); }
    }
  });

  await check("picker 412x915: after a card tap the confirm button is on screen and applies the choice", async () => {
    for (const viewport of [{ width: 412, height: 915 }, { width: 915, height: 412 }]) {
      const { context, page } = await open(viewport);
      try {
        await page.getByRole("button", { name: "Choose instrument", exact: true }).click();
        const dialog = page.locator(".instrument-experience");
        await dialog.waitFor();
        await dialog.locator(".instrument-panel", { hasText: "Guitar" }).first().click();
        await page.waitForTimeout(400);
        const footer = await page.locator(".instrument-experience > .experience-footer").boundingBox();
        const inner = await page.evaluate(() => window.innerHeight);
        assert.ok(footer && footer.y >= 0 && footer.y + footer.height <= inner + 1, `${viewport.width}: footer at ${JSON.stringify(footer)} vs viewport ${inner}`);
        await page.locator(".instrument-experience > .experience-footer").getByRole("button", { name: "Use this instrument" }).click();
        await dialog.waitFor({ state: "detached" });
        assert.match(await page.locator(".instrument-picker").innerText(), /Guitar/);
      } finally { await context.close(); }
    }
  });

  await check("scroll-only seats are not stored, Pulse reopens at its top, and the pressed seat follows the scroll", async () => {
    const { context, page } = await open({ width: 412, height: 910 });
    try {
      await go(page, 3);
      await pill(page).getByRole("button", { name: "Sequences", exact: true }).click();
      await page.waitForFunction(() => window.scrollY > 500);
      await page.waitForTimeout(1200);
      assert.equal(await pressedSeat(page), "Sequences");
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(400);
      assert.equal(await pressedSeat(page), "Metronome", "back at the top, the pill follows the page");
      await page.evaluate(() => window.scrollTo(0, 2000));
      await go(page, 1);
      await go(page, 3);
      assert.equal(await page.evaluate(() => window.scrollY), 0, "Pulse reopens at the top");
      const h1 = await page.locator("h1").first().boundingBox();
      assert.ok(h1 && h1.y >= 0 && h1.y < 400, `h1 visible (${JSON.stringify(h1)})`);
      assert.equal(await pressedSeat(page), "Metronome");
      const stored = await page.evaluate(() => localStorage.getItem("bocal-context-seats-v1"));
      assert.ok(!stored || !/pulse/.test(stored), `no Pulse seat stored (${stored})`);
    } finally { await context.close(); }
  });

  await check("pill seats never overlap: each seat's centre and inner edges hit that seat", async () => {
    for (const width of [412, 360]) {
      const { context, page } = await open({ width, height: 900 });
      try {
        for (const digit of [1, 2, 3, 4, 5]) {
          await go(page, digit);
          const result = await page.evaluate(() => {
            const seats = [...document.querySelectorAll(".dock-pill button")];
            const misses = [];
            seats.forEach((seat, index) => {
              const r = seat.getBoundingClientRect();
              const y = r.top + r.height / 2;
              const xs = index === 0 ? [r.left + r.width / 2, r.right - 3] : [r.left + 3, r.left + r.width / 2];
              for (const x of xs) {
                const hit = document.elementFromPoint(x, y)?.closest(".dock-pill button");
                if (hit !== seat) misses.push(`${seat.textContent} at ${Math.round(x)} hit ${hit?.textContent ?? "nothing"}`);
              }
            });
            const [a, b] = seats.map((s) => s.getBoundingClientRect());
            return { misses, gap: b.left - a.right };
          });
          assert.deepEqual(result.misses, [], `${width} ws${digit}`);
          assert.ok(result.gap >= 0, `${width} ws${digit}: seats overlap by ${-result.gap}px`);
        }
      } finally { await context.close(); }
    }
  });

  await check("Analyze: four tabs fit, the pill names the view on screen, and the tabs expose their state", async () => {
    for (const width of [412, 360]) {
      const { context, page } = await open({ width, height: 900 });
      try {
        await go(page, 4);
        const tabs = await page.evaluate(() => [...document.querySelectorAll(".analysis-tabs button")].map((b) => {
          const r = b.getBoundingClientRect();
          const card = b.closest(".analysis-card").getBoundingClientRect();
          return { text: b.innerText.trim(), inside: r.left >= card.left && r.right <= card.right && r.right <= window.innerWidth, h: r.height };
        }));
        assert.equal(tabs.length, 4);
        for (const tab of tabs) {
          assert.ok(tab.inside, `${width}: ${tab.text} is cut off`);
          assert.ok(tab.h >= 44, `${width}: ${tab.text} is ${tab.h}px tall`);
        }
        await page.locator(".analysis-tabs button", { hasText: "Spectrogram" }).click();
        assert.equal(await page.locator(".analysis-tabs button", { hasText: "Spectrogram" }).getAttribute("aria-pressed"), "true");
        assert.equal(await pressedSeat(page), "Spectrogram");
        await page.locator(".analysis-tabs button", { hasText: "Spectrogram" }).focus();
        assert.equal(await page.evaluate(() => document.querySelector(".analysis-card").scrollLeft), 0, `${width}: focusing a tab does not shift the card`);
        assert.ok(!(await page.locator(".analysis-card").innerText()).includes("Peak bin"));
      } finally { await context.close(); }
    }
  });

  await check("Android Back (window.bocalBack): dialog first, then Tune, then let the app close", async () => {
    const { context, page } = await open({ width: 412, height: 910 });
    try {
      await go(page, 3);
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      await page.locator(".download-overlay").waitFor();
      assert.equal(await page.evaluate(() => window.bocalBack()), true);
      await page.locator(".download-overlay").waitFor({ state: "detached" });
      assert.equal(await page.evaluate(() => window.bocalBack()), true);
      await page.waitForFunction(() => document.querySelector('.mobile-nav button[aria-keyshortcuts="1"]')?.getAttribute("aria-current") === "page");
      assert.equal(await page.evaluate(() => window.bocalBack()), false, "on Tune with nothing open, Back may close the app");
    } finally { await context.close(); }
  });

  await check("Settings opens on player settings; project material is closed under For developers", async () => {
    const { context, page } = await open({ width: 412, height: 910 });
    try {
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      const dialog = page.locator(".download-dialog");
      await dialog.waitFor();
      const firstPanel = await dialog.locator(".settings-panel").first().innerText();
      assert.match(firstPanel, /Appearance/);
      assert.equal(await dialog.getByText("Landscape navigation").isVisible(), false, "landscape-only option hidden in portrait");
      assert.equal(await dialog.getByText("Keyboard shortcuts").isVisible(), false, "keyboard row hidden on touch");
      assert.equal(await dialog.getByText("Android release promotion is pending.").isVisible(), false);
      assert.equal(await dialog.getByText("Bocal handoff").isVisible(), false);
      assert.equal(await dialog.getByRole("button", { name: "Replay the onboarding guide" }).isVisible(), true);
      assert.match(await dialog.locator(".settings-credits").innerText(), /CC BY 4\.0/);
      await dialog.getByText("For developers").click();
      await dialog.getByText("Bocal handoff").waitFor();
      await dialog.getByText("Display check").waitFor();
    } finally { await context.close(); }
  });

  await check("Tune: one honest idle status, and the cents meter sits above the dock", async () => {
    for (const viewport of [{ width: 412, height: 915 }]) {
      const { context, page } = await open(viewport);
      try {
        const text = await page.locator(".tuner-card").innerText();
        assert.doesNotMatch(text, /Waiting for a stable tone|lock threshold|dBFS|Accepted frames/);
        assert.match(text, /Tap Start live tuner/);
        assert.equal(await page.locator(".section-heading .live-badge").count(), 0, "no second Ready badge while off");
        const geo = await page.evaluate(() => ({
          scale: document.querySelector(".tune-scale").getBoundingClientRect().bottom,
          dock: document.querySelector(".mobile-dock .dock-top").getBoundingClientRect().top,
        }));
        assert.ok(geo.scale < geo.dock, `meter bottom ${geo.scale} vs dock top ${geo.dock}`);
      } finally { await context.close(); }
    }
  });

  await check("Tune 360x740 with a microphone: starting the tuner brings the meter above the dock", async () => {
    const micBrowser = await launchChromium({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
    try {
      const { context, page } = await open({ width: 360, height: 740 }, { targetBrowser: micBrowser });
      try {
        await context.grantPermissions(["microphone"]);
        await page.locator(".listen-button-top").click();
        await page.waitForFunction(() => document.querySelector(".listen-button-main")?.textContent.includes("Stop"), null, { timeout: 15000 });
        await page.waitForTimeout(600);
        const geo = await page.evaluate(() => ({
          scale: document.querySelector(".tune-scale").getBoundingClientRect().bottom,
          note: document.querySelector(".note-readout").getBoundingClientRect().top,
          dock: document.querySelector(".mobile-dock .dock-top").getBoundingClientRect().top,
        }));
        assert.ok(geo.scale < geo.dock, `meter bottom ${geo.scale} vs dock top ${geo.dock}`);
        assert.ok(geo.note > 0, `note readout still on screen (${geo.note})`);
      } finally { await context.close(); }
    } finally { await micBrowser.close(); }
  });

  await check("Pulse: switches have a visible track, subdivisions are named, presets are not cut", async () => {
    for (const theme of ["dark", "light"]) {
      const { context, page } = await open({ width: 412, height: 910 }, { theme });
      try {
        await go(page, 3);
        const toggles = await page.evaluate(() => [...document.querySelectorAll("button.toggle")].map((b) => {
          const s = getComputedStyle(b);
          return { name: b.getAttribute("aria-label"), border: parseFloat(s.borderTopWidth), bg: s.backgroundColor };
        }));
        assert.ok(toggles.length >= 5);
        for (const toggle of toggles) assert.ok(toggle.border >= 1 && toggle.bg !== "rgba(0, 0, 0, 0)", `${theme}: ${toggle.name} has no track (${JSON.stringify(toggle)})`);
        const subdivisions = await page.locator(".subdivision-choices button").evaluateAll((buttons) => buttons.map((b) => ({ label: b.getAttribute("aria-label"), text: b.innerText })));
        assert.deepEqual(subdivisions.map((b) => b.label), ["Quarter notes", "Eighth notes", "Triplets", "Sixteenth notes", "Quintuplets"]);
        for (const b of subdivisions) assert.match(b.text, /[A-Za-z]/, "a visible name under the glyph");
        const cut = await page.evaluate(() => {
          const list = document.querySelector(".preset-list");
          const box = list.getBoundingClientRect();
          return [...list.children].filter((child) => { const r = child.getBoundingClientRect(); return r.right > box.right + 1 || r.left < box.left - 1; }).length;
        });
        assert.equal(cut, 0, `${theme}: preset cards cut by the list edge`);
        assert.doesNotMatch(await page.locator(".pulse-controls").innerText(), / -- /);
      } finally { await context.close(); }
    }
  });

  await check("Arc: every destination is named, and the Lab icon follows the instrument", async () => {
    for (const instrument of ["alto-sax", "guitar", "vocal"]) {
      const { context, page } = await open({ width: 412, height: 910 }, { instrument });
      try {
        const labels = await page.locator(".mobile-nav button").evaluateAll((buttons) => buttons.map((b) => b.innerText.trim()));
        assert.deepEqual(labels, ["Tune", "Lab", "Pulse", "Analyze", "Practice"], instrument);
        const labIcon = await page.locator('.mobile-nav button[aria-keyshortcuts="2"] svg').getAttribute("class");
        const expected = { "alto-sax": /lucide-wind/, guitar: /lucide-guitar/, vocal: /lucide-mic/ }[instrument];
        assert.match(labIcon, expected, `${instrument}: ${labIcon}`);
      } finally { await context.close(); }
    }
  });

  await check("Lab (alto): note strip shows the selected note, one Learn/Challenge control, and a swipe over the model scrolls", async () => {
    const { context, page } = await open({ width: 412, height: 915 });
    try {
      await go(page, 2);
      await page.getByRole("heading", { name: "See exactly which keys to press." }).waitFor();
      await page.waitForTimeout(500);
      const inStrip = () => page.evaluate(() => {
        const strip = document.querySelector(".sax-lab-view .note-scroll");
        const active = strip.querySelector("button.is-active");
        const s = strip.getBoundingClientRect();
        const a = active.getBoundingClientRect();
        return { inside: a.left >= s.left - 1 && a.right <= s.right + 1, label: active.getAttribute("aria-label"), rects: [Math.round(s.left), Math.round(s.right), Math.round(a.left), Math.round(a.right), strip.scrollLeft] };
      });
      // The strip scrolls smoothly and the model loads at the same time, so
      // give the strip a moment to arrive before judging it.
      const settle = async () => {
        for (let i = 0; i < 30; i += 1) {
          const state = await inStrip();
          if (state.inside) return state;
          await page.waitForTimeout(100);
        }
        return inStrip();
      };
      const onLoad = await settle();
      assert.equal(onLoad.inside, true, `A4 visible on load ${JSON.stringify(onLoad)}`);
      await page.locator(".sax-lab-view .note-browser").first().getByRole("button", { name: "Next note" }).click();
      const after = await settle();
      assert.equal(after.inside, true, `selection after Next (${after.label}) visible`);
      assert.equal(await page.locator(".lab-mode-switch").isVisible(), false, "the in-page switch is hidden where the pill offers the same choice");
      assert.equal(await page.locator(".back-link").first().innerText(), "Go to Tune");
      const canvas = page.locator(".imported-instrument-canvas canvas").first();
      await canvas.waitFor({ timeout: 20000 });
      assert.equal(await canvas.evaluate((c) => getComputedStyle(c).touchAction), "pan-y");
      await canvas.scrollIntoViewIfNeeded();
      const box = await canvas.boundingBox();
      const before = await page.evaluate(() => window.scrollY);
      const cdp = await context.newCDPSession(page);
      const x = box.x + box.width / 2;
      const y0 = box.y + box.height * 0.75;
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y0 }] });
      for (let step = 1; step <= 10; step += 1) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y0 - step * 25 }] });
        await page.waitForTimeout(16);
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(400);
      const afterSwipe = await page.evaluate(() => window.scrollY);
      assert.ok(afterSwipe > before + 50, `a vertical swipe over the model scrolls the page (${before} -> ${afterSwipe})`);
    } finally { await context.close(); }
  });
} finally {
  await browser.close();
  await preview.close?.();
}

if (failures.length) {
  console.error(`review-fixes-e2e: ${failures.length} failed, ${passed} passed`);
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}
console.log(`review-fixes-e2e: ${passed} checks passed`);
