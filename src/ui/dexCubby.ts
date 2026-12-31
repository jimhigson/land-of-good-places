import {
  BackSide,
  Bone,
  Box3,
  BoxGeometry,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Skeleton,
  SkinnedMesh,
  Vector3,
  type Material,
  type MeshToonMaterial,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
  type ShaderMaterial,
  type WebGLRenderer,
} from 'three';
import { ICON_LINE_EM } from '../core/icons';
import { PALETTE } from '../core/palette';
import { disposeTree, isOutlineMesh, markShared, toonMaterial } from '../art/style/materials';
import type { AssetHandle } from '../art/style/asset';
import { MORPH_COUNTS } from '../minigames/keebKerb/mouth';
import { wearInkHull } from './inkHull';
import { shelfModel, type ShelfThing } from './dexShelfModels';
import { notToon } from '../art/style/notToon';

/**
 * **One space on the Cute-o-dex shelf, and the thing standing in it** — the
 * measurements and the fit that the shelf (`DexShelfView`) and a look at one
 * thing up front (`DexReveal`) share, so a thing flying home lands exactly the size and
 * the turn its space then draws it at.
 *
 * A cubby is measured in its own units: the opening is 1 × 1, its bottom edge
 * at the origin, the front at z = 0 and the inside running back to
 * {@link CUBBY_DEPTH}. The shelf stands each one where its space is and scales
 * it to the space's size; `DexReveal` draws one alone.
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
/** How much longer a line on the opening is than the same line drawn back where a thing stands, at most. */
const STAND_SHRINKS = 1 - STAND_Z / CUBBY_CAMERA_DISTANCE;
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

/**
 * The ink line round a thing she has found, as a fraction of the opening: a
 * drawn icon's, at the size the drawings in the spaces beside it are.
 */
export const HULL_LINE = ICON_LINE_EM * SECRET_EMOJI_SIZE;

/** The one flat colour of a thing not found yet, standing in its space. */
export const SHADOW_COLOUR = 0x8f7a86;

/** A model built for one cubby, scaled and centred to stand in it — {@link buildCubbyThing}. */
export interface CubbyThing {
  readonly handle: AssetHandle;
  /** Turns the thing about its own middle. */
  readonly pivot: Group;
  /** Frees its ink line, if it has one. */
  readonly freeInk: (() => void) | null;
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
 * thing with no model (a secret), `'wait'` while its body loads. One she has
 * found wears the icons' ink line: `dress` is that line's material. One she has
 * not has no line; its `dress` is the disguise put on its body: {@link silhouette}
 * on the shelf, {@link GreyedOut} when it is brought up front.
 */
export function buildCubbyThing(thing: ShelfThing, dress: ShaderMaterial | ((root: Object3D) => void)): CubbyThing | null | 'wait' {
  const handle = shelfModel(thing);
  if (handle === null || handle === 'wait') return handle;
  if (typeof dress === 'function') dress(handle.root);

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

  const freeInk = typeof dress === 'function' ? null : wearInkHull(handle.root, dress);

  const pivot = new Group();
  pivot.position.z = STAND_Z;
  const base = new Group();
  // Up off the shelf by its line, which the shelf would hide under its feet.
  if (freeInk) base.position.y = HULL_LINE * STAND_SHRINKS;
  base.add(fit);
  pivot.add(base);
  return { handle, pivot, freeInk };
}

/** Throws away a model {@link buildCubbyThing} built. */
export function disposeCubbyThing({ handle, freeInk }: CubbyThing): void {
  freeInk?.();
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
export function silhouette(root: Object3D, shadow: Material): void {
  root.traverse((object) => {
    const mesh = object as Partial<InstancedMesh>;
    if (!mesh.material) return;
    mesh.material = shadow;
    // Only the mesh's own reference: the attribute itself may be shared.
    if (mesh.instanceColor) mesh.instanceColor = null;
  });
}

/** A thing not found yet, up front: its body and its ink, before it settles into its space's flat shadow. */
const GREY_BODY = 0xb9b1b8;
const GREY_INK = 0x7a6f78;

/**
 * **A thing not found yet, greyed out** (Jim, 25 Dec 2026: *"a grey'ed out
 * version of the item should zoom in"*): every surface one grey, still lit, so
 * its shape reads, with no colours and no face to give it away. As it flies
 * home {@link settle} turns it into the flat shadow its space draws
 * ({@link SHADOW_COLOUR}), so the hand-over does not jump.
 *
 * Two shared materials for every thing there is, so {@link warm} can compile
 * all it will ever need before the first press.
 */
export class GreyedOut {
  private readonly body: MeshToonMaterial = markShared(toonMaterial(GREY_BODY));
  private readonly ink = markShared(notToon('ink', new MeshBasicMaterial({ color: GREY_INK, side: BackSide })));
  /** Every surface wearing the grey, and what it wore before. */
  private readonly worn: [Mesh, Material][] = [];
  private readonly bodyGrey = new Color(GREY_BODY);
  private readonly inkGrey = new Color(GREY_INK);
  private readonly shadow = new Color(SHADOW_COLOUR);

  /** Put on a model's body — {@link buildCubbyThing}'s `disguise`. */
  readonly wear = (root: Object3D): void => {
    root.traverse((object) => {
      const mesh = object as Mesh & Partial<InstancedMesh>;
      if (!mesh.material) return;
      const own = mesh.material as Material & { map?: unknown };
      this.worn.push([mesh, own]);
      // A painted-on face is a see-through patch: greyed it would be a square.
      if (own.transparent && own.map) mesh.visible = false;
      mesh.material = isOutlineMesh(mesh) ? this.ink : this.body;
      // Only the mesh's own reference: the attribute itself may be shared.
      if (mesh.instanceColor) mesh.instanceColor = null;
    });
  };

  /**
   * Gives a model its own surfaces back, before it is thrown away: a model that
   * disposes of whatever it is wearing would take these two with it, and the
   * next press would compile them again.
   */
  takeOff(): void {
    for (const [mesh, own] of this.worn) mesh.material = own;
    this.worn.length = 0;
  }

  /** 0: greyed out, up front. 1: the flat shadow in its space. */
  settle(amount: number): void {
    this.body.color.copy(this.bodyGrey).multiplyScalar(1 - amount);
    this.body.emissive.copy(this.shadow).multiplyScalar(amount);
    this.ink.color.copy(this.inkGrey).lerp(this.shadow, amount);
  }

  /** Compiles both, and the ink line of a thing she has found, for each kind of mesh a model is made of, under `scene`'s lights. */
  async warm(renderer: WebGLRenderer, camera: PerspectiveCamera, scene: Scene, ink: ShaderMaterial): Promise<void> {
    const box = new BoxGeometry();
    const all = new Group();
    const instanced = [this.body, this.ink].map((material) => new InstancedMesh(box, material, 1));
    all.add(new Mesh(box, this.body), new Mesh(box, this.ink), ...instanced);
    // Keeb-Kerb's figure is the one skinned body on the shelf, and its shaders
    // are compiled for the number of morph targets each of its meshes has.
    // `check:book-reader` holds every unfound thing to linking nothing new.
    const skeleton = new Skeleton([new Bone()]);
    const figures = Object.values(MORPH_COUNTS).map((morphs) => {
      const figure = new BoxGeometry();
      const { position, normal } = figure.attributes;
      if (position && normal) {
        figure.morphAttributes.position = Array.from({ length: morphs }, () => position);
        figure.morphAttributes.normal = Array.from({ length: morphs }, () => normal);
      }
      for (const material of [this.body, this.ink]) {
        const skinned = new SkinnedMesh(figure, material);
        skinned.bind(skeleton);
        all.add(skinned);
      }
      return figure;
    });
    const freeInk = wearInkHull(all, ink);
    await renderer.compileAsync(all, camera, scene);
    freeInk();
    for (const mesh of instanced) mesh.dispose();
    skeleton.dispose();
    for (const figure of figures) figure.dispose();
    box.dispose();
  }

  dispose(): void {
    this.body.dispose();
    this.ink.dispose();
  }
}
