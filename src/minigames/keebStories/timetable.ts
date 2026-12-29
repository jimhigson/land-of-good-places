/**
 * What every story's timetable is made of. A story is a pure function of the
 * seconds since the curtain opened, so a pause or a hidden tab leaves nothing
 * to put right.
 */

export interface Line {
  readonly from: number;
  readonly to: number;
  readonly says: string;
  /** What is different when she has brought a pet. */
  readonly withPets?: { readonly says?: string; readonly to?: number };
}

/** What is said, by who is there. */
export function linesFor(lines: readonly Line[], pets: number): readonly Line[] {
  return pets === 0 ? lines : lines.map(({ withPets, ...line }) => ({ ...line, ...withPets }));
}

/** Something on its way from one place to another. */
export interface Flight {
  readonly from: number;
  readonly to: number;
}

export function through({ from, to }: Flight, at: number): number {
  return Math.max(0, Math.min(1, (at - from) / (to - from)));
}

/** 0 to 1 and back: up over `rise` from `from`, down over `fall` to `to`. */
export function swell(at: number, from: number, to: number, rise = 0.3, fall = rise): number {
  return Math.max(0, Math.min(1, (at - from) / rise, (to - at) / fall));
}

/** 0 before `from`, 1 after `to`, eased at both ends. */
export function ease(at: number, from: number, to: number): number {
  const u = through({ from, to }, at);
  return u * u * (3 - 2 * u);
}

/** The part of a flight that brings it in front of the mouth; the rest goes straight in. */
export const LINED_UP = 0.62;
