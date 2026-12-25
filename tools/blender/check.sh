#!/bin/bash
set -e

# Usage: ./tools/blender/check.sh <model.glb> [parts] [every] [animations] [apart]
# e.g.   ./tools/blender/check.sh tools/assets/cache/people/People/u7.glb Metal,MI_Superhero_Male@ 2 Run_Armature 0.01
#
# Poses a skinned model on every frame of each of its animations with Blender, in Docker, and reports which of its
# parts poke through each other, on how many frames and how badly (see check.py). Use it on a model before it's
# compressed, such as one a game's own script puts together. Paths are relative to the repo, which is mounted at /repo.

cd "$(dirname "$0")/../.."

if [ $# -lt 1 ]; then
  echo "❌ Usage: ./tools/blender/check.sh <model.glb> [parts] [every] [animations] [apart]"
  exit 1
fi

./tools/docker-image.sh arpg-forge-blender tools/blender
if ! output=$(docker run --rm -v "$(pwd):/repo" -w /repo arpg-forge-blender --python tools/blender/check.py -- "$@" 2>&1); then
  echo "$output"
  exit 1
fi
echo "$output" | grep -E '^(parts:|  |[A-Za-z_0-9]+ [0-9]+-[0-9]+)' | grep -vE '\| (INFO|WARNING)' || true
