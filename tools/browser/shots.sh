#!/bin/bash
set -e

# Usage: ./tools/browser/shots.sh <shot list> [base URL] [shot name]...
# e.g.   ./tools/browser/shots.sh games/unrecalled/shots.mjs
#        ./tools/browser/shots.sh games/unrecalled/shots.mjs http://localhost:4173 hero-front hero-mid-punch
#
# Takes a game's shot list (tools/browser/shot-list.ts) of the real game on this Mac's GPU, as gpu.sh measures it: a
# separate headless Chrome with its own throwaway profile, driven from the browser tool's Docker image, loads the
# list's page once, poses every shot through `?debug`'s `window.game` on game time and saves it to
# tools/browser/out/shots/<game>/<name>.png. The base URL is a local `npm run preview` (the default) or a PR preview;
# shot names after it take only those. Only the Chrome this script starts is stopped afterwards.

cd "$(dirname "$0")/../.."
if [ $# -lt 1 ]; then
  echo "❌ Usage: ./tools/browser/shots.sh <shot list> [base URL] [shot name]..."
  exit 1
fi
LIST=$1
BASE=${2:-http://localhost:4173}
shift $(($# < 2 ? $# : 2))
OUT="tools/browser/out/shots/$(basename "$(dirname "$LIST")")"

CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
# Not gpu.sh's port, so both can run at once.
PORT=9334
PROFILE="$(mktemp -d -t arpg-forge-shots-chrome)"
"$CHROME" --headless=new --remote-debugging-port=$PORT --user-data-dir="$PROFILE" --no-first-run \
  --no-default-browser-check --enable-gpu --use-angle=metal about:blank > /dev/null 2>&1 &
stop_chrome() {
  pkill -f -- "--remote-debugging-port=$PORT --user-data-dir=$PROFILE" || true
  rm -rf "$PROFILE"
}
trap stop_chrome EXIT
for _ in $(seq 1 40); do curl -s "http://127.0.0.1:$PORT/json/version" > /dev/null && break; sleep 0.25; done

./tools/docker-image.sh arpg-forge-browser tools/browser
docker run --rm -e GPU_CHROME_PORT=$PORT -v "$(pwd):/repo" -w /repo arpg-forge-browser \
  node tools/browser/shots.mjs "$LIST" "$BASE" "$OUT" "$@"
