/**
 * **She walks from the ball pit's floor straight up onto the giant slide —
 * no jump.** Jim, 14 December 2026: *"the slide should end at ground level,
 * equal to the height of the ball pit floor, so walking up it doesn't need a
 * jump onto it first"*.
 *
 * The game's own `Player` in the real park, driven a frame at a time exactly
 * as `Game.tick` drives her (`Player.update`, `World.update`, the physics
 * step), balls and all. She is stood on the pit's floor {@link WALK_FROM} m in
 * front of the chute's lip, facing up it, and walked at it for
 * {@link WALK_FOR} s with the jump never pressed, steering at the chute's
 * centre line a metre further up than where she is. Every frame, her feet are
 * put in the chute's own frame at the nearest point of it: she is **on the
 * chute** when she is not in the air, her feet are inside its flat floor
 * ({@link ON_ACROSS} either side of the middle) and within {@link ON_FLOOR} of
 * its trough's floor there.
 *
 * `--trace` prints where she is against the chute ten times a second.
 *
 * Passes when she gets on it and climbs {@link CLIMB} m up it from the lip.
 * Prints one `WALKUP {json}` line; exit 1 if it fails.
 *
 * ```
 * LGP_SEED=2 node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/physics/slide-walk-up.mts
 * ```
 *
 * Red on the solved mouth (#918, 97e3e4c), which stood 1.26-1.31 m over the
 * pit's floor against her 0.62 m step: on parks 2, 5 and 9 she walked into
 * the end of the chute and never got on it (the numbers are in the commit
 * that added this).
 */
import '../headless-canvas.mjs';
import { Vector3 } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { IsoCamera } from '../../src/core/IsoCamera.ts';
import { Player } from '../../src/entities/Player.ts';
import { troughFloorAt } from '../../src/world/building/SlideRide.ts';
import { BALL_PIT_DEPTH } from '../../src/world/building/ballPitSize.ts';
import { BALL_PIT_X, BALL_PIT_Z } from '../../src/world/building/layout.ts';
import { terrainHeight, upAt } from '../../src/world/terrain.ts';

/** How far in front of the lip, along the way the chute points, she starts, metres. */
const WALK_FROM = 1.5;
/** How long she walks, seconds. */
const WALK_FOR = 4;
/** How far up the chute from its lip she must climb, metres. */
const CLIMB = 2;
/** Half the chute's flat floor, metres: `SlideRide`'s profile turns up into its walls at 0.66. */
const ON_ACROSS = 0.6;
/** How near the trough's floor her feet must be, metres. */
const ON_FLOOR = 0.15;
/** How finely the chute's last metres are read, metres, and how many. */
const READ_EVERY = 0.05;
const READ_FOR = 20;
const DT = 1 / 60;
/** `--trace`: where she is against the chute, ten times a second. */
const TRACE = process.argv.includes('--trace');

const seed = process.env['LGP_SEED'] ?? '(default)';
const { world, scene } = quietly(() => buildHeadlessPark());
const camera = new IsoCamera();
const player = quietly(() => new Player(world.physics, camera, new Vector3(0, 0, 0)));
scene.add(player.group);
world.attachPlayer(player as never);
if (player.riding) player.letGo();

const input = {
  moveX: 0,
  moveY: 0,
  moveAmount: 0,
  manualMoveActive: false,
  isDown: (): boolean => false,
  justPressed: (): boolean => false,
  setMouseCaptureActive: (): void => {},
  setNavigationMove: (): void => {},
  setNavigationSprint: (): void => {},
};
let elapsed = 0;
/** One frame, walking her along `way` in the world (zero for standing still). */
function frame(way: Vector3): void {
  if (way.lengthSq() > 1e-12) {
    // The stick that walks her along `way`: `Player` walks along right·moveX + forward·moveY.
    const r = camera.right;
    const f = camera.forward;
    const det = r.x * f.z - f.x * r.z;
    input.moveX = (way.x * f.z - f.x * way.z) / det;
    input.moveY = (r.x * way.z - way.x * r.z) / det;
    const k = Math.hypot(input.moveX, input.moveY);
    input.moveX /= k;
    input.moveY /= k;
    input.moveAmount = 1;
  } else {
    input.moveX = 0;
    input.moveY = 0;
    input.moveAmount = 0;
  }
  elapsed += DT;
  const context = { dt: DT, elapsed, frame: Math.round(elapsed * 60), input, playerPosition: player.position, cameraForward: camera.forward };
  player.update(context as never);
  world.update(context as never);
  world.physics.step(DT);
}

// The chute's last metres, read off the built ride: its centre, its frame, and its trough's floor.
const slide = world.building.ginormousSlide;
slide.group.updateWorldMatrix(true, true);
const toWorld = slide.group.matrixWorld;
const length = slide.length;
interface Read {
  readonly back: number;
  readonly centre: Vector3;
  readonly tangent: Vector3;
  readonly right: Vector3;
  readonly up: Vector3;
}
const read: Read[] = [];
for (let back = 0; back <= READ_FOR; back += READ_EVERY) {
  const f = slide.frameAt(1 - back / length);
  const centre = f.position.clone().applyMatrix4(toWorld);
  const tangent = f.position.clone().add(f.tangent).applyMatrix4(toWorld).sub(centre).normalize();
  const right = f.position.clone().add(f.right).applyMatrix4(toWorld).sub(centre).normalize();
  const up = f.position.clone().add(f.up).applyMatrix4(toWorld).sub(centre).normalize();
  read.push({ back, centre, tangent, right, up });
}
const lip = read[0]!.centre.clone().addScaledVector(read[0]!.up, troughFloorAt(0));

// The pit's floor, and how high the lip stands over it.
const pitFoot = new Vector3(BALL_PIT_X, terrainHeight(BALL_PIT_X, BALL_PIT_Z), BALL_PIT_Z);
const pitUp = upAt(pitFoot.x, pitFoot.y, pitFoot.z, new Vector3());
const lipOverFloor = lip.clone().sub(pitFoot).dot(pitUp) + BALL_PIT_DEPTH;

// Stand her on the floor in front of the lip, facing up the chute.
const ahead = read[0]!.tangent.clone().addScaledVector(pitUp, -read[0]!.tangent.dot(pitUp)).normalize();
const start = lip.clone().addScaledVector(ahead, WALK_FROM);
start.addScaledVector(pitUp, -(start.clone().sub(pitFoot).dot(pitUp) + BALL_PIT_DEPTH));
player.teleportTo(start.x, start.y, start.z, Math.atan2(-ahead.x, -ahead.z));
for (let t = 0; t < 0.5; t += DT) frame(new Vector3());
const stood = player.position.clone().sub(pitFoot).dot(pitUp) + BALL_PIT_DEPTH;

/** The nearest read point of the chute to `at`. */
function nearest(at: Vector3): Read {
  let best = read[0]!;
  let bestD = Infinity;
  for (const r of read) {
    const d = r.centre.distanceToSquared(at);
    if (d < bestD) {
      bestD = d;
      best = r;
    }
  }
  return best;
}

let climbed = 0;
let onAt = Number.NaN;
let airborne = 0;
let jumped = false;
const way = new Vector3();
const offset = new Vector3();
for (let t = 0; t < WALK_FOR; t += DT) {
  const feet = player.position;
  const near = nearest(feet);
  // Steer at the chute's middle a metre further up than she is.
  const target = read[Math.min(read.length - 1, Math.round((near.back + 1) / READ_EVERY))]!.centre;
  const herUp = upAt(feet.x, feet.y, feet.z, new Vector3());
  way.copy(target).sub(feet);
  way.addScaledVector(herUp, -way.dot(herUp)).normalize();
  frame(way);
  if (player.isAirborne) airborne += DT;
  // A jump would put her more than a step's height over where she stood; the jump is never pressed, so watch she never left the ground for long.
  if (player.isAirborne && airborne > 0.5) jumped = true;
  if (!player.isAirborne) airborne = 0;
  // Where she is now, after the frame, against the chute's nearest point.
  const now = nearest(player.position);
  offset.copy(player.position).sub(now.centre);
  const across = offset.dot(now.right);
  const overFloor = offset.dot(now.up) - troughFloorAt(across);
  const on = !player.isAirborne && Math.abs(across) <= ON_ACROSS && Math.abs(overFloor) <= ON_FLOOR && Math.abs(offset.dot(now.tangent)) <= READ_EVERY;
  if (TRACE && Math.round(t / DT) % 6 === 0) {
    console.log(`trace ${t.toFixed(2)} s: ${now.back.toFixed(2)} m up from the lip, ${across.toFixed(2)} across, feet ${overFloor.toFixed(2)} over the trough's floor there, ${player.position.distanceTo(lip).toFixed(2)} m from the lip, ${(player.position.clone().sub(pitFoot).dot(pitUp) + BALL_PIT_DEPTH).toFixed(2)} over the pit's floor${player.isAirborne ? ', in the air' : ''}${on ? ', ON' : ''}`);
  }
  if (on) {
    if (Number.isNaN(onAt)) onAt = t;
    climbed = Math.max(climbed, now.back);
  }
}
const ended = nearest(player.position);
const ok = !Number.isNaN(onAt) && climbed >= CLIMB;
const result = {
  seed,
  lipOverFloor: +lipOverFloor.toFixed(3),
  stoodOverFloor: +stood.toFixed(3),
  onAt: Number.isNaN(onAt) ? null : +onAt.toFixed(2),
  climbed: +climbed.toFixed(2),
  endedBack: +ended.back.toFixed(2),
  endedFromLip: +player.position.distanceTo(lip).toFixed(2),
  longAirborne: jumped,
  ok,
};
console.log(
  `park ${seed}: the chute's lip ${lipOverFloor.toFixed(2)} m over the pit's floor; she stood ${stood.toFixed(2)} m over it, ${WALK_FROM} m in front of the lip, and walked at it ${WALK_FOR} s with no jump; ` +
    (Number.isNaN(onAt) ? `never got on the chute, ended ${player.position.distanceTo(lip).toFixed(2)} m from the lip` : `on the chute ${onAt.toFixed(2)} s in, climbed ${climbed.toFixed(2)} m up it (${CLIMB} needed)`) +
    (ok ? '' : ' — FAILED'),
);
console.log(`WALKUP ${JSON.stringify(result)}`);
process.exit(ok ? 0 : 1);
