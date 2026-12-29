/**
 * **Nothing stands in the ginormous slide's chute.**
 *
 * A child slides down the inside of the chute as a body the physics moves
 * (`SlideBody.ts`), so anything standing in it stops her: on seven of the
 * sixteen parks a lamp post or a fairy-light pole stood straight through it
 * (measured 8 December 2026, the day the chute became solid), placed by
 * builders that asked the Sky Cruiser for room overhead and never the slide.
 *
 * Two questions, one per side of the build:
 *
 * - **Before** (a builder choosing a spot): would something occupying these
 *   points be in the chute? {@link chuteReaches}, against the chute's solved
 *   centre line (`SLIDE_PLAN`), the same curve the chute is drawn along.
 * - **After** (a measure of the park that was built): what solid is in the
 *   chute? {@link solidsInChute}, asked of the physics world, slice by slice.
 */
import { Quaternion, Vector3 } from 'three';
import { ASK, type Physics } from '../../physics/Physics';
import { CHUTE_ENVELOPE, PROFILE, SlideFrame, chuteCentreLine, type SlideRide } from '../building/SlideRide';
import { SLIDE_PLAN } from './plan';
import { terrainHeight, upAt } from '../terrain';

/** The hand-rails' tube, which runs along each lip (`SlideRide`'s rails). */
const RAIL_RADIUS = 0.11;
/** The chute's shell under its floor: drawn as a surface, given a little thickness. */
const SHELL = 0.05;

let lineFor: readonly Vector3[] | null = null;
let line: Vector3[] = [];

/** The chute's centre line for the slide planned for this park. */
function centreLine(): readonly Vector3[] {
  const points = SLIDE_PLAN.points;
  if (lineFor !== points) {
    line = chuteCentreLine(points);
    lineFor = points;
  }
  return line;
}

/**
 * Would anything `reach` round any of `points` be in the chute (wall to wall,
 * shell to the top of its rails)? Each point is measured against the chute
 * where it passes over it, in the chute's own world-up cross-section.
 */
export function chuteReaches(points: readonly Vector3[], reach: number): boolean {
  const across = CHUTE_ENVELOPE.halfWidth + RAIL_RADIUS + reach;
  const below = CHUTE_ENVELOPE.below + SHELL + reach;
  const above = CHUTE_ENVELOPE.above + RAIL_RADIUS + reach;
  for (const c of centreLine()) {
    for (const p of points) {
      const dx = p.x - c.x;
      const dz = p.z - c.z;
      if (dx * dx + dz * dz >= across * across) continue;
      // flat-ok: the chute is swept about world up (`SlideRide`), so its cross-section's height is world y
      const dy = p.y - c.y;
      if (dy > -below && dy < above) return true;
    }
  }
  return false;
}

/** How finely a standing thing's column is sampled, metres. */
const COLUMN_STEP = 0.25;

/** Would a post standing at (x, z), `height` tall up the planet's up and `reach` round, be in the chute? */
export function chuteCrossesColumn(x: number, z: number, reach: number, height: number): boolean {
  const ground = terrainHeight(x, z);
  const up = upAt(x, ground, z, new Vector3());
  const points: Vector3[] = [];
  for (let h = 0; h < height; h += COLUMN_STEP) points.push(new Vector3(x + up.x * h, ground + up.y * h, z + up.z * h));
  points.push(new Vector3(x + up.x * height, ground + up.y * height, z + up.z * height));
  return chuteReaches(points, reach);
}

/**
 * Where the chute meets things on purpose, so a measure leaves them be: its
 * top, where it leaves the castle roof through the parapet, and its mouth,
 * over the ball pit.
 */
export const CHUTE_TOP_GRACE = 3;
export const CHUTE_MOUTH_GRACE = 1.5;

/** What the chute is built on, or is: never "in" it. (A leg's top does come through its floor: no slider meets one, `slide/supports.ts`.) */
const PART_OF_THE_SLIDE = new Set(['the ginormous slide', 'slide leg', 'a child on the slide']);

export interface InTheChute {
  readonly owner: string;
  readonly what: string;
  /** Metres down the chute where it first and last is. */
  readonly from: number;
  readonly to: number;
  readonly at: Vector3;
}

/**
 * **Every solid in the chute's inside**, floor and walls to lips, swept down
 * its length in `step`-metre slices. People (the crowd, the pets) are left out unless
 * `people` is set: they walk about, and stand where they are only at the
 * moment of asking.
 */
export function solidsInChute(physics: Physics, slide: SlideRide, step = 0.25, people = false): InTheChute[] {
  physics.flush();
  const R = physics.R;
  const frame = new SlideFrame();
  const turn = new Quaternion();
  const centre = new Vector3();
  // **The trough's inside as it is drawn**: the hull of its cross-section
  // (`PROFILE`, a U open at the top), 2 cm in off its floor and walls and down
  // from its lips, a slice `step` long, in the frame's own axes (`orientation`:
  // x across, y up, z along). It was a box round that until 14 December 2026,
  // and a box also takes in the air under the trough's sloping walls, which is
  // outside the chute: where the chute runs out over the ball pit's wall 5 cm
  // clear of it (`slide/runOut.ts`), that air held the wall's top, and the wall
  // was "in the chute" on six parks while a child sliding down it touched
  // nothing.
  const inset = (CHUTE_ENVELOPE.halfWidth - 0.02) / CHUTE_ENVELOPE.halfWidth;
  const lips = CHUTE_ENVELOPE.above - 0.02;
  const hull: number[] = [];
  for (const [across, up] of PROFILE) for (const along of [-step / 2, step / 2]) hull.push(across * inset, Math.min(up + 0.02, lips), along);
  const slice = new R.ConvexPolyhedron(new Float32Array(hull), null);
  const found = new Map<number, { owner: string; what: string; from: number; to: number; at: Vector3 }>();
  for (let s = CHUTE_TOP_GRACE; s <= slide.length - CHUTE_MOUTH_GRACE; s += step) {
    slide.frameAt(s / slide.length, frame);
    frame.orientation(turn);
    centre.copy(frame.position);
    // **Past sensors**: a closure (the railway's corridor, the ferris deck) is ground a route keeps off, not a
    // thing that stands, and its column runs 30 m up — so a chute crossing high over the line was "in" it (seed 1).
    physics.world.intersectionsWithShape(centre, turn, slice, (c) => {
      const info = physics.infoOf(c);
      const what = info?.what ?? '(unlabelled)';
      if (PART_OF_THE_SLIDE.has(what)) return true;
      if (!people && /^(child|companion): /.test(what)) return true;
      const seen = found.get(c.handle);
      if (seen) seen.to = s;
      else found.set(c.handle, { owner: info?.owner ?? '(unknown)', what, from: s, to: s, at: centre.clone() });
      return true;
    // Nor a ball, nor the pit's padded wall: nothing a question sees (`Physics.ASK`).
    }, R.QueryFilterFlags.EXCLUDE_SENSORS, ASK);
  }
  return [...found.values()];
}
