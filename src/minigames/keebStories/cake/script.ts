import type { Line } from '../timetable';

/**
 * **Guard my cake!** She does, and very well: she looks everywhere but at him.
 * He comes back as a gentleman, a lamp and a plant, and there is less cake
 * after each.
 */

/** When each part starts, seconds. */
export const AT = {
  guard: 0.4,
  someone: 2.8,
  go: 5.4,
  moustache: 6.9,
  lamp: 13.3,
  plant: 18.8,
  gone: 23.2,
  burp: 24.1,
  me: 25.9,
  saved: 28.2,
  give: 29.4,
  cherry: 30.9,
  pop: 32.1,
  end: 34,
} as const;

/** From here to the end we see her pets, if she has any. */
export const PETS_EAT = AT.pop + 0.4;
/** Their bites. */
export const PET_BITES: readonly number[] = [AT.cherry + 0.2, PETS_EAT + 0.35, PETS_EAT + 0.9];

/** Each time he comes: in, what he says, she looks away, the bite, she looks back, and off again. */
export interface Visit {
  readonly from: number;
  readonly here: number;
  readonly away: number;
  readonly bite: number;
  readonly back: number;
  /** He stays, the last time. */
  readonly off: number | null;
}

export const VISITS: readonly [Visit, Visit, Visit] = [
  { from: AT.moustache, here: 8.1, away: 10.4, bite: 11.2, back: 11.9, off: 12.4 },
  { from: AT.lamp, here: 14.5, away: 16.3, bite: 17, back: 17.6, off: 18 },
  { from: AT.plant, here: 19.9, away: 21.6, bite: 22.4, back: AT.gone, off: null },
];

export const LINES: readonly Line[] = [
  { from: AT.guard, to: AT.someone - 0.2, says: 'Guard my cake!' },
  { from: AT.someone, to: AT.go - 0.1, says: 'Someone might eat it!' },
  { from: VISITS[0].here, to: VISITS[0].away, says: 'Hello! I am Mister Moustache.' },
  { from: VISITS[1].here, to: VISITS[1].away, says: 'I am a lamp.' },
  { from: VISITS[2].here, to: VISITS[2].away, says: 'I am a plant.' },
  { from: AT.burp, to: AT.me - 0.3, says: 'BURP!', still: true },
  { from: AT.me, to: AT.saved - 0.2, says: 'Oops! It was me!' },
  { from: AT.saved, to: AT.cherry - 0.2, says: 'I saved you some!', withPets: { says: 'I saved some for everyone!' } },
  { from: AT.cherry, to: AT.end - 0.6, says: 'You have the cherry!', withPets: { to: PETS_EAT - 0.05 } },
];
