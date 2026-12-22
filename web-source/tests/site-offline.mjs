// The hosted static build (site-dist/, see HOSTING.md) in a real browser, on a
// phone and a tablet: served from a sub-folder with the documented headers, it
// must stay inside its own origin, obey its content security policy, install a
// service worker, and still open every workspace, picture and 3D model after
// the server is gone. Screenshots go to qa/reports/site/ for a person to look at.
// Run `npm run build:site` first.
import assert from "node:assert/strict";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchChromium } from "./browser.mjs";
import { FOLDER, dist, missing, serveSite } from "./site-server.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const evidence = path.resolve(HERE, "../../qa/reports/site");
mkdirSync(evidence, { recursive: true });

const browser = await launchChromium({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
try {
  for (const size of [{ name: "phone", width: 412, height: 915 }, { name: "tablet", width: 1280, height: 800 }]) {
    const server = await serveSite();
    const origin = new URL(server.url).origin;
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1, permissions: ["microphone"] });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const problems = [];
    page.on("pageerror", (error) => problems.push(String(error)));
    page.on("console", (message) => { if (message.type() === "error") problems.push(message.text()); });
    context.on("request", (request) => {
      const url = request.url();
      if (/^https?:/.test(url) && !url.startsWith(`${origin}${FOLDER}`)) problems.push(`left its own folder: ${url}`);
    });

    // First visit: the guide shows; nothing is stored yet.
    await page.goto(server.url);
    await page.locator(".onboarding-overlay").waitFor();
    assert.equal(await page.title(), "Bocal — The clearer way to practise");
    await page.screenshot({ path: path.join(evidence, `${size.name}-first-run.png`) });

    // The offline copy finishes installing, then controls the page.
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    const manifest = await page.evaluate(async () => {
      const link = document.querySelector('link[rel="manifest"]');
      return { base: link.href, body: await (await fetch(link.href)).json() };
    });
    assert.equal(manifest.body.display, "standalone");
    assert.equal(new URL(manifest.body.start_url, manifest.base).href, server.url);
    for (const icon of manifest.body.icons) assert.ok(existsSync(path.join(dist, icon.src)), `${icon.src} is in the build`);

    // Now pull the plug and start again from the stored copy.
    await server.stop();
    await page.evaluate(() => { localStorage.setItem("bocal-onboarding-v2", "complete"); });
    for (const [instrument, lab] of [["alto-sax", true], ["oboe", true], ["guitar", false]]) {
      await page.evaluate((id) => localStorage.setItem("bocal-instrument", id), instrument);
      await page.reload();
      await page.locator(".app-shell").waitFor();
      const nav = await page.locator(".mobile-nav").isVisible() ? ".mobile-nav" : ".rail-nav";
      for (const digit of [1, 2, 3, 4, 5]) {
        const button = `${nav} button[aria-keyshortcuts="${digit}"]`;
        await page.locator(button).click();
        await page.waitForFunction((selector) => document.querySelector(selector)?.getAttribute("aria-current") === "page", button);
        if (digit === 2 && lab) {
          await page.locator("canvas").first().waitFor();
          await page.waitForTimeout(5000);
          // The model is really drawn, not just an empty canvas: count the
          // distinct colours in a picture of it.
          const picture = (await page.locator("canvas").first().screenshot()).toString("base64");
          const colours = await page.evaluate(async (data) => {
            const image = new Image();
            image.src = `data:image/png;base64,${data}`;
            await image.decode();
            const copy = document.createElement("canvas");
            copy.width = 160; copy.height = 160;
            const context = copy.getContext("2d");
            context.drawImage(image, 0, 0, 160, 160);
            const { data: pixels } = context.getImageData(0, 0, 160, 160);
            const seen = new Set();
            for (let i = 0; i < pixels.length; i += 4) seen.add(`${pixels[i] >> 4},${pixels[i + 1] >> 4},${pixels[i + 2] >> 4}`);
            return seen.size;
          }, picture);
          assert.ok(colours > 40, `${size.name}: the ${instrument} model is drawn with the server off (${colours} colours)`);
          console.log(`${size.name}: ${instrument} model drawn offline, ${colours} colours`);
        } else {
          await page.waitForTimeout(500);
        }
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(overflow <= 1, `${size.name}: ${instrument} workspace ${digit} is ${overflow}px too wide`);
        if (instrument === "alto-sax" || digit === 2) await page.screenshot({ path: path.join(evidence, `${size.name}-offline-${instrument}-${digit}.png`) });
      }
    }

    // Settings on the hosted build shows player settings, not project notes.
    await page.keyboard.press("1");
    await page.getByRole("button", { name: "Settings", exact: true }).first().click();
    const dialog = page.locator(".download-dialog");
    await dialog.waitFor();
    await dialog.getByText("For developers").click();
    await dialog.getByText("Display check").waitFor();
    await dialog.getByText("Open-source licences").click();
    await dialog.getByText("SIL OPEN FONT LICENSE Version 1.1").waitFor();
    assert.match(await dialog.locator(".settings-licences").innerText(), /Meta Platforms[\s\S]*SIL OPEN FONT LICENSE/);
    assert.equal(await dialog.getByText("Bocal handoff").count(), 0, "no project handoff on the public site");
    assert.equal(await dialog.getByText("Android release promotion is pending.").count(), 0, "no release placeholder on the public site");
    await page.screenshot({ path: path.join(evidence, `${size.name}-settings.png`) });
    await page.keyboard.press("Escape");

    // The microphone is allowed by the shipped permission policy.
    const heard = await page.evaluate(async () => {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const live = stream.getAudioTracks()[0].readyState;
      stream.getTracks().forEach((track) => track.stop());
      return live;
    });
    assert.equal(heard, "live");

    assert.deepEqual(problems, [], `${size.name}: errors, blocked content or outside requests`);
    assert.deepEqual(missing, [], `${size.name}: files the page asked for that are not in the build`);
    await context.close();
    console.log(`PASS hosted build, ${size.name}: own origin only, policy obeyed, all workspaces and 3D models open with the server off`);
  }
} finally {
  await browser.close();
}
