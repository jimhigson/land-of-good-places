/**
 * **`check:ball-pit` — the heap lies still as the park opens, and "Kick balls"
 * sends them flying.**
 *
 * The park's own zones and the game's own frame loop (`player.update`,
 * `world.update`, then the physics step, as `Game.tick` runs them), on the
 * park `LGP_SEED` names (the default park otherwise):
 *
 * 0. **The heap as the park opens lies still.** For {@link STILL_FOR} seconds
 *    from the first frame, with her far off, no ball may move more than
 *    {@link STILL} m from where it was laid, and by the end the engine must
 *    have every ball asleep. A heap laid where balls do not rest slumps: one
 *    laid by dropping balls where they first touched fell 0.5 m in five
 *    seconds, every ball awake. And put to sleep before the engine had ever
 *    stepped them, the balls had no contacts with each other: woken, every
 *    ball off the floor fell through the ones under it. **Its control**: one
 *    ball then lifted {@link LIFT} m by hand must be seen to fall at least
 *    {@link LIFT_SEEN} m — or the instrument cannot see a ball move.
 *
 * Jim, 14 December 2026, on #909's preview: *"while in the ball pit with balls
 * in front, the action label should be 'kick balls' and pressing this should
 * send them flying too"*:
 *
 * 1. **In the pit, facing balls**: she is stood on the pit's floor 3 m from
 *    its middle, facing the middle, with the heap in front of her. The park
 *    must offer the zone `ball-pit-kick`, its one action labelled
 *    "Kick balls", and pressing it (the action's own `run`, which is what the
 *    chip and the E key both call) must send balls flying: within
 *    {@link WATCH} seconds at least {@link FLEW} of them rise {@link ROSE} m
 *    over where they lay, and one comes down ({@link LANDED} s after the
 *    kick) at least {@link FAR} m from where it lay. And it must read as a
 *    spray from her camera: in at least {@link SPRAY_TENTHS} of the first
 *    second's ten tenths, {@link SPRAY} or more balls are {@link WELL_OVER} m
 *    over the top of her. She swings her leg (`Player.kickBalls`): her right leg must come
 *    forward of where it hangs.
 * 2. **The control**: she stands on the lawn outside the rim, facing away
 *    from the pit, with no ball in front of her. The park must offer no kick
 *    there, and the kick pressed anyway must send no ball up and swing no leg
 *    — or the instrument in 1 was measuring the heap settling, or her walk,
 *    and not the kick. Pressed once the heap is at rest again, as it was for
 *    1: the balls 1 sent are not what it is asking about. (It faced the pit
 *    until 14 December, when a kick stopped needing her in the pit: from the
 *    lawn, the balls inside the rim are in front of her too.)
 * 3. **Strays go home onto a heap still moving, and it stays a heap.** With
 *    her {@link AWAY_FROM_PIT} m off, every ball in the bowl is set moving at
 *    up to {@link STIR} m/s, as a child of the crowd wading through it does,
 *    and a child's kick is made in it; {@link STRAYS_AFTER} s later
 *    {@link STRAYS} are put over the wall on the lawn, and
 *    {@link WOKEN_AFTER} s after that every ball is woken, as a child wading
 *    in wakes them. In the {@link SETTLE_FOR} s after, the strays must all be
 *    home, no ball may go {@link SUNK} m into the floor, and none may go
 *    faster than the kick sent one. On park 4 a pile put to sleep mid-tumble as the
 *    strays came home woke 0.4 s later into a blast: 558 balls through the
 *    floor, at up to 26 m/s, while Eleri rode the slide (`BallPit.bringHome`).
 *
 * Jim, 14 December 2026: *"should be able to kick balls no matter where they
 * are, not only while they're in the ball pit area"*:
 *
 * 4. **A stray on the lawn**: one ball is put on the grass
 *    {@link STRAY_OUT} m outside the wall's foot, and she stands
 *    {@link STRAY_BEHIND} m behind it on the lawn, facing it and away from the
 *    pit, so that ball is all there is in front of her. The park must offer
 *    `ball-pit-kick`, labelled "Kick balls", ranked under every zone you act
 *    on (`selectRank` below 0, as flowers and signs: a door, a ride, a stall
 *    or a person she stands at wins the button), and pressing it must kick
 *    that one ball and no other (the crowd is held still, or a child running
 *    into the pit kicks too): it rises {@link ROSE} m and comes down at
 *    least {@link STRAY_FAR} m from where it lay, and her leg swings. Red on
 *    the kick as it was before, which was offered only in the pit.
 *
 * Jim, 28 December 2026: *"remove all balls from the ballpit is the secret"*:
 *
 * 5. A ball squeezed under the low end of the slide can be kicked out.
 * 6. The secret is found when none is left and she kicked: not with one left,
 *    nor with that one in the air over the pit, nor by a pit not filled yet,
 *    nor emptied without her. And what is out lies still. Red with `wayOut`
 *    false (5), `emptyFor` at `>= COUNT - 1` (6), no `pullDown` nor grass
 *    damping (the last).
 *
 * **The crowd is held still**, and part 3 does by hand what its children did
 * by chance. Proved red on park 5, 25 Dec 2026, each a line of `BallPit.ts`:
 * `bringHome(true)` (the pile slept mid-tumble) reds 3; `inFront` false
 * outside the wall's foot reds 4; no `half` on a kick's width reds 2; a kick
 * at a third of its speed reds 1 and 4.
 *
 * Every number it measured is printed, and it exits 1 on any failure.
 */
import './headless-canvas.mjs';
import { Box3, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { Player } from '../src/entities/Player.ts';
import { IsoCamera } from '../src/core/IsoCamera.ts';
import { BALL_PIT_COUNT } from '../src/core/constants.ts';
import { BALL_PIT_DEPTH, BALL_PIT_WALL_FOOT_RADIUS, BALL_PIT_WALL_INNER_FOOT_RADIUS } from '../src/world/building/ballPitSize.ts';
import type { InteractZone } from '../src/world/interact.ts';
import { BALL_PIT_SECRET, gameStore } from '../src/state/index.ts';
import { BALL_RADIUS, BallPit } from '../src/world/building/BallPit.ts';

/** How long a kick is watched for balls rising, seconds. */
const WATCH = 1.5;
/**
 * How long after a kick a ball is taken to have come down, seconds: one sent
 * up at {@link ROSE} m and more is still in the air at {@link WATCH} (kicked
 * up at 10 m/s, it tops out 0.86 s later and comes down after about 1.8 s).
 */
const LANDED = 3;
/** How many balls must fly. */
const FLEW = 5;
/** How far over where it lay a ball must rise to have flown, metres. */
const ROSE = 1;
/** How far from where it lay at least one ball must come down, metres. */
const FAR = 3;
/**
 * **A spray, seen from her camera.** How many balls must be well over her
 * head at once — {@link WELL_OVER} m higher than the top of her, hat and all —
 * at the end of a tenth of a second for it to count, and in how many of the
 * first second's ten tenths. The coordinator, on the first kick's frames:
 * *"a big spray of dozens of balls thrown up and out in front of her, well
 * above her head ... balls in the air are obvious at a glance in most frames
 * of the first second."* Two dozen, in six tenths of ten. The first kick (43
 * balls, a box 1.8 m long, the nearest hardest), which read from the camera
 * as a ring round her and a handful lifting, is the control: on park 2 it
 * had at most 22 balls a metre over her, and 24 in none of the ten tenths
 * (red). Counted only to the top of her it had 32 and 24 in eight tenths,
 * and passed — which is why the bar is a metre up. The spray (`BallPit`'s
 * kick since 14 December) has 102 there on park 2 and 59 on park 9.
 */
const SPRAY = 24;
const SPRAY_TENTHS = 6;
const WELL_OVER = 1;
const DT = 1 / 60;
/** How long the heap is watched as the park opens, seconds. */
const STILL_FOR = 3;
/** How far a ball of the opening heap may move in that time, metres. */
const STILL = 0.01;
/** The control's lift, metres, and how far it must then be seen to fall. */
const LIFT = 0.3;
const LIFT_SEEN = 0.2;

/** The longest the control waits for the kicked heap to come to rest, seconds. */
const REST_WAIT = 20;
/** How far off she stands for part 3, metres: past where strays go home (`BallPit`'s 30). */
const AWAY_FROM_PIT = 40;
/** How far outside the wall's foot part 4's stray lies, metres. */
const STRAY_OUT = 3;
/** How far behind the stray she stands for part 4, metres: inside a kick's reach. */
const STRAY_BEHIND = 1;
/** How far from where it lay part 4's stray must come down, metres: one not kicked rolled 2.56 m down the lawn on park 2, one kicked came down 10.15 m. */
const STRAY_FAR = 5;
/** How far ahead of part 4's stray must be open air, metres: past the furthest one came down, 10.27 m (park 6), and up to how high: one kicked tops out 3.5 m up. */
const STRAY_CLEAR = 11;
const STRAY_TOP = 4;
/** How fast the heap is set moving in part 3, at most, m/s: a child wading through it. */
const STIR = 2.5;
/** How many balls part 3 puts over the wall. */
const STRAYS = 5;
/** How long after a child's kick they go over, the kicked balls still coming down, and how long after that every ball is woken, seconds. */
const STRAYS_AFTER = 1;
const WOKEN_AFTER = 0.4;
/** How long part 3 watches, seconds. */
const SETTLE_FOR = 4;
/**
 * How far into the floor a ball's bottom may go, metres: its own radius. Past
 * that its middle is under the floor's top and the floor pushes it out of the
 * bottom: it has gone through. Pressed in by a stirred heap four deep, a ball
 * gives up to 101 mm (park 9, the slide's legs in the pit) and lies on it; a
 * pile slept mid-tumble put one 1280 mm in (parks 2 and 4).
 */
const SUNK = BALL_RADIUS;

const seed = process.env['LGP_SEED'] ?? '(default)';
const { world, scene } = quietly(() => buildHeadlessPark());
const camera = new IsoCamera();
const player = quietly(() => new Player(world.physics, camera, new Vector3(0, 0, 0)));
scene.add(player.group);
world.attachPlayer(player as never);
if (player.riding) player.letGo();

const idle = { moveX: 0, moveY: 0, moveAmount: 0, manualMoveActive: false, isDown: () => false, justPressed: () => false, setMouseCaptureActive: (): void => {}, setNavigationMove: (): void => {}, setNavigationSprint: (): void => {} };
let elapsed = 0;
function frame(): void {
  elapsed += DT;
  const context = { dt: DT, elapsed, frame: Math.round(elapsed * 60), input: idle, playerPosition: player.position, cameraForward: camera.forward };
  player.update(context as never);
  world.update(context as never);
  world.physics.step(DT);
}

// **The crowd stands still.** Its children run into the pit and kick as she does
// (`ballPitPlay.ts`), up to 140 balls a kick, and one of theirs during a part
// here was counted as hers: which parks went red turned on where the crowd had
// wandered to by then, so any change to the park moved it (25 Dec 2026).
world.npcs.update = (): void => {};

const pit = world.building.ballPit;
pit.group.updateWorldMatrix(true, false);
const toWorld = new Matrix4().copy(pit.group.matrixWorld);
const toLocal = toWorld.clone().invert();
const pitTurn = pit.group.getWorldQuaternion(new Quaternion());
const floorY = -BALL_PIT_DEPTH;

/** Stands her at `(x, z)` in the pit's frame, on what is there, facing along `(fx, fz)` in the pit's frame. */
function standAt(x: number, y: number, z: number, fx: number, fz: number): void {
  const at = new Vector3(x, y, z).applyMatrix4(toWorld);
  const facing = new Vector3(fx, 0, fz).applyQuaternion(pitTurn); // flat-ok: a direction in the pit's own frame, turned onto the sphere
  player.teleportTo(at.x, at.y, at.z, Math.atan2(facing.x, facing.z));
  for (let t = 0; t < 0.5; t += DT) frame();
}

function kickZone(): InteractZone | undefined {
  return world.interactZones().find((zone) => zone.id === 'ball-pit-kick');
}

const lay = (): Vector3[] => Array.from({ length: BALL_PIT_COUNT }, (_, i) => pit.ballPosition(i, new Vector3()).applyMatrix4(toLocal));

/** The top of her, hat and all, in the pit's frame, metres: the highest corner of any of her meshes' bounds. */
function herTop(): number {
  player.model.root.updateWorldMatrix(true, true);
  let top = -Infinity;
  const box = new Box3();
  const corner = new Vector3();
  player.model.root.traverse((o) => {
    if (!(o instanceof Mesh) || !o.visible) return;
    o.geometry.computeBoundingBox();
    box.copy(o.geometry.boundingBox!);
    for (let c = 0; c < 8; c += 1) {
      corner.set(c & 1 ? box.max.x : box.min.x, c & 2 ? box.max.y : box.min.y, c & 4 ? box.max.z : box.min.z); // flat-ok: a corner of the mesh's own local bounds, each carried through its matrixWorld into the pit's frame
      top = Math.max(top, corner.applyMatrix4(o.matrixWorld).applyMatrix4(toLocal).y);
    }
  });
  return top;
}

/**
 * Presses the zone's action now, and watches: how many balls rose, how far the
 * furthest came down, how far her right leg swung forward, the most balls over
 * her head at once and in how many of the first ten tenths of a second there
 * were {@link SPRAY} or more.
 */
function pressAndWatch(zone: Pick<InteractZone, 'actions'> | undefined): { sent: number; flew: number; furthest: number; swing: number; label: string; overHead: number; sprayTenths: number; tenths: number[]; top: number } {
  const before = lay();
  const peak = before.map((p) => p.y);
  const top = herTop();
  let overHead = 0;
  let sprayTenths = 0;
  let frames = 0;
  const tenths: number[] = [];
  const rest = player.model.rightLeg.rotation.x;
  let swing = 0;
  const action = zone?.actions?.()[0];
  const kick = pit.kick.bind(pit);
  let sent = 0;
  pit.kick = (feet, forward) => (sent = kick(feet, forward));
  action?.run();
  pit.kick = kick;
  for (let t = 0; t < WATCH; t += DT) {
    frame();
    frames += 1;
    swing = Math.max(swing, rest - player.model.rightLeg.rotation.x);
    let over = 0;
    for (let i = 0; i < BALL_PIT_COUNT; i += 1) {
      const y = pit.ballPosition(i, new Vector3()).applyMatrix4(toLocal).y;
      peak[i] = Math.max(peak[i]!, y);
      if (y > top + WELL_OVER) over += 1;
    }
    overHead = Math.max(overHead, over);
    if (frames % 6 === 0 && frames <= 60) {
      tenths.push(over);
      if (over >= SPRAY) sprayTenths += 1;
    }
  }
  for (let t = WATCH; t < LANDED; t += DT) frame();
  const after = lay();
  let flew = 0;
  let furthest = 0;
  for (let i = 0; i < BALL_PIT_COUNT; i += 1) {
    if (peak[i]! - before[i]!.y >= ROSE) flew += 1;
    furthest = Math.max(furthest, Math.hypot(after[i]!.x - before[i]!.x, after[i]!.z - before[i]!.z));
  }
  return { sent, flew, furthest, swing, label: action?.label ?? '(none)', overHead, sprayTenths, tenths, top };
}

const failures: string[] = [];
console.log(`check:ball-pit — park ${seed}, ${BALL_PIT_COUNT} balls`);

// 0. The heap as the park opens, with her far off: it lies still and sleeps.
{
  const laid = lay();
  let moved = 0;
  let movedMost = -1;
  for (let t = 0; t < STILL_FOR; t += DT) {
    frame();
    const now = lay();
    for (let i = 0; i < BALL_PIT_COUNT; i += 1) {
      const d = now[i]!.distanceTo(laid[i]!);
      if (d > moved) {
        moved = d;
        movedMost = i;
      }
    }
  }
  const awake = pit.ballsAwake;
  const her = player.position.clone().applyMatrix4(toLocal);
  const herOut = Math.hypot(her.x, her.z);
  console.log(
    `0. the heap as the park opens, her ${herOut.toFixed(0)} m from the middle: in ${STILL_FOR} s no ball moved more than ${(moved * 1000).toFixed(1)} mm ` +
      `(ball ${movedMost}; at most ${STILL * 1000} mm may), ${awake} of ${BALL_PIT_COUNT} awake at the end (none may be)`,
  );
  if (moved > STILL) failures.push(`a ball of the opening heap moved ${(moved * 1000).toFixed(1)} mm in its first ${STILL_FOR} s: the heap is not at rest as laid`);
  if (awake > 0) failures.push(`${awake} balls of the opening heap are still awake after ${STILL_FOR} s`);
  // The control: one ball off the floor, lifted by hand and let go.
  const top = laid.reduce((best, p, i) => (p.y > laid[best]!.y ? i : best), 0);
  const bodies = (pit as unknown as { bodies: { translation(): { x: number; y: number; z: number }; setTranslation(t: { x: number; y: number; z: number }, wake: boolean): void }[] }).bodies;
  const before = new Vector3().copy(bodies[top]!.translation() as Vector3);
  const up = new Vector3(0, LIFT, 0).applyQuaternion(pitTurn); // flat-ok: the pit's own up, turned onto the sphere
  bodies[top]!.setTranslation({ x: before.x + up.x, y: before.y + up.y, z: before.z + up.z }, true);
  const lifted = new Vector3(before.x + up.x, before.y + up.y, before.z + up.z).applyMatrix4(toLocal);
  for (let t = 0; t < 1; t += DT) frame();
  const fell = lifted.y - lay()[top]!.y; // flat-ok: both in the pit's own frame (toLocal), where y is along the pit's up
  console.log(`   control: ball ${top}, the heap's highest, lifted ${LIFT} m by hand, was seen to fall ${fell.toFixed(3)} m in 1 s (at least ${LIFT_SEEN} m must)`);
  if (!(fell >= LIFT_SEEN)) failures.push(`a ball lifted ${LIFT} m by hand was seen to fall ${fell.toFixed(3)} m: the instrument cannot see a ball move`);
  for (let t = 0; t < 2; t += DT) frame();
}

// 1. In the pit, facing the heap.
standAt(-3, floorY, 0, 1, 0);
const her = player.position.clone().applyMatrix4(toLocal);
const zone = kickZone();
const actions = zone?.actions?.() ?? [];
console.log(
  `1. in the pit at (${her.x.toFixed(2)}, ${(her.y - floorY).toFixed(2)} over the floor, ${her.z.toFixed(2)}) facing the middle: ` +
    (zone ? `zone offered, ${actions.length} action(s): ${actions.map((a) => `"${a.label}"`).join(', ')}` : 'no kick offered'),
);
if (!zone) failures.push('standing in the pit facing the heap, the park offers no kick');
else if (actions.length !== 1 || actions[0]!.label !== 'Kick balls') failures.push(`the kick's actions are ${actions.map((a) => `"${a.label}"`).join(', ')}, not one "Kick balls"`);
if (Math.abs(her.y - floorY) > 0.1) failures.push(`she was meant to stand on the pit's floor and stands ${(her.y - floorY).toFixed(2)} m over it`);
const kicked = pressAndWatch(zone);
console.log(
  `   pressed: ${kicked.sent} balls kicked, ${kicked.flew} rose ${ROSE} m or more within ${WATCH} s (at least ${FLEW} must), ` +
    `the furthest came down ${kicked.furthest.toFixed(2)} m from where it lay (at least ${FAR} m must); her right leg swung ${kicked.swing.toFixed(2)} rad forward`,
);
console.log(
  `   the spray: the top of her is ${(kicked.top - her.y).toFixed(2)} m over her feet; balls ${WELL_OVER} m over that at each tenth of the first second: ` +
    `${kicked.tenths.join(' ')} (at most ${kicked.overHead}); ${kicked.sprayTenths} of 10 had ${SPRAY} or more (at least ${SPRAY_TENTHS} must)`,
);
if (kicked.flew < FLEW) failures.push(`a kick sent ${kicked.flew} balls up ${ROSE} m, under ${FLEW}`);
if (kicked.sprayTenths < SPRAY_TENTHS) failures.push(`a kick had ${SPRAY} or more balls ${WELL_OVER} m over her head in ${kicked.sprayTenths} of the first second's 10 tenths, under ${SPRAY_TENTHS}: from her camera that is not a spray`);
if (kicked.furthest < FAR) failures.push(`a kick's furthest ball came down ${kicked.furthest.toFixed(2)} m from where it lay, under ${FAR} m`);
if (kicked.swing < 0.5) failures.push(`her leg swung ${kicked.swing.toFixed(2)} rad forward on a kick: she did not kick`);
for (let t = 0; t < 3; t += DT) frame();

// 2. Controls: on the lawn, facing away from the pit.
standAt(0, 0, -(BALL_PIT_WALL_INNER_FOOT_RADIUS + 4), 0, -1);
// From the heap as part 1 had it: at rest. Pressed while the balls part 1
// sent are still coming down, the control sees them and not the press. The
// heap is the balls in the bowl: one kicked over the wall can roll down a
// slope of the lawn for as long as the lawn goes on (park 1: five, still
// rolling 20 s on, 15 m out), which is not the heap moving.
const sleepers = (pit as unknown as { bodies: { isSleeping(): boolean }[] }).bodies;
const heapAwake = (): number => lay().filter((p, i) => Math.hypot(p.x, p.z) <= BALL_PIT_WALL_FOOT_RADIUS && !sleepers[i]!.isSleeping()).length;
let restedIn = 0;
while (heapAwake() > 0 && restedIn < REST_WAIT) {
  frame();
  restedIn += DT;
}
const stillAwake = heapAwake();
const outside = kickZone();
const out = player.position.clone().applyMatrix4(toLocal);
console.log(`2. on the lawn ${(Math.hypot(out.x, out.z)).toFixed(2)} m from the middle, facing away from the pit, the heap at rest again ${restedIn.toFixed(1)} s on (${stillAwake} in the bowl awake, ${pit.ballsAwake} in all): ${outside ? 'a kick OFFERED' : 'no kick offered'}`);
if (stillAwake > 0) failures.push(`${stillAwake} balls in the bowl were still awake ${REST_WAIT} s after part 1's kick: the control could not start from a heap at rest`);
if (outside) failures.push('standing on the lawn facing away from the pit, no ball in front of her, the park offers a kick');

// The same press from there, with her out of the pit: it must kick nothing,
// and move nothing — or the instrument above was measuring the heap settling
// and not the kick.
const building = world.building as unknown as { kickBalls(): void };
const quiet = pressAndWatch({ actions: () => [{ id: 'primary', label: 'Kick balls', run: () => building.kickBalls() }] });
console.log(`   the kick pressed there: ${quiet.flew} balls rose ${ROSE} m, the furthest moved ${quiet.furthest.toFixed(2)} m, ${quiet.overHead} were ever ${WELL_OVER} m over her head, her leg swung ${quiet.swing.toFixed(2)} rad`);
if (quiet.flew > 0) failures.push(`a kick pressed with no ball in front of her still sent ${quiet.flew} balls up: the instrument cannot tell a kick from the heap`);
if (quiet.swing > 0.1) failures.push(`a kick pressed with no ball in front of her still swung her leg ${quiet.swing.toFixed(2)} rad`);

// 3. Strays go home onto a heap still moving.
{
  const middle = new Vector3(0, 0, 0).applyMatrix4(toWorld);
  const away = new Vector3(0, 0, AWAY_FROM_PIT).applyQuaternion(pitTurn); // flat-ok: a direction in the pit's own frame, turned onto the sphere
  player.teleport(middle.x + away.x, middle.z + away.z, 0);
  for (let t = 0; t < 0.5; t += DT) frame();
  const her = player.position.clone().applyMatrix4(toLocal);
  const bodies = (pit as unknown as { bodies: { translation(): { x: number; y: number; z: number }; setTranslation(t: { x: number; y: number; z: number }, wake: boolean): void; setLinvel(v: { x: number; y: number; z: number }, wake: boolean): void; wakeUp(): void; linvel(): { x: number; y: number; z: number } }[] }).bodies;
  // Deterministic, so a red run is the same red run.
  const r = (k: number): number => (((Math.sin(k * 12.9898) * 43758.5453) % 1) + 1) % 1;
  const v = new Vector3();
  for (let i = 0; i < BALL_PIT_COUNT; i += 1) {
    v.set(r(i * 3) * 2 - 1, r(i * 3 + 1) * 0.5, r(i * 3 + 2) * 2 - 1).normalize().multiplyScalar(STIR * r(i + 0.5)).applyQuaternion(pitTurn); // flat-ok: a velocity in the pit's own frame, turned onto the sphere
    bodies[i]!.setLinvel(v, true);
  }
  // A child of the crowd kicks in the pit, as `ballPitPlay.ts` has her: a heap
  // only stirred, then stopped, does not blow apart; one just kicked does.
  const child = new Vector3(-3, floorY, 0).applyMatrix4(toWorld);
  const childKicked = pit.kick(child, new Vector3(1, 0, 0).applyQuaternion(pitTurn)); // flat-ok: a direction in the pit's own frame, turned onto the sphere
  if (childKicked < FLEW) failures.push(`the kick that sets part 3's heap tumbling moved ${childKicked} balls: nothing was tumbling`);
  // Nothing after the kick gives a ball more speed than it had: falling, it only gets back what it went up with.
  const kickTop = Math.max(...bodies.map((body) => Math.hypot(body.linvel().x, body.linvel().y, body.linvel().z)));
  for (let t = 0; t < STRAYS_AFTER; t += DT) frame();
  const laid = lay();
  const tops = laid.map((p, i) => [p.y, i] as const).sort((a, b) => b[0] - a[0]).slice(0, STRAYS);
  tops.forEach(([, i], k) => {
    const angle = (k / STRAYS) * Math.PI * 2;
    const at = new Vector3(Math.cos(angle) * (BALL_PIT_WALL_FOOT_RADIUS + 1.5), 0.5, Math.sin(angle) * (BALL_PIT_WALL_FOOT_RADIUS + 1.5)).applyMatrix4(toWorld);
    bodies[i]!.setTranslation(at, true);
  });
  let sunk = 0;
  let sunkBall = -1;
  let fastest = 0;
  let homeAt = Number.NaN;
  let woken = false;
  for (let t = 0; t < SETTLE_FOR; t += DT) {
    // As a child wading in wakes them. A heap stopped mid-tumble lies still
    // until something does, and only then blows apart.
    if (!woken && t >= WOKEN_AFTER) {
      for (const body of bodies) body.wakeUp();
      woken = true;
    }
    frame();
    const now = lay();
    for (let i = 0; i < BALL_PIT_COUNT; i += 1) {
      const into = floorY - (now[i]!.y - BALL_RADIUS);
      if (into > sunk) {
        sunk = into;
        sunkBall = i;
      }
      const u = bodies[i]!.linvel();
      fastest = Math.max(fastest, Math.hypot(u.x, u.y, u.z));
    }
    if (Number.isNaN(homeAt) && pit.ballsAway === 0) homeAt = t;
  }
  console.log(
    `3. her ${Math.hypot(her.x, her.z).toFixed(0)} m from the middle, the heap set moving at up to ${STIR} m/s, ${childKicked} balls of it kicked, and ${STRAYS_AFTER} s later ${STRAYS} balls put over the wall: ` +
      `${Number.isNaN(homeAt) ? `${pit.ballsAway} still out` : `all home ${homeAt.toFixed(2)} s on`}; in ${SETTLE_FOR} s the deepest a ball went into the floor was ${(sunk * 1000).toFixed(0)} mm ` +
      `(ball ${sunkBall}; ${(SUNK * 1000).toFixed(0)} mm may), the fastest ${fastest.toFixed(1)} m/s (${kickTop.toFixed(1)}, the fastest the kick sent one, may), ${pit.ballsAwake} awake at the end`,
  );
  if (Math.hypot(her.x, her.z) < 30) failures.push(`she stood ${Math.hypot(her.x, her.z).toFixed(1)} m from the middle for part 3, where strays do not go home: nothing was measured`);
  if (!Number.isFinite(homeAt)) failures.push(`${pit.ballsAway} balls put over the wall were still out ${SETTLE_FOR} s later, with her ${AWAY_FROM_PIT} m off`);
  if (sunk > SUNK) failures.push(`a stirred heap, its strays brought home, put ball ${sunkBall} ${(sunk * 1000).toFixed(0)} mm into the floor: the heap was stopped mid-tumble and blew apart`);
  if (fastest > kickTop) failures.push(`a kicked heap, its strays brought home, threw a ball at ${fastest.toFixed(1)} m/s, faster than the kick's ${kickTop.toFixed(1)}`);
}

/** Whether a stray kicked straight out from the pit on bearing `angle` meets nothing solid for {@link STRAY_CLEAR} m, at every height it flies at. */
function flightClear(angle: number): boolean {
  const { R, world: engine } = world.physics;
  const out = new Vector3(Math.sin(angle), 0, Math.cos(angle)); // flat-ok: a direction in the pit's own frame, turned onto the sphere below
  const along = out.clone().applyQuaternion(pitTurn);
  for (let up = 1; up <= STRAY_TOP; up += 0.5) {
    const from = out.clone().multiplyScalar(BALL_PIT_WALL_FOOT_RADIUS + STRAY_OUT).setY(up).applyMatrix4(toWorld);
    if (engine.castShape(from, pitTurn, along, new R.Ball(BALL_RADIUS * 2), 0, STRAY_CLEAR, true)) return false;
  }
  return true;
}

// 4. A single stray on the lawn, kicked where it lies.
{
  // Brought back near the pit first, where strays stay out (part 3 left her 40 m off).
  standAt(0, 0, -(BALL_PIT_WALL_FOOT_RADIUS + STRAY_OUT + STRAY_BEHIND), 0, -1);
  for (let t = 0; t < 3; t += DT) frame();
  const bodies = (pit as unknown as { bodies: { setTranslation(t: { x: number; y: number; z: number }, wake: boolean): void; setLinvel(v: { x: number; y: number; z: number }, wake: boolean): void; setAngvel(v: { x: number; y: number; z: number }, wake: boolean): void }[] }).bodies;
  const laid = lay();
  const stray = laid.reduce((best, p, i) => (p.y > laid[best]!.y ? i : best), 0);
  // On the grass, a ball's radius up, on the side of the pit away from part 1's
  // kick, or the first side round from it with nothing solid where the ball
  // will fly: on park 15 it hit a castle tower 3.5 m up and dropped at 3.50 m.
  const side = Array.from({ length: 16 }, (_, k) => (k / 16) * Math.PI * 2).find(flightClear);
  if (side === undefined) failures.push(`no side of the pit has ${STRAY_CLEAR} m of open air for a kicked stray: part 4 measured a ball hitting something`);
  const [sideX, sideZ] = [Math.sin(side ?? 0), Math.cos(side ?? 0)];
  const strayAt = new Vector3(sideX, 0, sideZ).multiplyScalar(BALL_PIT_WALL_FOOT_RADIUS + STRAY_OUT);
  bodies[stray]!.setTranslation(new Vector3(strayAt.x, BALL_RADIUS + 0.4, strayAt.z).applyMatrix4(toWorld), true);
  bodies[stray]!.setLinvel({ x: 0, y: 0, z: 0 }, true);
  bodies[stray]!.setAngvel({ x: 0, y: 0, z: 0 }, true);
  // Let it drop onto the grass and stop.
  for (let t = 0; t < 2; t += DT) frame();
  const lies = lay()[stray]!;
  standAt(lies.x - sideX * STRAY_BEHIND, lies.y - BALL_RADIUS, lies.z - sideZ * STRAY_BEHIND, sideX, sideZ);
  const her = player.position.clone().applyMatrix4(toLocal);
  const zone = kickZone();
  const actions = zone?.actions?.() ?? [];
  console.log(
    `4. a stray on the lawn (${side === undefined ? 'no side clear' : `${((side * 180) / Math.PI).toFixed(0)}° round`}) ${Math.hypot(lies.x, lies.z).toFixed(2)} m from the middle (${(Math.hypot(lies.x, lies.z) - BALL_PIT_WALL_FOOT_RADIUS).toFixed(2)} m outside the wall's foot), ` +
      `${pit.ballsAway} out of the bowl; her ${Math.hypot(her.x, her.z).toFixed(2)} m from the middle, ${Math.hypot(lies.x - her.x, lies.z - her.z).toFixed(2)} m behind it facing it: ` +
      (zone ? `zone offered, rank ${zone.selectRank ?? 0}, ${actions.length} action(s): ${actions.map((a) => `"${a.label}"`).join(', ')}` : 'no kick offered'),
  );
  if (!zone) failures.push('standing on the lawn behind a stray ball, facing it, the park offers no kick');
  else {
    if (actions.length !== 1 || actions[0]!.label !== 'Kick balls') failures.push(`the stray's kick actions are ${actions.map((a) => `"${a.label}"`).join(', ')}, not one "Kick balls"`);
    if (!((zone.selectRank ?? 0) < 0)) failures.push(`the kick ranks ${zone.selectRank ?? 0}: level with a door, a ride, a stall or a person, it takes the button from them by standing nearest`);
  }
  const kicked = pressAndWatch(zone);
  const after = lay()[stray]!;
  const came = Math.hypot(after.x - lies.x, after.z - lies.z);
  console.log(
    `   pressed: ${kicked.sent} ball(s) kicked, ${kicked.flew} rose ${ROSE} m or more (the stray, exactly, must), it came down ${came.toFixed(2)} m from where it lay ` +
      `(at least ${STRAY_FAR} m must); her right leg swung ${kicked.swing.toFixed(2)} rad forward`,
  );
  if (kicked.sent !== 1) failures.push(`a kick at one stray on the lawn kicked ${kicked.sent} balls, not the one`);
  if (kicked.flew !== 1) failures.push(`a kick at one stray on the lawn sent ${kicked.flew} balls up ${ROSE} m, not the one`);
  if (came < STRAY_FAR) failures.push(`a kicked stray came down ${came.toFixed(2)} m from where it lay, under ${STRAY_FAR} m`);
  if (kicked.swing < 0.5) failures.push(`her leg swung ${kicked.swing.toFixed(2)} rad forward kicking a stray: she did not kick`);
}

// 5. A ball under the low end of the slide comes out; 6. the last one out is the secret.
{
  type Vec = { x: number; y: number; z: number };
  const inner = pit as unknown as {
    bodies: { setTranslation(t: Vec, wake: boolean): void; setLinvel(v: Vec, wake: boolean): void }[];
    roomOver(x: number, z: number): number;
  };
  const still = { x: 0, y: 0, z: 0 };
  const put = (i: number, x: number, y: number, z: number): void => {
    inner.bodies[i]!.setTranslation(new Vector3(x, y, z).applyMatrix4(toWorld), true);
    inner.bodies[i]!.setLinvel(still, true);
  };
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds; t += DT) frame();
  };
  const onLawn = (i: number): void => {
    const [round, out] = [i * 2.39996, BALL_PIT_WALL_FOOT_RADIUS + 2 + 9 * Math.sqrt(i / BALL_PIT_COUNT)];
    put(i, Math.sin(round) * out, 0.6, Math.cos(round) * out);
  };
  const emptied = (): number => gameStore.get().collection[BALL_PIT_SECRET]?.count ?? 0;
  const deed = (): void => (world.building as unknown as { kickBalls(): void }).kickBalls();

  // A pit nobody has filled, and one full and left alone.
  const unfilled = new BallPit();
  let said = 0;
  unfilled.onEmptied = () => (said += 1);
  (unfilled as unknown as { sheKicked: boolean }).sheKicked = true;
  for (let t = 0; t < 3; t += DT) unfilled.update(DT);
  if (said > 0) failures.push('a pit with no balls in the world yet counted as emptied');

  // As far in as a ball can be squeezed: a place with less room over it than one, and one with room beside it.
  standAt(0, 0, -(BALL_PIT_WALL_FOOT_RADIUS + 1), 0, -1);
  for (let i = 0; i < BALL_PIT_COUNT; i += 1) onLawn(i);
  run(2);
  const squeezed: [number, number][] = [];
  for (let x = -7; x <= 7; x += 0.2) for (let z = -7; z <= 7; z += 0.2) if (Math.hypot(x, z) < 7 && inner.roomOver(x, z) < BALL_RADIUS * 2 && inner.roomOver(x, z) > BALL_RADIUS * 2 - 0.12) squeezed.push([x, z]);
  let stuck = 0;
  let most = 0;
  const tried = squeezed.filter((_, k) => k % Math.ceil(squeezed.length / 8) === 0);
  for (const [x, z] of tried) {
    put(0, x, floorY + BALL_RADIUS - 0.05, z);
    run(0.3);
    let presses = 0;
    while (presses < 6) {
      const at = lay()[0]!;
      if (inner.roomOver(at.x, at.z) > BALL_RADIUS * 2 + 0.05 || Math.hypot(at.x, at.z) > 7) break;
      // Every kick a kick further in, to where there is least room.
      const ways = Array.from({ length: 16 }, (_, k) => new Vector3(Math.sin((k / 8) * Math.PI), 0, Math.cos((k / 8) * Math.PI))); // flat-ok: directions in the pit's own frame
      const room = (way: Vector3): number => inner.roomOver(at.x + way.x * 0.3, at.z + way.z * 0.3);
      const way = ways.reduce((best, one) => (room(one) < room(best) ? one : best));
      const feet = new Vector3(at.x - way.x * 1.2, floorY, at.z - way.z * 1.2).applyMatrix4(toWorld);
      pit.kick(feet, way.clone().applyQuaternion(pitTurn));
      presses += 1;
      run(0.8);
    }
    most = Math.max(most, presses);
    if (presses >= 6) stuck += 1;
    onLawn(0);
  }
  run(2);
  console.log(`5. squeezed under the slide in ${tried.length} places of ${squeezed.length}${squeezed.length === 0 ? ' (this park has none: nothing asked)' : ''}: ${stuck} still there after 6 kicks, the rest out in ${most} at most`);
  if (stuck > 0) failures.push(`${stuck} of ${tried.length} balls under the slide could not be kicked out from there: the pit can never be emptied`);

  if (emptied() > 0) failures.push('the pit was empty, and not one kick of it was hers, and it counted');
  put(1, 3, floorY + BALL_RADIUS, 0);
  run(0.5);
  standAt(1.8, floorY, 0, 1, 0);
  const leaving = pit.kick;
  pit.kick = (feet, forward, hers) => {
    const n = leaving.call(pit, feet, forward, hers);
    put(1, 3, floorY + BALL_RADIUS, 0);
    return n;
  };
  deed();
  pit.kick = leaving;
  run(3);
  const one = { away: pit.ballsAway, found: emptied() };
  // Up over the pit, on its way down: in it still.
  put(1, 3, 6, 0);
  let flying = 0;
  for (let t = 0; t < 1.05; t += DT) {
    frame();
    if (lay()[1]!.y > 0.5) flying += DT; // flat-ok: in its own frame
  }
  const air = emptied();
  onLawn(1);
  run(3);
  console.log(`6. one ball left (${one.away} out): found ${one.found} times; that one in the air over the pit for ${flying.toFixed(1)} s: ${air}; none left: ${emptied()}`);
  if (one.away !== BALL_PIT_COUNT - 1) failures.push(`part 6 wanted one ball left in the pit and had ${BALL_PIT_COUNT - one.away}`);
  if (one.found !== 0) failures.push('one ball was left in the pit, and it counted as emptied');
  if (air !== 0) failures.push('the last ball was in the air over the pit, and it counted as emptied');
  if (emptied() !== 1) failures.push(`she kicked and no ball was left, and the secret was found ${emptied()} times`);
  run(20);
  console.log(`   ${pit.ballsAwake} of ${BALL_PIT_COUNT} on the lawn still awake 20 s later, the furthest ${Math.max(...lay().map((p) => Math.hypot(p.x, p.z))).toFixed(0)} m from the middle`);
  if (pit.ballsAwake > BALL_PIT_COUNT / 3) failures.push(`${pit.ballsAwake} balls on the lawn never lie still`);
}

if (failures.length > 0) {
  for (const f of failures) console.log(`FAIL ${f}`);
  process.exit(1);
}
console.log('ok');
