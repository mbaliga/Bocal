// The live tuner must start when the microphone permission prompt takes
// longer than the browser's user-activation window, as Android's system
// prompt does on a fresh install. getUserMedia is held for 7 s, past
// Chrome's ~5 s transient activation window, with Chromium running the
// user-gesture autoplay policy (the WebView's mediaPlaybackRequiresUserGesture).
//
// Stock Chromium does not gate a main-frame AudioContext under that flag, so
// the gate is modelled explicitly: a context created or resumed outside a
// live user activation stays "suspended" and its resume() never settles.
// That is the failure the tuner has to survive: it must create and resume
// its context inside the tap, before the prompt. The old code (context
// created after getUserMedia) stays on "Waiting for microphone permission".
//
// A second case makes every AudioContext refuse to run and checks the tuner
// gives up with a clear "tap again" message instead of hanging.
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

const PROMPT_DELAY_MS = 7000;

const preview = await servePreview(html);
const browser = await launchChromium({
  args: [
    "--autoplay-policy=user-gesture-required",
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
  ],
});

async function openTuner({ delayMs, mode }) {
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, permissions: ["microphone"] });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.addInitScript(({ delay, gate }) => {
    localStorage.setItem("bocal-onboarding-v2", "complete");
    localStorage.setItem("bocal-instrument", "alto-sax");
    // Stand-in for the Android permission prompt: the page waits on the user.
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = (constraints) =>
      new Promise((resolve) => setTimeout(resolve, delay)).then(() => original(constraints));
    window.__bocalAudioContexts = [];
    const activeGesture = () => !!(navigator.userActivation && navigator.userActivation.isActive);
    const Base = window.AudioContext;
    const blocked = new WeakSet();
    class Gated extends Base {
      constructor(...args) {
        super(...args);
        // "never": the output never starts. "gesture": only inside a tap.
        if (gate === "never" || !activeGesture()) blocked.add(this);
        window.__bocalAudioContexts.push(this);
      }
      get state() {
        const real = super.state;
        return blocked.has(this) && real !== "closed" ? "suspended" : real;
      }
      resume() {
        if (gate === "never" || (blocked.has(this) && !activeGesture())) return new Promise(() => undefined);
        blocked.delete(this);
        return super.resume();
      }
    }
    window.AudioContext = Gated;
  }, { delay: delayMs, gate: mode });
  await page.goto(preview.url);
  await page.locator(".app-shell").waitFor();
  await page.waitForTimeout(300);
  return { context, page };
}

try {
  {
    const { context, page } = await openTuner({ delayMs: PROMPT_DELAY_MS, mode: "gesture" });
    await page.getByRole("button", { name: "Start live tuner" }).first().click();
    // Sleep instead of polling: Playwright's evaluate and locator polling
    // run with a synthetic user gesture, which would refresh the activation
    // window this test depends on expiring.
    await page.waitForTimeout(PROMPT_DELAY_MS + 3000);
    assert.equal(await page.getByRole("button", { name: "Stop listening" }).count(), 1, "the tuner must be listening once the slow permission prompt is answered");
    const states = await page.evaluate(() => window.__bocalAudioContexts.map((ctx) => ctx.state));
    assert.ok(states.includes("running"), `an AudioContext must be running after a slow permission prompt, got ${JSON.stringify(states)}`);
    assert.equal(await page.getByText("Waiting for microphone permission").count(), 0, "the waiting message must clear once the tuner is listening");
    await context.close();
    console.log("tuner-gesture: tuner starts after a 7 s permission prompt");
  }
  {
    const { context, page } = await openTuner({ delayMs: 500, mode: "never" });
    await page.getByRole("button", { name: "Start live tuner" }).first().click();
    await page.waitForTimeout(500 + 4000 + 1500);
    assert.ok(await page.getByText("audio did not start. Tap the start button again.").count() > 0, "an AudioContext that never runs must end with a tap-again message");
    assert.equal(await page.getByRole("button", { name: "Stop listening" }).count(), 0, "a tuner whose audio never started must not claim to be listening");
    assert.equal(await page.getByText("Waiting for microphone permission").count(), 0, "the waiting message must be replaced, not left hanging");
    await context.close();
    console.log("tuner-gesture: an AudioContext that never runs ends with a tap-again message");
  }
  console.log("tuner-gesture: PASSED");
} finally {
  await browser.close();
  await preview.close();
}
