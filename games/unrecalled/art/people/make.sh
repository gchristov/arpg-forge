#!/bin/bash
set -e

# Usage: ./games/unrecalled/art/people/make.sh
#
# Makes the "people" pack the game's models.json builds U-7 from, in tools/assets/cache/people: Quaternius's
# Universal Base Characters, its feet made smooth robot feet (robot-feet.mjs) with a boot's details (foot-details.mjs),
# given the animations of both Universal Animation Libraries, then changed with Blender by machine.py. Run it before ./tools/assets/build-models.sh whenever the
# cache is empty.
#
# The character pack is only published on itch.io, so it's downloaded by hand (CC0, pay what you want):
#   https://quaternius.itch.io/universal-base-characters   → unzip into tools/assets/cache/ubc

cd "$(dirname "$0")/../../../.."
CACHE=tools/assets/cache
if [ ! -d "$CACHE/ubc" ]; then
  echo "❌ $CACHE/ubc is missing: download it by hand (see the top of this script)."
  exit 1
fi

# The base characters' glTF files name some textures `<name>_png.png` that the pack ships only as `<name>.png`.
BASE="$CACHE/ubc/Universal Base Characters[Standard]/Base Characters/Godot - UE"
for uri in $(grep -ho '"uri":"[^"]*_png\.png"' "$BASE"/*.gltf | cut -d'"' -f4 | sort -u); do
  [ -f "$BASE/$uri" ] || cp "$BASE/${uri%_png.png}.png" "$BASE/$uri"
done

# The animation libraries, from their pinned zips in the game's manifest. The first is converted from its Unreal Engine
# rig, which the base characters share; the second is published as glTF on that rig.
./tools/node/run.sh node games/unrecalled/art/people/fetch-animations.mjs
FBX="$CACHE/animations/Animation Library[Standard]/Unreal Engine/AL_Standard.fbx"
[ "$CACHE/ual-ue.glb" -nt "$FBX" ] || ./tools/blender/run.sh "$FBX" "$CACHE/ual-ue.glb" | grep -E '^(animations|converted)'

./tools/node/run.sh node games/unrecalled/art/people/u7.mjs
./tools/blender/script.sh games/unrecalled/art/people/machine.py "$CACHE/people/u7-assembled.glb" "$CACHE/people/People/u7.glb"
