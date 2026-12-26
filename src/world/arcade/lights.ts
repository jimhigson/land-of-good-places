import { CatmullRomCurve3, Mesh, TubeGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toonMaterial } from '../../art/style/materials';
import { PALETTE } from '../../core/palette';
import type { BuildingFrame } from '../buildingFrame';
import type { BulbRun } from '../FairyBulbs';

/**
 * **The arcade's fairy lights** (Jim, 26 Dec 2026: *"the arcade building should
 * be illuminated with lights similar to the fairy lights on strings with flare
 * effects"*): along its edges and its eaves, over its sign, in swags under its
 * front deck, and round its door.
 *
 * Every string is given in the building's own metres, on the building as it is
 * modelled (`art/blend/arcade_build.py`). The bulbs are `FairyBulbs.ts`'s, with
 * all the others in the park; only the wires are the building's.
 */

/** A bulb's size against one on the poles, and the metres between two. */
const SIZE = 0.75;
const APART = 0.55;
const WIRE_RADIUS = 0.022;

type At = readonly [x: number, y: number, z: number];

/** Just off the side panels' trim, whose outside is 6.07 m out. */
const SIDE_X = 6.15;
/** Up a side's front edge, round the head and along the roof to the back: `[z, y]`, on the trim. */
const SIDE_EDGE: readonly (readonly [z: number, y: number])[] = [
  [1.83, 5.0], [1.13, 7.95], [1.3, 8.14], [2.4, 8.26], [2.48, 8.4], [2.48, 9.95], [2.3, 10.22], [2.0, 10.33],
  [-4.2, 9.83], [-4.55, 9.7], [-4.68, 9.4], [-4.68, 5.0],
];

/** Round the door, on the front of its frame: a tube 1.8 m out and 3.9 m up. */
const DOOR: readonly At[] = [
  [-1.8, 0.5, 3.06], [-1.8, 3.45, 3.06], [-1.67, 3.77, 3.06], [-1.35, 3.9, 3.06],
  [1.35, 3.9, 3.06], [1.67, 3.77, 3.06], [1.8, 3.45, 3.06], [1.8, 0.5, 3.06],
];

/** The deck's front lower edge, and the swags that hang from it. */
const DECK = { x: 6.2, y: 4.66, z: 3.86, swags: 5, sag: 0.32 };

const side = (x: number): At[] => SIDE_EDGE.map(([z, y]) => [x, y, z]);

function swags(): At[] {
  const points: At[] = [];
  const steps = 8;
  for (let i = 0; i <= DECK.swags * steps; i += 1) {
    const t = (i % steps) / steps;
    points.push([-DECK.x + (2 * DECK.x * i) / (DECK.swags * steps), DECK.y - DECK.sag * 4 * t * (1 - t), DECK.z]);
  }
  return points;
}

/** `lights`: hangs low enough to colour the ground and whoever stands there. */
const STRINGS: readonly { readonly points: readonly At[]; readonly lights: boolean }[] = [
  { points: swags(), lights: true },
  { points: DOOR, lights: true },
  { points: side(-SIDE_X), lights: false },
  { points: side(SIDE_X), lights: false },
  // Over the sign, and along the back.
  { points: [[-5.7, 10.2, 2.68], [5.7, 10.2, 2.68]], lights: false },
  { points: [[-5.7, 9.5, -4.88], [5.7, 9.5, -4.88]], lights: false },
];

/** Points evenly along a string, its two ends among them. */
function along(points: readonly At[], apart: number): Vector3[] {
  const corners = points.map((at) => new Vector3(...at));
  const lengths = corners.slice(1).map((at, i) => at.distanceTo(corners[i]!));
  const whole = lengths.reduce((sum, length) => sum + length, 0);
  const count = Math.max(1, Math.round(whole / apart));
  const spots: Vector3[] = [];
  let leg = 0;
  let before = 0;
  for (let i = 0; i <= count; i += 1) {
    const at = (whole * i) / count;
    while (leg < lengths.length - 1 && at > before + lengths[leg]!) before += lengths[leg++]!;
    spots.push(new Vector3().lerpVectors(corners[leg]!, corners[leg + 1]!, Math.min(1, (at - before) / lengths[leg]!)));
  }
  return spots;
}

/** The bulbs, in the world. */
export function arcadeBulbs(frame: BuildingFrame): BulbRun[] {
  return STRINGS.map(({ points, lights }) => ({
    points: along(points, APART).map(({ x, y, z }) => frame.toWorld(x, y, z)),
    size: SIZE,
    ...(lights ? { lights: 'colour' as const } : {}),
  }));
}

/** The wires they are on, in the building's own metres: one mesh, that fades with the building. */
export function arcadeWires(): Mesh {
  const tubes = STRINGS.map(({ points }) => {
    const corners = points.map((at) => new Vector3(...at));
    return new TubeGeometry(new CatmullRomCurve3(corners, false, 'catmullrom', 0), Math.max(4, (corners.length - 1) * 2), WIRE_RADIUS, 4, false);
  });
  const wires = new Mesh(mergeGeometries(tubes), toonMaterial(PALETTE.barkDark));
  for (const tube of tubes) tube.dispose();
  wires.name = 'arcade-light-wires';
  return wires;
}
