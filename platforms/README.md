# Bocal on iPhone, iPad, Ubuntu Touch, Linux and Windows

One app, five homes. Each is a thin shell around the same tested web build the hosted site uses
(`npm run build:site`), as `android/` is around the single-file one. There is no Mac version: that
was ruled out.

| Folder | What it is | Web engine | Needs |
|---|---|---|---|
| `apple/` | iPhone and iPad, Swift | WKWebView | iOS or iPadOS 16.4 |
| `qt/touch/` | Ubuntu Touch, C++ and QML | the phone's QtWebEngine 5.15 | Ubuntu Touch 24.04-1.x |
| `qt/desktop/` | Linux, C++ | the system's QtWebEngine 6 | Ubuntu 24.04 or newer |
| `windows/` | Windows, C# | Microsoft WebView2 | Windows 10 (1809) or 11 |
| `host/` | `host.js`, the bridge all of them share | | |
| `test/` | the checks CI runs against each built app | | |

`identity.xcconfig` holds the name, version and IDs for all of them.

## What the shells do

- **Files.** The app loads from its own folder at its own address (`bocal://app/`, on Windows the
  reserved `app.bocal.invalid`). The engine is told to refuse everything else, the engine's own
  background errands are off, and links to other sites open in the person's browser. The Ubuntu
  Touch package does not ask for the network permission, so there the system enforces it.
- **Sound.** The tuner uses the engine's microphone with echo cancelling, gain control and noise
  removal off. iPhone and iPad play with the silent switch on, and a call or unplugged headphones
  stop the sound until the next tap.
- **Microphone question.** Always at the first tap on a button that listens, never at start. iPhone,
  iPad and Ubuntu Touch ask themselves; Linux and Windows have no such question, so Bocal asks once.
- **The bridge.** The same four calls as Android: appearance, keep the screen on, save a file, open
  a link. Home-screen widgets and the practice totals for Ebbflow are Android only.
- **Saving.** A save dialog on Linux and Windows, the share sheet on iPhone and iPad, Content Hub on
  Ubuntu Touch. Takes are `.m4a` on iPhone and iPad, which their other apps can play, and `.webm`
  everywhere else.
- **History.** Kept in the engine's storage between runs. iPhone and iPad may empty a web view's
  storage when the device is full, so there the settings and practice log have a second copy.

Electron was not needed: every system here has a maintained engine that captured and played sound
correctly in the checks, and shipping a private copy of Chromium would add about 100 MB and make
its security updates Bocal's job.

## Build

```bash
cd web-source && npm ci && npm run build:site && cd ..

# Linux: a .deb in build/linux
node platforms/stage-web.mjs web-source/site-dist platforms/qt/web
cmake -S platforms/qt -B build/linux -DBOCAL_TARGET=desktop && cmake --build build/linux && (cd build/linux && cpack)

# Ubuntu Touch: a .click (needs Clickable and Docker)
(cd platforms/qt/touch && clickable build --arch arm64)

# Windows, in PowerShell: the app, then the installer (needs Inno Setup 6)
node platforms/stage-web.mjs web-source/site-dist platforms/windows/web
dotnet publish platforms/windows/Bocal.csproj -c Release -o build/windows -p:BocalVersion=1.0.0 -p:BocalPrerelease=rc.1

# iPhone and iPad: open platforms/apple/Bocal.xcodeproj in Xcode 16 or newer
node platforms/stage-web.mjs web-source/site-dist platforms/apple/web
```

`.github/workflows/platforms.yml` and `platforms-apple.yml` do all of this on every pull request and leave the packages on
the run's page. They are unsigned.

## What is checked, and what is not

CI installs each package, then drives the installed app from outside (`test/`): a known tone into
the tuner, the metronome's timing, every screen, a recorded take saved to a file, no way out to the
network, and the history after a restart. The Linux and Ubuntu Touch runs use a software sound card
that feeds what is played back into the microphone. Windows runners have no sound device, so there
the engine's stand-in microphone reads the tone from a file. The Apple simulators' stand-in plays no
single note: it shows that asking, listening and stopping work, and for the measured reading and the
recorded take the check hands the page a tone of its own.

None of that is a real microphone, speaker, phone or tablet. `DEVICE_CHECKS.md` lists what only
those can show.
