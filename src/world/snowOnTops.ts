import { type Material, type Mesh, MeshToonMaterial, type Object3D } from 'three';
import { holdSnow } from '../art/style/materials';
import { snowTop } from '../art/style/snowTops';
import { GROUND_SPHERE_RADIUS } from './parkSize';

/** Out of doors, and yet with no snow on it: the living, water, what is hot or in people's hands, and what stands under a roof. By name; `check:snow-on-tops` holds each to something that is there. */
export const NO_SNOW: readonly RegExp[] = [
  /^kid$/,
  /^shopkeeper$/,
  /^ripika$/,
  /^pet\./,
  /^keeb-house-host$/,
  /^logFlume:(water|pool water|splash|beaver)/,
  /^effect\./,
  /^spooky-ghosts/,
  /^balls-/,
  /^living-flower-/,
  /^keychain\./,
  /^chips-counter$/,
  /^railracer:confetti$/,
  /^ride-lift-(leaves|car)$/,
  /^hotAirBalloon:(burner|envelope)$/,
  /^castle-show$/,
  /^ginormous-slide-chute$/,
];
/** What goes about has a thin coat, `THIN` of the full one. */
export const MOVES: readonly RegExp[] = [/^train-(locomotive|carriage-\d)$/, /^skyCruiser-cart/, /^fastCoaster:car-/, /^logFlume:log-/, /^railRace:cart$/, /^dodgems:car$/];
const THIN = 0.6;
/** Drawn as if you could see through it, to fade or for its picture, but solid. */
const SOLID = 'track-sleepers-flat';
/** Made of what would have none if it were alive. */
export const STATUE = 'statueFigure';

const named = (names: readonly RegExp[], object: Object3D): boolean => names.some((name) => name.test(object.name));

/** Lets snow settle on all of `root` but what is in `bare` or {@link NO_SNOW}: see `art/style/snowTops.ts`. */
export function snowSettlesOnTopsOf(root: Object3D, bare: ReadonlySet<Object3D>, holds = 1, statue = false): void {
  if (bare.has(root) || (!statue && named(NO_SNOW, root))) return;
  const held = named(MOVES, root) ? THIN : holds;
  const { material } = root as Partial<Mesh>;
  for (const one of ([] as (Material | undefined)[]).concat(material)) {
    if (one instanceof MeshToonMaterial && (!one.transparent || root.name === SOLID)) holdSnow(one, held);
  }
  for (const child of root.children) snowSettlesOnTopsOf(child, bare, held, statue || root.name === STATUE);
}

/** Has `lying` of snow on the tops of things, 0 to 1. */
export function laySnowOnTops(lying: number): void {
  snowTop.now.set(lying, 0, -GROUND_SPHERE_RADIUS, 0);
}
