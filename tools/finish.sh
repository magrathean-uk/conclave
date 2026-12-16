#!/bin/sh
set -eu
node tools/soundtrack.mjs
ffmpeg -hide_banner -loglevel error -nostdin -n -i "$1" -f f32le -ar 48000 -ac 1 -i build/score.f32 -c:v libx264 -threads 6 -preset fast -crf 21 -maxrate 32M -bufsize 48M -pix_fmt yuv420p -movflags +faststart -af volume=7dB -c:a aac -b:a 160k "$2"
