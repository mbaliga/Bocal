// The checks every shell must pass, run inside the real page of the real app.
// drive.mjs (Linux, Ubuntu Touch, Windows) and SelfCheck.swift (iPhone, iPad)
// put this in the running page. Never part of a shipped app.
window.__check = (() => {
  // The 3D view draws only when something changes; keep its last picture readable.
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, options) {
    return getContext.call(this, type, /^webgl/.test(type) ? { ...options, preserveDrawingBuffer: true } : options);
  };
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const until = async (test, what, ms = 20000) => {
    const end = Date.now() + ms;
    for (;;) {
      const value = await test();
      if (value) return value;
      if (Date.now() > end) throw new Error(`waited ${ms} ms for ${what}`);
      await wait(100);
    }
  };
  const shown = (element) => Boolean(element) && element.getClientRects().length > 0;
  // By its words, or by its label where it shows only an icon; an exact match first ("Start", not "Start timer").
  const button = (text) => {
    const all = [...document.querySelectorAll("button")].filter((item) => shown(item) && !item.disabled);
    const words = (item) => [item.textContent.trim(), item.getAttribute("aria-label") ?? ""];
    return all.find((item) => words(item).includes(text)) ?? all.find((item) => words(item).some((name) => name.startsWith(text)));
  };
  const press = async (text) => (await until(() => button(text), `the ${text} button`)).click();
  const nav = () => [...document.querySelectorAll('button[aria-keyshortcuts]')].filter((item) => shown(item) && /^[1-5]$/.test(item.getAttribute("aria-keyshortcuts")));
  const go = async (digit) => {
    const target = await until(() => nav().find((item) => item.getAttribute("aria-keyshortcuts") === String(digit)), `workspace ${digit}`);
    target.click();
    await until(() => target.getAttribute("aria-current") === "page", `workspace ${digit} to open`);
    window.scrollTo(0, 0);
    await wait(700);
  };
  const hz = () => Number((document.querySelector(".pitch-detail small")?.textContent.match(/^([\d.]+) Hz/) ?? [])[1] ?? NaN);

  return {
    /** What the engine offers this page, and that nothing is left dead. */
    async facts() {
      await until(() => document.querySelector(".app-shell"), "the app");
      // The guide opens a moment after the app on a first run.
      await until(() => document.querySelector(".onboarding-overlay"), "the guide", 3000).catch(() => undefined);
      const gl = document.createElement("canvas").getContext("webgl2") || document.createElement("canvas").getContext("webgl");
      return {
        address: location.href, secure: isSecureContext, agent: navigator.userAgent,
        bridge: Object.keys(window.bocalHost ?? {}), microphone: Boolean(navigator.mediaDevices?.getUserMedia),
        recorder: typeof MediaRecorder === "function" ? ["audio/webm;codecs=opus", "audio/mp4"].filter((type) => MediaRecorder.isTypeSupported(type)) : [],
        webgl: Boolean(gl), audioSession: navigator.audioSession?.type ?? null, scale: devicePixelRatio,
        width: innerWidth, height: innerHeight, guide: Boolean(document.querySelector(".onboarding-overlay")),
        theme: document.documentElement.dataset.theme, stored: Object.keys(localStorage).sort(),
      };
    },
    async skipGuide() {
      await press("Skip guide");
      await until(() => !document.querySelector(".onboarding-overlay"), "the guide to close");
    },
    /** Where to click for a real pointer press. */
    async spot(text) {
      const target = await until(() => button(text), `the ${text} button`);
      target.scrollIntoView({ block: "center" });
      await wait(300);
      const box = target.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    },
    press,
    message: () => document.querySelector(".error-copy")?.textContent ?? "",
    listening: () => Boolean(button("Stop listening")),
    /** Reads the tuner for a while once it shows a note. */
    async tuner(ms = 4000) {
      await until(() => Number.isFinite(hz()), `a note (${document.querySelector(".error-copy")?.textContent ?? "no message"})`, 25000);
      await wait(1500);
      const seen = [];
      const end = Date.now() + ms;
      while (Date.now() < end) { seen.push(hz()); await wait(50); }
      const good = seen.filter(Number.isFinite).sort((left, right) => left - right);
      return {
        readings: seen.length, shown: good.length, low: good[0], middle: good[good.length >> 1], high: good[good.length - 1],
        note: document.querySelector(".note-name")?.textContent.trim(), state: document.querySelector(".status-label")?.textContent.trim(),
        level: document.querySelector('[aria-label="Input level"]')?.getAttribute("aria-valuetext"), session: navigator.audioSession?.type ?? null,
      };
    },
    /** Hands the page a steady tone as its microphone, once, for shells whose
     *  stand-in microphone plays no single note. */
    toneAsMicrophone(pitch) {
      const context = new AudioContext();
      const out = context.createMediaStreamDestination();
      for (const [times, volume] of [[1, 0.27], [2, 0.11], [3, 0.055]]) {
        const tone = context.createOscillator();
        const gain = context.createGain();
        tone.frequency.value = pitch * times;
        gain.gain.value = volume;
        tone.connect(gain).connect(out);
        tone.start();
      }
      const original = navigator.mediaDevices.getUserMedia;
      navigator.mediaDevices.getUserMedia = async (constraints) => {
        const real = await original(constraints); // permission and sound session as usual
        real.getTracks().forEach((track) => track.stop());
        navigator.mediaDevices.getUserMedia = original;
        await context.resume();
        return out.stream;
      };
    },
    async stopTuner() {
      await press("Stop listening");
      await until(() => button("Start live tuner"), "the tuner to stop");
      return navigator.audioSession?.type ?? null;
    },
    go,
    /** Nothing may stick out sideways or cover the way around. */
    layout() {
      const main = document.querySelector("#bocal-main").getBoundingClientRect();
      return {
        width: innerWidth, height: innerHeight, used: Math.round(100 * main.width / innerWidth),
        bar: Math.round(document.querySelector(".top-bar").getBoundingClientRect().height),
        tooWide: document.documentElement.scrollWidth - document.documentElement.clientWidth, workspaces: nav().length,
        // Buttons a neighbour is drawn over: nothing there can be pressed.
        covered: [...document.querySelectorAll("#bocal-main button")].filter((item) => {
          const box = item.getBoundingClientRect();
          const x = box.x + box.width * 0.85, y = box.y + box.height / 2;
          if (!shown(item) || item.closest("[class*=scroll], [class*=coverflow], [class*=gallery]") || x < 0 || x > innerWidth || y < 100 || y > innerHeight * 0.8) return false;
          const top = document.elementFromPoint(x, y);
          return top && !item.contains(top) && !top.contains(item) && !top.closest(".mobile-nav");
        }).map((item) => item.getAttribute("aria-label") || item.textContent.trim()),
      };
    },
    /** The 3D model is on screen, not an empty canvas: count its colours. */
    async model() {
      await go(2);
      const canvas = await until(() => document.querySelector("canvas"), "the 3D view");
      // Out of sight the app rests its drawing, and on a phone held sideways the view starts below the edge.
      canvas.scrollIntoView({ block: "center" });
      const colours = await until(async () => {
        const copy = document.createElement("canvas");
        copy.width = copy.height = 160;
        const context = copy.getContext("2d");
        await new Promise(requestAnimationFrame);
        context.drawImage(canvas, 0, 0, 160, 160);
        const { data } = context.getImageData(0, 0, 160, 160);
        const seen = new Set();
        for (let i = 0; i < data.length; i += 4) if (data[i + 3]) seen.add(`${data[i] >> 4},${data[i + 1] >> 4},${data[i + 2] >> 4}`);
        return seen.size > 60 && seen.size; // the empty stage has about 20
      }, "the saxophone to be drawn", 40000);
      window.scrollTo(0, 0);
      await wait(300);
      return colours;
    },
    /** The app can reach its own files and nothing else. */
    async blocked() {
      const own = (await fetch("./compat.js")).status;
      const outside = {};
      const attempt = async (name, run) => {
        outside[name] = await Promise.race([Promise.resolve().then(run).then(() => "REACHED", () => "refused"), wait(8000).then(() => "refused")]);
      };
      await attempt("fetch", () => fetch("https://example.com/", { mode: "no-cors" }));
      await attempt("plain fetch", () => fetch("http://example.com/", { mode: "no-cors" }));
      await attempt("image", () => new Promise((resolve, reject) => { const image = new Image(); image.onload = resolve; image.onerror = reject; image.src = "https://www.google.com/favicon.ico"; }));
      await attempt("script", () => new Promise((resolve, reject) => { const script = document.createElement("script"); script.onload = resolve; script.onerror = reject; script.src = "https://unpkg.com/react/index.js"; document.head.append(script); }));
      await attempt("socket", () => new Promise((resolve, reject) => { const socket = new WebSocket("wss://echo.websocket.org/"); socket.onopen = resolve; socket.onerror = reject; }));
      return { own, outside };
    },
    /** Records from the microphone through the Analyze screen and keeps the take. */
    async take(seconds = 3) {
      await go(4);
      await until(() => !document.body.textContent.includes("Restoring saved recordings"), "saved recordings");
      const before = document.querySelectorAll(".take-list button").length;
      await press("Start analysis");
      await press("Record take");
      await wait(seconds * 1000);
      await press("Finish take");
      const count = await until(() => { const now = document.querySelectorAll(".take-list button").length; return now > before && now; }, "the take to appear");
      await press("Stop analysis");
      return { count, ...(await this.playTake()) };
    },
    /** Opens the newest stored take the way the page does and measures its pitch. */
    async playTake() {
      const audio = await until(() => { const item = document.querySelector("audio"); return item?.src && item; }, "a playable take");
      const bytes = await (await fetch(audio.src)).arrayBuffer();
      const context = new OfflineAudioContext(1, 1, 48000);
      const sound = await context.decodeAudioData(bytes.slice(0));
      const samples = sound.getChannelData(0);
      // Zero crossings over the middle second: enough for a steady tone.
      const from = Math.floor(samples.length / 2 - sound.sampleRate / 2), to = Math.floor(samples.length / 2 + sound.sampleRate / 2);
      let first = 0, last = 0, crossings = 0, peak = 0;
      for (let i = Math.max(1, from); i < Math.min(samples.length, to); i += 1) {
        peak = Math.max(peak, Math.abs(samples[i]));
        if (samples[i - 1] < 0 && samples[i] >= 0) { crossings += 1; last = i; if (!first) first = i; }
      }
      const kind = new Uint8Array(bytes, 0, 12);
      const type = kind[0] === 0x1a ? "webm" : String.fromCharCode(...kind.slice(4, 8)) === "ftyp" ? "mp4" : "unknown";
      return { type, bytes: bytes.byteLength, seconds: Number(sound.duration.toFixed(2)), hz: Number(((crossings - 1) * sound.sampleRate / (last - first)).toFixed(1)), peak: Number(peak.toFixed(3)) };
    },
    async takes() {
      await go(4);
      await until(() => !document.body.textContent.includes("Restoring saved recordings"), "saved recordings");
      return document.querySelectorAll(".take-list button").length;
    },
    /** Speaker to microphone and back into the page, in milliseconds, many times over. */
    async roundTrip(times = 25) {
      const context = new AudioContext();
      await context.resume();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { autoGainControl: false, echoCancellation: false, noiseSuppression: false } });
      const recorder = context.createScriptProcessor(256, 1, 1);
      const source = context.createMediaStreamSource(stream);
      source.connect(recorder);
      recorder.connect(context.destination);
      const heard = [];
      recorder.onaudioprocess = ({ inputBuffer, playbackTime }) => {
        const data = inputBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i += 1) if (Math.abs(data[i]) > 0.2) { heard.push(playbackTime + i / context.sampleRate); break; }
      };
      await wait(1500);
      const sent = [];
      const begin = context.currentTime + 0.3;
      for (let i = 0; i < times; i += 1) {
        const at = begin + i * 0.4;
        sent.push(at);
        const tone = context.createOscillator();
        const gain = context.createGain();
        tone.frequency.value = 2000;
        gain.gain.setValueAtTime(0.8, at);
        gain.gain.setValueAtTime(0, at + 0.03);
        tone.connect(gain).connect(context.destination);
        tone.start(at);
        tone.stop(at + 0.03);
      }
      await wait(times * 400 + 1500);
      const trips = sent.map((at) => heard.find((time) => time >= at && time < at + 0.38)).map((time, i) => time === undefined ? null : (time - sent[i]) * 1000);
      stream.getTracks().forEach((track) => track.stop());
      const { baseLatency, outputLatency, sampleRate } = context;
      await context.close();
      const good = trips.filter((value) => value !== null).sort((left, right) => left - right);
      return {
        sent: times, heard: good.length, all: trips.map((value) => value === null ? null : Math.round(value)), low: Math.round(good[0]), middle: Math.round(good[good.length >> 1]), high: Math.round(good[good.length - 1]),
        sampleRate, baseLatency: Math.round(baseLatency * 1000), outputLatency: Math.round((outputLatency ?? 0) * 1000),
      };
    },
    async light() {
      if (document.documentElement.dataset.theme !== "light") document.querySelector(".theme-toggle").click();
      await until(() => document.documentElement.dataset.theme === "light", "the light appearance");
    },
  };
})();
"ready";
