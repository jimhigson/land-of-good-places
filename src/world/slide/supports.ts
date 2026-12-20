import { CylinderGeometry, Group, Mesh } from 'three';
import { PALETTE } from '../../core/palette';
import { toonMaterial } from '../../art/style/materials';
import type { Physics } from '../../physics/Physics';
import { placeOnSphere } from '../terrain';

/** Radius of the post at the top, and at its foot. */
export const TOP_RADIUS = 0.34;
export const FOOT_RADIUS = 0.52;

/** How far a leg is sunk into the ground, so it never floats over a dip — its top comes down with it. */
const LEG_SINK = 0.15;

/**
 * A leg, in the flat frame `terrain.ts`'s `placeOnSphere` stands things from:
 * its foot at (x, z) on the ground, its top `top − ground` above that foot
 * **along the local up**. Drawn that way, it meets the chute point it was
 * planned under exactly (`procgen/world/slide/legs.ts` takes the foot back
 * through `unplaceFromSphere`).
 */
export interface SlideLeg {
  readonly x: number;
  readonly z: number;
  /** Terrain height at its foot. */
  readonly ground: number;
  /** The chute's height over the foot, as a flat `y`: `ground` plus the height along the local up. */
  readonly top: number;
}

/**
 * Builds the legs, in **world space**, to be added at park level.
 *
 * Deliberately *not* under the castle's own anchor group, where the chute
 * itself hangs. `check:park`'s invariant 6 measures everything under an
 * anchor's group against the `boundingRadius` that anchor declares — the
 * promise every other builder routes and scatters around — and a leg 19.1 m
 * from the castle's centre breaks a 19 m promise. Which is the check being
 * right, not inconvenient: content out there is content nobody planned around.
 *
 * But a leg is not the castle's content. This ride *spans* two plots, and its
 * supports stand in the park between them, so the honest place for them is the
 * park, not the tower. They earn their own safety instead of inheriting the
 * castle's: every one stands on ground the planner found clear, keeps
 * {@link PATH_CLEARANCE} off the paved network, and is solid as drawn, so the
 * nav lattice knows it is there.
 */
export function buildSlideSupports(
  legs: readonly SlideLeg[],
  physics: Physics,
): Group {
  const group = new Group();
  group.name = 'ginormous-slide-supports';

  // One unit-height cylinder, scaled per leg: a handful of posts, so the
  // sharing is for tidiness rather than for draw calls. Tapered, and chunkier
  // at the foot, because a straight thin pole reads as scaffolding and this
  // park's things are meant to look planted.
  const geometry = new CylinderGeometry(TOP_RADIUS, FOOT_RADIUS, 1, 10);
  const material = toonMaterial(PALETTE.slideRail);

  for (const leg of legs) {
    const height = leg.top - leg.ground;
    const post = new Mesh(geometry, material);
    post.name = 'ginormous-slide-leg';
    post.scale.set(1, height, 1);
    // Sunk slightly, so a leg never floats above uneven ground — and stood on
    // the local up at its foot, as every other solid in the park is: plumb in
    // world `y` it leant 10-20 deg off the planet's vertical out here, and
    // its top stood metres from the ground its foot was cleared on.
    placeOnSphere({ x: leg.x, y: leg.ground + height / 2 - LEG_SINK, z: leg.z }, 0, post.position, post.quaternion);
    post.castShadow = true;
    post.receiveShadow = true;
    group.add(post);
    // Solid as drawn, to its top under the slide it holds up.
    physics.solid(post, 'hull', 'slide leg');
  }

  return group;
}
