// The first mystery of Quietwick: a constellation that is in no catalogue.
//
// Three things have to be noticed, in any order: fourteen stars in your sky
// that are not yours (they appear once you have really studied here), the same
// figure painted over on the library wall (it shows with the lamp out), and
// the plate missing from the atlas Nell is restoring. Connecting them is
// telling her.

import type { MainState } from './types';

/** The Small Flame: a candle flame, a wick and a candle, in fourteen stars. Shared by the wall and the sky. */
export const FLAME: [number, number][] = [
  [0, 0.62], [0.13, 0.42], [0.2, 0.2], [0.14, 0], [0, -0.1], [-0.14, 0], [-0.2, 0.2], [-0.13, 0.42],
  [0, -0.28], [0, -0.46], [-0.16, -0.46], [0.16, -0.46], [-0.16, -0.72], [0.16, -0.72],
];
/** How the fourteen are joined when the figure is drawn. */
export const FLAME_LINES: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 0], [4, 8], [8, 9], [10, 11], [10, 12], [11, 13], [12, 13]];
/** The fifteenth mark: a ring with no star in it. */
export const FLAME_RING: [number, number] = [0, -0.19];

/** Completed sessions before the figure shows in your sky. Real work, not a grind. */
export const SKY_AFTER_SESSIONS = 3;

export interface Clues {
  /** The figure is visible in the sky view. */
  skyOpen: boolean;
  sky: boolean;
  wall: boolean;
  book: boolean;
  plate: boolean;
  solved: boolean;
}

export function clues(main: MainState, completedSessions: number): Clues {
  const c = main.lore.clues;
  return {
    skyOpen: completedSessions >= SKY_AFTER_SESSIONS,
    sky: !!c.sky,
    wall: main.secrets.includes('wall-stars'),
    book: main.secrets.includes('book'),
    plate: !!c.plate,
    solved: !!main.lore.solvedAt,
  };
}

export const THREADS: Record<string, string> = {
  sky: 'Fourteen stars in my sky that are not mine. They match no session. They were here before me.',
  wall: 'With the lamp out, a figure shows through the paint on the library wall: a small flame, drawn in stars.',
  plate: 'Nell’s atlas is missing plate XIV, “The Small Flame”. Fourteen stars, and not one word about where.',
  riddle: 'The atlas index says of plate XIV: “Kept where the lamp can’t find it.”',
  sentiment: 'The index also says the Small Flame “can still be seen by those who keep working under it.”',
};

/** Loose threads noticed so far, in the order a reader would want them. */
export function threads(main: MainState, completedSessions: number): string[] {
  const c = clues(main, completedSessions);
  const out: string[] = [];
  if (c.sky) out.push(THREADS.sky);
  if (c.wall) out.push(THREADS.wall);
  if (c.plate) out.push(THREADS.plate);
  if (main.lore.clues.riddle) out.push(THREADS.riddle);
  if (main.lore.clues.sentiment) out.push(THREADS.sentiment);
  return out;
}

/** A nudge for someone who is stuck: the gentlest useful one first, plainer each time it is asked for. */
export function hint(main: MainState, completedSessions: number, metNell: boolean): string {
  const c = clues(main, completedSessions);
  const plain = main.lore.hints >= 1;
  if (c.solved) return 'This one is finished. There are other loose ends, but they are not ready yet.';
  if (!c.plate) return !metNell ? (plain ? 'Someone works in the nook at the east end of the library. Go and say hello when you are not studying.' : 'You are not the only one who works here.') : plain ? 'Visit Nell again after your next session and ask how the atlas is going. Then ask whether anything is missing from it.' : 'Nell is mending something. She says more about it once she knows you a little.';
  if (!c.sky) return !c.skyOpen ? (plain ? `Finish ${SKY_AFTER_SESSIONS} sessions, then open your sky and look for stars that are not sessions.` : 'Some stars only show to people who keep working here. Give it a few sessions, then look up.') : plain ? 'Open your sky. Down in one corner there is a figure that is not made of your sessions. Click it.' : 'Not every star in your sky is one of yours.';
  if (!c.wall) return plain ? 'Put your desk lamp out (click it) and look at the back wall of the room.' : 'What does a room keep hidden while its lamp is lit?';
  return plain ? 'Tell Nell the wall and the sky show the same figure. She will ask how many stars; the plate number is the answer.' : 'You are holding all three threads. One person here would want to know.';
}
