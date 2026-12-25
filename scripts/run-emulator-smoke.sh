#!/usr/bin/env bash
set -euo pipefail
mkdir -p qa/reports/android
collect() {
  timeout 60 adb logcat -d > qa/reports/android/logcat.txt 2>&1 || true
  timeout 30 adb exec-out screencap -p > qa/reports/android/emulator.png 2>/dev/null || true
  # Real-WebView screenshots and layout diagnostics written by BocalScreenshotTest.
  timeout 60 adb pull /sdcard/Android/data/com.asoc.bocal/files/screens qa/reports/android/screens >/dev/null 2>&1 || true
}
trap collect EXIT
app=$(find emulator-apks -name app-debug.apk -print -quit)
tests=$(find emulator-apks -name app-debug-androidTest.apk -print -quit)
test -n "$app" && test -n "$tests"
adb install -r "$app"
adb install -r "$tests"
adb logcat -c || { sleep 3; adb logcat -c || true; }
# Time-box the run so a wedged app still leaves evidence: on timeout, dump
# every thread of the app (SIGQUIT writes ANR-style traces) before collect().
status=0
timeout "${BOCAL_INSTRUMENT_TIMEOUT:-600}" adb shell am instrument -w -r com.asoc.bocal.test/androidx.test.runner.AndroidJUnitRunner | tee qa/reports/android/instrumentation.txt || status=$?
if [ "$status" = 124 ] || ! grep -Eq '^OK \(|FAILURES!!!' qa/reports/android/instrumentation.txt; then
  echo "Instrumentation did not finish; dumping app threads." >&2
  adb get-state >/dev/null 2>&1 || { echo "Emulator is offline: the device itself died (check the emulator log above)." >&2; exit 1; }
  pid=$(timeout 20 adb shell pidof com.asoc.bocal | tr -d '\r' || true)
  timeout 30 adb shell dumpsys activity top > qa/reports/android/activity-top.txt 2>&1 || true
  if [ -n "$pid" ]; then
    timeout 20 adb root >/dev/null 2>&1 || true; sleep 2
    timeout 20 adb shell kill -3 "$pid" || true; sleep 5
    timeout 30 adb shell 'cat /data/anr/*' > qa/reports/android/anr-traces.txt 2>&1 || true
    timeout 60 adb shell debuggerd -j "$pid" > qa/reports/android/debuggerd-java.txt 2>&1 || true
  fi
  exit 1
fi
grep -Eq '^OK \([0-9]+ tests?\)' qa/reports/android/instrumentation.txt
if grep -Eq 'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed' qa/reports/android/instrumentation.txt; then exit 1; fi
printf 'source_sha=%s\napi=%s\nphysical_device=false\nrelease_signing=false\n' "${GITHUB_SHA:-local}" "${BOCAL_EMULATOR_API:-unknown}" > qa/reports/android/BUILD.txt
