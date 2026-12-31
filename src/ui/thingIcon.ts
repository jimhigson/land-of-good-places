import { lookParts } from '../entities/kidDressing';
import { iconEl, iconSvg, type IconName } from '../core/icons';
import { Color, Group, Mesh, WebGLRenderer, type Object3D } from 'three';
import { hasWalk, type AssetHandle } from '../art/style/asset';
import { ART } from '../art/style/artPalette';
import { disposeTree, toonMaterial } from '../art/style/materials';
import { buildBackpacks } from '../art/models/backpacks';
import { balloonKindFromItemId, createBalloon, TOY_BALLOONS_GLB } from '../art/models/balloons';
import { createGlasses, GLASSES_GLB } from '../art/models/glasses';
import { createKid, type KidHandle } from '../art/models/kid';
import { shirtFront } from '../art/models/shirts';
import { createShoe } from '../art/models/shoes';
import type { BackpackKind, GlassesFrameColour, GlassesKind, GlassesLensColour, FootballKit, HairStyle, ShirtKind, ShoeKind } from '../state';
import { FACE_PAINT_DESIGNS, facePaintToCome, type FacePaintDesign } from '../art/style/faces';
import { modelReady, shopItem, type ShopItem } from '../world/building/shops/catalogue';
import { shelfModel, type ShelfThing } from './dexShelfModels';
import { outlinedForEm } from './inkOutline';
import { compileModelIcon, renderModelIcon, THREE_QUARTER_VIEW, FRONT_VIEW, type ModelIconView } from './modelIcon';
import { clothesKey, drawingKey, createKidWithLook, kidLookKey, type KidLook } from '../entities/kidLook';
import type { LazyPart } from '../world/LazyPart';

/**
 * **Every icon of a thing in the game is a picture of that thing's own model**
 * (Jim, 19 December 2026: *"many, many of the icons in the game do not look
 * like what they represent — from face paint, to ice cream, all over — I think
 * the best is to use our actual 3d models for all of these, the emoji-style has
 * only taken us so far."*).
 *
 * The one place a DOM icon of a game thing comes from. It asks the model's own
 * builder for a fresh model — the catalogue's `ShopItem.model`, the
 * Cute-o-dex's `shelfModel`, the kid wearing a face-paint design — and has
 * `modelIcon.ts` (the shared renderer the park map draws its buildings with)
 * take one picture of it. So the ice cream in the shop's list is the ice cream
 * in her hand: there is no second description of it to drift.
 *
 * **Cheap by construction.** Each picture is rendered once per page, the
 * first time anything asks for it, and kept as a small PNG `data:` URL — never
 * per frame, and the model is thrown away the moment it has been drawn. The
 * renderer is the game's own once the park has one ({@link useRendererForIcons});
 * before that (the character creator runs before the park exists) a small
 * offscreen one is made and dropped again when the game's arrives, so the page
 * never holds an extra WebGL context for longer than it must.
 *
 * Anything with no model, or anywhere WebGL is not available, shows one of the
 * game's own drawings (`core/icons.ts`) instead: every caller hands over the
 * drawing to show as the fallback. **Never an emoji** (Jim, 25 December 2026):
 * `pnpm run check:thing-icons` fails on any emoji in any string the game ships.
 */

/** Something an icon can be a picture of. */
export type IconThing =
  | Exclude<ShelfThing, { readonly kind: 'secret' }>
  | { readonly kind: 'facePaint'; readonly design: FacePaintDesign }
  /** A hair style, on a kid's head — the character creator's style buttons. */
  | { readonly kind: 'hair'; readonly style: HairStyle }
  /**
   * A pair of glasses, in `frame` and `lens` colours — or, left out, the
   * kind's own (`createGlasses`).
   */
  | {
      readonly kind: 'glasses';
      readonly glasses: GlassesKind;
      readonly frame?: GlassesFrameColour;
      readonly lens?: GlassesLensColour;
    }
  /** A shoe; `colour` hers when it is a picture of the pair she has on (the wardrobe's tab). */
  | { readonly kind: 'shoe'; readonly shoe: ShoeKind; readonly colour?: number }
  /** A bag; `colour` hers when it is a picture of the one she has on (the wardrobe's tab). */
  | { readonly kind: 'backpack'; readonly backpack: BackpackKind; readonly colour?: number }
  /**
   * Her head as she looks — skin, eyes, hair, and the hat, glasses and face
   * paint in `look`. The wardrobe's "Me" tab, and the "none" of its Hat and
   * Glasses tabs: her bare head, her face without glasses.
   */
  | { readonly kind: 'kidHead'; readonly look: KidLook }
  /**
   * A shirt by itself, seen from the front, in the colours it would be on her —
   * each shirt's button and the Top tab. Drawn, not modelled (`shirtFront`):
   * the very print the shirt has, filling the picture.
   */
  | { readonly kind: 'shirt'; readonly shirt: ShirtKind; readonly kit: FootballKit; readonly colour: number; readonly sleeves: number; readonly drawing: string }
  /** Her clothes as she wears them: her body below the head — the skirt's buttons. */
  | { readonly kind: 'outfit'; readonly look: KidLook }
  /**
   * A whole character, dressed as she is — the save-slot picker's portrait of
   * each slot's girl (`ui/SlotPicker.ts`), built by the one builder every
   * still picture of her uses (`entities/kidLook.ts`).
   */
  | { readonly kind: 'kid'; readonly look: KidLook }
  /** A companion's head, close up — the pets-in-her-backpack menu. One with no head of its own is drawn whole. */
  | { readonly kind: 'petHead'; readonly item: ShopItem }
  | ModelThing;

/**
 * **Anything else in the park that is a model** — a ride's own car, an animal
 * in its enclosure, a bowl of cereal, a tree — drawn by the very builder the
 * park draws it with.
 *
 * The builder is handed over by whoever owns the chip (the ride, the room),
 * which already imports it to build the thing in the park. So this file
 * imports no model module for it, a picture of a ride's car costs the boot
 * nothing the ride had not already cost it, and there is no second
 * description of the car here to drift from the one she rides in.
 */
export interface ModelThing {
  readonly kind: 'model';
  /** Names the picture: two things with the same id are drawn once, as one picture. */
  readonly id: string;
  /**
   * A fresh model, to be pictured once and thrown away (its `dispose`, or
   * every geometry and material under it) — or one already standing in the
   * park, with a `dispose` that leaves it be. `null` when there is nothing to draw.
   */
  readonly build: () => PictureModel | null;
  /** How it is seen. Defaults to the three-quarter, a-little-from-above view a thing on sale gets. */
  readonly view?: ModelIconView;
  /**
   * The lazy chunk `build` needs (a room's, `world/LazyPart.ts`): until it is
   * here the chip shows its drawing, and the picture is made once it lands.
   */
  readonly body?: LazyPart<unknown>;
}

/**
 * **A picture of something already standing in the park** — the owl at her
 * desk, the wheel on its plot — drawn where it stands and left there. Most
 * chips are about the very object they rainbow-outline, so this is usually
 * that object. Remembered per root, so asking every frame makes nothing new.
 */
export function livePicture(id: string, root: Object3D | null | undefined, view?: ModelIconView): ModelThing | null {
  if (!root) return null;
  let thing = livePictures.get(root);
  if (!thing || thing.id !== id) {
    thing = { kind: 'model', id, build: () => ({ root, dispose: leaveBe }), ...(view ? { view } : {}) };
    livePictures.set(root, thing);
  }
  return thing;
}

const livePictures = new WeakMap<Object3D, ModelThing>();
const leaveBe = (): void => undefined;

/** What a {@link ModelThing} hands over to be pictured: an `AssetHandle` is one. */
export interface PictureModel {
  readonly root: Object3D;
  dispose?(): void;
}

/** How big the picture is drawn. `small` for a row, a chip or a parade; `big` for a reveal. */
export type IconSize = 'small' | 'big';

/**
 * Pixels along the picture's longer side. A row icon is about 42 CSS px, so
 * 128 covers a 3× phone screen; a reveal is about 105, so 320 does.
 */
const PIXELS: Record<IconSize, number> = { small: 128, big: 320 };

/**
 * Toy-box views. Things on sale stand three-quarter on and seen a little from
 * above, the way they sit on a shelf — which is also what shows an ice
 * cream's scoops rather than its cone. A face is square on.
 */
const ITEM_VIEW: ModelIconView = THREE_QUARTER_VIEW;
const FLAT_THING_VIEW: ModelIconView = { yaw: 0.35, pitch: 0.12 };
const FACE_VIEW: ModelIconView = FRONT_VIEW;
/** A hair style is seen a little from one side, so a ponytail or bunches show. */
const HAIR_VIEW: ModelIconView = { yaw: 0.6, pitch: 0.15 };
/** A bag is worn on her back, so it is seen from behind, three-quarter on. */
const BACKPACK_VIEW: ModelIconView = { yaw: Math.PI - 0.6, pitch: 0.2 };
/** A character is met face on, turned a touch so her bag and bunches show. */
const KID_VIEW: ModelIconView = { yaw: 0.4, pitch: 0.1 };
/** Her head is met face on, turned a touch: her eyes, her glasses, her hat. */
const KID_HEAD_VIEW: ModelIconView = { yaw: 0.3, pitch: 0.08 };
/** Her clothes are met face on, turned a touch so a sleeve shows. */
const OUTFIT_VIEW: ModelIconView = { yaw: 0.35, pitch: 0.1 };

/** The finished pictures, by {@link cacheKey}: a `data:` URL, or `null` when there is nothing to draw. */
const pictures = new Map<string, string | null>();

let gameRenderer: WebGLRenderer | null = null;
let ownRenderer: WebGLRenderer | null = null;
/** True once making a renderer of our own has failed — no WebGL here, so the stylised drawing from now on. */
let noWebGl = false;

/**
 * Hands the game's own renderer over for icons, once the park has one — so
 * icons stop needing a WebGL context of their own. Any offscreen one made
 * before then (for the character creator) is dropped.
 */
export function useRendererForIcons(renderer: WebGLRenderer): void {
  gameRenderer = renderer;
  if (ownRenderer) {
    ownRenderer.dispose();
    ownRenderer.forceContextLoss();
    ownRenderer = null;
  }
}

function iconRenderer(): WebGLRenderer | null {
  if (gameRenderer) return gameRenderer;
  if (ownRenderer) return ownRenderer;
  // No WebGL 2 at all (the headless checks' DOM): the drawing, and not a word
  // about it — three.js logs an error for every context it fails to make.
  if (noWebGl || typeof document === 'undefined' || typeof WebGL2RenderingContext === 'undefined') return null;
  try {
    ownRenderer = new WebGLRenderer({ canvas: document.createElement('canvas'), alpha: true, antialias: false });
  } catch {
    noWebGl = true;
    return null;
  }
  return ownRenderer;
}

/** The icon for a catalogue id, in the colour she chose if she did, or `null` when the id is not in the catalogue. */
export function catalogueThing(id: string, colour: number | null = null): IconThing | null {
  const item = shopItem(id);
  return item ? { kind: 'item', item, colour } : null;
}

/**
 * **The icon element for `thing`**: a picture of its model, or `fallback` (the
 * drawing it used to be) when it has no model or none can be drawn here.
 *
 * Sized by the surrounding `font-size`, exactly as the character it replaces was,
 * so it drops into every existing row, chip and pill without a layout change.
 * A model still loading (Keeb-Kerb's glb, `ShopItem.body`) shows nothing for a
 * moment and fills in when it lands.
 */
export function thingIcon(thing: IconThing | null, fallback: IconName, size: IconSize = 'small'): HTMLElement {
  const element = document.createElement('span');
  element.className = 'thing-icon';
  element.setAttribute('aria-hidden', 'true');
  fill(element, thing, fallback, size);
  return element;
}

/**
 * As {@link thingIcon}, as an HTML string, for a caller that builds its markup
 * as text. `cachedOnly`: a picture not already made is the drawn stand-in this time,
 * rather than made now — for a chip in a frame she is walking in (see
 * {@link warmIcons}).
 */
export function thingIconHtml(
  thing: IconThing | null,
  fallback: IconName,
  size: IconSize = 'small',
  cachedOnly = false,
): string {
  const url = thing ? (cachedOnly ? (pictures.get(cacheKey(thing, size)) ?? null) : picture(thing, size)) : null;
  if (url === 'wait') {
    // Text cannot fill itself in later: the drawn stand-in this time, and the body is
    // fetched so the next time this is drawn it is the picture. Quietly: nobody is
    // waiting, and the character creator's glasses would otherwise hold up the park.
    if (thing) loadBodies(thing, true)?.catch(() => undefined);
  } else if (url !== null) {
    return `<span class="thing-icon" aria-hidden="true"><img alt="" src="${url}"></span>`;
  }
  return `<span class="thing-icon thing-icon--drawn" aria-hidden="true">${iconSvg(fallback)}</span>`;
}

/**
 * The picture itself, as a `data:` URL, for a caller that paints it rather
 * than putting it in the page — the Cute-o-dex shelf's headings, which are
 * painted into the 3D shelf. `null` when there is nothing to draw (the caller
 * keeps its drawing); `'wait'` while the model's body loads, which is fetched
 * meanwhile so a later ask has it.
 */
export function thingIconPicture(thing: IconThing, size: IconSize = 'small'): string | null | 'wait' {
  const url = picture(thing, size);
  if (url === 'wait') loadBodies(thing)?.catch(() => undefined);
  return url;
}

/** Told whether its element is in view, once the page is laid out and at every change. */
const whenSeen = new WeakMap<Element, (seen: boolean) => void>();
let watching: IntersectionObserver | null = null;

/**
 * Calls `told` with whether `element` is in view now, and again at every
 * change, until it is let go of. Without an `IntersectionObserver`, it is.
 */
function watch(element: Element, told: (seen: boolean) => void): () => void {
  if (typeof IntersectionObserver === 'undefined') {
    told(true);
    return () => undefined;
  }
  const observer = (watching ??= new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) whenSeen.get(target)?.(isIntersecting);
  }));
  whenSeen.set(element, told);
  observer.observe(element);
  return () => {
    whenSeen.delete(element);
    observer.unobserve(element);
  };
}

function fill(element: HTMLElement, thing: IconThing | null, fallback: IconName, size: IconSize): void {
  const url = thing ? picture(thing, size) : null;
  if (url === 'wait' && thing) {
    element.classList.add('thing-icon--waiting');
    let done = false;
    const finish = (what: IconThing | null): void => {
      if (done) return;
      done = true;
      letGo();
      element.classList.remove('thing-icon--waiting');
      fill(element, what, fallback, size);
    };
    // On a tab she has not opened, nobody is waiting for it.
    const letGo = watch(element, (seen) => {
      (loadBodies(thing, !seen) ?? Promise.resolve()).then(
        () => finish(thing),
        () => {
          if (seen) finish(null);
        },
      );
    });
    return;
  }
  element.replaceChildren();
  if (url !== null && url !== 'wait') {
    element.classList.remove('thing-icon--drawn');
    const image = document.createElement('img');
    image.alt = '';
    image.src = url;
    element.append(image);
    return;
  }
  element.classList.add('thing-icon--drawn');
  element.replaceChildren(iconEl(fallback));
}

/**
 * The picture's `data:` URL — rendering it now if it has never been asked
 * for — `null` for nothing to draw, or `'wait'` while the model's body loads.
 */
function picture(thing: IconThing, size: IconSize): string | null | 'wait' {
  const key = cacheKey(thing, size);
  const known = pictures.get(key);
  if (known !== undefined) return known;
  if (unloadedBodies(thing).length > 0) return 'wait';

  if (thing.kind === 'shirt') {
    const url = shirtPicture(thing, size);
    pictures.set(key, url);
    return url;
  }

  const renderer = iconRenderer();
  if (!renderer) return null;

  if (thing.kind === 'facePaint') {
    // One kid for every design: the face is repainted between pictures
    // rather than a whole kid built six times.
    renderFacePaintPictures(renderer, size, thing.design);
    return pictures.get(key) ?? null;
  }

  let url: string | null = null;
  let model: Model | null = null;
  try {
    model = sitters.get(key) ?? modelFor(thing);
    sitters.delete(key);
    if (model) url = pictureUrl(renderer, model.drawn, size, viewFor(thing));
  } catch (error) {
    console.warn('thingIcon: could not draw', key, error);
  } finally {
    if (model) dispose(model.handle);
  }
  pictures.set(key, url);
  return url;
}

/** One picture of `model`, outlined to match the drawn icons it is shown among. */
function pictureUrl(renderer: WebGLRenderer, model: Object3D, size: IconSize, view: ModelIconView): string | null {
  const icon = renderModelIcon(renderer, model, { size: PIXELS[size], view });
  return icon && outlinedForEm(icon.canvas).toDataURL('image/png');
}

/** The shirt laid flat, outlined as every other picture is. `null` where nothing can be painted (the headless checks). */
function shirtPicture({ shirt, kit, colour, sleeves, drawing }: Extract<IconThing, { readonly kind: 'shirt' }>, size: IconSize): string | null {
  if (typeof Path2D === 'undefined') return null;
  return outlinedForEm(shirtFront({ shirt, kit, drawing }, colour, sleeves, PIXELS[size])).toDataURL('image/png');
}

function holdsAMesh(part: Object3D): boolean {
  return part instanceof Mesh || part.children.some(holdsAMesh);
}

/**
 * The lazy bodies `thing`'s picture needs that have not arrived yet: an item's
 * own, or the hat and keyring a character wears.
 */
function unloadedBodies(thing: IconThing): LazyPart<unknown>[] {
  if (thing.kind === 'model') return thing.body && thing.body.loaded === null ? [thing.body] : [];
  if (thing.kind === 'kid') return lookParts(thing.look);
  if (thing.kind === 'kidHead') return lookParts({ ...thing.look, keychainId: '' });
  if (thing.kind === 'facePaint') return [facePaintToCome(thing.design)].filter((part) => part !== null);
  if (thing.kind === 'glasses') return GLASSES_GLB.loaded === null ? [GLASSES_GLB] : [];
  if (thing.kind !== 'item' && thing.kind !== 'petHead') return [];
  return thing.item.body && !modelReady(thing.item) ? [thing.item.body] : [];
}

/** Fetches what {@link unloadedBodies} names, `quiet`ly when nobody is waiting for it, or `null` when nothing is outstanding. */
function loadBodies(thing: IconThing, quiet = false): Promise<unknown> | null {
  const bodies = unloadedBodies(thing);
  return bodies.length > 0 ? Promise.all(bodies.map((body) => body.load(quiet))) : null;
}

/**
 * **Pictures made behind a cover, so none is made while she walks.** A picture
 * is drawn into a render target under its own lights, so not one of the
 * park's shader programs serves it: the first ice cream drawn on a chip, made
 * as she walked up to the counter, linked new programs mid-walk — the stutter
 * `check:no-midwalk-links` exists to catch. So the chips only ever show a
 * picture already made (`ActionChips`), and every thing a chip in the park can
 * show is queued here when the park is built ({@link queueIconWarm}) and made a
 * share at a time behind the bus, or behind the first cover over the park
 * (`Game.parkWarmup`'s hold), alongside the park's own warm-up.
 */
const warmQueue: (IconThing | (() => void))[] = [];
const warmQueued = new Set<string>();

/** Queues pictures to be made behind a cover — see {@link warmQueue}. */
export function queueIconWarm(things: Iterable<IconThing>): void {
  for (const thing of things) {
    const key = cacheKey(thing, 'small');
    if (pictures.has(key) || warmQueued.has(key)) continue;
    warmQueued.add(key);
    warmQueue.push(thing);
  }
}

/** Models built for a picture still to be made, their programs asked for ({@link compileQueuedIcons}). */
const sitters = new Map<string, Model>();

/**
 * Asks for the programs of every picture queued, for the browser to link while
 * the park's own are linking. Once: a thing asked for already is skipped.
 */
export function compileQueuedIcons(): void {
  const renderer = iconRenderer();
  if (!renderer) return;
  for (const thing of warmQueue) {
    if (typeof thing === 'function' || thing.kind === 'facePaint' || thing.kind === 'shirt') continue;
    const key = cacheKey(thing, 'small');
    if (sitters.has(key) || pictures.has(key) || unloadedBodies(thing).length > 0) continue;
    try {
      const model = modelFor(thing);
      if (!model) continue;
      sitters.set(key, model);
      compileModelIcon(renderer, model.drawn, { size: PIXELS.small, view: viewFor(thing) });
    } catch (error) {
      console.warn('thingIcon: could not draw', key, error);
    }
  }
}

/** Queues pictures somebody else keeps — the park map's faces — to be made behind the same covers. */
export function queuePictureWarm(jobs: Iterable<() => void>): void {
  warmQueue.push(...jobs);
}

/** True once `thing`'s picture is made (or known to be nothing) — a chip asks, so it redraws when one arrives. */
export function hasPicture(thing: IconThing, size: IconSize = 'small'): boolean {
  return pictures.has(cacheKey(thing, size));
}

/** Pictures still queued to be made behind a cover. */
export function iconWarmPending(): number {
  return warmQueue.length;
}

/**
 * Makes queued pictures, whole ones, until `budgetMs` is spent; true while any
 * are left. A model whose body is still loading is dropped from the queue — its
 * chip keeps its drawing — rather than waited on.
 */
export function warmIcons(budgetMs: number): boolean {
  const started = performance.now();
  while (warmQueue.length > 0 && performance.now() - started < budgetMs) {
    const next = warmQueue.shift();
    if (typeof next === 'function') next();
    else if (next && picture(next, 'small') === 'wait') {
      // Asked for again behind the next cover, and what it is drawn with is fetched for then.
      warmQueued.delete(cacheKey(next, 'small'));
      loadBodies(next, true)?.catch(() => undefined);
    }
  }
  return warmQueue.length > 0;
}

function cacheKey(thing: IconThing, size: IconSize): string {
  return `${thingKey(thing)}@${size}`;
}

/** A stable name for `thing` — two things with the same key draw the same picture. */
export function thingKey(thing: IconThing): string {
  switch (thing.kind) {
    case 'item':
      return `item:${thing.item.id}${(thing.colour ?? null) === null ? '' : `:${thing.colour}`}`;
    case 'petHead':
      return `petHead:${thing.item.id}`;
    case 'flower':
      return `flower:${thing.colour}`;
    case 'book':
      return `book:${thing.book.id}`;
    case 'card':
      return `card:${thing.id}`;
    case 'facePaint':
      return `facePaint:${thing.design}`;
    case 'hair':
      return `hair:${thing.style}`;
    case 'glasses':
      return `glasses:${thing.glasses}:${thing.frame ?? '-'}:${thing.lens ?? '-'}`;
    case 'shoe':
      return thing.colour === undefined ? `shoe:${thing.shoe}` : `shoe:${thing.shoe}:${thing.colour}`;
    case 'backpack':
      return thing.colour === undefined ? `backpack:${thing.backpack}` : `backpack:${thing.backpack}:${thing.colour}`;
    case 'kid':
      return `kid:${kidLookKey(thing.look)}`;
    case 'model':
      return `model:${thing.id}`;
    case 'kidHead': {
      // Only what a head shows, so a new pair of shoes does not redraw it.
      const { skin, hair, hairStyle, eye, glasses, glassesFrame, glassesLens, facePaint, hatId, hatColour } = thing.look;
      return `kidHead:${[skin, hair, hairStyle, eye, glasses ?? '', glassesFrame, glassesLens, facePaint ?? '', hatId, hatColour].join(',')}`;
    }
    case 'shirt':
      return `shirt:${thing.shirt}:${thing.kit}:${thing.colour}:${thing.sleeves}${thing.shirt === 'mine' ? drawingKey(thing.drawing) : ''}`;
    case 'outfit': {
      // Its front, so no name.
      const { skin, outfit, outfitArms, clothes } = thing.look;
      return `outfit:${[skin, outfit, outfitArms, clothesKey({ ...clothes, name: '', number: 0 })].join(',')}`;
    }
  }
}

function viewFor(thing: Exclude<IconThing, { readonly kind: 'shirt' }>): ModelIconView {
  switch (thing.kind) {
    case 'item':
      return ITEM_VIEW;
    case 'petHead':
      return KID_HEAD_VIEW;
    case 'flower':
    case 'book':
    case 'card':
      return FLAT_THING_VIEW;
    case 'facePaint':
      return FACE_VIEW;
    case 'glasses':
      return FLAT_THING_VIEW;
    case 'hair':
      return HAIR_VIEW;
    case 'shoe':
      return ITEM_VIEW;
    case 'backpack':
      return BACKPACK_VIEW;
    case 'kid':
      return KID_VIEW;
    case 'model':
      return thing.view ?? ITEM_VIEW;
    case 'kidHead':
      return KID_HEAD_VIEW;
    case 'outfit':
      return OUTFIT_VIEW;
  }
}

/** A model built to be drawn once: the part to draw, and the whole to throw away after. */
interface Model {
  readonly handle: PictureModel;
  readonly drawn: Object3D;
}

/** A fresh model of `thing`, to draw once and throw away. */
function modelFor(thing: Exclude<IconThing, { readonly kind: 'facePaint' | 'shirt' }>): Model | null {
  const whole = (handle: PictureModel): Model => ({ handle, drawn: handle.root });
  const orNone = (handle: PictureModel | null): Model | null => handle && whole(handle);
  switch (thing.kind) {
    case 'item':
      return orNone(itemModel(thing.item, thing.colour));
    case 'petHead': {
      const pet = thing.item.model();
      if (!pet) return null;
      // Keeb-Kerb's figure is drawn all of a piece, and its `head` is an empty joint.
      return { handle: pet, drawn: hasWalk(pet) && holdsAMesh(pet.head) ? pet.head : pet.root };
    }
    case 'glasses':
      return whole(createGlasses(thing.glasses, thing.frame, thing.lens));
    case 'shoe':
      return whole(thing.colour === undefined ? createShoe(thing.shoe) : createShoe(thing.shoe, thing.colour));
    case 'backpack':
      return whole(backpackModel(thing.backpack, thing.colour));
    case 'kid':
      return whole(createKidWithLook(thing.look));
    case 'model':
      return orNone(thing.build());
    case 'kidHead': {
      // Her, built as she looks by the one builder every picture of her uses,
      // and only her head drawn — with all of her hair and the hat on it.
      const kid = createKidWithLook(thing.look);
      kid.resetHair();
      return { handle: kid, drawn: headAndHair(kid) };
    }
    case 'outfit': {
      // Her, and only her body: the head and its hair are not drawn, and
      // nor is the bag, which is a tab of its own.
      const kid = createKidWithLook({ ...thing.look, hatId: '', keychainId: '', glasses: null, facePaint: null });
      kid.backpackAnchor.visible = false;
      // Her head hangs off her body: not drawn, or the picture is just her.
      kid.head.visible = false;
      return { handle: kid, drawn: kid.body };
    }
    case 'hair': {
      // The style on a kid's head, and nothing below it: the very hair she
      // will wear, grown by the very builder that grows it on her.
      const kid = createKid({ hairStyle: thing.style, seasonalHat: false });
      kid.resetHair();
      return { handle: kid, drawn: headAndHair(kid) };
    }
    default: {
      const handle = shelfModel(thing);
      return handle === 'wait' || handle === null ? null : whole(handle);
    }
  }
}

/**
 * The kid's head with all her hair — the head alone leaves a ponytail or
 * bunches behind, because the simulated tail hangs off her root, not her head
 * (`art/models/hair.ts`). Gathered under one group of their own, each keeping
 * where it is, so the picture is of exactly those.
 */
function headAndHair(kid: KidHandle): Object3D {
  kid.root.updateMatrixWorld(true);
  const gathered = new Group();
  gathered.name = 'icon.headAndHair';
  kid.root.add(gathered);
  gathered.attach(kid.head);
  for (const child of [...kid.root.children]) {
    if (child !== kid.body && child !== gathered) gathered.attach(child);
  }
  return gathered;
}

/**
 * A bag on its own: the very `buildBackpacks` a kid wears it from, hung on
 * an empty body instead of hers, in `colour` (the creator's default bag
 * colour unless it is hers) — which the RiPika and Trilla heads ignore for
 * their own, as they do on her.
 */
function backpackModel(kind: BackpackKind, colour: number = ART.kidBackpack): AssetHandle {
  const body = new Group();
  body.name = `icon.backpack.${kind}`;
  buildBackpacks({
    body,
    bagMaterial: toonMaterial(colour),
    bagDarkMaterial: toonMaterial(new Color(colour).multiplyScalar(0.82).getHex()),
    kind,
  });
  return { root: body, height: 1 };
}

/**
 * A catalogue item's model. A balloon is drawn **without its string**: the
 * shelf string is a metre of thread under a balloon a third of that, so a
 * picture of the whole thing is mostly string and the balloon is a dot.
 */
function itemModel(item: ShopItem, colour?: number | null): AssetHandle | null {
  const balloon = item.kind === 'balloon' ? balloonKindFromItemId(item.id) : null;
  if (balloon) return TOY_BALLOONS_GLB.loaded && createBalloon(TOY_BALLOONS_GLB.loaded, balloon, { includeString: false });
  return item.model(colour);
}

/**
 * Every face-paint design, each on the kid's face — the very `setFacePaint`
 * the stall paints the real player with, on a freshly built kid — and only the
 * head drawn, square on.
 */
function renderFacePaintPictures(renderer: WebGLRenderer, size: IconSize, asked: FacePaintDesign): void {
  // Her resting face, eyes open: the happy one shuts them, and the star-eye
  // design is painted round an eye.
  const kid = createKid({ seasonalHat: false });
  try {
    for (const design of FACE_PAINT_DESIGNS.includes(asked) ? FACE_PAINT_DESIGNS : [asked]) {
      const key = cacheKey({ kind: 'facePaint', design }, size);
      if (pictures.has(key)) continue;
      kid.setFacePaint(design);
      let url: string | null = null;
      try {
        url = pictureUrl(renderer, kid.head, size, FACE_VIEW);
      } catch (error) {
        console.warn('thingIcon: could not draw', key, error);
      }
      pictures.set(key, url);
    }
  } finally {
    dispose(kid);
  }
}

function dispose(handle: PictureModel): void {
  if (handle.dispose) handle.dispose();
  else disposeTree(handle.root);
}
