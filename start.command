#!/bin/sh
# Double-click on a Mac, or run ./start.command on Linux.
cd "$(dirname "$0")" || exit 1
PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin"
missing=0
command -v node >/dev/null || { echo "Install Node.js first: https://nodejs.org"; missing=1; }
command -v ffmpeg >/dev/null || { echo "Install FFmpeg first: brew install ffmpeg (Mac) or sudo apt install ffmpeg (Linux)"; missing=1; }
[ "$missing" = 1 ] && exit 1
if ! cmp -s package-lock.json node_modules/.installed-lock; then
  echo "Getting the studio ready. This takes a few minutes the first time."
  npm ci --no-audit --no-fund || exit 1
  cp package-lock.json node_modules/.installed-lock
fi
[ "$1" = all ] && { npm run setup -- --all || exit 1; }
exec npm start
