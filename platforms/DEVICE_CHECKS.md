# Device checks

What a build server can't show. None has been recorded as run yet. Start each from a fresh install.

## iPhone and iPad

Needs a Mac with Xcode and an Apple ID: open `apple/Bocal.xcodeproj`, pick your team, run on the device.

1. **First tap.** Skip the guide, tap Start live tuner. iOS asks for the microphone; allow it. The
   tuner starts on that same tap and follows a note you play.
2. **Silent switch.** Switch the phone to silent. The metronome and Hear reference A can still be heard.
3. **Speaker.** Start the tuner, then play the reference tone: it comes from the loudspeaker, not the
   earpiece, and returns to full volume when the tuner stops.
4. **A call.** Ring the phone while the metronome runs. The sound stops, and Start works after the call.
5. **Headphones.** Pull out wired or put away Bluetooth headphones while it plays: it stops. The tuner
   still reads correctly with Bluetooth headphones on.
6. **Take.** Record ten seconds, close Bocal from the app switcher, reopen: the take is there and plays.
   Download opens the share sheet, and Save to Files keeps an `.m4a` that plays in Files.
7. **iPad.** Turn it, then put Bocal beside another app at half and at a third of the screen. Nothing is
   cut off, on any of the five screens.
8. **Screen.** Leave the metronome on for longer than the auto-lock time. The screen stays on; after
   Pause it locks as usual.

## Ubuntu Touch

Install the `.click` with the UT Tweak Tool, or `pkcon install-local --allow-untrusted` on the phone.

1. **First tap.** Tap Start live tuner. The phone asks for the microphone; allow it. The tuner follows
   a note you play.
2. **Size.** Text and buttons are as large as in other apps, and nothing sits under the bottom edge.
3. **Metronome.** Two minutes at 120: steady, and the screen stays on.
4. **Leaving.** Swipe to another app and back. The sound has stopped and starts again only on a tap.
5. **Take.** Record ten seconds, close Bocal, reopen: the take is there and plays.
6. **Saving.** Download on a take: choose Files or Music, and the recording is there.
7. **Opening.** Import a recording: choose an app, pick a file, and it opens in Analyze.
8. **3D view.** The saxophone turns smoothly with a finger.

## Linux

Install with `sudo apt install ./bocal_*.deb`.

1. **First tap.** Start live tuner: Bocal asks for the microphone once. Allow. It follows a note you play.
2. **Your sound setup.** Choose another microphone in the system's sound settings: the tuner uses it at
   the next start.
3. **Metronome.** Two minutes at 120: steady, no crackle, and the screen doesn't lock.
4. **Take.** Record, close, reopen: the take is there. Download saves it where you say.
5. **Look.** The icon shows in the launcher and dock. The window is sharp on a scaled display.

## Windows

The installer is unsigned: Windows shows "Windows protected your PC". Choose More info, Run anyway.

1. **First tap.** Start live tuner: Bocal asks for the microphone once. Yes. It follows a note you play.
2. **Blocked by Windows.** Turn off Settings, Privacy, Microphone, "Let desktop apps access". Start
   again: Bocal says it needs permission, and works once it is back on.
3. **Metronome.** Two minutes at 120: steady, no crackle, and the screen doesn't sleep.
4. **Take.** Record, close, reopen: the take is there. Download saves it where you say.
5. **Look.** The title bar follows Bocal's light and dark. The window is sharp when moved between
   screens of different scale.
6. **Removing.** Uninstall asks whether to delete your practice history. No keeps it for a reinstall.
