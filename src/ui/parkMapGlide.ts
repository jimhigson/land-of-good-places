/**
 * **One glide between the map and its list**, as numbers: how far across
 * everything is, 0 on the map and 1 in the list, at each moment.
 *
 * It starts wherever everything was and as fast as it was going, and ends
 * still. So a glide turned round half way slows, stops and comes back; it does
 * not jump, and it does not turn like a ball off a wall.
 */
export class Glide {
  readonly from: number;
  readonly to: number;
  /** How fast it was going as it began, per millisecond. */
  readonly speed: number;
  readonly ms: number;

  constructor(from: number, to: number, speed = 0) {
    this.from = from;
    this.to = to;
    this.speed = speed;
    this.ms = LEAST_MS + (MOST_MS - LEAST_MS) * Math.min(1, Math.abs(to - from));
  }

  /** How far across it is, `t` milliseconds in. A little under 0 or over 1 only just after a turn. */
  at(t: number): number {
    const u = this.share(t);
    const left = 1 - u;
    return this.from * left * left * (1 + 2 * u) + this.speed * this.ms * u * left * left + this.to * u * u * (3 - 2 * u);
  }

  /** How fast it is going then, per millisecond. */
  speedAt(t: number): number {
    const u = this.share(t);
    return ((this.to - this.from) * 6 * u * (1 - u)) / this.ms + this.speed * (1 - u) * (1 - 3 * u);
  }

  /** The glide back to `to` from where this one is, `t` milliseconds in. */
  turned(t: number, to: number): Glide {
    return new Glide(this.at(t), to, this.speedAt(t));
  }

  /** The whole of it as a CSS easing, over keyframes that are the map at 0 and the list at 1. */
  easing(): string {
    const points: string[] = [];
    for (let i = 0; i <= SAMPLES; i += 1) points.push(this.at((i / SAMPLES) * this.ms).toFixed(5));
    return `linear(${points.join(', ')})`;
  }

  private share(t: number): number {
    return Math.min(1, Math.max(0, t / this.ms));
  }
}

const MOST_MS = 620;
const LEAST_MS = 320;
const SAMPLES = 40;

/** A to Z by the name shown, as a child looks one up: capitals and dots do not count, and nor does a "The" in front. */
export function sortedByName<T extends { readonly name: string }>(things: readonly T[]): T[] {
  const key = (name: string): string => name.replace(/^the\s+/i, '');
  return [...things].sort((a, b) => ORDER.compare(key(a.name), key(b.name)));
}

const ORDER = new Intl.Collator('en', { sensitivity: 'base', numeric: true, ignorePunctuation: true });
