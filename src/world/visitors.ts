import { heightAlongUp } from './up';

/**
 * **Who is about in the park, for whoever is planning a walk** — Jim,
 * 25 December 2026 (#1090): *"Outer edges become lower loss when other park
 * visitors are nearby"*.
 *
 * The children of the crowd and the player, as `NpcSystem` finds them each
 * frame. Not her pets, nor the children's: they already move aside. In a world
 * with no crowd (a check that builds only a lattice) there is nobody, and
 * every walk is planned as on a quiet day.
 */
export interface Visitor {
  x: number;
  y: number;
  z: number;
  /** How she is moving over the ground, metres a second. */
  vx: number;
  vz: number;
}

const people: Visitor[] = [];
let count = 0;

/** Begins a frame's list. Everybody is told again with {@link tellVisitor}. */
export function beginVisitors(): void {
  count = 0;
}

export function tellVisitor(x: number, y: number, z: number, vx: number, vz: number): void {
  let one = people[count];
  if (!one) {
    one = { x: 0, y: 0, z: 0, vx: 0, vz: 0 };
    people.push(one);
  }
  one.x = x;
  one.y = y;
  one.z = z;
  one.vx = vx;
  one.vz = vz;
  count += 1;
}

/** Closer than this to the asker, metres, and a visitor **is** the asker: two bodies are never less than a metre apart. */
const ITSELF = 0.5;
/** One above the other by more than this and they are not in each other's way. */
const ANOTHER_FLOOR = 1;

/** Every visitor within `reach` metres of a walker at `(x, y, z)`, on her floor, but not herself. */
export function forEachVisitorNear(x: number, y: number, z: number, reach: number, visit: (visitor: Readonly<Visitor>, distance: number) => void): void {
  let up = Number.NaN;
  for (let i = 0; i < count; i += 1) {
    const one = people[i]!;
    const dx = one.x - x;
    const dz = one.z - z;
    if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
    const distance = Math.hypot(dx, dz);
    if (distance > reach || distance < ITSELF) continue;
    if (Number.isNaN(up)) up = heightAlongUp(x, y, z);
    // Up a hill of a path is no other floor: a rise of one in three is allowed for.
    if (Math.abs(heightAlongUp(one.x, one.y, one.z) - up) > ANOTHER_FLOOR + distance / 3) continue;
    visit(one, distance);
  }
}

/** How far ahead somebody coming is noticed, metres: a couple of seconds, for two people walking. */
const NOTICE = 8;
/** How far to the side of the way she is heading they may be, metres: two bodies' personal space. */
const IN_THE_WAY = 1.9;
/** Seconds between one look for a way past and the next, so nobody changes their mind while passing. */
const SETTLED = 4;
/**
 * **When to plan the next stretch of a walk again, to pass somebody.** One per
 * walker, asked every frame. Yes at most once in {@link SETTLED} seconds.
 */
export class PassingWatch {
  private settled = 0;

  /** `(hx, hz)`: the unit way she is walking; `speed` how fast, metres a second. */
  due(dt: number, x: number, y: number, z: number, hx: number, hz: number, speed: number): boolean {
    this.settled -= dt;
    if (this.settled > 0) return false;
    let found = false;
    forEachVisitorNear(x, y, z, NOTICE, (one) => {
      const dx = one.x - x;
      const dz = one.z - z;
      const ahead = dx * hx + dz * hz;
      if (found || ahead < 1 || Math.abs(dz * hx - dx * hz) > IN_THE_WAY) return;
      // Getting nearer: coming towards her, standing, or slower than she is.
      if (speed - (one.vx * hx + one.vz * hz) > 0.4) found = true;
    });
    if (found) this.settled = SETTLED;
    return found;
  }
}
