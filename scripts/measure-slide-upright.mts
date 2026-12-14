/**
 * **Does every trackside picture on the ginormous slide keep the park the
 * right way up?** Per checked-in park, the worst tilt and the worst roll rate
 * of the trackside camera the game actually stands, frame by frame.
 *
 * ```
 * pnpm run measure:slide-upright            # all sixteen checked-in parks
 * LGP_SEEDS=2,5 pnpm run measure:slide-upright
 * ```
 *
 * Jim, riding park 2: *"why does the camera go on its side at the end of that
 * run?"* This is the measurement that answers it, for every park at once,
 * without a browser: the slide's route is read straight out of `parks/N.json`,
 * the chute is built by the game's own recipe (`ginormousSlideRide`) and stood
 * on the legs the park file names, the shots are planned by the game's own
 * `planSlideShots`, and the game's own
 * `SlideShotDirector` aims the camera every frame of a 60 Hz ride at
 * `GIANT_SLIDE_SPEED` — so what is measured is the camera, not the rule that
 * placed it.
 *
 * Two numbers per trackside beat, both read off the camera's own matrix:
 *
 * - **tilt** — how far the planet's up at the eye (`world/terrain.ts`'s
 *   `upAt`; the ground curves, so world `y` is the wrong up) stands from the
 *   top of the picture, in degrees: 0 upright, 90 on its side, 180 upside down.
 * - **roll** — how fast the picture turns about its own centre, degrees a
 *   second: the twist about the lens axis of the turn from one frame to the
 *   next, the same quantity `check:slide-rider` gates per frame.
 *
 * Her aim is approximated as the director's caller computes it: halfway from
 * her feet (on the chute's floor line) to her head, lying back up the chute.
 * `check:slide-rider` rides the real body on its own seed.
 */
import { Vector3 } from 'three';
import { readFileSync } from 'node:fs';
import { ginormousSlideRide } from '../src/world/building/SlideRide.ts';
import { drawSlideSupports, type SlideLeg } from '../src/world/slide/supports.ts';
import { planSlideShots, SlideShotDirector } from '../src/world/slide/cameras.ts';
import { GIANT_SLIDE_SPEED } from '../src/world/slide/planned.ts';
import { upAt } from '../src/world/terrain.ts';
import { BUILDING_CENTRE_NUDGE } from '../src/core/constants.ts';
import { SUPPORTED_PARK_SEEDS, PREBUILT_PARKS_OUT } from '../src/world/prebuilt/parkFileName.ts';

const FPS = 60;
/** Her length, feet to head, lying in the chute — only what her middle is aimed by. */
const BODY = 0.9;
const RISE = (26 * Math.PI) / 180;

const requested = (process.env['LGP_SEEDS'] ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)
  .map(Number);
const seeds = requested.length > 0 ? requested : [...SUPPORTED_PARK_SEEDS];

interface BeatReading {
  beat: number;
  tilt: number;
  roll: number;
  steepest: number;
  frames: number;
}

const rows: { seed: number; beats: BeatReading[] }[] = [];
for (const seed of seeds) {
  const file = JSON.parse(readFileSync(`${PREBUILT_PARKS_OUT}/${seed}.json`, 'utf8')) as {
    features: {
      slide: { points: number[] };
      layout: { entries: { id: string; x: number; z: number }[] };
      built: { slideLegs: SlideLeg[] };
    };
  };
  const flat = file.features.slide.points;
  const points: Vector3[] = [];
  for (let i = 0; i + 2 < flat.length; i += 3) points.push(new Vector3(flat[i]!, flat[i + 1]!, flat[i + 2]!));
  const anchor = file.features.layout.entries.find((entry) => entry.id === 'building');
  if (!anchor) throw new Error(`park ${seed}: no building in the layout`);
  const length = Math.hypot(anchor.x, anchor.z) || 1;
  const castle = {
    x: anchor.x - (anchor.x / length) * BUILDING_CENTRE_NUDGE,
    z: anchor.z - (anchor.z / length) * BUILDING_CENTRE_NUDGE,
  };
  const slide = ginormousSlideRide(points);
  // Its legs, from the park file, in the cameras' way as they are in the game.
  const legs = drawSlideSupports(file.features.built.slideLegs);
  legs.updateMatrixWorld(true);
  const director = new SlideShotDirector(planSlideShots(slide, castle, [slide.group, legs], GIANT_SLIDE_SPEED));

  const beats: BeatReading[] = [];
  const frameCount = Math.ceil((slide.length / GIANT_SLIDE_SPEED) * FPS);
  const feet = new Vector3();
  const head = new Vector3();
  const up = new Vector3();
  const right = new Vector3();
  const screenUp = new Vector3();
  const forward = new Vector3();
  let previous: { beat: number; q: import('three').Quaternion } | null = null;
  for (let frame = 0; frame <= frameCount; frame += 1) {
    const t = Math.min(1, frame / frameCount);
    const chute = slide.frameAt(t);
    feet.copy(chute.position);
    head
      .copy(chute.up)
      .multiplyScalar(Math.sin(RISE))
      .addScaledVector(chute.tangent, -Math.cos(RISE))
      .multiplyScalar(BODY)
      .add(feet);
    const shot = director.update(t, feet, head, 1 / FPS);
    const beat = director.shots.indexOf(shot);
    if (shot.kind !== 'trackside') {
      previous = null;
      continue;
    }
    const camera = director.camera;
    camera.updateMatrixWorld(true);
    const m = camera.matrixWorld;
    right.setFromMatrixColumn(m, 0).normalize();
    screenUp.setFromMatrixColumn(m, 1).normalize();
    forward.setFromMatrixColumn(m, 2).normalize().negate();
    upAt(camera.position.x, camera.position.y, camera.position.z, up);
    const tilt = Math.abs((Math.atan2(up.dot(right), up.dot(screenUp)) * 180) / Math.PI);
    const steepest = (Math.acos(Math.max(-1, Math.min(1, -forward.dot(up)))) * 180) / Math.PI;
    let reading = beats.find((b) => b.beat === beat);
    if (!reading) {
      reading = { beat, tilt: 0, roll: 0, steepest: 180, frames: 0 };
      beats.push(reading);
    }
    reading.frames += 1;
    reading.tilt = Math.max(reading.tilt, tilt);
    reading.steepest = Math.min(reading.steepest, steepest);
    if (previous && previous.beat === beat) {
      const delta = previous.q.clone().invert().multiply(camera.quaternion);
      let roll = Math.abs(2 * Math.atan2(delta.z, delta.w));
      if (roll > Math.PI) roll = 2 * Math.PI - roll;
      reading.roll = Math.max(reading.roll, (roll * 180 * FPS) / Math.PI);
    }
    previous = { beat, q: camera.quaternion.clone() };
  }
  rows.push({ seed, beats });
  const worstTilt = Math.max(...beats.map((b) => b.tilt));
  const worstRoll = Math.max(...beats.map((b) => b.roll));
  process.stdout.write(
    `park ${String(seed).padStart(2)}: worst tilt ${worstTilt.toFixed(1).padStart(5)}°, worst roll ` +
      `${worstRoll.toFixed(1).padStart(5)}°/s  | ` +
      beats
        .map(
          (b) =>
            `beat ${b.beat}: tilt ${b.tilt.toFixed(1)}° roll ${b.roll.toFixed(1)}°/s ` +
            `nadir ${b.steepest.toFixed(1)}°`,
        )
        .join('; ') +
      '\n',
  );
  slide.group.traverse((object) => {
    (object as { geometry?: { dispose(): void } }).geometry?.dispose();
  });
}
const allTilt = Math.max(...rows.flatMap((r) => r.beats.map((b) => b.tilt)));
const allRoll = Math.max(...rows.flatMap((r) => r.beats.map((b) => b.roll)));
process.stdout.write(
  `measure:slide-upright: ${rows.length} park(s); worst tilt ${allTilt.toFixed(1)}°, worst roll ${allRoll.toFixed(1)}°/s ` +
    '(trackside only; nadir = the least angle any frame\'s sight line made with straight down)\n',
);
