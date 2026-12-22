# Bocal

Bocal is a local-first music practice app: a stable-note tuner, pulse and practice
tools, local analysis, and instrument-specific fingering/anatomy learning, covering
thirteen instruments (nine woodwinds, two harmonicas, guitar and Vocal).

## Current product (read this first)

**`web-source/` is the current shipping app** and the only actively developed
product surface. For what Bocal actually does today, read
[`docs/BOCAL_HANDOFF.md`](docs/BOCAL_HANDOFF.md) (the single source of truth for
product state) and [`web-source/README.md`](web-source/README.md). The rest of this
file, `web-standalone/`, `web-source-v6/`, `models/`, `research/` and `qa/` are the
historical record of the 0.2 → 0.5 import described below; they are not maintained
as part of the live product.

## Layout

| Path | Contents |
| --- | --- |
| `web-standalone/` | TypeScript/Vite standalone app. `dist/` is the ready-to-host static build (serve over HTTPS — microphone access requires it). |
| `web-source/` | Next.js/vinext hosted-Sites variant, including the client-only 3D loading boundary. |
| `web-source-v6/` | Later, divergent iteration of `web-source`. Not a drop-in replacement — see [The v6 source](#the-v6-source). |
| `android/` | Android WebView shell (version 0.6.0, versionCode 7) hosting `web-source`'s app verbatim — see [Android and model licensing](#android-and-model-licensing). |
| `models/` | 35 original educational woodwind GLBs, plus catalog, generator and validator. |
| `research/` | 84-row TonalEnergy parity matrix, 10 personas × 5 workflows, source ledger, baseline delta. |
| `docs/` | Product handoff (MD/DOCX/PDF), saxophone validation and parity spec, alto 3D model brief, music-learning baseline. |
| `qa/` | Verification record: what was checked, and what explicitly was not. |
| `screenshots/` | Prototype screenshots. |

## Getting started

The current web app is the fastest way to see Bocal running:

```bash
cd web-source
npm ci
npm run dev
```

Run the standalone build and its browser gates before packaging Android:

```bash
npm run preview:standalone
npm run test:e2e
npm run test:theme
```

To validate the 3D model set:

```bash
python3 models/validate_models.py
```

## Status and limits

The 0.2 handoff was candid about what had and had not been verified, and that
carries over to this import. `qa/VERIFICATION.md` is the original record.

**Verified in the current source:** `models/validate_models.py` passes: 35 GLBs parse
as glTF 2.0 and agree with the catalog, with 465 named interactive controls. In
`android/`, `static-check.sh` passes — the XML parses, the standard build has no `INTERNET`
permission, and the WebView shell and native bridge are wired. GitHub Actions has
also produced the current debug APK and standalone web artifact from `main`.

**Carried over from the handoff, not re-checked here:** the 27-page document render
and page-by-page review. The 0.2 claim that the Android asset bundle mirrored the
standalone build no longer holds — 0.5 replaced those assets entirely.

**Not verified:**

- **No signed release APK/AAB is included.** CI produces a debug APK on pushes, but
  a Play-acceptable signed AAB requires the upload-keystore secrets named in
  `android/README.md`. The release workflow now fails closed without those secrets
  and verifies the signed AAB when they are configured. `android/build-apk.sh`,
  `verify-apk.sh` and `device-release-check.sh` document the remaining device pass.
- **The 35 in-house 3D models are educational reference geometry, not repair or CAD
  models.** Only the alto saxophone has a core note map. Other instruments expose
  recognizable parts and controls but must not be presented as certified fingering
  tutors until family specialists approve their note maps and mechanisms. In the
  current app exposes only the licensed sax/oboe models for 3D and uses explicit
  2D chart tiers for the other chart-supported instruments.
- Microphone accuracy, latency, octave errors, metronome long-run drift and
  battery/thermal behavior are untested — they need labeled audio fixtures and
  representative devices.
- Automated Chromium smoke and theme audits are release gates; WebGL appearance,
  microphone accuracy and long-run behavior on representative physical devices
  remain open gates.
- Any claim of parity with or superiority to TonalEnergy is unproven, and would
  require moderated matched-task studies on a shared device and audio corpus.

## Android and model licensing

`android/` is now a thin WebView shell (`MainActivity` -> `WebAppScreen`) that hosts
`web-source`'s app verbatim from a bundled `assets/www/app.html`; the six-workspace
native Compose UI, its five audio engines and the separate in-app 3D Lab
(`assets/www/lab.html`, a vendored Three.js runtime and duplicate glTF model trees)
described in earlier versions of this document have been deleted as dead code —
nothing reachable from `MainActivity` ever loaded them, and removing them took the
debug APK from ~34 MB to ~19 MB. `INTERNET` is absent from standard builds; the
unfinished optional shared-session beta has a separate beta build type that needs it;
`RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS` (WebView audio capture, granted at install)
and `VIBRATE` are the only permissions, and `allowBackup` is now
`false`.

The web app's own saxophone and oboe 3D labs inline **two** detailed third-party
glTF models (alto sax, Howarth oboe) as base64 inside `app.html` — see
`web-source/public/models/ATTRIBUTION.md` for licences and credits. The clarinet
model referenced in earlier drafts of this repository was CC-BY-NC-4.0 (no
commercial use) and is not shipped.

## Sharing with Ebbflow (rhythm feed)

The Android app is a producer of `rhythm-feed/1` (the contract lives in
`mbaliga/Shared-Libraries-asoc`, `docs/RHYTHM_FEED.md`), so another app the person
chooses, such as Ebbflow, can see how much they practise and when.

- **What is shared:** two totals per clock hour, `bocal.practice.minutes` (minutes
  practised, split into the hours they fell in) and `bocal.sessions` (practice
  sessions started in that hour). Nothing else: no instruments, pieces, notes,
  labels, recordings or scores. A session is one entry in the practice log, sent
  from the page as its start and end time only.
- **On the phone only.** The totals sit in a small database in Bocal's own storage
  and are served by a read-only `ContentProvider`. Nothing goes over the network.
- **Nothing is read until the person allows it.** Bocal defines its own *dangerous*
  permission, `<applicationId>.permission.READ_RHYTHM_FEED`; Android asks the person
  in a system dialog when a reader wants it, and they can take it back in Settings.
  This defines a permission for other apps; Bocal itself requests no new one.
- An hour's totals are served only once that hour has ended. Deleting or editing an
  entry in the practice log does not change totals already written.

The producer code is vendored, unchanged, in
`android/app/src/main/java/com/asystemofcells/rhythmfeed/` and must stay in sync
with rhythm-feed 0.1.0.

## The v6 source

`web-source-v6/` is the one part of the import that is not a subset of the 0.2
handoff. It diverges from `web-source/`: it adds `app/alto-sax-model.ts`,
`app/sax-setup-data.ts`, an `examples/d1` directory and a `sax-data.test.mjs` test,
and it drops `drizzle/` and `public/`. Its README is still un-customized
vinext-starter boilerplate, so treat it as work in progress rather than a finished
successor. Reconciling it with `web-source/` is an open task.

## Provenance

Imported from `Bocal_COMPLETE_ChatGPT_Bundle_2026-08-12`. All 551 bundle checksums
verified before import.

The bundle shipped eight package snapshots, six of which were byte-identical subsets
of the complete handoff (`android`, `models`, `research`, `web-standalone`, the
static ready-to-host build, and the hosted-sites source fix). Those duplicates and
the original ZIPs were dropped in favor of a single de-duplicated tree; every unique
file is preserved. `docs/Import_Bundle_Manifest.md` and
`docs/Bocal_0.2_Handoff_README.md` retain the original manifests.

Personal saxophone reference photographs and two user-supplied motion-reference
videos were excluded upstream as source inputs rather than publishable artifacts.

## Licence

Licensed under the [Apache License 2.0](LICENSE) (SPDX: `Apache-2.0`). Copyright 2026 Madhav Baliga.
Generated 3D model assets under `models/` are CC BY 4.0; see `models/LICENSE-ASSETS.md`.
