# Sourced by ./tools/bench/watch.sh: what Unrecalled's look bench watches, and how it rebuilds the game's models when
# any of it changes: U-7's and the armoured crawler's own builds (art/people, art/armoured-crawler), the manifest, and
# the model tools.
WATCH=(games/unrecalled/art/models.json games/unrecalled/art/people games/unrecalled/art/armoured-crawler tools/assets tools/blender)

build() {
  ./games/unrecalled/art/people/make.sh && ./games/unrecalled/art/armoured-crawler/make.sh \
    && ./tools/assets/build-models.sh games/unrecalled/art/models.json
}
