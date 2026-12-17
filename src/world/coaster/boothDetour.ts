import { PLAYER_RADIUS } from '../../core/constants';
import type { BoothBox } from '../../minigames/boothFootprint';

/**
 * **Her way on foot round the Sky Cruiser's booth to the foot of its stairs.**
 *
 * The booth's counter faces the camera (GAME_DESIGN #16), whichever side of it
 * the station stands, so the stand spot in front of the counter can have the
 * booth between it and the stairs. She walks round it rather than through it:
 * past one front corner, along its side, past the back corner, on to the
 * stairs — only the corners she needs, on whichever side is shorter.
 *
 * One owner, asked by the start-pose search (`procgen/world/coaster/route.ts`),
 * by the station's planner (`procgen/world/coaster/station.ts`, which samples
 * every leg against the real solids) and by the walk itself (`Coaster`), so the
 * way that was checked is the way she walks.
 */

export interface BoothAt {
  /** The booth's middle, world (x, z). */
  readonly x: number;
  readonly z: number;
  /** The way its counter faces (`StallPlacement.facing`). */
  readonly facing: number;
  readonly box: BoothBox;
}

interface Point {
  readonly x: number;
  readonly z: number;
}

/**
 * How close to the booth's box a leg may pass: her whole radius clear of the
 * ground its walls claim (`boothClaims`, {@link BoothBox.wallHalfThickness}
 * past the box), and a little — so her walk, claimed as walkable ground her
 * width (`Coaster.walkClaims`), never overlaps the booth's own claim, and the
 * booth's walls never touch her.
 */
const legPad = (box: BoothBox): number => PLAYER_RADIUS + box.wallHalfThickness + 0.05;
/** How far outside the booth's box she rounds its corners: a little wider than {@link legPad}. */
const cornerClearance = (box: BoothBox): number => legPad(box) + 0.05;
const LEG_STEP = 0.1;

/**
 * The corners she passes going from `from` to `to`, world (x, z), not counting
 * either end: none when the straight line misses the booth (or when no way
 * round can be found, which the planner's own sampling then refuses).
 */
export function roundTheBooth(from: Point, to: Point, booth: BoothAt): Point[] {
  const sin = Math.sin(booth.facing);
  const cos = Math.cos(booth.facing);
  // The booths' own frame (`boothCorners`): +x along the counter, +z out of it.
  const local = (p: Point): Point => {
    const dx = p.x - booth.x;
    const dz = p.z - booth.z;
    return { x: dx * cos - dz * sin, z: dx * sin + dz * cos };
  };
  const world = (p: Point): Point => ({ x: booth.x + p.x * cos + p.z * sin, z: booth.z - p.x * sin + p.z * cos });
  const { halfWidth, front, back } = booth.box;
  const LEG_PAD = legPad(booth.box);
  const CORNER_CLEARANCE = cornerClearance(booth.box);
  const hits = (a: Point, b: Point): boolean => {
    const samples = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / LEG_STEP));
    for (let i = 0; i <= samples; i += 1) {
      const x = a.x + ((b.x - a.x) * i) / samples;
      const z = a.z + ((b.z - a.z) * i) / samples;
      if (Math.abs(x) <= halfWidth + LEG_PAD && z >= back - LEG_PAD && z <= front + LEG_PAD) return true;
    }
    return false;
  };
  const start = local(from);
  const end = local(to);
  if (!hits(start, end)) return [];

  let best: { path: Point[]; length: number } | null = null;
  for (const side of [-1, 1]) {
    const x = side * (halfWidth + CORNER_CLEARANCE);
    const frontCorner = { x, z: front + CORNER_CLEARANCE };
    const backCorner = { x, z: back - CORNER_CLEARANCE };
    for (const corners of [
      [frontCorner, backCorner],
      [backCorner, frontCorner],
    ]) {
      // Pull the string: from where she is, on to the farthest point she can see.
      const points = [...corners, end];
      const path: Point[] = [];
      let at = start;
      let next = 0;
      let reached = false;
      for (;;) {
        let farthest = points.length - 1;
        while (farthest >= next && hits(at, points[farthest]!)) farthest -= 1;
        if (farthest < next) break;
        if (farthest === points.length - 1) {
          reached = true;
          break;
        }
        path.push(points[farthest]!);
        at = points[farthest]!;
        next = farthest + 1;
      }
      if (!reached) continue;
      let length = 0;
      let previous = start;
      for (const point of [...path, end]) {
        length += Math.hypot(point.x - previous.x, point.z - previous.z);
        previous = point;
      }
      if (!best || length < best.length) best = { path, length };
    }
  }
  return best ? best.path.map(world) : [];
}
