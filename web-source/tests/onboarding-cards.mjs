// Real-browser regression for the first-run guide on phones (December 2026):
// the Woodwinds deck opened scrolled so the selected Alto saxophone card was
// cut at the left edge, and the Strings card was chopped off by the footer
// holding "Use this instrument". This test checks, at the owner's phone size
// and a small phone, with and without Chromium's forceZeroLayoutHeight switch
// (the Android shell bug), that:
//   - after load (including a WebView that first lays out wide and then
//     shrinks to the phone width), every deck shows its first card whole (unless the selected
//     card sits further along that deck) and the selected card whole, and
//     neither the overlay nor the gallery has been scrolled to get there;
//   - the gallery scrolls far enough that the last deck's cards end above
//     the footer, and the footer does not overlap the gallery;
//   - a tapped card that widens past the deck edge is scrolled into view.
// Run `npm run preview:standalone` first.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchChromium } from "./browser.mjs";
import { servePreview } from "./preview-server.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const html = path.resolve(here, "../preview-dist/index.html");
assert.ok(existsSync(html), "Build preview:standalone before browser tests.");

const failures = [];
let checks = 0;
const preview = await servePreview(html);

async function measure(page) {
  return page.evaluate(() => {
    const box = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width }; };
    const gallery = document.querySelector(".onboarding-gallery");
    return {
      viewport: document.documentElement.clientWidth,
      overlayScroll: document.querySelector(".onboarding-overlay").scrollTop,
      galleryScroll: gallery.scrollTop,
      gallery: box(gallery),
      footer: box(document.querySelector(".onboarding-actions")),
      decks: [...gallery.querySelectorAll(".instrument-panel-deck")].map((deck) => {
        const cards = [...deck.querySelectorAll(".instrument-panel")];
        const selectedIndex = cards.findIndex((card) => card.classList.contains("is-selected"));
        return {
          label: deck.getAttribute("aria-label"),
          first: box(cards[0]),
          selectedIndex,
          selected: selectedIndex >= 0 ? box(cards[selectedIndex]) : null,
          selectedName: selectedIndex >= 0 ? cards[selectedIndex].querySelector("strong")?.textContent : null,
        };
      }),
    };
  });
}

const inside = (card, width) => card.width > 40 && card.left >= -0.5 && card.right <= width + 0.5;

async function run(zeroHeight) {
  const browser = await launchChromium(zeroHeight ? { args: ["--blink-settings=forceZeroLayoutHeight=true"] } : {});
  try {
    for (const [width, height] of [[412, 910], [360, 800]]) {
      // alto-sax: a fresh install (the owner's phone). clarinet and
      // chromatic-harmonica: a saved instrument further along its deck,
      // restored just after the guide opens. wideFirst: the WebView lays the
      // page out at 980 px first and then shrinks to the phone width, which
      // used to re-snap the Woodwinds deck about 450 px along.
      for (const { saved, wideFirst } of [{ saved: null }, { saved: null, wideFirst: true }, { saved: "clarinet" }, { saved: "chromatic-harmonica" }]) {
        const label = `${zeroHeight ? "zero-height " : ""}${width}x${height} ${saved ?? "fresh"}${wideFirst ? " wide-first" : ""}`;
        const context = await browser.newContext({ viewport: { width: wideFirst ? 980 : width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, colorScheme: "dark" });
        if (saved) await context.addInitScript((id) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("bocal-instrument", id); sessionStorage.setItem("seeded", "1"); } }, saved);
        const page = await context.newPage();
        try {
          await page.goto(preview.url);
          await page.locator(".onboarding-gallery").waitFor();
          if (wideFirst) {
            await page.waitForTimeout(500);
            await page.setViewportSize({ width, height });
          }
          await page.waitForTimeout(900);
          if (zeroHeight) assert.ok(await page.evaluate(() => matchMedia("(max-height: 0px)").matches), `${label}: forceZeroLayoutHeight not applied`);

          const m = await measure(page);
          if (m.overlayScroll !== 0) failures.push(`${label}: overlay scrolled to ${m.overlayScroll}`);
          if (m.galleryScroll !== 0) failures.push(`${label}: gallery opened scrolled to ${m.galleryScroll}`);
          if (m.footer.top < m.gallery.bottom - 0.5) failures.push(`${label}: footer (top ${m.footer.top}) overlaps the gallery (bottom ${m.gallery.bottom})`);
          const selectedDecks = m.decks.filter((deck) => deck.selected);
          if (selectedDecks.length !== 1) failures.push(`${label}: expected one selected card, found ${selectedDecks.length}`);
          const expectedName = { null: "Alto saxophone", clarinet: "Clarinet", "chromatic-harmonica": "Chromatic harmonica" }[String(saved)];
          if (selectedDecks[0] && !new RegExp(expectedName, "i").test(selectedDecks[0].selectedName ?? "")) failures.push(`${label}: selected card is "${selectedDecks[0].selectedName}", expected ${expectedName}`);
          for (const deck of m.decks) {
            if (deck.selectedIndex <= 0 && !inside(deck.first, m.viewport)) failures.push(`${label} ${deck.label}: first card cut ${JSON.stringify(deck.first)}`);
            if (deck.selected && !inside(deck.selected, m.viewport)) failures.push(`${label} ${deck.label}: selected card cut ${JSON.stringify(deck.selected)}`);
          }
          checks++;

          // The focused card is what "Use this instrument" picks: it must be the selected one.
          const focusedIsSelected = await page.evaluate(() => document.querySelector(".onboarding-gallery .instrument-panel.is-focused")?.classList.contains("is-selected"));
          if (!focusedIsSelected) failures.push(`${label}: the focused card is not the selected instrument`);
          checks++;

          // Scroll the gallery to its end: the last deck's cards clear the footer.
          const end = await page.evaluate(() => {
            const gallery = document.querySelector(".onboarding-gallery");
            gallery.scrollTop = gallery.scrollHeight;
            const decks = gallery.querySelectorAll(".instrument-panel-deck");
            const lastDeck = decks[decks.length - 1];
            const cards = lastDeck.querySelectorAll(".instrument-panel");
            return {
              scrolled: gallery.scrollTop,
              lastBottom: cards[cards.length - 1].getBoundingClientRect().bottom,
              galleryBottom: gallery.getBoundingClientRect().bottom,
              footerTop: document.querySelector(".onboarding-actions").getBoundingClientRect().top,
            };
          });
          if (end.scrolled <= 0) failures.push(`${label}: gallery does not scroll vertically`);
          if (end.lastBottom > end.footerTop) failures.push(`${label}: last card bottom ${end.lastBottom} is below the footer top ${end.footerTop}`);
          if (end.lastBottom > end.galleryBottom) failures.push(`${label}: last card bottom ${end.lastBottom} is clipped by the gallery edge ${end.galleryBottom}`);
          checks++;

          // Tap the third woodwind card (partly off screen): once it widens it is whole.
          if (!saved && !wideFirst) {
            await page.evaluate(() => { document.querySelector(".onboarding-gallery").scrollTop = 0; });
            const third = page.locator(".onboarding-gallery .instrument-panel-deck").first().locator(".instrument-panel").nth(2);
            await third.click();
            await page.waitForTimeout(1100);
            const tapped = await third.evaluate((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, width: r.width }; });
            const overlayScroll = await page.evaluate(() => document.querySelector(".onboarding-overlay").scrollTop);
            if (!inside(tapped, m.viewport)) failures.push(`${label}: tapped card not scrolled into view ${JSON.stringify(tapped)}`);
            if (overlayScroll !== 0) failures.push(`${label}: tapping a card scrolled the overlay`);
            checks++;
          }
        } catch (error) {
          failures.push(`${label}: ${error.message}`);
        } finally {
          await context.close();
        }
      }
    }
  } finally {
    await browser.close();
  }
}

try {
  await run(false);
  await run(true);
} finally {
  await preview.close();
}

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(`onboarding-cards: ${checks} checks passed`);
