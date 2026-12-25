# Sourced by ./tools/bench/watch.sh: what Unrecalled's look bench watches, and how it rebuilds the game's models when
# any of it changes: U-7's own build (art/people), the manifest, and the model tools.
WATCH=(games/unrecalled/art/models.json games/unrecalled/art/people tools/assets tools/blender)

build() {
  ./games/unrecalled/art/people/make.sh && ./tools/assets/build-models.sh games/unrecalled/art/models.json
}
