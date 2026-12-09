#!/usr/bin/env bash
# Runs BocalScreenshotTest on a booted emulator and pulls what it recorded.
# Used by .github/workflows/webview-screens.yml. Layout problems never fail
# this script; it fails only when nothing was recorded at all.
#
# adb install + am instrument is used instead of `gradlew connectedDebugAndroidTest
# -Pandroid.testInstrumentationRunnerArguments.class=...` because the Gradle task
# uninstalls the app after the run, which deletes the app's external files dir
# (where the screenshots are) before they can be pulled.
set -uo pipefail

api="${BOCAL_EMULATOR_API:-unknown}"
out="qa/reports/webview-screens/api-${api}"
pkg="com.bocal.music"
remote="/sdcard/Android/data/${pkg}/files/screens"
mkdir -p "$out"

app=android/app/build/outputs/apk/debug/app-debug.apk
tests=android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
test -f "$app" && test -f "$tests" || { echo "Missing debug APKs" >&2; exit 1; }

adb install -r "$app"
adb install -r "$tests"
adb logcat -c || true

{
  echo "source_sha=${GITHUB_SHA:-local}"
  echo "api=${api}"
  adb shell getprop ro.product.model
  adb shell wm size
  adb shell wm density
  adb shell dumpsys package com.google.android.webview | grep -m1 versionName || true
} > "$out/device.txt" 2>&1

adb shell am instrument -w -r -e class com.bocal.music.BocalScreenshotTest \
  com.bocal.music.test/androidx.test.runner.AndroidJUnitRunner | tee "$out/instrumentation.txt"

adb pull "$remote" "$out/" || {
  echo "adb pull failed; falling back to run-as (debug build)" >&2
  mkdir -p "$out/screens"
  adb exec-out "run-as ${pkg} sh -c 'cd ${remote} && tar cf - .'" | tar xf - -C "$out/screens" || true
}

adb exec-out screencap -p > "$out/final-screencap.png" 2>/dev/null || true
adb logcat -d > "$out/logcat.txt" 2>&1 || true

ls -la "$out" "$out/screens" || true
if ! ls "$out"/screens/*.png >/dev/null 2>&1; then
  echo "No screenshots were recorded; see instrumentation.txt and logcat.txt" >&2
  exit 1
fi
