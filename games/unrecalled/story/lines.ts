/** The game's own words around the story: the closing card and what the HUD and the world say. */

/** The last thing the player sees, once the Assembly has reached upriver. */
export const ENDING = {
  title: 'Unrecalled',
  subtitle: '',
  thanks: 'Thank you for playing.',
};

/** What a machine with a scanner says on looking U-7 over. */
export const MACHINE_SCANS = 'SCANNING… ONE OF OURS';
export const levelUp = (level: number) => `Level ${level}`;
export const waveArrived = (wave: number) => ({ title: `Wave ${wave}`, subtitle: wave === 1 ? 'Machines incoming' : 'More of them' });
export const restBetweenWaves = (seconds: number) => ({ title: 'Rest', subtitle: `Next wave in ${seconds}` });
export const scrapDropped = (amount: number) => `I went down, and lost ${amount} scrap getting back up.`;
