import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  OrthographicCamera,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import { isTouchDevice, pixelRatioCap } from '../core/device';
import { inkHullMaterial, setHullLine } from './inkHull';
import {
  HULL_LINE,
  CUBBY_FOV,
  REST_YAW,
  SECRET_EMOJI_SIZE,
  SWAY,
  SWAY_RATE,
  GreyedOut,
  addCubbyLights,
  aimCubbyCamera,
  buildCubbyThing,
  disposeCubbyThing,
  type CubbyThing,
} from './dexCubby';
import { secretIsEmoji, type ShelfThing } from './dexShelfModels';
import { iconSvg } from '../core/icons';
import { notToon } from '../art/style/notToon';

/**
 * **The moment she collects something** (Jim, 16 Dec 2026: *"every time you
 * collect something for the cute-o-dex it should switch to the c-o-d screen
 * with that item shown over the whole page, and then moving/shrinking down into
 * its compartment space when the user clicks/presses button etc (or on
 * gamepad)"*).
 *
 * A layer over the whole Cute-o-dex. The new thing stands in the middle of the
 * page, big, turning to show itself off over a glow, with its name under it —
 * until she presses something. Then the glow and the words fade and the thing
 * flies, shrinking, into its own space on the shelf, where the shelf takes it
 * back and it hops.
 *
 * It is drawn with **the cubby's own lights and fit** (`dexCubby.ts`'s
 * `buildCubbyThing`) and a camera square on to it, only with the viewport moved
 * and sized: it flies to the square the shelf works out for it
 * (`DexShelfView.homeRect`), so at the end of the flight it is already where,
 * and the size, its cubby draws it, and the hand-over does not jump. The cubby
 * is drawn empty while the thing is out of it (`DexShelfView.hold`).
 *
 * Its own renderer, on its own canvas over the card, because the shelf's canvas
 * is only the size of the shelf and the thing starts out over all of it. Built on the
 * first reveal and kept, like the shelf's — never one per reveal. A secret has
 * no model, so its emoji flies instead, along the same path.
 *
 * This only draws and times. *What* is shown, and when, is `CuteODex`'s.
 */

/** One thing to show off. */
export interface RevealItem {
  readonly thing: ShelfThing;
  readonly name: string;
  /**
   * Where it lands — the square the shelf (`DexShelfView.homeRect`) says puts
   * it exactly where, and the size, its cubby draws it — asked every frame,
   * because the shelf can scroll and is rebuilt on any change.
   */
  readonly home: () => Rect | null;
  /**
   * Set when she picked a thing she already has, to look at it — not a fresh
   * collection. The words change, a press puts it back sooner, and its first
   * use (if any) is offered on a button.
   */
  readonly view?: { readonly use: { readonly label: string; readonly run: () => void } | null };
  /**
   * Set when she has not found it yet: it is shown greyed out ({@link GreyedOut})
   * with this over it — where to look (Jim, 25 Dec 2026). Its `name` is "???".
   */
  readonly hint?: string;
}

/** The thing pops up to full size over this long. */
const POP_SECONDS = 0.35;
/**
 * A press sooner than this after the thing appears does nothing — the press
 * that collected it (a Buy, an E on a flower) must not also send it away, and
 * one press reaches here by more than one road (a key is both a DOM key and a
 * game action).
 */
const ARM_SECONDS = 0.6;
/** Looking at a thing she picked: the tap that picked it is over quicker. */
const VIEW_ARM_SECONDS = 0.35;
/** How long the flight home takes. */
const FLY_SECONDS = 0.9;
/** The big square's side, as a fraction of the page's shorter side. */
const BIG = 0.74;
/** Where the big square's middle sits, down the page — above the words. */
const BIG_CENTRE_Y = 0.42;
/** How high the flight arcs on its way down, as a fraction of the page's height. */
const ARC = 0.06;
/**
 * The viewport is drawn this much bigger than the thing's square, with the
 * field of view widened to match, so that a thing turning in the middle of
 * the page is never cut off by its own square's edge. Same eye, same picture.
 */
const MARGIN = 1.8;
const WIDE_FOV = (2 * Math.atan(MARGIN * Math.tan(((CUBBY_FOV / 2) * Math.PI) / 180)) * 180) / Math.PI;

/**
 * The sunbeams turning slowly behind the thing: 16 thin wedges, white at the
 * middle and clear at the tip, the fade in their vertex colours (Jim, 25 Dec
 * 2026). They were a spinning, masked CSS layer 150vmax a side, which cost a
 * phone about 300 MB for as long as it was up.
 */
const RAYS = 16;
/** How far they reach, as a fraction of the page's longer side. */
const RAY_REACH = 0.36;
const RAY_ALPHA = 0.55;
/** Seconds for one turn, and to fade as the thing sets off home (the words' own fade, in the CSS). */
const RAY_TURN = 18;
const RAY_FADE = 0.32;

function sunbeams(): Mesh<BufferGeometry, MeshBasicMaterial> {
  const position: number[] = [];
  const colour: number[] = [];
  const step = (Math.PI * 2) / RAYS;
  for (let ray = 0; ray < RAYS; ray += 1) {
    // Two slices each, two fifths of the way to the next.
    for (let slice = 0; slice < 2; slice += 1) {
      const from = (ray + slice * 0.2) * step;
      const to = from + 0.2 * step;
      position.push(0, 0, 0, Math.cos(from), Math.sin(from), 0, Math.cos(to), Math.sin(to), 0);
      colour.push(1, 1, 1, RAY_ALPHA, 1, 1, 1, 0, 1, 1, 1, 0);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colour, 4));
  const material = notToon('light', new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    side: DoubleSide,
  }));
  return new Mesh(geometry, material);
}

/** A rectangle on the page, in CSS pixels from the page's top left. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

type Phase = 'off' | 'big' | 'fly';

export class DexReveal {
  /** The layer. `CuteODex` puts it over the card. */
  readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly emoji: HTMLElement;
  private readonly tag: HTMLElement;
  private readonly nameEl: HTMLElement;
  /** Where to look, for a thing not found yet. */
  private readonly clue: HTMLElement;
  /** What a press will do. */
  private readonly hint: HTMLElement;
  private readonly useButton: HTMLButtonElement;
  private renderer: WebGLRenderer | null = null;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(WIDE_FOV, 1, 0.05, 10);
  private readonly still = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly rays = sunbeams();
  /** The page in CSS pixels, from its top left, for {@link rays}. */
  private readonly page = new OrthographicCamera(0, 1, 0, 1, -1, 1);
  private readonly holder = new Group();
  private readonly grey = new GreyedOut();
  /** The ink line of a thing she has found. The view is always {@link MARGIN} openings high. */
  private readonly ink = inkHullMaterial();

  private phase: Phase = 'off';
  private item: RevealItem | null = null;
  /** Its model: built on the first frame it can be (a glb body may still be loading). */
  private model: CubbyThing | null | 'wait' = 'wait';
  private warmed = false;
  private landed: (() => void) | null = null;
  private shownAt = 0;
  private flyAt = 0;
  /** Where the flight starts — the big square as it was at the press — and the turn it had then. */
  private flyFrom: Rect | null = null;
  private flyYaw = REST_YAW;
  private yaw = REST_YAW;
  private rafHandle: number | null = null;
  private lastTime: number | null = null;
  private width = 0;
  private height = 0;

  /** `pressed` is told about a click or tap anywhere on the layer. */
  constructor(pressed: () => void) {
    this.root = document.createElement('div');
    this.root.className = 'dex-reveal';
    this.root.dataset.phase = 'off';

    const glow = document.createElement('div');
    glow.className = 'dex-reveal-glow';

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'dex-reveal-canvas';
    this.canvas.setAttribute('aria-hidden', 'true');

    this.emoji = document.createElement('span');
    this.emoji.className = 'dex-reveal-emoji';

    const words = document.createElement('div');
    words.className = 'dex-reveal-words';
    // Read out as it comes up: nothing here takes the focus.
    words.setAttribute('role', 'status');
    this.tag = document.createElement('span');
    this.tag.className = 'dex-reveal-tag';
    this.tag.textContent = 'New!';
    this.nameEl = document.createElement('h2');
    this.nameEl.className = 'dex-reveal-name';
    this.clue = document.createElement('p');
    this.clue.className = 'dex-reveal-clue';
    this.clue.hidden = true;
    this.hint = document.createElement('p');
    this.hint.className = 'dex-reveal-hint';
    this.useButton = document.createElement('button');
    this.useButton.type = 'button';
    this.useButton.className = 'dex-reveal-use';
    this.useButton.hidden = true;
    this.useButton.addEventListener('click', (event) => {
      event.stopPropagation();
      this.usePress();
    });
    words.append(this.tag, this.nameEl, this.clue, this.useButton, this.hint);

    this.root.append(glow, this.canvas, this.emoji, words);
    this.root.addEventListener('click', (event) => {
      event.preventDefault();
      pressed();
    });

    aimCubbyCamera(this.camera);
    this.scene.add(this.holder);
    addCubbyLights(this.scene);
    setHullLine(this.ink, HULL_LINE, MARGIN);
  }

  /** True from the moment a thing is shown until it has landed in its space. */
  get active(): boolean {
    return this.phase !== 'off';
  }

  /** True while the thing is big in the middle, waiting for her press. */
  get waiting(): boolean {
    return this.phase === 'big';
  }

  /**
   * Compiles what a thing not found yet is drawn with, ahead of the first
   * press on one. `CuteODex` calls it as the book opens.
   */
  warm(): void {
    if (this.warmed) return;
    this.warmed = true;
    this.renderer ??= this.createRenderer();
    this.grey.warm(this.renderer, this.camera, this.scene, this.ink).catch((error: unknown) => {
      console.error('Cute-o-dex: the greyed-out look could not be compiled ahead.', error);
    });
  }

  /** Shows `item` big. `landed` runs when it reaches its space. */
  show(item: RevealItem, landed: () => void): void {
    this.clearModel();
    this.item = item;
    this.landed = landed;
    this.model = 'wait';
    this.phase = 'big';
    this.shownAt = performance.now() / 1000;
    this.yaw = REST_YAW;
    this.root.dataset.phase = 'big';
    const view = item.view;
    this.tag.hidden = view !== undefined;
    const use = view?.use ?? null;
    this.useButton.hidden = use === null;
    this.useButton.textContent = use?.label ?? '';
    const touch = isTouchDevice();
    this.hint.textContent = view
      ? touch
        ? use
          ? 'Tap anywhere else to put it back!'
          : 'Tap to put it back!'
        : use
          ? 'Press again to use it, or B to put it back!'
          : 'Press any button to put it back!'
      : touch
        ? 'Tap to put it on your shelf!'
        : 'Press any button to put it on your shelf!';
    this.nameEl.textContent = item.name;
    this.clue.hidden = item.hint === undefined;
    this.clue.textContent = item.hint ?? '';
    this.root.dataset.found = item.hint === undefined ? 'true' : 'false';
    this.grey.settle(0);
    const secret = secretIsEmoji(item.thing) && item.thing.kind === 'secret' ? item.thing.secret.icon : null;
    this.emoji.innerHTML = secret === null ? '' : iconSvg(secret);
    this.emoji.hidden = secret === null;
    this.renderer ??= this.createRenderer();
    this.start();
  }

  /**
   * Her press: the thing sets off home. False, and nothing happens, while it
   * is still popping up or already on its way.
   */
  press(): boolean {
    if (this.phase !== 'big') return false;
    const now = performance.now() / 1000;
    if (now - this.shownAt < (this.item?.view ? VIEW_ARM_SECONDS : ARM_SECONDS)) return false;
    this.flyFrom = this.bigRect(this.root.getBoundingClientRect(), 1);
    this.flyYaw = this.yaw;
    this.flyAt = now;
    this.phase = 'fly';
    this.root.dataset.phase = 'fly';
    return true;
  }

  /**
   * A thing up for a look, pressed again: its use runs and it goes home. With
   * no use it is just put back. False, and nothing happens, while arming.
   */
  usePress(): boolean {
    const use = this.item?.view?.use ?? null;
    if (!this.press()) return false;
    use?.run();
    return true;
  }

  /** Puts it all away at once, landed or not — the book was closed under it. */
  cancel(): void {
    this.stop();
  }

  dispose(): void {
    this.stop();
    this.grey.dispose();
    this.ink.dispose();
    this.rays.geometry.dispose();
    this.rays.material.dispose();
    this.renderer?.dispose();
    this.root.remove();
  }

  // -------------------------------------------------------------- internals

  private createRenderer(): WebGLRenderer {
    const renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(pixelRatioCap());
    // The shelf's settings, so the thing does not change colour as it lands.
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = NeutralToneMapping;
    renderer.autoClear = false;
    return renderer;
  }

  private start(): void {
    if (this.rafHandle !== null) return;
    this.lastTime = null;
    this.rafHandle = requestAnimationFrame(this.frame);
  }

  private stop(): void {
    if (this.rafHandle !== null) cancelAnimationFrame(this.rafHandle);
    this.rafHandle = null;
    this.phase = 'off';
    this.root.dataset.phase = 'off';
    this.item = null;
    this.landed = null;
    this.clearModel();
    // Down to one pixel: its page-sized buffers go back to the phone, and the
    // next reveal never opens on this one's last frame. The programs are kept.
    this.renderer?.setSize(1, 1, false);
    this.width = 0;
  }

  private clearModel(): void {
    if (this.model !== null && this.model !== 'wait') {
      this.holder.remove(this.model.pivot);
      this.grey.takeOff();
      disposeCubbyThing(this.model);
    }
    this.model = 'wait';
  }

  private readonly frame = (now: number): void => {
    this.rafHandle = requestAnimationFrame(this.frame);
    const time = now / 1000;
    const dt = this.lastTime === null ? 0 : Math.min(0.1, time - this.lastTime);
    this.lastTime = time;
    this.draw(time, dt);
  };

  private draw(time: number, dt: number): void {
    const item = this.item;
    const renderer = this.renderer;
    if (!item || !renderer) return;
    const bounds = this.root.getBoundingClientRect();
    const width = Math.round(bounds.width);
    const height = Math.round(bounds.height);
    if (width <= 0 || height <= 0) return;
    if (width !== this.width || height !== this.height) {
      this.width = width;
      this.height = height;
      renderer.setSize(width, height, false);
    }

    let rect: Rect;
    if (this.phase === 'big') {
      const t = time - this.shownAt;
      rect = this.bigRect(bounds, easeOutBack(Math.min(1, t / POP_SECONDS)));
      // Turning further than it sways in its space: it is showing itself off.
      this.yaw = REST_YAW + Math.sin(t * SWAY_RATE * 1.6) * SWAY * 1.6;
    } else {
      const from = this.flyFrom ?? this.bigRect(bounds, 1);
      const through = Math.min(1, (time - this.flyAt) / FLY_SECONDS);
      const eased = easeInOutCubic(through);
      this.grey.settle(eased);
      const home = item.home();
      // No space on screen for it (it should always have one): it shrinks
      // away where it is rather than flying at nothing.
      const to = home ?? { ...centreOf(from), w: 0, h: 0 };
      const at = lerpRect(from, to, eased);
      rect = { ...at, y: at.y - Math.sin(Math.PI * eased) * ARC * height };
      // One whole turn on the way, ending at the turn it rests at in its space.
      this.yaw = this.flyYaw + (REST_YAW + Math.PI * 2 - this.flyYaw) * eased;
      if (through >= 1) {
        const landed = this.landed;
        this.stop();
        landed?.();
        return;
      }
    }

    // The model, once it can be built.
    if (this.model === 'wait') {
      this.model = buildCubbyThing(item.thing, item.hint === undefined ? this.ink : this.grey.wear);
      if (this.model !== null && this.model !== 'wait') this.holder.add(this.model.pivot);
    }

    renderer.setScissorTest(false);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    if (item.hint === undefined) this.drawRays(renderer, time, width, height);
    if (this.model !== null && this.model !== 'wait' && rect.w > 0 && rect.h > 0) {
      this.model.handle.update?.(dt, time);
      this.model.pivot.rotation.y = this.yaw;
      // The cubby's camera, with the viewport centred on the square and
      // MARGIN times its size — WIDE_FOV makes that the same picture.
      const centreX = rect.x + rect.w / 2 - bounds.left;
      const centreY = bounds.bottom - (rect.y + rect.h / 2);
      renderer.setViewport(
        centreX - (rect.w * MARGIN) / 2,
        centreY - (rect.h * MARGIN) / 2,
        rect.w * MARGIN,
        rect.h * MARGIN,
      );
      this.camera.aspect = rect.w / rect.h;
      this.camera.updateProjectionMatrix();
      renderer.render(this.scene, this.camera);
    }

    if (!this.emoji.hidden) {
      const style = this.emoji.style;
      style.left = `${rect.x - bounds.left}px`;
      style.top = `${rect.y - bounds.top}px`;
      style.width = `${rect.w}px`;
      style.height = `${rect.h}px`;
      style.fontSize = `${rect.h * SECRET_EMOJI_SIZE}px`;
    }
  }

  private drawRays(renderer: WebGLRenderer, time: number, width: number, height: number): void {
    const { rays, page } = this;
    rays.material.opacity = this.phase === 'fly' ? Math.max(0, 1 - (time - this.flyAt) / RAY_FADE) : 1;
    if (rays.material.opacity === 0) return;
    rays.position.set(width / 2, height * BIG_CENTRE_Y, 0);
    rays.scale.setScalar(Math.max(width, height) * RAY_REACH);
    if (!this.still.matches) rays.rotation.z = ((time - this.shownAt) / RAY_TURN) * Math.PI * 2;
    page.right = width;
    page.bottom = height;
    page.updateProjectionMatrix();
    renderer.setViewport(0, 0, width, height);
    renderer.render(rays, page);
  }

  /** The big square in the middle of the page, scaled about its own middle by `scale`. */
  private bigRect(bounds: DOMRect, scale: number): Rect {
    const side = Math.min(bounds.width, bounds.height) * BIG * scale;
    return {
      x: bounds.left + bounds.width / 2 - side / 2,
      y: bounds.top + bounds.height * BIG_CENTRE_Y - side / 2,
      w: side,
      h: side,
    };
  }
}

function centreOf(rect: Rect): { x: number; y: number } {
  return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
}

function lerpRect(from: Rect, to: Rect, t: number): Rect {
  return {
    x: from.x + (to.x - from.x) * t,
    // flat-ok: pixels down the page, not a height in the park.
    y: from.y + (to.y - from.y) * t,
    w: from.w + (to.w - from.w) * t,
    h: from.h + (to.h - from.h) * t,
  };
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

/** Overshoots a little and settles — the pop of a thing arriving. */
function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
}
