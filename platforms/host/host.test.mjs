// The shared bridge, run against a stand-in for each shell's window.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("./host.js", import.meta.url), "utf8");

function storage(items = {}) {
  class Storage {
    #items = new Map(Object.entries(items));
    get length() { return this.#items.size; }
    key(index) { return [...this.#items.keys()][index] ?? null; }
    getItem(key) { return this.#items.get(key) ?? null; }
    setItem(key, value) { this.#items.set(key, String(value)); }
    removeItem(key) { this.#items.delete(key); }
    clear() { this.#items.clear(); }
  }
  return { Storage, localStorage: new Storage() };
}

function shell(kind, extra = {}) {
  const sent = [];
  const listeners = {};
  const target = {
    addEventListener(type, call) { (listeners[type] ??= []).push(call); },
    dispatchEvent(event) { for (const call of listeners[event.type] ?? []) call(event); },
  };
  const window = Object.assign({
    ...target, URL, Event, Promise, JSON, String, Boolean, Math, Object, setTimeout, clearTimeout,
    location: new URL("bocal://app/index.html"),
    document: { ...target, baseURI: "bocal://app/index.html", hidden: false, querySelector: () => null },
    navigator: { canShare: () => true, mediaDevices: extra.mediaDevices },
    ...storage(extra.stored),
  }, extra.window);
  window.window = window.top = window;
  const receive = (text) => sent.push(JSON.parse(text));
  if (kind === "apple") window.webkit = { messageHandlers: { bocal: { postMessage: receive } } };
  if (kind === "windows") window.chrome = { webview: { postMessage: receive } };
  if (kind === "qt") {
    window.qt = { webChannelTransport: {} };
    window.QWebChannel = function (_transport, ready) { window.connect = () => ready({ objects: { bocal: { receive } } }); };
  }
  if (extra.audioSession) window.navigator.audioSession = extra.audioSession;
  vm.runInContext(source, vm.createContext(window));
  return { window, sent, listeners };
}

class Track {
  readyState = "live";
  calls = [];
  addEventListener(_type, call) { this.calls.push(call); }
  stop() { this.readyState = "ended"; }
}

for (const kind of ["apple", "windows", "qt"]) {
  test(`${kind}: calls reach native code as messages, in order`, () => {
    const { window, sent } = shell(kind);
    window.bocalHost.setTheme("light");
    window.bocalHost.setKeepAwake(true);
    if (kind === "qt") { assert.deepEqual(sent, [], "held until the channel is up"); window.connect(); }
    assert.deepEqual(sent.map(({ name }) => name), ["theme", "keepAwake"]);
    assert.equal(sent[0].theme, "light");
    assert.equal(window.navigator.canShare, undefined);
  });
}

test("saveFile: one at a time, cleaned name and type, size and encoding checked first", () => {
  const { window, sent } = shell("windows");
  const { bocalHost: host } = window;
  assert.equal(host.saveFile("a", "text/plain", "not base64!!"), false);
  assert.equal(host.saveFile("a", "text/plain", "abc"), false);
  assert.equal(host.saveFile("a", "text/plain", "A".repeat(Math.ceil(32 * 1024 * 1024 / 3) * 4 + 4)), false);
  assert.equal(host.saveFile("../take: 1?.webm.", "audio/webm;codecs=opus", "QUJD"), true);
  assert.equal(host.saveFile("b", "text/plain", "QUJD"), false, "a save is already waiting for an answer");
  assert.deepEqual(sent, [{ name: "save", file: "_take_ 1_.webm", mime: "audio/webm", base64: "QUJD" }]);
  window.__bocalShell.saveDone();
  assert.equal(host.saveFile("..", "nonsense", "QUJD"), true);
  assert.deepEqual([sent[1].file, sent[1].mime], ["bocal-download", "application/octet-stream"]);
});

test("openExternal takes web addresses only", () => {
  const { window, sent } = shell("windows");
  for (const bad of ["javascript:alert(1)", "file:///etc/passwd", "bocal://app/", "https://user:pass@example.com/", "nonsense", ""]) {
    assert.equal(window.bocalHost.openExternal(bad), false, bad);
  }
  assert.equal(window.bocalHost.openExternal("https://asystemofcells.com/bocal/privacy"), true);
  assert.deepEqual(sent, [{ name: "open", url: "https://asystemofcells.com/bocal/privacy" }]);
});

test("a link to another site opens outside; the app's own links are left alone", () => {
  const { sent, listeners } = shell("windows");
  const click = (href, download = false) => {
    let stopped = false;
    const url = new URL(href);
    const link = { href, protocol: url.protocol, hasAttribute: (name) => name === "download" && download };
    listeners.click[0]({ type: "click", target: { closest: () => link }, preventDefault() { stopped = true; } });
    return stopped;
  };
  assert.equal(click("https://creativecommons.org/licenses/by/4.0/"), true);
  assert.equal(click("bocal://app/index.html#bocal-main"), false);
  assert.equal(click("https://example.com/file", true), false);
  assert.equal(sent.length, 1);
});

test("the microphone question does not count as leaving the app", async () => {
  let answer;
  const { window, listeners } = shell("qt", { mediaDevices: { getUserMedia: () => new Promise((resolve) => { answer = resolve; }) } });
  let pauses = 0;
  window.addEventListener("bocal:host-pause", () => { pauses += 1; });
  const pending = window.navigator.mediaDevices.getUserMedia({ audio: true });
  window.__bocalShell.pause();
  assert.equal(pauses, 0);
  answer({ getTracks: () => [new Track()] });
  await pending;
  window.__bocalShell.pause();
  assert.equal(pauses, 1);
  assert.ok(listeners.click);
});

test("apple: heard with the silent switch on, and able to record only while recording", async () => {
  const audioSession = { type: "auto" };
  const track = new Track();
  let during;
  const { window } = shell("apple", {
    audioSession,
    mediaDevices: { getUserMedia: async () => { during = audioSession.type; return { getTracks: () => [track] }; } },
    window: { MediaStreamTrack: Track },
  });
  assert.equal(audioSession.type, "playback");
  await window.navigator.mediaDevices.getUserMedia({ audio: true });
  assert.equal(during, "play-and-record");
  assert.equal(audioSession.type, "play-and-record");
  track.stop();
  assert.equal(audioSession.type, "playback");
});

test("apple: a refused microphone goes back to playback and passes the error on", async () => {
  const audioSession = { type: "auto" };
  const { window } = shell("apple", { audioSession, mediaDevices: { getUserMedia: async () => { throw new Error("no"); } } });
  await assert.rejects(window.navigator.mediaDevices.getUserMedia({ audio: true }), /no/);
  assert.equal(audioSession.type, "playback");
});

test("apple: recordings are made in a format its other apps can play", () => {
  // A recorder of its own for each shell: the bridge changes the one it is given.
  const recorder = () => class MediaRecorder { static isTypeSupported(type) { return this === MediaRecorder && /webm|mp4/.test(type); } };
  const { window } = shell("apple", { window: { MediaRecorder: recorder() } });
  assert.deepEqual(["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].map((type) => window.MediaRecorder.isTypeSupported(type)), [false, false, true]);
  assert.equal(shell("windows", { window: { MediaRecorder: recorder() } }).window.MediaRecorder.isTypeSupported("audio/webm"), true);
});

test("apple: a phone call stops playing and listening", () => {
  class AudioContext { state = "running"; addEventListener(_type, call) { this.changed = call; } }
  const { window } = shell("apple", { window: { AudioContext } });
  let pauses = 0;
  window.addEventListener("bocal:host-pause", () => { pauses += 1; });
  const context = new window.AudioContext();
  context.changed();
  assert.equal(pauses, 0);
  context.state = "interrupted";
  context.changed();
  assert.equal(pauses, 1);
});

test("apple: the practice log is copied after a change and restored only into empty storage", async () => {
  const kept = { "bocal-practice-activity-v1": "[1]" };
  assert.equal(shell("apple", { window: { __bocalRestore: kept } }).window.localStorage.getItem("bocal-practice-activity-v1"), "[1]");
  const { window, sent } = shell("apple", { stored: { "bocal-theme": "light" }, window: { __bocalRestore: kept } });
  assert.equal(window.localStorage.getItem("bocal-practice-activity-v1"), null);
  assert.equal(window.__bocalRestore, undefined);
  window.localStorage.setItem("bocal-weekly-goal-minutes", "90");
  await new Promise((resolve) => setTimeout(resolve, 1100));
  assert.deepEqual(sent, [{ name: "mirror", items: { "bocal-theme": "light", "bocal-weekly-goal-minutes": "90" } }]);
});
