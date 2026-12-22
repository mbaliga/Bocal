#!/usr/bin/env bash
# One small contact sheet of the run's pictures, as text in the log, for a
# reviewer who can read logs but not download files.
set -euo pipefail
cd "$(dirname "$0")/../../qa/reports/platforms"
magick=montage; command -v montage >/dev/null || magick="magick montage"
mapfile -t files < <(ls ./*.png | sort -V)
$magick "${files[@]}" -geometry "${CELL:-420x420}>+6+6" -tile 4x -background '#777' -quality "${QUALITY:-60}" sheet.jpg
printf '%s\n' "${files[@]}"
echo "SHEET-BEGIN $1"
base64 -w 120 sheet.jpg
echo "SHEET-END"
