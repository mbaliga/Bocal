// Drives the real, installed app from outside: first run, tuner on a known
// tone, every screen, the 3D model, the no-network promise, a recorded take
// saved to a file, and everything still there after a restart.
//
//   node drive.mjs <linux|touch|windows> <hz of the tone at the microphone> <picture folder> <app> [arguments]
//
// Linux and Ubuntu Touch run in CI against PulseAudio's own loopback: the tone
// goes in through the same capture path a microphone uses. Windows runners have
// no sound device at all, so there the engine's stand-in microphone reads it
// from a file.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { attach } from "./cdp.mjs";

const [platform, tone, shots, app, ...appArguments] = process.argv.slice(2);
const expected = Number(tone);
const PORT = 9333; // also in platforms.yml, for Windows
const home = os.homedir();
const inPage = readFileSync(new URL("./in-page.js", import.meta.url), "utf8");
const isOurs = (url) => url.startsWith("bocal://app/") || url.startsWith("https://app.bocal.invalid/");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
mkdirSync(shots, { recursive: true });

const key = (...keys) => {
  if (platform === "windows") {
    execFileSync("powershell", ["-NoProfile", "-Command", `Add-Type -AssemblyName System.Windows.Forms; ${keys.map((item) => `[System.Windows.Forms.SendKeys]::SendWait('${item}'); Start-Sleep -Milliseconds 400`).join("; ")}`]);
  } else {
    execFileSync("xdotool", ["key", "--delay", "150", ...keys]);
  }
};
const type = (text) => platform === "windows" ? key(text.replace(/[+^%~(){}[\]]/g, "{$&}")) : execFileSync("xdotool", ["type", "--delay", "20", text]);
const windowNamed = (title) => {
  if (platform === "windows") return execFileSync("powershell", ["-NoProfile", "-File", path.join(import.meta.dirname, "windows.ps1"), title]).toString().trim() === "yes";
  try { return execFileSync("xdotool", ["search", "--onlyvisible", "--name", title]).toString().trim() !== ""; } catch { return false; }
};
const until = async (test, what, ms = 15000) => {
  const end = Date.now() + ms;
  while (!(await test())) { if (Date.now() > end) throw new Error(`waited for ${what}`); await wait(200); }
};
const screen = (name) => {
  const file = path.resolve(shots, `${name}.png`);
  if (platform === "windows") execFileSync("powershell", ["-NoProfile", "-File", path.join(import.meta.dirname, "windows-screen.ps1"), file]);
  else execFileSync("import", ["-window", "root", file]);
};

let child;
async function start() {
  const env = { ...process.env };
  // Windows: the workflow sets the port and the stand-in microphone as machine policy.
  if (platform !== "windows") { env.QTWEBENGINE_REMOTE_DEBUGGING = String(PORT); env.QTWEBENGINE_CHROMIUM_FLAGS = `${process.env.QTWEBENGINE_CHROMIUM_FLAGS ?? ""} --remote-allow-origins=*`; }
  child = spawn(app, appArguments, { env, stdio: ["ignore", "inherit", "inherit"] });
  child.on("error", (error) => { console.error(error); process.exit(1); });
  let page;
  try { page = await attach(PORT, isOurs); } catch (error) {
    screen("no-page");
    console.error(`the app is ${child.exitCode === null ? "running" : `gone, exit code ${child.exitCode}`}`);
    if (platform === "windows") console.error(execFileSync("powershell", ["-NoProfile", "-Command", "Get-Process Bocal, msedgewebview2 -ErrorAction SilentlyContinue | Format-Table Id, ProcessName, MainWindowTitle -AutoSize; (Get-CimInstance Win32_Process -Filter \"Name='msedgewebview2.exe'\" | Select-Object -First 1).CommandLine"]).toString());
    child.kill();
    throw error;
  }
  await page.run(inPage);
  return page;
}
async function quit(page) {
  page.close();
  const ended = new Promise((resolve) => child.once("exit", resolve));
  if (platform === "windows") execFileSync("powershell", ["-NoProfile", "-Command", `(Get-Process -Id ${child.pid}).CloseMainWindow()`]);
  else if (platform === "linux") key("ctrl+q");
  else key("alt+F4");
  const how = await Promise.race([ended, wait(10000).then(() => "stuck")]);
  assert.notEqual(how, "stuck", "the app closes when asked");
  await wait(1000);
}

// A pointer press where a person would press. Ubuntu Touch zooms the page to the
// phone's scale, and this protocol counts in unzoomed pixels.
async function press(page, text) {
  const spot = await page.run(`__check.spot(${JSON.stringify(text)})`);
  const scale = platform === "touch" ? await page.run("devicePixelRatio") : 1;
  await page.tap({ x: spot.x * scale, y: spot.y * scale });
}

const results = {};
const failures = [];
async function step(name, run) {
  try {
    results[name] = (await run()) ?? "ok";
    console.log(`PASS ${name}: ${JSON.stringify(results[name])}`);
  } catch (error) {
    failures.push(name);
    results[name] = `FAILED ${error.message}`;
    console.log(`FAIL ${name}: ${error.stack}`);
    try { writeFileSync(path.join(shots, `failed-${name.replace(/\W+/g, "-")}.png`), await page.picture()); screen(`failed-screen-${name.replace(/\W+/g, "-")}`); } catch { /* the page is gone */ }
  }
}

let page = await start();
console.log("the app is up");
const shot = async (name) => writeFileSync(path.join(shots, `${name}.png`), await page.picture());

await step("engine", async () => {
  const facts = await page.run("__check.facts()");
  assert.equal(facts.secure, true);
  assert.deepEqual(facts.bridge, ["setTheme", "setKeepAwake", "saveFile", "openExternal"]);
  assert.ok(facts.microphone && facts.webgl && facts.recorder.length > 0, JSON.stringify(facts));
  assert.equal(facts.guide, true, "a fresh install opens the guide");
  await wait(1500);
  await shot("1-first-run");
  await page.run("__check.skipGuide()");
  return facts;
});

await step("tuner", async () => {
  await press(page, "Start live tuner");
  if (platform !== "touch") {
    // No system question on these two, so Bocal asks, on this first tap only.
    await wait(1500);
    assert.equal(await page.run("__check.listening()"), false, "nothing listens before the answer");
    screen("2-microphone-question");
    key(platform === "windows" ? "{ENTER}" : "Return");
  }
  const heard = await page.run("__check.tuner()");
  await shot("3-tuner");
  assert.ok(heard.shown >= heard.readings * 0.95, `the note stays up: ${JSON.stringify(heard)}`);
  assert.ok(Math.abs(heard.low - expected) < 0.6 && Math.abs(heard.high - expected) < 0.6, `${expected} Hz is read as ${heard.low} to ${heard.high}`);
  return heard;
});

await step("screen stays on while listening", async () => {
  if (platform === "windows") {
    const requests = execFileSync("powercfg", ["/requests"]).toString();
    assert.match(requests.split("SYSTEM:")[0], /Bocal\.exe/i, requests);
  } else {
    const calls = readFileSync(process.env.BOCAL_SCREEN_LOG, "utf8");
    assert.match(calls, /hold/);
    assert.doesNotMatch(calls, /release/);
  }
  await page.run("__check.stopTuner()");
  await wait(700);
  if (platform === "windows") assert.doesNotMatch(execFileSync("powercfg", ["/requests"]).toString().split("SYSTEM:")[0], /Bocal\.exe/i);
  else assert.match(readFileSync(process.env.BOCAL_SCREEN_LOG, "utf8"), /release/);
});

await step("every screen fits", async () => {
  const seen = [];
  for (const digit of [1, 2, 3, 4, 5]) {
    await page.run(`__check.go(${digit})`);
    const layout = await page.run("__check.layout()");
    await shot(`4-screen-${digit}`);
    assert.ok(layout.tooWide <= 1, `workspace ${digit} is ${layout.tooWide}px too wide`);
    assert.ok(layout.bar < 100, `the top bar takes one row: ${layout.bar}px`);
    assert.deepEqual(layout.covered, [], `buttons covered in workspace ${digit}`);
    seen.push(layout);
  }
  return seen.at(-1);
});

await step("3D model", async () => {
  const colours = await page.run("__check.model()");
  await shot("5-model");
  return `${colours} colours`;
});

await step("no network", async () => {
  const { own, outside } = await page.run("__check.blocked()");
  assert.equal(own, 200);
  for (const [kind, outcome] of Object.entries(outside)) assert.equal(outcome, "refused", kind);
  if (platform === "windows") {
    const line = execFileSync("powershell", ["-NoProfile", "-Command", "(Get-CimInstance Win32_Process -Filter \"Name='msedgewebview2.exe'\").CommandLine -join [Environment]::NewLine"]).toString();
    assert.match(line, /host-resolver-rules="MAP \* ~NOTFOUND"/, "no name can be looked up");
  }
  await page.run('location.href = "https://example.com/"').catch(() => undefined);
  await wait(1000);
  assert.ok(isOurs(await page.run("location.href")), "the window never leaves the app");
  return outside;
});

if (platform !== "windows") {
  await step("sound out and back in", async () => {
    execFileSync("bash", [process.env.BOCAL_TONE_SWITCH, "off"]);
    try {
      const trip = await page.run("__check.roundTrip()");
      assert.equal(trip.heard, trip.sent, JSON.stringify(trip));
      // The delay is this software sound card's as much as the app's. What counts for a
      // tuner is that it is short and doesn't wander: leave out the two outermost each way.
      const usual = trip.all.slice().sort((left, right) => left - right).slice(2, -2);
      assert.ok(usual.at(-1) < 200 && usual.at(-1) - usual[0] <= 30, `steady and short: ${JSON.stringify(trip)}`);
      return trip;
    } finally { execFileSync("bash", [process.env.BOCAL_TONE_SWITCH, "on"]); await wait(500); }
  });

  await step("metronome", async () => {
    execFileSync("bash", [process.env.BOCAL_TONE_SWITCH, "off"]);
    try {
      await page.run("__check.go(3)");
      await page.run('__check.press("Start")');
      await wait(1500);
      const raw = path.join(shots, "metronome.raw");
      const record = spawn("parec", ["-d", process.env.BOCAL_MONITOR, "--format=s16le", "--rate=48000", "--channels=1", raw]);
      await wait(20000);
      record.kill("SIGINT");
      await wait(500);
      await page.run('__check.press("Pause")');
      const bytes = readFileSync(raw);
      rmSync(raw);
      const bpm = Number(await page.run('document.querySelector(".tempo-readout strong").textContent'));
      const beats = [];
      for (let i = 0; i + 1 < bytes.length; i += 2) {
        const at = i / 2 / 48000;
        if (Math.abs(bytes.readInt16LE(i)) > 500 && (beats.length === 0 || at - beats.at(-1) > 0.15)) beats.push(at);
      }
      const gaps = beats.slice(1).map((at, i) => (at - beats[i]) * 1000);
      const worst = Math.max(...gaps.map((gap) => Math.abs(gap - 60000 / bpm)));
      assert.ok(beats.length > 15 && worst < 2, `${beats.length} beats at ${bpm} BPM, worst error ${worst.toFixed(2)} ms: ${gaps.map((gap) => gap.toFixed(1))}`);
      return { bpm, beats: beats.length, worstErrorMs: Number(worst.toFixed(3)) };
    } finally { execFileSync("bash", [process.env.BOCAL_TONE_SWITCH, "on"]); await wait(500); }
  });
}

await step("a take is recorded", async () => {
  const take = await page.run("__check.take()");
  await shot("6-take");
  assert.ok(take.seconds > 2 && Math.abs(take.hz - expected) < 1.5, JSON.stringify(take));
  return take;
});

await step("the take is saved to a file", async () => {
  await page.run('__check.press("Download")');
  let file;
  if (platform === "touch") {
    // The app hands files over through Content Hub, which needs a phone's
    // desktop. Here: the file is ready for it, whole.
    const folder = path.join(home, ".cache", "bocal.asoc", "exports");
    await until(() => existsSync(folder) && readdirSync(folder).length === 1, "the export");
    file = path.join(folder, readdirSync(folder)[0]);
    await wait(1500);
    screen("7-choose-an-app");
  } else {
    await until(() => windowNamed("Save"), "the save dialog");
    await wait(1000);
    screen("7-save-dialog");
    file = path.join(os.tmpdir(), "bocal saved take.webm");
    rmSync(file, { force: true });
    if (platform === "linux") key("ctrl+a");
    type(file);
    key(platform === "windows" ? "{ENTER}" : "Return");
    await until(() => existsSync(file), "the saved file");
  }
  await wait(500);
  const bytes = readFileSync(file);
  assert.ok(bytes.length > 5000 && bytes.readUInt32BE(0) === 0x1a45dfa3, "a whole WebM file");
  return `${path.basename(file)}, ${bytes.length} bytes`;
});

if (platform === "touch") {
  await page.run("window.__bocalShell.saveDone()");
} else {
  await step("a file near the limit survives the bridge", async () => {
    const megabytes = 24;
    await page.run(`(() => { window.__big = "QUJD".repeat(${megabytes} * 349525); })()`);
    assert.equal(await page.run('window.bocalHost.saveFile("big.bin", "application/octet-stream", window.__big)'), true);
    assert.equal(await page.run('window.bocalHost.saveFile("second.bin", "application/octet-stream", "QUJD")'), false, "one save at a time");
    await until(() => windowNamed("Save"), "the save dialog", 30000);
    await wait(800);
    const file = path.join(os.tmpdir(), "bocal-big.bin");
    rmSync(file, { force: true });
    if (platform === "linux") key("ctrl+a");
    type(file);
    key(platform === "windows" ? "{ENTER}" : "Return");
    const size = await page.run("window.__big.length / 4 * 3");
    await until(() => existsSync(file) && readFileSync(file).length === size, "the whole file");
    await until(() => page.run('window.bocalHost.saveFile("third.bin", "application/octet-stream", "QUJD")'), "the bridge to be free again");
    await until(() => windowNamed("Save"), "the next dialog");
    await wait(500);
    key(platform === "windows" ? "{ESC}" : "Escape");
    return `${size} bytes`;
  });
}

let before;
await step("restart", async () => {
  before = await page.run("__check.takes()");
  await page.run("__check.light()");
  await wait(platform === "windows" ? 1500 : 1000);
  await quit(page);
  page = await start();
  const facts = await page.run("__check.facts()");
  assert.equal(facts.guide, false, "the guide is over");
  assert.equal(facts.theme, "light");
  assert.equal(await page.run("__check.takes()"), before);
  const take = await page.run("__check.playTake()");
  assert.ok(Math.abs(take.hz - expected) < 1.5, JSON.stringify(take));
  await shot("8-after-restart");
  // Allowed once is allowed: no question this time.
  await page.run("__check.go(1)");
  await press(page, "Start live tuner");
  const heard = await page.run("__check.tuner(1500)");
  await shot("9-light");
  assert.ok(Math.abs(heard.middle - expected) < 0.6);
  return { takes: before, stored: facts.stored.length, hz: heard.middle };
});

await step("no errors on the page", async () => assert.deepEqual(page.problems, []));
await step("closes", async () => quit(page));

writeFileSync(path.join(shots, "results.json"), JSON.stringify(results, null, 2));
if (failures.length > 0) {
  console.error(`FAILED: ${failures.join("; ")}`);
  try { child.kill(); } catch { /* already gone */ }
  process.exit(1);
}
console.log(`PASSED: ${Object.keys(results).length} checks on ${platform}`);
process.exit(0);
