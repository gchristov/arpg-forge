#!/bin/bash
set -e

# Usage: ./tools/bench/watch.sh <game>
# e.g.   ./tools/bench/watch.sh unrecalled
#
# Rebuilds a game's models whenever one of their sources changes, for the look bench to reload them: the game's
# games/<game>/bench-build.sh names what to watch (WATCH) and how to rebuild (build). It looks once a second, so it
# runs on this machine with nothing to install. Started by ./tools/bench/run.sh.

cd "$(dirname "$0")/../.."
if [ $# -ne 1 ] || [ ! -f "games/$1/bench-build.sh" ]; then
  echo "❌ Usage: ./tools/bench/watch.sh <game>, for a game with games/<game>/bench-build.sh"
  exit 1
fi
source "games/$1/bench-build.sh"

STAMP="$(mktemp -t arpg-forge-bench.XXXXXX)"
trap 'rm -f "$STAMP"' EXIT
echo "👀 Watching ${WATCH[*]} to rebuild $1's models"
while true; do
  changed=$(find "${WATCH[@]}" -type f -newer "$STAMP" ! -path '*/cache/*' 2> /dev/null | head -n 1)
  if [ -n "$changed" ]; then
    # Stamped before building, so a change made while it builds starts another build.
    touch "$STAMP"
    echo "🔨 $changed changed: rebuilding…"
    started=$(date +%s)
    if build; then echo "✅ Rebuilt in $(($(date +%s) - started)) s"; else echo "❌ The build failed"; fi
  fi
  sleep 1
done
