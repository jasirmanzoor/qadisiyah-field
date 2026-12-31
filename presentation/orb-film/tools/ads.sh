#!/bin/sh
# The 30 s ad in three shapes, plus the MSG Horizons cut (same film, its own end card). Needs public/audio/ad.wav (tools/mix.py).
# sh tools/ads.sh -> out/ads/*.mp4, H.264 + AAC, -14 LUFS, under -1 dBTP. sh tools/ads.sh 200-219,220-239 redoes only those shared frames.
set -e
cd "$(dirname "$0")/.."
END=780 # the first frame before either end card appears: everything earlier is shared
for c in ad-169 ad-45 ad-916; do
  COMP=$c node render.mjs film 3 "$1" frames-only
  [ -n "$1" ] || COMP=$c PARTNER=1 node render.mjs film 3 $(seq -s, -f %g 780 20 899 | tr , '\n' | awk '{printf "%s%d-%d", (NR>1?",":""), $1, $1+19}') frames-only
  i=0; while [ $i -lt $END ]; do f=$(printf %04d.jpg $i); ln -f out/$c/$f out/$c-msg/$f; i=$((i + 1)); done
done
mkdir -p out/ads
AF=volume=1.2dB,alimiter=limit=0.77:attack=2:release=60:level=disabled # ad.wav is -15.1 LUFS; leaves room for AAC overshoot
enc() {
  python3 tools/check_frames.py "out/$1" 900
  ffmpeg -v error -y -framerate 30 -i "out/$1/%04d.jpg" -i public/audio/ad.wav -vf scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p -af "$AF,aresample=48000" \
    -c:v libx264 -preset slow -profile:v high -crf 17 -maxrate 16M -bufsize 32M -g 60 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -c:a aac -b:a 256k -t 30 -movflags +faststart "out/ads/$2"
}
enc ad-169 autolink-ad-30s-16x9.mp4
enc ad-45 autolink-ad-30s-4x5.mp4
enc ad-916 autolink-ad-30s-9x16.mp4
enc ad-169-msg autolink-msg-horizons-ad-30s-16x9.mp4
enc ad-45-msg autolink-msg-horizons-ad-30s-4x5.mp4
enc ad-916-msg autolink-msg-horizons-ad-30s-9x16.mp4
