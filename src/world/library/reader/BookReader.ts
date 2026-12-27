import {
  BufferAttribute,
  Color,
  DataTexture,
  DirectionalLight,
  FrontSide,
  BackSide,
  Group,
  HemisphereLight,
  type Material,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  type Texture,
  Vector3,
  type MeshToonMaterial,
  type WebGLRenderer,
  type Object3D,
} from 'three';
import { inkPassOf, renderInked } from '../../../core/inkPass';
import { PALETTE } from '../../../core/palette';
import { gameStore, type GameState } from '../../../state';
import { kidLookOf } from '../../../entities/kidLook';
import { minTextPx, uiUnitPx } from '../../../core/uiScale';
import { tapCandidate, tapDriftedTooFar, type TapCandidate } from '../../../core/input/tapGesture';
import { disposeTree, isShared, markShared, toonMaterial } from '../../../art/style/materials';
import {
  createReaderCover,
  READER_BLOCK_THICKNESS,
  READER_BOARD_OVERHANG,
  READER_PAGE_HEIGHT,
  READER_PAGE_WIDTH,
  type ReaderCoverHandle,
} from './readerAssets';
import { bookById, type LibraryBook } from '../books';
import { LIFT_SECONDS, liftCorner, smootherstep, TURN_SECONDS, writeLeaf, type LeafGrid } from './pageCurl';
import { bookFaces, chapterBookFits, measureWords, PAGE_CANVAS_HEIGHT, PageArtist, type PageFace, type PaintedFace } from './pageFaces';
import { pictureWarmSteps, pinPrograms, type ReaderLook } from './pagePictures';
import { READER_WORDS } from './readerWords';
import type { LongBookVolume, LongPage, LongPlace } from './longBook';
import { LongBookDrawings, openLongBook } from './longBookFiles';
import { LongBookmark } from './longBookmark';
import { LongBookContents } from './LongBookContents';
import { PAGE_CANVAS_WIDTH, PAGE_FRAME_INSET } from './pageGeometry';
import { iconSvg } from '../../../core/icons';
import { notToon } from '../../../art/style/notToon';

/**
 * **The library's book reader: a real book, open in front of you** (#717).
 *
 * Jim, 13 October 2026: *"render the 3d models to textures, and then use those
 * mapped onto the pages; have a page-turning effect that simulates real paper
 * on a mesh of a page."* So this is not a panel. It is a three.js book — two
 * cover boards, a block of paper on each, and a leaf of paper for every page
 * that turns — drawn in its own little scene over the paused park, in front of
 * a dim plum vignette.
 *
 * ## A mode, like a ride
 *
 * Opening it pauses the park the way the pause menu does
 * (`gameStore.setPaused`, and only if nothing else already had — the
 * Cute-o-dex's `pausedByUs` rule), and `Game` hides the HUD's menu while it is
 * up, exactly as it does while a ride has her (`Hud.setMenuAvailable`). The
 * screen then belongs to the book: tap a page, swipe it, push a stick or a
 * d-pad, or press → / ← to turn it, and one big ✕ closes it. Escape closes it
 * too — `Game.tick` routes it here the way it routes it to the Cute-o-dex, so
 * it never pauses the park underneath.
 *
 * ## Every way to turn a page, and only one road each
 *
 * - **Tap** a page: its `<button>`'s click.
 * - **Swipe** across the book: a drag past the tap slop (`tapGesture.ts`, the
 *   one owner of where a tap ends and a drag begins), leftwards forward — and
 *   the click a mouse fires at the end of a drag is swallowed, so a swipe
 *   turns one page, never two.
 * - **Stick, d-pad, arrow keys, A/D**: one left–right value, merged by
 *   `InputSystem`; `Game.tick` hands it to {@link BookReader.steer} every
 *   frame. One push, one page; holding does not riffle.
 * - **A, Space, Enter**: {@link BookReader.pressFocused} — the button the
 *   controller last pointed at, the next page unless she moved it; that
 *   page's own corner lifts ({@link BookReader.pointedLeaf}) so she can see which.
 * - **Page Up / Page Down**: here, because no game action is bound to them.
 *
 * ## What you can press — the HIGHLIGHT RULE
 *
 * Every tappable thing is a real `<button>`. The ✕ and the chapters button take
 * the house rainbow, pointer and tap flash from the global rule in `style.css`
 * and `ui/TapBurst.ts`. The two page buttons lie exactly over the pages as they
 * appear on screen (measured by projecting the pages' corners through this
 * camera, every layout) and **draw nothing** (`data-no-ring`): a rectangle on
 * the glass does not lie on a page that leans and bends (Jim, 27 Dec 2026).
 * With a finger or a mouse she is already on the page. With keys or a
 * controller, the page a press would turn lifts its corner, as a real one does;
 * and where a press only moves across to the facing page (a tall screen), its
 * round arrow, under the book, wears the rainbow instead.
 *
 * ## Paper
 *
 * A leaf is one subdivided plane hinged at the spine, two meshes deep — its
 * front drawn front-side-only, its back back-side-only — sharing one geometry
 * whose vertices `pageCurl.ts` rewrites every frame of a turn. Each face's
 * picture and sentence are one canvas texture (`pageFaces.ts`). One leaf turns
 * at a time; a tap mid-turn queues the next one rather than starting a second.
 *
 * ## A tall screen shows one page at a time
 *
 * A phone held upright cannot fit a whole open spread without shrinking both
 * pages to a strip across the middle — pictures the size of a stamp, every
 * word at the floor. So when the canvas is taller than it is wide the camera
 * frames **one page** of the spread (`framing: 'page'`), and reading moves it:
 * a tap on the page pans across to the facing page, and on the right-hand
 * page it turns the leaf and pans across with it as it lands. An endpaper is
 * never stopped at. The page is the forward button, and the ‹ under it the
 * back one. On a wide screen the whole spread shows, as it always did.
 *
 * ## How big the words are
 *
 * The page's height on screen is measured off this camera after every layout,
 * and the words are painted no smaller than `minTextPx()` (the TEXT RULE's one
 * shared minimum) at that height. `check:book-reader` measures it again from
 * the outside, off the built meshes, and fails if a sentence is smaller.
 *
 * ## A chapter book on a short screen
 *
 * A chapter book's page is a picture and a paragraph of up to forty words
 * (`pageFaces.ts`'s `chapterLayout`). On a laptop the whole spread holds both
 * at the floor with room to spare, and on a phone held upright one page at a
 * time does. On a phone held on its side it cannot: the open book is as tall
 * as the screen, about 320 CSS pixels a page, and forty words at the TEXT
 * RULE's floor need more paper than that before a picture gets any. So on
 * every layout the reader asks whether each page of the open chapter book fits
 * ({@link pagesFit}), and when one does not, a card over the book asks her to
 * turn the phone upright ({@link READER_WORDS} `turnUpright`), the pages stop
 * turning, and nothing is shown smaller than the floor or cut off. Turning the
 * phone is a resize, so the very next layout takes the card away.
 *
 * ## The dragon's long book
 *
 * Hundreds of pages ({@link LongBookVolume}), so only the few spreads round her
 * are hung as leaves: `faces` is a window on the book, moved along with her as
 * each turn settles ({@link hang}), and everything above works on it unchanged.
 * A ribbon lies on the page her bookmark is at, and a button opens its chapters.
 */

/** Vertical field of view of the reader's camera, degrees. Long, so the pages are not distorted. */
const READER_FOV = 28;
/** How far the book leans back, radians — enough to read as lying open, not enough to foreshorten words. */
const READER_TILT = 0.2;
/** The grid a leaf is drawn on: enough columns for a smooth curl, enough rows for the corner lift. */
export const LEAF_GRID: LeafGrid = { columns: 28, rows: 10, width: READER_PAGE_WIDTH, height: READER_PAGE_HEIGHT };
/** The height of one sheet of paper in a stack, metres. Only big enough to keep the stack in order. */
const SHEET = 0.0016;
/** One page and the board beyond its fore-edge — what a tall screen frames. */
const PAGE_BOX_WIDTH = READER_PAGE_WIDTH + READER_BOARD_OVERHANG;
/** The whole open book's width and height in book space (the cover boards, which stand proudest). */
const BOOK_WIDTH = PAGE_BOX_WIDTH * 2;
const BOOK_HEIGHT = READER_PAGE_HEIGHT + READER_BOARD_OVERHANG * 2;
/** Seconds to pan from one page of a spread to the other on a tall screen. */
const PAN_SECONDS = 0.45;
/** Room kept clear for the close button, in UI units (rem): its size plus a gap either side. */
const CLOSE_BAND_UNITS = 4.6;
/** How far the stick must be pushed to turn a page, and how far it must come back before another push counts. */
const STEER_FIRE = 0.5;
const STEER_REARM = 0.3;
/** Spreads of the long book hung either side of the one she is reading. */
const LONG_AROUND = 2;
/** The ribbon: its width in the page's margin, and how far it hangs below the page, metres. */
const RIBBON_WIDTH = (READER_PAGE_WIDTH * (PAGE_FRAME_INSET + 4)) / PAGE_CANVAS_WIDTH;
const RIBBON_TAIL = READER_PAGE_HEIGHT * 0.07;
/** How far it lies above the page: clear of the paper where a lifted corner rolls it up. */
const RIBBON_ABOVE = SHEET * 3;

let paper: Texture | null = null;

/**
 * The paper a face shows until its own canvas is painted: one cream texel,
 * shared. Every page material starts with it, so a page always has a map and
 * only ever needs the one shader program — never a map-less one first and a
 * mapped one the moment its picture lands.
 */
function paperPlaceholder(): Texture {
  if (!paper) {
    const cream = PALETTE.signBoard;
    const texel = new Uint8Array([(cream >> 16) & 0xff, (cream >> 8) & 0xff, cream & 0xff, 0xff]);
    const texture = new DataTexture(texel, 1, 1);
    texture.colorSpace = SRGBColorSpace;
    texture.needsUpdate = true;
    paper = markShared(texture);
  }
  return paper;
}

/** A turning leaf's two materials: its front drawn front-side-only, its back back-side-only. */
function leafMaterials(): [MeshToonMaterial, MeshToonMaterial] {
  return [
    toonMaterial(0xffffff, { side: FrontSide, map: paperPlaceholder() }),
    toonMaterial(0xffffff, { side: BackSide, map: paperPlaceholder() }),
  ];
}

/** A fixed page's material — the owl's own book's too (`owlBook.ts`). */
export function pageMaterial(): MeshToonMaterial {
  return toonMaterial(0xffffff, { map: paperPlaceholder() });
}

/** A leaf of paper: one geometry, a front face and a back face. */
interface Leaf {
  readonly geometry: PlaneGeometry;
  readonly positions: Float32Array;
  readonly front: Mesh;
  readonly back: Mesh;
}

/** How the camera frames the book: the whole spread, or one page of it (a tall screen). */
export type ReaderFraming = 'spread' | 'page';

/** The camera's sideways move in progress, on a tall screen. */
interface Pan {
  readonly from: number;
  readonly to: number;
  /** 0 to 1. */
  t: number;
  readonly seconds: number;
}

/** The turn in progress: which leaf, how far, which way. */
interface Turn {
  readonly leaf: number;
  /** 0 lying on the right, 1 lying on the left. */
  t: number;
  readonly direction: 1 | -1;
}

export interface BookReaderOptions {
  readonly renderer: WebGLRenderer;
  /** Where the buttons go — the HUD's root. */
  readonly container: HTMLElement;
  /** Called once each time a book is read to its last page. */
  readonly onFinished: (book: LibraryBook) => void;
  /** Called after the book closes, however it was closed. */
  readonly onClosed?: () => void;
}

/**
 * The girl in the pictures is the one reading: the player's own look, down to
 * the face paint, hat and keyring she has on right now (`entities/kidLook.ts`).
 */
export const readerLookFromPlayer: (state: GameState) => ReaderLook = kidLookOf;

export class BookReader {
  /** The reader's own scene and camera, drawn over the park by {@link render}. */
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(READER_FOV, 1, 0.05, 30);
  /**
   * The dim vignette, in a scene of its own drawn first. It is transparent, and
   * three draws every transparent thing *after* every opaque one within a
   * scene — so in the book's own scene it would be painted over the book.
   */
  private readonly backdrop = new Scene();
  private readonly vignette: Mesh;

  private readonly onFinished: (book: LibraryBook) => void;
  private readonly onClosed: (() => void) | null;
  private readonly renderer: WebGLRenderer;
  private readonly artist: PageArtist;
  /**
   * One material for every shader program the reader draws with, kept for
   * good: three destroys a program when the last material using it is
   * disposed, and every book's own materials are disposed when it closes.
   */
  private readonly pinned: Material[] = [];
  /** The warm-up still to run, or null before it is first asked for — see {@link warmStep}. */
  private warmQueue: (() => void)[] | null = null;
  /** The game's canvas — what the book is drawn into, so what the buttons are measured against. */
  private readonly canvas: HTMLCanvasElement;
  /** Leans the book back; the book's own frame (spine base at the origin) hangs off it. */
  private readonly tilt = new Group();
  private readonly bookRoot = new Group();

  private readonly root: HTMLElement;
  private readonly prevButton: HTMLButtonElement;
  private readonly nextButton: HTMLButtonElement;
  private readonly closeButton: HTMLButtonElement;
  /** The card over a chapter book whose pages do not fit this screen — see the class doc. */
  private readonly uprightCard: HTMLElement;

  private book: LibraryBook | null = null;
  private faces: PageFace[] = [];
  private painted: (PaintedFace | null)[] = [];
  /** The font floor each face was painted against — repainted if the screen changes it. */
  private paintedFloor: number[] = [];
  private cover: ReaderCoverHandle | null = null;
  private leftBase: Mesh | null = null;
  private rightBase: Mesh | null = null;
  private leaves: Leaf[] = [];
  private spreadIndex = 0;
  private turn: Turn | null = null;
  /** A tap that arrived mid-turn or mid-pan: the next move to make, or 0. */
  private queued: -1 | 0 | 1 = 0;
  /** Whole spread, or one page at a time — chosen by the screen's shape on every layout. */
  private framingMode: ReaderFraming = 'spread';
  /** On a tall screen, the face being read. */
  private faceInView = 0;
  /** The camera's sideways offset in book space, and the pan moving it. */
  private panX = 0;
  private pan: Pan | null = null;
  /** How far the camera stands off the book at this layout. */
  private cameraDistance = 1;
  private look: ReaderLook | null = null;
  /** The smallest font, in page-canvas pixels, that meets the TEXT rule at the current layout. */
  private minFontPx = 48;
  /** Every page of the open book lays out at this layout's floor — false only for a chapter book on a short screen. */
  private fits = true;
  private open = false;
  /** True when we are the reason the park is paused — see `CuteODex.pausedByUs`. */
  private pausedByUs = false;
  /** Read to the end this opening — `onFinished` fires once per opening. */
  private finishedThisOpening = false;
  /** False after a steer has turned a page, until the stick comes back towards the middle. */
  private steerArmed = true;
  /** A finger or a mouse was the last thing used on the book. */
  private byPointer = false;
  /** The leaf whose corner is up, and how far, 0 to 1. */
  private readonly lift = { leaf: -1, amount: 0 };
  /** A pointer pressed on the book, which may yet become a swipe. */
  private press: (TapCandidate & { readonly pointerId: number }) | null = null;
  /** Set by a swipe, so the click the same gesture ends in does not turn a second page. */
  private swiped = false;

  /** The long book, while it is the one open. */
  private volume: LongBookVolume | null = null;
  /** The page of it she is on, however the pages fall. */
  private longPage: LongPage | null = null;
  private readonly bookmark = new LongBookmark();
  private readonly drawings = new LongBookDrawings((file) => this.repaintDrawing(file));
  private readonly contents: LongBookContents;
  private ribbon: Mesh | null = null;

  constructor(options: BookReaderOptions) {
    this.onFinished = options.onFinished;
    this.onClosed = options.onClosed ?? null;
    this.renderer = options.renderer;
    this.artist = new PageArtist(options.renderer);
    this.canvas = options.renderer.domElement;

    this.scene.name = 'library.reader';
    this.vignette = this.buildVignette();
    this.backdrop.add(this.vignette);
    this.scene.add(this.tilt);
    this.tilt.rotation.x = -READER_TILT;
    this.tilt.add(this.bookRoot);
    this.bookRoot.position.set(0, -READER_PAGE_HEIGHT / 2, 0);

    // The lamp the book is read under: the park's own three-light idea (a
    // hemisphere, a warm key, a cool fill) set so a flat page facing you sits
    // in the toon ramp's top band and a curling one bands down through the
    // rest — which is most of what makes the paper read as paper.
    this.scene.add(new HemisphereLight(PALETTE.signBoard, PALETTE.ink, 1.05));
    const key = new DirectionalLight(PALETTE.sunDay, 2.15);
    key.position.set(-0.7, 1.3, 2.2);
    this.scene.add(key);
    const fill = new DirectionalLight(PALETTE.skyDayBottom, 0.45);
    fill.position.set(1.4, -0.4, 1.2);
    this.scene.add(fill);

    // --- the buttons -------------------------------------------------------
    this.root = document.createElement('div');
    this.root.className = 'book-reader';
    this.root.dataset.open = 'false';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'A picture book');

    this.prevButton = this.turnButton('prev', 'Previous page', () => this.previous());
    this.nextButton = this.turnButton('next', 'Next page', () => this.next());

    this.closeButton = document.createElement('button');
    this.closeButton.type = 'button';
    this.closeButton.className = 'book-close';
    this.closeButton.setAttribute('aria-label', 'Close the book');
    this.closeButton.textContent = '✕';
    this.closeButton.addEventListener('click', () => {
      this.closeButton.blur();
      this.close();
    });

    // Under the ✕ in the DOM, so the way out is always on top of it.
    this.uprightCard = document.createElement('div');
    this.uprightCard.className = 'book-upright';
    this.uprightCard.setAttribute('role', 'status');
    const panel = document.createElement('div');
    panel.className = 'book-upright-card';
    const phone = document.createElement('span');
    phone.className = 'book-upright-phone';
    phone.setAttribute('aria-hidden', 'true');
    phone.innerHTML = iconSvg('phone');
    const words = document.createElement('span');
    words.className = 'book-upright-words';
    words.textContent = READER_WORDS.turnUpright;
    panel.append(phone, words);
    this.uprightCard.append(panel);

    this.contents = new LongBookContents({
      chapter: (chapter) => {
        this.bookmark.lookAt();
        this.goTo({ chapter, paragraph: 0, word: 0 });
      },
      bookmark: () => {
        const back = this.bookmark.goBack();
        if (back) this.goTo(back);
      },
    });
    this.contents.button.addEventListener('click', () => {
      this.contents.button.blur();
      if (this.volume) this.contents.show(this.volume, this.bookmark, this.chapterInView());
    });

    this.root.append(this.prevButton, this.nextButton, this.uprightCard, this.contents.button, this.closeButton, this.contents.root);
    options.container.append(this.root);

    // Swipes, and letting go of what the controller pointed at the moment a finger or a
    // mouse takes over.
    this.root.addEventListener('pointerdown', this.onPointerDown);
    this.root.addEventListener('pointerup', this.onPointerUp);
    this.root.addEventListener('pointercancel', this.onPointerCancel);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('resize', this.onResize);
  }

  // ---------------------------------------------------------------- state

  get isOpen(): boolean {
    return this.open;
  }

  /** The open book's id, or null. */
  get bookId(): string | null {
    return this.book?.id ?? null;
  }

  /** Which spread is showing: 0 holds the title page (`pageFaces.ts`'s `bookFaces` says which side). */
  get spread(): number {
    return this.spreadIndex;
  }

  /** How many spreads the open book has. */
  get spreadCount(): number {
    return this.faces.length / 2;
  }

  /** True while a page is mid-turn, or the camera is panning to the facing page. */
  get turning(): boolean {
    return this.turn !== null || this.pan !== null;
  }

  /** The whole spread, or one page at a time. */
  get framing(): ReaderFraming {
    return this.framingMode;
  }

  /**
   * Every page of the open book lays out legibly at this screen's floor. False
   * only for a chapter book on a screen too short for its paragraphs — a
   * phone held on its side — while the card asks her to turn it upright.
   */
  get pagesFit(): boolean {
    return this.fits;
  }

  /** On a tall screen, the face the camera frames; null when the whole spread shows. */
  framedFace(): number | null {
    return this.framingMode === 'page' ? this.faceInView : null;
  }

  /**
   * What each face of the open book was painted with — read by
   * `check:book-reader`, which measures the words' on-screen size from these
   * and the meshes in {@link faceMesh}, and checks every picture drew.
   */
  facesPainted(): readonly (PaintedFace | null)[] {
    return this.painted;
  }

  /** The mesh that shows face `index` of the open book, or null. */
  faceMesh(index: number): Mesh | null {
    const last = this.faces.length - 1;
    if (index === 0) return this.leftBase;
    if (index === last) return this.rightBase;
    const leaf = this.leaves[Math.floor((index - 1) / 2)];
    if (!leaf) return null;
    return index % 2 === 1 ? leaf.front : leaf.back;
  }

  /** The faces showing now, left and right. */
  visibleFaces(): { left: number; right: number } {
    return { left: this.spreadIndex * 2, right: this.spreadIndex * 2 + 1 };
  }

  // -------------------------------------------------------------- opening

  /**
   * Opens `bookId` at its title page. Returns false for an id that is not one
   * of the library's books. Opening a different book while one is open swaps
   * them.
   */
  openBook(bookId: string): boolean {
    const book = bookById(bookId);
    if (!book) return false;
    return this.openLibraryBook(book);
  }

  /**
   * Opens `book` itself at its title page — what {@link openBook} does once it
   * has found the book by id. Public so `check:book-reader` can open a book it
   * made for the purpose (its chapter-page fixtures, which live in the check
   * and never on a shelf): reading one to its end files nothing, because
   * `readBooks.ts`'s `markBookRead` files only the library's own books.
   */
  openLibraryBook(book: LibraryBook, volume: LongBookVolume | null = null): boolean {
    // Already done behind the bus ride, normally; a deep link straight into a
    // book pays it here, once.
    this.ensureWarm();
    if (this.open) this.teardown();
    this.book = book;
    this.volume = volume;
    this.minFontPx = volume ? 0 : this.minFontPx;
    this.bookmark.open();
    this.root.dataset.long = volume ? 'true' : 'false';
    this.root.setAttribute('aria-label', volume ? book.title : 'A picture book');
    // The long book's pages are not known until `layout` knows the letters' size.
    this.faces = volume ? [] : bookFaces(book);
    this.painted = this.faces.map(() => null);
    this.paintedFloor = this.faces.map(() => 0);
    this.spreadIndex = 0;
    this.turn = null;
    this.pan = null;
    this.queued = 0;
    this.finishedThisOpening = false;
    this.look = readerLookFromPlayer(gameStore.get());
    // On a tall screen, the book opens on its first page with anything on it.
    this.faceInView = this.readableFrom(0);

    if (!this.open) {
      this.open = true;
      if (!gameStore.get().paused) {
        this.pausedByUs = true;
        gameStore.setPaused(true);
      }
    }
    this.root.dataset.open = 'true';
    this.build(book);
    this.layout();
    // The faces on show straight away; the rest a face a frame (`update`) — a
    // picture is a render and a readback, and four in the opening frame was a
    // hitch you could feel.
    const { left, right } = this.visibleFaces();
    this.ensurePainted(left);
    this.ensurePainted(right);
    this.refreshButtons();
    this.byPointer = false;
    this.nextButton.focus({ preventScroll: true });
    // `ui/useKey.ts` keeps which device she is using on the page itself.
    if (document.documentElement.dataset['input'] === 'gamepad') this.padFocus(this.nextButton);
    return true;
  }

  /** Fetches the long book's words, ready for {@link openLibraryBook}. */
  fetchLongBook(book: LibraryBook): Promise<LongBookVolume> {
    return openLongBook(book, measureWords);
  }

  /** Her chapters page is up: it has the controls, not the book. */
  get showingChapters(): boolean {
    return this.contents.isOpen;
  }

  /** Where she is in the long book, or null: what a check asks. */
  get longPlace(): LongPlace | null {
    return this.longPage?.from ?? null;
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.root.dataset.open = 'false';
    this.contents.hide();
    this.padFocus(null);
    this.press = null;
    this.swiped = false;
    this.teardown();
    // A closed book keeps nothing: its pictures are a book's worth of
    // canvases, and a child walking about the park has no use for them.
    this.artist.clear();
    if (this.pausedByUs) {
      this.pausedByUs = false;
      gameStore.setPaused(false);
    }
    this.onClosed?.();
  }

  /**
   * Turns to the next spread — or on a tall screen, the next page: across to
   * the facing page, or over the leaf and across with it. Mid-move, it is
   * asked for next.
   */
  next(): void {
    if (!this.open || !this.fits) return;
    if (this.turn || this.pan) {
      if (this.queued === 0) this.queued = 1;
      return;
    }
    if (this.framingMode === 'page') {
      const face = this.readableAfter(this.faceInView);
      if (face < 0) return;
      this.ensurePainted(face);
      if (Math.floor(face / 2) !== this.spreadIndex) this.startTurn(1);
      this.faceInView = face;
      this.startPan(this.turn ? TURN_SECONDS : PAN_SECONDS);
      this.refreshButtons();
      return;
    }
    if (this.spreadIndex >= this.spreadCount - 1) return;
    this.startTurn(1);
    this.refreshButtons();
  }

  /** Turns back a spread — or on a tall screen, a page. Mid-move, it is asked for next. */
  previous(): void {
    if (!this.open || !this.fits) return;
    if (this.turn || this.pan) {
      if (this.queued === 0) this.queued = -1;
      return;
    }
    if (this.framingMode === 'page') {
      const face = this.readableBefore(this.faceInView);
      if (face < 0) return;
      this.ensurePainted(face);
      if (Math.floor(face / 2) !== this.spreadIndex) this.startTurn(-1);
      this.faceInView = face;
      this.startPan(this.turn ? TURN_SECONDS : PAN_SECONDS);
      this.refreshButtons();
      return;
    }
    if (this.spreadIndex <= 0) return;
    this.startTurn(-1);
    this.refreshButtons();
  }

  /** Starts the leaf over the current spread turning, forwards or back, its faces painted first. */
  private startTurn(direction: 1 | -1): void {
    if (this.ribbon) this.ribbon.visible = false;
    if (direction > 0) {
      const leaf = this.spreadIndex;
      this.ensurePainted(leaf * 2 + 1);
      this.ensurePainted(leaf * 2 + 2);
      this.ensurePainted(leaf * 2 + 3);
      this.turn = { leaf, t: 0, direction: 1 };
    } else {
      const leaf = this.spreadIndex - 1;
      this.ensurePainted(leaf * 2);
      this.ensurePainted(leaf * 2 + 1);
      this.turn = { leaf, t: 1, direction: -1 };
    }
  }

  /** The first face from `face` on with something on it — an endpaper is never stopped at. */
  private readableFrom(face: number): number {
    for (let index = face; index < this.faces.length; index += 1) {
      if (this.faces[index]?.kind !== 'blank') return index;
    }
    return face;
  }

  /** The next face after `face` with something on it, or -1. */
  private readableAfter(face: number): number {
    for (let index = face + 1; index < this.faces.length; index += 1) {
      if (this.faces[index]?.kind !== 'blank') return index;
    }
    return -1;
  }

  /** The face before `face` with something on it, or -1. */
  private readableBefore(face: number): number {
    for (let index = face - 1; index >= 0; index -= 1) {
      if (this.faces[index]?.kind !== 'blank') return index;
    }
    return -1;
  }

  /** Where the camera stands sideways to frame the face in view (0 for the whole spread). */
  private panTarget(): number {
    if (this.framingMode === 'spread') return 0;
    return ((this.faceInView % 2 === 0 ? -1 : 1) * PAGE_BOX_WIDTH) / 2;
  }

  /** Pans the camera to the face in view over `seconds`, on the page's own easing. */
  private startPan(seconds: number): void {
    const to = this.panTarget();
    if (to === this.panX) return;
    this.pan = { from: this.panX, to, t: 0, seconds };
  }

  /**
   * The movement input's left–right value, every frame the book is open
   * (`Game.tick`): a stick, a d-pad, the arrow keys or A/D, merged by
   * `InputSystem` so each reaches here by one road and none twice. A push past
   * {@link STEER_FIRE} turns one page; it must come back inside
   * {@link STEER_REARM} before another push counts.
   */
  steer(moveX: number, moveY = 0): void {
    if (!this.open) return;
    // Up points at the long book's chapters button, down at the page again.
    if (this.volume && Math.abs(moveY) >= STEER_FIRE && Math.abs(moveY) > Math.abs(moveX)) {
      if (this.steerArmed) this.padFocus(moveY > 0 ? this.contents.button : this.nextButton);
      this.steerArmed = false;
      return;
    }
    if (Math.max(Math.abs(moveX), Math.abs(moveY)) < STEER_REARM) {
      this.steerArmed = true;
      return;
    }
    if (!this.steerArmed || Math.abs(moveX) < STEER_FIRE) return;
    this.steerArmed = false;
    if (moveX > 0) {
      this.padFocus(this.nextButton);
      this.next();
    } else {
      this.padFocus(this.prevButton);
      this.previous();
    }
  }

  /**
   * A, Space or Enter (`Game.tick` and the interact router): presses the
   * button the controller last pointed at — the next page, unless she has
   * moved it — by a real click, so the tap flash comes with it.
   */
  pressFocused(): void {
    if (!this.open) return;
    const focused = document.activeElement;
    const target =
      focused === this.prevButton || focused === this.closeButton || (this.volume && focused === this.contents.button)
        ? (focused as HTMLButtonElement)
        : this.nextButton;
    if (target.disabled) return;
    this.padFocus(target);
    target.click();
  }

  // ---------------------------------------------------------------- frame

  /** Real (unpaused) seconds — the park is frozen while this is open. */
  update(dt: number): void {
    if (!this.open) return;
    let settled = false;
    const turn = this.turn;
    if (turn) {
      turn.t += (turn.direction * dt) / TURN_SECONDS;
      const done = turn.direction > 0 ? turn.t >= 1 : turn.t <= 0;
      const leaf = this.leaves[turn.leaf];
      if (leaf) this.placeLeaf(turn.leaf, Math.min(1, Math.max(0, turn.t)));
      if (done) {
        this.turn = null;
        this.spreadIndex += turn.direction;
        settled = true;
      }
    }
    const pan = this.pan;
    if (pan) {
      pan.t = Math.min(1, pan.t + dt / pan.seconds);
      this.panX = pan.from + (pan.to - pan.from) * smootherstep(pan.t);
      this.placeCamera();
      if (pan.t >= 1) {
        this.pan = null;
        settled = true;
      } else {
        // The page moves across the screen under its button, every frame.
        this.placeButtons();
      }
    }
    if (settled && !this.turn && !this.pan) {
      if (this.volume) this.settleLong(true);
      this.refreshButtons();
      this.noteIfFinished();
      const queued = this.queued;
      this.queued = 0;
      if (queued === 1) this.next();
      else if (queued === -1) this.previous();
    }
    this.showPointed(dt);
    // One face a frame, never more, and never while a page is turning: a
    // picture is a render and a readback, and the rest of the book can wait
    // the few frames it takes to be read. A turn paints the faces it needs
    // itself, before it starts.
    if (!this.turn) {
      const pending = this.painted.findIndex((face) => face === null);
      if (pending >= 0) this.ensurePainted(pending);
    }
  }

  // ------------------------------------------------------------- warm-up

  /**
   * Runs one step of compiling every shader program the reader draws with,
   * and returns whether any are left — for a warm-up that slices its work
   * across frames (the bus ride does, after the park's own; see
   * `boot/shaderWarmup.ts` for why it matters). The steps: the book itself,
   * under the reader's lamp, and every picture model under both picture rigs
   * (`pagePictures.ts`'s `pictureWarmSteps`). One material per program is
   * pinned for good, so no book ever links a program again.
   */
  warmStep(): boolean {
    if (!this.warmQueue) {
      this.warmQueue = [
        () => this.warmBook(),
        ...pictureWarmSteps(this.renderer, readerLookFromPlayer(gameStore.get()), this.pinned),
      ];
    }
    this.warmQueue.shift()?.();
    return this.warmQueue.length > 0;
  }

  /** Whatever of the warm-up has not run yet, all at once. */
  private ensureWarm(): void {
    while (this.warmStep()) {
      // Each call runs one step.
    }
  }

  /** The book's own programs: a cover, a leaf front and back and a fixed page, under the reader's lights. */
  private warmBook(): void {
    const set = new Group();
    set.add(createReaderCover(PALETTE.blossomPink).root);
    const [front, back] = leafMaterials();
    const leaf = new PlaneGeometry(READER_PAGE_WIDTH, READER_PAGE_HEIGHT);
    set.add(new Mesh(leaf, front), new Mesh(leaf, back));
    set.add(new Mesh(new PlaneGeometry(READER_PAGE_WIDTH, READER_PAGE_HEIGHT), pageMaterial()));
    this.renderer.compile(set, this.camera, this.scene);
    this.renderer.compile(this.backdrop, this.camera);
    const parts: Object3D[] = [];
    set.traverse((part) => parts.push(part));
    inkPassOf(this.renderer).warm(this.renderer, parts, this.scene, this.camera);
    pinPrograms(this.renderer, set, this.pinned, new Set());
  }

  /** Draws the book over whatever has already been drawn this frame. */
  render(renderer: WebGLRenderer): void {
    if (!this.open) return;
    renderer.clearDepth();
    renderer.render(this.backdrop, this.camera);
    renderInked(renderer, this.scene, this.camera);
  }

  dispose(): void {
    this.close();
    this.root.removeEventListener('pointerdown', this.onPointerDown);
    this.root.removeEventListener('pointerup', this.onPointerUp);
    this.root.removeEventListener('pointercancel', this.onPointerCancel);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('resize', this.onResize);
    this.contents.dispose();
    this.root.remove();
  }

  // ------------------------------------------------------------ internals

  private turnButton(which: 'prev' | 'next', label: string, action: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `book-turn book-turn--${which}`;
    button.setAttribute('aria-label', label);
    // What it would do is shown on the book itself: see {@link showPointed}.
    button.dataset.noRing = '';
    // The chevron inside is drawn by the stylesheet: a text ‹ › is a small
    // glyph that sits low in its circle, too faint for "tap here".
    const glyph = document.createElement('span');
    glyph.className = 'book-turn-arrow';
    glyph.setAttribute('aria-hidden', 'true');
    button.append(glyph);
    button.addEventListener('click', () => {
      // The click a mouse fires at the end of a swipe: the swipe has already
      // turned the page.
      if (this.swiped) {
        this.swiped = false;
        return;
      }
      action();
    });
    return button;
  }

  /**
   * The button a stick or d-pad last pointed at, the one A will press, whatever
   * `:focus-visible` thinks of the last input. `data-pad-focus` is a term of the
   * HIGHLIGHT RULE's shared selector (`style.css`), which rings the round ones;
   * a page shows it itself ({@link showPointed}). `null` takes it off everything.
   */
  private padFocus(button: HTMLButtonElement | null): void {
    if (button) this.byPointer = false;
    for (const each of [this.prevButton, this.nextButton, this.closeButton, this.contents.button]) {
      if (each === button) each.dataset.padFocus = 'true';
      else delete each.dataset.padFocus;
    }
    button?.focus({ preventScroll: true });
  }

  /** The page button keys or a controller are on, or null: a finger or a mouse needs no telling. */
  private pointedButton(): HTMLButtonElement | null {
    if (this.byPointer || this.contents.isOpen) return null;
    const button = [this.nextButton, this.prevButton].find((each) => each === document.activeElement);
    return button && !button.disabled && (button.dataset.padFocus || button.matches(':focus-visible')) ? button : null;
  }

  /** The leaf a press of `button` would turn, or -1 where it only moves across to the facing page. */
  private pointedLeaf(button: HTMLButtonElement): number {
    const forward = button === this.nextButton;
    if (this.framingMode === 'page' && (this.faceInView % 2 === 1) !== forward) return -1;
    return forward ? this.spreadIndex : this.spreadIndex - 1;
  }

  /**
   * What a press would do, for keys and a controller: the corner of the page it
   * would turn comes up; with no page to turn, the round arrow is ringed.
   */
  private showPointed(dt: number): void {
    const { lift } = this;
    const button = this.turn || this.pan ? null : this.pointedButton();
    const leaf = button ? this.pointedLeaf(button) : -1;
    for (const each of [this.prevButton, this.nextButton]) {
      const arrow = each.firstElementChild as HTMLElement;
      if (each === button && leaf < 0) arrow.dataset.padFocus = 'true';
      else delete arrow.dataset.padFocus;
    }
    if (lift.amount === 0) lift.leaf = leaf;
    const to = leaf >= 0 && lift.leaf === leaf ? 1 : 0;
    if (lift.amount === to) return;
    const step = dt / LIFT_SECONDS;
    lift.amount = to > lift.amount ? Math.min(to, lift.amount + step) : Math.max(to, lift.amount - step);
    // A turning leaf is placed by its turn.
    if (this.turn?.leaf !== lift.leaf) this.placeLeaf(lift.leaf, lift.leaf < this.spreadIndex ? 1 : 0);
    // The ribbon may be lying on it.
    if (this.ribbon?.visible) this.placeRibbon();
  }

  /**
   * Page Up and Page Down. The arrow keys and A/D are not here: they are
   * movement keys, which reach {@link steer} through `InputSystem` — reading
   * them here as well would turn two pages a press. Escape is `Game.tick`'s.
   */
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    this.byPointer = false;
    if (!this.open || this.contents.isOpen || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.code === 'PageDown') {
      event.preventDefault();
      this.next();
    } else if (event.code === 'PageUp') {
      event.preventDefault();
      this.previous();
    }
  };

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (!this.open) return;
    // A finger or a mouse has taken over: nothing is pointed at.
    this.padFocus(null);
    this.byPointer = true;
    this.swiped = false;
    this.press = (event.target as Element | null)?.closest('.book-close, .book-contents-open, .book-contents')
      ? null
      : { ...tapCandidate(event.clientX, event.clientY, event.timeStamp), pointerId: event.pointerId };
  };

  /** A drag past the tap slop that is more across than up or down: a swipe, leftwards forward. */
  private readonly onPointerUp = (event: PointerEvent): void => {
    const press = this.press;
    this.press = null;
    if (!this.open || !press || press.pointerId !== event.pointerId) return;
    const dx = event.clientX - press.startX;
    const dy = event.clientY - press.startY;
    if (!tapDriftedTooFar(press, event.clientX, event.clientY) || Math.abs(dx) <= Math.abs(dy)) return;
    this.swiped = true;
    // Whatever click this gesture still fires is dispatched straight after
    // this event; after that, a stale flag must not eat a real tap.
    setTimeout(() => {
      this.swiped = false;
    }, 0);
    if (dx < 0) this.next();
    else this.previous();
  };

  private readonly onPointerCancel = (): void => {
    this.press = null;
  };

  private readonly onResize = (): void => {
    if (this.open) this.layout();
  };

  /** A dim plum vignette over the paused park, fixed to the camera so it always fills the view. */
  private buildVignette(): Mesh {
    const geometry = new PlaneGeometry(2, 2, 12, 12);
    const position = geometry.getAttribute('position');
    const colours = new Float32Array(position.count * 4);
    const ink = new Color(PALETTE.ink);
    for (let i = 0; i < position.count; i += 1) {
      const r = Math.min(1, Math.hypot(position.getX(i), position.getY(i)) / Math.SQRT2);
      const eased = r * r * (3 - 2 * r);
      colours.set([ink.r, ink.g, ink.b, 0.5 + 0.38 * eased], i * 4);
    }
    geometry.setAttribute('color', new BufferAttribute(colours, 4));
    const material = notToon('screen', new MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    }));
    const mesh = new Mesh(geometry, material);
    mesh.name = 'reader.vignette';
    mesh.frustumCulled = false;
    return mesh;
  }

  /** Builds the cover, the two fixed pages and a leaf for every page that turns. */
  private build(book: LibraryBook): void {
    this.cover = createReaderCover(PALETTE[book.cover]);
    this.bookRoot.add(this.cover.root);

    const baseZ = READER_BLOCK_THICKNESS + 0.0004;
    this.leftBase = this.flatPage(-1, baseZ);
    this.rightBase = this.flatPage(1, baseZ);

    this.fitLeaves();
    if (this.volume) this.buildRibbon();
  }

  /** One leaf between every two spreads there are. */
  private fitLeaves(): void {
    const leafCount = Math.max(0, this.faces.length / 2 - 1);
    while (this.leaves.length > leafCount) this.dropLeaf(this.leaves.pop()!);
    for (let index = this.leaves.length; index < leafCount; index += 1) {
      const geometry = new PlaneGeometry(READER_PAGE_WIDTH, READER_PAGE_HEIGHT, LEAF_GRID.columns, LEAF_GRID.rows);
      const positions = geometry.getAttribute('position').array as Float32Array;
      const [frontMaterial, backMaterial] = leafMaterials();
      const front = new Mesh(geometry, frontMaterial);
      const back = new Mesh(geometry, backMaterial);
      front.name = `reader.leaf${index}.front`;
      back.name = `reader.leaf${index}.back`;
      // The leaf moves; its bounds are not worth keeping in step for a culling
      // test the whole-screen book would always pass.
      front.frustumCulled = false;
      back.frustumCulled = false;
      this.bookRoot.add(front, back);
      this.leaves.push({ geometry, positions, front, back });
      this.placeLeaf(index, 0);
    }
  }

  /** A fixed page lying on the paper block: −1 the left, +1 the right. */
  private flatPage(side: -1 | 1, z: number): Mesh {
    const mesh = new Mesh(new PlaneGeometry(READER_PAGE_WIDTH, READER_PAGE_HEIGHT), pageMaterial());
    mesh.position.set((side * READER_PAGE_WIDTH) / 2, READER_PAGE_HEIGHT / 2, z);
    mesh.name = side < 0 ? 'reader.page.left' : 'reader.page.right';
    this.bookRoot.add(mesh);
    return mesh;
  }

  /** Where leaf `index` lies in each stack: lower leaves under higher ones. */
  private stackHeights(index: number): { right: number; left: number } {
    const leafCount = this.faces.length / 2 - 1;
    return {
      right: READER_BLOCK_THICKNESS + (leafCount - index) * SHEET,
      left: READER_BLOCK_THICKNESS + (index + 1) * SHEET,
    };
  }

  /** Writes leaf `index`'s shape at turn progress `t` (0 right, 1 left). */
  private placeLeaf(index: number, t: number): void {
    const leaf = this.leaves[index];
    if (!leaf) return;
    const { right, left } = this.stackHeights(index);
    writeLeaf(t, LEAF_GRID, right, left, leaf.positions, index === this.lift.leaf ? smootherstep(this.lift.amount) : 0);
    const position = leaf.geometry.getAttribute('position');
    position.needsUpdate = true;
    leaf.geometry.computeVertexNormals();
    leaf.geometry.computeBoundingSphere();
  }

  /** Puts every leaf where the current spread says it lies. */
  private settleLeaves(): void {
    for (let index = 0; index < this.leaves.length; index += 1) {
      this.placeLeaf(index, index < this.spreadIndex ? 1 : 0);
    }
  }

  /** Paints face `index` if it has not been, or if the screen now needs bigger words. */
  private ensurePainted(index: number): void {
    const book = this.book;
    const look = this.look;
    if (!book || !look || index < 0 || index >= this.faces.length) return;
    const existing = this.painted[index];
    if (existing && this.paintedFloor[index] === this.minFontPx) return;
    const long = this.faces[index]?.long;
    const painted = long
      ? this.artist.paintLong(this.faces[index]!, long, PALETTE[book.cover], (file) => this.drawings.get(file))
      : this.artist.paint({ book, faceIndex: index, look, minFontPx: this.minFontPx });
    this.showFace(index, painted);
    this.painted[index] = painted;
    this.paintedFloor[index] = this.minFontPx;
  }

  /** Puts a painted face on the paper it belongs on. */
  private showFace(index: number, painted: PaintedFace): void {
    const mesh = this.faceMesh(index);
    if (mesh) {
      const material = mesh.material as MeshToonMaterial;
      if (material.side === BackSide) {
        // Seen from behind, a leaf's own u runs the wrong way: mirror the
        // texture, not the geometry, so the shared grid stays one grid.
        painted.texture.repeat.set(-1, 1);
        painted.texture.offset.set(1, 0);
      } else {
        painted.texture.repeat.set(1, 1);
        painted.texture.offset.set(0, 0);
      }
      // The paper placeholder is shared; only a face's own canvas is this one's to free.
      if (material.map && material.map !== painted.texture && !isShared(material.map)) material.map.dispose();
      material.map = painted.texture;
      material.needsUpdate = true;
    } else {
      painted.texture.dispose();
    }
  }

  /**
   * Fits the camera to the book and the screen, lays the page buttons over the
   * pages, and works out the TEXT rule's floor for this layout.
   *
   * The book is made as big as it can be while staying clear of the close
   * button: either leave a band clear at the top and bottom, or one at both
   * sides — whichever lets the book be bigger on this screen.
   */
  private layout(): void {
    const view = this.canvas.getBoundingClientRect();
    const width = Math.max(1, view.width || window.innerWidth);
    const height = Math.max(1, view.height || window.innerHeight);
    this.camera.aspect = width / height;

    // A tall screen frames one page at a time (see the class doc); a wide one
    // the whole spread. Switching keeps her on the spread she was reading.
    const framing: ReaderFraming = height > width ? 'page' : 'spread';
    if (framing !== this.framingMode) {
      this.framingMode = framing;
      if (Math.floor(this.faceInView / 2) !== this.spreadIndex) this.faceInView = this.readableFrom(this.spreadIndex * 2);
    }
    this.root.dataset.framing = framing;
    this.pan = null;
    this.panX = this.panTarget();

    const band = uiUnitPx() * CLOSE_BAND_UNITS;
    const aspect = (framing === 'page' ? PAGE_BOX_WIDTH : BOOK_WIDTH) / BOOK_HEIGHT;
    const tallBand = Math.min(height - 2 * band, (width * 0.96) / aspect);
    const wideBand = Math.min(height * 0.94, (width - 2 * band) / aspect);
    // One page at a time always keeps the band below it clear: the arrows live there.
    const bookPx = Math.max(80, framing === 'page' ? tallBand : Math.max(tallBand, wideBand));
    const tanHalf = Math.tan(((READER_FOV * Math.PI) / 180) / 2);
    const distance = (BOOK_HEIGHT * height) / (2 * bookPx * tanHalf);
    this.cameraDistance = distance;
    // Never past a metre: the vignette hangs one metre in front of the lens.
    this.camera.near = Math.min(0.5, Math.max(0.01, distance * 0.2));
    this.camera.far = distance * 4;
    this.camera.updateProjectionMatrix();
    // The vignette is stretched past the edges of the frustum with room to spare.
    this.vignette.scale.set(tanHalf * this.camera.aspect * 1.2, tanHalf * 1.2, 1);
    this.placeCamera();

    this.scene.updateMatrixWorld(true);
    this.placeButtons();

    // The TEXT rule's floor at this layout, in page-canvas pixels.
    const pageScreen = this.pageScreenHeight();
    const floor = Math.ceil((minTextPx() * PAGE_CANVAS_HEIGHT) / Math.max(1, pageScreen)) + 1;
    // A chapter book whose paragraphs do not fit this screen at that floor
    // asks to be turned upright instead (see the class doc).
    const fits = this.book && !this.volume ? chapterBookFits(this.book, floor) : true;
    if (fits !== this.fits) {
      this.fits = fits;
      if (this.open) this.refreshButtons();
    }
    this.root.dataset.fits = fits ? 'true' : 'false';
    if (this.volume) {
      // The same words, on pages laid out for this screen.
      const again = this.volume.setFloor(floor);
      this.minFontPx = floor;
      if (again || this.faces.length === 0) this.dropPainted();
      const was = this.longPage;
      if (was) this.goTo(null, again ? this.volume.same(was) : was);
      else this.goTo(this.bookmark.at);
    } else if (floor !== this.minFontPx) {
      this.minFontPx = floor;
      // Faces painted for another screen are repainted (a face at a time, by
      // `update`) — and the ones on show right now straight away.
      if (this.open) {
        const { left, right } = this.visibleFaces();
        this.ensurePainted(left);
        this.ensurePainted(right);
        for (let i = 0; i < this.painted.length; i += 1) {
          if (this.paintedFloor[i] !== this.minFontPx && this.painted[i]) {
            this.painted[i]?.texture.dispose();
            const mesh = this.faceMesh(i);
            if (mesh) (mesh.material as MeshToonMaterial).map = paperPlaceholder();
            this.painted[i] = null;
          }
        }
      }
    }
  }

  /**
   * Stands the camera off the book, square on to it and `panX` to the side (0
   * for the whole spread, a page's half-width either way for one page), with
   * the vignette one metre in front of the lens and square on to it.
   */
  private placeCamera(): void {
    this.camera.position.set(this.panX, 0, this.cameraDistance);
    this.camera.lookAt(this.panX, 0, 0);
    this.camera.updateMatrixWorld(true);
    this.vignette.position.set(this.panX, 0, this.cameraDistance - 1);
    this.vignette.quaternion.copy(this.camera.quaternion);
    this.vignette.updateMatrixWorld(true);
  }

  /** Read to the end: the whole last spread on show, or on a tall screen the last page. `onFinished` once per opening. */
  private noteIfFinished(): void {
    if (this.finishedThisOpening || !this.book || this.volume) return;
    const atEnd =
      this.framingMode === 'page' ? this.readableAfter(this.faceInView) < 0 : this.spreadIndex === this.spreadCount - 1;
    if (!atEnd) return;
    this.finishedThisOpening = true;
    this.onFinished(this.book);
  }

  /**
   * A page's height on screen in CSS pixels, the shorter of the two — measured
   * on the top of the paper block, the farthest from the lens any page ever
   * lies (the fixed pages sit a hair above it, every leaf a sheet or more
   * above that), so the smallest any page is ever drawn. A floor taken from it
   * therefore holds for every face of the book, whichever leaf it is on.
   */
  private pageScreenHeight(): number {
    let shortest = Infinity;
    for (const side of [-1, 1] as const) {
      const x = (side * READER_PAGE_WIDTH) / 2;
      const top = this.toScreen(new Vector3(x, READER_PAGE_HEIGHT, READER_BLOCK_THICKNESS));
      const bottom = this.toScreen(new Vector3(x, 0, READER_BLOCK_THICKNESS));
      shortest = Math.min(shortest, Math.abs(bottom.y - top.y)); // flat-ok: CSS pixels on screen, not metres
    }
    return Number.isFinite(shortest) ? shortest : this.canvas.getBoundingClientRect().height;
  }

  /** A book-space point, in CSS pixels from the top left of the window (client coordinates). */
  private toScreen(point: Vector3): { x: number; y: number } {
    const view = this.canvas.getBoundingClientRect();
    const world = point.clone().applyMatrix4(this.bookRoot.matrixWorld);
    const ndc = world.project(this.camera);
    return {
      x: view.left + ((ndc.x + 1) / 2) * view.width,
      y: view.top + ((1 - ndc.y) / 2) * view.height,
    };
  }

  /**
   * The rectangle `mesh` covers on screen, in CSS pixels from the window's top
   * left: every one of its vertices, where they are right now, projected
   * through this camera.
   *
   * The mesh is the one owner of where a page is. A resting leaf lies a few
   * sheets proud of the paper block — how many depends on the spread — and on
   * a laptop that parallax is a couple of pixels, so a page measured on any
   * plane but its own comes out narrower than the paper drawn there. This is
   * the same sum `check:book-reader` does from outside, off the same mesh.
   */
  private screenRect(mesh: Mesh): { left: number; top: number; right: number; bottom: number } {
    mesh.updateWorldMatrix(true, false);
    const position = mesh.geometry.getAttribute('position');
    const view = this.canvas.getBoundingClientRect();
    const point = new Vector3();
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (let i = 0; i < position.count; i += 1) {
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).project(this.camera);
      const x = view.left + ((point.x + 1) / 2) * view.width;
      const y = view.top + ((1 - point.y) / 2) * view.height;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    return { left, top, right, bottom };
  }

  /**
   * Lays each page button over the page showing on its side, exactly where that
   * page is drawn. Run on every layout and after every turn settles, because
   * which leaf is showing — and so how far it stands off the block — changes
   * with the spread.
   */
  private placeButtons(): void {
    if (this.framingMode === 'page') {
      this.placePageButtons();
      return;
    }
    const { left, right } = this.visibleFaces();
    this.placeButton(this.prevButton, -1, this.faceMesh(left));
    this.placeButton(this.nextButton, 1, this.faceMesh(right));
  }

  /**
   * One page at a time: the page itself is the forward button, its round arrow
   * under the page's outer corner, and the back button is a round arrow of its
   * own under the other corner — both in the band kept clear below the page,
   * so neither ever sits on a word.
   */
  private placePageButtons(): void {
    const page = this.faceMesh(this.faceInView);
    if (!page) return;
    const rect = this.screenRect(page);
    const origin = this.root.getBoundingClientRect();
    this.setBox(this.nextButton, rect, origin);
    const bubble = (this.nextButton.firstElementChild as HTMLElement | null)?.offsetWidth ?? 0;
    const gap = uiUnitPx() * 0.4;
    this.nextButton.style.setProperty('--book-arrow-overhang', `${-gap}px`);
    this.nextButton.style.setProperty('--book-arrow-lift', `${-(bubble + gap)}px`);
    const back = { left: rect.left + gap, top: rect.bottom + gap, right: rect.left + gap + bubble, bottom: rect.bottom + gap + bubble };
    this.setBox(this.prevButton, back, origin);
    this.prevButton.style.setProperty('--book-arrow-overhang', '0px');
    this.prevButton.style.setProperty('--book-arrow-lift', '0px');
  }

  /** Puts a button on a rectangle measured in the window's frame. */
  private setBox(
    button: HTMLButtonElement,
    rect: { left: number; top: number; right: number; bottom: number },
    origin: DOMRect,
  ): void {
    // The buttons live in the reader's own box; the page was measured in the
    // window's, so take the one from the other.
    button.style.left = `${rect.left - origin.left}px`;
    button.style.top = `${rect.top - origin.top}px`;
    button.style.width = `${rect.right - rect.left}px`;
    button.style.height = `${rect.bottom - rect.top}px`; // flat-ok: CSS pixels on screen, not metres
  }

  private placeButton(button: HTMLButtonElement, side: -1 | 1, page: Mesh | null): void {
    if (!page) return;
    const rect = this.screenRect(page);
    const origin = this.root.getBoundingClientRect();
    this.setBox(button, rect, origin);
    button.style.removeProperty('--book-arrow-lift');
    // The round "tap here" arrow hangs half off the page's outer edge, so it
    // never sits on a word — unless the page runs to the edge of the screen,
    // where half of it would hang off the glass. Then it comes in just far
    // enough to be whole. Its size is read off the arrow itself, so the
    // stylesheet stays its one owner.
    const arrow = button.firstElementChild as HTMLElement | null;
    const bubble = arrow?.offsetWidth ?? 0;
    const room = side > 0 ? origin.right - rect.right : rect.left - origin.left;
    // The long book's words reach the bottom of every page, so its arrows
    // stand off the paper altogether where there is room.
    const overhang = Math.min(this.volume ? bubble * 1.1 : bubble / 2, room - uiUnitPx() * 0.25);
    button.style.setProperty('--book-arrow-overhang', `${overhang}px`);
  }

  /** Hides a page button with nothing to turn to. */
  private refreshButtons(): void {
    // One page at a time, the face in view is already the one being moved to.
    const atStart =
      this.framingMode === 'page'
        ? this.readableBefore(this.faceInView) < 0
        : this.spreadIndex <= 0 && !(this.turn && this.turn.direction > 0);
    const atEnd =
      this.framingMode === 'page'
        ? this.readableAfter(this.faceInView) < 0
        : this.spreadIndex >= this.spreadCount - 1 && !(this.turn && this.turn.direction < 0);
    this.prevButton.dataset.show = atStart || !this.fits ? 'false' : 'true';
    this.nextButton.dataset.show = atEnd || !this.fits ? 'false' : 'true';
    // A button about to be disabled under keyboard focus would drop the focus
    // on the floor; hand it to whatever is still useful — the other page, or
    // at the very end, the ✕ that is the only thing left to press.
    // The controller's ring goes with it.
    const focused = document.activeElement;
    if (atEnd && focused === this.nextButton) {
      if (this.nextButton.dataset.padFocus) this.padFocus(this.closeButton);
      else this.closeButton.focus({ preventScroll: true });
    }
    if (atStart && focused === this.prevButton) {
      if (this.prevButton.dataset.padFocus) this.padFocus(this.nextButton);
      else this.nextButton.focus({ preventScroll: true });
    }
    this.prevButton.disabled = atStart || !this.fits;
    this.nextButton.disabled = atEnd || !this.fits;
    this.settleIfIdle();
    // After the leaves are where the spread says: the page now showing on each
    // side may be a different leaf, a sheet higher or lower than the last.
    this.placeButtons();
  }

  /** With no turn running, every leaf is put exactly where the spread says. */
  private settleIfIdle(): void {
    if (!this.turn) this.settleLeaves();
  }

  private dropLeaf(leaf: Leaf): void {
    this.bookRoot.remove(leaf.front, leaf.back);
    leaf.geometry.dispose();
    (leaf.front.material as MeshToonMaterial).dispose();
    (leaf.back.material as MeshToonMaterial).dispose();
  }

  // ------------------------------------------------------- the long book

  /**
   * Hangs the spreads round `page` on the paper, keeping what is painted of
   * them already, and leaves her on it.
   */
  private hang(page: LongPage): void {
    const volume = this.volume;
    if (!volume) return;
    const kept = new Map<LongPage, PaintedFace>();
    this.painted.forEach((painted, index) => {
      const long = this.faces[index]?.long;
      if (painted && long) kept.set(long, painted);
      const mesh = this.faceMesh(index);
      if (mesh) (mesh.material as MeshToonMaterial).map = paperPlaceholder();
    });
    const { pages, at } = volume.near(page, LONG_AROUND);
    // The leaves are other pages now.
    this.lift.amount = 0;
    this.faces = pages.map((long, index): PageFace => ({ kind: long.blank ? 'blank' : 'story', page: -1, side: index % 2 === 0 ? 'left' : 'right', long }));
    this.fitLeaves();
    this.painted = pages.map((long) => kept.get(long) ?? null);
    this.paintedFloor = pages.map(() => this.minFontPx);
    this.painted.forEach((painted, index) => {
      if (!painted) return;
      kept.delete(this.faces[index]!.long!);
      this.showFace(index, painted);
    });
    for (const gone of kept.values()) gone.texture.dispose();
    this.longPage = page;
    this.faceInView = this.readableFrom(at);
    this.spreadIndex = Math.floor(at / 2);
  }

  /** Straight to `place` (the title page for none), with no page turned. `page`: exactly that one, if it is still laid out. */
  private goTo(place: LongPlace | null, page: LongPage | null = null): void {
    const volume = this.volume;
    if (!volume) return;
    this.turn = null;
    this.pan = null;
    this.queued = 0;
    this.hang(page ?? (place ? volume.pageAt(place) : volume.pages(0).find((each) => !each.blank)!));
    this.panX = this.panTarget();
    this.placeCamera();
    this.scene.updateMatrixWorld(true);
    const { left, right } = this.visibleFaces();
    this.ensurePainted(left);
    this.ensurePainted(right);
    this.settleLong(false);
    this.refreshButtons();
  }

  /** The faces she can read now. */
  private facesInView(): PageFace[] {
    const { left, right } = this.visibleFaces();
    const seen = this.framingMode === 'page' ? [this.faceInView] : [left, right];
    return seen.flatMap((index) => this.faces[index] ?? []);
  }

  private chapterInView(): number | null {
    return this.facesInView().find((face) => face.long?.from)?.long?.from?.chapter ?? null;
  }

  /** A turn has come to rest: the window moves along, the ribbon with it, and a chapter's end is noted. */
  private settleLong(turned: boolean): void {
    const seen = this.facesInView().flatMap((face) => (face.long && !face.long.blank ? [face.long] : []));
    const page = seen[0] ?? this.faces[this.spreadIndex * 2]?.long;
    if (!page) return;
    if (turned) this.hang(page);
    const from = seen.find((each) => each.from)?.from;
    if (from && (turned || !this.bookmark.at)) this.bookmark.turnedTo(from);
    for (const each of seen) if (each.endsChapter) this.bookmark.finish(each.section - 1);
    if (this.bookmark.allDone && !this.finishedThisOpening && this.book) {
      this.finishedThisOpening = true;
      this.onFinished(this.book);
    }
    this.placeRibbon();
  }

  private dropPainted(): void {
    this.painted.forEach((face, index) => {
      face?.texture.dispose();
      const mesh = this.faceMesh(index);
      if (mesh) (mesh.material as MeshToonMaterial).map = paperPlaceholder();
    });
    this.painted = this.faces.map(() => null);
  }

  /** One of his drawings has come: its page is painted again with it. */
  private repaintDrawing(file: string): void {
    this.faces.forEach((face, index) => {
      if (!this.painted[index] || !face.long?.drawings.some((each) => each.file === file)) return;
      this.painted[index] = null;
      const { left, right } = this.visibleFaces();
      if (index === left || index === right) this.ensurePainted(index);
    });
  }

  /** A strip down the page's outer margin and out below it, cut across so it bends with the page. */
  private buildRibbon(): void {
    // A page's own material, coloured, so it needs no shader of its own.
    const material = pageMaterial();
    material.color.setHex(PALETTE.flowerRed);
    this.ribbon = new Mesh(new PlaneGeometry(RIBBON_WIDTH, READER_PAGE_HEIGHT + RIBBON_TAIL, 2, LEAF_GRID.rows + 2), material);
    this.ribbon.name = 'reader.ribbon';
    this.ribbon.frustumCulled = false;
    this.ribbon.visible = false;
    this.bookRoot.add(this.ribbon);
  }

  /** The ribbon lies on the page her bookmark is at, while that page is on show. */
  private placeRibbon(): void {
    const { ribbon, volume } = this;
    if (!ribbon || !volume) return;
    const at = this.bookmark.at;
    const page = at ? volume.pageAt(at) : null;
    const { left, right } = this.visibleFaces();
    const face = [left, right].find((index) => page !== null && this.faces[index]?.long === page);
    ribbon.visible = face !== undefined;
    if (face === undefined) return;
    const side = face === left ? -1 : 1;
    const leaf = side < 0 ? this.spreadIndex - 1 : this.spreadIndex;
    const { right: rightTop, left: leftTop } = this.stackHeights(leaf);
    const z = (side < 0 ? leftTop : rightTop) + RIBBON_ABOVE;
    const position = ribbon.geometry.getAttribute('position');
    const rows = position.count / 3 - 1;
    const step = READER_PAGE_HEIGHT / LEAF_GRID.rows;
    for (let i = 0; i < position.count; i += 1) {
      const across = (i % 3) - 1;
      const row = Math.floor(i / 3);
      // Cut where the page is, down to its foot; the tail's end is a swallow's.
      const y = row < rows ? Math.max(READER_PAGE_HEIGHT - row * step, -RIBBON_TAIL / 2) : (across === 0 ? RIBBON_WIDTH / 2 : 0) - RIBBON_TAIL;
      position.setXYZ(i, side * (READER_PAGE_WIDTH - RIBBON_WIDTH * 0.75) + (across * RIBBON_WIDTH) / 2, y, z);
    }
    if (leaf === this.lift.leaf) {
      liftCorner(smootherstep(this.lift.amount), READER_PAGE_WIDTH, side, position.array as Float32Array, RIBBON_ABOVE);
    }
    position.needsUpdate = true;
    ribbon.geometry.computeVertexNormals();
  }

  /** Throws away everything built for the open book. The picture cache is `close`'s to drop. */
  private teardown(): void {
    for (const face of this.painted) face?.texture.dispose();
    this.painted = [];
    this.paintedFloor = [];
    for (const leaf of this.leaves) this.dropLeaf(leaf);
    this.leaves = [];
    if (this.ribbon) {
      this.bookRoot.remove(this.ribbon);
      this.ribbon.geometry.dispose();
      (this.ribbon.material as MeshToonMaterial).dispose();
      this.ribbon = null;
    }
    this.volume = null;
    this.longPage = null;
    this.drawings.clear();
    for (const page of [this.leftBase, this.rightBase]) {
      if (!page) continue;
      this.bookRoot.remove(page);
      page.geometry.dispose();
      (page.material as MeshToonMaterial).dispose();
    }
    this.leftBase = null;
    this.rightBase = null;
    if (this.cover) {
      this.bookRoot.remove(this.cover.root);
      disposeTree(this.cover.root);
      this.cover = null;
    }
    this.book = null;
    this.faces = [];
    this.turn = null;
    this.queued = 0;
    this.lift.amount = 0;
  }
}
