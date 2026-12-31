import { modelPart } from '../../core/modelFile';
import { BufferGeometry, Group, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PALETTE } from '../../core/palette';
import { markSolid } from '../../world/building/solidMarks';
import { stepsForward, stepsPoint, type SlideStepsPlace } from '../../world/slide/steps';
import {
  STEPS_MODEL_RISE,
  STEPS_PLATFORM_LENGTH,
  STEPS_PLATFORM_THICK,
  STEPS_POLE_ACROSS,
  STEPS_STRINGER_DEPTH,
  STEPS_STRINGER_THICK,
  STEPS_HALF_WIDTH,
  STEPS_TREAD_RISE,
  STEPS_TREAD_THICK,
} from '../../world/slide/stepsSize';
import slideStepsUrl from '../assets/slideSteps.glb?later&url';
import { readGlbParts, type GlbPart } from '../style/glb';
import { solid, toonMaterial } from '../style/materials';
import { boarded, BOARDS_X, planked } from '../style/planks';

/**
 * **The steps up to the top of the ginormous slide**, stood on a roof at
 * `place`: the Sculta kit (`art/sculta/slide_steps.sculta`,
 * `pnpm run sculpt:slide-steps`) made as high as this park's slide needs.
 * Drawn in the roof's own metres, its floor at y 0.
 *
 * The same builder stands them on the castle in the park and in the roof
 * garden, so the two are one flight. Solid as drawn, but the flight itself: its
 * treads and stringers are shrink-wrapped, and the hull's top is the smooth
 * slope along the stringers from the floor to the platform. Jim's rule for
 * every staircase is steps to look at and a slope to walk on.
 */
let parts: Map<string, GlbPart> | null = null;

/**
 * The kit's bytes: a chunk of their own, fetched with the game by `main.ts`'s
 * `loadGame()` (`check:boot-chunk`'s budget), as the picnic area's are.
 */
export const SLIDE_STEPS_GLB = modelPart("the slide's steps", slideStepsUrl);

function stepsParts(): Map<string, GlbPart> {
  if (parts) return parts;
  const glb = SLIDE_STEPS_GLB.loaded;
  if (!glb) {
    throw new Error(
      `slideSteps: ${SLIDE_STEPS_GLB.name} have not loaded. main.ts's loadGame() fetches them with the game, and a Node ` +
        'check through scripts/lib/eagerInteriors.mts.',
    );
  }
  return (parts = readGlbParts(glb.bytes()));
}

/** A copy of a part, as positions and normals through `matrix`. */
function piece(name: string, matrix?: Matrix4): BufferGeometry {
  const found = stepsParts().get(name);
  if (!found) throw new Error(`slideSteps: '${name}' is not in slideSteps.glb — run \`pnpm run sculpt:slide-steps\``);
  const source = found.geometry.index ? found.geometry.toNonIndexed() : found.geometry;
  const out = new BufferGeometry();
  out.setAttribute('position', source.getAttribute('position').clone());
  out.setAttribute('normal', source.getAttribute('normal').clone());
  out.applyMatrix4(new Matrix4().compose(found.position, found.quaternion, found.scale));
  return matrix ? out.applyMatrix4(matrix) : out;
}

/** A piece of the flight, made `rise` high: all of it below the middle of the slope goes on down the slope. */
function lengthened(name: string, rise: number): BufferGeometry {
  const geometry = piece(name);
  const position = geometry.getAttribute('position');
  const middle = STEPS_PLATFORM_LENGTH + STEPS_MODEL_RISE / 2;
  const more = rise - STEPS_MODEL_RISE;
  for (let i = 0; i < position.count; i += 1) {
    if (-position.getZ(i) < middle) continue;
    position.setY(i, position.getY(i) - more);
    position.setZ(i, position.getZ(i) - more);
  }
  return geometry;
}

/** A pole from `a` to `b`. */
function poleBetween(a: Vector3, b: Vector3): BufferGeometry {
  const along = b.clone().sub(a);
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), along.clone().normalize()); // flat-ok: the pole's own long axis, in the model's space
  return piece('pole', new Matrix4().compose(a, turn, new Vector3(1, along.length(), 1)));
}

export function createSlideSteps(place: SlideStepsPlace): Group {
  const { rise, poles } = place;
  // From the platform's front edge to the roof: turned to climb the way it does, its top `rise` up.
  const f = stepsForward(place);
  const at = stepsPoint(place, 0, 0);
  const stand = new Matrix4().set(f.z, 0, f.x, at.x, 0, 1, 0, rise, -f.x, 0, f.z, at.z, 0, 0, 0, 1);
  const mesh = (name: string, colour: number, pieces: BufferGeometry[], boards = false): Mesh => {
    const merged = mergeGeometries(pieces, false);
    if (!merged) throw new Error(`slideSteps: the ${name}'s pieces do not go together`);
    const material = toonMaterial(colour);
    // Across the way she climbs, on the treads and the platform alike.
    if (boards) {
      boarded(merged, BOARDS_X);
      planked(material);
    }
    const made = solid(new Mesh(merged.applyMatrix4(stand), material));
    made.name = `slide-steps-${name}`;
    return made;
  };
  const move = (x: number, y: number, z: number): Matrix4 => new Matrix4().makeTranslation(x, y, z);

  // One fewer tread than there are rises: the platform is the last.
  const rises = Math.max(2, Math.round(rise / STEPS_TREAD_RISE));
  const each = rise / rises;
  const treadTop = (i: number): number => -i * each - 0.01;
  const treads: BufferGeometry[] = [];
  for (let i = 1; i < rises; i += 1) treads.push(piece('tread', move(0, treadTop(i), -STEPS_PLATFORM_LENGTH - i * each)));

  const uprights: BufferGeometry[] = [];
  const railAcross = STEPS_HALF_WIDTH - STEPS_STRINGER_THICK / 2;
  const bays = Math.max(2, Math.round((rise - 0.1) / 0.9));
  // Under the platform's own handrail, then evenly down the flight to its foot.
  const spots: [behind: number, h: number][] = [[STEPS_PLATFORM_LENGTH - 0.35, 0]];
  for (let i = 0; i <= bays; i += 1) {
    const down = 0.25 + ((rise - 0.35) * i) / bays;
    spots.push([STEPS_PLATFORM_LENGTH + down, -down]);
  }
  let top = poles > STEPS_PLATFORM_LENGTH ? -(poles - STEPS_PLATFORM_LENGTH) - STEPS_STRINGER_DEPTH / 2 : -STEPS_PLATFORM_THICK / 2;
  // Its flat end never in a tread's own plane, or the two flicker: under it, by CLEAR_OF_TREAD.
  for (let i = 1; i < rises; i += 1) {
    for (const face of [treadTop(i), treadTop(i) - STEPS_TREAD_THICK]) if (Math.abs(top - face) < CLEAR_OF_TREAD) top = face - CLEAR_OF_TREAD;
  }
  // The struts lean from the poles to the platform's far end from them, at 45° where there is room under them.
  const strutTo = poles < STEPS_PLATFORM_LENGTH / 2 ? STEPS_PLATFORM_LENGTH - 0.2 : 0.2;
  const strutFoot = Math.min(top - 0.05, Math.max(-0.1 - Math.abs(poles - strutTo), STRUT_LOWEST - rise));
  for (const side of [-1, 1]) {
    for (const [behind, h] of spots) uprights.push(piece('baluster', move(side * railAcross, h, -behind)));
    const x = side * STEPS_POLE_ACROSS;
    uprights.push(piece('pole_foot', move(x, -rise, -poles)));
    uprights.push(poleBetween(new Vector3(x, -rise, -poles), new Vector3(x, top, -poles)));
    uprights.push(poleBetween(new Vector3(x, strutFoot, -poles), new Vector3(x, -STEPS_PLATFORM_THICK / 2, -strutTo)));
  }

  const root = new Group();
  root.name = 'slide-steps';
  const flight = new Group();
  flight.name = 'slide-steps-flight';
  flight.add(mesh('stringers', PALETTE.slideChuteDeep, [lengthened('stringers', rise)]), mesh('treads', PALETTE.slideChute, treads, true));
  root.add(
    markSolid(flight, 'hull', 'slide steps'),
    markSolid(mesh('platform', PALETTE.slideChute, [piece('platform')], true), 'mesh', 'slide steps'),
    markSolid(mesh('rails', PALETTE.slideRail, [lengthened('rails', rise), ...uprights]), 'mesh', 'slide steps rail'),
  );
  return root;
}

/** The lowest a strut leaves its pole, over the roof's floor: clear of the battlement it leans out over, and of her head as she walks under it (2.12 m). */
const STRUT_LOWEST = 2.3;
/** How far a pole's end is kept from the faces of the treads. */
const CLEAR_OF_TREAD = 0.02;
