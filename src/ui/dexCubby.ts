import {
  Box3,
  DirectionalLight,
  Group,
  HemisphereLight,
  Vector3,
  type InstancedMesh,
  type Material,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
} from 'three';
import { PALETTE } from '../core/palette';
import { disposeTree } from '../art/style/materials';
import type { AssetHandle } from '../art/style/asset';
import { shelfModel, type ShelfThing } from './dexShelfModels';

/**
 * **One space on the Cute-o-dex shelf, and the thing standing in it** — the
 * measurements and the fit that the shelf (`DexShelfView`) and the collect
 * reveal (`DexReveal`) share, so a thing flying home lands exactly the size and
 * the turn its space then draws it at.
 *
 * A cubby is measured in its own units: the opening is 1 × 1, its bottom edge
 * at the origin, the front at z = 0 and the inside running back to
 * {@link CUBBY_DEPTH}. The shelf stands each one where its space is and scales
 * it to the space's size; the reveal draws one alone.
 *
 * Kept apart from `DexShelfView` because that is loaded only when the book is
 * first opened, and the reveal is not.
 */

/** The opening is 1 × 1; this is how deep it goes. */
export const CUBBY_DEPTH = 0.85;
/**
 * The reveal's camera: square on to a cubby's opening, standing back exactly
 * far enough for the opening to fill a {@link CUBBY_FOV} view.
 */
export const CUBBY_FOV = 30;
export const CUBBY_CAMERA_DISTANCE = 0.5 / Math.tan(((CUBBY_FOV / 2) * Math.PI) / 180);
/** How big a thing may be in its space, as a fraction of the opening. */
const FIT_HEIGHT = 0.8;
const FIT_WIDTH = 0.8;
/** A balloon's width in its space, and how high its top floats. */
const BALLOON_WIDTH = 0.5;
const BALLOON_TOP = 0.9;
/** Where a thing stands, back from the opening. */
export const STAND_Z = -CUBBY_DEPTH * 0.48;
/** Its resting turn: three-quarters to the viewer, which reads better than flat-on. */
export const REST_YAW = -0.42;
/** The gentle idle sway either side of that, and how fast. */
export const SWAY = 0.32;
export const SWAY_RATE = 0.7;
/** A freshly chosen thing hops and spins round once, this long. */
export const HOP_SECONDS = 0.8;
export const HOP_HEIGHT = 0.12;
/**
 * A secret's emoji, as a fraction of its square — on the shelf and in the
 * reveal alike, so it lands home the size it left (`.dex-cubby-emoji` was
 * 2.6rem in a 6.5rem space).
 */
export const SECRET_EMOJI_SIZE = 0.4;

/** A model built for one cubby, scaled and centred to stand in it — {@link buildCubbyThing}. */
export interface CubbyThing {
  readonly handle: AssetHandle;
  /** Turns the thing about its own middle. */
  readonly pivot: Group;
}

/** Puts a camera where a cubby's stands: square on to the opening, which fills its view. */
export function aimCubbyCamera(camera: PerspectiveCamera): void {
  camera.position.set(0, 0.5, CUBBY_CAMERA_DISTANCE);
  camera.lookAt(0, 0.5, 0);
}

/**
 * The park's three-light rig, as the character preview has it: a sky fill, a
 * warm key from above the viewer's shoulder, and a cool fill opposite — the
 * toon ramp needs a real directional light to band against.
 */
export function addCubbyLights(scene: Scene): void {
  scene.add(new HemisphereLight(PALETTE.ambientDay, PALETTE.woodLight, 1.2));
  const key = new DirectionalLight(PALETTE.sunDay, 2.1);
  key.position.set(1.2, 2.6, 2.4);
  scene.add(key);
  const fill = new DirectionalLight(PALETTE.skyDayBottom, 0.45);
  fill.position.set(-2, 0.8, 1.5);
  scene.add(fill);
}

/**
 * The model for a cubby, sized and centred to stand in it — `null` for a
 * thing with no model (a secret), `'wait'` while its body loads. Given a
 * `shadow`, it is a silhouette: every surface that one flat colour.
 */
export function buildCubbyThing(thing: ShelfThing, shadow: Material | null): CubbyThing | null | 'wait' {
  const handle = shelfModel(thing);
  if (handle === null || handle === 'wait') return handle;
  if (shadow) silhouette(handle.root, shadow);

  // Measured at rest and unturned, then scaled so the biggest way it goes
  // fits the space: a sticker sheet and a puff stand the same size here, the
  // way things do in a collector's cabinet.
  const box = new Box3().setFromObject(handle.root);
  const size = box.getSize(new Vector3());
  const across = Math.max(size.x, size.z);
  const centre = box.getCenter(new Vector3());

  const fit = new Group();
  if (thing.kind === 'item' && thing.item.kind === 'balloon') {
    // A balloon is mostly string: fitted whole, the balloon itself was a
    // dot. So the balloon fills the space, floating near the top, and its
    // string runs down through the floor as if tied to the shelf.
    const scale = BALLOON_WIDTH / Math.max(across, 0.01);
    fit.scale.setScalar(scale);
    // flat-ok: the shelf's own little scene, not the park; the model is upright in its own frame.
    fit.position.set(-centre.x * scale, BALLOON_TOP - box.max.y * scale, -centre.z * scale);
  } else {
    const scale = Math.min(FIT_HEIGHT / Math.max(size.y, 0.01), FIT_WIDTH / Math.max(across, 0.01));
    fit.scale.setScalar(scale);
    // flat-ok: the shelf's own little scene, not the park; the model is upright in its own frame.
    fit.position.set(-centre.x * scale, -box.min.y * scale, -centre.z * scale);
  }
  fit.add(handle.root);

  const pivot = new Group();
  pivot.position.z = STAND_Z;
  const base = new Group();
  base.add(fit);
  pivot.add(base);
  return { handle, pivot };
}

/** Throws away a model {@link buildCubbyThing} built. */
export function disposeCubbyThing(handle: AssetHandle): void {
  if (handle.dispose) handle.dispose();
  else disposeTree(handle.root);
}

/** A stable key for a thing on the shelf. */
export function shelfThingId(thing: ShelfThing): string {
  switch (thing.kind) {
    case 'item':
      return thing.item.id;
    case 'flower':
      return `flower.${thing.colour}`;
    case 'book':
      return `book.${thing.book.id}`;
    case 'card':
      return thing.id;
    case 'secret':
      return thing.secret.id;
  }
}

/** A stable 0..2π from a string, so each thing sways on its own beat. */
export function hashPhase(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) | 0;
  return ((hash >>> 0) % 1000) / 1000 * Math.PI * 2;
}

/**
 * Every surface the shadow colour; outlines included, which only thickens the
 * shape. Per-instance colours are dropped too, or they would tint the shadow
 * back towards the thing's own colours. (Vertex colours need nothing: the
 * shadow material does not read them.)
 */
function silhouette(root: Object3D, shadow: Material): void {
  root.traverse((object) => {
    const mesh = object as Partial<InstancedMesh>;
    if (!mesh.material) return;
    mesh.material = shadow;
    // Only the mesh's own reference: the attribute itself may be shared.
    if (mesh.instanceColor) mesh.instanceColor = null;
  });
}
