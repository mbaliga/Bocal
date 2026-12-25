# images/

Sizes: Play Console help, "Add preview assets" (support.google.com/googleplay/android-developer/answer/9866151).

## Present (draft)

- `icon.png` 512x512, from the Bocal logo.
- `featureGraphic.png` 1024x500, RGB (no alpha): logo, wordmark, the store tagline and a phone showing the tuner.
- `phoneScreenshots/` five 1080x2160 RGB PNGs (2:1, the most Play allows):
  1. tuner, pitch locked (E5, +3 cents)
  2. tuner reading with the calibration scale
  3. the alto saxophone lab, key glow on the 3D model
  4. Analyze, live waveform
  5. metronome

**These are browser captures, not device captures.** They are the current build's standalone web bundle
(`npm run preview:standalone`) in headless Chromium at 360x720 CSS px, scale 3, with a synthetic 392 Hz
tone as the microphone. The UI is the same code the Android shell hosts, but the Android WebView, system bars
and fonts can differ. Replace them with device captures (`adb exec-out screencap -p`) before submitting if you
want the strict version. Not captured: the Vocal stage (the instrument picker would not close in the script).

**They show the phone navigation from before December 2026.** `node tests/store-screenshots.mjs` (after
`npm run build:site`, in `web-source/`) draws the same five from the current build; every pull request
run keeps them for three days in its `bocal-verification-evidence` download, under `store/`. Look at
them, then copy them over the files in `phoneScreenshots/`.

## Rules for any image that goes in the listing

- A screenshot that shows the alto saxophone or the oboe model must carry the CC BY 4.0 credit in the
  listing (the full description does; see `docs/store/play-console.md`).
- Do not reuse the seven `bocal-*-cinematic.webp` instrument-picker images or their
  `web-source/assets/source/*.png` masters: their source and licence are recorded nowhere. None of the
  captures above show the picker.
- Do not show the Settings model-sourcing list: it lists unshipped, paid and blocked candidates.
- The older `screenshots/` at the repo root are prototype captures at an aspect ratio past Play's limit. Do not upload them.
