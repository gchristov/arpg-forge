#!/bin/bash
set -e

# Usage: ./tools/bench/run.sh <game>
# e.g.   ./tools/bench/run.sh unrecalled
#
# Starts the look bench for a game: its own dev server on port 5174, so it runs beside the playing build on 5173, open
# to phones on the same network, and ./tools/bench/watch.sh, which rebuilds the game's models when their sources
# change; the bench reloads a rebuilt model by itself. Ctrl-C stops both.

cd "$(dirname "$0")/../.."
if [ $# -ne 1 ] || [ ! -f "games/$1/bench.ts" ]; then
  echo "❌ Usage: ./tools/bench/run.sh <game>, for a game with games/<game>/bench.ts"
  exit 1
fi

PAGE="bench/?game=$1"
PORT=5174
# This machine's address on its network, through whichever interface reaches it.
INTERFACE=$(route -n get default 2> /dev/null | awk '/interface:/ { print $2 }' || true)
ADDRESS=$( (ipconfig getifaddr "$INTERFACE" || hostname -I | cut -d' ' -f1) 2> /dev/null || true)
announce() {
  until curl -s -o /dev/null "http://localhost:$PORT/"; do sleep 0.5; done
  echo
  echo "🔭 Look bench: http://localhost:$PORT/$PAGE"
  if [ -n "$ADDRESS" ]; then echo "   On a phone on the same network: http://$ADDRESS:$PORT/$PAGE"; fi
  echo
}

PIDS=()
stop() {
  kill "${PIDS[@]}" 2> /dev/null || true
  # The dev server's container, however this script was stopped.
  docker ps -q --filter "publish=$PORT" | xargs docker stop > /dev/null 2>&1 || true
}
trap stop EXIT
trap 'exit 130' INT TERM
if [ -f "games/$1/bench-build.sh" ]; then
  ./tools/bench/watch.sh "$1" &
  PIDS+=($!)
fi
announce &
PIDS+=($!)
# In the background, so Ctrl-C or a kill reaches this script, which stops it; without a terminal, so it runs there.
./tools/node/run.sh npm run bench < /dev/null &
PIDS+=($!)
wait $!
