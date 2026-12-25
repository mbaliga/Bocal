// The practice record: older sessions are never lost, a minute is counted
// once however many tools ran in it, and the header timer is part of it.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

process.env.TZ = "UTC";

function installStorageStub({ failWrites = () => false } = {}) {
  const store = new Map();
  globalThis.localStorage = {
    get length() { return store.size; },
    key: (index) => [...store.keys()][index] ?? null,
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      if (failWrites(key)) throw new Error("full");
      store.set(key, String(value));
    },
    removeItem: (key) => store.delete(key),
  };
  globalThis.window = { dispatchEvent: () => true };
  return store;
}
installStorageStub();

const data = await import("../app/practice-data.ts");
const timer = await import("../app/practice-timer.ts");
const { buildWidgetSnapshot, readWidgetStorage } = await import("../app/widget-snapshot.ts");
const { getRuntimeStatus, clearRuntimeStatus } = await import("../app/runtime-status.ts");
const LOG = data.PRACTICE_ACTIVITY_STORAGE_KEY;
const HISTORY = "bocal-practice-history-v1";
const log = (store) => data.parsePracticeActivities(store.get(LOG));
const totals = (store, type) => data.practiceSecondsByDay(log(store), data.parsePracticeHistory(store.get(HISTORY)), type);
const sum = (map) => Math.round([...map.values()].reduce((total, seconds) => total + seconds, 0));
const at = (text) => `2026-03-${text}.000Z`;

test("older sessions keep their minutes and their days when the detailed log is full", () => {
  const store = installStorageStub();
  for (let day = 1; day <= 20; day += 1) {
    data.recordPracticeActivity({ id: `old-${day}`, type: "tuning", seconds: 600, capturedAt: at(`${String(day).padStart(2, "0")}T10:00:00`) });
  }
  for (let index = 0; index < 400; index += 1) {
    data.recordPracticeActivity({ id: `new-${index}`, type: "chords", seconds: 7, capturedAt: new Date(Date.parse(at("21T09:00:00")) + index * 7000).toISOString() });
  }
  assert.equal(log(store).length, data.MAX_DETAILED_ACTIVITIES);
  assert.ok(!log(store).some((activity) => activity.id === "old-1"), "the oldest entries left the detailed log");
  const days = totals(store);
  for (let day = 1; day <= 20; day += 1) assert.equal(days.get(`2026-03-${String(day).padStart(2, "0")}`), 600);
  assert.equal(Math.round(days.get("2026-03-21")), 2800);
  assert.equal(sum(totals(store, "tuning")), 12000);
  assert.equal(sum(totals(store, "chords")), 2800);
  const history = data.parsePracticeHistory(store.get(HISTORY));
  assert.equal(Object.values(history).reduce((count, day) => count + day.entries, 0), 60);
});

test("the older totals reach the widgets", () => {
  const store = installStorageStub();
  store.set(HISTORY, JSON.stringify({ "2026-03-04": { seconds: 900, entries: 2, types: { rhythm: 300 } } }));
  const snapshot = buildWidgetSnapshot({ ...readWidgetStorage(localStorage), now: new Date(at("05T12:00:00")), instrumentId: "alto-sax", labLabel: "Lab", referenceHz: 440, temperament: "Equal" });
  assert.deepEqual(snapshot.days.at(-2), { date: "2026-03-04", seconds: 900, pulseSeconds: 300, timerSeconds: 0 });
});

test("tools that run at the same time count once, in the log and for the Android host", () => {
  const store = installStorageStub();
  const handed = [];
  globalThis.window.bocalHost = { rhythmPracticeEnded: (start, end) => { handed.push([start, end]); return true; } };
  // A ten-minute drill, the tuner that listened to it, and the header timer around both.
  data.recordPracticeActivity({ type: "tuning", seconds: 600, capturedAt: at("02T10:12:00") });
  data.recordPracticeActivity({ type: "tuning", seconds: 660, capturedAt: at("02T10:12:30") });
  data.recordPracticeActivity({ type: "session", seconds: 1200, capturedAt: at("02T10:20:00") });
  assert.equal(totals(store).get("2026-03-02"), 1200);
  assert.equal(totals(store, "tuning").get("2026-03-02"), 660);
  assert.equal(handed.length, 3);
  assert.equal(handed.reduce((total, [start, end]) => total + (end - start) / 1000, 0), 1200);
  // Nothing new: no session is handed over.
  data.recordPracticeActivity({ type: "rhythm", seconds: 60, capturedAt: at("02T10:10:00") });
  assert.equal(handed.length, 3);
});

test("practice across midnight counts on both days", () => {
  const store = installStorageStub();
  data.recordPracticeActivity({ type: "rhythm", seconds: 1200, capturedAt: at("03T00:05:00") });
  assert.deepEqual([...totals(store)], [["2026-03-02", 900], ["2026-03-03", 300]]);
});

test("only the stretches that were played are logged", () => {
  const store = installStorageStub();
  const heard = [];
  // Notes for 20 s, a breath, 10 s more, two minutes of silence, then 30 s.
  for (let now = 0; now <= 20_000; now += 50) data.extendRuns(heard, now, 3000);
  for (let now = 22_000; now <= 32_000; now += 50) data.extendRuns(heard, now, 3000);
  for (let now = 152_000; now <= 182_000; now += 50) data.extendRuns(heard, now, 3000);
  assert.deepEqual(data.stretchesBefore(heard, 190_000), [[-190, -158], [-38, -8]]);
  data.recordPracticeActivity({ type: "tuning", seconds: 0, stretches: data.stretchesBefore(heard, 190_000), capturedAt: at("02T10:00:00") });
  assert.equal(log(store)[0].seconds, 62);
  assert.equal(totals(store).get("2026-03-02"), 62);
});

test("a chord flow is one entry, and the tuner logs playing time", async () => {
  const guitar = await readFile(new URL("../app/GuitarStudio.tsx", import.meta.url), "utf8");
  assert.equal(guitar.match(/recordPracticeActivity\(/g).length, 1);
  assert.doesNotMatch(guitar, /seconds: \d/);
  const tuner = await readFile(new URL("../app/useTuner.ts", import.meta.url), "utf8");
  assert.match(tuner, /stretches: stretchesBefore\(capture\.heard, now\)/);
});

test("a session that cannot be saved says so and leaves the record as it was", () => {
  let full = false;
  const store = installStorageStub({ failWrites: (key) => full && key === LOG });
  for (let index = 0; index < 360; index += 1) data.recordPracticeActivity({ type: "rhythm", seconds: 5, capturedAt: new Date(Date.parse(at("02T10:00:00")) + index * 5000).toISOString() });
  const before = store.get(LOG);
  full = true;
  clearRuntimeStatus();
  assert.equal(data.recordPracticeActivity({ type: "rhythm", seconds: 5 }), false);
  assert.match(getRuntimeStatus().message, /could not be saved/);
  assert.equal(store.get(LOG), before);
  assert.equal(store.has(HISTORY), false);
  clearRuntimeStatus();
});

test("runs an older version timed join the log once", () => {
  const store = installStorageStub();
  store.set("bocal-sessions", JSON.stringify([{ date: at("03T10:30:00"), seconds: 1500 }, { date: at("01T10:30:00"), seconds: 60, note: "Scales" }]));
  data.recordPracticeActivity({ id: "tool", type: "tuning", seconds: 300, capturedAt: at("03T10:20:00") });
  data.importTimerSessions();
  data.importTimerSessions();
  assert.equal(store.has("bocal-sessions"), false);
  assert.deepEqual(log(store).map((entry) => [entry.type, entry.seconds, entry.label]), [["session", 1500, "Practice timer"], ["tuning", 300, undefined], ["session", 60, "Scales"]]);
  assert.equal(totals(store).get("2026-03-03"), 1500);
});

test("the practice timer runs from its start time, survives a restart and joins the record", () => {
  const store = installStorageStub();
  const startedAt = Date.parse(at("02T10:00:00"));
  timer.savePracticeTimer({ startedAt, seenAt: startedAt + 60_000 });
  // The app was closed for forty minutes.
  const restored = timer.loadPracticeTimer();
  assert.deepEqual(timer.practiceTimerStatus(restored, startedAt + 45 * 60_000), { running: true, seconds: 2700 });
  timer.finishPracticeTimer(restored, startedAt + 45 * 60_000);
  assert.equal(timer.loadPracticeTimer(), null);
  assert.equal(totals(store).get("2026-03-02"), 2700);
  const snapshot = buildWidgetSnapshot({ ...readWidgetStorage(localStorage), now: new Date(at("02T12:00:00")), instrumentId: "alto-sax", labLabel: "Lab", referenceHz: 440, temperament: "Equal" });
  assert.deepEqual(snapshot.days.at(-1), { date: "2026-03-02", seconds: 2700, pulseSeconds: 0, timerSeconds: 2700 });
});

test("a timer left on overnight ends when Bocal was last open; one in use does not", () => {
  const hour = 60 * 60 * 1000;
  const startedAt = Date.parse(at("02T21:00:00"));
  assert.deepEqual(timer.practiceTimerStatus({ startedAt, seenAt: startedAt + hour }, startedAt + 11 * hour), { running: false, endedAt: startedAt + hour });
  assert.deepEqual(timer.practiceTimerStatus({ startedAt, seenAt: startedAt + 5 * hour - 1000 }, startedAt + 5 * hour), { running: true, seconds: 18_000 });
  assert.equal(timer.practiceTimerStatus({ startedAt, seenAt: startedAt }, startedAt - 5000).seconds, 0, "a clock set back never shows negative time");
  for (const raw of [null, "", "{}", "[]", "3", '{"startedAt":"x"}', "not json"]) assert.equal(timer.parsePracticeTimer(raw), null);
});
