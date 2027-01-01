import { type Material, type Mesh, MeshToonMaterial, type Object3D } from 'three';
import { holdSnow } from '../art/style/materials';
import { HOLDS, snowTop } from '../art/style/snowTops';
import { GROUND_SPHERE_RADIUS } from './parkSize';

/** Out of doors, and yet with no snow on it: the living, water, what is hot or in people's hands, what stands under a roof, and what rolls. By name; `check:snow-on-tops` holds each to something that is there. */
export const NO_SNOW = /^(kid$|cat-bus$|shopkeeper$|ripika$|pet\.|keeb-house-host$|logFlume:(water|pool water|splash|beaver)|effect\.|spooky-ghosts|balls-|living-flower-|chips-counter$|railracer:confetti$|ride-lift-(leaves|car)$|hotAirBalloon:(burner|envelope)$|castle-show$|ginormous-slide-chute$|train-axle$|wheel-[fb][lr]$)/;
/** What goes about has a thin coat. */
export const MOVES = /^(train-locomotive$|train-carriage-|skyCruiser-cart|fastCoaster:car-|logFlume:log-|railRace:cart$)/;
/** What sways, or is ridden and yet stands there most of the day. */
export const SWAYS = /^(rh-head-pivot$|hotAirBalloon:basket$|prop\.parachute$|castle-doors:leaf$)/;
/** Drawn as if you could see through it, to fade or for its picture, but solid. */
const SOLID = 'track-sleepers-flat';
/** Turns on its plinth, and is made of what would have none if it were alive. */
export const STATUE = 'statueTurntable';

/** What icicles hang from (`icicles.ts`), found on the way: it is asked for them after most have been batched away. */
export const EAVES_OF = /^(shell-entablature|station-canopy|arcade-exterior-body|cs-deck|(fastCoaster|logFlume):(deck|stairs in|stairs out)|rail-race-station-(landing.*|platform|bridge)|slide-steps-platform)$/;
export const eaves: Mesh[] = [];

/** Lets snow settle on all of `root` but what is in `bare` or {@link NO_SNOW}: see `art/style/snowTops.ts`. */
export function snowSettlesOnTopsOf(root: Object3D, bare: ReadonlySet<Object3D>, holds: number = HOLDS.stands): void {
  const statue = holds === HOLDS.turns;
  if (bare.has(root) || (!statue && NO_SNOW.test(root.name))) return;
  const { name } = root;
  const held = MOVES.test(name) ? HOLDS.goes : SWAYS.test(name) ? HOLDS.sways : name === STATUE ? HOLDS.turns : holds;
  const { material } = root as Partial<Mesh>;
  if (EAVES_OF.test(name)) eaves.push(root as Mesh);
  for (const one of ([] as (Material | undefined)[]).concat(material)) {
    if (one instanceof MeshToonMaterial && (!one.transparent || name === SOLID)) holdSnow(one, held);
  }
  for (const child of root.children) snowSettlesOnTopsOf(child, bare, held);
}

/** Has `lying` of snow on the tops of things, 0 to 1. */
export function laySnowOnTops(lying: number): void {
  laid = lying;
  snowTop.now.set(lying, 0, -GROUND_SPHERE_RADIUS, 0);
}

/** What {@link laySnowOnTops} was last told: the frame's. */
let laid = 0;

/**
 * For one picture of several (`game/views/worldScope.ts`): none on anything
 * in a picture of a `room`, whatever lies in the park another picture of the
 * same frame shows; the frame's own again for a picture out of doors.
 */
export function snowOnTopsInPicture(room: boolean): void {
  snowTop.now.x = room ? 0 : laid;
}
