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
  Vector2,
  Vector3,
  type MeshToonMaterial,
  type WebGLRenderer,
  type Object3D,
} from 'three';
import { inkPassOf, renderInked } from '../../../core/inkPass';
import { OverlayPause } from '../../../core/overlayPause';
import { PALETTE } from '../../../core/palette';
import { gameStore, type CharacterStore, type GameState } from '../../../state';
import { flagsOf } from '../../../state/profile';
import { drawing } from '../../../core/pictureView';
import { kidLookOf } from '../../../entities/kidLook';
import { minTextPx, uiUnitPx } from '../../../core/uiScale';
import { tapCandidate, tapDriftedTooFar, type TapCandidate } from '../../../core/input/tapGesture';
import { isShared, markShared, toonMaterial } from '../../../art/style/materials';
import {
  createReaderCover,
  READER_BOARD_OVERHANG,
  READER_PAGE_HEIGHT,
  READER_PAGE_WIDTH,
} from './readerAssets';
import { bookById, type LibraryBook } from '../books';
import { BookBody, restAt } from './bookBody';
import { ContentsLines, type LineOnShow } from './contentsLines';
import { paintCover, type PaintedCover } from './coverFaces';
import { LIFT_SECONDS, smootherstep, TURN_SECONDS, writeLeaf, type LeafGrid } from './pageCurl';
import { Ribbon, RIBBON_ROOM } from './ribbon';
import { bookFaces, chapterBookFits, measureWords, PAGE_CANVAS_HEIGHT, PageArtist, type ContentsMarks, type PageFace, type PaintedFace } from './pageFaces';
import { pictureWarmSteps, pinPrograms, type PictureModels, type ReaderLook } from './pagePictures';
import { LONG_BOOK_CHIPS, READER_WORDS } from './readerWords';
import type { ContentsRow, LongBookVolume, LongPage, LongPlace } from './longBook';
import { COVER_DRAWING } from '../longBooks/trollLayout';
import { LongBookDrawings, openLongBook } from './longBookFiles';
import { LongBookmark } from './longBookmark';
import { PAGE_CANVAS_WIDTH, TALLEST_PAGE } from './pageGeometry';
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
 * Cute-o-dex's rule, `core/overlayPause.ts`), and `Game` hides the HUD's menu while it is
 * up, exactly as it does while a ride has her (`Hud.setMenuAvailable`). The
 * screen then belongs to the book: tap a page, swipe it, push a stick or a
 * d-pad, or press → / ← to turn it, and one big ✕ leaves it. Escape leaves it
 * too — `Game.tick` routes it here the way it routes it to the Cute-o-dex, so
 * it never pauses the park underneath.
 *
 * ## From cover to cover
 *
 * Every book is shut when it comes up, its front cover showing, and the first
 * press opens it: at its first pages, or where her ribbon is. Going on past the
 * last page shuts it on its back cover, and going back past the first on its
 * front. Leaving ({@link BookReader.leave}) lays the ribbon down the page she
 * is on, shuts the book and then puts it away; a second press does it at once.
 * The covers, the spine and the two stacks of paper that show how far she has
 * got are `bookBody.ts`'s; the ribbon is `ribbon.ts`'s.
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
 * Its contents page is pressed line by line (`contentsLines.ts`), and going
 * from it to a chapter riffles the pages between over ({@link turnTo}).
 */

/** Vertical field of view of the reader's camera, degrees. Long, so the pages are not distorted. */
const READER_FOV = 28;
/** How far the book leans back, radians — enough to read as lying open, not enough to foreshorten words. */
const READER_TILT = 0.25;
/** The grid a leaf is drawn on: enough columns for a smooth curl, enough rows for the corner lift. */
export const LEAF_GRID: LeafGrid = { columns: 28, rows: 10, width: READER_PAGE_WIDTH, height: READER_PAGE_HEIGHT };
/** How much of a tall screen's width that is. */
const PAGE_SHARE = 0.985;
/** How much of its cover shows beyond the page a tall screen frames. */
const PAGE_BEYOND = 0.012;
/** Seconds the book takes to open, and to shut. */
const OPEN_SECONDS = 0.85;
const SHUT_SECONDS = 0.42;
/** How far a shut book is turned to show its spine, radians. */
const SHUT_YAW = 0.2;
/** How far a cover comes up, of the whole way, when keys or a controller are on it. */
const AJAR = 0.05;
/** Whatever is still moving when she leaves goes this many times faster. */
const LEAVING_RATE = 3;
/** The far side of a cover is this much smaller than a page on screen. */
const COVER_SMALLER = 1.12;
/** Seconds to pan from one page of a spread to the other on a tall screen. */
const PAN_SECONDS = 0.45;
/** Room kept clear for the close button, in UI units (rem): its size plus a gap either side. */
const CLOSE_BAND_UNITS = 4.6;
/** What is kept clear either side of a whole spread, UI units: the round arrows. The book's far corners come in under the close button. */
const ARROW_BAND_UNITS = 3.7;
/** The movement keys that turn a page, and which way (`core/input/heldStick.ts` reads the same ones). */
const PUSH_KEYS: Readonly<Record<string, 1 | -1>> = { ArrowRight: 1, KeyD: 1, ArrowLeft: -1, KeyA: -1 };
/** How much of a wide screen's height the book may take. */
const TALL_SHARE = 0.94;
/** How far the stick must be pushed to turn a page, and how far it must come back before another push counts. */
const STEER_FIRE = 0.5;
const STEER_REARM = 0.3;
/** Spreads of the long book hung either side of the one she is reading. */
const LONG_BEHIND = 2;
const LONG_AHEAD = 3;
/** More sheets than make the thickest book there is, however many pages this screen lays it out on. */
const LONG_BOOK_SHEETS = 100;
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

/** A leaf in the air. In a riffle it stands for all of the book's leaves from the first to the second; else it is one. */
interface Flight {
  readonly from: number;
  readonly to: number;
  /** 0 lying on the right, 1 lying on the left. */
  t: number;
  /** Which way it is going: a press the other way sends it back. */
  direction: 1 | -1;
  /** Seconds it takes to go over, and how long until it sets off. */
  readonly seconds: number;
  wait: number;
  /** She is being taken somewhere, not reading on. */
  readonly jump: boolean;
}

/** How far each leaf in the air keeps behind the one before it, so that none goes through another. */
const APART = 0.1;
/** The most leaves in the air at once, but for a riffle: past it, the first to go comes down at once. */
const MOST_FLYING = 8;
/** A key or a stick held over turns page after page: how long before the second, and between the rest, seconds. */
const HOLD_FIRST = 0.55;
const HOLD_EACH = 0.22;

/** How much of the turn a leaf is off the paper it lay on, and off the paper it comes to: its weight is on neither side between. */
const TAKEN_UP = 0.3;
/** A riffle: the fewest leaves and the most that are drawn however far it goes, and how long each is over. */
const RIFFLE_FEWEST = 8;
const RIFFLE_MOST = 14;
const RIFFLE_EACH = 0.45;
const RIFFLE_SECONDS = 1.15;

/** How many of the pages between are painted: an even number, so a left page only ever stands in for a left. */
const FLYING_FACES = 6;

/** The leaves between each two of these spreads. */
const betweenSpreads = (spreads: readonly number[]): (readonly [number, number])[] => spreads.slice(1).map((to, index) => [spreads[index]!, to]);

function riffle(leaves: number): number {
  return leaves < RIFFLE_FEWEST ? leaves : Math.min(RIFFLE_MOST, Math.round(5.5 + 1.2 * Math.log2(leaves)));
}

/** A cover on its way: −1 shut on the front, 0 open, 1 shut on the back (`bookBody.ts`). */
interface Swing {
  readonly from: number;
  readonly to: -1 | 0 | 1;
  /** 0 to 1. */
  t: number;
}

/** The canvas's size in CSS pixels, for {@link BookReader.renderInPart}. */
const _canvas = /* @__PURE__ */ new Vector2();

export interface BookReaderOptions {
  readonly renderer: WebGLRenderer;
  readonly models: PictureModels;
  /** Where the buttons go — the HUD's root. */
  readonly container: HTMLElement;
  /** Called once each time a book is read to its last page. */
  readonly onFinished: (book: LibraryBook) => void;
  /** Called after the book closes, however it was closed. */
  readonly onClosed?: () => void;
  /** With two players: whose reader it is, in her own part of the screen. Left out, the whole screen's, player one's. */
  readonly own?: ReaderOwner;
}

/**
 * **One child's own reader, of two on the screen** (Jim, 1 Jan 2027: a menu
 * one child opens runs in her own half and the other plays on). The book is
 * drawn over her own part of the canvas, which is where `container` is (her
 * pane); the girl in its pictures, what she has read and her ribbon are her
 * own store's; and the park is not stopped for it.
 */
export interface ReaderOwner {
  readonly store: CharacterStore;
  /** Which picture of the screen is hers (`core/pictureView.ts`): what the ink drawn over it is kept by. */
  readonly index: number;
  /** The browser's one focus is hers to move (the keyboard is hers, and she is player one). Otherwise the button a press takes is kept here. */
  readonly focus: boolean;
  /** The keyboard is hers: Page Up and Page Down, and a key's first press. */
  readonly keys: boolean;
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
  private readonly models: PictureModels;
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
  private body: BookBody | null = null;
  /** The leaves' grid: as tall as the open book's pages are on this screen. */
  private grid: LeafGrid = LEAF_GRID;
  private covers: { front: PaintedCover | null; back: PaintedCover | null } = { front: null, back: null };
  /** How far shut the book is, and which way it is going or gone: see {@link Swing}. */
  private shutAt = -1;
  private shutTo: -1 | 0 | 1 = -1;
  private swing: Swing | null = null;
  /** How far a shut book's cover is up, 0 to 1. */
  private ajar = 0;
  /** She has pressed ✕: it is shutting, and then it goes. */
  private leavingNow = false;
  /**
   * Which of the whole book's spreads each one hung is, and which of its leaves
   * each leaf stands for: from the first, up to but not the second.
   */
  private spreadsAt: number[] = [];
  private leafAt: (readonly [number, number])[] = [];
  /** How many spreads the whole book has. */
  private wholeBook = 1;
  private leftBase: Mesh | null = null;
  private rightBase: Mesh | null = null;
  private leaves: Leaf[] = [];
  private spreadIndex = 0;
  private air: Flight[] = [];
  /** They are a riffle's. */
  private riffling = false;
  /** Pages have turned since she was last at rest, and the last of them because she was taken somewhere. */
  private moved = false;
  private jumped = false;
  /** Chapters whose last pages have gone by as she turned. */
  private readonly passed = new Set<number>();
  /** Which way a key or a stick is held over, and for how long since it last turned a page. */
  private held: -1 | 0 | 1 = 0;
  private heldFor = 0;
  /** When Page Up or Page Down last turned a page, on the events' own clock. */
  private keyAt = 0;
  /** A tap that arrived mid-turn or mid-pan: the next move to make, or 0. */
  private queued = 0;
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
  /** The park stands still while a book is open, and whether that pause is ours (`core/overlayPause.ts`). */
  private readonly pause = new OverlayPause();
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
  private readonly bookmark: LongBookmark;
  /** Whose it is with two players, or null: the whole screen's. */
  private readonly own: ReaderOwner | null;
  private readonly store: CharacterStore;
  /** The button a press takes, for a child who has not the browser's focus ({@link ReaderOwner.focus}). */
  private pointed: HTMLButtonElement | null = null;
  /** Her own part of the canvas, in CSS pixels from its top left, as {@link layout} last found it. */
  private readonly part = { x: 0, y: 0, width: 0, height: 0 };
  private watch: ResizeObserver | null = null;
  private readonly drawings = new LongBookDrawings((file) => this.repaintDrawing(file));
  /** She asked for the contents by key or controller: its first line is the one a press takes, once it is there. */
  private toLines = false;
  /** Faces still to paint while a riffle goes by ({@link paintFlying}). */
  private flying: number[] = [];
  /** The page asked for while something was still moving. */
  private wanted: LongPage | null = null;
  private readonly contentsButton: HTMLButtonElement;
  private readonly lines: ContentsLines;
  /** The line of the contents a press would take. */
  private chosen: ContentsRow['chapter'] | null = null;
  private ribbon: Ribbon | null = null;

  constructor(options: BookReaderOptions) {
    this.onFinished = options.onFinished;
    this.onClosed = options.onClosed ?? null;
    this.renderer = options.renderer;
    this.models = options.models;
    this.own = options.own ?? null;
    this.store = this.own?.store ?? gameStore;
    this.bookmark = new LongBookmark(flagsOf(this.store));
    this.artist = new PageArtist(options.renderer, options.models);
    this.canvas = options.renderer.domElement;

    this.scene.name = 'library.reader';
    this.vignette = this.buildVignette();
    this.backdrop.add(this.vignette);
    this.scene.add(this.tilt);
    this.tilt.rotation.x = -READER_TILT;
    this.tilt.add(this.bookRoot);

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
    this.nextButton = this.turnButton('next', 'Next page', () => (this.shutTo === 1 && !this.swing ? this.leave() : this.next()));

    this.closeButton = document.createElement('button');
    this.closeButton.type = 'button';
    this.closeButton.className = 'book-close';
    this.closeButton.setAttribute('aria-label', 'Close the book');
    this.closeButton.textContent = '✕';
    this.closeButton.addEventListener('click', () => {
      this.closeButton.blur();
      this.leave();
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

    this.contentsButton = document.createElement('button');
    this.contentsButton.type = 'button';
    this.contentsButton.className = 'book-contents-open';
    this.contentsButton.setAttribute('aria-label', LONG_BOOK_CHIPS.contents);
    this.contentsButton.innerHTML = iconSvg('books');
    this.contentsButton.addEventListener('click', () => {
      this.contentsButton.blur();
      this.toLines = !this.byPointer;
      if (!this.volume) return;
      this.bookmark.lookAt();
      this.goToPage(this.volume.first('contents'));
      this.goToLines();
    });

    this.root.append(this.prevButton, this.nextButton, this.uprightCard, this.contentsButton, this.closeButton);
    this.lines = new ContentsLines(this.root, this.uprightCard, (line) => this.chooseLine(line), (line) => this.pressLine(line));
    options.container.append(this.root);

    // Swipes, and letting go of what the controller pointed at the moment a finger or a
    // mouse takes over.
    this.root.addEventListener('pointerdown', this.onPointerDown);
    this.root.addEventListener('pointerup', this.onPointerUp);
    this.root.addEventListener('pointercancel', this.onPointerCancel);

    if (!this.own || this.own.keys) window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('resize', this.onResize);
    // Her part of the screen changes size with no window doing so: her map opens beside it.
    if (this.own && typeof ResizeObserver !== 'undefined') {
      this.watch = new ResizeObserver(this.onResize);
      this.watch.observe(this.root);
    }
  }

  /** The browser's focus is this reader's to move: always with one player. */
  private get hasFocus(): boolean {
    return !this.own || this.own.focus;
  }

  /** The button the keys or a controller are on. */
  private focused(): Element | null {
    return this.hasFocus ? document.activeElement : this.pointed;
  }

  /** Puts the keys or a controller on `button`: by the browser's focus, or for a child who has not that, kept here and shown as a controller's is. */
  private focusOn(button: HTMLButtonElement): void {
    if (this.hasFocus) button.focus({ preventScroll: true });
    else this.padFocus(button);
  }

  /** Where the book is drawn, in CSS pixels from the window's top left: the canvas, or her own part of it. */
  private viewBox(): DOMRect {
    return (this.own ? this.root : this.canvas).getBoundingClientRect();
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
    return this.air.length > 0 || this.pan !== null || this.swing !== null;
  }

  /** The cover showing, or about to be: null when the book is open. */
  get cover(): 'front' | 'back' | null {
    return this.shutTo === -1 ? 'front' : this.shutTo === 1 ? 'back' : null;
  }

  /** What each cover was painted with, its mesh, the paper under each open page, and the ribbon: for the checks. */
  coversPainted(): { readonly front: PaintedCover | null; readonly back: PaintedCover | null } {
    return this.covers;
  }

  coverMesh(which: 'front' | 'back'): Mesh | null {
    return this.body?.board(which) ?? null;
  }

  paperHeights(): { readonly left: number; readonly right: number; readonly whole: number } | null {
    return this.body && { ...this.restingHeights(), whole: this.body.paper };
  }

  /** How many leaves are turning, whether a cover is, whether the book is at rest on its binding, and how its spine leans. */
  get leavesTurning(): number {
    return this.air.length;
  }

  get swinging(): boolean {
    return this.swing !== null;
  }

  get still(): boolean {
    return this.body?.still ?? true;
  }

  get spineLean(): number {
    return this.body?.lean ?? 0;
  }

  pageMeshes(): Mesh[] {
    return [...this.leaves.map((leaf) => leaf.front), this.leftBase, this.rightBase].filter((mesh) => mesh !== null);
  }

  get ribbonRaised(): number | null {
    return this.ribbon?.raised ?? null;
  }

  ribbonMesh(): Mesh | null {
    return this.ribbon?.mesh ?? null;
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
   * Brings up `bookId`, shut. Returns false for an id that is not one
   * of the library's books. Opening a different book while one is open swaps
   * them.
   */
  openBook(bookId: string): boolean {
    const book = bookById(bookId);
    if (!book) return false;
    return this.openLibraryBook(book);
  }

  /**
   * Brings up `book` itself — what {@link openBook} does once it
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
    this.air = [];
    this.pan = null;
    this.queued = 0;
    this.wanted = null;
    this.riffling = false;
    this.moved = false;
    this.passed.clear();
    this.held = 0;
    this.chosen = null;
    this.swing = null;
    this.shutTo = -1;
    this.shutAt = -1;
    this.ajar = 0;
    this.leavingNow = false;
    this.wholeBook = this.faces.length / 2;
    this.spreadsAt = Array.from({ length: this.wholeBook }, (_, spread) => spread);
    this.leafAt = betweenSpreads(this.spreadsAt);
    this.finishedThisOpening = false;
    this.look = readerLookFromPlayer(this.store.get());
    // On a tall screen, the book opens on its first page with anything on it.
    this.faceInView = this.readableFrom(0);

    if (!this.open) {
      this.open = true;
      // With two players the park goes on for the other child: only the real pause stops both.
      if (!this.own) this.pause.sync(true);
    }
    this.root.dataset.open = 'true';
    this.setPageHeight(PAGE_CANVAS_HEIGHT);
    this.build(book);
    this.layout();
    // Its cover straight away; the rest a face a frame (`update`) — a picture is
    // a render and a readback, and several in the opening frame was a hitch you
    // could feel.
    this.ensureCover('front');
    this.refreshButtons();
    this.byPointer = false;
    this.focusOn(this.nextButton);
    // `ui/useKey.ts` keeps which device she is using on the page itself.
    if (!this.own && document.documentElement.dataset['input'] === 'gamepad') this.padFocus(this.nextButton);
    return true;
  }

  /** Fetches the long book's words, ready for {@link openLibraryBook}. */
  async fetchLongBook(book: LibraryBook): Promise<LongBookVolume> {
    const [volume] = await Promise.all([openLongBook(book, measureWords), this.drawings.load(COVER_DRAWING.file)]);
    return volume;
  }

  /** Where she is in the long book, or null: what a check asks. */
  get longPlace(): LongPlace | null {
    return this.longPage?.from ?? null;
  }

  /**
   * She has done with it: her ribbon is laid down the page she is on, the book
   * shuts, and it goes. Asked again while it is at it, or shut already, it goes
   * at once.
   */
  leave(): void {
    if (!this.open) return;
    if (this.leavingNow || (this.shutTo !== 0 && !this.swing)) {
      this.close();
      return;
    }
    this.leavingNow = true;
    this.queued = 0;
    this.wanted = null;
    // The ribbon stays where she leaves off, even in a chapter she was only looking at.
    const from = this.shutTo === 0 && !this.air.some((flight) => flight.jump) ? this.facesInView().find((face) => face.long?.from)?.long?.from : null;
    if (from) this.bookmark.turnedTo(from);
    this.startSwing(this.shutTo === 0 ? -1 : this.shutTo);
  }

  /** Puts it away with no more ado. */
  close(): void {
    if (!this.open) return;
    this.open = false;
    this.root.dataset.open = 'false';
    this.padFocus(null);
    this.press = null;
    this.swiped = false;
    this.teardown();
    // A closed book keeps nothing: its pictures are a book's worth of
    // canvases, and a child walking about the park has no use for them.
    this.artist.clear();
    this.drawings.clear();
    this.pointed = null;
    this.pause.sync(false);
    this.onClosed?.();
  }

  /**
   * Turns to the next spread — or on a tall screen, the next page: across to
   * the facing page, or over the leaf and across with it. Mid-move, it is
   * asked for next.
   */
  next(): void {
    this.turnBy(1);
  }

  /** Turns back a spread — or on a tall screen, a page. */
  previous(): void {
    this.turnBy(-1);
  }

  /**
   * One press, either way. Its page sets off at once, however many are in the
   * air already; it is only while a cover swings that it waits its turn.
   */
  private turnBy(way: 1 | -1): void {
    if (!this.open || this.leavingNow) return;
    this.landRiffle();
    if (this.swing) {
      if (this.swing.t === 0 && this.air.length > 0 && this.shutTo === -way) {
        // It was going to shut once the pages were down, and now is not.
        this.swing = null;
        this.shutTo = 0;
        this.refreshButtons();
      } else {
        // Past the cover there is nothing to turn to.
        if (this.shutTo !== way) this.queued += way;
        return;
      }
    }
    if (this.shutTo === -way) this.startSwing(0);
    if (this.shutTo !== 0 || this.swing || !this.fits) return;
    if (this.framingMode === 'page') {
      const face = way > 0 ? this.readableAfter(this.faceInView) : this.readableBefore(this.faceInView);
      if (face < 0) {
        this.startSwing(way);
        return;
      }
      const leaves = Math.floor(face / 2) - this.spreadIndex;
      const side = face % 2;
      this.ensurePainted(face);
      if (leaves !== 0) this.startLeaf(way);
      this.faceInView = this.spreadIndex * 2 + side;
      this.startPan(leaves !== 0 ? TURN_SECONDS : PAN_SECONDS);
      this.refreshButtons();
      return;
    }
    if (way > 0 ? this.spreadIndex >= this.spreadCount - 1 : this.spreadIndex <= 0) {
      this.startSwing(way);
      return;
    }
    this.startLeaf(way);
    this.refreshButtons();
  }

  /**
   * The pages that go by in a riffle, one a frame: the first few are painted as
   * they are in the book, and then take turns to stand in for the rest, which
   * are too quick to read.
   */
  private paintFlying(): void {
    const face = this.flying.shift();
    if (face === undefined) return;
    this.ensurePainted(face);
    const texture = this.painted[face]!.texture;
    const inner = this.faces.length - 4;
    const step = Math.min(FLYING_FACES, inner);
    const on = (this.air[0]?.direction ?? 1) * step;
    for (let other = face + on; other >= 2 && other < 2 + inner; other += on) {
      const mesh = this.faceMesh(other);
      if (mesh && !this.painted[other]) (mesh.material as MeshToonMaterial).map = texture;
    }
  }

  /** Whatever a riffle has in the air comes down at once: she is where it was taking her. */
  private landRiffle(): void {
    if (this.air.length === 0 || !this.riffling) return;
    this.riffling = false;
    this.air = [];
    this.flying = [];
    this.pan = null;
    this.panX = this.panTarget();
    this.moveWindow();
    this.placeBook(0);
  }

  /** Starts a cover on its way: shut on the front (−1), open (0), or shut on the back (1). */
  private startSwing(to: -1 | 0 | 1): void {
    if (to === 0) {
      const { left, right } = this.visibleFaces();
      this.ensurePainted(left);
      this.ensurePainted(right);
    } else {
      this.ensureCover(to < 0 ? 'front' : 'back');
      if (this.ribbon) this.ribbon.up = false;
    }
    if (to === 0 && Math.abs(this.shutAt) === 1) this.body?.letGo(this.shutAt < 0 ? 1 : -1);
    this.swing = { from: this.shutAt, to, t: 0 };
    this.shutTo = to;
    this.refreshButtons();
  }

  /** Sends the leaf over the spread she is on off, on or back, its faces painted first — or sends it back, if it is in the air. */
  private startLeaf(way: 1 | -1, jump = false): void {
    if (this.ribbon) this.ribbon.up = true;
    const [from, to] = this.leafAt[way > 0 ? this.spreadIndex : this.spreadIndex - 1]!;
    const flying = this.air.find((flight) => flight.from === from);
    if (flying) flying.direction = way;
    else this.air.push({ from, to, t: way > 0 ? 0 : 1, direction: way, seconds: TURN_SECONDS, wait: 0, jump });
    this.jumped = jump;
    this.moved = true;
    this.spreadIndex += way;
    if (this.air.length > MOST_FLYING) {
      const ahead = [...this.air].sort((a, b) => a.from - b.from);
      const first = way > 0 ? ahead[0] : ahead.at(-1);
      this.air = this.air.filter((flight) => flight !== first);
    }
    this.moveWindow();
    const leaf = this.leafAt.findIndex(([at]) => at === from);
    for (const face of [leaf * 2 + 1, leaf * 2 + 2, this.spreadIndex * 2, this.spreadIndex * 2 + 1]) this.ensurePainted(face);
    if (this.volume) for (const { long } of this.facesInView()) if (!jump && long?.endsChapter) this.passed.add(long.chapter!);
  }

  /** The leaves in the air go on by `dt` seconds, each behind the one before it. True once the last of them is down. */
  private fly(dt: number): boolean {
    const order = [...this.air].sort((a, b) => a.from - b.from);
    const step = (flight: Flight, before: Flight | undefined): void => {
      const late = dt - flight.wait;
      flight.wait = Math.max(0, -late);
      if (late <= 0) return;
      const way = flight.direction;
      const end = way > 0 ? 1 : 0;
      const limit = before && before.t !== end ? before.t - way * APART : end;
      const to = flight.t + (way * late) / flight.seconds;
      flight.t = way > 0 ? Math.max(flight.t, Math.min(limit, to)) : Math.min(flight.t, Math.max(limit, to));
    };
    order.forEach((flight, at) => flight.direction > 0 && step(flight, order[at - 1]));
    for (let at = order.length - 1; at >= 0; at -= 1) if (order[at]!.direction < 0) step(order[at]!, order[at + 1]);
    this.air = this.air.filter((flight) => flight.t !== (flight.direction > 0 ? 1 : 0));
    if (this.air.length > 0) return false;
    this.riffling = false;
    return true;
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

  /** What a tall screen frames of the book: a page, the edges of those under it, and a little of the cover. */
  private get pageBox(): number {
    return (this.body?.reach ?? READER_PAGE_WIDTH) - READER_BOARD_OVERHANG * 0.6 + PAGE_BEYOND;
  }

  /** Where the camera stands sideways to frame the face in view (0 for the whole spread). */
  private panTarget(): number {
    if (this.framingMode === 'spread') return 0;
    return ((this.faceInView % 2 === 0 ? -1 : 1) * this.pageBox) / 2;
  }

  /** Pans the camera to the face in view over `seconds`, on the page's own easing. */
  private startPan(seconds: number): void {
    const to = this.panTarget();
    this.pan = to === this.panX ? null : { from: this.panX, to, t: 0, seconds };
    this.placeButtons();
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
    // Up and down the long book: its contents button, the lines of its contents page, the page.
    if (this.volume && Math.abs(moveY) >= STEER_FIRE && Math.abs(moveY) > Math.abs(moveX)) {
      if (this.steerArmed) {
        const stops = [this.contentsButton, ...this.lines.buttons, this.nextButton];
        const now = stops.indexOf(this.focused() as HTMLButtonElement);
        const at = now < 0 ? stops.length - 1 : now;
        this.padFocus(stops[Math.min(stops.length - 1, Math.max(0, at + (moveY > 0 ? -1 : 1)))]!);
      }
      this.steerArmed = false;
      this.held = 0;
      return;
    }
    if (Math.max(Math.abs(moveX), Math.abs(moveY)) < STEER_REARM) {
      this.steerArmed = true;
      this.held = 0;
      return;
    }
    if (!this.steerArmed || Math.abs(moveX) < STEER_FIRE) return;
    this.push(moveX > 0 ? 1 : -1);
  }

  /** One push to the side: a page turned, and more if it is held there. */
  private push(way: 1 | -1): void {
    this.steerArmed = false;
    this.held = way;
    this.heldFor = 0;
    this.padFocus(way > 0 ? this.nextButton : this.prevButton);
    this.turnBy(way);
  }

  /**
   * A, Space or Enter (`Game.tick` and the interact router): presses the
   * button the controller last pointed at — the next page, unless she has
   * moved it — by a real click, so the tap flash comes with it.
   */
  pressFocused(): void {
    if (!this.open) return;
    const focused = this.focused() as HTMLButtonElement;
    const others = [this.prevButton, this.closeButton, ...(this.volume ? [this.contentsButton, ...this.lines.buttons] : [])];
    // On the back cover there is no page to go on to: what is left is to go.
    const target = others.includes(focused) ? focused : this.shutTo === 1 && !this.swing ? this.closeButton : this.nextButton;
    if (target.disabled) return;
    this.padFocus(target);
    target.click();
  }

  // ---------------------------------------------------------------- frame

  /** Real (unpaused) seconds — the park is frozen while this is open. */
  update(dt: number): void {
    if (!this.open) return;
    let settled = false;
    const quick = this.leavingNow ? dt * LEAVING_RATE : dt;
    const flew = this.air.length > 0;
    if (this.held !== 0 && this.shutTo === 0 && !this.swing) {
      this.heldFor += dt;
      while (this.heldFor >= HOLD_FIRST) {
        this.heldFor -= HOLD_EACH;
        this.turnBy(this.held);
      }
    }
    if (this.air.length > 0) {
      settled = this.fly(quick);
      // About to shut on them: where she has got to is noted first.
      if (settled && this.swing && !this.leavingNow) {
        if (this.volume) this.settleLong(this.moved && !this.jumped, this.moved);
        this.noteIfFinished();
        this.moved = false;
      }
    }
    const pan = this.pan;
    if (pan) {
      pan.t = Math.min(1, pan.t + quick / pan.seconds);
      this.panX = pan.from + (pan.to - pan.from) * smootherstep(pan.t);
      this.placeCamera();
      if (pan.t >= 1) {
        this.pan = null;
        settled = true;
      }
    }
    const swing = this.swing;
    // It shuts on pages that lie flat, with the ribbon down.
    if (swing && this.air.length === 0 && !this.pan && (swing.to === 0 || !this.ribbon || this.ribbon.settled)) {
      swing.t = Math.min(1, swing.t + dt / (swing.to === 0 ? OPEN_SECONDS : SHUT_SECONDS));
      this.shutAt = swing.from + (swing.to - swing.from) * smootherstep(swing.t);
      if (swing.t >= 1) {
        this.swing = null;
        settled = true;
        // A cover has come down: the one that was on top.
        if (swing.to === 0) this.body?.land(swing.from < 0 ? 'left' : 'right');
      }
    }
    if (flew || this.air.length > 0 || swing || !this.body?.still) {
      this.placeBook(dt);
      // The pages move a little under their buttons until it is at rest.
      if (!this.turning) this.placeButtons();
    }
    this.moveRibbon(dt);
    if (settled && !this.turning) {
      if (this.leavingNow) {
        this.close();
        return;
      }
      if (this.volume && this.shutTo === 0) this.settleLong(this.moved && !this.jumped, this.moved);
      this.moved = false;
      this.refreshButtons();
      this.goToLines();
      this.noteIfFinished();
      const wanted = this.wanted;
      const queued = this.queued;
      this.wanted = null;
      this.queued = 0;
      if (wanted) this.goToPage(wanted);
      else for (let press = 0; press < Math.abs(queued); press += 1) this.turnBy(queued > 0 ? 1 : -1);
    }
    this.showPointed(dt);
    // One face a frame, never more. A picture is a render and a readback, so
    // those wait until nothing is moving; the long book's pages are only words,
    // and are painted ahead of her as she goes. A turn paints the faces it
    // needs itself, if it must, before it starts.
    if (this.swing) return;
    if (this.flying.length > 0) this.paintFlying();
    else if (this.air.length === 0 || (this.volume && !this.riffling)) {
      const pending = this.nextToPaint();
      if (!this.covers.front) this.ensureCover('front');
      else if (pending >= 0) this.ensurePainted(pending);
      else if (this.air.length === 0) this.ensureCover('back');
    }
  }

  /** The unpainted face nearest the one she is on, those ahead before those behind; -1 for none. */
  private nextToPaint(): number {
    const far = (index: number): number => (index >= this.spreadIndex * 2 ? index - this.spreadIndex * 2 : (this.spreadIndex * 2 - index) * 2);
    return this.painted.reduce((best, face, index) => (face === null && (best < 0 || far(index) < far(best)) ? index : best), -1);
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
        ...pictureWarmSteps(this.renderer, readerLookFromPlayer(this.store.get()), this.models, this.pinned),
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
    if (this.own) return this.renderInPart(renderer);
    renderer.clearDepth();
    renderer.render(this.backdrop, this.camera);
    renderInked(renderer, this.scene, this.camera);
  }

  /**
   * With two players: over her own part of the canvas and nothing else, with
   * the ink kept as her picture's is, whether or not the screen is in halves
   * at this moment. Asked once every picture has been drawn, with the whole
   * canvas to draw on, which is how it is left.
   */
  private renderInPart(renderer: WebGLRenderer): void {
    const { x, y, width, height } = this.part;
    if (width < 1 || height < 1) return;
    renderer.getSize(_canvas);
    const view = drawing.view;
    drawing.view = this.own!.index;
    // From the canvas's bottom left, as the renderer counts.
    renderer.setViewport(x, _canvas.y - y - height, width, height);
    renderer.setScissor(x, _canvas.y - y - height, width, height);
    renderer.setScissorTest(true);
    try {
      renderer.clearDepth();
      renderer.render(this.backdrop, this.camera);
      renderInked(renderer, this.scene, this.camera);
    } finally {
      drawing.view = view;
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, _canvas.x, _canvas.y);
    }
  }

  dispose(): void {
    this.close();
    this.root.removeEventListener('pointerdown', this.onPointerDown);
    this.root.removeEventListener('pointerup', this.onPointerUp);
    this.root.removeEventListener('pointercancel', this.onPointerCancel);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('resize', this.onResize);
    this.watch?.disconnect();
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
      if (this.leavingNow) this.leave();
      else action();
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
    for (const each of [this.prevButton, this.nextButton, this.closeButton, this.contentsButton]) {
      if (each === button) each.dataset.padFocus = 'true';
      else delete each.dataset.padFocus;
    }
    if (this.hasFocus) {
      button?.focus({ preventScroll: true });
      return;
    }
    // No focus of the browser's to say which line of the contents she is on.
    const was = this.pointed;
    this.pointed = button;
    if (button?.classList.contains('book-line')) {
      const { chapter } = button.dataset;
      this.chooseLine(chapter === 'bookmark' ? chapter : Number(chapter));
    } else if (was?.classList.contains('book-line')) this.chooseLine(null);
  }

  /** See {@link toLines}. */
  private goToLines(): void {
    if (!this.toLines || this.turning || this.wanted) return;
    this.toLines = false;
    if (this.lines.buttons[0]) this.padFocus(this.lines.buttons[0]);
  }

  /** The page button keys or a controller are on, or null: a finger or a mouse needs no telling. */
  private pointedButton(): HTMLButtonElement | null {
    if (this.byPointer) return null;
    const button = [this.nextButton, this.prevButton].find((each) => each === this.focused());
    return button && !button.disabled && (button.dataset.padFocus || (this.hasFocus && button.matches(':focus-visible'))) ? button : null;
  }

  /** The leaf a press of `button` would turn, or -1 where it only moves across to the facing page. */
  private pointedLeaf(button: HTMLButtonElement): number {
    const forward = button === this.nextButton;
    if (this.shutTo !== 0 || (this.framingMode === 'page' && (this.faceInView % 2 === 1) !== forward)) return -1;
    const leaf = forward ? this.spreadIndex : this.spreadIndex - 1;
    return this.leaves[leaf] ? leaf : -1;
  }

  /**
   * What a press would do, for keys and a controller: the corner of the page it
   * would turn comes up, or the cover it would open; with neither, the round arrow is ringed.
   */
  private showPointed(dt: number): void {
    const { lift } = this;
    const button = this.turning ? null : this.pointedButton();
    const opens = button !== null && button === (this.shutTo === -1 ? this.nextButton : this.shutTo === 1 ? this.prevButton : null);
    const up = opens ? 1 : 0;
    if (this.ajar !== up && !this.swing) {
      this.ajar = up > this.ajar ? Math.min(1, this.ajar + dt / LIFT_SECONDS) : Math.max(0, this.ajar - dt / LIFT_SECONDS);
      this.placeBook(dt);
    }
    const leaf = button ? this.pointedLeaf(button) : -1;
    for (const each of [this.prevButton, this.nextButton]) {
      const arrow = each.firstElementChild as HTMLElement;
      if (each === button && leaf < 0 && !opens) arrow.dataset.padFocus = 'true';
      else delete arrow.dataset.padFocus;
    }
    if (lift.amount === 0) lift.leaf = leaf;
    const to = leaf >= 0 && lift.leaf === leaf ? 1 : 0;
    if (lift.amount === to) return;
    const step = dt / LIFT_SECONDS;
    lift.amount = to > lift.amount ? Math.min(to, lift.amount + step) : Math.max(to, lift.amount - step);
    // A turning leaf is placed by its turn.
    if (this.air.length === 0) this.placeLeaf(lift.leaf);
  }

  /**
   * Page Up and Page Down, and each press of a movement key: those reach
   * {@link steer} through `InputSystem` too, but only once a frame, and quick
   * presses fall between two. So a press is a push here at once, and `steer`,
   * finding it made already, sees only how long the key is held. Escape is
   * `Game.tick`'s.
   */
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    this.byPointer = false;
    if (!this.open || event.metaKey || event.ctrlKey || event.altKey) return;
    const push = PUSH_KEYS[event.code];
    if (push) {
      if (!event.repeat) this.push(push);
      return;
    }
    const page = event.code === 'PageDown' || event.code === 'PageUp';
    if (!page && !(event.code === 'Enter' && event.repeat)) return;
    event.preventDefault();
    // Held down, a key repeats faster than a page can be turned; Enter, once is enough.
    if (!page || (event.repeat && event.timeStamp - this.keyAt < HOLD_EACH * 1000)) return;
    this.keyAt = event.timeStamp;
    this.turnBy(event.code === 'PageDown' ? 1 : -1);
  };

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (!this.open) return;
    // A finger or a mouse has taken over: nothing is pointed at.
    this.padFocus(null);
    this.byPointer = true;
    this.swiped = false;
    this.press = (event.target as Element | null)?.closest('.book-close, .book-contents-open')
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

  /** Builds the covers and their paper, the two fixed pages and a leaf for every page that turns. */
  private build(book: LibraryBook): void {
    this.body = new BookBody(PALETTE[book.cover], this.volume ? LONG_BOOK_SHEETS : this.faces.length / 2, this.grid.height);
    this.bookRoot.add(this.body.root);
    // The highest a page ever lies is where the lens is set to; everything else is behind it.
    this.bookRoot.position.z = -this.body.heightOf(1);
    this.leftBase = this.flatPage(-1);
    this.rightBase = this.flatPage(1);
    this.body.left.add(this.leftBase);
    this.body.right.add(this.rightBase);
    this.fitLeaves();
    if (this.volume) {
      // A page's own material, coloured, so it needs no shader of its own.
      this.ribbon = new Ribbon(pageMaterial(), this.grid.height);
      this.bookRoot.add(this.ribbon.mesh);
    }
  }

  /** How tall the open book's pages are, canvas pixels. */
  private get canvasHeight(): number {
    return Math.round((this.grid.height / READER_PAGE_WIDTH) * PAGE_CANVAS_WIDTH);
  }

  /** Makes the open book's pages `tall` canvas pixels tall: covers, paper, ribbon and all are made again. */
  private setPageHeight(tall: number): void {
    const height = (tall / PAGE_CANVAS_WIDTH) * READER_PAGE_WIDTH;
    this.bookRoot.position.y = -height / 2;
    if (height === this.grid.height) return;
    this.grid = { ...LEAF_GRID, height };
    if (!this.body || !this.book) return;
    this.air = [];
    this.dropPainted();
    this.takeApart();
    this.build(this.book);
    this.placeBook('rest');
  }

  /** One leaf between every two spreads there are. */
  private fitLeaves(): void {
    const leafCount = Math.max(0, this.faces.length / 2 - 1);
    while (this.leaves.length > leafCount) this.dropLeaf(this.leaves.pop()!);
    for (let index = this.leaves.length; index < leafCount; index += 1) {
      const geometry = new PlaneGeometry(READER_PAGE_WIDTH, this.grid.height, LEAF_GRID.columns, LEAF_GRID.rows);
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
    }
  }

  /** A fixed page, the first of the book or the last: −1 the left, +1 the right. */
  private flatPage(side: -1 | 1): Mesh {
    const mesh = new Mesh(new PlaneGeometry(READER_PAGE_WIDTH, this.grid.height, LEAF_GRID.columns, 1), pageMaterial());
    mesh.position.set((side * READER_PAGE_WIDTH) / 2, this.grid.height / 2, 0);
    mesh.name = side < 0 ? 'reader.page.left' : 'reader.page.right';
    return mesh;
  }

  /** Lays a fixed page on its board, bending into the spine as every page does. */
  private layFlat(mesh: Mesh | null, side: -1 | 1, share: number): void {
    if (!mesh || !this.body) return;
    const rest = this.body.rest(side, this.body.heightOf(share));
    const cos = Math.cos(rest.slope ?? 0);
    const position = mesh.geometry.getAttribute('position');
    for (let i = 0; i < position.count; i += 1) {
      // Its own columns run from its left edge: from the spine, on the right.
      const across = (i % (LEAF_GRID.columns + 1)) / LEAF_GRID.columns;
      const x = (side > 0 ? across : 1 - across) * READER_PAGE_WIDTH * cos;
      position.setXYZ(i, side * (x - READER_PAGE_WIDTH / 2), position.getY(i), restAt(rest, x));
    }
    position.needsUpdate = true;
  }

  /** Writes leaf `index`'s shape, wherever it is in its turn. */
  private placeLeaf(index: number): void {
    const leaf = this.leaves[index];
    const { body } = this;
    if (!leaf || !body) return;
    const [from, to] = this.leafAt[index] ?? [0, 1];
    const leaves = Math.max(1, this.wholeBook - 1);
    const t = this.air.find((flight) => flight.from === from)?.t ?? (index < this.spreadIndex ? 1 : 0);
    writeLeaf(t, this.grid, body.rest(1, body.heightOf((leaves - from) / leaves)), body.rest(-1, body.heightOf(to / leaves)), leaf.positions, index === this.lift.leaf ? smootherstep(this.lift.amount) : 0);
    leaf.geometry.getAttribute('position').needsUpdate = true;
    leaf.geometry.computeVertexNormals();
    leaf.geometry.computeBoundingSphere();
  }

  /** How high the paper under each open page is: a leaf in the air is on neither side. */
  private restingHeights(): { left: number; right: number } {
    const leaves = Math.max(1, this.wholeBook - 1);
    const here = this.spreadsAt[this.spreadIndex] ?? 0;
    let [left, right] = [here, leaves - here];
    for (const { from, to, t } of this.air) {
      if (from < here) left -= to - from;
      else right -= to - from;
      left += (to - from) * smootherstep((t - 1 + TAKEN_UP) / TAKEN_UP);
      right += (to - from) * smootherstep((TAKEN_UP - t) / TAKEN_UP);
    }
    const body = this.body!;
    return { left: body.heightOf(left / leaves), right: body.heightOf(right / leaves) };
  }

  /**
   * Puts the whole book where it is: the paper's weight on each side, how the
   * covers and the spine give under it in `dt` seconds (or once they are at
   * rest), and every page as it lies on them.
   */
  private placeBook(dt: number | 'rest'): void {
    const { body } = this;
    if (!body) return;
    const { left, right } = this.restingHeights();
    body.bed(left, right, dt);
    const leaves = Math.max(1, this.wholeBook - 1);
    body.swing(this.shutAt - Math.sign(this.shutAt) * AJAR * smootherstep(this.ajar));
    this.leaves.forEach((leaf, index) => {
      const half = index < this.spreadIndex ? body.left : body.right;
      if (leaf.front.parent !== half) half.add(leaf.front, leaf.back);
      this.placeLeaf(index);
    });
    this.layFlat(this.leftBase, -1, (this.spreadsAt[0] ?? 0) / leaves);
    this.layFlat(this.rightBase, 1, (leaves - (this.spreadsAt.at(-1) ?? 0)) / leaves);
    this.bookRoot.rotation.y = -this.shutAt * SHUT_YAW;
    this.placeCamera();
  }

  /** The side of the page her ribbon lies on when it is down: the one she is on. */
  private ribbonSide(): -1 | 1 {
    if (this.framingMode === 'page') return this.faceInView % 2 === 0 ? -1 : 1;
    const { left } = this.visibleFaces();
    return this.faces[left]?.long?.kind === 'story' ? -1 : 1;
  }

  private moveRibbon(dt: number): void {
    const { ribbon, body } = this;
    if (!ribbon || !body) return;
    const side = this.ribbonSide();
    const { left, right } = this.restingHeights();
    const rests = [body.rest(-1, left), body.rest(1, right)] as const;
    ribbon.update(dt, side, (x) => restAt(rests[x < 0 ? 0 : 1], x), Math.max(rests[0].z, rests[1].z));
    // Down, it goes with the cover its page lies on; up, it is over the whole book.
    const on = ribbon.raised > 0 ? body.root : side < 0 ? body.left : body.right;
    if (ribbon.mesh.parent !== on) on.add(ribbon.mesh);
  }

  /** Paints a cover if it has not been, or if the screen now needs a bigger title. */
  private ensureCover(which: 'front' | 'back'): void {
    const { book, body, look } = this;
    const floor = this.minFontPx * COVER_SMALLER;
    if (!book || !body || !look || this.covers[which]?.floor === floor) return;
    this.covers[which]?.texture.dispose();
    const painted = paintCover({
      book,
      which,
      aspect: body.coverAspect,
      minFontPx: floor,
      picture: () => this.artist.coverPicture(book, look).canvas,
      drawing: (file) => this.drawings.get(file),
    });
    body.print(which, painted.texture);
    this.covers[which] = painted;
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
      ? this.artist.paintLong(this.faces[index]!, long, this.contentsMarks(), (file) => this.drawings.get(file))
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
      // Its old canvas goes, unless it is everyone's bare paper or, in a riffle, another page's standing in for it.
      const old = material.map;
      if (old && old !== painted.texture && !isShared(old) && !this.painted.some((each, at) => at !== index && each?.texture === old)) old.dispose();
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
    const view = this.viewBox();
    const width = Math.max(1, view.width || window.innerWidth);
    const height = Math.max(1, view.height || window.innerHeight);
    if (this.own) {
      const canvas = this.canvas.getBoundingClientRect();
      this.part.x = view.left - canvas.left;
      this.part.y = view.top - canvas.top;
      this.part.width = view.width;
      this.part.height = view.height;
    }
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
    const arrows = uiUnitPx() * ARROW_BAND_UNITS;
    // The long book is stood off a little more: its ribbon lies over the top.
    // Its pages grow taller into whatever height the screen has left.
    const around = READER_BOARD_OVERHANG * 2 + (this.volume ? RIBBON_ROOM : 0);
    if (this.volume) {
      const spare = (framing === 'page' ? ((height - 2 * band) * this.pageBox) / (width * PAGE_SHARE) : (height * TALL_SHARE * 2 * this.body!.reach) / (width - 2 * arrows)) - around;
      const tall = Math.floor(((spare / READER_PAGE_WIDTH) * PAGE_CANVAS_WIDTH) / 16) * 16;
      this.setPageHeight(Math.min(TALLEST_PAGE, Math.max(PAGE_CANVAS_HEIGHT, tall)));
    }
    const boxHeight = this.grid.height + around;
    const aspect = (framing === 'page' ? this.pageBox : this.body!.reach * 2) / boxHeight;
    const tallBand = Math.min(height - 2 * band, (width * (framing === 'page' ? PAGE_SHARE : 0.96)) / aspect);
    const wideBand = Math.min(height * TALL_SHARE, (width - 2 * arrows) / aspect);
    // One page at a time always keeps the band below it clear: the arrows live there.
    const bookPx = Math.max(80, framing === 'page' ? tallBand : Math.max(tallBand, wideBand));
    const tanHalf = Math.tan(((READER_FOV * Math.PI) / 180) / 2);
    const distance = (boxHeight * height) / (2 * bookPx * tanHalf);
    this.cameraDistance = distance;
    // Never past a metre: the vignette hangs one metre in front of the lens.
    this.camera.near = Math.min(0.5, Math.max(0.01, distance * 0.2));
    this.camera.far = distance * 4;
    this.camera.updateProjectionMatrix();
    // The vignette is stretched past the edges of the frustum with room to spare.
    this.vignette.scale.set(tanHalf * this.camera.aspect * 1.2, tanHalf * 1.2, 1);
    // Measured lying open, however it is now.
    const at = this.shutAt;
    this.shutAt = 0;
    this.placeBook(0);
    this.scene.updateMatrixWorld(true);

    // The TEXT rule's floor at this layout, in page-canvas pixels.
    const pageScreen = this.pageScreenHeight();
    const floor = Math.ceil((minTextPx() * this.canvasHeight) / Math.max(1, pageScreen)) + 1;
    this.shutAt = at;
    this.placeBook(0);
    this.scene.updateMatrixWorld(true);
    this.placeButtons();
    // A chapter book whose paragraphs do not fit this screen at that floor
    // asks to be turned upright instead (see the class doc).
    const fits = this.book && !this.volume ? chapterBookFits(this.book, floor) : true;
    if (fits !== this.fits) {
      this.fits = fits;
      if (this.open) this.refreshButtons();
    }
    if (this.volume) {
      // The same words, on pages laid out for this screen.
      const again = this.volume.setFloor(floor, this.canvasHeight);
      this.minFontPx = floor;
      if (again || this.faces.length === 0) this.dropPainted();
      const was = this.longPage;
      if (was) this.goTo(null, again ? this.volume.same(was) : was);
      else this.goTo(this.bookmark.at);
      this.ensureCover('front');
    } else if (floor !== this.minFontPx) {
      this.minFontPx = floor;
      if (this.shutTo !== 0) this.ensureCover(this.shutTo < 0 ? 'front' : 'back');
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
   * the vignette one metre in front of the lens and square on to it. A shut
   * book lies all on one side of its spine, so it goes over to that as it shuts;
   * and the room the long book's ribbon needs goes from over it to under it.
   */
  private placeCamera(): void {
    const shut = Math.abs(this.shutAt);
    const { boardW, paper } = this.body ?? { boardW: 0, paper: 0 };
    // Turned to show its spine, a thick book's upper cover comes over with it.
    const x = this.panX * (1 - shut) - Math.sign(this.shutAt) * shut * (boardW / 2 + paper * Math.sin(SHUT_YAW) * 0.6);
    const y = this.volume ? RIBBON_ROOM * (0.5 - shut) : 0;
    this.camera.position.set(x, y, this.cameraDistance);
    this.camera.lookAt(x, y, 0);
    this.camera.updateMatrixWorld(true);
    this.vignette.position.set(x, y, this.cameraDistance - 1);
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
   * on the boards, the farthest from the lens any page ever lies (on a stack of
   * the others, it is nearer), so the smallest any page is ever drawn. A floor taken from it
   * therefore holds for every face of the book, whichever leaf it is on.
   */
  private pageScreenHeight(): number {
    let shortest = Infinity;
    for (const side of [-1, 1] as const) {
      const x = (side * READER_PAGE_WIDTH) / 2;
      const top = this.toScreen(new Vector3(x, this.grid.height, 0));
      const bottom = this.toScreen(new Vector3(x, 0, 0));
      shortest = Math.min(shortest, Math.abs(bottom.y - top.y)); // flat-ok: CSS pixels on screen, not metres
    }
    return Number.isFinite(shortest) ? shortest : this.viewBox().height;
  }

  /** A book-space point, in CSS pixels from the top left of the window (client coordinates). */
  private toScreen(point: Vector3): { x: number; y: number } {
    const view = this.viewBox();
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
    const view = this.viewBox();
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
    // On its way from one to the other the buttons wait where they were.
    if (this.swing) return;
    this.lines.show(this.linesOnShow());
    const cover = this.shutTo === 0 ? null : (this.body?.board(this.shutTo < 0 ? 'front' : 'back') ?? null);
    if (this.framingMode === 'page') {
      // Where the page is going to be: a second press finds its button though the first has not finished.
      const { panX } = this;
      this.panX = this.panTarget();
      this.placeCamera();
      const base = this.faceInView % 2 === 0 ? this.leftBase : this.rightBase;
      this.placePageButtons(cover ?? (this.air.length > 0 ? base : this.faceMesh(this.faceInView)));
      this.panX = panX;
      this.placeCamera();
      return;
    }
    // A spread's stay where they are while its pages turn.
    if (this.air.length > 0) return;
    if (cover && this.shutTo < 0) {
      this.placeButton(this.nextButton, 1, cover);
      return;
    }
    if (cover) {
      // The back cover is pressed to go; the arrow back in stands beside it.
      const rect = this.screenRect(cover);
      const origin = this.root.getBoundingClientRect();
      this.setBox(this.nextButton, rect, origin);
      const bubble = (this.prevButton.firstElementChild as HTMLElement | null)?.offsetWidth ?? 0;
      const right = rect.left - uiUnitPx() * 0.6;
      this.setBox(this.prevButton, { left: right - bubble, right, top: rect.bottom - bubble * 1.2, bottom: rect.bottom - bubble * 0.2 }, origin);
      this.prevButton.style.setProperty('--book-arrow-overhang', '0px');
      this.prevButton.style.setProperty('--book-arrow-lift', '0px');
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
  private placePageButtons(page: Mesh | null): void {
    if (!page) return;
    const rect = this.screenRect(page);
    const origin = this.root.getBoundingClientRect();
    this.setBox(this.nextButton, rect, origin);
    // The other arrow is not drawn on the back cover.
    const bubble = (this.prevButton.firstElementChild as HTMLElement | null)?.offsetWidth ?? 0;
    const gap = uiUnitPx() * 0.3;
    this.nextButton.style.setProperty('--book-arrow-overhang', `${-gap}px`);
    // Under the cover, or the page's own edge where that hangs lower.
    const under = Math.max(rect.bottom, this.coverRect(this.shutTo > 0 || (this.shutTo === 0 && this.faceInView % 2 === 0) ? -1 : 1).bottom);
    const back = { left: rect.left + gap, top: under + gap, right: rect.left + gap + bubble, bottom: under + gap + bubble };
    // flat-ok: CSS pixels on screen, not metres
    this.nextButton.style.setProperty('--book-arrow-lift', `${rect.bottom - under - (bubble + gap)}px`);
    this.setBox(this.prevButton, back, origin);
    this.prevButton.style.setProperty('--book-arrow-overhang', '0px');
    this.prevButton.style.setProperty('--book-arrow-lift', '0px');
  }

  /** Where the cover on one side is on the screen, or the shut book. */
  private coverRect(side: -1 | 1): { left: number; top: number; right: number; bottom: number } {
    const which = this.shutTo !== 0 ? (this.shutTo < 0 ? 'front' : 'back') : side < 0 ? 'front' : 'back';
    return this.screenRect(this.body!.board(which));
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
    const cover = this.coverRect(side);
    this.setBox(button, rect, origin);
    button.style.removeProperty('--book-arrow-lift');
    // The round "tap here" arrow stands off the outer edge of the cover, clear of the
    // book and of the corner that lifts, unless the book runs to the edge of
    // the screen. Then it comes in just far enough to be whole. Its size is
    // read off the arrow itself, so the stylesheet stays its one owner.
    const arrow = button.firstElementChild as HTMLElement | null;
    const bubble = arrow?.offsetWidth ?? 0;
    const room = side > 0 ? origin.right - rect.right : rect.left - origin.left;
    const beyond = side > 0 ? cover.right - rect.right : rect.left - cover.left;
    const overhang = Math.min(beyond + bubble * 1.08, room - uiUnitPx() * 0.25);
    button.style.setProperty('--book-arrow-overhang', `${overhang}px`);
  }

  /** Hides a page button with nothing to turn to. */
  private refreshButtons(): void {
    // Every book goes on to its covers: only there is nothing further that way.
    const { cover } = this;
    const atStart = cover === 'front' || (cover === null && !this.fits);
    const atEnd = cover === 'back';
    const stuck = cover === null && !this.fits;
    this.root.dataset.cover = cover ?? 'open';
    this.root.dataset.fits = stuck ? 'false' : 'true';
    this.nextButton.setAttribute('aria-label', cover === 'front' ? 'Open the book' : atEnd ? 'Close the book' : 'Next page');
    this.prevButton.dataset.show = atStart ? 'false' : 'true';
    this.nextButton.dataset.show = stuck ? 'false' : 'true';
    // A button about to be disabled under keyboard focus would drop the focus
    // on the floor; hand it to whatever is still useful — the other page, or
    // at the very end, the ✕ that is the only thing left to press.
    // The controller's ring goes with it.
    const focused = this.focused();
    // Not while it is still shutting: the presses that turned the last pages are not one to go.
    if (((atEnd && !this.swing) || stuck) && focused === this.nextButton) {
      if (this.nextButton.dataset.padFocus) this.padFocus(this.closeButton);
      else this.focusOn(this.closeButton);
    }
    if (atStart && focused === this.prevButton) {
      if (this.prevButton.dataset.padFocus) this.padFocus(this.nextButton);
      else this.focusOn(this.nextButton);
    }
    this.prevButton.disabled = atStart;
    this.nextButton.disabled = stuck;
    this.settleIfIdle();
    // After the leaves are where the spread says: the page now showing on each
    // side may be a different leaf, a sheet higher or lower than the last.
    this.placeButtons();
  }

  /** With no turn running, every leaf is put exactly where the spread says. */
  private settleIfIdle(): void {
    if (this.air.length === 0) this.placeBook(0);
  }

  private dropLeaf(leaf: Leaf): void {
    leaf.front.removeFromParent();
    leaf.back.removeFromParent();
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
    if (!this.volume) return;
    this.hangRound(Math.floor(page.index / 2));
    this.longPage = page;
    this.faceInView = this.readableFrom(this.spreadIndex * 2 + (page.index % 2));
  }

  /** The window goes along with her, every leaf in the air still in it. */
  private moveWindow(): void {
    if (!this.volume) return;
    const side = this.faceInView % 2;
    this.hangRound(this.spreadsAt[this.spreadIndex]!);
    this.faceInView = this.spreadIndex * 2 + side;
  }

  private hangRound(here: number): void {
    const volume = this.volume!;
    const first = Math.max(0, Math.min(here - LONG_BEHIND, ...this.air.map((flight) => flight.from)));
    const last = Math.min(volume.spreads - 1, Math.max(here + LONG_AHEAD, ...this.air.map((flight) => flight.to)));
    const same = this.spreadsAt.length === last - first + 1 && this.spreadsAt[0] === first && this.spreadsAt.at(-1) === last && this.faces[0]?.long === volume.pages[first * 2];
    if (!same) this.hangPages(volume.pages.slice(first * 2, last * 2 + 2), Array.from({ length: last - first + 1 }, (_, i) => first + i));
    this.spreadIndex = here - first;
  }

  /** Hangs exactly `pages`, keeping what is painted of them: which of the book's spreads they are. */
  private hangPages(pages: readonly LongPage[], spreads: number[]): void {
    const kept = new Map<LongPage, PaintedFace>();
    this.painted.forEach((painted, index) => {
      const long = this.faces[index]?.long;
      if (painted && long) kept.set(long, painted);
      const mesh = this.faceMesh(index);
      if (mesh) (mesh.material as MeshToonMaterial).map = paperPlaceholder();
    });
    // The leaves are other pages now.
    this.flying = [];
    this.lift.amount = 0;
    this.wholeBook = this.volume!.spreads;
    this.spreadsAt = spreads;
    this.leafAt = betweenSpreads(spreads);
    this.faces = pages.map((long): PageFace => ({ kind: long.blank ? 'blank' : 'story', page: -1, side: long.side, long }));
    this.fitLeaves();
    this.painted = pages.map((long) => kept.get(long) ?? null);
    this.paintedFloor = pages.map(() => this.minFontPx);
    this.painted.forEach((painted, index) => {
      if (!painted) return;
      kept.delete(this.faces[index]!.long!);
      this.showFace(index, painted);
    });
    for (const gone of kept.values()) gone.texture.dispose();
  }

  /**
   * Off to `page` from wherever she is: a shut book opens at it, and an open
   * one turns every page between as one.
   */
  private goToPage(page: LongPage): void {
    if (this.leavingNow) return;
    this.landRiffle();
    if (this.air.length > 0) {
      this.air = [];
      this.moveWindow();
      this.placeBook(0);
    }
    if (this.swing) {
      this.wanted = page;
      return;
    }
    this.pan = null;
    if (this.shutTo !== 0) {
      this.hang(page);
      this.placeBook('rest');
      this.panX = this.panTarget();
      this.startSwing(0);
      return;
    }
    this.turnTo(page);
  }

  private turnTo(page: LongPage): void {
    const volume = this.volume!;
    const here = this.spreadsAt[this.spreadIndex]!;
    const there = Math.floor(page.index / 2);
    const side = page.index % 2;
    if (here === there) {
      this.faceInView = this.spreadIndex * 2 + side;
      this.startPan(PAN_SECONDS);
    } else if (Math.abs(here - there) === 1) {
      this.startLeaf(there > here ? 1 : -1, true);
      this.faceInView = this.spreadIndex * 2 + side;
      this.startPan(TURN_SECONDS);
    } else {
      const forward = there > here;
      const [low, high] = forward ? [here, there] : [there, here];
      const count = riffle(high - low);
      const spreads = Array.from({ length: count + 1 }, (_, at) => Math.round(low + ((high - low) * at) / count));
      this.hangPages(spreads.flatMap((each) => [volume.pages[each * 2]!, volume.pages[each * 2 + 1]!]), spreads);
      this.spreadIndex = forward ? count : 0;
      for (const face of [0, 1, count * 2, count * 2 + 1]) this.ensurePainted(face);
      const end = forward ? count * 2 : 0;
      this.flying = Array.from({ length: Math.min(FLYING_FACES, count * 2 - 2) }, (_, at) => (forward ? 2 + at : count * 2 - 1 - at));
      const seconds = count === 1 ? TURN_SECONDS : Math.min(RIFFLE_SECONDS, RIFFLE_EACH + count * 0.07);
      const apart = (seconds - RIFFLE_EACH) / Math.max(1, count - 1);
      this.air = this.leafAt.map(([from, to], leaf): Flight => ({ from, to, t: forward ? 0 : 1, direction: forward ? 1 : -1, seconds: RIFFLE_EACH, wait: apart * (forward ? leaf : count - 1 - leaf), jump: true }));
      this.riffling = true;
      this.jumped = true;
      this.moved = true;
      this.placeBook(0);
      this.faceInView = end + side;
      this.startPan(seconds);
      if (this.ribbon) this.ribbon.up = true;
    }
    this.refreshButtons();
  }

  // ------------------------------------------------- the contents page

  /** The faces of the contents on show, and which side each is on. */
  private linesOnShow(): LineOnShow[] {
    if (!this.volume || this.shutTo !== 0 || this.turning) return [];
    const origin = this.root.getBoundingClientRect();
    const marks = this.contentsMarks();
    return this.facesInView().flatMap(({ long }) =>
      (long?.rows ?? []).flatMap((row): LineOnShow[] => {
        const number = row.chapter === 'bookmark' ? marks.bookmark : row.number;
        if (number === null) return [];
        const left = long!.side === 'left';
        const heights = this.restingHeights();
        const rest = this.body!.rest(left ? -1 : 1, left ? heights.left : heights.right);
        const at = (across: number, y: number): { x: number; y: number } => {
          const x = (across / PAGE_CANVAS_WIDTH - (left ? 1 : 0)) * READER_PAGE_WIDTH;
          return this.toScreen(new Vector3(x, (1 - y / long!.height) * this.grid.height, restAt(rest, x)));
        };
        const [near, far] = [long!.margins.left / 2, PAGE_CANVAS_WIDTH - long!.margins.right / 2];
        const corners = [at(near, row.y), at(far, row.y), at(near, row.y + row.h), at(far, row.y + row.h)] as const;
        // The line runs a little uphill or down on a sloping page: as tall as the row, and level with its middle.
        const top = (corners[0].y + corners[1].y) / 2;
        const bottom = (corners[2].y + corners[3].y) / 2;
        const from = Math.min(corners[0].x, corners[2].x);
        const to = Math.max(corners[1].x, corners[3].x);
        return [{ row, number, left: from - origin.left, top: top - origin.top, width: to - from, height: bottom - top }]; // flat-ok: CSS pixels on screen, not metres
      }),
    );
  }

  private contentsMarks(): ContentsMarks {
    const { back } = this.bookmark;
    return { chosen: this.chosen, done: this.bookmark.done, bookmark: back && this.volume ? this.volume.pageAt(back).number : null };
  }

  /** Marks the line a press would take, on the page itself. */
  private chooseLine(line: ContentsRow['chapter'] | null): void {
    if (this.chosen === line) return;
    this.chosen = line;
    if (!this.turning) this.repaintContents();
  }

  private repaintContents(): void {
    const { left, right } = this.visibleFaces();
    for (const index of [left, right]) {
      if (!this.faces[index]?.long?.rows.length || !this.painted[index]) continue;
      this.painted[index] = null;
      this.ensurePainted(index);
    }
  }

  private pressLine(line: ContentsRow['chapter']): void {
    const { volume } = this;
    if (this.swiped) {
      this.swiped = false;
      return;
    }
    if (!volume || this.turning) return;
    let to: LongPlace | null = null;
    if (line === 'bookmark') to = this.bookmark.goBack();
    else {
      this.bookmark.lookAt();
      to = { chapter: line, paragraph: 0, word: 0 };
    }
    if (to) this.goToPage(volume.pageAt(to));
    this.focusOn(this.nextButton);
  }

  /** Straight to `place` (the title page for none), with no page turned. `page`: exactly that one, if it is still laid out. */
  private goTo(place: LongPlace | null, page: LongPage | null = null): void {
    const volume = this.volume;
    if (!volume) return;
    this.air = [];
    this.pan = null;
    this.queued = 0;
    this.wanted = null;
    this.hang(page ?? (place ? volume.pageAt(place) : volume.first('title')));
    this.panX = this.panTarget();
    this.placeCamera();
    this.scene.updateMatrixWorld(true);
    const { left, right } = this.visibleFaces();
    this.ensurePainted(left);
    this.ensurePainted(right);
    if (this.shutTo === 0) this.settleLong(false, false);
    this.refreshButtons();
  }

  /** The faces she can read now. */
  private facesInView(): PageFace[] {
    const { left, right } = this.visibleFaces();
    const seen = this.framingMode === 'page' ? [this.faceInView] : [left, right];
    return seen.flatMap((index) => this.faces[index] ?? []);
  }

  /**
   * She is on another page: the window moves along with her if a page has
   * `turned`, her place with her if she is `reading` on, and a chapter's end is
   * noted.
   */
  private settleLong(reading: boolean, turned: boolean): void {
    const seen = this.facesInView().flatMap((face) => (face.long && !face.long.blank ? [face.long] : []));
    const page = seen[0] ?? this.faces[this.spreadIndex * 2]?.long;
    if (!page) return;
    if (turned) this.hang(page);
    const from = seen.find((each) => each.from)?.from;
    if (from && (reading || !this.bookmark.at)) this.bookmark.turnedTo(from);
    for (const each of seen) if (each.endsChapter) this.passed.add(each.chapter!);
    for (const chapter of this.passed) this.bookmark.finish(chapter);
    this.passed.clear();
    if (this.bookmark.allDone && !this.finishedThisOpening && this.book) {
      this.finishedThisOpening = true;
      this.onFinished(this.book);
    }
    this.repaintContents();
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
    for (const which of ['front', 'back'] as const) {
      const painted = this.covers[which];
      if (!painted) continue;
      this.covers[which] = { ...painted, floor: -1 };
      this.ensureCover(which);
    }
    this.faces.forEach((face, index) => {
      if (!this.painted[index] || !face.long?.drawings.some((each) => each.file === file)) return;
      this.painted[index] = null;
      const { left, right } = this.visibleFaces();
      if (index === left || index === right) this.ensurePainted(index);
    });
  }

  /** Throws away everything built for the open book. The picture cache is `close`'s to drop. */
  private teardown(): void {
    for (const face of this.painted) face?.texture.dispose();
    this.painted = [];
    this.paintedFloor = [];
    this.takeApart();
    this.lines.show([]);
    this.volume = null;
    this.longPage = null;
    this.book = null;
    this.faces = [];
    this.air = [];
    this.pan = null;
    this.swing = null;
    this.queued = 0;
    this.lift.amount = 0;
  }

  /** The covers, the paper, the pages and the ribbon, off the GPU. */
  private takeApart(): void {
    for (const leaf of this.leaves) this.dropLeaf(leaf);
    this.leaves = [];
    this.ribbon?.dispose();
    this.ribbon = null;
    for (const which of ['front', 'back'] as const) {
      this.covers[which]?.texture.dispose();
      this.covers[which] = null;
    }
    for (const page of [this.leftBase, this.rightBase]) {
      if (!page) continue;
      page.removeFromParent();
      page.geometry.dispose();
      (page.material as MeshToonMaterial).dispose();
    }
    this.leftBase = null;
    this.rightBase = null;
    this.body?.dispose();
    this.body = null;
  }
}
