import { Group, Mesh, Sprite, SpriteMaterial, Vector3, type Material, type MeshToonMaterial } from 'three';
import { damp } from '../../core/mathUtils';
import { PALETTE } from '../../core/palette';
import { glowTexture } from '../../core/textures';
import { createLibrarySecretLeaf, libraryBookMaterial, libraryBookShapes } from '../../art/models/libraryRoomAssets';
import { createLibrarySecretBook, librarySecretBookSize } from '../../art/models/libraryDenAssets';
import { denKitBounds } from '../../art/models/libraryDenKit';
import { isShared } from '../../art/style/materials';
import { playSecretDoor, playSecretThunk } from '../../ui/chime';
import { bakedBodyMaterial } from '../../art/style/bake';
import { SHELF_LAMP_SOLID, shelfLampGeometry } from '../../art/models/shelfLamp';
import { bookcaseCentre, bookInstances, bookSpot, PULL_BOOK_PROUD, StackFader, type PlacedBook } from './furnish';
import { LIBRARY_SECRET_BOOK, LIBRARY_SECRET_BOOKCASE, type LocalPoint } from './layout';
import { libraryDenGap } from './shell';
import type { Mover } from '../../physics/Physics';
import type { BoxFootprint, LibraryProps, LibraryStandable } from './props';
import { notToon } from '../../art/style/notToon';

/**
 * **The secret shelf's leaf** (#719, plan Step 12) — the bookcase a child
 * pulls a gold book from, which then swings slowly open into the hidden den
 * behind the reading room's west wall.
 *
 * ## The hinge
 *
 * The leaf is `createLibrarySecretLeaf`'s wall case, re-originated on its
 * back-left vertical edge, under a {@link hinge} Group stood on the west
 * wall's inner face at the doorway's south edge and turned to the case's
 * facing: the leaf's length runs north from the hinge along the wall, its
 * books face the room, and shut it stands exactly where an ordinary case
 * would. Swinging it is `leaf.rotation.y` 0 → +π/2 and nothing else: at π/2 it
 * lies flat against the den's south wall, books facing into the den, its far
 * end four metres in. (Plan Decision 21: the Artist's front-left hinge would
 * have swung it out into the room, 1.9 m across stack-2-1 and through the
 * puller.)
 *
 * ## Solid as drawn, on every frame of the swing (#891)
 *
 * The leaf is one moving solid made from its drawing ({@link SecretLeaf.solid},
 * `Physics.movingSolid`), so shut, mid-swing and open it is solid exactly
 * where it is drawn — there is no state in which the drawn leaf is hollow
 * (Decision 23). Its two resting footprints — shut, `bookcase west-2`, the
 * name every existing hook knows; open, {@link SECRET_LEAF_OPEN} — go through
 * `LibraryProps.box`, so both are held clear of every stand spot the moment
 * the room is built. **Under the old engine the shut box held the doorway for
 * the whole swing; now the doorway opens as the drawn leaf swings out of it**,
 * away from her and into the den. `openInstantly` is the guard's road
 * (Decision 24): found in the den with the leaf shut, it is open with no
 * sound and no sweep.
 *
 * ## What she sees
 *
 * The gold book — the Artist's (`libraryDen.glb`'s `secretBook`: a fat gold
 * tome taller than any book in the room, a raised star on its spine) —
 * twinkles now and then while the leaf is shut: a warm wink in front of its
 * star, and the star itself brightening with it. Pulled, it slides
 * {@link SLIDE} out over {@link SLIDE_SECONDS} with a creak, then the whole
 * case swings {@link SWING_SECONDS} on an ease-out cubic — quick off the wall,
 * slowing to the thunk — and the book eases home.
 */

/** The open leaf's footprint, by name: the shut one keeps its case's (`bookcase west-2`). */
export const SECRET_LEAF_OPEN = 'the secret shelf, open';

/** How far the pull book slides out, metres, and over how long. */
export const SLIDE = 0.12;
export const SLIDE_SECONDS = 0.3;
/** How long the swing takes, from the end of the slide to the thunk. */
export const SWING_SECONDS = 1.6;
/**
 * Where the swing ends: a quarter turn, flat against the den's south wall.
 * **The one owner of the turn**: the drawn leaf lands here, and the open
 * footprint is the shut one turned this far about the hinge
 * ({@link turnedAboutHinge}), so neither can land without the other.
 */
export const SWING_END = Math.PI / 2;
/** The pull book's ease home after the landing: a half-life. */
const BOOK_HOME_HALF_LIFE = 0.08;
/** The twinkle on the gold book: one wink every this many seconds while shut. */
export const TWINKLE_PERIOD = 4.5;
/** The twinkle's sprite: its size, and how far in front of the star on the book's spine it floats. */
const TWINKLE_SIZE = 0.3;
const TWINKLE_OUT = 0.06;
/** How much brighter than at rest the spine's star glows at the top of a wink: its emissive is the kit's rest glow plus this times the wink. */
const STAR_WINK_GLOW = 1.2;

/**
 * **A footprint turned `angle` about the hinge**, room-local, `angle` in the
 * leaf's own `rotation.y` sense: the box that covers the drawn leaf at that
 * turn, exactly as the shut footprint covers it at 0. The open footprint is
 * the shut one turned {@link SWING_END}.
 */
export function turnedAboutHinge(box: BoxFootprint, hinge: LocalPoint, angle: number): BoxFootprint {
  const dx = box.x - hinge.x;
  const dz = box.z - hinge.z;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    x: hinge.x + dx * cos + dz * sin,
    z: hinge.z - dx * sin + dz * cos,
    facing: (((box.facing + (angle * 180) / Math.PI) % 360) + 360) % 360,
    halfLength: box.halfLength,
    halfDepth: box.halfDepth,
  };
}

export class SecretLeaf {
  /** On the west wall's inner face at the doorway's south edge, turned to the case's facing; holds {@link leaf}. */
  readonly hinge = new Group();
  /** The swinging part: the case, its row of books, the pull book and its twinkle. `rotation.y` is {@link angle}. */
  readonly leaf = new Group();
  /** The gold book she pulls (`library.secretBook`, the Artist's), in the leaf's frame: its origin the middle of its base, its spine to the leaf's +Z. */
  readonly pullBook: Group;
  /** The twinkle over the pull book — shut only. */
  readonly twinkle: Sprite;
  /** Where the pull book stands in the room while the leaf is shut — its zone sits here, and never moves (Decision 35). */
  readonly shutBookRoom: LocalPoint;
  /** The two footprints, room-local: the shut case where an ordinary one stands, and the open leaf along the den's south wall. */
  readonly shutFootprint: BoxFootprint;
  readonly openFootprint: BoxFootprint;
  /**
   * **The leaf's solid** (#891): the drawn case, its books and the pull book,
   * one moving solid turning with it on its hinge — shut, mid-swing and open,
   * it is solid exactly where it is drawn, and nowhere else.
   */
  readonly solid: Mover;
  /** Its height: the top a jump lands on, shut or open. */
  private readonly height: number;
  /**
   * The open leaf's fade, built on the **open** footprint: it stands between
   * the camera and a child in the den, and it can never fire while the leaf is
   * shut, when that footprint is empty den floor nobody can reach.
   */
  readonly fader: StackFader;

  private readonly bookHome: Vector3;
  private readonly twinkleMaterial: SpriteMaterial;
  /** The star on the pull book's spine, its own paint, and its glow at rest (the kit's). */
  private readonly starMaterial: MeshToonMaterial;
  private readonly starRest: number;
  private state: 'shut' | 'swinging' | 'open' = 'shut';
  /** Seconds since the pull. */
  private tau = 0;
  private angleNow = 0;
  /** How far the pull book is out of its row. */
  private slide = 0;

  constructor(props: LibraryProps, roomRoot: Group, books: readonly PlacedBook[]) {
    const spec = LIBRARY_SECRET_BOOKCASE;
    const model = createLibrarySecretLeaf();
    const { length, depth, height } = model.size;
    const [, gapSouth] = libraryDenGap();
    const hingeAt: LocalPoint = { x: spec.at.x, z: gapSouth };
    const yaw = (spec.facing * Math.PI) / 180;

    // The hinge: the case's back on the wall's inner face, at the doorway's
    // south edge, turned to the case's facing — asset +X along the wall to the
    // north, asset +Z out into the room.
    this.hinge.name = 'library.secretShelf';
    this.hinge.position.set(hingeAt.x, 0, hingeAt.z);
    this.hinge.rotation.y = yaw; // flat-ok: room-local yaw in the library's own flat space at (-600, -600), off the sphere
    this.leaf.name = 'library.secretShelf.leaf';
    this.hinge.add(this.leaf);
    this.leaf.add(model.root);

    // Its row of books, carried from the case-centred frame the furnisher drew
    // them in onto the leaf's back-left origin, in a paint of the leaf's own.
    const toLeaf = new Vector3(length / 2, 0, depth / 2);
    const bookMaterial = libraryBookMaterial().clone();
    const row = bookInstances(books, libraryBookShapes(), bookMaterial, toLeaf);
    row.name = 'library.secretShelf.books';
    this.leaf.add(row);

    // The pull book: the Artist's gold tome, standing proud of its row the way
    // a readable book does — the one book on this case that does something,
    // drawn as the one book a child's eye goes to. Every paint on it is its
    // own — a paint from the kit's shared cache is cloned — so the open leaf
    // fades the book and nothing else painted the same.
    const book = createLibrarySecretBook();
    this.pullBook = book.root;
    this.starMaterial = book.starMaterial;
    this.starRest = book.starMaterial.emissiveIntensity;
    const ownPaint: Material[] = [];
    this.pullBook.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      if (isShared(part.material as Material)) part.material = (part.material as Material).clone();
      ownPaint.push(part.material as Material);
    });
    // `bookSpot` stands a book's front `proud` past the row's spines, reading
    // its front as half its depth from its middle; this book's front is its
    // spine and star, standing `proud` past its boards' half-depth — so it is
    // handed twice that reach as its depth.
    const size = librarySecretBookSize();
    const spineReach = size.depth / 2 + size.proud;
    this.bookHome = bookSpot(spec.kind, LIBRARY_SECRET_BOOK.shelf, LIBRARY_SECRET_BOOK.along, 2 * spineReach, PULL_BOOK_PROUD).add(toLeaf);
    this.pullBook.position.copy(this.bookHome);
    this.leaf.add(this.pullBook);

    // The twinkle: one warm wink in front of the star on its spine, shut only.
    const star = denKitBounds(['secretBook-star']);
    this.twinkleMaterial = notToon('light', new SpriteMaterial({ map: glowTexture(PALETTE.fairyWarm), transparent: true, depthWrite: false, opacity: 0 }));
    this.twinkle = new Sprite(this.twinkleMaterial);
    this.twinkle.name = 'library.secretBook.twinkle';
    this.twinkle.scale.setScalar(TWINKLE_SIZE);
    this.twinkle.position.copy(this.bookHome).add(new Vector3((star.minX + star.maxX) / 2, (star.minY + star.maxY) / 2, star.maxZ + TWINKLE_OUT));
    this.twinkle.visible = false;
    this.leaf.add(this.twinkle);
    roomRoot.add(this.hinge);

    // Where the shut book stands in the room: the leaf's frame at angle 0,
    // through the hinge.
    this.shutBookRoom = {
      x: hingeAt.x + this.bookHome.x * Math.cos(yaw) + this.bookHome.z * Math.sin(yaw),
      z: hingeAt.z - this.bookHome.x * Math.sin(yaw) + this.bookHome.z * Math.cos(yaw),
    };

    // Both of its resting footprints, keep-out checked as they go down. Shut,
    // the case stands where an ordinary one would; open, it is that box turned
    // the swing's own quarter about the hinge. Neither is a solid: the leaf is.
    const centre = bookcaseCentre(spec);
    this.shutFootprint = { x: centre.x, z: centre.z, facing: spec.facing, halfLength: length / 2, halfDepth: depth / 2 };
    this.openFootprint = turnedAboutHinge(this.shutFootprint, hingeAt, SWING_END);
    this.height = height;
    props.box(`bookcase ${spec.id}`, this.shutFootprint, height, Number.NaN, false);
    props.box(SECRET_LEAF_OPEN, this.openFootprint, height, Number.NaN, false);
    // Solid as drawn (#891): the leaf itself, turning with it on its hinge —
    // shut, mid-swing and open alike, so it is never hollow and never
    // somewhere it is not drawn. It swings away from her, into the den, which
    // is shut away behind it until it does.
    this.solid = props.moving('the secret shelf', this.leaf, 'box');

    // The lamp along its top, like every case's: it swings with the leaf.
    const lampPaint = bakedBodyMaterial();
    const lamp = new Mesh(shelfLampGeometry(), lampPaint);
    lamp.name = 'library.secretShelf.lamp';
    lamp.position.set(length / 2, height, depth);
    this.leaf.add(lamp);
    props.moving("the secret shelf's lamp", lamp, SHELF_LAMP_SOLID);

    const fading: Material[] = [...model.materials, bookMaterial, ...ownPaint, lampPaint];
    this.fader = new StackFader(
      'secret-shelf-open',
      this.leaf,
      { x: this.openFootprint.x, z: this.openFootprint.z },
      this.openFootprint.facing,
      { length, depth, height },
      fading,
    );
  }

  /**
   * **The top the leaf rests with** — the shut case's, under its own name, or
   * the open leaf's along the den's south wall (`SECRET_LEAF_OPEN`) — or null
   * while it swings, when its top is moving and nowhere to measure a landing.
   */
  get standable(): LibraryStandable | null {
    if (this.state === 'swinging') return null;
    const open = this.state === 'open';
    return {
      what: open ? SECRET_LEAF_OPEN : `bookcase ${LIBRARY_SECRET_BOOKCASE.id}`,
      top: this.height,
      footprint: open ? this.openFootprint : this.shutFootprint,
    };
  }

  /** Landed open: the leaf lies along the den's south wall. */
  get open(): boolean {
    return this.state === 'open';
  }

  /** Mid-swing: the leaf is turning on its hinge, solid where it is drawn. */
  get swinging(): boolean {
    return this.state === 'swinging';
  }

  /** The leaf's turn from shut, radians, 0 to `SWING_END`. */
  get angle(): number {
    return this.angleNow;
  }

  /**
   * **Pull the book.** Ignored unless the leaf is shut (a second press
   * mid-swing, or on an open leaf, does nothing): the creak, the slide, then
   * the swing, frame by frame in {@link update}. True when it started.
   */
  pull(): boolean {
    if (this.state !== 'shut') return false;
    this.state = 'swinging';
    this.tau = 0;
    playSecretDoor();
    return true;
  }

  /**
   * One frame: the twinkle while shut; the slide and the swing while
   * swinging — the angle is `SWING_END · (1 − (1 − u)³)` with `u` the swing's
   * own clock, monotone and never past `SWING_END`; on `u ≥ 1` the landing,
   * the leaf at rest open; and the book easing home after.
   */
  update(dt: number, elapsed: number): void {
    const shut = this.state === 'shut';
    this.twinkleMaterial.opacity = shut ? Math.pow(Math.max(0, Math.sin((elapsed * 2 * Math.PI) / TWINKLE_PERIOD)), 8) : 0;
    this.twinkle.visible = this.twinkleMaterial.opacity > 0.001;
    this.starMaterial.emissiveIntensity = this.starRest + STAR_WINK_GLOW * this.twinkleMaterial.opacity;
    if (this.state === 'swinging') {
      this.tau += dt;
      this.slide = SLIDE * Math.min(1, this.tau / SLIDE_SECONDS);
      const u = Math.min(1, Math.max(0, (this.tau - SLIDE_SECONDS) / SWING_SECONDS));
      this.setAngle(SWING_END * (1 - Math.pow(1 - u, 3)));
      if (u >= 1) this.land(true);
    } else if (this.slide > 0) {
      this.slide = damp(this.slide, 0, BOOK_HOME_HALF_LIFE, dt);
      if (this.slide < 1e-3) this.slide = 0;
    }
    this.pullBook.position.z = this.bookHome.z + this.slide;
  }

  /**
   * **Open, now, silently** — the guard's road (plan Decision 24), and the way
   * a `/library?at=` link into the den, or a save restored there, finds the
   * leaf: no creak, no swing through anyone, open this frame.
   */
  openInstantly(): void {
    if (this.state === 'open') return;
    this.land(false);
    this.slide = 0;
    this.pullBook.position.z = this.bookHome.z;
  }

  /** **Shut, now** — every visit from the park starts shut, so the trick is there to find again. */
  closeInstantly(): void {
    if (this.state === 'shut') return;
    this.state = 'shut';
    this.tau = 0;
    this.slide = 0;
    this.setAngle(0);
    this.pullBook.position.z = this.bookHome.z;
  }

  /** The landing: exactly `SWING_END`, and the thunk if it was a swing. */
  private land(sound: boolean): void {
    this.setAngle(SWING_END);
    this.state = 'open';
    if (sound) playSecretThunk();
  }

  private setAngle(angle: number): void {
    this.angleNow = angle;
    this.leaf.rotation.y = angle; // flat-ok: the leaf's turn on its own hinge, room-local in the library's flat space
  }
}
