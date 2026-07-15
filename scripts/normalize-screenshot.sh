#!/usr/bin/env bash
# Normalize a screenshot to EXACTLY 1280x800, 24-bit PNG, no alpha channel
# (Chrome Web Store requirement). Preserves aspect ratio by fitting the image
# inside the 1280x800 canvas and padding the remainder with white.
#
# Usage:
#   scripts/normalize-screenshot.sh input.png [output.png]
#
# If output.png is omitted, writes "<input-basename>-1280x800.png" next to the input.
# Prefers ImageMagick (`magick`) for a lossless flatten; falls back to the macOS
# built-in `sips` when ImageMagick is not installed.
set -euo pipefail

W=1280
H=800

in="${1:-}"
if [[ -z "$in" ]]; then
  echo "usage: $0 input.png [output.png]" >&2
  exit 2
fi
if [[ ! -f "$in" ]]; then
  echo "error: input not found: $in" >&2
  exit 2
fi

if [[ -n "${2:-}" ]]; then
  out="$2"
else
  dir="$(dirname "$in")"
  base="$(basename "$in")"
  out="${dir}/${base%.*}-${W}x${H}.png"
fi

if command -v magick >/dev/null 2>&1; then
  # ImageMagick: fit within WxH, pad to exact canvas on white, flatten + drop
  # alpha, force 24-bit PNG, strip metadata. Lossless.
  magick "$in" \
    -resize "${W}x${H}" \
    -background white -gravity center -extent "${W}x${H}" \
    -alpha remove -alpha off \
    -strip \
    "PNG24:${out}"
  echo "[normalize] magick -> $out"
else
  # macOS sips fallback. `-p H W` fits-within (preserving aspect) then pads on
  # the pad color. Padding an opaque source stays opaque; if the source carries
  # an alpha channel we drop it with a JPEG round-trip (visually lossless for
  # UI screenshots at max quality).
  sips -p "$H" "$W" --padColor FFFFFF "$in" --out "$out" >/dev/null 2>&1
  has_alpha="$(sips -g hasAlpha "$out" | awk '/hasAlpha/{print $2}')"
  if [[ "$has_alpha" == "yes" ]]; then
    tmp="$(mktemp -t normshot).jpg"
    sips -s format jpeg -s formatOptions best "$out" --out "$tmp" >/dev/null
    sips -s format png "$tmp" --out "$out" >/dev/null
    rm -f "$tmp"
  fi
  echo "[normalize] sips -> $out"
fi
