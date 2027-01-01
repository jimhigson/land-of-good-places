import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  type MeshToonMaterial,
  type Object3D,
} from 'three';
import { PALETTE } from '../core/palette';
import { uiUnitPx } from '../core/uiScale';
import { decal, markShared, toonMaterial } from '../art/style/materials';
import {
  buildHighlightShell,
  createRainbowOutlineMaterial,
  rainbowStripTexture,
  SWEEP_SPEED,
  type HighlightShell,
} from '../art/effects/rainbowOutline';
import { createRainbowRings, createRainbowSparks, rainbowRingGeometry } from '../art/effects/rainbowRing';
import {
  CUBBY_CAMERA_DISTANCE,
  CUBBY_DEPTH,
  HOP_HEIGHT,
  HOP_SECONDS,
  REST_YAW,
  SECRET_EMOJI_SIZE,
  SHADOW_COLOUR,
  STAND_Z,
  SWAY,
  SWAY_RATE,
  addCubbyLights,
  HULL_LINE,
  buildCubbyThing,
  disposeCubbyThing,
  hashPhase,
  shelfThingId,
  silhouette,
  type CubbyThing,
} from './dexCubby';
import { BEHIND_HULLS, inkHullMaterial, setHullLine } from './inkHull';
import { secretIsEmoji, type ShelfThing } from './dexShelfModels';
import { cubbyAbove, cubbyAt, layoutShelf, starAt, type LayoutCubby, type LayoutSection, type ShelfLayout } from './dexShelfLayout';
import { SHELF_COLOURS, paintEmoji, paintSection, plateStrength, plateWrapper, type PaintedSection } from './dexShelfPaint';
import { ShelfScroll } from './dexShelfScroll';
import type { IconName } from '../core/icons';
import { notToon } from '../art/style/notToon';

/**
 * **The Cute-o-dex's shelf, all of it in 3D** (Jim, 16 Dec 2026: *"a 3d display
 * of every item you've collected on a shelf with square spaces"*; and 21 Dec:
 * *"I think instead it should be the whole shelf rendered with three.js, they
 * wobble about when scrolling and don't stay in sync with the dom"*).
 *
 * One three.js scene in one canvas: every bookcase, every cubby and its frame,
 * the things standing in them as their real models, and their name plates. It
 * used to be DOM cubbies over a canvas that drew each one's inside at the
 * button's rectangle — and the page scrolls off the main thread, so the insides
 * were drawn a frame or more behind their frames and swam about under a finger
 * (measured: up to 76 px). Now nothing tracks the page at all. The shelf scrolls
 * itself ({@link ShelfScroll}) in the same frame that draws it, so a frame and
 * the thing in it are drawn by one camera at one moment and cannot disagree.
 *
 * **The camera and the page agree to the pixel.** The shelf's front stands at
 * z = 0, laid out in CSS pixels (`dexShelfLayout.ts`), and the camera stands
 * back exactly far enough that one world unit there is one CSS pixel. So a
 * finger moves the front exactly as far as it moved, a tap is mapped to a cubby
 * by a ray to that plane, and the name plates (`dexShelfPaint.ts`) are painted
 * texel for pixel at the TEXT RULE's sizes. Behind the front it is real
 * perspective: the cubbies are boxes, seen a little from below near the top of
 * the view and a little from above near the bottom, like a bookcase.
 *
 * **The HIGHLIGHT RULE in 3D, with the park's own machinery**: whatever the
 * pointer is over, and the cubby chosen, wear the inverted-hull rainbow shell
 * the park's interactables wear (`art/effects/rainbowOutline.ts`) — a secret,
 * which is an emoji rather than a model, the park's fallback rainbow ring — and
 * a tap fires the park's own activation flash (`art/effects/rainbowRing.ts`).
 *
 * **Cost.** One WebGL context, built once and kept (browsers cap how many may
 * be alive), drawing only while the book is open ({@link setRunning}). Each
 * section is three draw calls (its wood, its cubbies' insides, its painted
 * words); only sections and things in view are drawn, and models are built a
 * few a frame as they come into view and kept for next time.
 *
 * Things not found yet stand in their cubbies as **silhouettes**: the real
 * model, every material swapped for one flat shadow colour, so the shape is
 * still a clue.
 *
 * Loaded on demand, the first time the book opens (`CuteODex`): it is not part
 * of the park's boot (`check:boot-chunk`).
 */

/** One cubby the shelf has: what is in it and what its plate says. */
export interface ShelfCubbySpec {
  /** The collection key. */
  readonly id: string;
  /** Its plate: the thing's name, or "???". */
  readonly label: string;
  readonly thing: ShelfThing;
  readonly found: boolean;
  /** Worn, held or following her: its frame and plate are pink. */
  readonly inUse: boolean;
  /** Found since she last looked: it says "New!" over its space. */
  readonly fresh: boolean;
}

/** One section's bookcase. */
export interface ShelfSectionSpec {
  readonly key: string;
  readonly title: string;
  /** Shown before the title when there is no picture yet. */
  readonly glyph: IconName;
  /** A `data:` URL of the heading's picture — the first thing found in it — or `null`. */
  readonly picture: string | null;
  /** "3/10", or `null` for a shelf that does not count (the keepsakes). */
  readonly tally: string | null;
  /** Its heading carries a ⭐ to press — the books', once every picture book is read. */
  readonly star: boolean;
  /** The back wall's colour — each bookcase has its own pastel. */
  readonly wall: number;
  readonly cubbies: readonly ShelfCubbySpec[];
}

export interface ShelfEvents {
  /** A cubby was tapped or clicked. */
  pick(id: string): void;
  /** A section heading's ⭐ was. */
  star(sectionKey: string): void;
}

/** What is under the pointer: a cubby's id, or a heading's ⭐ as this and the section's key. */
const STAR = 'star:';

/** A rectangle on the page, CSS pixels from its top left. */
export interface ScreenRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/**
 * The camera's distance from the shelf's front, as a multiple of the view's
 * longer side. Further is flatter; nearer shows more of each cubby's inside,
 * and hides more of a thing near the top or bottom of the view behind its lip.
 */
const CAMERA_DISTANCE = 1.7;
/** See {@link CUBBY_DEPTH}'s budget note in `DexShelfView`'s history: a few models a frame. */
const BUILDS_PER_FRAME = 6;
/** A finger that moves this far (in root-scale units) is dragging the shelf, and never taps. */
const TAP_SLOP = 0.45;
/** Faster than this (px/s) when a finger lands, and the shelf was flying: the touch only stops it. */
const STOP_TAP_SPEED = 40;
/** The fallback ring round a secret's emoji, as a fraction of the opening. */
const RING_RADIUS = 0.36;
/** The highlight ring's rim, as a fraction of its radius — `Highlights`' `RING_INNER`. */
const RING_INNER = 0.84;
/** The activation flash, in cubbies: the hop ring's own size is metres, and a cubby is about one. */
const FLASH_SCALE = 0.3;
/** The device pixel ratio the shelf draws at — its words are page text, so up to a phone's own 3. */
const MAX_SHELF_DPR = 3;

/** A model built for one cubby. */
interface Placed extends CubbyThing {
  /** Hop phase, 0 at rest. */
  hop: number;
  /** Per-thing offset into the sway, so a row does not rock in unison. */
  readonly phase: number;
  /** The rainbow shell, built the first time it is highlighted. */
  shell: HighlightShell | null | undefined;
}

/** A secret's emoji, standing in its cubby. */
interface Emoji {
  readonly mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  readonly texture: CanvasTexture;
}

interface BuiltSection {
  readonly layout: LayoutSection;
  readonly group: Group;
  readonly face: Mesh;
  readonly inside: Mesh;
  readonly words: Mesh<BufferGeometry, MeshBasicMaterial>;
  readonly painted: PaintedSection;
  /** Checks only: every opening as a flat block, built the first time the instrument is on. */
  probeInside: Mesh | null;
}

/** How deep each cubby's frame is: a hair, so it never shares a plane with the insides behind it. */
const lipDepth = (frame: number): number => -Math.max(1, frame * 0.25);

interface BuiltCubby {
  readonly spec: ShelfCubbySpec;
  readonly layout: LayoutCubby;
  /** Stands at the bottom middle of the opening, scaled to it: a cubby's own units inside. */
  readonly slot: Group;
  /** The model's cache key. */
  readonly modelKey: string;
}

/** One highlight on screen: a shell or a ring, as `Highlights`' own slot, and the rim round its cubby. */
interface HighlightSlot {
  readonly shell: Mesh;
  readonly ring: Mesh;
  readonly rim: Mesh;
}

/**
 * The rainbow rim round a chosen or pointed-at cubby: the page's own
 * HIGHLIGHT ring (`style.css`, `--lgp-highlight-width`), which every cubby
 * wore when it was a button — drawn here in 3D, on the shelf's front, so it
 * reads on any thing inside, a thin snake as well as a round bunny.
 */
const RIM_BAND_SLANT = Math.tan((25 * Math.PI) / 180);

export class DexShelfView {
  readonly canvas: HTMLCanvasElement;
  private readonly host: HTMLElement;
  private readonly events: ShelfEvents;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(30, 1, 1, 4000);
  private readonly world = new Group();
  /** The wood: frames, bookcases and the cubbies' insides, coloured per vertex. */
  private readonly woodMaterial: MeshToonMaterial;
  /** One flat shadow colour for every silhouette; shared, so `disposeTree` leaves it. */
  private readonly shadow = markShared(notToon('shadow', new MeshBasicMaterial({ color: SHADOW_COLOUR })));
  private readonly disguise = (root: Object3D): void => silhouette(root, this.shadow);
  /** The ink line round everything she has found, in place of its own edges. */
  private readonly ink = inkHullMaterial();
  private readonly highlightMaterial: MeshBasicMaterial;
  /** The rim's: the same sweeping strip, flat on the front. */
  private readonly rimMaterial: MeshBasicMaterial;
  /** A rim for each cubby size, built when first worn. */
  private readonly rims = new Map<string, BufferGeometry>();
  private readonly ringMaterial: MeshBasicMaterial;
  private readonly ringGeometry = rainbowRingGeometry(RING_INNER, 1);
  private readonly highlights: HighlightSlot[] = [];
  private readonly flashSpace = new Group();
  private readonly rings = createRainbowRings();
  private readonly sparks = createRainbowSparks();
  private readonly scroll = new ShelfScroll();
  private readonly raycaster = new Raycaster();
  private readonly front = new Plane(new Vector3(0, 0, 1), 0);
  private readonly resizeObserver: ResizeObserver;

  private specs: readonly ShelfSectionSpec[] = [];
  private specsChanged = true;
  private layout: ShelfLayout | null = null;
  private sections: BuiltSection[] = [];
  private readonly cubbies = new Map<string, BuiltCubby>();
  /** Built models, by {@link modelKey}. Kept while the book is shut, so it reopens instantly. */
  private readonly placed = new Map<string, Placed | null>();
  private readonly emojis = new Map<string, Emoji>();
  /** Heading pictures, decoded, by `data:` URL. */
  private readonly pictures = new Map<string, HTMLImageElement | null>();

  private chosenId: string | null = null;
  private hoverId: string | null = null;
  private heldId: string | null = null;
  /** Asked to bring a cubby into view before there was a layout to find it in. */
  private pendingReveal: { id: string; block: 'nearest' | 'center'; smooth: boolean } | null = null;

  private pointerId: number | null = null;
  private downX = 0;
  private downY = 0;
  private dragging = false;
  /** The finger landed on a moving shelf: it stops it, and is not a tap. */
  private stoppedIt = false;

  private width = 0;
  private height = 0;
  private dpr = 1;
  private unit = 0;
  private family = 'sans-serif';
  private rafHandle: number | null = null;
  private lastTime: number | null = null;
  private elapsed = 0;
  private disposed = false;
  /** The canvas is down to one pixel, the book being shut. */
  private shrunk = false;

  /** Checks only: the cubbies' insides drawn flat magenta, shifted by this many px — see {@link probe}. */
  private instrument: { readonly offset: number; readonly magenta: MeshBasicMaterial; readonly flat: MeshBasicMaterial } | null = null;
  /** Checks only: how long each frame's work took, in ms. */
  private readonly frameMs: number[] = [];

  constructor(host: HTMLElement, events: ShelfEvents) {
    this.host = host;
    this.events = events;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'dex-shelf-canvas';
    this.canvas.setAttribute('aria-hidden', 'true');
    host.append(this.canvas);

    this.dpr = shelfPixelRatio();
    this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: this.dpr < 2.5, alpha: true });
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.outputColorSpace = SRGBColorSpace;
    // The park's own choice (`Engine`): keeps the toy colours saturated.
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.setClearColor(0x000000, 0);

    this.woodMaterial = toonMaterial(0xffffff);
    this.woodMaterial.vertexColors = true;

    // The park's own rainbow shell material, on its own copy of the strip so
    // its sweep can run while the park's is held still behind the book.
    this.highlightMaterial = createRainbowOutlineMaterial();
    this.highlightMaterial.map = rainbowStripTexture().clone();
    this.ringMaterial = notToon('marker', new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false }));
    this.rimMaterial = notToon('marker', new MeshBasicMaterial({ map: this.highlightMaterial.map, toneMapped: false }));
    for (let i = 0; i < 2; i += 1) {
      const shell = decal(new Mesh(new BufferGeometry(), this.highlightMaterial));
      shell.geometry.setAttribute('position', new BufferAttribute(new Float32Array(0), 3));
      shell.renderOrder = 3;
      shell.visible = false;
      shell.matrixAutoUpdate = false;
      shell.matrixWorldAutoUpdate = false;
      const ring = decal(new Mesh(this.ringGeometry, this.ringMaterial));
      ring.renderOrder = 3;
      ring.visible = false;
      const rim = decal(new Mesh(new BufferGeometry(), this.rimMaterial));
      rim.renderOrder = 3;
      rim.visible = false;
      this.scene.add(shell);
      this.highlights.push({ shell, ring, rim });
    }

    // The flash faces the viewer: the hop ring lies on the ground, and here
    // the "ground" is the shelf's front.
    // flat-ok: the shelf's own little scene, not the park; the flash faces the viewer in that frame.
    this.flashSpace.rotation.x = Math.PI / 2;
    this.flashSpace.add(this.rings.root, this.sparks.root);
    this.scene.add(this.world, this.flashSpace);
    addCubbyLights(this.scene);

    this.canvas.style.touchAction = 'none';
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerCancel);
    this.canvas.addEventListener('pointerleave', this.onPointerLeave);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.resizeObserver = new ResizeObserver(() => this.measure());
    this.resizeObserver.observe(host);
    void document.fonts?.ready.then(() => this.repaint());
    document.fonts?.addEventListener('loadingdone', this.repaint);
  }

  /** The whole shelf, in order. Rebuilt only when something on it changed. */
  setShelf(specs: readonly ShelfSectionSpec[]): void {
    if (sameShelf(specs, this.specs)) return;
    this.specs = specs;
    this.specsChanged = true;
    for (const spec of specs) if (spec.picture !== null) this.loadPicture(spec.picture);
    this.rebuild();
  }

  /** The cubby chosen — ringed in rainbow, the one `E` will use — or none. */
  setChosen(id: string | null): void {
    this.chosenId = id;
  }

  /** The thing in this cubby has just been chosen: it hops and spins round once. */
  celebrate(id: string, flash: boolean): void {
    const cubby = this.cubbies.get(id);
    if (!cubby) return;
    const placed = this.placed.get(cubby.modelKey);
    if (placed) placed.hop = 1;
    if (flash) this.flash(cubby);
  }

  /** The new things she has had the whole of on the screen. */
  readonly looked = new Set<string>();

  /** Draws this cubby empty while its thing is out of it — flying home from `DexReveal`'s look at it — or every cubby full with `null`. */
  hold(id: string | null): void {
    this.heldId = id;
  }

  /**
   * Brings a cubby into view: `nearest` scrolls only as far as it takes,
   * `center` puts it in the middle. Smooth glides; otherwise it jumps.
   */
  reveal(id: string, block: 'nearest' | 'center', smooth: boolean): void {
    // The card may have just changed round the shelf — choosing a thing fills
    // the tray under it — and the observer that would say so has not run yet.
    this.measure();
    const cubby = this.cubbies.get(id);
    if (!cubby || this.height <= 0) {
      this.pendingReveal = { id, block, smooth };
      return;
    }
    this.pendingReveal = null;
    const cell = cubby.layout.cell;
    const top = this.scroll.pos;
    const margin = this.unit * 0.5;
    let target = top;
    if (block === 'center') target = cell.y + cell.h / 2 - this.height / 2;
    else if (cell.y - margin < top) target = cell.y - margin;
    else if (cell.y + cell.h + margin > top + this.height) target = cell.y + cell.h + margin - this.height;
    this.scroll.glideTo(now(), target, smooth ? 0.28 : 0);
  }

  /** Scrolls by a page — PageUp/PageDown. */
  page(direction: number): void {
    this.scroll.glideTo(now(), this.scroll.pos + direction * this.height * 0.85, 0.3);
  }

  /** The cubby one shelf up (-1) or down (+1) from `id`, by where they stand. */
  neighbour(id: string, dy: number): string | null {
    const cubby = this.cubbies.get(id);
    if (!cubby || !this.layout) return null;
    return cubbyAbove(this.layout, cubby.layout, dy)?.id ?? null;
  }

  /**
   * Where `DexReveal` should draw a thing so it lands
   * exactly where — and the size — this cubby draws it: the square the reveal's
   * own square-on camera would need, centred on where this camera sees the
   * thing stand. `null` while the cubby is not laid out.
   */
  homeRect(id: string): ScreenRect | null {
    const cubby = this.cubbies.get(id);
    if (!cubby || this.height <= 0) return null;
    const bounds = this.canvas.getBoundingClientRect();
    const opening = cubby.layout.opening;
    const depth = -STAND_Z * opening.w;
    const distance = this.cameraDistance();
    // This camera's size, per cubby unit, at the depth the thing stands —
    // the reveal's camera then shrinks the same depth by its own perspective,
    // so its square is that much bigger.
    const perspective = distance / (distance + depth);
    const side = opening.w * perspective * ((CUBBY_CAMERA_DISTANCE - STAND_Z) / CUBBY_CAMERA_DISTANCE);
    // Where this camera sees the middle of the thing's stand.
    const midX = opening.x + opening.w / 2 - this.width / 2;
    const midY = opening.y + opening.h / 2 - (this.scroll.pos + this.height / 2);
    const x = bounds.left + this.width / 2 + midX * perspective;
    const y = bounds.top + this.height / 2 + midY * perspective;
    return { x: x - side / 2, y: y - side / 2, w: side, h: side };
  }

  /** Starts or stops drawing — only ever on while the book is open. */
  setRunning(running: boolean): void {
    if (this.disposed) return;
    if (running) {
      if (this.rafHandle !== null) return;
      this.lastTime = null;
      this.measure();
      if (this.shrunk && this.width > 0 && this.height > 0) this.renderer.setSize(this.width, this.height);
      this.shrunk = false;
      this.rafHandle = requestAnimationFrame(this.frame);
      return;
    }
    if (this.rafHandle !== null) cancelAnimationFrame(this.rafHandle);
    this.rafHandle = null;
    this.hoverId = null;
    this.scroll.stop();
    // A shut book is not drawn: its buffers go back to the phone, and
    // everything built stays, so it reopens as fast.
    this.renderer.setSize(1, 1, false);
    this.shrunk = true;
  }

  dispose(): void {
    this.setRunning(false);
    this.disposed = true;
    this.resizeObserver.disconnect();
    document.fonts?.removeEventListener('loadingdone', this.repaint);
    for (const section of this.sections) this.disposeSection(section);
    this.sections = [];
    for (const placed of this.placed.values()) if (placed) this.disposePlaced(placed);
    this.placed.clear();
    for (const emoji of this.emojis.values()) disposeEmoji(emoji);
    this.emojis.clear();
    for (const slot of this.highlights) slot.shell.geometry.dispose();
    this.ringGeometry.dispose();
    this.ringMaterial.dispose();
    for (const rim of this.rims.values()) rim.dispose();
    this.rimMaterial.dispose();
    this.highlightMaterial.map?.dispose();
    this.highlightMaterial.dispose();
    this.rings.dispose();
    this.sparks.dispose();
    this.woodMaterial.dispose();
    this.shadow.dispose();
    this.ink.dispose();
    this.instrument?.magenta.dispose();
    this.instrument?.flat.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }

  /**
   * **For the checks, never the game**: where each cubby is on screen, what
   * its plate was painted as, and the measuring instrument — see
   * `scripts/measure-dex-scroll-sync.mts` and `check:book-reader`.
   */
  probe(): ShelfProbe {
    return {
      ready: () => this.layout !== null && this.height > 0 && this.sections.length > 0,
      cubby: (id) => {
        const cubby = this.cubbies.get(id);
        const section = cubby ? this.sections[cubby.layout.section] : undefined;
        const plate = section?.painted.plates.get(id);
        const strength = section ? plateStrength(section.painted, id) : null;
        if (!cubby || !plate || strength === null) return null;
        return {
          found: cubby.spec.found,
          words: plate.words,
          plateStrength: strength,
          shelf: this.specs[cubby.layout.section]?.title ?? '',
          extras: section ? section.painted.quads.length - 1 - section.painted.plates.size - (this.specs[cubby.layout.section]?.cubbies.filter((one) => one.fresh).length ?? 0) : 0,
          fresh: cubby.spec.fresh,
        };
      },
      plateStrengthIf: (id, found) => {
        // The same section painted again with this one thing marked otherwise, read the same way.
        const cubby = this.cubbies.get(id);
        const section = cubby ? this.sections[cubby.layout.section] : undefined;
        const spec = cubby ? this.specs[cubby.layout.section] : undefined;
        if (!section || !spec) return null;
        const marked = { ...spec, cubbies: spec.cubbies.map((each) => (each.id === id ? { ...each, found } : each)) };
        return plateStrength(this.paint(section.layout, marked), id);
      },
      openingRect: (id) => {
        const cubby = this.cubbies.get(id);
        if (!cubby || this.height <= 0) return null;
        const bounds = this.canvas.getBoundingClientRect();
        const o = cubby.layout.opening;
        return { x: bounds.left + o.x, y: bounds.top + o.y - this.scroll.pos, w: o.w, h: o.h };
      },
      scrollTo: (id) => this.reveal(id, 'center', false),
      scrollPos: () => this.scroll.pos,
      instrument: (on, offset) => this.setInstrument(on, offset),
      geometry: () => {
        const bounds = this.canvas.getBoundingClientRect();
        const xs = [...new Set((this.layout?.cubbies ?? []).map((c) => Math.round(bounds.left + c.opening.x + c.opening.w / 2)))];
        return {
          top: bounds.top,
          bottom: bounds.top + this.height,
          xs,
          cx: bounds.left + this.width / 2,
          cy: bounds.top + this.height / 2,
          height: this.height,
        };
      },
      frameTimes: () => this.frameMs.splice(0),
      drawCalls: () => this.renderer.info.render.calls,
    };
  }

  // -------------------------------------------------------------- the frame

  private readonly frame = (time: number): void => {
    if (this.disposed) return;
    this.rafHandle = requestAnimationFrame(this.frame);
    const started = performance.now();
    const dt = this.lastTime === null ? 0 : Math.min(0.1, (time - this.lastTime) / 1000);
    this.lastTime = time;
    this.elapsed += dt;
    this.draw(dt);
    if (this.frameMs.length < 2000) this.frameMs.push(performance.now() - started);
  };

  private draw(dt: number): void {
    if (this.width <= 0 || this.height <= 0 || !this.layout) return;
    this.scroll.step(now());
    const scrollTop = this.scroll.pos;

    // The camera: square on to the front, one world unit a CSS pixel there.
    this.camera.position.set(this.width / 2, -(scrollTop + this.height / 2), this.cameraDistance());
    this.camera.updateMatrixWorld();
    setHullLine(this.ink, HULL_LINE * this.layout.opening, this.height);

    // Only what is in view (and a cubby's height either side, for the
    // perspective at the edges) is drawn at all.
    const margin = this.layout.opening * 1.5;
    const viewTop = scrollTop - margin;
    const viewBottom = scrollTop + this.height + margin;
    for (const section of this.sections) {
      section.group.visible = section.layout.bottom > viewTop && section.layout.top < viewBottom;
    }

    let builds = 0;
    for (const cubby of this.cubbies.values()) {
      const cell = cubby.layout.cell;
      const visible = cell.y + cell.h > viewTop && cell.y < viewBottom;
      cubby.slot.visible = visible;
      if (!visible) continue;
      if (cubby.spec.fresh && cell.y >= scrollTop && cell.y + cell.h <= scrollTop + this.height) this.looked.add(cubby.spec.id);
      const held = cubby.spec.id === this.heldId;
      if (secretIsEmoji(cubby.spec.thing)) {
        const emoji = this.emojis.get(cubby.modelKey);
        if (emoji) emoji.mesh.visible = !held && !this.instrument;
        continue;
      }
      // Not built yet (this frame's budget is spent, or a body is still
      // loading): the empty cubby is drawn, and the thing arrives in it later.
      let placed = this.placed.get(cubby.modelKey);
      if (placed === undefined && builds < BUILDS_PER_FRAME) {
        const built = buildCubbyThing(cubby.spec.thing, cubby.spec.found ? this.ink : this.disguise);
        if (built !== 'wait') {
          builds += 1;
          placed = built ? { ...built, hop: 0, phase: hashPhase(cubby.modelKey), shell: undefined } : null;
          this.placed.set(cubby.modelKey, placed);
          if (placed && cubby.spec.id === this.chosenId) placed.hop = 1;
        }
      }
      if (!placed) continue;
      if (placed.pivot.parent !== cubby.slot) cubby.slot.add(placed.pivot);
      placed.pivot.visible = !held && !this.instrument;
      this.pose(placed, dt);
    }

    this.updateHighlights(dt);
    this.rings.update(dt > 0 ? dt : 1 / 60);
    this.sparks.update(dt > 0 ? dt : 1 / 60);

    if (this.pendingReveal) this.reveal(this.pendingReveal.id, this.pendingReveal.block, this.pendingReveal.smooth);
    this.renderer.render(this.scene, this.camera);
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

  /** The chosen cubby and the one under the pointer wear the rainbow. */
  private updateHighlights(dt: number): void {
    const map = this.highlightMaterial.map;
    if (map) map.offset.x = (map.offset.x - dt * SWEEP_SPEED) % 1;
    const targets = [this.chosenId, this.hoverId === this.chosenId ? null : this.hoverId];
    targets.forEach((id, index) => {
      const slot = this.highlights[index];
      if (!slot) return;
      slot.shell.visible = false;
      slot.ring.visible = false;
      slot.rim.visible = false;
      if (id?.startsWith(STAR) && !this.instrument) {
        // A heading's ⭐ is painted, flat: the ring goes round it.
        const section = this.sections.find((each) => `${STAR}${each.layout.key}` === id);
        const star = section?.layout.star;
        if (!section || !star || !section.group.visible) return;
        if (slot.ring.parent !== section.group) section.group.add(slot.ring);
        slot.ring.position.set(star.x + star.w / 2, -(star.y + star.h / 2), 1);
        slot.ring.scale.setScalar(star.w / 2 + this.unit * 0.2);
        slot.ring.visible = true;
        return;
      }
      const cubby = id === null || this.instrument ? undefined : this.cubbies.get(id);
      if (!cubby || !cubby.slot.visible) return;
      this.wearRim(slot.rim, cubby);
      if (id === this.heldId) return;
      const placed = this.placed.get(cubby.modelKey);
      if (placed) {
        placed.shell ??= buildHighlightShell(placed.pivot);
        if (placed.shell) {
          if (slot.shell.geometry !== placed.shell.geometry) slot.shell.geometry = placed.shell.geometry;
          placed.pivot.updateWorldMatrix(true, false);
          slot.shell.matrix.copy(placed.pivot.matrixWorld);
          slot.shell.matrixWorld.copy(placed.pivot.matrixWorld);
          slot.shell.visible = true;
          return;
        }
      }
      // Nothing solid to hug — a secret's emoji, or a model still on its way:
      // the park's own fallback, a rainbow ring, here round the middle of the space.
      if (slot.ring.parent !== cubby.slot) cubby.slot.add(slot.ring);
      slot.ring.position.set(0, 0.5, -0.03);
      slot.ring.scale.setScalar(RING_RADIUS);
      slot.ring.visible = true;
    });
  }

  /** Puts a highlight's rim round a cubby's whole space, just in front of its frame. */
  private wearRim(rim: Mesh, cubby: BuiltCubby): void {
    const section = this.sections[cubby.layout.section];
    if (!section) return;
    const cell = cubby.layout.cell;
    const width = this.rimWidth();
    const key = `${cell.w}x${cell.h}x${width}`;
    let geometry = this.rims.get(key);
    if (!geometry) {
      geometry = rimGeometry(cell.w, cell.h, width);
      this.rims.set(key, geometry);
    }
    rim.geometry = geometry;
    if (rim.parent !== section.group) section.group.add(rim);
    rim.position.set(cell.x, -cell.y, 1.5);
    rim.visible = true;
  }

  /** `--lgp-highlight-width`, the page's own ring width, in CSS px. */
  private rimWidth(): number {
    const raw = getComputedStyle(this.host).getPropertyValue('--lgp-highlight-width').trim();
    const value = Number.parseFloat(raw);
    if (!Number.isFinite(value) || value <= 0) return this.unit * 0.14;
    const px = raw.endsWith('rem') ? value * this.unit : value;
    return Math.max(1 / this.dpr, Math.round(px * this.dpr) / this.dpr);
  }

  /** "You touched it": the park's activation flash, radiating off the cubby's front. */
  private flash(cubby: BuiltCubby): void {
    const opening = cubby.layout.opening;
    this.flashAt(opening.x + opening.w / 2, opening.y + opening.h / 2, opening.w);
  }

  /** The flash, sized to a thing `size` px across, centred on a point of the shelf's front. */
  private flashAt(x: number, y: number, size: number): void {
    this.flashSpace.scale.setScalar(size * FLASH_SCALE);
    this.flashSpace.updateMatrixWorld(true);
    const at = this.flashSpace.worldToLocal(new Vector3(x, -y, 4));
    this.rings.burst(at.x, at.y, at.z, 1);
    this.sparks.burst(at.x, at.y, at.z, 1.2);
  }

  // -------------------------------------------------------------- building

  /** Reads the host's size and the root scale; relays the shelf out when either changed. */
  private measure(): void {
    if (this.disposed) return;
    // The layout size, which a transform (the card's pop as it opens) does not change.
    const width = this.host.clientWidth;
    const height = this.host.clientHeight;
    const bounds = this.host.getBoundingClientRect();
    const dpr = shelfPixelRatio();
    const unit = uiUnitPx();
    const family = getComputedStyle(this.host).fontFamily || 'sans-serif';
    if (width === this.width && height === this.height && dpr === this.dpr && unit === this.unit && family === this.family) {
      this.snapToDevicePixels(bounds);
      return;
    }
    const relayout = width !== this.width || dpr !== this.dpr || unit !== this.unit || family !== this.family;
    this.width = width;
    this.height = height;
    this.unit = unit;
    this.family = family;
    if (dpr !== this.dpr) {
      this.dpr = dpr;
      this.renderer.setPixelRatio(dpr);
    }
    if (width > 0 && height > 0) this.renderer.setSize(width, height);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.fov = (2 * Math.atan(height / 2 / this.cameraDistance()) * 180) / Math.PI;
    this.camera.near = this.cameraDistance() * 0.25;
    this.camera.far = this.cameraDistance() * 2 + width;
    this.camera.updateProjectionMatrix();
    this.snapToDevicePixels(bounds);
    if (relayout) this.specsChanged = true;
    this.rebuild();
  }

  /**
   * Nudges the canvas onto the device pixel grid: the card sits wherever the
   * page centres it, which is rarely on a whole pixel, and a canvas straddling
   * pixels is resampled — the plates would blur.
   */
  private snapToDevicePixels(bounds: DOMRect): void {
    const ratio = window.devicePixelRatio || 1;
    const dx = ((bounds.left * ratio) % 1) / ratio;
    const dy = ((bounds.top * ratio) % 1) / ratio;
    this.canvas.style.transform = dx || dy ? `translate(${-dx}px, ${-dy}px)` : '';
  }

  private cameraDistance(): number {
    return Math.max(this.width, this.height, 1) * CAMERA_DISTANCE;
  }

  private readonly repaint = (): void => {
    this.specsChanged = true;
    this.rebuild();
  };

  /** Lays the shelf out again and rebuilds every section — on a change to it, or to the screen. */
  private rebuild(): void {
    if (this.disposed || !this.specsChanged || this.width <= 0 || this.unit <= 0) return;
    this.specsChanged = false;
    const style = { unit: this.unit, dpr: this.dpr, family: this.family };
    const layout = layoutShelf(
      this.specs.map((spec) => ({ key: spec.key, star: spec.star, cubbies: spec.cubbies.map(({ id, label }) => ({ id, label })) })),
      { unit: this.unit, width: this.width, dpr: this.dpr, wrap: plateWrapper(style) },
    );
    this.layout = layout;

    for (const section of this.sections) this.disposeSection(section);
    for (const cubby of this.cubbies.values()) {
      // The models are kept (they are the expensive part); only their slots go.
      for (const child of [...cubby.slot.children]) cubby.slot.remove(child);
    }
    this.cubbies.clear();
    this.sections = [];

    const wantedModels = new Set<string>();
    layout.sections.forEach((laid, index) => {
      const spec = this.specs[index];
      if (!spec) return;
      const section = this.buildSection(laid, spec);
      this.sections.push(section);
      laid.cubbies.forEach((cell, at) => {
        const cubbySpec = spec.cubbies[at];
        if (!cubbySpec) return;
        const modelKey = `${shelfThingId(cubbySpec.thing)}:${cubbySpec.found ? 'found' : 'hidden'}`;
        wantedModels.add(modelKey);
        const slot = new Group();
        slot.position.set(cell.opening.x + cell.opening.w / 2, -(cell.opening.y + cell.opening.h), 0);
        slot.scale.setScalar(cell.opening.w);
        section.group.add(slot);
        const cubby: BuiltCubby = { spec: cubbySpec, layout: cell, slot, modelKey };
        this.cubbies.set(cubbySpec.id, cubby);
        if (secretIsEmoji(cubbySpec.thing)) slot.add(this.emojiFor(cubby).mesh);
      });
    });

    // Models nothing wants any more are thrown away.
    for (const [key, placed] of this.placed) {
      if (wantedModels.has(key)) continue;
      if (placed) this.disposePlaced(placed);
      this.placed.delete(key);
    }
    for (const [key, emoji] of this.emojis) {
      if (wantedModels.has(key)) continue;
      disposeEmoji(emoji);
      this.emojis.delete(key);
    }

    this.scroll.setRange(layout.height - this.height, this.height, this.dpr);
    if (this.instrument) this.applyInstrument();
  }

  /** A section's heading and plates, painted at this screen's scale. */
  private paint(laid: LayoutSection, spec: ShelfSectionSpec): PaintedSection {
    const picture = spec.picture ? (this.pictures.get(spec.picture) ?? null) : null;
    return paintSection(
      laid,
      {
        title: spec.title,
        picture,
        glyph: spec.glyph,
        tally: spec.tally,
        cubbies: spec.cubbies,
      },
      { unit: this.unit, dpr: this.dpr, family: this.family },
    );
  }

  private buildSection(laid: LayoutSection, spec: ShelfSectionSpec): BuiltSection {
    const group = new Group();
    const opening = this.layout?.opening ?? 1;
    const frame = this.layout?.frame ?? 1;
    const edge = this.layout?.caseEdge ?? 1;
    const depth = opening * CUBBY_DEPTH;

    // The wood you see from the front: the bookcase's edge, deep enough to be
    // its sides; every cubby's frame; and plain wood where a row runs out.
    const face = new Boxes();
    const box = laid.bookcase;
    const back = -(depth + frame);
    face.box(box.x, box.y, back, box.x + box.w, box.y + edge, 0, SHELF_COLOURS.caseWood);
    face.box(box.x, box.y + box.h - edge, back, box.x + box.w, box.y + box.h, 0, SHELF_COLOURS.caseWood);
    face.box(box.x, box.y + edge, back, box.x + edge, box.y + box.h - edge, 0, SHELF_COLOURS.caseWood);
    face.box(box.x + box.w - edge, box.y + edge, back, box.x + box.w, box.y + box.h - edge, 0, SHELF_COLOURS.caseWood);
    if (laid.filler) {
      const f = laid.filler;
      face.box(f.x, f.y, back, f.x + f.w, f.y + f.h, 0, SHELF_COLOURS.caseWood);
    }
    const lip = lipDepth(frame);
    laid.cubbies.forEach((cell, at) => {
      const colour = spec.cubbies[at]?.inUse ? SHELF_COLOURS.frameInUse : SHELF_COLOURS.frame;
      const c = cell.cell;
      face.box(c.x, c.y, lip, c.x + c.w, c.y + frame, 0, colour);
      face.box(c.x, c.y + c.h - frame, lip, c.x + c.w, c.y + c.h, 0, colour);
      face.box(c.x, c.y + frame, lip, c.x + frame, c.y + c.h - frame, 0, colour);
      face.box(c.x + c.w - frame, c.y + frame, lip, c.x + c.w, c.y + c.h - frame, 0, colour);
    });

    // The insides: floor, ceiling, two sides and a back, open at the front —
    // the walls exactly as thick as the frame in front of them, so a cubby's
    // wall never shows in the next one.
    const inside = new Boxes();
    const front = lip * 0.5;
    laid.cubbies.forEach((cell) => {
      const o = cell.opening;
      inside.box(o.x - frame, o.y - frame, -depth, o.x + o.w + frame, o.y, front, PALETTE.woodLight);
      inside.box(o.x - frame, o.y + o.h, -depth, o.x + o.w + frame, o.y + o.h + frame, front, PALETTE.woodLight);
      inside.box(o.x - frame, o.y, -depth, o.x, o.y + o.h, front, PALETTE.woodLight);
      inside.box(o.x + o.w, o.y, -depth, o.x + o.w + frame, o.y + o.h, front, PALETTE.woodLight);
      inside.box(o.x - frame, o.y - frame, -depth - frame, o.x + o.w + frame, o.y + o.h + frame, -depth, spec.wall);
    });

    const faceMesh = new Mesh(face.geometry(), this.woodMaterial);
    const insideMesh = new Mesh(inside.geometry(), this.woodMaterial);
    faceMesh.renderOrder = insideMesh.renderOrder = BEHIND_HULLS;

    // The words: the heading and the plates, painted.
    const painted = this.paint(laid, spec);
    const texture = new CanvasTexture(painted.canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.generateMipmaps = false;
    texture.minFilter = LinearFilter;
    texture.magFilter = LinearFilter;
    const words = new Mesh(
      quads(painted),
      notToon('picture', new MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false, depthWrite: false })),
    );
    words.renderOrder = 1;
    group.add(faceMesh, insideMesh, words);
    this.world.add(group);
    return { layout: laid, group, face: faceMesh, inside: insideMesh, words, painted, probeInside: null };
  }

  private emojiFor(cubby: BuiltCubby): Emoji {
    const existing = this.emojis.get(cubby.modelKey);
    if (existing) return existing;
    const thing = cubby.spec.thing;
    const icon: IconName = thing.kind === 'secret' ? thing.secret.icon : 'sparkle';
    const size = cubby.layout.opening.w * SECRET_EMOJI_SIZE;
    const canvas = paintEmoji(icon, size, this.dpr, !cubby.spec.found);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    // The painted square is 1.3 times the glyph, centred in the space.
    const mesh = new Mesh(
      new PlaneGeometry(SECRET_EMOJI_SIZE * 1.3, SECRET_EMOJI_SIZE * 1.3),
      notToon('picture', new MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false, depthWrite: false })),
    );
    mesh.position.set(0, 0.5, -0.04);
    mesh.renderOrder = 2;
    const emoji = { mesh, texture };
    this.emojis.set(cubby.modelKey, emoji);
    return emoji;
  }

  private loadPicture(url: string): void {
    if (this.pictures.has(url)) return;
    this.pictures.set(url, null);
    const image = new Image();
    image.src = url;
    image
      .decode()
      .then(() => {
        if (this.disposed) return;
        this.pictures.set(url, image);
        this.repaint();
      })
      .catch(() => undefined);
  }

  private disposeSection(section: BuiltSection): void {
    section.group.removeFromParent();
    section.face.geometry.dispose();
    section.inside.geometry.dispose();
    section.probeInside?.geometry.dispose();
    section.words.geometry.dispose();
    section.words.material.map?.dispose();
    section.words.material.dispose();
  }

  private disposePlaced(placed: Placed): void {
    placed.pivot.removeFromParent();
    placed.shell?.geometry.dispose();
    for (const slot of this.highlights) {
      if (placed.shell && slot.shell.geometry === placed.shell.geometry) {
        slot.shell.geometry = new BufferGeometry();
        slot.shell.visible = false;
      }
    }
    disposeCubbyThing(placed);
  }

  // -------------------------------------------------------------- input

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (this.pointerId !== null || (event.pointerType === 'mouse' && event.button !== 0)) return;
    this.pointerId = event.pointerId;
    this.canvas.setPointerCapture(event.pointerId);
    this.downX = event.clientX;
    this.downY = event.clientY;
    this.dragging = false;
    this.stoppedIt = this.scroll.flingSpeed(now()) > STOP_TAP_SPEED;
    this.scroll.grab(now(), event.clientY);
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointerId) {
      if (event.pointerType === 'mouse' && this.pointerId === null) this.hover(event);
      return;
    }
    if (!this.dragging && Math.hypot(event.clientX - this.downX, event.clientY - this.downY) > TAP_SLOP * this.unit) {
      this.dragging = true;
      this.hoverId = null;
    }
    if (this.dragging) {
      // Every position the browser saw since the last event, so the release
      // speed is the finger's own and not a guess from the last sample.
      const coalesced = event.getCoalescedEvents?.() ?? [];
      for (const each of coalesced.length > 0 ? coalesced : [event]) this.scroll.drag(each.timeStamp / 1000, each.clientY);
    }
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointerId) return;
    this.pointerId = null;
    const tapped = !this.dragging && !this.stoppedIt;
    this.scroll.release(now());
    this.dragging = false;
    if (tapped) {
      const id = this.pick(event.clientX, event.clientY);
      if (id?.startsWith(STAR)) {
        const key = id.slice(STAR.length);
        const star = this.sections.find((section) => section.layout.key === key)?.layout.star;
        if (star) this.flashAt(star.x + star.w / 2, star.y + star.h / 2, star.w);
        this.events.star(key);
      } else if (id !== null) {
        this.events.pick(id);
      }
    }
    if (event.pointerType === 'mouse') this.hover(event);
  };

  private readonly onPointerCancel = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointerId) return;
    this.pointerId = null;
    this.dragging = false;
    this.scroll.release(now());
  };

  private readonly onPointerLeave = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse') return;
    this.hoverId = null;
    this.canvas.style.cursor = '';
  };

  private readonly onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    const lines = event.deltaMode === 1 ? this.unit * 1.5 : event.deltaMode === 2 ? this.height : 1;
    this.scroll.wheel(now(), event.deltaY * lines);
  };

  /** The HIGHLIGHT RULE for a mouse: outlined on hover, and the pointer cursor. */
  private hover(event: PointerEvent): void {
    this.hoverId = this.pick(event.clientX, event.clientY);
    this.canvas.style.cursor = this.hoverId !== null ? 'var(--cursor-press, pointer)' : '';
  }

  /** The cubby under a point on screen: a ray from the camera to the shelf's front. */
  private pick(clientX: number, clientY: number): string | null {
    if (!this.layout || this.width <= 0 || this.height <= 0) return null;
    const bounds = this.canvas.getBoundingClientRect();
    const ndc = new Vector2(((clientX - bounds.left) / bounds.width) * 2 - 1, -((clientY - bounds.top) / bounds.height) * 2 + 1);
    this.camera.position.set(this.width / 2, -(this.scroll.pos + this.height / 2), this.cameraDistance());
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.front, new Vector3());
    if (!hit) return null;
    const star = starAt(this.layout, hit.x, -hit.y);
    if (star) return `${STAR}${star.key}`;
    return cubbyAt(this.layout, hit.x, -hit.y)?.id ?? null;
  }

  // -------------------------------------------------------------- the instrument

  private setInstrument(on: boolean, offset: number): void {
    this.instrument?.magenta.dispose();
    this.instrument?.flat.dispose();
    this.instrument = on
      ? {
          offset,
          magenta: notToon('unseen', new MeshBasicMaterial({ color: 0xff00ff, toneMapped: false })),
          flat: notToon('unseen', new MeshBasicMaterial({ vertexColors: true, toneMapped: false })),
        }
      : null;
    this.applyInstrument();
  }

  /**
   * Draws every cubby's opening as a flat magenta block and the wood in its
   * exact colours, the blocks shifted down by the instrument's offset — the
   * control that proves the measuring script sees a drift when there is one.
   *
   * A block exactly the opening — the rectangle the DOM shelf's canvas drew
   * each inside into — and not the real insides: their walls run a frame's
   * width on behind the frame, so a shift smaller than a frame hides behind
   * it. Measured that way, a 6 px control read 1-2 px.
   */
  private applyInstrument(): void {
    const instrument = this.instrument;
    const front = lipDepth(this.layout?.frame ?? 1) * 0.5;
    for (const section of this.sections) {
      section.inside.visible = !instrument;
      section.face.material = instrument ? instrument.flat : this.woodMaterial;
      if (instrument && !section.probeInside) {
        const blocks = new Boxes();
        for (const cubby of section.layout.cubbies) {
          const o = cubby.opening;
          // Thin, so a block shifted off its frame never shows its own top or bottom in the gap.
          blocks.box(o.x, o.y, front - 0.5, o.x + o.w, o.y + o.h, front, 0xff00ff);
        }
        section.probeInside = new Mesh(blocks.geometry(), instrument.magenta);
        section.group.add(section.probeInside);
      }
      const probe = section.probeInside;
      if (!probe) continue;
      probe.visible = instrument !== null;
      if (instrument) {
        probe.material = instrument.magenta;
        probe.position.y = -instrument.offset;
      }
    }
  }
}

/** What {@link DexShelfView.probe} hands the checks. */
export interface ShelfProbe {
  ready(): boolean;
  /** Its plate's strength is read back off the painted pixels: 1 is full, a missing thing's is faded. */
  cubby(id: string): {
    found: boolean;
    words: string;
    plateStrength: number;
    shelf: string;
    /** Anything painted on its section besides the heading, the name plates and each "New!": nothing should be. */
    extras: number;
    /** It says "New!". */
    fresh: boolean;
  } | null;
  /**
   * The same reading off the same section painted again with this thing
   * marked found or not — the control that proves `cubby`'s reading can see a
   * faded plate.
   */
  plateStrengthIf(id: string, found: boolean): number | null;
  /** The opening's rectangle on the page, as drawn this frame. */
  openingRect(id: string): ScreenRect | null;
  scrollTo(id: string): void;
  scrollPos(): number;
  instrument(on: boolean, offset: number): void;
  geometry(): { top: number; bottom: number; xs: number[]; cx: number; cy: number; height: number };
  /** Each frame's work since last asked, ms. */
  frameTimes(): number[];
  drawCalls(): number;
}

/**
 * Boxes, merged into one geometry with a colour per vertex: a whole bookcase's
 * wood is one draw call. Given in the shelf's layout (CSS px, y down the
 * shelf); built in the world, where y is up.
 */
/**
 * A rectangular rim `width` thick round a `w` x `h` space, its top left at the
 * origin (layout px, y down), its rainbow running at the page ring's 115°:
 * one rainbow across the space, as `background-size: 200%` with two copies.
 */
function rimGeometry(w: number, h: number, width: number): BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const quad = (x0: number, y0: number, x1: number, y1: number): void => {
    const base = positions.length / 3;
    for (const [x, y] of [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ] as const) {
      positions.push(x, -y, 0);
      uvs.push((x + y * RIM_BAND_SLANT) / w, 0.5);
    }
    indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  };
  quad(0, 0, w, width);
  quad(0, h - width, w, h);
  quad(0, width, width, h - width);
  quad(w - width, width, w, h - width);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(indices);
  return geometry;
}

class Boxes {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly colours: number[] = [];
  private readonly indices: number[] = [];
  private readonly colour = new Color();

  box(x0: number, top: number, z0: number, x1: number, bottom: number, z1: number, hex: number): void {
    const y0 = -bottom;
    const y1 = -top;
    this.colour.setHex(hex);
    const { r, g, b } = this.colour;
    const face = (corners: readonly (readonly [number, number, number])[], normal: readonly [number, number, number]): void => {
      const base = this.positions.length / 3;
      for (const corner of corners) {
        this.positions.push(corner[0], corner[1], corner[2]);
        this.normals.push(normal[0], normal[1], normal[2]);
        this.colours.push(r, g, b);
      }
      this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1]);
    face([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1]);
    face([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0]);
    face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]);
    face([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0]);
    face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]);
  }

  geometry(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(this.normals), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(this.colours), 3));
    geometry.setIndex(this.indices);
    geometry.computeBoundingSphere();
    return geometry;
  }
}

/** The painted quads as one geometry: each where it goes on the shelf, mapped to where it was painted. */
function quads(painted: PaintedSection): BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (const quad of painted.quads) {
    const { at, from } = quad;
    const base = positions.length / 3;
    const u0 = from.x / painted.width;
    const u1 = (from.x + from.w) / painted.width;
    const v0 = 1 - (from.y + from.h) / painted.height;
    const v1 = 1 - from.y / painted.height;
    positions.push(at.x, -(at.y + at.h), 0, at.x + at.w, -(at.y + at.h), 0, at.x + at.w, -at.y, 0, at.x, -at.y, 0);
    uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

function disposeEmoji(emoji: Emoji): void {
  emoji.mesh.removeFromParent();
  emoji.mesh.geometry.dispose();
  emoji.mesh.material.dispose();
  emoji.texture.dispose();
}

/** Two shelves are the same when every plate and picture on them is. */
function sameShelf(a: readonly ShelfSectionSpec[], b: readonly ShelfSectionSpec[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((section, index) => {
    const other = b[index];
    if (!other) return false;
    if (
      section.key !== other.key ||
      section.title !== other.title ||
      section.glyph !== other.glyph ||
      section.picture !== other.picture ||
      section.tally !== other.tally ||
      section.star !== other.star ||
      section.wall !== other.wall ||
      section.cubbies.length !== other.cubbies.length
    ) {
      return false;
    }
    return section.cubbies.every((cubby, at) => {
      const them = other.cubbies[at];
      return (
        !!them &&
        cubby.id === them.id &&
        cubby.label === them.label &&
        cubby.found === them.found &&
        cubby.inUse === them.inUse &&
        cubby.fresh === them.fresh &&
        shelfThingId(cubby.thing) === shelfThingId(them.thing)
      );
    });
  });
}

function shelfPixelRatio(): number {
  return Math.min(window.devicePixelRatio || 1, MAX_SHELF_DPR);
}

function now(): number {
  return performance.now() / 1000;
}
