# Unrecalled: art and asset credits

Every asset that ships with the game, where it comes from and its licence. All of them allow commercial use inside a game.

| Asset | Source | Licence |
| --- | --- | --- |
| Alegreya Sans font | Juan Pablo del Peral (Huerta Tipográfica), via `@fontsource/alegreya-sans` | SIL Open Font License 1.1 |
| U-7 (the hero) | Quaternius, [Universal Base Characters](https://quaternius.itch.io/universal-base-characters) | CC0 1.0 |
| U-7's shoes (the peasant boots, without their gaiter) | Quaternius, [Modular Character Outfits – Fantasy](https://quaternius.itch.io/modular-character-outfits-fantasy) | CC0 1.0 |
| How U-7 stands and runs, its punches and its death | Quaternius, [Universal Animation Library, Standard](https://opengameart.org/content/universal-animation-library) | CC0 1.0 |
| U-7's sword and melee swings | Quaternius, [Universal Animation Library 2, Standard](https://opengameart.org/content/universal-animation-library-2) | CC0 1.0 |
| Crawlers, loaders and sentries, and the arena's salvage cache | Quaternius, [Sci-Fi Essentials Kit](https://opengameart.org/content/sci-fi-essentials-kit) | CC0 1.0 |
| The arena's walls, floor plates, wall lamps and the cables hanging over its walls, and U-7's thrusters (a pair of the kit's small fans) | Quaternius, [Modular Sci-Fi MegaKit, Standard](https://opengameart.org/content/modular-sci-fi-megakit) | CC0 1.0 |

The models in `models/` are built from those packs by `tools/assets/build-models.sh` using `models.json`, which pins each pack's zip checksum and lists the parts, animations and texture sizes kept. U-7 is put together first by `people/make.sh`, from the character and outfit packs downloaded by hand from itch.io, where alone they're published.

There are no sounds yet.
