import { Quaternion, Vector3 } from 'three';
import { Rng, TAU } from '../core/mathUtils';
import type { BulbRun } from './FairyBulbs';
import { distanceToPath } from './pathGraph';
import type { FoliageOccluder } from './Scenery';
import { placeOnSphere, terrainHeight } from './terrain';
import type { TreePart } from './treeModel';

/**
 * **Fairy lights wound round some of the trees** (Jim, 26 Dec 2026: *"some
 * trees should have fairy lights on them wrapped around like Christmas
 * decorations"*).
 *
 * One string to a tree, up its trunk and on round its crown to the top. It is
 * laid on the very parts the tree is drawn from ({@link reachOf}), whatever its
 * kind, so it lies on the leaves of a round crown, a stack and a pine alike;
 * and in the frame the tree was rolled in, put on the sphere as the tree is.
 */

/** Trees with lights, at most, and metres between two of them: enough on any walk, and never a wood of them. */
const MOST = 26;
const APART = 11;
/** A tree with lights stands where she will see it: this near the paving, metres. */
const BY_A_PATH = 7;

/** Metres along the string from bulb to bulb, and up from turn to turn: round the crown, and round the trunk. */
const CROWN = { apart: 0.8, turn: 0.95 };
const TRUNK = { apart: 0.45, turn: 0.55 };
/** The string starts this high up the trunk, metres, and lies this far off the bark or the leaves. */
const FOOT = 0.45;
const OFF = 0.05;
/** A crown's string stops where the crown is this narrow, metres. */
const TOP_RADIUS = 0.45;
const SIZE = 0.8;

export interface WoundTree {
  readonly tree: FoliageOccluder;
  /** The bulbs, bottom to top, in the world. They are on the wire: it runs through them. */
  readonly points: readonly Vector3[];
}

/** The trees chosen, and where their bulbs are. The same trees every visit: nothing here is drawn from chance but by a fixed seed. */
export function windTrees(trees: readonly FoliageOccluder[]): WoundTree[] {
  const rng = new Rng(0x7ee1167);
  const ranked = trees
    .filter(({ footX, footZ }) => distanceToPath(footX, footZ) < BY_A_PATH)
    .map((tree) => ({ tree, rank: rng.unit() }))
    .sort((a, b) => a.rank - b.rank);
  const chosen: FoliageOccluder[] = [];
  for (const { tree } of ranked) {
    if (chosen.length >= MOST) break;
    if (chosen.every((other) => Math.hypot(other.footX - tree.footX, other.footZ - tree.footZ) >= APART)) chosen.push(tree);
  }
  return chosen.map((tree) => ({ tree, points: wind(tree) }));
}

/** The bulbs of one, for `FairyBulbs.ts`: the lower half of them colours the ground and the tree; higher up there is nothing by to light. */
export function woundRuns({ points }: WoundTree): BulbRun[] {
  const half = Math.ceil(points.length / 2);
  return [
    { points: points.slice(0, half), size: SIZE, lights: 'colour' },
    { points: points.slice(half), size: SIZE },
  ];
}

function wind({ footX, footZ, parts: designed }: FoliageOccluder): Vector3[] {
  // The tree's own frame: its foot, and the up it was rolled to. Each part is put on
  // the planet from its own foot, so where it is drawn is brought back into that frame.
  const foot = new Vector3();
  const lean = new Quaternion();
  placeOnSphere({ x: footX, y: terrainHeight(footX, footZ), z: footZ }, 0, foot, lean);
  const back = lean.clone().invert();
  const own = new Quaternion();
  const parts = designed.map((part) => {
    const position = new Vector3();
    placeOnSphere(part.position, 0, position, own);
    return { kind: part.kind, scale: part.scale, position: position.sub(foot).applyQuaternion(back) };
  });
  const trunk = parts.find((part) => part.kind === 'trunk')!;
  const crown = parts.filter((part) => part.kind !== 'trunk');
  const ground = trunk.position.y - trunk.scale.y / 2;
  const points: Vector3[] = [];
  const top = Math.max(...crown.map((part) => part.position.y + halfHeight(part)));
  // In small steps up the spiral, a bulb whenever the string has run far enough.
  let y = ground + FOOT;
  let angle = (footX * 1.7 + footZ * 2.3) % TAU;
  let run = Infinity;
  let last = 0;
  let inLeaves = false;
  const step = 0.06;
  while (y < top) {
    const leaves = reachOf(crown, y, angle);
    // Once out in the leaves it stays there, up to where they are too narrow.
    inLeaves = leaves > (inLeaves ? 0 : 0.7);
    if (!inLeaves && y > ground + trunk.scale.y) {
      // Out of the top of it.
      if (points.length > 0 && y > top - 0.6) break;
    }
    const { apart, turn } = inLeaves ? CROWN : TRUNK;
    const radius = (inLeaves ? leaves : 0.25 * trunk.scale.x) + OFF;
    if (inLeaves && radius < TOP_RADIUS) break;
    // From the trunk out along the underside of the crown is one bare hop of the wire.
    run += Math.hypot(step * radius, last > 0 ? Math.min(0.2, radius - last) : 0);
    last = radius;
    if (run >= apart) {
      run = 0;
      points.push(new Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius).applyQuaternion(lean).add(foot));
    }
    angle += step;
    y += (turn * step) / TAU;
  }
  return points;
}

type Placed = Pick<TreePart, 'kind' | 'position' | 'scale'>;

const halfHeight = ({ kind, scale }: Placed): number => (kind === 'round' ? scale.y : scale.y / 2);

/** How far out from the tree's middle its crown reaches at a height, one way round: 0 where there is none. */
function reachOf(crown: readonly Placed[], y: number, angle: number): number {
  let reach = 0;
  for (const { kind, position, scale } of crown) {
    const up = y - position.y;
    if (kind === 'cone') {
      if (Math.abs(up) <= scale.y / 2) reach = Math.max(reach, scale.x * (0.5 - up / scale.y));
      continue;
    }
    const slice = 1 - (up / scale.y) ** 2;
    if (slice <= 0) continue;
    const { x, z } = position;
    const along = x * Math.cos(angle) + z * Math.sin(angle);
    const inside = scale.x * scale.x * slice - (x * x + z * z - along * along);
    if (inside > 0) reach = Math.max(reach, along + Math.sqrt(inside));
  }
  return reach;
}
