#!/usr/bin/env bash
# Verify a finished screenshot is EXACTLY 1280x800 and has NO alpha channel,
# so it will not be rejected by the Chrome Web Store.
#
# Usage:
#   scripts/verify-screenshot.sh shot1.png [shot2.png ...]
#
# Exit code 0 = all files pass; 1 = at least one file failed. Prefers ImageMagick
# (`magick identify`); falls back to the macOS built-in `sips`.
set -uo pipefail

W=1280
H=800

if [[ $# -eq 0 ]]; then
  echo "usage: $0 shot1.png [shot2.png ...]" >&2
  exit 2
fi

fail=0
have_magick=0
command -v magick >/dev/null 2>&1 && have_magick=1

for f in "$@"; do
  if [[ ! -f "$f" ]]; then
    echo "FAIL  $f  (not found)"
    fail=1
    continue
  fi

  if [[ $have_magick -eq 1 ]]; then
    # %w %h = pixel size; %A = alpha state (True/False/Undefined); %z = bit depth.
    read -r w h alpha depth < <(magick identify -format '%w %h %A %z' "$f")
    alpha_bad=0
    [[ "$alpha" == "True" ]] && alpha_bad=1
  else
    w="$(sips -g pixelWidth "$f"  | awk '/pixelWidth/{print $2}')"
    h="$(sips -g pixelHeight "$f" | awk '/pixelHeight/{print $2}')"
    ha="$(sips -g hasAlpha "$f"   | awk '/hasAlpha/{print $2}')"
    depth="$(sips -g bitsPerSample "$f" | awk '/bitsPerSample/{print $2}')"
    alpha_bad=0
    [[ "$ha" == "yes" ]] && alpha_bad=1
  fi

  reason=""
  [[ "$w" != "$W" || "$h" != "$H" ]] && reason+="size ${w}x${h} (need ${W}x${H}); "
  [[ "$alpha_bad" -eq 1 ]] && reason+="has alpha channel; "

  if [[ -z "$reason" ]]; then
    echo "PASS  $f  ${w}x${h}  no-alpha  ${depth}-bit/channel"
  else
    echo "FAIL  $f  ${reason%; }"
    fail=1
  fi
done

exit $fail
