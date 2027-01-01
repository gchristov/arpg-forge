/** The standard moves' types, by name (`standard-moves.ts`), for brains that pick them. */
export const MOVES = {
  stand: 'stand', down: 'down', held: 'held', stunned: 'stunned', wander: 'wander', follow: 'follow', goHome: 'goHome',
  walk: 'walk', wait: 'wait', turn: 'turn', strike: 'strike',
} as const;
