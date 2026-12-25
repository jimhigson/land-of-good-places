/**
 * **How each kind of pet nods** (#1085): one with a neck nods its head, one
 * that is all head bows and bounces, and a snake dips.
 */

export interface Nodded {
  /** Its head forward, radians. */
  nod: number;
  /** Its head to one side, radians: listening. */
  tilt: number;
  /** All of it forward, radians. */
  bow: number;
  /** Shorter and wider, as a share. */
  squash: number;
  /** Off the ground, metres. */
  hop: number;
}

/** `t` is how far through the nod, 0 to 1; `listening` is 0 to 1 while she asks. */
export type Nod = (t: number, listening: number, out: Nodded) => void;

/** Down and up `times`, starting and ending level. */
const dips = (t: number, times: number): number => (1 - Math.cos(t * times * Math.PI * 2)) / 2;
/** A happy little jump at the end. */
const skip = (t: number): number => (t > 0.72 ? Math.sin(((t - 0.72) / 0.28) * Math.PI) : 0);

const head: Nod = (t, listening, out) => {
  out.nod = dips(Math.min(1, t / 0.72), 2) * 0.55;
  out.tilt = listening * 0.2;
  // The whole of it leans in with the nod, so it reads from across a small screen.
  out.bow = out.nod * 0.35;
  out.squash = 0;
  out.hop = skip(t) * 0.22;
};

/** All head and no neck: the whole of it bows, and squashes as it does. */
const bounce: Nod = (t, listening, out) => {
  const dip = dips(Math.min(1, t / 0.72), 2);
  out.nod = 0;
  out.tilt = 0;
  out.bow = dip * 0.3 - listening * 0.05;
  out.squash = dip * 0.1;
  out.hop = skip(t) * 0.3;
};

/** A snake's raised front goes down and up, slower and lower. */
const dip: Nod = (t, listening, out) => {
  const down = dips(t, 2);
  out.nod = down * 0.3;
  out.tilt = listening * 0.24;
  out.bow = down * 0.14;
  out.squash = down * 0.05;
  out.hop = 0;
};

/** Afloat, or just out: only its head, as its body is the water's. */
const afloat: Nod = (t, listening, out) => {
  head(t, listening, out);
  out.nod *= 1.1;
  out.hop = 0;
};

export function nodFor(id: string): Nod {
  if (id.startsWith('pet.snake')) return dip;
  if (id === 'pet.axolotl') return afloat;
  return id === 'pet.puff' || id === 'pet.keebKerb' ? bounce : head;
}
