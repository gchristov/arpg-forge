#!/bin/bash
set -euo pipefail

# Usage: ./tools/docker-image.sh <image> <folder>
#
# Builds a tool's Docker image from its folder's Dockerfile only when the image is missing or the Dockerfile changed
# since it was built, which a label on the image records. A plain `docker build` on every run still asks the registry
# about the base image and can stall for hours on a bad network, silently when its output is hidden. When it does
# build, its progress shows. The images copy nothing in, so the Dockerfile alone decides what's in them.

IMAGE=$1
FOLDER=$2
RECIPE=$(shasum "$FOLDER/Dockerfile" | cut -d' ' -f1)
BUILT=$(docker image inspect "$IMAGE" --format '{{index .Config.Labels "recipe"}}' 2>/dev/null || echo missing)
if [ "$BUILT" = "" ]; then
  # An image from before this check, built on every run so far and so current: it's labelled as it is, offline.
  echo "FROM $IMAGE" | docker build -q --label "recipe=$RECIPE" -t "$IMAGE" - > /dev/null
elif [ "$BUILT" != "$RECIPE" ]; then
  echo "Building the $IMAGE image…" >&2
  docker build --label "recipe=$RECIPE" -t "$IMAGE" "$FOLDER" >&2
fi
