#!/usr/bin/env bash
# A sound card made of software, for CI: what a program plays comes back as the
# microphone, and a steady tone can be switched on and off in the "room".
#   sound.sh start <tone.wav>   sound.sh on|off   (BOCAL_MONITOR names the room)
set -euo pipefail
state=${BOCAL_SOUND_STATE:-/tmp/bocal-sound}
case "$1" in
  start)
    mkdir -p "$state"; cp "$2" "$state/tone.wav"
    pulseaudio --check || pulseaudio --start --exit-idle-time=-1
    pactl load-module module-null-sink sink_name=room rate=48000 >/dev/null
    pactl set-default-sink room
    # Chromium does not offer a sink's own monitor as a microphone, so give the
    # room a proper one.
    pactl load-module module-remap-source master=room.monitor source_name=microphone source_properties=device.description=Microphone >/dev/null
    pactl set-default-source microphone
    "$0" on ;;
  on)
    (while :; do paplay "$state/tone.wav"; done) </dev/null >/dev/null 2>&1 &
    echo $! > "$state/player" ;;
  off)
    kill "$(cat "$state/player")" 2>/dev/null || true
    pkill -x paplay || true
    sleep 0.5 ;;
esac
