import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BUILT_IN_EXERCISES, allExercises, builtInExercisesFor } from "../app/exercise-library.ts";

test("built-in exercises follow the instrument: no wind drills for guitar or voice", () => {
  const ids = (list) => list.map((exercise) => exercise.id);
  assert.deepEqual(ids(builtInExercisesFor()), ids(BUILT_IN_EXERCISES), "no instrument: every built-in");
  assert.deepEqual(ids(builtInExercisesFor("alto-sax")), ids(BUILT_IN_EXERCISES), "a wind instrument keeps every built-in");
  for (const id of ["builtin-overtone-series", "builtin-register-slur"]) {
    assert.ok(!ids(builtInExercisesFor("guitar")).includes(id), `guitar: ${id}`);
    assert.ok(!ids(builtInExercisesFor("vocal")).includes(id), `vocal: ${id}`);
  }
  assert.ok(!ids(builtInExercisesFor("guitar")).includes("builtin-long-tones"), "guitar: no long tones");
  assert.ok(ids(builtInExercisesFor("vocal")).includes("builtin-long-tones"), "a singer keeps long tones");
  const mine = { ...BUILT_IN_EXERCISES[0], id: "user-1", builtIn: false };
  assert.equal(allExercises([mine], "guitar").at(-1).id, "user-1", "the player's own exercises are never filtered");
});

test("the mic level reads as a plain word, not a decibel figure", async () => {
  const { micLevelWord } = await import("../app/mic-level.ts");
  assert.equal(micLevelWord(-90), "Silent");
  assert.equal(micLevelWord(-45), "Quiet");
  assert.equal(micLevelWord(-25), "Good");
  assert.equal(micLevelWord(-3), "Loud");
});

test("player-facing copy drops pipeline codes and raw double dashes", async () => {
  const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
  const [setup, looks, lookPanel, sax, pulse, practice] = await Promise.all([
    read("../app/sax-setup-data.ts"),
    read("../app/model-looks.ts"),
    read("../app/ModelLookPanel.tsx"),
    read("../app/SaxophoneLab.tsx"),
    read("../app/PulseView.tsx"),
    read("../app/PracticeTools.tsx"),
  ]);
  assert.doesNotMatch(setup, /name: "[CEV]1 · /);
  assert.doesNotMatch(looks, /"Player POV"/);
  assert.doesNotMatch(lookPanel, /finish -- it/);
  assert.doesNotMatch(sax, /licensed geometry/);
  assert.doesNotMatch(sax, /<ArrowLeft size=\{15\} \/> Tuner/);
  // Visible hint copy in the Pulse controls has no " -- " asides left.
  for (const hint of pulse.match(/className="control-hint">[^<]*/g) ?? []) assert.doesNotMatch(hint, / -- /, hint);
  assert.doesNotMatch(pulse, /seeded, so the same preset|still on the audio clock/);
  // The guitar chord pattern is listed only for a guitarist.
  assert.match(practice, /instrumentId === "guitar" && <RepertoireRow title="Four-chord flow"/);
});
