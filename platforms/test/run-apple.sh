#!/usr/bin/env bash
# Installs the simulator build on a fresh simulator and lets it check itself
# (Bocal/SelfCheck.swift), twice: a first run and a restart.
#   run-apple.sh <Bocal.app> <iPhone|iPad> <pictures folder>
set -euo pipefail
app=$1; family=$2; mkdir -p "$3"; out=$(cd "$3" && pwd)
here=$(cd "$(dirname "$0")" && pwd)
id=$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$app/Info.plist")
read -r type runtime < <(xcrun simctl list --json | python3 -c '
import json, sys
family = sys.argv[1]
data = json.load(sys.stdin)
ios = [r for r in data["runtimes"] if r["isAvailable"] and r["platform"] == "iOS"]
runtime = max(ios, key=lambda r: [int(n) for n in r["version"].split(".")])
wanted = (lambda n: n.startswith("iPhone") and "Pro" in n and "Max" not in n) if family == "iPhone" else (lambda n: n.startswith("iPad Pro 13") or n.startswith("iPad Air 11"))
types = [t for t in runtime["supportedDeviceTypes"] if wanted(t["name"])]
print("using", types[-1]["name"], runtime["name"], file=sys.stderr)
print(types[-1]["identifier"], runtime["identifier"])' "$family")
device=$(xcrun simctl create "Bocal $family" "$type" "$runtime")
trap 'xcrun simctl shutdown "$device" || true; xcrun simctl delete "$device" || true' EXIT
xcrun simctl boot "$device"
xcrun simctl bootstatus "$device" -b >/dev/null
xcrun simctl status_bar "$device" override --time 9:41 --batteryState charged --batteryLevel 100 || true
xcrun simctl install "$device" "$app"
xcrun simctl privacy "$device" grant microphone "$id"
for phase in first again; do
  export SIMCTL_CHILD_BOCAL_CHECK=$phase SIMCTL_CHILD_BOCAL_CHECK_OUT=$out SIMCTL_CHILD_BOCAL_CHECK_SCRIPT=$here/in-page.js
  xcrun simctl launch --console-pty "$device" "$id" 2>&1 | grep -vE '^\s*$' &
  for _ in $(seq 1 1500); do
    for wanted in "$out"/*.wanted; do
      [ -e "$wanted" ] || continue
      xcrun simctl io "$device" screenshot --type=png "${wanted%.wanted}.png" >/dev/null 2>&1 || true
      rm -f "$wanted"
    done
    [ -e "$out/$phase.json" ] && break
    sleep 0.3
  done
  test -e "$out/$phase.json" || { echo "the $phase run never finished"; xcrun simctl spawn "$device" log show --last 3m --predicate 'process == "Bocal"' --style compact | tail -60; exit 1; }
  cat "$out/$phase.json"
  sleep 3
  xcrun simctl terminate "$device" "$id" 2>/dev/null || true
done
python3 - "$out" <<'PY'
import json, sys
bad = [step for phase in ("first", "again") for step in json.load(open(f"{sys.argv[1]}/{phase}.json"))["failed"]]
sys.exit(f"FAILED: {bad}" if bad else print("PASSED"))
PY
