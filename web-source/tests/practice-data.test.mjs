import assert from "node:assert/strict";
import test from "node:test";

// practice-data.ts's write helpers touch `window`/`localStorage` guarded by
// `typeof window === "undefined"` checks, so a minimal in-memory stub lets
// the persistence round-trip run under plain Node without a DOM.
function installStorageStub() {
  const store = new Map();
  const events = [];
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
  globalThis.window = {
    dispatchEvent: (event) => events.push(event?.type),
  };
  return { store, events };
}
installStorageStub();

const {
  parsePracticeActivities,
  recordPracticeActivity,
  updatePracticeActivity,
  deletePracticeActivity,
  parseSongWishlist,
  addSongWish,
  updateSongWish,
  practiceSpanForHost,
  PRACTICE_ACTIVITY_STORAGE_KEY,
  SONG_WISHLIST_STORAGE_KEY,
} = await import("../app/practice-data.ts");

// ---------------------------------------------------------------------------
// parsePracticeActivities
// ---------------------------------------------------------------------------

test("parsePracticeActivities returns [] for missing, null, or malformed input", () => {
  assert.deepEqual(parsePracticeActivities(null), []);
  assert.deepEqual(parsePracticeActivities(undefined), []);
  assert.deepEqual(parsePracticeActivities(""), []);
  assert.deepEqual(parsePracticeActivities("not json"), []);
  assert.deepEqual(parsePracticeActivities("{}"), []); // object, not an array
  assert.deepEqual(parsePracticeActivities("null"), []);
  assert.deepEqual(parsePracticeActivities("42"), []);
});

test("parsePracticeActivities drops entries missing required fields or with an unknown type", () => {
  const valid = { id: "a1", capturedAt: "2026-01-01T00:00:00.000Z", seconds: 60, type: "tuning" };
  const missingSeconds = { id: "a2", capturedAt: "2026-01-01T00:00:00.000Z", type: "tuning" };
  const badType = { id: "a3", capturedAt: "2026-01-01T00:00:00.000Z", seconds: 10, type: "juggling" };
  const notObject = "just a string";
  const result = parsePracticeActivities(JSON.stringify([valid, missingSeconds, badType, notObject, null]));
  assert.deepEqual(result, [valid]);
});

test("parsePracticeActivities accepts every known activity type", () => {
  const types = ["tuning", "fingering", "rhythm", "chords", "analysis", "repertoire", "session", "vocal"];
  const entries = types.map((type, i) => ({ id: `id-${i}`, capturedAt: "2026-01-01T00:00:00.000Z", seconds: 1, type }));
  const result = parsePracticeActivities(JSON.stringify(entries));
  assert.equal(result.length, types.length);
});

// ---------------------------------------------------------------------------
// recordPracticeActivity
// ---------------------------------------------------------------------------

test("recordPracticeActivity writes a rounded, clamped entry and dispatches an event", () => {
  const { store, events } = installStorageStub();
  recordPracticeActivity({ type: "rhythm", seconds: 12.6, instrumentId: "alto-sax" });
  const saved = parsePracticeActivities(store.get(PRACTICE_ACTIVITY_STORAGE_KEY));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].seconds, 13); // rounded
  assert.equal(saved[0].type, "rhythm");
  assert.equal(saved[0].instrumentId, "alto-sax");
  assert.equal(typeof saved[0].id, "string");
  assert.ok(events.includes("bocal-practice-activity"));
});

test("Vocal warm-up activity is accepted and stored with its instrument and completed steps", () => {
  const { store } = installStorageStub();
  recordPracticeActivity({ type: "vocal", seconds: 94, instrumentId: "vocal", notes: ["Sustain", "Glide"], label: "Vocal warm-up" });
  const [saved] = parsePracticeActivities(store.get(PRACTICE_ACTIVITY_STORAGE_KEY));
  assert.equal(saved.type, "vocal");
  assert.equal(saved.instrumentId, "vocal");
  assert.deepEqual(saved.notes, ["Sustain", "Glide"]);
});

test("recordPracticeActivity clamps negative seconds to zero and prepends newest-first", () => {
  const { store } = installStorageStub();
  recordPracticeActivity({ type: "tuning", seconds: -5 });
  recordPracticeActivity({ type: "chords", seconds: 30 });
  const saved = parsePracticeActivities(store.get(PRACTICE_ACTIVITY_STORAGE_KEY));
  assert.equal(saved.length, 2);
  assert.equal(saved[0].type, "chords"); // most recent first
  assert.equal(saved[1].seconds, 0);
});

test("recordPracticeActivity caps stored history at 360 entries", () => {
  const { store } = installStorageStub();
  for (let i = 0; i < 365; i += 1) {
    recordPracticeActivity({ type: "session", seconds: 1, id: `cap-${i}`, capturedAt: `2026-01-01T00:00:${String(i % 60).padStart(2, "0")}.000Z` });
  }
  const saved = parsePracticeActivities(store.get(PRACTICE_ACTIVITY_STORAGE_KEY));
  assert.equal(saved.length, 360);
});

// ---------------------------------------------------------------------------
// updatePracticeActivity / deletePracticeActivity -- practice log depth (W2-C)
// ---------------------------------------------------------------------------

test("updatePracticeActivity renames a logged activity's label and dispatches the event", () => {
  const { store, events } = installStorageStub();
  recordPracticeActivity({ id: "a1", capturedAt: "2026-01-01T00:00:00.000Z", type: "rhythm", seconds: 30, label: "Metronome" });
  events.length = 0;
  updatePracticeActivity("a1", { label: "Warm-up run" });
  const saved = parsePracticeActivities(store.get(PRACTICE_ACTIVITY_STORAGE_KEY));
  assert.equal(saved[0].label, "Warm-up run");
  assert.ok(events.includes("bocal-practice-activity"));
});

test("updatePracticeActivity trims/caps the new label and treats a blank label as clearing it", () => {
  const { store } = installStorageStub();
  recordPracticeActivity({ id: "a1", capturedAt: "2026-01-01T00:00:00.000Z", type: "tuning", seconds: 10, label: "Old" });
  updatePracticeActivity("a1", { label: `  ${"x".repeat(120)}  ` });
  let saved = parsePracticeActivities(store.get(PRACTICE_ACTIVITY_STORAGE_KEY));
  assert.equal(saved[0].label.length, 80);
  updatePracticeActivity("a1", { label: "   " });
  saved = parsePracticeActivities(store.get(PRACTICE_ACTIVITY_STORAGE_KEY));
  assert.equal(saved[0].label, undefined);
});

test("updatePracticeActivity never touches type, seconds or capturedAt, and is a no-op for an unknown id", () => {
  const { store } = installStorageStub();
  recordPracticeActivity({ id: "a1", capturedAt: "2026-01-01T00:00:00.000Z", type: "chords", seconds: 42 });
  const before = store.get(PRACTICE_ACTIVITY_STORAGE_KEY);
  updatePracticeActivity("does-not-exist", { label: "Ghost" });
  assert.deepEqual(JSON.parse(store.get(PRACTICE_ACTIVITY_STORAGE_KEY)), JSON.parse(before));

  updatePracticeActivity("a1", { label: "Renamed" });
  const saved = parsePracticeActivities(store.get(PRACTICE_ACTIVITY_STORAGE_KEY));
  assert.equal(saved[0].type, "chords");
  assert.equal(saved[0].seconds, 42);
  assert.equal(saved[0].capturedAt, "2026-01-01T00:00:00.000Z");
});

test("deletePracticeActivity removes only the matching entry and dispatches the event", () => {
  const { store, events } = installStorageStub();
  recordPracticeActivity({ id: "a1", capturedAt: "2026-01-01T00:00:00.000Z", type: "rhythm", seconds: 10 });
  recordPracticeActivity({ id: "a2", capturedAt: "2026-01-01T00:00:01.000Z", type: "tuning", seconds: 20 });
  events.length = 0;
  deletePracticeActivity("a1");
  const saved = parsePracticeActivities(store.get(PRACTICE_ACTIVITY_STORAGE_KEY));
  assert.deepEqual(saved.map((activity) => activity.id), ["a2"]);
  assert.ok(events.includes("bocal-practice-activity"));
});

test("deletePracticeActivity is a no-op for an unknown id", () => {
  const { store } = installStorageStub();
  recordPracticeActivity({ id: "a1", capturedAt: "2026-01-01T00:00:00.000Z", type: "rhythm", seconds: 10 });
  const before = store.get(PRACTICE_ACTIVITY_STORAGE_KEY);
  deletePracticeActivity("does-not-exist");
  assert.deepEqual(JSON.parse(store.get(PRACTICE_ACTIVITY_STORAGE_KEY)), JSON.parse(before));
});

// ---------------------------------------------------------------------------
// parseSongWishlist / addSongWish / updateSongWish
// ---------------------------------------------------------------------------

test("parseSongWishlist returns [] for malformed input and filters bad entries", () => {
  assert.deepEqual(parseSongWishlist(null), []);
  assert.deepEqual(parseSongWishlist("{}"), []);
  const valid = { id: "w1", title: "Take Five", addedAt: "2026-01-01T00:00:00.000Z", status: "wishlist" };
  const badStatus = { id: "w2", title: "Bad", addedAt: "2026-01-01T00:00:00.000Z", status: "done" };
  assert.deepEqual(parseSongWishlist(JSON.stringify([valid, badStatus])), [valid]);
});

test("addSongWish trims/collapses whitespace, caps length, and ignores an empty title", () => {
  const { store } = installStorageStub();
  addSongWish("  Take   Five  ");
  addSongWish("");
  addSongWish("   ");
  const saved = parseSongWishlist(store.get(SONG_WISHLIST_STORAGE_KEY));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].title, "Take Five");
  assert.equal(saved[0].status, "wishlist");
  assert.equal(saved[0].progress, 0);
});

test("addSongWish caps the wishlist at 60 entries", () => {
  const { store } = installStorageStub();
  for (let i = 0; i < 65; i += 1) addSongWish(`Song ${i}`);
  const saved = parseSongWishlist(store.get(SONG_WISHLIST_STORAGE_KEY));
  assert.equal(saved.length, 60);
});

test("updateSongWish patches status/instrument and clamps progress to 0-100", () => {
  const { store } = installStorageStub();
  addSongWish("Autumn Leaves");
  const [{ id }] = parseSongWishlist(store.get(SONG_WISHLIST_STORAGE_KEY));
  updateSongWish(id, { status: "studying", progress: 150 });
  let saved = parseSongWishlist(store.get(SONG_WISHLIST_STORAGE_KEY));
  assert.equal(saved[0].status, "studying");
  assert.equal(saved[0].progress, 100);
  assert.equal(typeof saved[0].updatedAt, "string");

  updateSongWish(id, { progress: -20 });
  saved = parseSongWishlist(store.get(SONG_WISHLIST_STORAGE_KEY));
  assert.equal(saved[0].progress, 0);
});

test("updateSongWish is a no-op for an unknown id", () => {
  const { store } = installStorageStub();
  addSongWish("Blue Bossa");
  const before = store.get(SONG_WISHLIST_STORAGE_KEY);
  updateSongWish("does-not-exist", { status: "studying" });
  const after = store.get(SONG_WISHLIST_STORAGE_KEY);
  assert.deepEqual(JSON.parse(before), JSON.parse(after));
});

// ---------------------------------------------------------------------------
// rhythm feed hand-off (Android host only)
// ---------------------------------------------------------------------------

test("practiceSpanForHost turns an ended activity into start/end times, and skips empty ones", () => {
  assert.deepEqual(
    practiceSpanForHost({ capturedAt: "2026-01-01T10:30:00.000Z", seconds: 90 }),
    { startMs: Date.parse("2026-01-01T10:28:30.000Z"), endMs: Date.parse("2026-01-01T10:30:00.000Z") },
  );
  assert.equal(practiceSpanForHost({ capturedAt: "2026-01-01T10:30:00.000Z", seconds: 0 }), null);
  assert.equal(practiceSpanForHost({ capturedAt: "not a date", seconds: 30 }), null);
});

test("recordPracticeActivity hands only the two times to the Android host", () => {
  installStorageStub();
  const calls = [];
  globalThis.window.bocalHost = { rhythmPracticeEnded: (...args) => { calls.push(args); return true; } };
  recordPracticeActivity({ id: "r1", capturedAt: "2026-01-01T10:00:00.000Z", type: "chords", seconds: 60, instrumentId: "guitar", notes: ["C4"], label: "Secret song" });
  assert.deepEqual(calls, [[Date.parse("2026-01-01T09:59:00.000Z"), Date.parse("2026-01-01T10:00:00.000Z")]]);
  assert.ok(calls[0].every((value) => typeof value === "number"));
});

test("recordPracticeActivity still logs when the host bridge is missing or throws", () => {
  const { store } = installStorageStub();
  recordPracticeActivity({ id: "n1", capturedAt: "2026-01-01T10:00:00.000Z", type: "rhythm", seconds: 30 });
  globalThis.window.bocalHost = { rhythmPracticeEnded: () => { throw new Error("bridge gone"); } };
  recordPracticeActivity({ id: "n2", capturedAt: "2026-01-01T10:01:00.000Z", type: "rhythm", seconds: 30 });
  assert.equal(parsePracticeActivities(store.get(PRACTICE_ACTIVITY_STORAGE_KEY)).length, 2);
});
