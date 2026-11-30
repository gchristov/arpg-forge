# How Ashen Hollow's story works

The story is a **quest line**: an ordered list of named steps. The game is always at exactly one step. It moves
forward when the next step's trigger happens, and never moves back. What people say and what happens along the way
hang off those step names.

The story is written in `story/` and run by the game's own code in `story/runner/` (`story-runner.ts`, `talk.ts`,
`story-checks.ts`):

| File | Holds |
| --- | --- |
| `quest.ts` | the quest line |
| `people.ts` | what each person says, and the services they offer |
| `rules.ts` | what happens as the story goes: on reaching a step, sounds and banners |

Where people and enemies are placed is in the game's `levels/`.

## The quest line

Each step has a name (`id`), the objective shown on screen (`text`) and what reaches it (`reachedBy`):

```typescript
{ id: 'sentToCrypt', text: 'Clear the Old Crypt, east past the graveyard.', reachedBy: { type: 'talk', npcKind: 'elder' } },
{ id: 'inCrypt', text: 'Find the Bone Lord in the crypt’s north chamber.', reachedBy: { type: 'enter', levelId: 'crypt' } },
```

What can reach a step:

| `reachedBy` | Reached when |
| --- | --- |
| `{ type: 'talk', npcKind }` | the hero talks to someone of that kind |
| `{ type: 'enter', levelId }` | the hero walks into that level |
| `{ type: 'kill', enemyKind }` | an enemy of that kind dies |

Steps can be skipped (killing the boss before reaching the step that asks for it still counts), except talking, which
only moves on one step at a time, so someone met twice never skips what lies between.

## Conditions

What people say depends on the story through one condition, `When` (`rules/story-steps.ts`). Every part given must
hold, and a step name that doesn't exist is a type error in the game's story files:

```typescript
{ from: 'sentToCrypt' }                 // at or after sentToCrypt
{ until: 'bossDefeated' }               // before bossDefeated
{ at: 'start' }                         // exactly at start
{ from: 'sentToCrypt', not: { at: 'inCrypt' } }
```

## People

What each person says is a list, in `people.ts`, by the kind of person (`elder`, `innkeeper`, `smith`). When the hero
talks to them, the **first entry whose condition holds** is said, so put the specific ones first and the one with no
condition, said otherwise, last:

```typescript
elder: {
  title: 'Elder Maren',
  leave: 'I’ll go',
  says: [
    { from: 'bossDefeated', text: 'You did what no one else would. …' },
    { at: 'start', text: 'Thank the old gods, a sword arm. …' },
    { text: 'The Old Crypt lies east, beyond the graves. …' },
  ],
},
```

- `services: true` adds the person's service buttons. A service is bought by its index in `NPCS`, and `{price}` in its
  `tag` shows what it costs. Buying one leaves the box open.
- A leave button closes the box: "Leave", or the person's own `leave`.
- A conversation that the story moves on (talking to someone to reach a step) is worded as things stood before it.

## Rules: what happens as the story goes

Everything else that happens in the story is a rule in `rules.ts`: **on** reaching a step, **do** the actions in order.

```typescript
{
  on: { reached: 'bossDefeated' },
  do: [{ sound: 'level' }, { banner: 'The Bone Lord is destroyed', subtitle: 'Ashen Hollow is safe. The wilds still stir.', seconds: 4.5, delay: 0.6 }],
},
```

| `do` | Does |
| --- | --- |
| `{ banner: 'title', subtitle, seconds, delay }` | a title across the screen, for `seconds` (3 if not given), after `delay` seconds |
| `{ sound: 'name' }` | one of the game's sounds |

## Changing the story

- **Add a step:** put it in the quest line where it happens, with a new name. Nothing else moves: everything refers
  to steps by name.
- **Rename a step:** rename it everywhere it's used (search for `'oldName'`).
- **Remove a step:** remove it, then anything still naming it is reported by the checks below.
- **Try a step:** start the game there with `?step=<name>`, e.g. `/ashen-hollow/?step=inCrypt#crypt`.

## What catches mistakes

Run `./tools/node/run.sh npm test`. Step names in the story files are typed, so a misspelt one is an error in the
editor before anything runs. Then the tests check, and name what's wrong:

- **Story checks** (`story/runner/story-checks.ts`): every step and person the story names exists; every person in the
  levels has something to say; and no entry comes after one that always applies, where it could never be said.
- **Content checks** (`rules/content-checks.ts`): two steps with the same name, a step nothing can reach, levels you
  can't get to.
- **The scenario tests** (`scenarios.test.ts`) play the quest step by step headless, since the story is settled, and
  follow the guide arrow from the start to the last step.
