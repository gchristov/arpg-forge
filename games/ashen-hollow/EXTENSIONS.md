# Ashen Hollow's extensions

Ashen Hollow's own scripts, built from the blocks in its own rules (`rules/`) and named in its content. Another game
that wants one copies it.

| Extension | What it is | Plugged in through |
| --- | --- | --- |
| `slam` (`extensions/slam.ts`) | The Bone Lord now and then marks a circle under the hero that lands after a moment | an enemy ability: listed in `ABILITIES` and used as `abilities: { slam: {…} }` on an enemy kind |
| `summon` (`extensions/summon.ts`) | The Bone Lord calls skeletons to its side once, when badly hurt | an enemy ability, the same way |
| Things on the ground, warning circles, chimney smoke and the guide arrow (`effects/`) | Gold and potions lying on the ground as glowing coins, bobbing and turning to catch the eye; circles on the ground where the Bone Lord's slam will land, darkening as it nears; smoke drifting from chimneys; and the chevron on the ground by the hero pointing the way to the quest's next goal | `items`, `warningCircle`, `smoke` and `guide.arrow` in its play's look (`PlayLook`); its play's `WorldView` makes them through `SceneRenderer.add`, shows them each frame and moves the smoke through `SceneRenderer.animate` |

A game adds an enemy ability by writing an `EnemyAbility` (`rules/abilities.ts`), handing it over in its
content's `abilities`, and listing it by name, with its settings, in the `abilities` of the enemy kinds that have it.
Its rules run it each step those enemies fight, without knowing what it does.
