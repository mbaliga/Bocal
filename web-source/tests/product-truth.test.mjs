import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("tuner starts blank and exposes its lock policy", async () => {
  // The tuner's audio/tracker state (useTuner.ts) and its readout JSX
  // (TunerView.tsx) moved out of page.tsx in the tuner-structure rework --
  // see tuner.md's "page.tsx is a 1619-line god component" -- so this reads
  // all three rather than assuming everything still lives in page.tsx.
  const source = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  const useTuner = await readFile(new URL("../app/useTuner.ts", import.meta.url), "utf8");
  const tunerView = await readFile(new URL("../app/TunerView.tsx", import.meta.url), "utf8");
  const engine = await readFile(new URL("../app/pitch-engine.ts", import.meta.url), "utf8");
  assert.match(useTuner, /useState<PitchReading \| null>\(null\)/);
  // The lock policy line used to be a fixed "3-frame lock · 550 ms dropout
  // hold". It now reflects the player's Sensitivity/Damping choice, so the
  // check is that the readout is wired to those presets (and that their
  // *default* choice -- medium/normal -- still resolves to the same numbers
  // the tuner always shipped with) rather than a literal string match.
  // Since the clarity review it is plain words in a "How the tuner decides"
  // disclosure rather than "Noise gate · N-frame lock · N ms dropout hold".
  assert.match(tunerView, /It shows a note after \{SENSITIVITY_PRESETS\[sensitivity\]\.acquireFrames\} matching readings in a row, and keeps it on screen for \{DAMPING_PRESETS\[damping\]\.holdMs\} ms if the sound drops out\./);
  assert.doesNotMatch(tunerView, /dropout hold|lock threshold/);
  assert.match(engine, /medium: \{ acquireFrames: 3, switchFrames: 3, minimumConfidence: 0\.88 \}/);
  assert.match(engine, /normal: \{ holdMs: 550, smoothingAlpha: 0\.22, smoothingAlphaHigh: 0\.34 \}/);
  assert.doesNotMatch(source, /You tend to arrive slightly flat/);
  assert.doesNotMatch(source, /hz: 261\.1/);
  assert.doesNotMatch(tunerView, /You tend to arrive slightly flat/);
  assert.doesNotMatch(tunerView, /hz: 261\.1/);
});

test("practice reporting uses recorded evidence instead of demo statistics", async () => {
  const source = await readFile(new URL("../app\/PracticeTools.tsx", import.meta.url), "utf8");
  assert.match(source, /Bocal skill rating/);
  assert.match(source, /The same saved data always produces the same result/);
  assert.doesNotMatch(source, /const WEEK/);
  assert.doesNotMatch(source, /\+18%/);
});

test("the sax lab offers explicit front, side, and back inspections", async () => {
  const source = await readFile(new URL("../app/SaxophoneLab.tsx", import.meta.url), "utf8");
  for (const label of ["Player", "Left controls", "Right controls", "Thumb / back"]) {
    assert.match(source, new RegExp(label.replace("/", "\\/")));
  }
  assert.match(source, /left hand operates the upper section and the right hand the lower section/i);
});

test("the licensed sax model owns the fingering targets", async () => {
  const lab = await readFile(new URL("../app/SaxophoneLab.tsx", import.meta.url), "utf8");
  const canvas = await readFile(new URL("../app/ImportedInstrumentCanvas.tsx", import.meta.url), "utf8");
  const styles = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(lab, /src="\/models\/saxophone-alto\.glb"/);
  // Baritone's low A key was added to SAX_KEYS for the 2D chart (fingering
  // charts don't need a 3D mesh position), but the alto model has no such
  // key, so the 3D canvas gets SAX_KEYS filtered to what the model actually
  // has -- see SAX_3D_KEYS's declaration in SaxophoneLab.tsx.
  assert.match(lab, /const SAX_3D_KEYS = SAX_KEYS\.filter\(\(key\) => key\.id !== "lowA"\);/);
  assert.match(lab, /fingeringMarkers=\{SAX_3D_KEYS\}/);
  assert.match(lab, /activeMarkerIds=\{activeKeys\}/);
  assert.doesNotMatch(lab, /Saxophone model mode/);
  assert.match(canvas, /fingeringMarkers/);
  assert.match(canvas, /markerBelongsInView/);
  assert.match(styles, /bocal-alto-sax-cinematic\.webp/);
});

test("spatial learning keeps active contacts visible with key-only glow", async () => {
  const lab = await readFile(new URL("../app/SaxophoneLab.tsx", import.meta.url), "utf8");
  const canvas = await readFile(new URL("../app/ImportedInstrumentCanvas.tsx", import.meta.url), "utf8");
  assert.match(lab, /Key glow/);
  assert.match(lab, /Bronze study · glows sit on the model&apos;s keys/);
  assert.match(canvas, /\(active \|\| showFingeringGuides\)/);
  assert.match(canvas, /CanvasTexture/);
  assert.match(canvas, /SpriteMaterial/);
  assert.doesNotMatch(canvas, /buildPhantomHands|TubeGeometry|CylinderGeometry|showPhantomHands/);
});

test("every imported learning model uses the legible bronze study finish", async () => {
  const canvas = await readFile(new URL("../app/ImportedInstrumentCanvas.tsx", import.meta.url), "utf8");
  const saxLab = await readFile(new URL("../app/SaxophoneLab.tsx", import.meta.url), "utf8");
  const oboeLab = await readFile(new URL("../app/OboeLab.tsx", import.meta.url), "utf8");
  assert.match(canvas, /bronzeStudyMaterial/);
  assert.match(canvas, /bocalBronzeStudy/);
  assert.match(canvas, /0xd7a94d/);
  assert.match(canvas, /0xa66d2d/);
  assert.match(saxLab, /Bronze study finish/);
  assert.match(oboeLab, /Uniform bronze study/);
});

test("first run uses an immersive instrument gallery and replayable onboarding", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  // The settings overlay ("Replay the onboarding guide" lives on it) moved
  // out to DownloadCenter.tsx -- see tuner.md's "page.tsx is a 1619-line god
  // component".
  const downloadCenter = await readFile(new URL("../app/DownloadCenter.tsx", import.meta.url), "utf8");
  const experience = await readFile(new URL("../app/InstrumentExperience.tsx", import.meta.url), "utf8");
  assert.match(page, /InstrumentPickerExperience/);
  assert.match(downloadCenter, /Replay the onboarding guide/);
  assert.match(experience, /What are you playing today\?/);
  // Every gallery entry has to say what a player actually gets. Flute and
  // bassoon have a 2D fingering chart but no licensed 3D model, and say so;
  // the clarinet now ships the same way -- its old "Not shipping" status
  // was already false the day the chart made it a real instrument in the
  // app, since a 2D chart needs no licensed model at all.
  // Each entry now leads with what the player gets ("Tuner + ..."); the
  // caveat follows. The clarinet's "3D model not licensed" read as a warning
  // about the app, so it says what flute and bassoon say.
  assert.match(experience, /Tuner \+ fingering chart · no 3D model yet/);
  assert.equal((experience.match(/Tuner \+ fingering chart · no 3D model yet/g) ?? []).length, 3);
  assert.doesNotMatch(experience, /Not shipping · commercial licence required/);
  assert.match(experience, /availableId: "clarinet"/);
  // The "Learn" onboarding step used to show identical "rotate the
  // instrument" / "3D key map" copy to every instrument, including the ones
  // with only a 2D chart or no model at all. It is now a function of
  // labTier: assert that all four tier variants exist and that the old
  // universal copy is gone, rather than pinning one literal string for
  // every instrument.
  assert.match(experience, /LEARN_STEP_BY_TIER/);
  assert.match(experience, /Watch the right keys light up/);
  assert.match(experience, /See exactly which keys to press on a chart/);
  assert.match(experience, /Turn the model and tap a part to learn it/);
  assert.match(experience, /Tune each string, then follow colour-coded chords/);
  assert.match(experience, /onboarding-whats-inside/);
  assert.doesNotMatch(experience, /ghost-palm|Hand guide|See the grip/);
});

test("landscape navigation can sit on either side and persists locally", async () => {
  const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  // The "Landscape navigation" radiogroup lives in the settings overlay,
  // moved out to DownloadCenter.tsx; the storage key itself is declared
  // once in storage-keys.ts and imported by page.tsx.
  const downloadCenter = await readFile(new URL("../app/DownloadCenter.tsx", import.meta.url), "utf8");
  const storageKeys = await readFile(new URL("../app/storage-keys.ts", import.meta.url), "utf8");
  const styles = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(storageKeys, /export const NAVIGATION_SIDE_STORAGE_KEY = "bocal-navigation-side"/);
  assert.match(downloadCenter, /Landscape navigation side/);
  assert.match(page, /nav-\$\{railSide\}/);
  assert.match(styles, /@media \(min-width: 681px\)/);
  assert.match(styles, /\.side-rail \{ display: none; \}/);
  assert.match(styles, /\.nav-right \.mobile-nav/);
  assert.match(styles, /\.mobile-nav button\.is-active/);
});

test("analysis exposes local waveform, spectrum, and take recording without fake grading", async () => {
  const source = await readFile(new URL("../app/AnalysisView.tsx", import.meta.url), "utf8");
  assert.match(source, /Waveform/);
  assert.match(source, /Spectrum/);
  assert.match(source, /MediaRecorder/);
  assert.match(source, /doesn’t grade your tone/i);
  assert.match(source, /recorded takes stay on this device/i);
});

test("harmonics view no longer claims tone quality (embouchure/reed) from partial cents drift", async () => {
  const source = await readFile(new URL("../app/AnalysisView.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /embouchure/i);
  assert.doesNotMatch(source, /reed fighting/i);
});

test("tuner exposes a calibrated tone generator and precision choices", async () => {
  const source = await readFile(new URL("../app/ToneGenerator.tsx", import.meta.url), "utf8");
  // The precision picker is part of the tuner readout, moved out to
  // TunerView.tsx.
  const tunerView = await readFile(new URL("../app/TunerView.tsx", import.meta.url), "utf8");
  assert.match(source, /targetHzFor/);
  assert.match(source, /Array\.from\(\{ length: 8/);
  assert.match(source, /Waveform|waveform/);
  assert.match(source, /Synthetic reference voice/);
  assert.match(tunerView, /Ultra ±2¢/);
  // The ¢ sign is explained once, under the cents scale.
  assert.match(tunerView, /Cents \(¢\) off the note\. 100 cents make one semitone\./);
});

test("practice tools include measured metronome drills, goals, coach mode and song progress", async () => {
  // PulseView (the metronome drills) moved out to its own module -- see
  // PulseView.tsx -- so this reads both files rather than assuming
  // everything still lives in PracticeTools.tsx.
  const source = await readFile(new URL("../app/PracticeTools.tsx", import.meta.url), "utf8");
  const pulse = await readFile(new URL("../app/PulseView.tsx", import.meta.url), "utf8");
  const data = await readFile(new URL("../app/practice-data.ts", import.meta.url), "utf8");
  assert.match(pulse, /Silent-bar drill/);
  assert.match(pulse, /Count-in/);
  assert.match(pulse, /Save the feel/);
  assert.match(source, /Gentle goal/);
  assert.match(source, /Coach mode/);
  assert.match(source, /Export brief/);
  assert.match(source, /onProgress/);
  assert.match(data, /updateSongWish/);
});

test("the served handoff describes exactly as many instruments as the app ships", async () => {
  const instrumentsSource = await readFile(new URL("../app/instruments.ts", import.meta.url), "utf8");
  const orderMatch = instrumentsSource.match(/export const INSTRUMENT_ORDER: InstrumentId\[\] = \[([\s\S]*?)\];/);
  assert.ok(orderMatch, "INSTRUMENT_ORDER must be found in instruments.ts");
  const instrumentCount = orderMatch[1].split(",").map((entry) => entry.trim()).filter(Boolean).length;

  const handoff = await readFile(new URL("../public/downloads/BOCAL_HANDOFF.md", import.meta.url), "utf8");
  // Count instrument rows in the §2 table (every row has either "Yes" or
  // "String tuner" in the Tuner column) rather than pinning a literal
  // instrument count in prose, so this test breaks the moment the table and
  // the app's real instrument list diverge again.
  const tableRows = handoff.split("\n").filter((line) => /^\|.*\|\s*(Yes|String tuner)\s*\|/.test(line));
  assert.equal(tableRows.length, instrumentCount);
  assert.ok(instrumentCount >= 10, "sanity: the app should still list at least the ten known instruments");

  // The handoff served in-app must be the same document as the canonical one
  // in docs/, not a third divergent copy.
  const docsHandoff = await readFile(new URL("../../docs/BOCAL_HANDOFF.md", import.meta.url), "utf8");
  assert.equal(handoff, docsHandoff);
});

test("analysis keeps more than one take and supports local take management", async () => {
  const source = await readFile(new URL("../app/AnalysisView.tsx", import.meta.url), "utf8");
  assert.match(source, /type RecordingTake/);
  assert.match(source, /Import audio/);
  assert.match(source, /Delete/);
  assert.match(source, /Loop/);
  assert.match(source, /playbackRate/);
  // visibleTakes is `takes` sorted/filtered for the take-library depth work
  // (tags, sort, filter) -- still the same locally-kept take list rendered
  // as a list, just no longer literally spelled "takes.map".
  assert.match(source, /(takes|visibleTakes)\.map/);
});

test("the lab tab is named for what the chosen instrument actually has, never a blanket \"3D lab\"", async () => {
  const source = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  // The literal must only survive inside the comment that explains its removal.
  const codeOnly = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(codeOnly, /["'`]3D lab["'`]/);
  assert.match(source, /function navLabelFor\(/);
  // One name for the destination on every instrument ("Lab"); the per-tier
  // names (Chart, Vocal, Strings) gave players several names for one place.
  assert.doesNotMatch(codeOnly, /return "(Chart|Vocal|Strings)"/);
  assert.match(source, /\{ id: "sax", label: "Lab"/);
});

test("Settings carries the licence notices of the open-source parts that ship", async () => {
  const { OPEN_SOURCE_NOTICES } = await import("../app/open-source-notices.ts");
  const settings = await readFile(new URL("../app/DownloadCenter.tsx", import.meta.url), "utf8");
  assert.match(settings, /OPEN_SOURCE_NOTICES\.map/);
  for (const [name, file] of [["React", "react"], ["three.js", "three"], ["Lucide icons", "lucide-react"]]) {
    const shipped = (await readFile(new URL(`../node_modules/${file}/LICENSE`, import.meta.url), "utf8")).trim();
    assert.equal(OPEN_SOURCE_NOTICES.find((notice) => notice.name === name)?.text, shipped, `${name}'s notice matches its package`);
  }
  assert.match(OPEN_SOURCE_NOTICES.find((notice) => notice.name.startsWith("Geist"))?.text ?? "", /SIL OPEN FONT LICENSE Version 1\.1/);
});

test("exports go through the shared save path, so none is a dead button in the Android app", async () => {
  for (const name of ["PracticeTools.tsx", "AnalysisView.tsx", "VocalTakes.tsx", "TranscribePanel.tsx", "exercise-library.ts"]) {
    const source = await readFile(new URL(`../app/${name}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /\.download\s*=/, `${name} makes its own download link`);
  }
});

test("project notes and planned instruments are hidden from the Android app and the hosted site", async () => {
  const settings = await readFile(new URL("../app/DownloadCenter.tsx", import.meta.url), "utf8");
  const picker = await readFile(new URL("../app/InstrumentExperience.tsx", import.meta.url), "utf8");
  const build = await readFile(new URL("../app/player-build.ts", import.meta.url), "utf8");
  assert.match(build, /window\.bocalHost/);
  assert.match(build, /meta\[name="bocal-build"\]\[content="site"\]/);
  assert.match(settings, /useState\(\(\) => !isPlayerBuild\(\)\)/);
  assert.match(picker, /\{!isPlayerBuild\(\) && <OtherInstrumentCollection \/>\}/);
  assert.match(settings, /\{showProjectNotes && <>/);
});
