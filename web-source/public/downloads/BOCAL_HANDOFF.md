# Bocal product and engineering handoff

**Version:** 2.1
**Date:** 22 December 2026
**Status:** Active release candidate for the web surface; Android device acceptance and teacher review are still pending
**Current public instruments:** Thirteen — see the table in §2. Nine woodwinds (alto/tenor/soprano/baritone saxophone, oboe, cor anglais, flute, clarinet, bassoon), two harmonicas (diatonic and chromatic), guitar and Vocal.
**Product principle:** local-first, educationally honest, usable in one or two taps during real practice

This is the single canonical handoff document. `web-source/public/downloads/BOCAL_HANDOFF.md`
is the copy served in-app from Settings → Download and must always match this file.
Any other file named `BOCAL_HANDOFF.md` elsewhere in the repository is stale and
should not be trusted.

## 1. What Bocal is

Bocal is a local-first practice companion for music learners, teachers and working
musicians: a dependable tuner, rhythm and practice workspace with instrument-specific
learning content, run entirely in the browser (or an Android WebView shell) with no
account. Standard Android builds have no `INTERNET` permission. An opt-in beta
  build adds it for the unfinished shared TCP session bridge; see
  `docs/LOCAL_SESSION_CORE.md`.

## 2. Instrument support

All thirteen rows below are selectable in the instrument picker today; none are
placeholders. `labTier` in `web-source/app/instruments.ts` drives what each
instrument's second workspace tab shows.

| Instrument | Pitch | Tuner | Lab (`labTier`) |
|---|---|---|---|
| Alto saxophone | E♭ | Yes | 3D fingering trainer on the licensed alto model |
| Tenor saxophone | B♭ | Yes | Fingering trainer, shown on the alto model, standard range only |
| Soprano saxophone | B♭ | Yes | Fingering trainer, shown on the alto model, standard range only |
| Baritone saxophone | E♭ | Yes | Fingering trainer, shown on the alto model, standard range only, no low A |
| Oboe | C | Yes | 3D anatomy preview + 2D fingering chart |
| Cor anglais | F | Yes | 3D anatomy preview shown on the oboe model + oboe fingering chart |
| Flute | C | Yes | 2D fingering chart, no 3D model |
| Clarinet | B♭ | Yes | 2D fingering chart, 3D model not licensed |
| Bassoon | C | Yes | 2D fingering chart, no 3D model |
| Diatonic harmonica | Any key (default C) | Yes | Hole chart for twelve keys, computed from the standard Richter layout, not teacher-reviewed; overblows and overdraws are marked unverified |
| Chromatic harmonica | C | Yes | Hole chart with a slide-in toggle, computed from the standard 12-hole layout, not teacher-reviewed; bends not charted |
| Guitar | — | String tuner | Chord fretboard chart + a follow player that waits for the played root |
| Vocal | C | Yes | Three-step self-paced warm-up and local practice log; pitch-first, no vocal-technique grading |

"harmonica" is the standard English name, "mouth organ" is the informal name, and it is a free reed wind instrument. The harmonica hole charts are generated from the standard layouts and badged "computed, not teacher-reviewed"; how many bends you can play varies by harp and player.

**Every fingering chart and the saxophone altissimo set are badged "not yet
teacher-reviewed"** — they are checked against two published references
(the Woodwind Fingering Guide and a second method-book source), which is a lower bar
than a qualified player's review. See `docs/CURRENT_STATE.md` for the full
instrument × capability matrix and known data gaps per instrument.

## 3. What each workspace does

- **Tune** — confidence-gated chromatic pitch detection (YIN-based), written/concert
  pitch display honoring each instrument's transposition, 11 built-in temperaments
  plus a custom temperament editor, adjustable reference pitch, sensitivity/damping
  presets, a 10-second pitch history (line or staff view), and a calibrated
  reference-tone generator with selectable waveform and precision.
- **Lab** (label varies by instrument tier) — the sax family's interactive 3D
  fingering trainer on a licensed alto model with key-glow; the oboe's 3D anatomy
  preview; 2D fingering charts for flute, clarinet and bassoon (and as a second view
  for oboe/cor anglais); the harmonicas' hole-and-breath chart, which lights the hole
  the tuner hears; the guitar's chord fretboard and follow player; Vocal's
  pitch-first singing prompts.
- **Pulse** — metronome with tap tempo, count-in, click voice options, silent-bar
  drills, saved presets and multi-section sequences, plus a drone.
- **Analyze** — live waveform and spectrum views, a harmonics/partial-level overlay,
  and named multi-take recording with import, loop, tempo playback, rename, delete
  and download. Takes are stored locally in IndexedDB when available, with a
  session-only fallback when it is unavailable; they are never uploaded.
- **Practice** — local practice-time logging, weekly goals, a streak indicator,
  lesson/setup notes, deterministic (non-random) skill-rating evidence, and a coach
  board covering pitch, rhythm, technique, repertoire and reflection with an
  exportable brief. Vocal warm-up sessions are logged as their own local activity.

## 4. Known gaps (do not ship copy that contradicts these)

This section exists so the handoff cannot drift out of sync with reality. It is not
exhaustive — see the source and regression tests named below for the current detail.

- No fingering chart or altissimo fingering has been reviewed by a qualified teacher.
- Some charts and saxophone altissimo fingerings remain unreviewed by a qualified
  player; source-level fixtures and badges do not replace that sign-off.
- The pitch tracker's capture window is instrument-specific, but real microphone
  validation at the extremes of every instrument remains outstanding.
- Vocal support is intentionally pitch-first: it does not claim to assess vocal
  technique, breath management, diction, or healthy range.
- The 3D models have a bronze default, with local material, keywork, mouthpiece,
  environment and camera controls available through the Look panel.
- Takes recorded in Analyze use local IndexedDB persistence when available and fall
  back to session-only storage when it is not; they are never uploaded.
- The Android shell is a WebView wrapper over this web build (`MainActivity` →
  `WebAppScreen`), not a native Kotlin/Compose UI; a signed release bundle was built in CI on 9 December 2026; no physical-device acceptance is recorded.

## 5. Technical architecture

- **Web app** (`web-source/`): Next.js/vinext, React, TypeScript, Three.js for the 3D
  labs. Client-only rendering for the 3D canvas; everything else is a normal React
  tree. No server-side state — all persistence is `localStorage`/IndexedDB in the
  visitor's own browser.
- **Android** (`android/`): a thin native shell. `MainActivity` sets content to
  `WebAppScreen()`, a WebView loading this app's static build from
  `appassets.androidplatform.net` (so `getUserMedia` works without cleartext
  traffic). Compile/target SDK 37. Permissions: `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`
  (WebView audio capture) and `VIBRATE` only — no `INTERNET`. Two third-party glTF instrument models ship,
  inlined in `app.html` (alto sax, oboe); see
  `android/THIRD_PARTY_NOTICES.md` and `android/MODEL_MANIFEST.md` for licensing.
  The earlier native Kotlin/Compose product surface was removed; the WebView shell
  is the only Android product surface.
- **Build/verification**: `npm run lint`, `npm run typecheck`, `npm run build`,
  `npm run test`, `npm run test:dist`, `npm run test:e2e`,
  `npm run test:theme`, and `npm run preview:standalone`. See
  `web-source/README.md` for the exact commands.

## 6. Release status

A signed Android release bundle was built in CI on 9 December 2026; nothing here records a store release. `android/fastlane/` and `docs/store/`
describe the intended Play Store listing and privacy policy; both must be checked
against the shipped bundle before store submission. The release workflow now fails
closed when signing secrets are absent and verifies the resulting AAB signature.

## 7. Personas and core workflows

- **Beginner woodwind/guitar student** — picks their instrument once in onboarding,
  tunes before every practice session, and leans on the fingering chart or 3D lab
  when a new note comes up in a lesson.
- **Returning intermediate player** — uses Pulse sequences and Practice logging to
  structure a session, checks Analyze's harmonics/spectrum view to hear intonation
  drift, and reviews the Practice streak and coach board weekly.
- **Teacher/coach** — uses the coach board to leave notes across pitch, rhythm,
  technique, repertoire and reflection, and exports a brief for a student; does not
  yet have a way to review or correct the shipped fingering data in-app (that stays a
  code change today — see §4).
- **Casual/curious visitor** — opens the instrument gallery, browses the Woodwinds,
  Strings and Vocal sections and the further-planned families, and may leave without
  an account, which the app supports (no sign-in exists at all).

Each persona's workflow is a straight-line loop: pick an instrument once, then tune,
learn, keep time and review, all inside one browser tab with no server round-trip
beyond the initial page load.

## 8. Capability requirements this handoff assumes

- **Local-first**: standard builds work with the microphone and the current page's
  `localStorage`/IndexedDB and do not require an account or network access. The
  unfinished optional shared-session beta uses local TCP networking and is not part
  of standard or release builds.
- **Instrument-honest**: an instrument's lab tier, tuner correction copy and
  onboarding copy must describe what that specific instrument actually has, not a
  generic "every instrument gets a 3D model" assumption. The instrument matrix and
  regression tests are the source of truth; check `docs/CURRENT_STATE.md` for the
  remaining data-review work.
- **Reviewable data**: any musical claim (a fingering, an altissimo note, a
  temperament's cent values) must be traceable to a cited source and badged
  accordingly, never presented with more confidence than a teacher's sign-off would
  imply.

## 9. Build, packaging and current release path

The web app builds via
`npm run build` (Next.js) and has a static "standalone" export path
(`npm run preview:standalone`) that the Android WebView shell is meant to serve.
`android/fastlane/` scaffolds a Play Store submission (title, short/full
description, changelogs). The bundled WebView asset is regenerated from
`preview:standalone`; release signing and Play Console submission remain
release-owner steps.

## 10. QA and release gates

Before any Android release is promoted beyond internal testing:

1. `npm run typecheck`, `npm run lint`, `npm run build`, `npm run test`, and
   `npm run test:dist` must pass with zero regressions.
2. `npm run test:e2e` must pass over the onboarding flow, the instrument picker, and every
   `labTier` in both light and dark theme, at a phone viewport, with zero
   `pageerror` events and no horizontal overflow.
3. `npm run test:theme` must pass the light/dark contrast audit.
4. A physical-device pass: microphone latency and accuracy, screen-lock behavior
   while the tuner or metronome is running, and status-bar/theme sync, none of
   which are exercised by the emulator-only checks above.
5. A named, qualified reviewer's sign-off on at least the flute, clarinet and
   bassoon fingering charts before removing the "not yet teacher-reviewed" badge
   from any of them.

## 11. Open decisions

- Whether guitar belongs in an otherwise woodwind-focused app long-term, or should
  be reframed as the first of a broader "strings" section (see the picker's
  Woodwinds/Strings split introduced alongside this handoff).
- Whether the Android shell should keep the click running in the background while
  microphone capture stops (current default), or match the metronome's behavior to
  the tuner's.
- Whether to invest further in the current bronze-study 3D finish and per-instrument
  material customization, or prioritize teacher review of the 2D chart data first.

## 12. Provenance

This repository also contains an earlier 0.2–0.5 import snapshot
(`web-standalone/`, `web-source-v6/`, `models/`, `research/`, `qa/`) that predates
the current instrument set and is not part of the live product; see the top-level
`README.md` for that history. `web-source/` is the only actively developed product
surface this handoff describes.
