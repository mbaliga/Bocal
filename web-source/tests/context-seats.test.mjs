import assert from "node:assert/strict";
import test from "node:test";
import {
  CONTEXT_SEAT_KEYS,
  MAX_SEAT_LABEL_LENGTH,
  WORKSPACE_MODES,
  contextKeyFor,
  contextSeatsFor,
  defaultContextSeat,
  hasTunerButton,
  parseContextSeats,
  resolveContextSeat,
  sanitiseContextSeats,
  serialiseContextSeats,
} from "../app/context-seats.ts";
import { INSTRUMENTS } from "../app/instruments.ts";

const SAXES = ["soprano-sax", "alto-sax", "tenor-sax", "bari-sax"];

// The decision made with the owner: a second level only where it switches two
// real modes of the screen.
function expectedPair(mode, instrument) {
  if (mode === "tune" && instrument.writtenOffset !== 0) return "Written/Concert";
  if (mode === "sax" && SAXES.includes(instrument.id)) return "Learn/Challenge";
  if (mode === "sax" && instrument.id === "chromatic-harmonica") return "Slide out/Slide in";
  return null;
}

test("the second level appears on exactly the three decided screens", () => {
  for (const mode of WORKSPACE_MODES) {
    for (const instrument of Object.values(INSTRUMENTS)) {
      const group = contextSeatsFor(mode, instrument);
      const pair = group ? group.seats.map((seat) => seat.label).join("/") : null;
      assert.equal(pair, expectedPair(mode, instrument), `${mode} / ${instrument.id}`);
      assert.equal(contextKeyFor(mode, instrument) === null, group === null, `${mode} / ${instrument.id}: key and seats agree`);
    }
  }
});

test("every second level has a name and two distinct, short segments", () => {
  for (const mode of WORKSPACE_MODES) for (const instrument of Object.values(INSTRUMENTS)) {
    const group = contextSeatsFor(mode, instrument);
    if (!group) continue;
    const where = `${mode} / ${instrument.id}`;
    assert.ok(group.name.length > 0, `${where}: group name`);
    assert.equal(group.seats.length, 2, `${where}: two segments`);
    assert.notEqual(group.seats[0].id, group.seats[1].id, `${where}: ids differ`);
    for (const seat of group.seats) assert.ok(seat.label.length > 0 && seat.label.length <= MAX_SEAT_LABEL_LENGTH, `${where}: "${seat.label}" fits`);
  }
});

test("the tuner's floating button is on Tune only", () => {
  for (const mode of WORKSPACE_MODES) assert.equal(hasTunerButton(mode), mode === "tune", mode);
});

test("the stored map round-trips", () => {
  const map = { "lab:sax": "challenge", "lab:chromatic": "in" };
  assert.deepEqual(sanitiseContextSeats(serialiseContextSeats(map)), map);
  assert.deepEqual(parseContextSeats(serialiseContextSeats(map)), map);
  assert.equal(parseContextSeats(null), undefined);
  assert.deepEqual(sanitiseContextSeats(serialiseContextSeats({})), {});
});

test("older stored keys and bad values are dropped, not fatal", () => {
  assert.deepEqual(
    sanitiseContextSeats({
      // Keys earlier versions stored for seats that no longer exist.
      pulse: "sequences",
      analyze: "spectrum",
      practice: "log",
      "tune:view": "tone",
      "lab:oboe": "left",
      "lab:vocal": "graph",
      "lab:guitar": "chords",
      "lab:chart": "chart",
      "lab:harmonica": "chart",
      // Bad values for keys that still exist.
      "lab:sax": "orbit",
      "lab:chromatic": ["in"],
      nonsense: "metronome",
    }),
    {},
  );
  assert.deepEqual(sanitiseContextSeats('{"pulse":"sequences","lab:sax":"challenge"}'), { "lab:sax": "challenge" });
  assert.deepEqual(sanitiseContextSeats("{not json"), {});
  assert.deepEqual(sanitiseContextSeats("[]"), {});
  assert.deepEqual(sanitiseContextSeats("null"), {});
  assert.deepEqual(sanitiseContextSeats(undefined), {});
  assert.deepEqual(sanitiseContextSeats(7), {});
  // __proto__ is not a workspace.
  assert.deepEqual(sanitiseContextSeats(JSON.parse('{"__proto__":"lab:sax"}')), {});
});

test("a workspace opens on its left segment unless a valid one is stored", () => {
  assert.equal(resolveContextSeat("lab:sax", {}), "learn");
  assert.equal(resolveContextSeat("lab:sax", { "lab:sax": "challenge" }), "challenge");
  assert.equal(resolveContextSeat("lab:sax", { "lab:sax": "bogus" }), "learn");
  assert.equal(resolveContextSeat("lab:chromatic", {}), "out");
  for (const key of CONTEXT_SEAT_KEYS) assert.equal(resolveContextSeat(key, {}), defaultContextSeat(key), key);
});

test("every storable key belongs to a screen some instrument can reach", () => {
  const reachable = new Set();
  for (const mode of WORKSPACE_MODES) for (const instrument of Object.values(INSTRUMENTS)) {
    const key = contextKeyFor(mode, instrument);
    if (key) reachable.add(key);
  }
  for (const key of CONTEXT_SEAT_KEYS) assert.ok(reachable.has(key), `${key} is reachable`);
  for (const key of reachable) assert.ok(key === "tune:pitch" || CONTEXT_SEAT_KEYS.includes(key), `${key} can be stored`);
});
