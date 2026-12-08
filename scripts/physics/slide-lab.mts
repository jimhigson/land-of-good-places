/**
 * **The ginormous slide, slid** (#891): a child let go at the top of the
 * chute, as the game lets her go (`slide/SlideBody.ts`: the planet's pull, the
 * chute's rub, the air, and her own push when she is slow), in the chute as
 * drawn and made solid (`SlideRide.solidParts`, seams smoothed). One park per
 * run: `LGP_SEED=n`.
 *
 * Prints one line: how long she took, her top speed and her slowest after the
 * first second, how far up the trough's wall she rode against its lip, and —
 * the question — **whether she came off**, or stalled. `--verbose` adds her
 * speed every tenth of the way. Exit 1 if she came off or stalled.
 *
 * Tuning to try: `--push=`, `--push-below=`, `--friction=`, `--air=`.
 * `--control=no-chute` takes the chute away: she must come off at once, or this
 * cannot see her come off.
 */
import '../headless-canvas.mjs';
import { Vector3 } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { SlideBody, SLIDE_TUNING, SLIDE_RIDER_RADIUS, type SlideTuning } from '../../src/world/slide/SlideBody.ts';
import { CHUTE_ENVELOPE, type SlideRide } from '../../src/world/building/SlideRide.ts';
import { GIANT_SLIDE_SPEED } from '../../src/world/slide/planned.ts';

function arg(name: string): number | undefined {
  const found = process.argv.find((a) => a.startsWith(`--${name}=`));
  return found ? Number(found.slice(name.length + 3)) : undefined;
}
const CONTROL = process.argv.find((a) => a.startsWith('--control='))?.slice(10);
const VERBOSE = process.argv.includes('--verbose');
const seed = process.env['LGP_SEED'] ?? '(canonical)';

const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
const slide = (park.world.building as unknown as { ginormousSlide: SlideRide }).ginormousSlide;

if (CONTROL !== 'no-chute') {
  const already = new Set<string>();
  physics.world.forEachCollider((c) => {
    already.add(physics.infoOf(c)?.what ?? '');
  });
  if (!already.has('the ginormous slide')) physics.solid(slide.solidParts, 'smooth', 'the ginormous slide');
} else {
  physics.world.forEachCollider((c) => {
    if (physics.infoOf(c)?.what === 'the ginormous slide') c.setEnabled(false);
  });
}
physics.flush();

const tuning: SlideTuning = {
  push: arg('push') ?? SLIDE_TUNING.push,
  pushBelow: arg('push-below') ?? SLIDE_TUNING.pushBelow,
  friction: arg('friction') ?? SLIDE_TUNING.friction,
  air: arg('air') ?? SLIDE_TUNING.air,
};
const rider = new SlideBody(physics, slide, tuning);

const top = slide.pointAt(0, new Vector3());
const bottom = slide.pointAt(1, new Vector3());

const dt = 1 / 120;
rider.board(0.004, 0);
let time = 0;
let maxSpeed = 0;
let slowest = Infinity;
let slowestAt = 0;
let wall = -Infinity;
let wallAt = 0;
let stalled = 0;
let outcome = '';
let ok = true;
const marks: string[] = [];
let nextMark = 0.1;
for (; time < 120; time += dt) {
  rider.drive(dt);
  physics.step(dt);
  rider.follow();
  const { t, speed, across, lift } = rider;
  maxSpeed = Math.max(maxSpeed, speed);
  if (time > 1 && t < 0.99 && speed < slowest) {
    slowest = speed;
    slowestAt = t;
  }
  // How high the top of her body rode, on the part of the trough that is wall.
  if (t < 0.995 && Math.abs(across) > 0.3 && lift + SLIDE_RIDER_RADIUS > wall) {
    wall = lift + SLIDE_RIDER_RADIUS;
    wallAt = t;
  }
  if (t >= nextMark) {
    marks.push(`${Math.round(nextMark * 100)}% ${speed.toFixed(1)} m/s @${time.toFixed(1)}s across ${across.toFixed(2)}`);
    nextMark += 0.1;
  }
  if (speed < 0.3) stalled += dt;
  else stalled = 0;
  if (t < 0.995 && (Math.abs(across) > CHUTE_ENVELOPE.halfWidth || lift > CHUTE_ENVELOPE.above + 0.3 || lift < -CHUTE_ENVELOPE.below - 0.5)) {
    outcome = `CAME OFF at ${(t * 100).toFixed(1)}% (across ${across.toFixed(2)}, up ${lift.toFixed(2)}) at ${speed.toFixed(1)} m/s`;
    ok = false;
    break;
  }
  if (stalled > 1.5) {
    const touching = new Set<string>();
    const at = rider.position(new Vector3());
    physics.world.intersectionsWithShape(at, { x: 0, y: 0, z: 0, w: 1 }, new physics.R.Ball(SLIDE_RIDER_RADIUS + 0.05), (c) => {
      const what = physics.infoOf(c)?.what ?? '?';
      if (what !== 'a child on the slide') touching.add(`${physics.infoOf(c)?.owner ?? '?'}: ${what}`);
      return true;
    });
    outcome = `STALLED at ${(t * 100).toFixed(1)}% (across ${across.toFixed(2)}, up ${lift.toFixed(2)}; at ${at.toArray().map((n) => n.toFixed(1)).join(', ')}), touching ${[...touching].join(', ')}`;
    ok = false;
    break;
  }
  if (t >= 0.999) {
    outcome = `out of the mouth at ${time.toFixed(1)} s`;
    break;
  }
}
if (!outcome) {
  outcome = `STILL IN THE CHUTE after ${time.toFixed(0)} s at ${(rider.t * 100).toFixed(1)}%`;
  ok = false;
}
rider.leave();

console.log(
  `park ${seed}: ${slide.length.toFixed(1)} m, ${top.y.toFixed(1)} → ${bottom.y.toFixed(1)} m (scripted ${(slide.length / GIANT_SLIDE_SPEED).toFixed(1)} s); ${outcome}; top speed ${maxSpeed.toFixed(1)} m/s; slowest ${slowest.toFixed(1)} m/s at ${(slowestAt * 100).toFixed(0)}%; rode ${wall.toFixed(2)} m up the wall (lip ${CHUTE_ENVELOPE.above}) at ${(wallAt * 100).toFixed(0)}%`,
);
if (VERBOSE) console.log(`   ${marks.join(' | ')}`);
if (CONTROL === 'no-chute') {
  console.log(ok ? 'CONTROL FAILED: with no chute she stayed on' : 'control: with no chute she came off, as she must');
  process.exitCode = ok ? 1 : 0;
} else {
  process.exitCode = ok ? 0 : 1;
}
