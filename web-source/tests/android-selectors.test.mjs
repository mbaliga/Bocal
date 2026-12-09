// The Android instrumentation tests (android/app/src/androidTest) drive the
// web app through CSS selectors in evaluateJavascript strings, and they only
// run on an emulator in CI. A web-only rename once broke them (the header's
// settings button was renamed to "Settings" while an Android test still looked
// for "Open settings and handoff"). This catches that here, in seconds: every
// aria-label an Android test selects must exist in the web app's source.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

const androidTestDir = new URL("../../android/app/src/androidTest/java/com/bocal/music/", import.meta.url);
const appDir = new URL("../app/", import.meta.url);

async function readAll(dir, extensions) {
  const names = (await readdir(dir)).filter((name) => extensions.some((ext) => name.endsWith(ext)));
  return Promise.all(names.map((name) => readFile(new URL(name, dir), "utf8")));
}

test("every aria-label an Android test selects exists in the web app", async () => {
  const kotlin = (await readAll(androidTestDir, [".kt"])).join("\n");
  const app = (await readAll(appDir, [".tsx", ".ts"])).join("\n");
  const labels = [...kotlin.matchAll(/aria-label=\\"([^"\\]+)\\"/g)].map((match) => match[1]);
  assert.ok(labels.length > 0, "expected at least one aria-label selector in the Android tests");
  for (const label of labels) {
    assert.ok(app.includes(`aria-label="${label}"`), `Android test selects aria-label="${label}", which no longer exists in web-source/app`);
  }
});
