import {
  Box3,
  BoxGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  type InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type Material,
  type Object3D,
} from 'three';
import { PALETTE } from '../core/palette';
import { pixelRatioCap } from '../core/device';
import { disposeTree, markShared, toonMaterial } from '../art/style/materials';
import type { AssetHandle } from '../art/style/asset';
import { shelfModel, type ShelfThing } from './dexShelfModels';

/**
 * **The Cute-o-dex's shelf, drawn in 3D** (Jim, 16 Dec 2026: *"a 3d display of
 * every item you've collected on a shelf with square spaces"*).
 *
 * The shelf itself is DOM — every cubby is a real `<button>`, so the HIGHLIGHT
 * RULE's rainbow, the pointer cursor, the tap flash, the TEXT RULE's sizes and
 * the scrolling all come from the page for nothing. What this draws is what is
 * *inside* each cubby: a little wooden box, deep enough to read as a space on a
 * shelf, with the thing standing in it as its real model.
 *
 * One canvas sits behind the scrolling shelf, the size of the shelf's window.
 * Each frame, for every cubby whose window is on screen, it sets the viewport
 * and scissor to that window's rectangle and draws one cubby. That is the
 * three.js "many elements, one canvas" pattern: one WebGL context however many
 * cubbies there are, and the scroll is the page's own — nothing here has to
 * know about it beyond reading each window's rectangle again.
 *
 * Its own renderer rather than the park's, for the reason
 * `characterCreationPreview.ts` gives: the park is paused behind the book, and
 * a cubby wants none of `Engine`'s fog, shadows or resize-to-the-window. Built
 * once and paused while the book is shut ({@link setRunning}), never rebuilt
 * per opening — browsers cap how many WebGL contexts may be alive.
 *
 * Things not found yet stand in their cubbies as **silhouettes**: the real
 * model, every material swapped for one flat shadow colour — the 3D twin of the
 * book's old crushed-out emoji, so the shape is still a clue.
 */

/** One cubby the shelf should draw. */
export interface ShelfSlot {
  /** The cubby's window: the element whose on-screen rectangle the cubby fills. */
  readonly window: HTMLElement;
  /** What stands in it. */
  readonly thing: ShelfThing;
  /** True for a silhouette — not found yet. */
  readonly hidden: boolean;
  /** The back wall's colour — each shelf has its own pastel. */
  readonly wall: number;
}

/** The cubby's opening is 1 × 1; this is how deep it goes. */
const DEPTH = 0.85;
/**
 * Vertical field of view. The camera stands back exactly far enough for the
 * opening to fill the window. Shared with the collect reveal (`DexReveal`),
 * which draws a thing flying home with this same camera so that it lands
 * exactly where its cubby then draws it.
 */
export const CUBBY_FOV = 30;
const FOV = CUBBY_FOV;
const CAMERA_DISTANCE = 0.5 / Math.tan(((FOV / 2) * Math.PI) / 180);
/** How big a thing may be in its space, as a fraction of the opening. */
const FIT_HEIGHT = 0.8;
const FIT_WIDTH = 0.8;
/** A balloon's width in its space, and how high its top floats. */
const BALLOON_WIDTH = 0.5;
const BALLOON_TOP = 0.9;
/** The bookcase's own wood, behind and between the cubbies — `.dex-shelf`'s border colour. */
const SHELF_WOOD = 0xb37f4f;
/** Where it stands, back from the opening. */
const STAND_Z = -DEPTH * 0.48;
/** Its resting turn: three-quarters to the viewer, which reads better than flat-on. */
export const REST_YAW = -0.42;
/** The gentle idle sway either side of that, and how fast. */
export const SWAY = 0.32;
export const SWAY_RATE = 0.7;
/** A freshly chosen thing hops and spins round once, this long. */
const HOP_SECONDS = 0.8;
const HOP_HEIGHT = 0.12;
/**
 * New models built per frame. Building one is a few milliseconds; the whole
 * catalogue at once would hold the frame the book opens on. So the shelf fills
 * in a few at a time, top first — which also looks like it is being stocked.
 */
const BUILDS_PER_FRAME = 6;

/** A model built for one cubby, scaled and centred to stand in it — {@link buildCubbyThing}. */
export interface CubbyThing {
  readonly handle: AssetHandle;
  /** Turns the thing about its own middle. */
  readonly pivot: Group;
}

/** A model built for one cubby, scaled and centred to stand in it. */
interface Placed extends CubbyThing {
  /** Hop phase, 0 at rest. */
  hop: number;
  /** Per-thing offset into the sway, so a row does not rock in unison. */
  readonly phase: number;
}

export class DexShelfView {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV, 1, 0.05, 10);
  private readonly wallMaterial = toonMaterial(PALETTE.woodLight);
  private readonly backMaterial = toonMaterial(PALETTE.woodLight);
  /** Holds whichever cubby's thing is being drawn right now. */
  private readonly holder = new Group();
  /** One flat shadow colour for every silhouette; shared, so `disposeTree` leaves it. */
  private readonly shadow = markShared(new MeshBasicMaterial({ color: 0x8f7a86 }));

  private slots: readonly ShelfSlot[] = [];
  /** Each section's bookcase, painted wood behind its cubbies — see {@link setSlots}. */
  private bodies: readonly HTMLElement[] = [];
  /** Built models, keyed by {@link slotKey}. Kept while the book is shut, so it reopens instantly. */
  private readonly placed = new Map<string, Placed | null>();
  private selectedKey: string | null = null;
  /** The cubby whose thing is out of it — flying home in the collect reveal — drawn empty. */
  private heldKey: string | null = null;
  private rafHandle: number | null = null;
  private lastTime: number | null = null;
  private elapsed = 0;
  private disposed = false;
  private width = 0;
  private height = 0;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'dex-shelf-canvas';
    this.canvas.setAttribute('aria-hidden', 'true');

    this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(pixelRatioCap());
    this.renderer.outputColorSpace = SRGBColorSpace;
    // The park's own choice (`Engine`): keeps the toy colours saturated.
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.autoClear = false;

    aimCubbyCamera(this.camera);

    // The cubby: floor, ceiling, two sides and a back, open at the front. The
    // DOM frame around the window is the shelf's front edge, so the opening
    // here lines up with it exactly and only the inside is ever seen.
    const box = new Group();
    const panel = (w: number, h: number, d: number, x: number, y: number, z: number, material: Material): Mesh => {
      const mesh = new Mesh(new BoxGeometry(w, h, d), material);
      mesh.position.set(x, y, z);
      box.add(mesh);
      return mesh;
    };
    const t = 0.04;
    panel(1.2, t, DEPTH, 0, -t / 2, -DEPTH / 2, this.wallMaterial);
    panel(1.2, t, DEPTH, 0, 1 + t / 2, -DEPTH / 2, this.wallMaterial);
    panel(t, 1.2, DEPTH, -0.5 - t / 2, 0.5, -DEPTH / 2, this.wallMaterial);
    panel(t, 1.2, DEPTH, 0.5 + t / 2, 0.5, -DEPTH / 2, this.wallMaterial);
    panel(1.2, 1.2, t, 0, 0.5, -DEPTH - t / 2, this.backMaterial);
    this.scene.add(box, this.holder);
    addCubbyLights(this.scene);
  }

  /**
   * The cubbies to draw, in shelf order, and the bookcases they stand in.
   * Models no longer wanted are thrown away.
   *
   * A bookcase is painted plain wood behind its cubbies, because the page
   * cannot: anything the DOM paints there would cover this canvas. It is what
   * fills the end of a row that has fewer things than spaces.
   */
  setSlots(slots: readonly ShelfSlot[], bodies: readonly HTMLElement[]): void {
    this.slots = slots;
    this.bodies = bodies;
    const wanted = new Set(slots.map(slotKey));
    for (const [key, placed] of this.placed) {
      if (wanted.has(key)) continue;
      if (placed) disposeCubbyThing(placed.handle);
      this.placed.delete(key);
    }
  }

  /** The thing in this cubby has just been chosen: it hops and spins round once. */
  celebrate(slot: ShelfSlot | null): void {
    this.selectedKey = slot ? slotKey(slot) : null;
    if (!slot) return;
    const placed = this.placed.get(slotKey(slot));
    if (placed) placed.hop = 1;
  }

  /**
   * Draws this cubby empty while its thing is out of it — flying home in the
   * collect reveal, which draws it instead — or every cubby full with `null`.
   */
  hold(slot: ShelfSlot | null): void {
    this.heldKey = slot ? slotKey(slot) : null;
  }

  /** Starts or stops drawing — only ever on while the book is open. */
  setRunning(running: boolean): void {
    if (this.disposed) return;
    if (running) {
      if (this.rafHandle !== null) return;
      this.lastTime = null;
      this.rafHandle = requestAnimationFrame(this.frame);
      return;
    }
    if (this.rafHandle !== null) cancelAnimationFrame(this.rafHandle);
    this.rafHandle = null;
  }

  dispose(): void {
    this.setRunning(false);
    this.disposed = true;
    for (const placed of this.placed.values()) if (placed) disposeCubbyThing(placed.handle);
    this.placed.clear();
    disposeTree(this.scene);
    this.shadow.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }

  // -------------------------------------------------------------- internals

  private readonly frame = (now: number): void => {
    if (this.disposed) return;
    this.rafHandle = requestAnimationFrame(this.frame);
    const dt = this.lastTime === null ? 0 : Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.elapsed += dt;
    this.draw(dt);
  };

  private draw(dt: number): void {
    const bounds = this.canvas.getBoundingClientRect();
    const width = Math.round(bounds.width);
    const height = Math.round(bounds.height);
    if (width <= 0 || height <= 0) return;
    if (width !== this.width || height !== this.height) {
      this.width = width;
      this.height = height;
      this.renderer.setSize(width, height, false);
    }

    this.renderer.setScissorTest(false);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.setScissorTest(true);

    this.renderer.setClearColor(SHELF_WOOD, 1);
    for (const body of this.bodies) {
      const rect = body.getBoundingClientRect();
      if (!this.clip(rect, bounds, width, height)) continue;
      this.renderer.clear();
    }
    this.renderer.setClearColor(0x000000, 0);

    let builds = 0;
    for (const slot of this.slots) {
      const rect = slot.window.getBoundingClientRect();
      if (rect.width <= 0 || rect.bottom <= bounds.top || rect.top >= bounds.bottom) continue;
      if (rect.right <= bounds.left || rect.left >= bounds.right) continue;

      // Not built yet (this frame's budget is spent, or a body is still
      // loading): the empty cubby is drawn, and the thing arrives in it later.
      const key = slotKey(slot);
      let placed = this.placed.get(key);
      if (placed === undefined && builds < BUILDS_PER_FRAME) {
        const built = this.build(slot);
        if (built !== 'wait') {
          builds += 1;
          placed = built;
          this.placed.set(key, placed);
          if (placed && key === this.selectedKey) placed.hop = 1;
        }
      }

      this.clip(rect, bounds, width, height);
      this.camera.aspect = rect.width / rect.height;
      this.camera.updateProjectionMatrix();

      this.backMaterial.color.setHex(slot.wall);
      if (key === this.heldKey) placed = null;
      if (placed) {
        this.pose(placed, dt);
        this.holder.add(placed.pivot);
      }
      this.renderer.render(this.scene, this.camera);
      if (placed) this.holder.remove(placed.pivot);
    }
  }

  /**
   * Points the viewport at an element's rectangle and the scissor at the part
   * of it inside the canvas. False when none of it is.
   */
  private clip(rect: DOMRect, bounds: DOMRect, width: number, height: number): boolean {
    // WebGL's origin is the bottom left.
    const x = rect.left - bounds.left;
    const y = bounds.bottom - rect.bottom;
    const left = Math.max(0, x);
    const bottom = Math.max(0, y);
    const right = Math.min(width, x + rect.width);
    const top = Math.min(height, y + rect.height);
    if (right <= left || top <= bottom) return false;
    this.renderer.setViewport(x, y, rect.width, rect.height);
    this.renderer.setScissor(left, bottom, right - left, top - bottom);
    return true;
  }

  /** Turns and hops one thing for this frame. */
  private pose(placed: Placed, dt: number): void {
    placed.handle.update?.(dt, this.elapsed);
    let spin = 0;
    let lift = 0;
    if (placed.hop > 0) {
      placed.hop = Math.max(0, placed.hop - dt / HOP_SECONDS);
      const through = 1 - placed.hop;
      spin = through * Math.PI * 2;
      lift = Math.sin(through * Math.PI) * HOP_HEIGHT;
    }
    placed.pivot.rotation.y = REST_YAW + Math.sin(this.elapsed * SWAY_RATE + placed.phase) * SWAY + spin;
    placed.pivot.position.y = lift;
  }

  /** Builds the model for a cubby, sized and centred to stand in it. */
  private build(slot: ShelfSlot): Placed | null | 'wait' {
    const built = buildCubbyThing(slot.thing, slot.hidden ? this.shadow : null);
    if (built === null || built === 'wait') return built;
    return { ...built, hop: 0, phase: hashPhase(slotKey(slot)) };
  }
}

/** Puts a camera where a cubby's stands: square on to the opening, which fills its view. */
export function aimCubbyCamera(camera: PerspectiveCamera): void {
  camera.position.set(0, 0.5, CAMERA_DISTANCE);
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

function slotKey(slot: ShelfSlot): string {
  return `${thingId(slot.thing)}:${slot.hidden ? 'hidden' : 'found'}`;
}

function thingId(thing: ShelfThing): string {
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

/** Throws away a model {@link buildCubbyThing} built. */
export function disposeCubbyThing(handle: AssetHandle): void {
  if (handle.dispose) handle.dispose();
  else disposeTree(handle.root);
}

/** A stable 0..2π from a string, so each thing sways on its own beat. */
function hashPhase(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) | 0;
  return ((hash >>> 0) % 1000) / 1000 * Math.PI * 2;
}
