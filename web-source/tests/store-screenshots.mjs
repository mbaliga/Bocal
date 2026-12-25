// Draws the five Play listing screenshots from the current build, so the
// listing can follow the app: 1080x2160, into qa/reports/store/. These are
// browser captures with a synthetic 392 Hz tone as the microphone, not device
// captures (android/fastlane/metadata/android/en-US/images/README.md).
// Run `npm run build:site` first.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchChromium } from "./browser.mjs";
import { serveSite } from "./site-server.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(HERE, "../../qa/reports/store");
mkdirSync(out, { recursive: true });

// A steady tone with a few overtones; whole cycles only, so the loop has no click.
const rate = 48000;
const samples = rate * 5;
const wav = Buffer.alloc(44 + samples * 2);
wav.write("RIFF", 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
wav.write("data", 36); wav.writeUInt32LE(samples * 2, 40);
for (let i = 0; i < samples; i++) {
  let value = 0;
  for (const [n, level] of [[1, 0.5], [2, 0.28], [3, 0.16], [4, 0.08], [5, 0.04]]) value += level * Math.sin(2 * Math.PI * 392.6 * n * i / rate);
  wav.writeInt16LE(Math.round(value * 11000), 44 + i * 2);
}
const tone = path.join(out, "tone.wav");
writeFileSync(tone, wav);

const site = await serveSite();
const browser = await launchChromium({
  args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${tone}`, "--autoplay-policy=no-user-gesture-required"],
});
try {
  const context = await browser.newContext({ viewport: { width: 360, height: 720 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, permissions: ["microphone"], serviceWorkers: "block" });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  await page.addInitScript(() => {
    localStorage.setItem("bocal-onboarding-v2", "complete");
    localStorage.setItem("bocal-instrument", "alto-sax");
    localStorage.setItem("bocal-theme", "dark");
  });
  await page.goto(site.url);
  await page.locator(".app-shell").waitFor();
  const open = async (digit) => {
    const button = `.mobile-nav button[aria-keyshortcuts="${digit}"]`;
    await page.locator(button).click();
    await page.waitForFunction((selector) => document.querySelector(selector)?.getAttribute("aria-current") === "page", button);
  };
  const shoot = (name) => page.screenshot({ path: path.join(out, `${name}.png`) });

  await page.getByRole("button", { name: "Start live tuner" }).first().click();
  await page.getByRole("button", { name: "Stop listening" }).first().waitFor();
  await page.waitForTimeout(5000);
  await shoot("01-tuner");
  await page.evaluate(() => window.scrollBy(0, 330));
  await page.waitForTimeout(700);
  await shoot("02-tuner-reading");
  await open(2);
  await page.locator("canvas").first().waitFor();
  await page.waitForTimeout(8000);
  await shoot("03-sax-lab");
  await open(4);
  await page.getByRole("button", { name: /Start analysis/ }).first().click();
  await page.waitForTimeout(3000);
  await shoot("04-analyze");
  await open(3);
  await page.waitForTimeout(800);
  await shoot("05-metronome");
  for (const name of ["01-tuner", "02-tuner-reading", "03-sax-lab", "04-analyze", "05-metronome"]) assert.ok(existsSync(path.join(out, `${name}.png`)));
  console.log("store screenshots: five 1080x2160 captures in qa/reports/store/");
} finally {
  await browser.close();
  await site.stop();
}
