// Real-browser checks of the practice record: the header timer survives a
// reload and counts toward the goal, a chord flow is one log entry, and a
// backup file brings practice and recordings back on an empty device.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchChromium } from "./browser.mjs";
import { servePreview } from "./preview-server.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const html = path.resolve(HERE, "../preview-dist/index.html");
assert.ok(existsSync(html), "Build preview:standalone before browser tests.");
const preview = await servePreview(html);
const browser = await launchChromium();

/** Runs in the page: reads, fills or empties the recordings store. */
const takesInPage = (action) => new Promise((resolve, reject) => {
  const opening = indexedDB.open("bocal-analysis-takes", 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore("takes", { keyPath: "id" });
  opening.onerror = () => reject(opening.error);
  opening.onsuccess = () => {
    const db = opening.result;
    const transaction = db.transaction("takes", "readwrite");
    const store = transaction.objectStore("takes");
    let found = null;
    if (action === "add") store.put({ id: "take-1", name: "Warm-up", createdAt: "2026-03-05T10:00:00.000Z", seconds: 2, mime: "audio/webm", blob: new Blob([new Uint8Array(5000).fill(7)], { type: "audio/webm" }) });
    if (action === "clear") store.clear();
    if (action === "read") { const all = store.getAll(); all.onsuccess = () => { found = all.result.map((take) => ({ name: take.name, size: take.blob.size })); }; }
    transaction.oncomplete = () => { db.close(); resolve(found); };
    transaction.onabort = () => reject(transaction.error);
  };
});
const readLog = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("bocal-practice-activity-v1") || "[]"));

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.addInitScript(() => localStorage.setItem("bocal-onboarding-v2", "complete"));
  await page.goto(preview.url);
  await page.locator(".app-shell").waitFor();

  // The timer carries on from its start time after the page closes.
  await page.getByRole("button", { name: "Start timer" }).click();
  await page.getByRole("button", { name: /Stop timer/ }).waitFor();
  await page.evaluate(() => {
    const startedAt = Date.now() - 45 * 60_000;
    localStorage.setItem("bocal-practice-timer-v1", JSON.stringify({ startedAt, seenAt: startedAt }));
  });
  await page.reload();
  await page.getByRole("button", { name: /Stop timer\s*45:/ }).click();
  await page.getByRole("button", { name: "Start timer" }).waitFor();
  let log = await readLog(page);
  assert.equal(log.length, 1);
  assert.equal(log[0].type, "session");
  assert.ok(Math.abs(log[0].seconds - 2700) < 60, `logged ${log[0].seconds} s`);
  await page.keyboard.press("5");
  await page.locator(".practice-goal-card").waitFor();
  await page.getByRole("heading", { name: "45 focused minutes" }).waitFor();
  assert.equal(await page.locator(".goal-ring strong").textContent(), "75%");
  assert.match(await page.locator(".practice-log-list").textContent(), /Practice timer/);

  // One chord flow, one entry.
  await page.evaluate(() => localStorage.setItem("bocal-instrument", "guitar"));
  await page.reload();
  await page.locator(".app-shell").waitFor();
  await page.waitForTimeout(300);
  await page.keyboard.press("2");
  await page.getByRole("button", { name: "Start flow" }).click();
  await page.waitForTimeout(1600);
  await page.getByRole("button", { name: "Pause flow" }).click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("bocal-practice-activity-v1") || "[]").length === 2);
  log = await readLog(page);
  assert.equal(log[0].type, "chords");
  assert.ok(log[0].seconds >= 1 && log[0].seconds < 30, `the flow logged its real time, ${log[0].seconds} s`);

  // Save everything, empty the device, bring it back.
  await page.evaluate(() => localStorage.setItem("bocal-lesson-note", "Breathe before the bridge"));
  await page.evaluate(takesInPage, "add");
  await page.keyboard.press("5");
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save backup" }).click();
  const download = await downloading;
  assert.match(download.suggestedFilename(), /^bocal-backup-.*\.json$/);
  const file = await download.path();
  await page.evaluate(takesInPage, "clear");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.locator(".app-shell").waitFor();
  await page.waitForTimeout(300);
  assert.deepEqual(await readLog(page), []);
  await page.keyboard.press("5");
  const reloaded = page.waitForEvent("load");
  await page.locator('.backup-card input[type="file"]').setInputFiles({ name: "bocal-backup.json", mimeType: "application/json", buffer: await readFile(file) });
  await page.locator(".backup-card").getByText("Restored.", { exact: true }).waitFor();
  await reloaded;
  assert.deepEqual((await readLog(page)).map((entry) => entry.id), log.map((entry) => entry.id));
  assert.equal(await page.evaluate(() => localStorage.getItem("bocal-lesson-note")), "Breathe before the bridge");
  assert.deepEqual(await page.evaluate(takesInPage, "read"), [{ name: "Warm-up", size: 5000 }]);

  assert.deepEqual(errors, [], "page errors");
  console.log("PASS practice record: timer survives a reload and counts, one entry per chord flow, backup and restore round trip");
} finally {
  await browser.close();
  await preview.close();
}
