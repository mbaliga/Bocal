#!/usr/bin/env bash
# Runs drive.mjs against a Qt app inside a private desktop: a screen, a window
# manager, a software sound card and a stand-in "keep the screen on" service.
#   run-qt.sh <linux|touch> <app>
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
if [ -z "${BOCAL_IN_DESKTOP:-}" ]; then
  size=1440x1000x24; [ "$1" = touch ] && size=1000x1950x24
  export BOCAL_IN_DESKTOP=1
  exec dbus-run-session -- xvfb-run -a -s "-screen 0 $size" "$0" "$@"
fi
kind=$1; app=$2
work=$(mktemp -d)
export BOCAL_SOUND_STATE=$work/sound BOCAL_TONE_SWITCH=$here/sound.sh BOCAL_MONITOR=room.monitor BOCAL_SCREEN_LOG=$work/screen.log
# Ubuntu Touch asks on the system bus; here that is this private one.
export DBUS_SYSTEM_BUS_ADDRESS=$DBUS_SESSION_BUS_ADDRESS
trap '"$here/sound.sh" off || true; kill $(jobs -p) 2>/dev/null || true' EXIT
if [ "$kind" = linux ]; then openbox & else openbox --config-file "$here/no-frame.xml" & fi
python3 "$here/screen-service.py" "$([ "$kind" = linux ] && echo desktop || echo touch)" "$BOCAL_SCREEN_LOG" &
node "$here/tone.mjs" "$work/tone.wav" "$TONE_HZ" 120
"$here/sound.sh" start "$work/tone.wav"
sleep 2
# No graphics card on a build server: let the engine draw 3D in software.
export QTWEBENGINE_CHROMIUM_FLAGS="--ignore-gpu-blocklist"
timeout --kill-after=10 720 node "$here/drive.mjs" "$kind" "$TONE_HZ" "$here/../../qa/reports/platforms" "$app"
