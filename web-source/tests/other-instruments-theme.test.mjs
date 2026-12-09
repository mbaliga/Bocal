import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("the wider instrument gallery is rich discovery, not an unsafe instrument selector", async () => {
  const experience = await readFile(new URL("../app/InstrumentExperience.tsx", import.meta.url), "utf8");
  const otherCollection = experience.match(/const OTHER_INSTRUMENTS:[\s\S]*?\n\];/);

  assert.ok(otherCollection, "other instrument collection is declared");
  assert.match(experience, /Woodwinds/);
  assert.match(experience, /label: "Vocal"/);
  // The "(N ready)" count was dropped from the deck headings: it counted
  // entries that say they have no 3D model as "ready".
  assert.doesNotMatch(experience, /\} ready\)/);
  assert.match(experience, /Other Instruments/);
  assert.doesNotMatch(otherCollection[0], /availableId/);
  for (const family of ["Bowed strings", "Fretted & plucked", "Brass", "Keyboards", "Percussion", "Electronic & MIDI"]) {
    assert.match(otherCollection[0], new RegExp(family.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
  assert.match(experience, /InstrumentId until each profile has a validated musical contract/);
});

test("appearance is persisted before paint and has semantic material tokens", async () => {
  // DownloadCenter (the settings/appearance panel) lives in its own module
  // and THEME_STORAGE_KEY's single declaration lives in storage-keys.ts.
  const [page, downloadCenter, storageKeys, layout, styles] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/DownloadCenter.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/storage-keys.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  ]);

  assert.match(storageKeys, /export const THEME_STORAGE_KEY = "bocal-theme"/);
  assert.match(page, /Switch to \$\{theme === "dark" \? "light" : "dark"\} appearance/);
  assert.match(downloadCenter, /Appearance/);
  assert.match(layout, /themeBootstrap/);
  assert.match(layout, /document\.documentElement\.dataset\.theme = theme/);
  assert.match(styles, /html\[data-theme="light"\]/);
  assert.match(styles, /--bocal-material-page/);
  assert.match(styles, /Light is a material inversion, not a colour inversion/);
});
