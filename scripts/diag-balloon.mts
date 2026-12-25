/**
 * **The hot air balloon on one park, measured** — where its deck went, what its
 * flight clears, and a whole ride driven headless from the press to her feet
 * back on the deck.
 *
 * ```
 * LGP_SEED=0 node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/diag-balloon.mts
 * ```
 *
 * A diagnostic, not a gate: the deck is placed at build against the park as
 * built (`world/balloon/placement.ts`), so a re-solve that changes a park can
 * move it, and this is how that is looked at, a seed at a time. Exits 1 on a
 * fault it can see.
 *
 * 1. **The deck**: placed, how many spots were tried, why the others were not.
 * 2. **The flight's clearance, against what is solid** — the basket's box and
 *    the envelope's ball, posed every quarter second, asked of the physics
 *    world (people, movers and the ground aside), each grown by a metre.
 *    Control first: the same shapes at a tree must be found in the way, or a
 *    clean run means nothing.
 * 3. **…and against the Skyride's rails** (no collider): the basket's bottom
 *    over every rail point within the sweep.
 * 4. **A ride, end to end**: pressed from the deck's stand spot; up, round
 *    and down; she must end on her own feet on the deck, not riding, and the
 *    camera's eye must have been in the basket all the way round.
 */
import './headless-canvas.mjs';
import { Quaternion, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { Player } from '../src/entities/Player.ts';
import { IsoCamera } from '../src/core/IsoCamera.ts';
import { Parade } from '../src/entities/parade/Parade.ts';
import { ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z } from '../src/world/entrance/layout.ts';
import {
  BALLOON_BASKET_HALF_WIDTH,
  BALLOON_ENVELOPE_RADIUS,
  BALLOON_FLOOR_TOP,
  BALLOON_HER_SPOT,
  BALLOON_RIM_TOP,
  BALLOON_THROAT_Y,
} from '../src/art/models/hotAirBalloon.ts';
import { BALLOON_EYE } from '../src/world/balloon/eye.ts';
import { lastBalloonSearch } from '../src/world/balloon/placement.ts';
import { CLEARANCE, SWEEP_RADIUS } from '../src/world/balloon/flight.ts';
import { PARK_BOUNDARY } from '../src/world/boundary.ts';
import { planetRadiusAt, terrainHeight, upAt } from '../src/world/terrain.ts';
import { PARK_SEED } from '../src/world/parkManifest.ts';

const problems: string[] = [];
const fail = (why: string): void => {
  problems.push(why);
};
const say = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

const started = performance.now();
const { world, scene } = quietly(() => buildHeadlessPark());
say(`diag:balloon — seed ${PARK_SEED}, park built in ${((performance.now() - started) / 1000).toFixed(1)} s`);
const balloon = world.balloon;
const search = lastBalloonSearch;
say(`  deck search: tried ${search?.tried ?? '?'} spots; refused ${JSON.stringify(search?.refusals ?? {})}`);
if (!balloon) {
  say('  NO DECK on this park — nowhere on the list was open lawn');
  process.exit(1);
}
const site = balloon.site;
const edge = PARK_BOUNDARY.distanceToEdge(site.x, site.z);
say(`  deck at (${site.x.toFixed(1)}, ${site.z.toFixed(1)}), ${edge.toFixed(1)} m inside the wall, facing ${((site.facing * 180) / Math.PI).toFixed(0)}°`);

// ------------------------------------------------------------ 2. the flight against what is solid
const physics = world.physics;
const R = physics.R;
const flight = balloon.plannedFlight();
let lowest = Infinity;
let outside = 0;
flight.forEachSample((x, z, height) => {
  lowest = Math.min(lowest, height);
  outside = Math.max(outside, -PARK_BOUNDARY.distanceToEdge(x, z));
});
say(
  `  flight: ${flight.length.toFixed(0)} m round, ${flight.seconds.toFixed(0)} s (up ${flight.riseSeconds.toFixed(0)}, round ${flight.loopSeconds.toFixed(0)}, down ${flight.descendSeconds.toFixed(0)}); ` +
    `basket ${lowest.toFixed(1)}–${flight.highest.toFixed(1)} m over the ground; out to ${outside.toFixed(1)} m past the wall`,
);
if (outside < 3) fail(`the flight never goes past the park's wall (furthest ${outside.toFixed(1)} m)`);

const GROW = 1;
const basketShape = new R.Cuboid(BALLOON_BASKET_HALF_WIDTH + GROW, BALLOON_RIM_TOP / 2 + GROW, BALLOON_BASKET_HALF_WIDTH + GROW);
const envelopeShape = new R.Ball(BALLOON_ENVELOPE_RADIUS + GROW);
const up = new Vector3();
const turn = new Quaternion();
// flat-ok: three's own axis, turned onto the planet's up below
const Y = new Vector3(0, 1, 0);
/** What solid the balloon, its bottom at `at`, would touch: names, or empty. */
function touches(at: Vector3): string[] {
  upAt(at.x, terrainHeight(at.x, at.z), at.z, up);
  turn.setFromUnitVectors(Y, up);
  const found: string[] = [];
  const each = (collider: import('../src/physics/Physics.ts').Collider): boolean => {
    const info = physics.infoOf(collider);
    found.push(`${info?.owner ?? '?'}/${info?.what ?? '?'}`);
    return true;
  };
  const skip = (collider: import('../src/physics/Physics.ts').Collider): boolean =>
    physics.infoOf(collider)?.what !== 'ground' && physics.moverOf(collider) === undefined && !collider.isSensor();
  const basketAt = at.clone().addScaledVector(up, BALLOON_RIM_TOP / 2);
  physics.world.intersectionsWithShape(basketAt, turn, basketShape, each, undefined, undefined, undefined, undefined, skip);
  const envelopeAt = at.clone().addScaledVector(up, BALLOON_THROAT_Y + BALLOON_ENVELOPE_RADIUS);
  physics.world.intersectionsWithShape(envelopeAt, turn, envelopeShape, each, undefined, undefined, undefined, undefined, skip);
  return found;
}
// Control: at a tree, both shapes must find it.
let tree = null as Vector3 | null;
physics.world.forEachCollider((collider) => {
  if (tree || physics.infoOf(collider)?.what !== 'tree') return;
  const t = collider.translation();
  tree = new Vector3(t.x, terrainHeight(t.x, t.z), t.z);
});
if (!tree) fail('control: no tree in the park to test the instrument against');
else {
  const hit = touches(tree);
  say(`  control: the balloon stood on a tree finds ${hit.length} solid(s) (${[...new Set(hit)].slice(0, 3).join(', ')})`);
  if (hit.length === 0) fail('control: the instrument found nothing at a tree — a clean flight below would mean nothing');
}
const hits = new Map<string, number>();
let posesAsked = 0;
for (let t = 0; t <= flight.seconds; t += 0.25) {
  const pose = flight.poseAt(t);
  // On the deck itself the basket stands on it: from a metre up.
  const over = pose.at.distanceTo(flight.poseAt(0).at);
  if (t < 1 || flight.seconds - t < 1 || over < 0.5) continue;
  posesAsked += 1;
  for (const what of touches(pose.at)) hits.set(what, (hits.get(what) ?? 0) + 1);
}
const deckOnly = [...hits.keys()].every((what) => what.endsWith('balloon deck'));
say(`  against what is solid: ${posesAsked} poses, touching ${hits.size ? [...hits.entries()].map(([w, n]) => `${w}×${n}`).join(', ') : 'nothing'}`);
if (!deckOnly) fail(`the flight comes within ${GROW} m of something solid: ${[...hits.keys()].join(', ')}`);

// ------------------------------------------------------------ 3. against the Skyride's rails
let railGap = Infinity;
const route = world.coaster.route;
const railPoints: Vector3[] = [];
for (let d = 0; d < route.length; d += 2) railPoints.push(route.pointAt(d).clone());
for (let t = 0; t <= flight.seconds; t += 0.5) {
  const at = flight.poseAt(t).at;
  for (const p of railPoints) {
    if (Math.hypot(p.x - at.x, p.z - at.z) > SWEEP_RADIUS) continue;
    // Radius against radius from the planet's centre: a world-y difference across 7.5 m is metres of planet out here.
    railGap = Math.min(railGap, planetRadiusAt(at.x, at.y, at.z) - planetRadiusAt(p.x, p.y, p.z));
  }
}
say(`  over the Skyride's rails: ${Number.isFinite(railGap) ? `the basket's bottom ${railGap.toFixed(1)} m over the nearest rail within ${SWEEP_RADIUS} m` : 'never within the sweep'}`);
if (Number.isFinite(railGap) && railGap < CLEARANCE) fail(`the basket passes ${railGap.toFixed(1)} m over a Skyride rail — under its car's height and the clearance`);

// ------------------------------------------------------------ 4. a ride, end to end
const camera = new IsoCamera();
const player = quietly(() => new Player(physics, camera, new Vector3(ENTRANCE_PLAYER_X, 0, ENTRANCE_PLAYER_Z)));
scene.add(player.group);
world.attachPlayer(player as never);
const parade = new Parade(player as never, world, camera);
scene.add(parade.group);
world.attachParade(parade);
const still = {
  moveX: 0,
  moveY: 0,
  moveAmount: 0,
  manualMoveActive: false,
  isDown: () => false,
  justPressed: () => false,
  setMouseCaptureActive: (): void => {},
  setNavigationMove: (): void => {},
  setNavigationSprint: (): void => {},
};
let elapsed = 1000;
function tick(seconds: number, each?: () => void): void {
  const dt = 1 / 30;
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    elapsed += dt;
    const context = { dt, elapsed, frame: Math.round(elapsed * 30), input: still, playerPosition: player.position, cameraForward: camera.forward };
    player.update(context as never);
    world.update(context as never);
    parade.update(context as never);
    physics.step(dt);
    each?.();
  }
}
tick(0.5);
const zone = balloon.interactZones()[0];
if (!zone) fail('no "Ride Balloon" on the parked balloon');
else {
  player.teleportTo(zone.standX, zone.standY ?? terrainHeight(zone.standX, zone.standZ), zone.standZ);
  tick(0.3);
  zone.actions?.()[0]?.run();
  if (!player.riding) fail('pressing "Ride Balloon" did not take her');
  // How far the eye sits from her feet, from its one owner (`eye.ts`), and a
  // little over: further than that, it has left her.
  const EYE_FROM_HER_FEET = Math.hypot(
    BALLOON_EYE.x - BALLOON_HER_SPOT.x,
    BALLOON_EYE.y - BALLOON_FLOOR_TOP,
    BALLOON_EYE.z - BALLOON_HER_SPOT.z,
  );
  let eyeOff = 0;
  let highest = -Infinity;
  const eye = new Vector3();
  tick(flight.seconds + 6, () => {
    if (!balloon.isRiding || !balloon.rideView || balloon.boardingShot) return;
    balloon.rideView.camera.getWorldPosition(eye);
    highest = Math.max(highest, eye.y);
    if (eye.distanceTo(player.position) > EYE_FROM_HER_FEET + 0.3) eyeOff += 1;
  });
  const onDeck = Math.hypot(player.position.x - site.x, player.position.z - site.z);
  say(`  ride: eye up to y=${highest.toFixed(1)}; eye away from her ${eyeOff} frame(s); after ${(flight.seconds + 6).toFixed(0)} s she is ${player.riding ? 'STILL RIDING' : 'off'}, ${onDeck.toFixed(2)} m from the deck's middle, feet at y=${player.position.y.toFixed(2)}`);
  if (player.riding) fail('she is still riding after the whole flight and its landing');
  if (onDeck > balloon.deckRadius) fail(`she was put down ${onDeck.toFixed(2)} m from the deck's middle — off the deck (radius ${balloon.deckRadius.toFixed(2)})`);
  if (eyeOff > 0) fail(`the ride's eye left her on ${eyeOff} frame(s)`);
  // And again, let go half way round: down on the deck at once.
  const again = balloon.interactZones()[0];
  tick(1);
  if (!again) fail('no "Ride Balloon" once it was back on the deck');
  else {
    again.actions?.()[0]?.run();
    tick(flight.seconds / 2);
    player.letGo();
    tick(1.5);
    const back = Math.hypot(player.position.x - site.x, player.position.z - site.z);
    say(`  let go half way round: ${player.riding ? 'STILL RIDING' : 'off'}, ${back.toFixed(2)} m from the deck's middle; balloon back for another: ${balloon.interactZones().length === 1}`);
    if (player.riding || back > balloon.deckRadius) fail('let go mid-flight, she was not put down on the deck');
    if (balloon.interactZones().length !== 1) fail('let go mid-flight, the balloon did not come back to its deck');
  }
}

for (const problem of problems) console.error(`  ✗ ${problem}`);
say(problems.length ? `diag:balloon FAILED — ${problems.length} problem(s)` : 'diag:balloon OK');
process.exit(problems.length ? 1 : 0);
