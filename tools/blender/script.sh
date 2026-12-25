#!/bin/bash
set -e

# Usage: ./tools/blender/script.sh <script.py> <in.glb> <out.glb>
# e.g.   ./tools/blender/script.sh games/unrecalled/art/people/joints.py tools/assets/cache/people/u7-assembled.glb \
#          tools/assets/cache/people/People/u7.glb
#
# Runs a model-building script on a binary glTF with Blender, in Docker, and writes the result, keeping its skin,
# animations and material names (see run-script.py). A game's own model scripts call it as a step of building a model,
# for modelling done with Blender's own tools. Paths are relative to the repo, which is mounted at /repo.

cd "$(dirname "$0")/../.."

if [ $# -ne 3 ]; then
  echo "❌ Usage: ./tools/blender/script.sh <script.py> <in.glb> <out.glb>"
  exit 1
fi

./tools/docker-image.sh arpg-forge-blender tools/blender
# Blender's own chatter is left out unless the script fails.
if ! output=$(docker run --rm -v "$(pwd):/repo" -w /repo arpg-forge-blender --python tools/blender/run-script.py -- "$@" 2>&1); then
  echo "$output"
  exit 1
fi
echo "$output" | grep -vE '^$|\| (INFO|WARNING|ERROR: Draco)|^Blender (3|quit)|^Data are loaded|^glTF import' || true
