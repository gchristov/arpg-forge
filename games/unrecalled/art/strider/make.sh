#!/bin/bash
set -e

# Usage: ./games/unrecalled/art/strider/make.sh
#
# Makes the "strider" pack the game's models.json builds the strider from, in tools/assets/cache/strider: Leela from
# Quaternius's Animated Mech Pack given a head of its own with Blender by strider.py. Run it before
# ./tools/assets/build-models.sh whenever the cache is empty.

cd "$(dirname "$0")/../../../.."
CACHE=tools/assets/cache
LEELA="$CACHE/mechs/Animated Mech Pack - March 2021/FBX/Leela.fbx"

# The mech pack is fetched, and Leela converted to glTF, as the manifest's own build does. Listing stops at the first
# made pack that isn't there yet, such as this one, once the mech pack is fetched.
if [ ! -f "$LEELA.glb" ]; then
  ./tools/node/run.sh node tools/assets/build-models.mjs games/unrecalled/art/models.json --list-fbx >/dev/null 2>&1 || true
  ./tools/blender/run.sh "$LEELA" "$LEELA.glb" --textures "$CACHE/mechs/Animated Mech Pack - March 2021/Textures" \
    | grep -E '^(animations|converted)'
fi

mkdir -p "$CACHE/strider"
./tools/blender/script.sh games/unrecalled/art/strider/strider.py "$LEELA.glb" "$CACHE/strider/strider.glb"
