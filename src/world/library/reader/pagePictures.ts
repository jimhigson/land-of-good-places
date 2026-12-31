import {
  Box3,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  type Material,
  Mesh,
  type Object3D,
  PerspectiveCamera,
  Scene,
  type Texture,
  Vector3,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import type { RoundShape } from '../../../core/detail';
import { PALETTE } from '../../../core/palette';
import { ART } from '../../../art/style/artPalette';
import { blob, type AssetHandle, type CreatureHandle } from '../../../art/style/asset';
import { disposeTree, isShared, solid, toonMaterial } from '../../../art/style/materials';
import { visibleBounds, visiblePoints } from '../../../art/style/measure';
import { createPet } from '../../../art/models/pets';
import { createBiscuit } from '../../../art/models/biscuit';
import type { KidHandle } from '../../../art/models/kid';
import { createKidWithLook, kidLookKey, type KidLook } from '../../../entities/kidLook';
import { createRipikaStatue } from '../../../art/models/ripikaStatue';
import type { ReptileCreatures } from '../../../art/models/reptileCreaturesAssets';
import { createBalloon, type BalloonKind, type ToyBalloons } from '../../../art/models/balloons';
import { createKeychain, KEYCHAIN_KINDS, type KeychainKind } from '../../../art/models/keychains';
import { createBreakfastBowl, createPetBed, type BreakfastKind, type HotelKit } from '../../../art/models/hotelAssets';
import { createCandyFloss, createFlossStick, createStarToy, createSurpriseEgg, type FlossFlavour } from '../../../art/models/shopItems';
import { duckBarAssetGeometry } from '../../../art/models/duckBarAsset';
import { createMini, type MiniHandle } from '../../../art/models/mini';
import { createLollipopTree, createPinkWall, type TreeVariant } from '../../../art/models/props';
import { createTortoise } from '../../../art/models/reptiles';
import { createLibraryBookcase } from '../../../art/models/libraryAssets';
import { createJetpack, type PackFire } from '../../../art/models/jetpack';
import { PackFires } from '../../../art/effects/packFires';
import { createDiscoBall } from '../../../art/models/hotelAssets';
import { SPACE_ALIEN_GLB } from '../../../art/models/spaceAlien';
import { createAlienSaucer } from '../../../minigames/ferrisWheel/friends';
import { Rng } from '../../../core/mathUtils';
import { LIBRARY_ROOM } from '../../interiors';
import type { LibraryPictureArt } from '../room';
import { createStoryBook, createStoryDragon } from './readerAssets';
import {
  createBattlement,
  createBiscuitTreat,
  createCake,
  createFeather,
  createFlatStone,
  createFluffyCloud,
  createGiantFootprint,
  createInsideOutUmbrella,
  createJamTart,
  createLoosePage,
  createMagnifyingGlass,
  createOpenBook,
  createPancakeFootprint,
  createParkBench,
  createPetal,
  createPicnicBlanket,
  createPuddle,
  createQueuePosts,
  createRainbowArch,
  createRubberDuck,
  createSandwich,
  createSandwichHeap,
  createSandwichTower,
  createSpoon,
  createStick,
  createStoryCloud,
  createStoryFlower,
  createStoryWheel,
  createTwigNest,
  createWindowFrame,
} from './storyProps';
import { hazardTapeTexture } from '../../../core/textures';
import { createCatBus } from '../../entrance/catBus';
import { createCart, SEAT_HEIGHT } from '../../railRace/cart';
import { RIDE_SCALE } from '../../railRace/dimensions';
import { poseRailRaceRider, riderLegsShow, SEATED, setRiderLegsVisible } from '../../railRace/duckPose';
import { DUCK_CLEARANCE_AT_PARK_SCALE } from '../../railRace/hazards';
import { BOOKS, PICTURE_MODELS, type PagePicture, type PictureActor } from '../books';
import { PICTURE_HEIGHT, PICTURE_WIDTH } from './pageGeometry';
import { InkPass } from '../../../core/inkPass';

/**
 * **A page's picture: the park's own models, rendered to a texture** (#717).
 *
 * Jim: *"render the 3d models to textures, and then use those mapped onto the
 * pages."* So a {@link PagePicture} — a stage direction from `books.ts` — is
 * built here out of the very factories the park builds its creatures with,
 * lit, rendered into a `WebGLRenderTarget` on the game's own renderer (so the
 * toon programs it needs are the ones the park already compiled), and read
 * back into a 2D canvas. `pageFaces.ts` then paints that canvas onto the page
 * beside its sentence: **one canvas per page face**, picture and words in the
 * same texture, never a picture floating in front of the paper (the floating
 * decal `art/models/CLAUDE.md` warns against).
 *
 * ## Why read it back rather than map the render target itself
 *
 * Because the words go on the same surface. A page that is a render target
 * plus a text overlay is two surfaces kept in step by hand; a page that is one
 * canvas cannot disagree with itself.
 *
 * ## Colour
 *
 * three renders into a render target in its *working* (linear) colour space,
 * with no tone mapping — tone mapping is a screen-output step. The readback is
 * therefore linear, and is encoded to sRGB here, pixel by pixel, before it
 * reaches a canvas (which is sRGB by definition). The page it lands on is then
 * lit and tone-mapped once, on its way to the screen, exactly as a model in the
 * park is — so a RiPika in a book is the same yellow as the RiPika beside you.
 *
 * The background clears to transparent, so the backdrop (sky, sun, stars) is
 * painted under the picture in 2D. Multisampling resolves the silhouette's
 * edge pixels against that transparent clear, which leaves them premultiplied;
 * they are un-premultiplied here, or every outline would carry a dark fringe.
 *
 * ## Cost
 *
 * Built and rendered once per page and look, then cached by the reader as a
 * small canvas (`pageFaces.ts`) for as long as the book is open. Everything
 * built for a picture — the models and the hill under them — is disposed
 * straight after the render.
 *
 * ## Shader programs: not the park's
 *
 * A picture is drawn into a render target, which three draws with no tone
 * mapping and a linear output, under this file's own light rigs — every one
 * of those is in a program's cache key, so not one of the park's compiled
 * programs serves a picture. Left alone, the first picture of each model would
 * link its programs mid-frame, and disposing a picture's materials straight
 * after would hand those programs back to be destroyed and linked again for
 * the next book. {@link pictureWarmSteps} compiles every model under both
 * rigs, into a bound render target, a step at a time behind the bus ride, and
 * pins one material per program so three never destroys them.
 */

/** Width and height of a rendered picture, in pixels — `pageGeometry.ts`'s, the picture box on a page. */
export { PICTURE_HEIGHT, PICTURE_WIDTH };

/**
 * How the reader's girl looks — her look in the store, down to what she is
 * wearing today. Its owner is `entities/kidLook.ts`, which the save-slot
 * picker draws her with too.
 */
export type ReaderLook = KidLook;

/** What the pictures are drawn with that the park opens without. */
export interface PictureModels {
  readonly toys: ToyBalloons;
  readonly creatures: ReptileCreatures;
  readonly hotel: HotelKit;
}

/** A stable string for a look, so a cached picture of her is redrawn when she changes. */
export const lookKey = kidLookKey;

/** A rendered picture, and what the readback measured about it. */
export interface RenderedPicture {
  readonly canvas: HTMLCanvasElement;
  /**
   * The fraction of the picture's pixels the models actually covered — read
   * off the pixels, not off the scene. `check:book-reader` holds every page to
   * more than nothing, which is the "does the texture resolve" question asked
   * of the one thing that could fail silently: a render that drew no model.
   */
  readonly coverage: number;
}

/**
 * How far a limb swings for each {@link PictureActor.pose}. `duck` is not
 * here: it is a rider's, and a `raceCart` poses its rider itself, through the
 * Rail Race's own owner of that pose.
 */
function applyPose(handle: CreatureHandle, pose: PictureActor['pose']): void {
  const limbs = handle.limbs;
  if (!limbs || !pose || pose === 'stand') return;
  if (pose === 'armsUp') {
    limbs.leftArm.rotation.z = -2.5;
    limbs.rightArm.rotation.z = 2.5;
  } else if (pose === 'wave') {
    limbs.rightArm.rotation.z = 2.6;
    limbs.leftArm.rotation.z = -0.25;
  } else if (pose === 'sit') {
    limbs.leftLeg.rotation.x = -1.35;
    limbs.rightLeg.rotation.x = -1.25;
    limbs.leftArm.rotation.x = -0.35;
    limbs.rightArm.rotation.x = -0.35;
  }
}

/** True for a handle with a face and limbs — every creature factory returns one. */
function isCreature(handle: AssetHandle): handle is CreatureHandle {
  return typeof (handle as Partial<CreatureHandle>).setExpression === 'function';
}

/**
 * Everything a picture asks of a model once it is built: its face and pose,
 * then what only some models have — the mini's grab (after the pose, which
 * would otherwise set its arms), the tortoise's head and eyes, and a pet's
 * jet pack (the reader wears hers from {@link buildReaderKid}).
 */
function dressActor(handle: AssetHandle, actor: PictureActor): void {
  if (isCreature(handle)) {
    handle.setExpression(actor.mood ?? 'happy');
    applyPose(handle, actor.pose);
  }
  if (actor.model === 'mini') (handle as MiniHandle).setGrab(Math.min(1, Math.max(0, actor.grab ?? 0)));
  if (actor.model === 'tortoise') poseTortoise(handle.root, actor);
  if (actor.jetpack && actor.model !== 'kid' && actor.model !== 'jetpack') strapJetpack(handle, actor.jetpack === 'on');
}

/**
 * The duck bar from the Rail Race, as one standalone gate: two posts and the
 * striped bar, at **park scale** — the scale a `raceCart` seats its rider at.
 *
 * The bar's centre hangs at the race's own height for it,
 * `DUCK_CLEARANCE_AT_PARK_SCALE` (halfway between a sitting rider's head and a
 * ducked one, plus the bar's half depth), so a rider sitting up meets it and a
 * ducked one clears it, in the picture exactly as on the ride. The posts are
 * stretched on Y alone to reach it, the way `railRace/track.ts` stretches its
 * own.
 */
function createDuckBarGate(): AssetHandle {
  const root = new Group();
  const post = duckBarAssetGeometry('post');
  const bar = duckBarAssetGeometry('bar');
  post.computeBoundingBox();
  bar.computeBoundingBox();
  const postBox = post.boundingBox;
  const barBox = bar.boundingBox;
  // A picture is its own little flat stage, never on the planet, and these are
  // the prop's own local bounds — upright by construction, nothing leans.
  const postBottom = postBox?.min.y ?? 0; // flat-ok: a picture prop's own local bounds
  const postTop = postBox?.max.y ?? 1; // flat-ok: a picture prop's own local bounds
  const halfBar = barBox?.max.x ?? 1;
  const barCentre = DUCK_CLEARANCE_AT_PARK_SCALE;
  const stretch = barCentre / Math.max(0.01, postTop - postBottom);
  const frame = toonMaterial(PALETTE.buildingTrim);
  for (const side of [-1, 1] as const) {
    const mesh = solid(new Mesh(post, frame));
    mesh.scale.set(1, stretch, 1);
    mesh.position.set(side * halfBar * 0.92, -postBottom * stretch, 0);
    root.add(mesh);
  }
  const barMesh = solid(new Mesh(bar, toonMaterial(0xffffff, { map: hazardTapeTexture() })));
  barMesh.position.set(0, barCentre, 0);
  root.add(barMesh);
  return { root, height: barCentre };
}

/** The reader herself, dressed as she is today: `kid` is whoever holds the book. */
function buildReaderKid(look: ReaderLook, actor?: PictureActor): KidHandle {
  // A page may take the keyring off her bag (a story about a lost one).
  const kid: KidHandle = createKidWithLook(actor?.keyring === false ? { ...look, keychainId: '' } : look);
  if (actor?.jetpack) {
    // On her own anchor, the middle of her back, exactly as she wears one in
    // the park (`entities/WornJetpack.ts`).
    const pack = createJetpack();
    pack.setThrust(actor.jetpack === 'on' ? 1 : 0);
    pictured.push(pack.fire);
    kid.jetpackAnchor.add(pack.root);
  }
  return kid;
}

/** A jet pack on a pet's back: a smaller one, on the middle of the back it measures. */
function strapJetpack(handle: AssetHandle, firing: boolean): void {
  let back = Infinity;
  let low = Infinity;
  let high = -Infinity;
  visiblePoints(handle.root, (point) => {
    back = Math.min(back, point.z);
    low = Math.min(low, point.y);
    high = Math.max(high, point.y);
  });
  if (!Number.isFinite(back)) return;
  const pack = createJetpack(PET_JETPACK_SCALE);
  pack.setThrust(firing ? 1 : 0);
  pictured.push(pack.fire);
  pack.root.position.set(0, low + (high - low) * 0.42, back + 0.04); // flat-ok: a pet's own local bounds on the picture's flat stage
  handle.root.add(pack.root);
}

/** A pet's jet pack against the reader's — Trilla's in *Catch That Chicken!*. */
/** A hill the picture stands on: its brow runs right across the page, so it needs more sides than a ball. */
const HILL: RoundShape = { sides: 32, rings: 8 };

const PET_JETPACK_SCALE = 0.6;

/** The jet packs in the picture being built, and the moment their fire is drawn at. */
const pictured: PackFire[] = [];
/** The most of them in one picture: the same for every picture, so that they all have the one shader. */
const MOST_PICTURED = 4;
const PICTURED_AT = 3;

/** The seed of the tortoise in a picture, so Grandpa Tock is the same tortoise on every page. */
const PICTURE_TORTOISE_SEED = 0x70c4;

/**
 * Grandpa Tock's pose and face (`createTortoise` has no expression of its own):
 * his head mesh and the face group it carries, posed by hand.
 */
function poseTortoise(root: Object3D, actor: PictureActor): void {
  const head = root.getObjectByName('rr-tortoise-head');
  const face = head?.children.find((child) => child.type === 'Group');
  if (!head || !face) throw new Error("pagePictures: the tortoise has no 'rr-tortoise-head' carrying a face to pose");
  if (actor.pose === 'tuck') {
    // Into his shell: back by his head's own length, the face hidden.
    const box = new Box3().setFromObject(head);
    head.position.z -= (box.max.z - box.min.z) * 0.85;
    face.visible = false;
    return;
  }
  face.scale.y = actor.mood === 'blink' ? 0.2 : actor.mood === 'neutral' ? 0.55 : 1;
}

/** Builds one actor's model. Every branch is a factory the park itself uses. */
function buildActor(actor: PictureActor, look: ReaderLook, models: PictureModels): AssetHandle {
  const colour = actor.colour ? PALETTE[actor.colour] : undefined;
  switch (actor.model) {
    case 'kid':
      return buildReaderKid(look, actor);
    case 'ripika':
      return createPet('ripika');
    case 'trilla':
      return createPet('puff');
    case 'bunny':
      return createPet('bunny');
    case 'kitten':
      return createPet('kitten');
    case 'mouse':
      return createPet('mouse');
    case 'biscuit':
      return createBiscuit();
    case 'catBus':
      return createCatBus();
    case 'statue':
      return createRipikaStatue();
    case 'cart': {
      // At the size the race draws it: `RailRace` scales every cart by
      // `RIDE_SCALE`, so a bare one would be a toy beside the girl riding it.
      const cart = createCart(colour ?? PALETTE.markerPink);
      const root = new Group();
      cart.root.scale.setScalar(RIDE_SCALE);
      root.add(cart.root);
      return { root, height: RIDE_SCALE, dispose: () => cart.dispose() };
    }
    case 'raceCart': {
      // The cart with her riding in it, seated exactly as the race seats a
      // rival — a child of the cart at its own SEAT_HEIGHT — and both at park
      // scale, the scale the duck bar gate is hung for. Posed by the race's own
      // one owner of a rider's body: folded for `duck`, sat up otherwise, legs
      // hidden while ducking because the race hides them while racing (a
      // folded rider's legs sink through the tub floor).
      const cart = createCart(colour ?? PALETTE.markerPink);
      const kid = buildReaderKid(look);
      kid.root.position.y = SEAT_HEIGHT;
      cart.root.add(kid.root);
      const ducking = actor.pose === 'duck';
      poseRailRaceRider(kid, ducking ? { ...SEATED, duck: 1 } : SEATED);
      setRiderLegsVisible(kid, riderLegsShow(ducking ? 'racing' : 'waiting'));
      kid.setExpression(actor.mood ?? 'happy');
      return {
        root: cart.root,
        height: SEAT_HEIGHT + kid.height,
        dispose: () => cart.dispose(),
        resetHair: () => kid.resetHair(),
      } as AssetHandle;
    }
    case 'balloon':
      return createBalloon(models.toys, (actor.variant as BalloonKind | undefined) ?? 'dalmatian');
    case 'keychain': {
      const kind = actor.variant as KeychainKind | undefined;
      return createKeychain(kind && KEYCHAIN_KINDS.includes(kind) ? kind : 'star');
    }
    case 'bowl':
      return createBreakfastBowl(models.hotel, (actor.variant as BreakfastKind | undefined) ?? 'cheerios');
    case 'petBed':
      return createPetBed(models.hotel);
    case 'star':
      return createStarToy(colour ?? PALETTE.flowerYellow);
    case 'dragon':
      return createStoryDragon();
    case 'book':
      return createStoryBook(colour ?? PALETTE.markerPink);
    case 'duckBar':
      return createDuckBarGate();
    case 'mini':
      return createMini();
    case 'pinkWall':
      return createPinkWall({ length: 2 });
    case 'tortoise': {
      const tortoise = createTortoise(models.creatures, PICTURE_TORTOISE_SEED);
      // Settled at rest (his head bobs and blinks on a clock) — or, for
      // `stretch`, his poke at its fullest reach.
      if (actor.pose === 'stretch') tortoise.poke();
      tortoise.update?.(actor.pose === 'stretch' ? 1 : 0, 0);
      return tortoise;
    }
    case 'owl':
      return libraryArt().createLibraryOwl();
    case 'candyFloss':
      return createCandyFloss((actor.variant as FlossFlavour | undefined) ?? 'pink');
    case 'jetpack': {
      const pack = createJetpack();
      pack.setThrust(actor.jetpack === 'off' ? 0 : 1);
      pictured.push(pack.fire);
      return pack;
    }
    case 'discoBall': {
      // It hangs from its chain in the hotel; in a picture it stands on its
      // lowest point, like every other model here.
      const ball = createDiscoBall(models.hotel);
      const root = new Group();
      ball.root.position.y = -visibleBounds(ball.root).bottom;
      root.add(ball.root);
      return { root, height: ball.height, ...(ball.dispose ? { dispose: ball.dispose } : {}) };
    }
    case 'lollipopTree':
      return createLollipopTree({ variant: (actor.variant as TreeVariant | undefined) ?? 'plain', seed: PICTURE_TREE_SEED });
    case 'surpriseEgg':
      return createSurpriseEgg(colour ?? PALETTE.blossomPink, actor.accent ? PALETTE[actor.accent] : PALETTE.markerSky);
    case 'alienSaucer': {
      if (!SPACE_ALIEN_GLB.loaded) return { root: new Group(), height: 1 };
      // Fully arrived (it pops in from nothing in the sky), its pilot's near
      // arm up in a wave, and its tap target — a big sphere that draws
      // nothing — out of the picture's framing. Stood on its lowest point.
      const friend = createAlienSaucer();
      friend.setPresence(1);
      friend.update(0, 0);
      friend.hitTarget.visible = false;
      const root = new Group();
      const { bottom, top } = visibleBounds(friend.root);
      friend.root.position.y = -bottom;
      root.add(friend.root);
      return { root, height: top - bottom, dispose: () => friend.dispose() };
    }
    case 'libraryDesk':
      return libraryArt().createLibraryDesk();
    case 'readingLamp':
      return libraryArt().createLibraryReadingLamp();
    case 'bookcase':
      return buildPictureBookcase();
    case 'flossStick': {
      const root = new Group();
      root.add(createFlossStick());
      return { root, height: visibleBounds(root).top };
    }
    case 'stormCloud':
      return createStoryCloud(colour === undefined ? {} : { colour });
    case 'fluffyCloud':
      return createFluffyCloud();
    case 'rainbowArch':
      return createRainbowArch();
    case 'queuePosts':
      return createQueuePosts();
    case 'rubberDuck':
      return createRubberDuck();
    case 'parkBench':
      return createParkBench();
    case 'magnifyingGlass':
      return createMagnifyingGlass();
    case 'pancakeFootprint':
      return createPancakeFootprint();
    case 'giantFootprint':
      return createGiantFootprint();
    case 'spoon':
      return createSpoon();
    case 'flatStone':
      return createFlatStone();
    case 'stick':
      return createStick();
    case 'openBook':
      return createOpenBook(colour);
    case 'loosePage':
      return createLoosePage();
    case 'flower':
      return createStoryFlower({ ...(colour === undefined ? {} : { colour }), ...(actor.nibbled ? { nibbled: true } : {}) });
    case 'petal':
      return createPetal(colour);
    case 'picnicBlanket':
      return createPicnicBlanket();
    case 'sandwich':
      return createSandwich();
    case 'sandwichTower':
      return createSandwichTower();
    case 'sandwichHeap':
      return createSandwichHeap();
    case 'jamTart':
      return createJamTart();
    case 'cake':
      return createCake();
    case 'puddle':
      return createPuddle();
    case 'windowFrame':
      return createWindowFrame();
    case 'umbrellaInsideOut':
      return createInsideOutUmbrella();
    case 'battlement':
      return createBattlement();
    case 'storyWheel':
      return buildStoryWheel(actor, colour);
    case 'feather':
      return createFeather(colour);
    case 'twigNest':
      return createTwigNest();
    case 'biscuitTreat':
      return createBiscuitTreat();
  }
}

/** The seed of a picture's bookcase, so a page's shelf holds the same spines every time it is drawn. */
const PICTURE_SHELF_SEED = 0x5e1f;

/**
 * A wall case full of spines, for the pages set in the library: the kit's
 * case (`createLibraryBookcase`) with its rows stocked by the reading room's
 * own rule — `furnish.ts`'s `shelveFace`, the one owner of how a shelf is
 * filled — under a spec no readable slot names, so no gap is left for one.
 */
function buildPictureBookcase(): AssetHandle {
  const kind = 'wall';
  const art = libraryArt();
  const bookcase = createLibraryBookcase(kind);
  const shapes = art.libraryBookShapes();
  const books = art.shelveFace({ id: 'picture', kind, at: { x: 0, z: 0 }, facing: 0 }, false, new Rng(PICTURE_SHELF_SEED), shapes);
  bookcase.root.add(art.bookInstances(books, shapes, art.libraryBookMaterial()));
  return { root: bookcase.root, height: bookcase.height };
}

/** How much of the bracket's width the star fills when it is back in it. */
const STAR_IN_BRACKET = 0.9;

/**
 * The toy wheel: dark with its bracket empty unless the page says `lit`, when
 * the ring of lights is on and the golden star — the park's own star toy, in
 * `colour` or yellow — sits in the bracket on the hub's face, scaled to
 * {@link STAR_IN_BRACKET} of the bracket the Artist measured for it and stood
 * just in front of it. Both the star and the bracket are measured here, off
 * their own vertices, so neither size is typed twice.
 */
function buildStoryWheel(actor: PictureActor, colour: number | undefined): AssetHandle {
  const wheel = createStoryWheel(actor.lit ? { lit: true } : {});
  if (!actor.lit) return wheel;
  const star = createStarToy(colour ?? PALETTE.flowerYellow);
  const box = new Box3();
  visiblePoints(star.root, (point) => box.expandByPoint(point));
  const bracket = wheel.bracketBox.getSize(new Vector3());
  const span = Math.max(box.max.x - box.min.x, box.max.y - box.min.y); // flat-ok: the star toy's own local bounds on the picture's flat stage
  const fit = (Math.max(bracket.x, bracket.y) * STAR_IN_BRACKET) / span;
  const middle = box.getCenter(new Vector3());
  star.root.scale.setScalar(fit);
  star.root.position.set(
    wheel.bracketCentre.x - middle.x * fit,
    wheel.bracketCentre.y - middle.y * fit,
    wheel.bracketBox.max.z - box.min.z * fit,
  );
  wheel.root.add(star.root);
  return wheel;
}

/**
 * A model that drew nothing would still pass as "on the page" — a picture's
 * coverage is of its whole cast — so a factory handing back an empty group (a
 * kit node renamed, a visibility flag left off) is caught here, loudly, and
 * never by a child turning to a page with a hole in the story.
 */
function assertDrawsSomething(root: Object3D, actor: PictureActor): void {
  let seen = 0;
  visiblePoints(root, () => {
    seen += 1;
  });
  if (seen === 0) throw new Error(`pagePictures: the '${actor.model}' model drew nothing — no visible vertex under its root '${root.name}'`);
}

/** The seed of a picture's tree, so a page's tree is the same tree every time it is drawn. */
const PICTURE_TREE_SEED = 0x7ee5;

/** Degrees to radians. */
const DEG = Math.PI / 180;

/** Where the camera looks from, relative to the picture's centre: in front, a little above. */
const VIEW_DIRECTION = new Vector3(0, 0.18, 1).normalize();
/** Vertical field of view of the picture camera, degrees — long-ish, so a toy is not distorted. */
const PICTURE_FOV = 26;
/** Breathing room round the cast: 1 would touch the picture's edges. */
const FRAME_MARGIN = 1.16;

/**
 * Points the camera at everything in `cast`, fitted to the picture's aspect:
 * the cast's visible vertices are measured in the camera's own frame, the aim
 * is moved to the middle of them, and the camera backs off until the widest
 * and tallest of them are inside the frame with {@link FRAME_MARGIN} to spare.
 */
function frameCast(camera: PerspectiveCamera, cast: readonly Object3D[]): { target: Vector3; distance: number } {
  const points: Vector3[] = [];
  for (const root of cast) {
    root.updateMatrixWorld(true);
    visiblePoints(root, (point) => points.push(point.clone().applyMatrix4(root.matrixWorld)));
  }
  if (points.length === 0) {
    camera.position.set(0, 1, 6);
    camera.lookAt(0, 1, 0);
    return { target: new Vector3(0, 1, 0), distance: 6 }; // flat-ok: a point on the picture's own flat stage
  }
  const forward = VIEW_DIRECTION.clone();
  // The picture stage is a self-contained flat scene, not on the planet: its up is +Y.
  const right = new Vector3(0, 1, 0).cross(forward).normalize(); // flat-ok: the picture stage's own up
  const up = forward.clone().cross(right).normalize();
  const tanV = Math.tan((PICTURE_FOV * DEG) / 2);
  const tanH = tanV * (PICTURE_WIDTH / PICTURE_HEIGHT);

  // The middle of the cast as the camera sees it, then the distance that fits it.
  let target = new Vector3();
  for (const point of points) target.add(point);
  target.multiplyScalar(1 / points.length);
  let distance = 0;
  for (let pass = 0; pass < 2; pass += 1) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const offset = new Vector3();
    for (const point of points) {
      offset.subVectors(point, target);
      const x = offset.dot(right);
      const y = offset.dot(up);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    target = target
      .clone()
      .addScaledVector(right, (minX + maxX) / 2)
      .addScaledVector(up, (minY + maxY) / 2);
    distance = 0;
    for (const point of points) {
      offset.subVectors(point, target);
      const x = Math.abs(offset.dot(right));
      const y = Math.abs(offset.dot(up));
      const z = offset.dot(forward);
      distance = Math.max(distance, z + (x * FRAME_MARGIN) / tanH, z + (y * FRAME_MARGIN) / tanV);
    }
  }
  camera.position.copy(target).addScaledVector(forward, distance);
  camera.near = Math.max(0.01, distance * 0.05);
  camera.far = distance * 6 + 40;
  camera.updateProjectionMatrix();
  camera.lookAt(target);
  return { target, distance };
}

/** The light rig: the park's three (hemisphere, warm key, cool fill) plus a soft rim from behind. */
function addLights(scene: Scene, picture: PagePicture): void {
  const ground = picture.ground ? PALETTE[picture.ground] : PALETTE.grass;
  if (picture.night) {
    scene.add(new HemisphereLight(PALETTE.ambientNight, ART.creamDark, 1.55));
    const moon = new DirectionalLight(PALETTE.moon, 1.5);
    moon.position.set(-2.4, 3.8, 2.6);
    scene.add(moon);
    // The soft rim: warm, from behind, so the silhouette glows as if a lamp
    // (or a cloud of fireflies) were just out of the picture.
    const rim = new DirectionalLight(PALETTE.fairyWarm, 1.6);
    rim.position.set(1.5, 2.4, -3.2);
    scene.add(rim);
    return;
  }
  scene.add(new HemisphereLight(PALETTE.ambientDay, ground, 1.2));
  const key = new DirectionalLight(PALETTE.sunDay, 2.0);
  key.position.set(2.4, 3.6, 2.8);
  scene.add(key);
  const fill = new DirectionalLight(PALETTE.skyDayBottom, 0.55);
  fill.position.set(-2.6, 1.8, -1.6);
  scene.add(fill);
  const rim = new DirectionalLight(ART.cream, 1.1);
  rim.position.set(-1, 2.2, -3.4);
  scene.add(rim);
}

/**
 * **The steps that compile every program a picture can need**, to be run a
 * few at a time (the bus ride's warm-up does; the reader runs whatever is left
 * before the first book opens).
 *
 * Every model in `PICTURE_MODELS` as `buildActor` builds it, every variant a
 * book actually asks for (a balloon, keyring or breakfast of its own kind),
 * and the hill — each compiled under the day rig and the night rig with a
 * render target bound, so the variants linked are exactly the ones a picture
 * asks for (`renderer.compile` reads the bound target). Then one material per
 * program is kept in `pins` for good, and everything else is let go. Nothing
 * here is ever drawn, so no texture or buffer is ever uploaded.
 */
export function pictureWarmSteps(renderer: WebGLRenderer, look: ReaderLook, models: PictureModels, pins: Material[]): (() => void)[] {
  const actors = new Map<string, PictureActor>();
  for (const model of PICTURE_MODELS) actors.set(model, { model });
  // What a bare model does not show: a jet pack on the reader and on a pet,
  // the lit wheel's ring of lights with the star in its bracket, and
  // every flavour of floss. The story-props kit is decoded by the first of its
  // factories to run, so that one-off decode happens here too, behind the bus.
  actors.set('storyWheel:lit', { model: 'storyWheel', lit: true });
  actors.set('kid:jetpack', { model: 'kid', jetpack: 'on' });
  actors.set('trilla:jetpack', { model: 'trilla', jetpack: 'on' });
  for (const flavour of ['pink', 'blue', 'rainbow'] as const satisfies readonly FlossFlavour[]) {
    actors.set(`candyFloss:${flavour}`, { model: 'candyFloss', variant: flavour });
  }
  for (const book of BOOKS) {
    for (const picture of [book.titlePicture, ...book.pages.map((page) => page.picture)]) {
      for (const actor of picture.cast) {
        if (actor.variant !== undefined) actors.set(`${actor.model}:${actor.variant}`, { model: actor.model, variant: actor.variant });
      }
    }
  }
  const built: Object3D[] = [];
  const camera = new PerspectiveCamera(PICTURE_FOV, PICTURE_WIDTH / PICTURE_HEIGHT, 0.05, 100);
  const rigs = [false, true].map((night) => {
    const scene = new Scene();
    addLights(scene, { cast: [], sky: 'skyDayBottom', night });
    return scene;
  });
  const steps: (() => void)[] = [];
  for (const actor of actors.values()) {
    steps.push(() => {
      const handle = buildActor(actor, look, models);
      dressActor(handle, actor);
      built.push(handle.root);
    });
  }
  // The hill under every grounded picture: a plain toon dome.
  steps.push(() => built.push(blob(6, toonMaterial(PALETTE.grass), [1, 0.15, 1], HILL)));
  // And the fire out of a jet pack, which is nobody's own.
  steps.push(() => built.push(new PackFires([], MOST_PICTURED).root));
  for (let index = 0; index <= actors.size + 1; index += 1) {
    for (const rig of rigs) {
      steps.push(() => {
        const actor = built[index];
        if (actor) compileIntoTarget(renderer, actor, camera, rig);
      });
    }
  }
  steps.push(() => {
    const held = new Set<unknown>();
    for (const actor of built) pinPrograms(renderer, actor, pins, held);
    built.length = 0;
  });
  return steps;
}

/**
 * The one ink pass every picture is drawn with. Each picture has a target of
 * its own, so a pass that went with the target made the lines' shaders again
 * for every picture.
 */
const pictureInk = new WeakMap<WebGLRenderer, InkPass>();
function inkOf(renderer: WebGLRenderer): InkPass {
  let ink = pictureInk.get(renderer);
  if (!ink) pictureInk.set(renderer, (ink = new InkPass()));
  return ink;
}

/** `renderer.compile`, and the lines' shaders with it, with a render target bound the way `renderPicture` binds one. */
function compileIntoTarget(renderer: WebGLRenderer, subject: Object3D, camera: PerspectiveCamera, rig: Scene): void {
  const target = new WebGLRenderTarget(1, 1);
  const previous = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(target);
    renderer.compile(subject, camera, rig);
    const parts: Object3D[] = [];
    subject.traverse((part) => parts.push(part));
    const ink = inkOf(renderer);
    ink.warm(renderer, parts, rig, camera);
    ink.rest();
  } finally {
    renderer.setRenderTarget(previous);
    target.dispose();
  }
}

/**
 * Keeps, in `pins`, one material for every shader program `root`'s materials
 * were compiled to that no pin holds yet — a program lives exactly as long as
 * some material using it does — and lets everything else go: the other
 * materials are disposed, every geometry the tree owns too, and a kept
 * material drops its own textures (a program needs none of them, and a
 * creature's face is five 512² canvases).
 */
export function pinPrograms(renderer: WebGLRenderer, root: Object3D, pins: Material[], held: Set<unknown>): void {
  root.traverse((object) => {
    const mesh = object as Partial<Mesh>;
    const materials: Material[] = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const material of materials) {
      if (isShared(material) || pins.includes(material)) continue;
      const programs = (renderer.properties.get(material) as { programs?: Map<string, unknown> }).programs;
      const fresh = programs ? [...programs.values()].filter((program) => !held.has(program)) : [];
      if (fresh.length === 0) {
        material.dispose();
        continue;
      }
      for (const program of fresh) held.add(program);
      pins.push(material);
      const slots = material as unknown as Record<string, unknown>;
      for (const [key, value] of Object.entries(slots)) {
        if ((value as Partial<Texture> | null)?.isTexture === true && !isShared(value as Texture)) slots[key] = null;
      }
      for (const [key, value] of Object.entries(material.userData)) {
        if (Array.isArray(value) && value.some((item) => (item as Partial<Texture>)?.isTexture === true)) {
          material.userData[key] = [];
        }
      }
    }
    if (mesh.geometry && !isShared(mesh.geometry)) mesh.geometry.dispose();
  });
}

/** linear 0..1 → sRGB 0..255, the standard transfer curve. */
function encodeSrgb(linear: number): number {
  const c = linear <= 0 ? 0 : linear >= 1 ? 1 : linear;
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.round(s * 255);
}

/** 8-bit linear → 8-bit sRGB, for the fully opaque pixels (nearly all of them). */
const LINEAR_TO_SRGB = (() => {
  const table = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i += 1) table[i] = encodeSrgb(i / 255);
  return table;
})();

/**
 * Renders one picture into a fresh canvas of {@link PICTURE_WIDTH} ×
 * {@link PICTURE_HEIGHT}, transparent where no model is. Restores everything it
 * changes on the renderer.
 */
export function renderPicture(renderer: WebGLRenderer, picture: PagePicture, look: ReaderLook, models: PictureModels): RenderedPicture {
  const pixels = new Uint8Array(PICTURE_WIDTH * PICTURE_HEIGHT * 4);
  const target = drawPicture(renderer, picture, look, models);
  renderer.readRenderTargetPixels(target, 0, 0, PICTURE_WIDTH, PICTURE_HEIGHT, pixels);
  target.dispose();
  return developPicture(pixels);
}

/** The same picture without waiting for the GPU to finish it: for one drawn while the park goes on (the owl's book). */
export async function renderPictureLater(renderer: WebGLRenderer, picture: PagePicture, look: ReaderLook, models: PictureModels): Promise<RenderedPicture> {
  const pixels = new Uint8Array(PICTURE_WIDTH * PICTURE_HEIGHT * 4);
  const target = drawPicture(renderer, picture, look, models);
  try {
    await renderer.readRenderTargetPixelsAsync(target, 0, 0, PICTURE_WIDTH, PICTURE_HEIGHT, pixels);
  } finally {
    target.dispose();
  }
  return developPicture(pixels);
}

/** Draws `picture` on the GPU. The caller reads and disposes the target. */
function drawPicture(renderer: WebGLRenderer, picture: PagePicture, look: ReaderLook, models: PictureModels): WebGLRenderTarget {
  const scene = new Scene();
  addLights(scene, picture);

  pictured.length = 0;
  const cast: Object3D[] = [];
  const handles: AssetHandle[] = [];
  for (const actor of picture.cast) {
    const handle = buildActor(actor, look, models);
    handles.push(handle);
    const root = handle.root;
    assertDrawsSomething(root, actor);
    const [x, y, z] = actor.at ?? [0, 0, 0];
    root.position.set(x, y, z);
    root.rotation.y = (actor.turn ?? 0) * DEG;
    if (actor.size !== undefined) root.scale.setScalar(actor.size);
    dressActor(handle, actor);
    scene.add(root);
    cast.push(root);
  }
  for (const handle of handles) (handle as Partial<KidHandle>).resetHair?.();
  const fires = pictured.length > 0 ? new PackFires(pictured, MOST_PICTURED) : null;
  if (fires) {
    fires.update(PICTURED_AT);
    scene.add(fires.root);
  }

  const camera = new PerspectiveCamera(PICTURE_FOV, PICTURE_WIDTH / PICTURE_HEIGHT, 0.05, 100);
  const framed = frameCast(camera, cast);

  // The hill under their feet: a wide, gentle dome in the ground colour whose
  // top is the floor. Not part of the framing — it is scenery — and sized from
  // it, so it always runs out under the camera and off both sides of the
  // picture, and only its far edge shows, as the brow of a hill.
  if (picture.ground) {
    const radius = Math.max(6, framed.distance * 1.1);
    const rise = 0.9;
    const hill = blob(radius, toonMaterial(PALETTE[picture.ground]), [1, rise / radius, 1], HILL);
    hill.position.set(framed.target.x, -rise, 0);
    scene.add(hill);
    camera.far = Math.max(camera.far, framed.distance + radius * 2);
    camera.updateProjectionMatrix();
  }

  const target = new WebGLRenderTarget(PICTURE_WIDTH, PICTURE_HEIGHT, { samples: 4 });
  const previousTarget = renderer.getRenderTarget();
  const previousClear = renderer.getClearColor(new Color());
  const previousAlpha = renderer.getClearAlpha();
  const ink = inkOf(renderer);
  try {
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, true);
    ink.render(renderer, scene, camera);
  } finally {
    renderer.setRenderTarget(previousTarget);
    renderer.setClearColor(previousClear, previousAlpha);
    // Out of the scene before the scene is let go, or its shaders would go too.
    ink.rest();
    // Everything in the scene — the cast *and* the hill, which is scenery and
    // so never in `cast` — goes with it. `disposeTree` skips what a cache owns
    // (the toon ramp, the hazard tape), so only this picture's own is freed.
    disposeTree(scene);
    for (const handle of handles) handle.dispose?.();
  }
  return target;
}

/** The canvas a page is painted from, out of a drawn picture's pixels. */
function developPicture(pixels: Uint8Array): RenderedPicture {
  const canvas = document.createElement('canvas');
  canvas.width = PICTURE_WIDTH;
  canvas.height = PICTURE_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('pagePictures: no 2D context to paint a picture into.');
  const image = ctx.createImageData(PICTURE_WIDTH, PICTURE_HEIGHT);
  const out = image.data;
  let covered = 0;
  const row = PICTURE_WIDTH * 4;
  for (let y = 0; y < PICTURE_HEIGHT; y += 1) {
    // GL's rows run bottom-up; a canvas's run top-down.
    const from = (PICTURE_HEIGHT - 1 - y) * row;
    const to = y * row;
    for (let x = 0; x < row; x += 4) {
      const alpha = pixels[from + x + 3] ?? 0;
      if (alpha === 0) continue;
      covered += 1;
      if (alpha === 255) {
        out[to + x] = LINEAR_TO_SRGB[pixels[from + x] ?? 0] ?? 0;
        out[to + x + 1] = LINEAR_TO_SRGB[pixels[from + x + 1] ?? 0] ?? 0;
        out[to + x + 2] = LINEAR_TO_SRGB[pixels[from + x + 2] ?? 0] ?? 0;
      } else {
        // An edge pixel the multisample resolve blended with the transparent
        // clear: premultiplied, so divide the alpha back out before encoding.
        const a = alpha / 255;
        out[to + x] = encodeSrgb((pixels[from + x] ?? 0) / 255 / a);
        out[to + x + 1] = encodeSrgb((pixels[from + x + 1] ?? 0) / 255 / a);
        out[to + x + 2] = encodeSrgb((pixels[from + x + 2] ?? 0) / 255 / a);
      }
      out[to + x + 3] = alpha;
    }
  }
  ctx.putImageData(image, 0, 0);
  return { canvas, coverage: covered / (PICTURE_WIDTH * PICTURE_HEIGHT) };
}

/**
 * **The reading room's own models, for a page that pictures the library** —
 * the owl, the desk, the lamp, a stocked shelf — from the reading room's lazy
 * chunk (`world/interiors.ts`'s `LIBRARY_ROOM`, `room.ts`'s
 * `LIBRARY_PICTURE_ART`), never imported here. The reader is a lazy chunk of
 * its own; a module both chunks imported would be split into a third, shared
 * one, and a chunk whose own import failed once can never be fetched again
 * (`world/lazyChunks.ts`). So `LazyBookReader` loads the room before it builds
 * the reader, and the pictures ask for its art here.
 */
function libraryArt(): LibraryPictureArt {
  const room = LIBRARY_ROOM.loaded;
  if (!room) throw new Error('pagePictures: the reading room is not loaded — LazyBookReader loads LIBRARY_ROOM before the reader');
  return room.LIBRARY_PICTURE_ART;
}
