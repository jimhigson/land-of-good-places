import { Group, Mesh, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { modelBytes } from '../../core/modelFile';
import wardrobeUrl from '../assets/wardrobe.glb?url';
import { readGlbParts } from '../style/glb';
import { solid, toonMaterial } from '../style/materials';
import { pictureSheet } from './wardrobeSheet';

/**
 * **Her walk-in wardrobe** (`pnpm run sculpt:wardrobe`): the case with its rails
 * and shelves, made in Sculta (`art/sculta/wardrobe.sculta`), her game's own
 * clothes in it (`scripts/lib/wardrobeFill.mts`), and its two doors.
 *
 * **Three draws**: the case with everything in it is one mesh, and each door
 * another, in one paint: a colour at every corner times one picture sheet
 * (`wardrobeSheet.ts`), whose white corner is what has no picture.
 *
 * Its frame is `wardrobePlan.ts`'s.
 */
export interface WardrobeModel {
  readonly root: Group;
  /** The case and all that is in it, one mesh. */
  readonly inside: Mesh;
  /** Each thing in {@link inside}, in its frame, for what it is solid as. */
  readonly pieces: readonly { readonly name: string; readonly geometry: BufferGeometry }[];
  /** The two leaves, the one to the west first (her right as she faces out): each turns on its own hinge. */
  readonly doors: readonly [Mesh, Mesh];
}

/** How far in front of the case a shut door stands: over `check:coplanar`'s centimetre. */
const HINGE_OUT = 0.012;

/** `hingeX`: how far either side of its middle the doors hang. */
export function createWardrobe(hingeX: number): WardrobeModel {
  const parts = [...readGlbParts(modelBytes(wardrobeUrl)).values()];
  const pieces = parts.filter(({ name }) => !name.startsWith('door-'));
  const whole = mergeGeometries(pieces.map(({ geometry }) => geometry));
  if (!whole) throw new Error('wardrobe.glb: its pieces would not join: run pnpm run sculpt:wardrobe');
  whole.computeBoundingSphere();

  const root = new Group();
  root.name = 'hotel.wardrobe';
  const paint = toonMaterial(0xffffff, { vertexColors: true, map: pictureSheet() });
  const inside = solid(new Mesh(whole, paint));
  inside.name = 'hotel.wardrobe.inside';
  root.add(inside);

  const door = (name: string, side: -1 | 1): Mesh => {
    const leaf = parts.find((part) => part.name === name);
    if (!leaf) throw new Error(`wardrobe.glb has no '${name}': run pnpm run sculpt:wardrobe`);
    const hung = solid(new Mesh(leaf.geometry, paint));
    hung.name = `hotel.wardrobe.${name}`;
    hung.position.set(side * hingeX, 0, HINGE_OUT);
    root.add(hung);
    return hung;
  };
  return { root, inside, pieces, doors: [door('door-right', -1), door('door-left', 1)] };
}
