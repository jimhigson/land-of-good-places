import { Raycaster, type Vector3 } from 'three';
import { CHUTE_ENVELOPE, ginormousSlideRide } from '../../../src/world/building/SlideRide';
import { BUILDING_CENTRE_X, BUILDING_CENTRE_Z } from '../../../src/world/building/layout';
import {
  planSlideShots,
  readTracksideEye,
  readTracksidePicture,
  TRACKSIDE_BODY_FLOOR,
  TRACKSIDE_NADIR_GUARD,
  TRACKSIDE_ROLL_CEILING,
  TRACKSIDE_TILT_CEILING,
} from '../../../src/world/slide/cameras';
import { GIANT_SLIDE_SPEED } from '../../../src/world/slide/planned';
import { terrainHeight } from '../../../src/world/terrain';

/**
 * **Can this chute's own trackside cameras see her ride down it?** A
 * description of the first beats that cannot, or null.
 *
 * The park's trackside clause (`theSlideTracksideCamerasCanSeeTheRide`) asks
 * this of the built park — after a solve and a four-minute build. Most of the
 * time it refuses a slide there, nothing but the chute was ever in the way:
 * the eye search (`placeTracksideEye`) found no placement clear of the trough
 * for a beat and stood its best-ranked one anyway, for the clause to refuse.
 * Build H's seed 6 restart 1 lost beat 3 behind the chute for 21 of 89 frames,
 * and restart 3 beat 5 for 22 of 78 — the castle hid her on neither.
 *
 * So the slide's search asks it first, of the chute alone, and goes on to its
 * next decision when the answer is no — what every generator here does on a
 * collision. It stands the cameras exactly as `Building` will (the same
 * {@link planSlideShots}, on the same chute from {@link ginormousSlideRide},
 * from the same castle centre) and reads each eye with the clause's own
 * {@link readTracksideEye} and thresholds. What it leaves out is only what
 * does not exist yet: the castle as an occluder. So everything this refuses,
 * the clause refuses too; the clause stays the judge of the rest.
 *
 * About a second per chute that passes everything else, against a park build.
 *
 * Since 14 December 2026 it also asks whether each trackside **picture** stays
 * the right way up ({@link tracksidePictureFault}): an eye the search could only
 * stand by leaning the park past `TRACKSIDE_TILT_CEILING`, or whose picture
 * would spin, is a chute its own cameras cannot film either.
 */
export function slideCamerasComplaint(points: readonly Vector3[]): string | null {
  const slide = ginormousSlideRide(points);
  const shots = planSlideShots(slide, { x: BUILDING_CENTRE_X, z: BUILDING_CENTRE_Z }, slide.group, GIANT_SLIDE_SPEED);
  const sight = new Raycaster();
  const faults: string[] = [];
  for (const [beat, shot] of shots.entries()) {
    if (shot.kind !== 'trackside' || !shot.eye) continue;
    const reading = readTracksideEye(sight, shot.eye, slide, shot.from, shot.to, GIANT_SLIDE_SPEED, slide.group);
    if (reading.hidden > 0) {
      faults.push(`beat ${beat} loses her behind the chute for ${reading.hidden} of ${reading.moments} frames`);
    }
    // flat-ok: the solve's own judge; the checked-in parks were solved against this reading, and inside the walkable boundary it over-reads by at most 4%
    const air = shot.eye.y - terrainHeight(shot.eye.x, shot.eye.z);
    if (air < CHUTE_ENVELOPE.halfWidth) {
      faults.push(`beat ${beat}'s camera is ${air.toFixed(2)} m over the ground, in the hillside`);
    }
    if (!(reading.share >= TRACKSIDE_BODY_FLOOR)) {
      faults.push(
        `beat ${beat} shows her at ${(reading.share * 100).toFixed(2)}% of the frame at worst ` +
          `against ${(TRACKSIDE_BODY_FLOOR * 100).toFixed(2)}%`,
      );
    }
    // **And the picture is the right way up, and does not spin** — the same
    // reading, and the same ceilings, as the park's trackside clause.
    const fault = tracksidePictureFault(readTracksidePicture(shot, slide, GIANT_SLIDE_SPEED));
    if (fault !== null) faults.push(`beat ${beat}'s picture ${fault}`);
  }
  slide.group.traverse((object) => {
    const mesh = object as { geometry?: { dispose(): void } };
    mesh.geometry?.dispose();
  });
  return faults.length === 0 ? null : `cannot be filmed by its own trackside cameras: ${faults.join('; ')}`;
}

/**
 * **What is wrong with a trackside picture, or null** — the one statement of
 * the ceilings a picture is held to, asked by this judge and by the park's
 * trackside clause (`test/procgen/invariants.ts`), so the two cannot disagree.
 * Degrees in the words, because a person reads them.
 */
export function tracksidePictureFault(picture: {
  readonly tilt: number;
  readonly roll: number;
  readonly steepest: number;
  readonly frames: number;
}): string | null {
  const degrees = (radians: number): string => ((radians * 180) / Math.PI).toFixed(1);
  if (picture.frames === 0) return 'was never read, so its uprightness proves nothing';
  const faults: string[] = [];
  if (!(picture.tilt <= TRACKSIDE_TILT_CEILING + 1e-9)) {
    faults.push(`leans ${degrees(picture.tilt)}° off upright against ${degrees(TRACKSIDE_TILT_CEILING)}° allowed`);
  }
  if (!(picture.roll <= TRACKSIDE_ROLL_CEILING + 1e-9)) {
    faults.push(`turns about its own centre at ${degrees(picture.roll)}°/s against ${degrees(TRACKSIDE_ROLL_CEILING)}°/s allowed`);
  }
  if (!(picture.steepest >= TRACKSIDE_NADIR_GUARD - 1e-9)) {
    faults.push(`looks ${degrees(picture.steepest)}° off straight down at her against ${degrees(TRACKSIDE_NADIR_GUARD)}° allowed`);
  }
  return faults.length === 0 ? null : faults.join(', and ');
}
