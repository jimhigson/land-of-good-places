/**
 * **The train is solid as drawn, wherever it is** (#891; Jim, 19 Oct 2026:
 * *"also solid trains"*). Each car is one moving solid made from its own
 * drawing and posed by its own matrix at every step.
 *
 * 1. **Walking and jumping at it**, the train standing at its first station:
 *    from just clear of each car's side, at its front, middle and back, on
 *    both sides, she walks straight across it, once walking and once jumping
 *    whenever she lands. Her body (2 cm slimmer) must never be inside a car;
 *    she may end up on one (step up into an open carriage, jump onto it: it
 *    waits for anybody on it, `wayAhead`), and somewhere she must.
 * 2. **Following it**: the train run for 30 s with nobody about, stepping the
 *    physics after it as `Game.tick` does: where each car's solid is against
 *    where the car is drawn.
 *
 * Control (`--control`): the cars' solids made sensors — still there to be
 * measured, no longer in her way — so walks must go into the cars and none
 * may end on one; and section 2 skips the step that poses them, so they must
 * be left behind.
 *
 * Seed 5 (the harness's default park).
 */
import '../headless-canvas.mjs';
import { Box3, Mesh, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { JUMP_SPEED, PLAYER_MAX_SPEED, PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { terrainHeight } from '../../src/world/terrain.ts';
import type { TrainCar } from '../../src/world/train/trainModel.ts';

const CONTROL = process.argv.includes('--control');
const VERBOSE = process.argv.includes('--verbose');
const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
physics.flush();
const isTrain = (what: string | undefined) => what === 'train engine' || what === 'train carriage';
physics.world.forEachCollider((c) => {
  const what = physics.infoOf(c)?.what ?? '';
  if (/^(child|companion): /.test(what)) c.setEnabled(false);
  if (CONTROL && isTrain(what)) c.setSensor(true);
});
physics.step();

// Both trains' cars (Jim, 19 Dec 2026: two trains on the line), the red one's first.
const train = {
  cars: park.world.train.trains.flatMap((one): TrainCar[] => one.cars),
  locomotives: new Set<TrainCar>(park.world.train.trains.map((one) => one.locomotive)),
  update: (context: unknown) => park.world.train.update(context as never),
};
const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'her');
const DT = 1 / 60;
const own = (body as unknown as { collider: { translation(): Vector3; rotation(): { x: number; y: number; z: number; w: number }; shape: { halfHeight: number; radius: number } } }).collider;
const slim = new physics.R.Capsule(own.shape.halfHeight, own.shape.radius - 0.02);
/** Is her body, 2 cm slimmer, inside any car? Sensors too: the control's cars are still there to be found. */
function insideTrain(): boolean {
  let inside = false;
  physics.world.intersectionsWithShape(own.translation(), own.rotation(), slim, (c) => {
    if (isTrain(physics.infoOf(c)?.what)) inside = true;
    return !inside;
  });
  return inside;
}

/** A car's drawn extent in its own frame. */
function extentOf(car: TrainCar): Box3 {
  const box = new Box3();
  car.root.updateWorldMatrix(true, true);
  const toCar = car.root.matrixWorld.clone().invert();
  car.root.traverse((o) => {
    if (!(o as Mesh).isMesh) return;
    const mesh = o as Mesh;
    mesh.geometry.computeBoundingBox();
    // Straight into the car's frame, in one go: through the world first, a turned box grows twice.
    box.union(mesh.geometry.boundingBox!.clone().applyMatrix4(toCar.clone().multiply(mesh.matrixWorld)));
  });
  return box;
}

let failed = 0;
let tries = 0, intoCar = 0, onTrain = 0, noStart = 0;
const notes: string[] = [];
for (const [index, car] of train.cars.entries()) {
  const name = train.locomotives.has(car) ? `engine (car ${index})` : `carriage (car ${index})`;
  const e = extentOf(car);
  const halfW = Math.max(-e.min.x, e.max.x);
  for (const along of [e.min.z + 0.5, (e.min.z + e.max.z) / 2, e.max.z - 0.5]) {
    for (const side of [-1, 1]) {
      for (const jump of [false, true]) {
        const from = car.root.localToWorld(new Vector3(side * (halfW + PLAYER_RADIUS + 0.1), 0, along));
        const to = car.root.localToWorld(new Vector3(-side * (halfW + PLAYER_RADIUS + 1), 0, along));
        const spot = body.standingSpot(from.x, Math.max(from.y, terrainHeight(from.x, from.z)), from.z, 0.5);
        if (!spot) {
          noStart += 1;
          if (VERBOSE) {
            const local = car.root.worldToLocal(from.clone());
            const wide = body.standingSpot(from.x, Math.max(from.y, terrainHeight(from.x, from.z)), from.z, 1.5);
            console.log(`  ${name} ${along.toFixed(2)} ${side > 0 ? '+x' : '-x'} ${jump ? 'jump' : 'walk'}: nowhere to start at local (${local.x.toFixed(2)}, ${local.y.toFixed(2)}, ${local.z.toFixed(2)}); within 1.5 m: ${wide ? car.root.worldToLocal(new Vector3(wide.x, wide.y, wide.z)).toArray().map((v) => v.toFixed(2)).join(', ') : 'none'}; she is at ${car.root.worldToLocal(body.feet.clone()).toArray().map((v) => v.toFixed(2)).join(', ')}`);
          }
          continue;
        }
        body.place(spot.x, spot.y, spot.z);
        let inside = false;
        const touched = new Set<string>();
        for (let t = 0; t < 3; t += DT) {
          const dx = to.x - body.feet.x, dz = to.z - body.feet.z;
          const d = Math.hypot(dx, dz) || 1;
          body.velocity.set((dx / d) * PLAYER_MAX_SPEED, 0, (dz / d) * PLAYER_MAX_SPEED);
          if (jump && body.grounded) body.vUp = JUMP_SPEED;
          body.move(DT);
          physics.step();
          if (insideTrain()) inside = true;
          if (VERBOSE) {
            const k = (body as unknown as { controller: { numComputedCollisions(): number; computedCollision(i: number): { collider: unknown } | null } }).controller;
            for (let i = 0; i < k.numComputedCollisions(); i += 1) touched.add(physics.infoOf(k.computedCollision(i)!.collider as never)?.what ?? '?');
          }
        }
        // Stood still at the end: what holds her up.
        for (let t = 0; t < 1; t += DT) { body.velocity.set(0, 0, 0); body.move(DT); physics.step(); }
        const standingOn = body.ground ? physics.infoOf(body.ground)?.what : undefined;
        if (VERBOSE) {
          const local = car.root.worldToLocal(body.feet.clone());
          // flat-ok: the car's height in its own frame (`extentOf`), reported, not measured against
          console.log(`  ${name} ${along.toFixed(2)} ${side > 0 ? '+x' : '-x'} ${jump ? 'jump' : 'walk'}: ended at local (${local.x.toFixed(2)}, ${local.y.toFixed(2)}, ${local.z.toFixed(2)}) on ${standingOn ?? 'nothing'}${inside ? ', INSIDE A CAR on the way' : ''}; touched ${[...touched].filter((w) => w !== 'ground').join(', ') || 'nothing'}; car ${halfW.toFixed(2)} m half-wide, ${e.max.y.toFixed(2)} m tall`);
        }
        tries += 1;
        if (isTrain(standingOn)) onTrain += 1;
        if (inside) {
          intoCar += 1;
          if (!CONTROL && notes.length < 6) notes.push(`  ${name}, ${along.toFixed(2)} m along, from the ${side > 0 ? '+x' : '-x'} side, ${jump ? 'jumping' : 'walking'}: inside it`);
        }
      }
    }
  }
}
console.log(`1. walking and jumping across the standing train: ${tries} tries, ${intoCar} got inside a car, ${onTrain} ended stood on it${noStart ? ` (${noStart} with nowhere to start)` : ''}`);
for (const n of notes) console.log(n);
if (CONTROL ? intoCar < tries / 2 || onTrain > 0 : intoCar > 0 || onTrain === 0) failed += 1;

// 2. Following it. Out of the way first: she is not what is measured.
body.setEnabled(false);
const movers = new Map<TrainCar, { translation(): { x: number; y: number; z: number } }>();
physics.world.forEachCollider((c) => {
  if (!isTrain(physics.infoOf(c)?.what)) return;
  const mover = physics.moverOf(c);
  const car = train.cars.find((k) => k.root === mover?.object);
  if (mover && car) movers.set(car, mover.body);
});
const start = park.world.train.trains[0]!.locomotive.root.getWorldPosition(new Vector3());
const far = new Vector3(1e4, 0, 1e4);
let worst = 0, travelled = 0;
const was = start.clone();
for (let t = 0, elapsed = 0; t < 30; t += DT, elapsed += DT) {
  quietly(() => train.update({ dt: DT, elapsed, frame: Math.round(elapsed / DT), playerPosition: far }));
  // The control steps the engine without posing what moves.
  if (CONTROL) physics.stepWorld();
  else physics.step();
  for (const [car, moving] of movers) {
    const drawn = car.root.getWorldPosition(new Vector3());
    const p = moving.translation();
    // flat-ok: a full 3-D distance between two points, no height in it
    worst = Math.max(worst, Math.hypot(p.x - drawn.x, p.y - drawn.y, p.z - drawn.z));
  }
  const now = park.world.train.trains[0]!.locomotive.root.getWorldPosition(new Vector3());
  travelled += now.distanceTo(was);
  was.copy(now);
}
console.log(`2. following it: the train ran ${travelled.toFixed(1)} m in 30 s; ${movers.size} of ${train.cars.length} cars have a solid, the furthest ${(worst * 1000).toFixed(3)} mm from where its car is drawn`);
if (travelled < 10) { console.log('  (the train did not run: nothing was measured)'); failed += 1; }
if (movers.size !== train.cars.length || (CONTROL ? worst < 1 : worst > 1e-4)) failed += 1;

console.log(CONTROL ? `\nCONTROL (the cars' solids taken away): ${failed} section(s) did not see the train missing` : `\n${failed} section(s) failing`);
if (failed > 0) process.exitCode = 1;
