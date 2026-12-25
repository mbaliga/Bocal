# Bocal — Play Console answer sheet

> Only the **deltas** from `Personal-Tracker/store/HOUSE_DEFAULTS.md`. Metadata is
> under `android/fastlane/...` because the Android app is one target in a
> multi-surface repo (web standalone, two Next.js variants, models, research).
>
> First verified 2026-11-04 against `f10ed32`, updated 2026-12-22 for the release candidate
> (versionCode 11): source, workflows, and Google's help pages. No physical-device run or
> acceptance is recorded. CI installs only the debug APK on its emulators.
>
> Names: the controls that write a file are labelled **Download** (Analyze take), **Export**
> (Vocal take), **Export MIDI**, **Export MusicXML**, **Export mine** (saved exercises),
> **Share my progress** (practice data), **Save backup** (everything, takes included) and **Share the notes** (transcription text). In the
> Android shell each opens the system save-file picker ("Save As" below); Share the notes may
> open a share sheet instead. **Export brief** (Coach) uses the same path.

| | |
|---|---|
| applicationId | `com.asoc.bocal` (fixed by the Play Console app; Kotlin namespace stays `com.bocal.music`) |
| Version | `1.0.0-rc.1` (versionCode `11`), minSdk `26`, targetSdk `37`, compileSdk `37` |
| Category | **Education** or **Music & Audio**: an owner call. Google's pages give example listings only and no policy consequence for either. Education does not by itself trigger Families or Teacher Approved. |
| Tags | at most five, picked from Google's tag list in Console (they are not free text); choose ones that fit all 13 instruments, not only saxophone |
| Contact email | `bocal@asystemofcells.com` |
| Website | `https://asystemofcells.com/bocal` |
| Privacy policy | `https://asystemofcells.com/bocal/privacy` (working copy: `privacy-policy.md`) |
| Terms of service | `https://asystemofcells.com/terms` (the house terms; Bocal has its own section at `#bocal`) |

> **What ships:** the WebView shell under `android/` (`MainActivity` -> `WebAppScreen`),
> serving a single generated file, `assets/www/app.html` (built from `web-source` by
> `npm run preview:standalone`), from the virtual origin
> `https://appassets.androidplatform.net`. The legacy Next.js variants and `web-standalone`
> do not ship to Play.

## Where this stands

- The app has 13 instruments (nine woodwinds, two harmonicas, guitar, and a Vocal stage).
  The store title, short description and full description had still described saxophone,
  woodwinds and guitar only.
- CI builds the debug and minified release APKs on every pull request and runs the debug one on
  API 26 and API 35 emulators.
- `release.yml` ran green on 2026-12-09 (run 48399374803, versionCode 10) and produced a signed
  AAB, so the four signing secrets are set and valid. The repo has no tags. Whether a bundle
  was uploaded to Play is not recorded here, so the candidate uses versionCode 11.
- `qa/VERIFICATION.md` asserts no physical-device acceptance and no genuine production
  signing identity. `android/DEVICE_TEST_PLAN.md` has not been recorded as run.

## Blockers before the first upload

### 1. The release build

- **Signing works.** The keystore secret must be one line of Base64 (`base64 -w0`). Let Play
  manage the app signing key and keep this one as the upload key.
- **The release workflow now stops on** a tag that does not match `versionName`, a bundle whose
  web app differs from the one just tested, an unsigned or debug-signed bundle, and a merged
  manifest that asks for `INTERNET`, `AD_ID` or `ACCESS_NETWORK_STATE`. It uploads
  `SHA256SUMS` beside the AAB.
- **The dependency audit is clean** with no allowlist entry (2026-12-22).
- **The R8-minified release has been built in CI but never run.** Minify and shrink are on
  for release. CI installs only the debug APK, so the `bocalHost` bridge, Save As and the
  update screen have not been seen working in a minified build. `proguard-rules.pro` keeps the `@JavascriptInterface`
  methods, which is the usual rule.
- **The merged release manifest is checked.** CI lists the permissions of the built release APK
  and fails on anything beyond the table below; `verify-aab.sh` checks the signed AAB.
- **Never upload the `beta` build type.** It is `initWith(debug)` with
  `applicationIdSuffix .beta`, so it is debuggable with WebView remote debugging on, and its
  own manifest adds `INTERNET` (a local-network session bridge that nothing in the UI
  reaches). Play rejects debuggable bundles, and every "no `INTERNET`" statement below is
  about the release variant only. The Play AAB comes from `bundleRelease`.
- **`versionName` is `1.0.0-rc.1`**, which shows on the app info page. Play accepts it. For
  production consider `1.0.0` with the next versionCode (and a changelog file of that number).
- **Store graphics are drafts**: icon, feature graphic and five browser captures are in place
  (`android/fastlane/.../images/README.md`). They predate the December phone dock, so retake the
  phone screenshots before submitting.

### 2. Behaviour a first-run reviewer or user would hit

All found by reading source; device-only unless stated.

| # | What | Where | Why it matters |
|---|---|---|---|
| 1 | **~~The first microphone grant does not start the tuner.~~ Fixed in #42 (unverified on a device):** audio starts inside the tap, the shell no longer sends a pause while the system prompt is up, and a denial shows a message. | `WebAppScreen.kt`, `useTuner.ts`, `audio-start.ts` | Check on a phone: device check 1. |
| 2 | **~~No privacy-policy link or text inside the app.~~ Done (code-complete, unverified on a device):** Settings has a Privacy panel linking the policy, the first-run guide links it too, and the Tune step says one sentence about the microphone before the first request. Google's User Data policy requires the link in the Console field *and* "within the app itself". | grep of the shell and `web-source/app` | Add a Settings entry (open the policy URL, or bundle the text). Not on the old checklist. |
| 3 | **~~Dead or misleading UI in the Play build.~~ Fixed:** the handoff download, the "release promotion is pending" banner and the model-sourcing list no longer appear in the Android app or on the hosted site. The Coach "Export brief" opens Save As like every other export. | `DownloadCenter.tsx`, `PracticeTools.tsx` | |
| 4 | **Delete flows rely on `window.confirm`**, and the shell overrides no `onJsConfirm`. If the stock dialog does not appear, deleting a take, log entry or melody silently does nothing. | `AnalysisView.tsx:462`, `VocalTakes.tsx:295`, `MelodyTarget.tsx:379`, `PracticeTools.tsx:497` | The deletion claims in the policy rest on this. |
| 5 | **Deletion is partial.** There is no delete-all or reset. The song wishlist, saved sessions and the skill evidence behind the rating (tuner summaries, fingering checks, rhythm taps) cannot be removed in the app, and the lesson note and coach plan can only be overwritten. Records that fail validation are never listed, never counted toward the 12-take cap, and cannot be deleted in-app. | `takes-store.ts:78-85`, `practice-data.ts`, `PracticeTools.tsx:233-239` | "Users can delete data in the app" would overstate. The policy now says what can and cannot be removed. |
| 6 | **~~In-app copy contradicts the listing.~~ Fixed:** "stay in this browser" now reads "stay on this device", and the sax lab says its fingerings follow published references and that no teacher has reviewed them. | `InstrumentExperience.tsx`, `AnalysisView.tsx`, `SaxophoneLab.tsx` | |
| 7 | **~~The practice export says "Saved." too early.~~ Fixed:** it says "Choose where to save it."; the system picker reports the result. | `PracticeTools.tsx`, `takes-store.ts` | |
| 8 | **Target 37 has only been compiled.** CI emulators run API 26 and 35. Edge-to-edge sets `setDecorFitsSystemWindows(false)` with no cutout or IME inset handling and no `windowSoftInputMode`; Back is a no-op if the page's callback is dropped; `configChanges` omits `fontScale`, `density`, `locale`, `layoutDirection`. | `MainActivity.kt:12`, `WebAppScreen.kt:108-125`, `AndroidManifest.xml:14-19` | Quality on Android 16 and 17, not a form item. |

Smaller: the onboarding counts temperaments as "11 built in, plus a custom" (code: 10 named plus Custom);
a take in progress is stopped and saved when the user leaves the screen; some caps drop the
oldest entries silently once full.

### 3. Owner decisions this sheet does not make

- **Title and brand.** `Bocal: Woodwind Lab` excluded harmonica, guitar and voice, and
  "Woodwind Lab" appears nowhere in the app (the launcher label is `Bocal`). The listing now
  uses `Bocal: Tuner and Practice`. Revert it if you want the old positioning.
- **Category** (Education or Music & Audio), and **versionName** (see above).
- **Licence.** There is no `LICENSE` covering `android/` or `web-source/`. Draft PR #21 would
  add PolyForm Noncommercial 1.0.0. See **F-Droid**.
- **Account type.** Google's testing page (answer 14151465, fetched 2026-11-04) requires a
  personal account created after 2023-11-13 to run a closed test with at least 12 testers
  opted in for 14 days before applying for production access. Its device-verification page
  (answer 14316361) separately requires a non-rooted physical Android 10+ device. Whether the
  A System of Cells account is personal or organisation is not recorded.

### 4. Outside the repo, not checked

`https://asystemofcells.com/bocal/privacy` returning 200 for a logged-out reader (and
matching the working copy), the `bocal@asystemofcells.com` alias delivering, and the Play
Console account state.

## Model licensing and attribution

Two third-party glTF models ship in the Android bundle, inlined as base64 in `app.html`. Both
are recorded as **CC BY 4.0** in `web-source/public/models/ATTRIBUTION.md`: "saxophone alto"
by ANDRIANIAINAToky and "Oboe - Howarth Conservatoire S20C (Instrument)" by WarderiiK. The
earlier CC BY-NC clarinet model was removed. The repo's 35 in-house models do not ship.

CC BY 4.0 permits redistribution and adaptation, commercial use included, with credit, the
licence link and a change notice. Credit and licence link are in the app: the "Settings &
model library" overlay (`DownloadCenter.tsx:85-96`) and a credit line with a link in each
lab. The listing carries the credit too. The in-app change notice says only that Bocal
optimised the files for mobile and changed runtime materials; `ATTRIBUTION.md` also records
that both models' meshes were re-segmented, which the app does not state. Still open:

- [ ] Owner review of the final attribution and legal posture. This record comes from the
      owner's notes and was not re-checked against Sketchfab; re-check both pages at submission.
- [ ] The seven `bocal-*-cinematic.webp` images on the instrument picker have no recorded
      source or licence. The repo calls them generated visual masters, so the question is the
      generator's terms, not a photo licence. Do not use them in store graphics.
- [x] Notices for React, three.js, Lucide and the Geist fonts are in the app: Settings, Credits,
      Open-source licences.
- [ ] The launcher icon artwork carries a small ® beside the sax key. That mark says a trademark
      is registered; if it is not, have it removed from the icon.

## WebView requirement

`minSdk` is 26 (Android 8.0), but Bocal also needs **Android System WebView 69 or newer**
(`MIN_WEBVIEW_MAJOR` in `WebViewFloor.kt`, matching the bundle's `chrome69` build target).
On an older or missing WebView the shell does not create a WebView; it shows a native
"Bocal needs a newer WebView" screen with Update WebView and Try again buttons
(`WebViewUpdateScreen.kt`). Update WebView opens Google Play for `com.google.android.webview`,
so it is wrong where the provider is a different package.

CI never shows that screen (both emulators, API 26 with Chrome 69 and API 35, meet the floor).
The floor is proven for script parsing only: `globals.css` also uses `100dvh`, `inset` and
`aspect-ratio`, which `check-bundle-syntax.mjs` does not cover. Worth a line in support copy.

## Deltas from the house defaults

### App access
All functionality is available without special access. There is no account or login.

### Data safety
**No data collected. No data shared.** This follows from Google's definitions
(help answer 10787469, fetched 2026-11-04): "collect" means transmitting data off the
device, and data "only processed locally on the user's device and not sent off device" does
not need to be disclosed. Microphone audio and recorded takes are held in the app's private
storage and never transmitted, so no audio data type is declared.

`HOUSE_DEFAULTS.md` sections 2 and 3.8 say the form "still asks" about on-device data and
that every network call is HTTPS. Neither applies here: Bocal makes no network call, and the
encryption and deletion questions belong to the collected-data branch, so they are not asked.
Do not paste "Encrypted in transit: Yes" or "Users can delete data in the app".

The answer holds only while:

1. The release AAB has no `INTERNET` (and no `AD_ID`). Confirm on the signed bundle.
2. The `beta` build type never reaches the `com.asoc.bocal` track.
3. Nothing is ever transmitted: update this answer and the policy together if anything is.

What can leave the device, none of it Bocal transmitting: a credit or source link opens in
the system browser (sketchfab.com, creativecommons.org, yamaha.com, legere.com, and asystemofcells.com for the privacy policy link);
the Update WebView screen opens Google Play; Save As writes to a location the user picks
(possibly a cloud-backed provider); the transcription share may open a share sheet. All are
user-initiated. Android System WebView is a system component with its own settings; the
app adds no telemetry. The policy says all of this.

**Practice totals for other apps (rhythm feed).** Google counts "transferring user data from
your app to another app directly on the device" as sharing, but exempts a transfer "based on a
specific user-initiated action, where the user reasonably expects the data to be shared"
(answer 10787469, read 2026-12-22). Bocal's two hourly totals can be read only by an app that
holds `com.asoc.bocal.permission.READ_RHYTHM_FEED`, which Android grants only when the person
says yes in the system dialog. Ebbflow, the intended reader, is also by the same developer. So
"No data shared" stands on that exemption; the privacy policy describes the feed in full. If
you would rather not rely on an exemption, declare **App activity > Other actions, shared, for
app functionality, optional** instead.

**Home-screen widgets.** The launcher draws them on the device from a summary in Bocal's
private storage; nothing is collected or shared.

Recording is explicit and local: **audio is analysed in real time on the device. Recording
starts only when the user presses Record take on the Analyze screen or the Vocal stage;
on the Analyze screen an imported audio file (under 32 MiB) is also copied into the same
library. The library holds at most 12 takes; a recorded take stops at 10 minutes or at a 24 MiB size limit. Takes are
stored in the app's private IndexedDB, can be deleted one at a time, and are never
transmitted.** A take in progress is stopped and saved when the user leaves the screen, and
a take is kept only while the user stays on that screen if storage fails.

### Permissions
| Permission | Why | Play form? |
|---|---|---|
| `RECORD_AUDIO` | Pitch and tone detection. The core function. | No declaration form. |
| `MODIFY_AUDIO_SETTINGS` | Lets the in-app WebView open the microphone for the tuner. Normal permission, granted at install, no prompt. | No |
| `VIBRATE` | The optional "Feel the beat" metronome switch, off by default. Nothing else vibrates. | No |

The manifest also has `uses-feature android.hardware.microphone required=false`. The
release manifest has no `INTERNET`, storage, notification, foreground-service or
`WAKE_LOCK` permission; `androidx.core` is expected to merge a signature-level
`DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` (confirm on a build). The exported components
in the source manifest are `MainActivity` (launcher only), the six widget receivers (a launcher
must bind them) and the read-only `RhythmFeedProvider`, gated by Bocal's own dangerous
permission; the merged manifest is expected to
add androidx.profileinstaller's `ProfileInstallReceiver`, exported but gated by the system
`DUMP` permission. The shell grants audio capture only to the bundled origin,
never video, and only when `RECORD_AUDIO` is held.

**Rationale.** Google's prominent-disclosure rule applies where handling "may not be within
the reasonable expectation of the user". Where it applies, the in-app disclosure must be shown
in normal use and must immediately precede the runtime permission request (help answer
10144311). The shell shows none before the system prompt (the old sheet said one "must"
appear; it does not exist). A tuner whose button says "Start live tuner" arguably falls
outside the rule, so a pre-prompt may not be required, but add one sentence next to the first
mic control as cheap insurance, for example: "Bocal uses your microphone to hear your pitch.
Audio is analysed on this device and kept only if you tap Record."

### Target API
`targetSdk 37` is above Google's floor (API 36 for new apps and updates since 2026-08-31).
The one native library is `libandroidx.graphics.path.so`; nothing checks its 16 KB alignment.

### Content rating
- Category `Utility, Productivity, Communication, or Other` (or the educational one).
- Every question **No**: no user-to-user exchange, purchases, location, or open browsing.
  Record the certificate IARC returns rather than predicting a rating.

### Target audience
**18 and over only** (the house default). Ticking the minors-restriction box would block
teen students, so leave it unticked. Do not tick under-18 groups without reading the Families
policy: Google says 13-15 and 16-17 "may be considered to include children in some locales".
Avoid youthful imagery in the listing.

### Other App content
Ads **No**. Advertising ID **No** (confirm no `AD_ID` on the signed bundle). News, COVID,
government, financial **No**. Health **No**: the Vocal stage states it is not a vocal-health
measure. AI-generated content: not applicable; there is no generative feature (Coach mode is
a manual coach-and-student planner, transcription is pitch DSP, and the skill rating is a
fixed formula).

### Monetisation
No in-app purchases and no billing dependency.

### Minimum functionality
Google's Spam policy targets apps whose primary purpose is to drive affiliate traffic to a
website or "provide a webview of a website without permission from the website owner". Bocal
loads no website: it serves a bundled file from a virtual origin and adds native bridges (Save
As, keep-awake, theme, microphone mediation). The Functionality policy has no webview wording,
and neither page addresses bundled local assets, so how a reviewer treats this cannot be
settled from published text.

## F-Droid

Not possible today. No `LICENSE` file covers `android/` or `web-source/` (only
`web-standalone/LICENSE-CODE.md`, MIT, for the legacy variant, and `models/LICENSE-ASSETS.md`
for the non-shipping in-house models), so the code is all rights reserved. Draft PR #21
would add **PolyForm Noncommercial 1.0.0**, which is not an OSI or F-Droid free-software
licence and would also make "open source" wording false. Choose a licence before any F-Droid
work, and record the provenance of the cinematic images. The two CC BY 4.0 models are not a
non-free-asset problem.

## Listing gate

`HOUSE_DEFAULTS.md` 4.3 rule 4 says never claim behaviour that is not device-verified. No
physical-device acceptance is recorded, so the copy in `android/fastlane/` is drafted and
ready, not cleared. Do not upload until the matching check is run on a phone, or cut the
sentence.

| Listing claim | Cleared by |
|---|---|
| Pitch from the microphone (and, in the policy, that Bocal stops listening when you leave the app and does not start again until asked) | `android/DEVICE_CHECKS.md` 1 to 3 |
| Saxophone fingering trainer and chart | "Sax detailed Lab" |
| Oboe 3D model and part names | "Howarth S20C oboe" |
| Light and dark themes (changelog) | **no row. Add a theme step.** (`DEVICE_TEST_PLAN.md` "Accessibility", which tests largest font and display size, is a release check and not a listing claim.) |
| Record take, import, tags, compare, delete, export (Download on Analyze, Export on Vocal), survive a restart | **no row. Add one** (also exercises `window.confirm`, row 4) |
| Vocal stage, harmonicas, guitar, transcription, metronome, tone generator, repeat-after-me drill | **no row. Add one or cut the sentences** |
| "Does not ask for the internet permission" | `apkanalyzer` on the signed AAB |

## Pre-submit checklist

- [ ] Decide the category and whether to ship as `1.0.0-rc.1` or `1.0.0`
- [ ] Run `android/DEVICE_CHECKS.md` on a phone with the signed build
- [ ] Publish `privacy-policy.md` (22 December 2026: widgets and practice totals are new) at the
      privacy URL; confirm 200 and that the mail alias delivers
- [ ] Retake the phone screenshots with the December navigation
- [ ] Owner review of model attribution and of where the cinematic images came from
- [ ] Decide on the ® in the launcher icon (see Model licensing above)
- [ ] Choose a licence; decide on PR #21
- [ ] Confirm account type and closed-test needs; re-check the live Data safety wording at submit time

## Trader status (EU Digital Services Act) and the terms-of-service link

Play Console asks every developer account to declare **trader or non-trader** (EEA and UK law) by
**1 February 2027**, and a trader is also asked for a **terms-of-service link per app**; contact
details start showing on store listings from 1 March 2027. Missing the declaration can block
updates or remove apps. Where: Manage account > Account details > About you (account level), then
Monitor and improve > Policy and programs > App content (per app).

- **The declaration is the owner's, not mine.** Google says it cannot make the legal call, and I
  cannot either. It turns on whether the maker acts for business, trade or professional purposes
  (paid apps, in-app purchases and steady ad income are the usual signals), not on this one app.
- **What Bocal does today:** there is no payment code in Bocal (no billing library, no price, no
  paywall). Coach mode is a manual coach-and-student planner (see the AI-generated-content note
  above). If Coach is meant to be a paid feature, it needs Play Billing, store-page disclosure and
  the trader declaration before it ships.
- **If you declare as a trader**, Play shows a name, address, phone and email on the listing for
  EEA and UK users (sources differ on whether other regions see it too). Decide which address and
  phone number to use before you declare; a PO box is reportedly not accepted.
- **Terms link:** `https://asystemofcells.com/terms` (draft, added in asystemofcells PR #61).
  It has no governing-law or jurisdiction clause on purpose; that is a decision for the owner
  and a lawyer. Have the terms reviewed before relying on them.
