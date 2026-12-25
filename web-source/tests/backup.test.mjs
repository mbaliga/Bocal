// The backup file: everything goes in, everything comes back, and restoring
// onto a device that already has practice adds to it.
import assert from "node:assert/strict";
import test from "node:test";

process.env.TZ = "UTC";

function installStorageStub(initial = {}, { failWrites = () => false } = {}) {
  const store = new Map(Object.entries(initial));
  globalThis.localStorage = {
    get length() { return store.size; },
    key: (index) => [...store.keys()][index] ?? null,
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      if (failWrites(key, value)) throw new Error("full");
      store.set(key, String(value));
    },
    removeItem: (key) => store.delete(key),
  };
  globalThis.window = { dispatchEvent: () => true };
  return store;
}

// Just enough IndexedDB for the recordings store: one object store keyed by id.
const takes = new Map();
function request(result) {
  const pending = {};
  queueMicrotask(() => { pending.result = result; pending.onsuccess?.(); });
  return pending;
}
globalThis.indexedDB = {
  open: () => request({
    objectStoreNames: { contains: () => true },
    close() {},
    transaction() {
      const transaction = { abort() {}, objectStore: () => ({
        getAll: () => request([...takes.values()]),
        get: (id) => request(takes.get(id)),
        put: (take) => { takes.set(take.id, take); return request(take.id); },
        delete: (id) => { takes.delete(id); return request(undefined); },
      }) };
      setTimeout(() => transaction.oncomplete?.(), 0);
      return transaction;
    },
  }),
};
installStorageStub();

const { buildBackup, createBackup, mergeStoredValue, parseBackup, restoreBackup } = await import("../app/backup.ts");
const { parsePracticeActivities, practiceSecondsByDay, parsePracticeHistory } = await import("../app/practice-data.ts");

const LOG = "bocal-practice-activity-v1";
const activity = (id, day, seconds = 600) => ({ id, capturedAt: `2026-03-${day}T10:00:00.000Z`, seconds, type: "tuning" });
const FULL = {
  [LOG]: JSON.stringify([activity("a2", "05"), activity("a1", "04")]),
  "bocal-practice-history-v1": JSON.stringify({ "2025-12-01": { seconds: 3600, entries: 4, types: { rhythm: 3600 } } }),
  "bocal-song-wishlist-v1": JSON.stringify([{ id: "s1", title: "Body and Soul", addedAt: "2026-03-01T00:00:00.000Z", status: "studying", progress: 40 }]),
  "bocal-vocal-melodies-v1": JSON.stringify([{ id: "m1", name: "Mine" }]),
  "bocal-metronome-presets-v1": JSON.stringify([{ id: "p1", name: "Slow swing" }]),
  "bocal-coach-plan-v1": JSON.stringify({ coachName: "Ana", capabilities: ["Pitch and tuning"] }),
  "bocal-vocal-range-v1": JSON.stringify({ low: 48, high: 72 }),
  "bocal-lesson-note": "Breathe before the bridge \u266d",
  "bocal-weekly-goal-minutes": "90",
};
const bytes = Uint8Array.from({ length: 70_000 }, (_, index) => (index * 31) % 256);
const take = (id, extra = {}) => ({ id, name: `Take ${id}`, createdAt: "2026-03-05T10:00:00.000Z", seconds: 12.5, mime: "audio/webm;codecs=opus", blob: new Blob([bytes], { type: "audio/webm;codecs=opus" }), tags: ["lesson"], notes: "Nice tone", ...extra });

test("a full backup restores every value and recording on an empty device", async () => {
  installStorageStub({ ...FULL, "bocal-practice-timer-v1": '{"startedAt":1,"seenAt":1}', "someone-else": "x" });
  takes.clear();
  takes.set("t1", take("t1", { kind: "vocal" }));
  const { file, takesLeftOut } = await createBackup();
  assert.equal(takesLeftOut, 0);
  assert.match(file.name, /^bocal-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const text = await file.text();
  assert.doesNotMatch(text, /practice-timer|someone-else/);

  const store = installStorageStub();
  takes.clear();
  assert.deepEqual(await restoreBackup(parseBackup(text)), { saved: true, takesFailed: 0 });
  assert.deepEqual(Object.fromEntries([...store].map(([key, value]) => [key, key === LOG || value.startsWith("{") ? JSON.parse(value) : value])),
    Object.fromEntries(Object.entries(FULL).map(([key, value]) => [key, key === LOG || value.startsWith("{") ? JSON.parse(value) : value])));
  const restored = takes.get("t1");
  assert.deepEqual(new Uint8Array(await restored.blob.arrayBuffer()), bytes);
  assert.equal(restored.blob.type, "audio/webm;codecs=opus");
  assert.deepEqual([restored.name, restored.createdAt, restored.seconds, restored.tags, restored.notes, restored.kind], ["Take t1", "2026-03-05T10:00:00.000Z", 12.5, ["lesson"], "Nice tone", "vocal"]);
});

test("restoring adds to what is already there, and twice is the same as once", async () => {
  installStorageStub(FULL);
  takes.clear();
  takes.set("t1", take("t1"));
  const backup = parseBackup(await (await createBackup()).file.text());
  const store = installStorageStub({
    [LOG]: JSON.stringify([activity("a3", "06"), activity("a1", "04")]),
    "bocal-song-wishlist-v1": JSON.stringify([{ id: "s9", title: "Mine", addedAt: "2026-03-06T00:00:00.000Z", status: "wishlist" }]),
  });
  takes.clear();
  takes.set("t1", take("t1", { name: "Renamed here" }));
  takes.set("t2", take("t2"));
  await restoreBackup(backup);
  await restoreBackup(backup);
  assert.deepEqual(parsePracticeActivities(store.get(LOG)).map((entry) => entry.id), ["a3", "a2", "a1"]);
  assert.deepEqual(JSON.parse(store.get("bocal-song-wishlist-v1")).map((song) => song.id), ["s9", "s1"]);
  assert.equal(takes.get("t1").name, "Renamed here");
  assert.equal(takes.size, 2);
  assert.equal(practiceSecondsByDay([], parsePracticeHistory(store.get("bocal-practice-history-v1"))).get("2025-12-01"), 3600);
});

test("a day this device already keeps as a total is not added again", async () => {
  const store = installStorageStub({ "bocal-practice-history-v1": JSON.stringify({ "2026-03-04": { seconds: 600, entries: 1, types: { tuning: 600 } } }) });
  await restoreBackup({ values: { [LOG]: JSON.stringify([activity("a1", "04")]) }, takes: [] });
  assert.deepEqual(JSON.parse(store.get(LOG)), []);
});

test("nothing changes when the device runs out of space", async () => {
  let writes = 0;
  const store = installStorageStub({ "bocal-lesson-note": "mine" }, { failWrites: (key, value) => value !== "mine" && ++writes > 3 });
  const result = await restoreBackup({ values: { "bocal-lesson-note": "theirs", ...FULL }, takes: [] });
  assert.deepEqual(result, { saved: false, takesFailed: 0 });
  assert.deepEqual([...store], [["bocal-lesson-note", "mine"]]);
});

test("recordings that do not fit are counted, never dropped in silence", async () => {
  const all = [take("big", { blob: new Blob([new Uint8Array(400_000)]) }), take("small")];
  const { text, takesLeftOut } = await buildBackup({}, all, 200_000);
  assert.equal(takesLeftOut, 1);
  assert.ok(text.length <= 200_000);
  assert.deepEqual(parseBackup(text).takes.map((item) => item.id), ["small"]);
});

test("other files are refused and stray values are left out", () => {
  for (const text of ["", "null", "[]", "{}", '{"schemaVersion":2,"activities":[]}', '{"kind":"bocal-backup","schemaVersion":9,"values":{}}', '{"kind":"bocal-backup","schemaVersion":1,"values":[]}']) assert.equal(parseBackup(text), null);
  const parsed = parseBackup(JSON.stringify({ kind: "bocal-backup", schemaVersion: 1, values: { "bocal-theme": "light", other: "x", "bocal-lesson-note": 4 }, takes: [{ id: "x" }] }));
  assert.deepEqual(parsed, { values: { "bocal-theme": "light" }, takes: [] });
});

test("lists with ids are joined; single values take the file's", () => {
  assert.equal(mergeStoredValue(null, "a"), "a");
  assert.equal(mergeStoredValue("mine", "theirs"), "theirs");
  assert.equal(mergeStoredValue("60", "90"), "90");
  assert.deepEqual(JSON.parse(mergeStoredValue('{"v":1,"runs":[{"id":"a"}],"only":2}', '{"v":1,"runs":[{"id":"b"}]}')), { v: 1, runs: [{ id: "a" }, { id: "b" }], only: 2 });
});
