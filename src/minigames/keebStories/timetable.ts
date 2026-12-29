/**
 * What every story's timetable is made of. A story is a pure function of the
 * seconds since the curtain opened, so a pause or a hidden tab leaves nothing
 * to put right.
 */

export interface Line {
  readonly from: number;
  readonly to: number;
  readonly says: string;
  /** Not him talking: she says it, or it is a noise his mouth has a shape of its own for. */
  readonly still?: true;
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

/** How wide his mouth is open as he says his lines, a word at a time. */
export function talking(at: number, lines: readonly Line[]): number {
  const line = lines.find(({ still, from, to }) => !still && at >= from && at < to);
  if (!line) return 0;
  const until = Math.min(line.to, line.from + 0.4 + line.says.split(' ').length * 0.3);
  return swell(at, line.from, until, 0.12) * (0.06 + 0.24 * Math.abs(Math.sin((at - line.from) * 9.5)));
}

/** The part of a flight that brings it in front of the mouth; the rest goes straight in. */
export const LINED_UP = 0.62;
