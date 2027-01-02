#!/bin/bash
set -e

# Usage: ./games/unrecalled/art/armoured-crawler/make.sh
#
# Makes the "armouredCrawler" pack the game's models.json builds the armoured crawler from, in
# tools/assets/cache/armouredCrawler: the loader (Enemy_QuadShell) from Quaternius's Sci-Fi Essentials Kit given a hull,
# a turret and armour of its own with Blender by crawler.py. Run it before ./tools/assets/build-models.sh whenever the
# cache is empty.

cd "$(dirname "$0")/../../../.."
CACHE=tools/assets/cache
LOADER="$CACHE/essentials/glTF/Enemy_QuadShell.gltf"

# The kit is fetched as the manifest's own build does. Listing stops at the first made pack that isn't there yet, such
# as this one, once the kit is fetched.
if [ ! -f "$LOADER" ]; then
  ./tools/node/run.sh node tools/assets/build-models.mjs games/unrecalled/art/models.json --list-fbx >/dev/null 2>&1 || true
fi

mkdir -p "$CACHE/armouredCrawler"
./tools/blender/script.sh games/unrecalled/art/armoured-crawler/crawler.py "$LOADER" "$CACHE/armouredCrawler/armoured-crawler.glb"
