#!/usr/bin/env bash
# Generate only ordinary, synthetic H.264 transport streams, with no audio.
set -euo pipefail
cd "$(dirname "$0")"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
input=(-f lavfi -i 'testsrc2=size=64x48:rate=8:duration=3')
encode=(-threads 1 -an -c:v libx264 -pix_fmt yuv420p -preset veryfast -crf 28 -g 16 -bf 2)
ffmpeg -v error "${input[@]}" "${encode[@]}" -y "$tmp/base.mp4"
ffmpeg -v error -i "$tmp/base.mp4" -c copy -f mpegts -y contact-remux.ts
ffmpeg -v error "${input[@]}" "${encode[@]}" -f mpegts -y contact-encoded.ts
