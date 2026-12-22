# Privacy on iPhone, iPad, Ubuntu Touch, Linux and Windows

`docs/store/privacy-policy.md` describes the Android app. What it says about the microphone, takes
and stored data holds here too, because it is the same app. Before any of these is published, the
page at asystemofcells.com/bocal/privacy needs these differences added. Read against the code on
22 December 2026.

- **Nothing is sent anywhere.** The app loads only its own files, and its web engine is told to refuse
  every other address. On Ubuntu Touch the system also withholds the network, because the package
  does not ask for it. The other systems have no permission to refuse it by.
- **Microphone question.** Asked the first time you tap a button that listens. iPhone, iPad and
  Ubuntu Touch ask themselves and keep the switch in their settings. Linux and Windows have no
  question of their own, so Bocal asks, and remembers a yes. On Windows the system's microphone
  switch for desktop apps still applies.
- **Where data lives.** iPhone and iPad: the app's private storage, with a second copy of settings
  and the practice log beside it. Both are kept out of iCloud and computer backups. Ubuntu Touch: the
  app's own folder. Linux: `~/.local/share/bocal`. Windows: `%LOCALAPPDATA%\Bocal`. On Linux and
  Windows other programs you run can read those folders.
- **Deleting it.** iPhone, iPad and Ubuntu Touch: remove the app. Windows: the uninstaller asks. Linux:
  delete `~/.local/share/bocal` and `~/.config/bocal.conf` yourself; removing the package keeps them.
- **Web engine.** Bocal runs on a web engine that belongs to the system. On Windows that is Microsoft
  Edge WebView2, which updates itself and follows Windows' own diagnostic-data setting.
- **No widgets and no practice totals for other apps.** Those are Android only.

Store answers, all of them: no data collected, no tracking, no accounts, no ads. The iPhone and iPad
privacy manifest (`apple/Bocal/PrivacyInfo.xcprivacy`) says the same.
