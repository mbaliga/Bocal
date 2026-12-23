// The page's side of `window.bocalHost` (web-source/app/native-bridge.ts) for
// every shell except Android, which implements the interface natively.
//
// Each shell runs this file before any of the page's own scripts. All native
// code sees one thing: `send`, a JSON message { name, ... }. Back from native:
// window.__bocalShell.pause() and window.__bocalShell.saveDone().
//
//   apple    iPhone and iPad, WKWebView
//   qt       Ubuntu Touch and Linux, QtWebEngine (qwebchannel.js is put in front)
//   windows  WebView2
//
// The bridge calls are synchronous booleans meaning "accepted", exactly as on
// Android, so everything that decides the answer is checked here.
(function () {
  "use strict";
  if (window.top !== window || window.bocalHost) return;

  var MAX_FILE_BYTES = 32 * 1024 * 1024;
  var apple = Boolean(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.bocal);
  var windows = Boolean(window.chrome && window.chrome.webview);
  var qt = Boolean(window.qt && window.qt.webChannelTransport);

  // ---- to native --------------------------------------------------------
  var channel = null;
  var waiting = [];
  function send(message) {
    var text = JSON.stringify(message);
    if (apple) window.webkit.messageHandlers.bocal.postMessage(text);
    else if (windows) window.chrome.webview.postMessage(text);
    else if (channel) channel.receive(text);
    else waiting.push(text);
  }
  if (qt) {
    new window.QWebChannel(window.qt.webChannelTransport, function (ready) {
      channel = ready.objects.bocal;
      waiting.splice(0).forEach(function (text) { channel.receive(text); });
    });
  }

  // ---- the bridge -------------------------------------------------------
  var saving = false;
  function safeName(name) {
    // The same rule as BocalFileSaver.sanitizeName on Android.
    var clean = String(name).replace(/[\\/:*?"<>|\u0000-\u001f\u007f-\u009f]/g, "_").trim().replace(/^\.+|\.+$/g, "").slice(0, 128);
    return clean || "bocal-download";
  }
  function safeMime(mime) {
    var type = String(mime).split(";")[0].trim();
    return /^[A-Za-z0-9!#$&^_.+-]+\/[A-Za-z0-9!#$&^_.+-]+$/.test(type) ? type : "application/octet-stream";
  }
  function webAddress(value) {
    try {
      var url = new URL(String(value));
      return (url.protocol === "https:" || url.protocol === "http:") && url.host && !url.username && !url.password ? url.href : null;
    } catch (_error) {
      return null;
    }
  }

  window.bocalHost = {
    setTheme: function (theme) {
      send({ name: "theme", theme: theme === "light" ? "light" : "dark" });
    },
    setKeepAwake: function (on) {
      send({ name: "keepAwake", on: Boolean(on) });
    },
    saveFile: function (name, mime, base64) {
      if (saving || typeof base64 !== "string") return false;
      if (base64.length > Math.ceil(MAX_FILE_BYTES / 3) * 4 || base64.length % 4 !== 0) return false;
      if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) return false;
      saving = true;
      send({ name: "save", file: safeName(name), mime: safeMime(mime), base64: base64 });
      return true;
    },
    openExternal: function (value) {
      var url = webAddress(value);
      if (!url) return false;
      send({ name: "open", url: url });
      return true;
    }
  };

  // Links to other sites open in the person's browser. The shells refuse any
  // navigation away from the bundled files, so this is the only way out.
  function followLink(event) {
    if (event.defaultPrevented || !event.target || !event.target.closest) return;
    var link = event.target.closest("a[href]");
    if (!link || link.hasAttribute("download") || !/^https?:$/.test(link.protocol)) return;
    if (new URL(link.href).origin === window.location.origin) return;
    event.preventDefault();
    if (event.type === "click" || event.button === 1) window.bocalHost.openExternal(link.href);
  }
  document.addEventListener("click", followLink, true);
  document.addEventListener("auxclick", followLink, true);

  // Recordings on iPhone and iPad are .m4a, which Files, Music and Mail can
  // play. Newer systems also offer WebM, which none of them open.
  if (apple && window.MediaRecorder) {
    var canRecord = window.MediaRecorder.isTypeSupported.bind(window.MediaRecorder);
    window.MediaRecorder.isTypeSupported = function (type) {
      return !/webm/i.test(type) && canRecord(type);
    };
  }

  // One way to save on every shell: the bridge. (Without canShare the page
  // does not try the web share sheet, which works in some of these engines
  // and fails without a word in others.)
  try { Object.defineProperty(navigator, "canShare", { value: undefined, configurable: true }); } catch (_error) { /* keep the engine's own */ }

  // ---- the microphone ---------------------------------------------------
  // While the system's microphone question is up, the app can briefly count
  // as "not in front". That is not the person leaving, and pausing then would
  // cancel the very request they are answering (the Android shell skips the
  // same pause).
  var asking = 0;
  var session = apple && navigator.audioSession ? navigator.audioSession : null;
  var liveTracks = [];

  // iPhone and iPad: "playback" is heard with the silent switch on, but does
  // not allow a microphone; "play-and-record" does. Changed around each use.
  function setSession() {
    if (!session) return;
    liveTracks = liveTracks.filter(function (track) { return track.readyState === "live"; });
    var type = asking > 0 || liveTracks.length > 0 ? "play-and-record" : "playback";
    try { if (session.type !== type) session.type = type; } catch (_error) { /* older system: its own default */ }
  }
  setSession();

  if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    var devices = navigator.mediaDevices;
    var original = devices.getUserMedia.bind(devices);
    devices.getUserMedia = function (constraints) {
      asking += 1;
      setSession();
      return original(constraints).then(function (stream) {
        asking -= 1;
        stream.getTracks().forEach(function (track) {
          liveTracks.push(track);
          track.addEventListener("ended", setSession);
        });
        setSession();
        return stream;
      }, function (error) {
        asking -= 1;
        setSession();
        throw error;
      });
    };
    if (session && window.MediaStreamTrack) {
      var stop = window.MediaStreamTrack.prototype.stop;
      window.MediaStreamTrack.prototype.stop = function () {
        stop.call(this); // fires no "ended" event of its own
        setSession();
      };
    }
  }

  // ---- from native ------------------------------------------------------
  function pause() {
    if (asking === 0) window.dispatchEvent(new Event("bocal:host-pause"));
  }
  Object.defineProperty(window, "__bocalShell", {
    value: { pause: pause, saveDone: function () { saving = false; } }
  });

  // A phone call or another app takes the sound away: stop tidily, keep what
  // was recorded, and wait for the next tap.
  if (apple && window.AudioContext) {
    var SystemAudioContext = window.AudioContext;
    window.AudioContext = class AudioContext extends SystemAudioContext {
      constructor(options) {
        super(options);
        this.addEventListener("statechange", function () {
          if (this.state === "interrupted") pause();
        });
      }
    };
  }

  // ---- iPhone and iPad: keep the practice history safe --------------------
  // The system may clear a web view's storage when a device runs out of room.
  // The shell keeps a copy of the settings and practice log in the app's own
  // folder and hands it back (window.__bocalRestore) if they are ever gone.
  if (apple) {
    var restore = window.__bocalRestore;
    if (restore && window.localStorage.length === 0) {
      Object.keys(restore).forEach(function (key) {
        try { window.localStorage.setItem(key, restore[key]); } catch (_error) { /* storage is off */ }
      });
    }
    delete window.__bocalRestore;
    var timer = 0;
    var copy = function () {
      window.clearTimeout(timer);
      timer = 0;
      var all = {};
      for (var index = 0; index < window.localStorage.length; index += 1) {
        var key = window.localStorage.key(index);
        all[key] = window.localStorage.getItem(key);
      }
      send({ name: "mirror", items: all });
    };
    ["setItem", "removeItem", "clear"].forEach(function (method) {
      var native = window.Storage.prototype[method];
      window.Storage.prototype[method] = function () {
        var result = native.apply(this, arguments);
        if (this === window.localStorage && !timer) timer = window.setTimeout(copy, 1000);
        return result;
      };
    });
    window.addEventListener("pagehide", function () { if (timer) copy(); });
    document.addEventListener("visibilitychange", function () { if (document.hidden && timer) copy(); });

    // An app does not zoom in on a text field when it is tapped.
    document.addEventListener("DOMContentLoaded", function () {
      var viewport = document.querySelector('meta[name="viewport"]');
      if (viewport) viewport.content += ", maximum-scale=1";
    });
  }

  // ---- QtWebEngine before 6.6 -------------------------------------------
  // fetch() refuses an app's own address scheme there; XMLHttpRequest does
  // not. Only the app's own files take this route.
  if (qt && window.fetch) {
    var systemFetch = window.fetch;
    window.fetch = function (input, init) {
      var address = new URL(typeof input === "string" ? input : input.url || String(input), document.baseURI);
      if (address.protocol !== window.location.protocol) return systemFetch.call(window, input, init);
      return new Promise(function (resolve, reject) {
        var request = new XMLHttpRequest();
        request.open("GET", address.href);
        request.responseType = "arraybuffer";
        request.onload = function () {
          resolve(new Response(request.response, { status: 200, headers: {
            "Content-Type": request.getResponseHeader("Content-Type") || "application/octet-stream",
            "Content-Length": String(request.response.byteLength)
          } }));
        };
        request.onerror = function () { reject(new TypeError("Failed to fetch")); };
        request.send();
      });
    };
  }
})();
