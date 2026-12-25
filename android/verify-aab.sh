#!/usr/bin/env bash
set -euo pipefail

aab="${1:-}"
if [[ -z "$aab" || ! -f "$aab" ]]; then
  echo "Usage: $0 path/to/app.aab" >&2
  exit 2
fi

python3 - "$aab" <<'PY'
import sys
import zipfile

path = sys.argv[1]
if not zipfile.is_zipfile(path):
    raise SystemExit("Not a valid ZIP/AAB container")

with zipfile.ZipFile(path) as archive:
    names = set(archive.namelist())

required = {"BundleConfig.pb", "base/manifest/AndroidManifest.xml", "base/resources.pb"}
missing = sorted(required - names)
if missing:
    raise SystemExit("Invalid AAB; missing: " + ", ".join(missing))
if not any(name.startswith("base/dex/") and name.endswith(".dex") for name in names):
    raise SystemExit("Invalid AAB; no base dex files found")

# The listing and the Data safety answers promise no network access and no
# advertising ID. This is the merged manifest, so it also covers libraries.
with zipfile.ZipFile(path) as archive:
    manifest = archive.read("base/manifest/AndroidManifest.xml")
if b"android.permission.RECORD_AUDIO" not in manifest:
    raise SystemExit("Could not read the permissions in the merged manifest")
for permission in ("android.permission.INTERNET", "android.permission.ACCESS_NETWORK_STATE", "com.google.android.gms.permission.AD_ID"):
    if permission.encode() in manifest:
        raise SystemExit(f"The bundle asks for {permission}, which Bocal promises not to do")
PY

if ! command -v jarsigner >/dev/null 2>&1; then
  echo "jarsigner is required to verify a release AAB" >&2
  exit 1
fi

verification="$(mktemp)"
trap 'rm -f "$verification"' EXIT
# No -strict: a Play upload key is self-signed, and -strict turns the resulting
# "invalid certificate chain" warning into a failure. Plain -verify still fails
# on an unsigned or modified bundle, and the checks below still require the
# "jar verified" result and reject a debug certificate.
if ! jarsigner -verify -verbose -certs "$aab" >"$verification" 2>&1; then
  cat "$verification" >&2
  exit 1
fi

if ! grep -q "^jar verified" "$verification"; then
  echo "AAB is not signed or could not be verified" >&2
  cat "$verification" >&2
  exit 1
fi

if grep -Eiq "Android Debug|CN=Android Debug" "$verification"; then
  echo "Refusing a debug-signed AAB" >&2
  exit 1
fi

echo "Signed release AAB valid: $aab"
grep -Ei "X\.509|CN=|jar verified" "$verification" || true
