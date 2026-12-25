# Device checks before a release

Twelve checks on a phone, with the signed build. None has been recorded as run yet.
Start from a fresh install (uninstall any test build first; export takes you want to keep).
`DEVICE_TEST_PLAN.md` has the longer engineering plan.

1. **First microphone tap.** Finish the first-run guide, tap the start button on Tune, choose
   "While using the app". The tuner starts on that same tap and shows a note when you play.
2. **Say no.** Clear the app's storage, open it, tap start, choose "Don't allow". A message says
   the microphone is needed and everything else still works.
3. **Leave and return.** With the tuner running, go to the home screen and come back. It has
   stopped, the microphone dot is gone, and it does not start again until you tap.
4. **Navigation.** Tap all five tabs, upright and sideways. The dock never covers a control.
   Android Back closes an open sheet first, then returns to Tune, then leaves the app.
5. **Metronome.** Play Pulse at 120 for two minutes. The beat is steady and the screen stays on.
6. **3D Lab.** Alto saxophone, then oboe: the model appears within a few seconds, turns with a
   finger, and lights the keys of a chosen note. The page still scrolls when you swipe up on it.
7. **Takes.** Analyze: record ten seconds, close the app fully, reopen. The take is there and
   plays. Download opens Android's Save As. Delete asks first, then removes it.
8. **Backup.** Practice, Save backup: Android's Save As opens. Clear the app's storage, open it,
   Practice, Restore backup, pick the file: the log, songs, settings and takes are back.
9. **Timer and widgets.** Add "This week" and "Now studying". Start the timer, leave with Back,
   reopen after a minute: it is still running. Stop it: the log and "This week" show its time.
   Song titles stay hidden until you tap the eye.
10. **Ebbflow** (only if it is installed with its reader). It asks to "read your practice in
    Bocal". Allow it: it shows minutes for hours that have ended. Refuse: it shows none.
11. **Large text.** Set Android's font size to the largest. Every button can still be read and
    reached on Tune, Pulse and Settings.
12. **Offline and links.** In flight mode the whole app works. Back online, Settings, Privacy
    policy opens the page in your browser.
