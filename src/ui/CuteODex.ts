import {
  FLOWER_COLOURS,
  FLOWER_ICON,
  SECRETS,
  SELFIES,
  gameStore,
  secretProgressLabel,
  type CharacterStore,
  type CuteCategory,
  type FlowerColour,
  type GameState,
} from '../state';
import { DEX_ITEMS } from '../world/building/shops/catalogue';
import { isTouchDevice } from '../core/device';
import { OverlayPause } from '../core/overlayPause';
import { dexKeyHtml, useKeyHtml } from './useKey';
import { ART } from '../art/style/artPalette';
import { saveFlags, type SaveFlags } from '../state/flags';
import { BOOKS, PICTURE_BOOKS, bookCollectionId } from '../world/library/books';
import { everyPictureBookRead } from '../world/library/readBooks';
import type { DexShelfView, ShelfCubbySpec, ShelfProbe, ShelfSectionSpec } from './DexShelfView';
import type { ShelfThing } from './dexShelfModels';
import { dexInUse, dexUses, dexWhere, type DexUse } from './dexUse';
import type { DexPrize, PrizeCopy, PrizeParadeItem } from './DexPrize';
import { note } from '../core/blackBox';
import type { DexReveal } from './DexReveal';
import { thingIcon, thingIconPicture } from './thingIcon';
import { playFound, playIntoBook } from './chime';
import { iconLabel } from './Hud';
import { CANVAS_ICON_PX, iconSvg, warmIcons, type IconName } from '../core/icons';

/**
 * The Cute-o-dex — the collection book, and the shelf her things live on.
 *
 * "Is recorded in the Cute-o-dex, a collection book showing what you've found
 * and what's still missing." Collecting only means something if you can see the
 * gaps, so this shows **every cute thing in the game**, not just the ones you
 * own: the found ones in full colour with their names, and the rest as dark
 * silhouettes labelled `???`.
 *
 * **It is a shelf** (Jim, 16 Dec 2026: *"a 3d display of every item you've
 * collected on a shelf with square spaces"*): one square cubby per thing, each
 * holding its real 3D model — the teddy in the cubby is the teddy that walks
 * behind her. A silhouette is the same model in one flat shadow colour, so the
 * shape is still a clue. **The whole shelf is one 3D scene** (`DexShelfView`,
 * 21 Dec 2026), wood, plates and all, scrolled and picked in 3D: this class
 * says what is on it and what choosing a space does, and the view draws it.
 *
 * **And it is where her things are used**, replacing the backpack in the menu:
 * *"this should allow use such as wearing the item, ie there is no separate
 * concept of having an item in backpack vs being in the c-o-d."* Choosing a
 * cubby rings it and fills the tray at the bottom with what it is, where it is,
 * and what she can do with it — "Wear it!", "Hold it", "Come along!" — asked of
 * `dexUse.ts`, the one owner of that question. Two steps, the house SELECTION
 * RULE: choose, then act, so nothing happens by mistake and a thing can simply
 * be looked at.
 *
 * A *subscriber*, like the rest of the HUD: it reads `gameStore` and never
 * reaches into a game system. Its menu pill is {@link CuteODex.pill}, which
 * `Hud.mountDexPill` puts where the backpack used to be.
 *
 * **And every find flies to it** (Jim, 31 Dec 2026: *"putting an item into
 * cute-o-dex holds up gameplay a bit too much ... just animates an icon onto the
 * cute-o-dex item without a modal, then later the player can go to it to see the
 * item"*). Every first collect the store announces (`gameStore.onCollect`), and
 * every repeat (`gameStore.onAgain`), is queued here; `Game` asks
 * {@link CuteODex.flightWaiting} each frame and {@link CuteODex.fly} sends the
 * next one's picture to the button, whose number counts it as it lands. Nothing
 * opens and nothing stops. The book opens at what is new and says "New!" over
 * it until she has looked (`CuteThing.fresh`).
 *
 * It also owns the moment the book fills up completely: `render` is where the
 * count is already being worked out, so it is also where "is that 100%?" is
 * asked, and where the one-time completion prize (`DexPrize.ts`) is set off.
 * The book's own ⭐ button asks for the same prize again on demand, for a
 * grown-up who missed it the first time.
 */

/** The parade of books the library prize marches across the screen. */
const BOOK_PARADE_ICONS = ['book', 'book', 'book', 'book'] as const;

/** What the Cute-o-dex needs from the book reader — `Game` hands it over. */
export interface DexBookReader {
  /** Opens a book at its title page. */
  open(bookId: string): boolean;
  isOpen(): boolean;
}

/** Section order, and what each one is called in the book. */
const SECTIONS: readonly { category: CuteCategory; title: string; glyph: IconName }[] = [
  { category: 'toy', title: 'Toys', glyph: 'teddy' },
  { category: 'pet', title: 'Little pets', glyph: 'paw' },
  { category: 'balloon', title: 'Balloons', glyph: 'balloon' },
  { category: 'candyfloss', title: 'Candy floss', glyph: 'candy' },
  { category: 'icecream', title: 'Ice creams', glyph: 'iceCream' },
  { category: 'snack', title: 'Snacks', glyph: 'chips' },
  { category: 'hat', title: 'Hats', glyph: 'hat' },
  { category: 'sticker', title: 'Stickers', glyph: 'sparkle' },
  // What came out of the eggs — `EGG_PRIZES` — and never the eggs themselves
  // (Jim, 20 Dec 2026: "Just the thing inside the egg"; see `DEX_ITEMS`).
  { category: 'egg', title: 'Surprise eggs', glyph: 'egg' },
  // Collected at the garden keychain stall, never bought — see
  // `world/building/shops/catalogue.ts`'s `keychainStall` entries. Rendered
  // from `DEX_ITEMS` exactly like every shop section above; only the flowers,
  // books and secrets below need their own reader (`sectionEntries`).
  { category: 'keychain', title: 'Keychains', glyph: 'key' },
  // Free finds from the meadow, not sold in any shop — read from
  // `FLOWER_COLOURS` rather than the shop catalogue, see `sectionEntries`.
  { category: 'flower', title: 'Flowers', glyph: 'flower' },
  // Every library book read to the end (#717), stood on the shelf in its own
  // cover colour — read from `world/library/books.ts`'s `BOOKS`.
  { category: 'book', title: 'Books', glyph: 'books' },
  // Things you *do* rather than things you own, so they come from `SECRETS`
  // rather than the shop catalogue, and their cubbies hold their emoji.
  // Photos of herself with things and in places, from `SELFIES`. No secret: each card is named from the start.
  { category: 'selfie', title: 'Selfies', glyph: 'photo' },
  { category: 'secret', title: 'Secrets', glyph: 'star' },
];

/** One thing the Cute-o-dex counts towards its 100%. */
export interface DexEntry {
  /** Its key in `GameState.collection`. */
  readonly id: string;
  readonly name: string;
  readonly category: CuteCategory;
}

/**
 * Every entry the 100% counts: one per space on the shelves, in shelf order —
 * the catalogue's `DEX_ITEMS`, the flowers, the library's books and the
 * secrets. The pill's tally and the celebration both count this list, and
 * `check:book-reader` drives it (every entry but one book found) to prove the
 * celebration waits for an open book to be closed.
 *
 * Read off the shelves ({@link SECTIONS} through {@link sectionThings}) rather
 * than built beside them, so the count and the spaces are one list: a thing
 * cannot be counted without a space to put it in, nor have a space that does
 * not count. They used to be two lists, kept in step by hand.
 */
export function dexEntries(): readonly DexEntry[] {
  return SECTIONS.flatMap(({ category }) =>
    sectionThings(category).map(({ id, name }) => ({ id, name, category })),
  );
}

/**
 * The back wall of each shelf, by section: the stage's pastels in turn, so the
 * shelves read as separate units the way a toy shop's do.
 */
const SHELF_WALLS: readonly number[] = [ART.stagePlinthA, ART.stagePlinthB, ART.stagePlinthC, ART.stagePlinthD];

/**
 * The keepsakes shelf (#718's library card). Not one of `SECTIONS`: there is
 * nothing to find on it and it does not count towards the 100% — it is only
 * shown once she has something to put on it, so nothing she owns is anywhere
 * but here.
 */
const KEEPSAKES = { title: 'Keepsakes', glyph: 'gift' } as const;

/** A thing's picture, up and into the book's button. */
const FLIGHT_MS = 1100;
/** Between one setting off and the next. */
const NEXT_FLIGHT_MS = 280;
/** Before looking again whether the button is on the screen. */
const LOOK_AGAIN_MS = 200;
/** The sparkles off the button as something new goes in, and how far they go, in the button's own widths. */
const SPARKS = 7;
const SPARK_REACH = 1.1;

/** Stick travel that counts as a push, and the travel back that re-arms it — `BookReader.steer`'s numbers. */
const STEER_FIRE = 0.6;
const STEER_REARM = 0.3;

/** One thing the shelf has a space for. */
interface ShelfEntry {
  /** The collection key — catalogue id, `flower.<colour>`, a book's `bookCollectionId`, a secret's id. */
  readonly id: string;
  readonly name: string;
  readonly thing: ShelfThing;
  readonly found: boolean;
  readonly named?: true;
}

/** One cubby on the shelf, in shelf order. */
interface Cubby {
  readonly entry: ShelfEntry;
}

/** Whose Cute-o-dex: a second child's own. Everything absent is player one's. */
export interface DexOwner {
  /** Her saved character's store: what she has found, wears and holds. */
  readonly store?: CharacterStore;
  /** Her own prizes' once-only flags. */
  readonly flags?: SaveFlags;
  /** It has her own half and never stops the park ({@link CuteODex.inHalf}). */
  readonly half?: boolean;
  /** The keyboard is hers, so its own keys for the book are. */
  readonly keys?: boolean;
}

export class CuteODex {
  /** The menu's Cute-o-dex pill. `Hud.mountDexPill` puts it where the backpack used to be. */
  readonly pill: HTMLButtonElement;
  /** The found count on the pill's corner — just the number (Jim, 19 Dec 2026). */
  private readonly pillCount: HTMLElement;
  private readonly root: HTMLElement;
  private readonly starButton: HTMLButtonElement;
  /** Where the 3D shelf goes. */
  private readonly viewport: HTMLElement;
  private readonly countEl: HTMLElement;
  private readonly barFill: HTMLElement;
  private readonly tray: HTMLElement;
  /** The 3D shelf, loaded the first time the book opens — see {@link ensureShelf}. */
  private shelf: DexShelfView | null = null;
  private shelfLoading = false;
  /** What is on the shelf, as last worked out — handed over again when the shelf arrives. */
  private shelfSpecs: readonly ShelfSectionSpec[] = [];
  /** A space asked to be brought into view before the shelf had arrived. */
  private wantInView: { id: string; block: 'nearest' | 'center' } | null = null;
  /** The space whose thing is out of it, up front or flying home. */
  private heldId: string | null = null;
  private disposed = false;
  /** The full-screen celebrations shown so far, by their words: the whole book's, every picture book's, the arcade's. */
  private readonly prizes = new Map<PrizeCopy, DexPrize>();
  /** One is being fetched, and has the screen already. */
  private prizeComes = false;
  private prizeContainer: HTMLElement;
  private readonly unsubscribe: () => void;
  /** The library's reader, once `Game` has built it. */
  private reader: DexBookReader | null = null;

  private open = false;
  /** The park stands still while the book is open, and whether that pause is ours (`core/overlayPause.ts`). */
  private readonly pause = new OverlayPause();
  /** Guards the automatic celebration so it only ever fires once per browser. */
  private prizeAutoShown: boolean;
  /** The same guard for the book prize. */
  private bookPrizeAutoShown: boolean;
  /** Whose book it is: player one's, unless a second child's own is given ({@link DexOwner}). */
  private readonly store: CharacterStore;
  private readonly flags: SaveFlags;
  /** The keyboard's own keys for it (C, the page keys, any key while a thing is up front) are this child's: false where the keyboard is the other child's. */
  private keys = true;
  /** It has one child's half and not the screen ({@link inHalf}): the park plays on for the other child. */
  private half = false;

  /** The cubbies as last drawn, in shelf order. */
  private cubbies: Cubby[] = [];
  /** The chosen cubby's id, kept across redraws. */
  private selectedId: string | null = null;
  /** False after a steer has moved the choice, until the stick comes back towards the middle. */
  private steerArmed = true;

  /** One of her things up front for a look. */
  private reveal: DexReveal | null = null;
  /** What the book says of each thing; it comes with the shelf. */
  private words: typeof import('./dexInside') | null = null;
  /** A thing asked for up front before the shelf had arrived. */
  private wantUp: string | null = null;
  /** What is still to fly to the button, oldest first; `fresh` when it is a find. */
  private readonly flights: { readonly id: string; readonly fresh: boolean }[] = [];
  /** Finds in the air: the button's number does not count them yet. */
  private airborne = 0;
  private nextFlightAt = 0;
  private readonly stopListening: () => void;

  /**
   * `owner`: whose book, for a second child's own (`game/menus/PlayerMenus.ts`):
   * her store, her prizes' flags, in her own half. Player one's without it.
   */
  constructor(container: HTMLElement, owner: DexOwner = {}) {
    this.store = owner.store ?? gameStore;
    this.flags = owner.flags ?? saveFlags;
    this.prizeAutoShown = this.flags.dexPrizeSeen;
    this.bookPrizeAutoShown = this.flags.bookPrizeSeen;
    if (owner.half) this.inHalf(null, owner.keys ?? false);
    // The headings' and secrets' drawings, decoded now, behind the loading cover, so the shelf has them the moment it paints.
    warmIcons([...SECTIONS.map((section) => section.glyph), KEEPSAKES.glyph, 'star', ...[...SECRETS, ...SELFIES].map(({ icon }) => icon)], CANVAS_ICON_PX);
    // --- the menu pill ----------------------------------------------------
    this.pill = document.createElement('button');
    this.pill.type = 'button';
    this.pill.className = 'pill pill--icon pill--dex';
    iconLabel(this.pill, 'Open my Cute-o-dex');
    this.pill.innerHTML = `<span class="emoji" aria-hidden="true">${iconSvg('book')}</span>`;
    // Spoken already by the pill's label, so hidden from a screen reader.
    this.pillCount = document.createElement('span');
    this.pillCount.className = 'pill-count';
    this.pillCount.setAttribute('aria-hidden', 'true');
    this.pill.append(this.pillCount);
    this.pill.addEventListener('click', () => {
      this.pill.blur();
      this.toggle();
    });

    // --- the book ---------------------------------------------------------
    this.root = document.createElement('div');
    this.root.className = 'cutodex';
    this.root.dataset.open = 'false';

    const card = document.createElement('div');
    card.className = 'cutodex-card';

    const head = document.createElement('div');
    head.className = 'shop-head';

    const glyph = document.createElement('span');
    glyph.className = 'shop-glyph';
    glyph.innerHTML = iconSvg('book');

    const titles = document.createElement('div');
    titles.className = 'shop-titles';
    const title = document.createElement('h2');
    title.className = 'shop-title';
    title.textContent = 'My Cute-o-dex';
    const greeting = document.createElement('p');
    greeting.className = 'shop-greeting';
    greeting.textContent = 'Every cute thing in the whole park!';
    titles.append(title, greeting);

    // Only shown once the book is full — see `render`. Lets a grown-up who
    // missed the celebration (or wants to show it off again) bring it back.
    this.starButton = document.createElement('button');
    this.starButton.type = 'button';
    this.starButton.className = 'dex-star';
    this.starButton.hidden = true;
    this.starButton.setAttribute('aria-label', 'Show the completion celebration again');
    this.starButton.innerHTML = iconSvg('star');
    this.starButton.addEventListener('click', () => {
      this.starButton.blur();
      this.burst('dex', this.paradeItems(this.store.get()));
    });

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'shop-close';
    close.setAttribute('aria-label', 'Close the Cute-o-dex');
    close.textContent = '✕';
    close.addEventListener('click', () => {
      close.blur();
      this.close();
    });

    head.append(glyph, titles, this.starButton, close);

    const progress = document.createElement('div');
    progress.className = 'dex-progress';
    this.countEl = document.createElement('span');
    this.countEl.className = 'dex-count';
    const bar = document.createElement('span');
    bar.className = 'dex-bar';
    this.barFill = document.createElement('span');
    this.barFill.className = 'dex-bar-fill';
    bar.append(this.barFill);
    progress.append(this.countEl, bar);

    // The shelf: one 3D canvas, the whole of it — see `DexShelfView`.
    this.viewport = document.createElement('div');
    this.viewport.className = 'dex-shelf-viewport';

    // What the chosen thing is, where it is, and what she can do with it.
    this.tray = document.createElement('div');
    this.tray.className = 'dex-tray';

    card.append(head, progress, this.viewport, this.tray);
    this.root.append(card);
    container.append(this.root);

    // The full-screen celebration. A separate class (its own confetti,
    // fireworks and parade), but triggered from here — see the class doc.
    this.prizeContainer = container;

    window.addEventListener('keydown', this.onKeyDown);
    this.unsubscribe = this.store.subscribe((state) => this.render(state));
    const stopFinds = this.store.onCollect((id) => {
      this.flights.push({ id, fresh: true });
    });
    const stopAgains = this.store.onAgain((id) => {
      this.flights.push({ id, fresh: false });
    });
    this.stopListening = () => {
      stopFinds();
      stopAgains();
    };
  }

  /**
   * **With two players it has its own child's half, not the screen**, and
   * never stops the park: a menu one child opens never stops the other (Jim,
   * 1 Jan 2027). `container`: her pane, for player one's book, which was
   * made before she had one; null to leave it where it was built. `keys`:
   * the keyboard is hers.
   */
  inHalf(container: HTMLElement | null, keys: boolean): void {
    this.half = true;
    this.keys = keys;
    if (!container) return;
    container.append(this.root);
    this.prizeContainer = container;
  }

  /** Something is waiting to fly to the button. */
  get flightWaiting(): boolean {
    return this.flights.length > 0 && performance.now() >= this.nextFlightAt;
  }

  /**
   * The next thing's picture flies to the book's button, which hops, and
   * sparkles for a find. `Game` asks when nothing is over the park; while the
   * button itself is off the screen, on a ride or in a game, they wait.
   */
  fly(): void {
    const { pill } = this;
    const to = pill.getBoundingClientRect();
    if (to.width === 0 || !pill.checkVisibility({ visibilityProperty: true, opacityProperty: true })) {
      this.nextFlightAt = performance.now() + LOOK_AGAIN_MS;
      return;
    }
    const next = this.flights.shift();
    if (!next) return;
    const { id, fresh } = next;
    this.nextFlightAt = performance.now() + NEXT_FLIGHT_MS;
    note(`to the book ${id}`);
    const thing = SECTIONS.flatMap(({ category }) => sectionThings(category)).find((entry) => entry.id === id)?.thing;
    const picture = thing?.kind === 'secret' ? thingIcon(null, thing.secret.icon) : thingIcon(thing ?? null, 'sparkle');
    picture.classList.add('dex-flight');
    picture.dataset['find'] = id;
    const layer = this.root.parentElement!;
    layer.append(picture);
    const box = layer.getBoundingClientRect();
    // From about where she is, in the middle.
    const [x, y] = [box.width / 2, box.height * 0.42];
    const [dx, dy] = [to.left + to.width / 2 - box.left - x, to.top + to.height / 2 - box.top - y];
    picture.style.left = `${x}px`;
    picture.style.top = `${y}px`;
    const at = (part: number, up: number, size: number): string => `translate(-50%, -50%) translate(${dx * part}px, ${dy * part - up}px) scale(${size})`;
    if (fresh) this.airborne += 1;
    picture.animate(
      [
        { transform: at(0, 0, 0.2), opacity: 0 },
        { transform: at(0, 0, 1.15), opacity: 1, offset: 0.2 },
        { transform: at(0, 0, 1), opacity: 1, offset: 0.4, easing: 'ease-in' },
        { transform: at(0.55, box.height * 0.06, 0.7), opacity: 1, offset: 0.75 },
        { transform: at(1, 0, 0.25), opacity: 0.6 },
      ],
      { duration: FLIGHT_MS },
    ).onfinish = () => {
      picture.remove();
      if (this.disposed) return;
      const hop = fresh ? 'translateY(-0.75rem) scale(1.35) rotate(-8deg)' : 'translateY(-0.5rem) scale(1.15)';
      pill.animate([{ transform: 'none' }, { transform: hop }, { transform: 'none' }], { duration: fresh ? 420 : 320, easing: 'ease-out' });
      if (!fresh) {
        playIntoBook();
        return;
      }
      playFound();
      this.sparkle(layer, x + dx, y + dy, to.width);
      this.airborne -= 1;
      // Counted now, and the book may be full.
      this.render(this.store.get());
    };
  }

  /** Little stars, out of the button all round. */
  private sparkle(layer: HTMLElement, x: number, y: number, size: number): void {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (let i = 0; i < SPARKS; i += 1) {
      const spark = thingIcon(null, 'sparkle');
      spark.classList.add('dex-flight', 'dex-flight--spark');
      spark.style.left = `${x}px`;
      spark.style.top = `${y}px`;
      layer.append(spark);
      const turn = (i / SPARKS) * Math.PI * 2;
      const [out, down] = [Math.cos(turn) * size * SPARK_REACH, Math.sin(turn) * size * SPARK_REACH];
      spark.animate(
        [
          { transform: 'translate(-50%, -50%) scale(0.4)', opacity: 1 },
          { transform: `translate(-50%, -50%) translate(${out}px, ${down}px) scale(1) rotate(90deg)`, opacity: 1, offset: 0.6 },
          { transform: `translate(-50%, -50%) translate(${out * 1.15}px, ${down * 1.15 + size * 0.2}px) scale(0.3) rotate(140deg)`, opacity: 0 },
        ],
        { duration: 620, easing: 'ease-out' },
      ).onfinish = () => spark.remove();
    }
  }

  /** A thing of hers is up front for a look, or on its way back: every press is for it. */
  get viewing(): boolean {
    return this.reveal?.active === true;
  }

  /** A click, a tap or any other key or button while a thing is up front: back to its space. */
  putBack(): void {
    this.reveal?.press();
  }

  get isOpen(): boolean {
    return this.open || this.prizeShowing();
  }

  /**
   * **Celebrate a prize** with the Cute-o-dex's own full-screen moment —
   * confetti, fireworks, the prize marching past and a note to the grown-up —
   * in `copy`'s words. The caller owns *when*; this owns *what*. Never over
   * another prize: one already showing is left alone and this one is dropped.
   */
  celebrate(copy: PrizeCopy, items: readonly PrizeParadeItem[]): void {
    if (!this.isOpen) this.burst(copy, items);
  }

  /** Fetches the celebration, which hardly any visit has, and shows it. Closing it looks again: the other may be waiting for the screen. */
  private burst(which: PrizeCopy | 'dex' | 'book', items: readonly PrizeParadeItem[]): void {
    this.prizeComes = true;
    import('./DexPrize').then(
      ({ DexPrize, DEX_PRIZE_COPY, BOOK_PRIZE_COPY }) => {
        this.prizeComes = false;
        if (this.disposed) return;
        const copy = which === 'dex' ? DEX_PRIZE_COPY : which === 'book' ? BOOK_PRIZE_COPY : which;
        let prize = this.prizes.get(copy);
        if (!prize) this.prizes.set(copy, (prize = new DexPrize(this.prizeContainer, copy, () => this.refresh(), !this.half)));
        prize.show(items, this.store.get().player.name);
      },
      (error: unknown) => {
        this.prizeComes = false;
        console.error('Cute-o-dex: the prize could not be loaded.', error);
      },
    );
  }

  /**
   * Hands over the library's reader, so a read book can be opened again — and
   * so the book prize waits for the book to be closed rather than bursting out
   * over its last page.
   */
  setBookReader(reader: DexBookReader): void {
    this.reader = reader;
  }

  /**
   * Re-reads the store and redraws. `Game` calls it when a library book
   * closes: a celebration that was waiting for the book must not depend on the
   * close happening to un-pause the park (it does not, if the park was already
   * paused when the book opened).
   */
  refresh(): void {
    this.render(this.store.get());
  }

  /** Opens the book with one thing up front — `/cute-o-dex?show=`. False if it has no space. */
  showThing(id: string): boolean {
    this.openBook();
    if (!this.open || !this.cubbies.some((cubby) => cubby.entry.id === id)) return false;
    this.choose(id);
    this.view(id);
    return true;
  }

  /** Opens the book at the first card of one page of it. */
  openAt(page: string): boolean {
    this.openBook();
    const first = SECTIONS.some(({ category }) => category === page) && sectionThings(page as CuteCategory)[0];
    if (!this.open || !first) return false;
    this.choose(first.id);
    return true;
  }

  toggle(): void {
    if (this.open) this.close();
    else this.openBook();
  }

  openBook(): void {
    // Never over a library book: the book owns the screen (and its page
    // buttons would swallow every tap meant for this).
    if (this.reader?.isOpen()) return;
    // Never open on top of a shop or a surprise egg: those paused the park,
    // and closing this would un-pause it out from under them.
    if (this.store.get().paused && !this.pause.holdingPause) return;
    this.openShelf();
  }

  private openShelf(): void {
    this.open = true;
    this.root.dataset.open = 'true';
    this.pill.dataset.active = 'true';
    if (!this.half) this.pause.sync(true);
    // Whatever had not flown to it yet is seen in it now.
    this.flights.length = 0;
    this.render(this.store.get());
    // At what is new, if anything is.
    const { collection } = this.store.get();
    const fresh = this.cubbies.find(({ entry }) => collection[entry.id]?.fresh)?.entry.id;
    if (fresh !== undefined) {
      this.choose(fresh);
      this.bringIntoView(fresh, 'center', false);
    }
    this.ensureShelf();
    this.shelf?.setRunning(true);
  }

  close(): void {
    // The celebration sits on top of the book and owns its own pause flag —
    // if it's showing, a "close" gesture (Escape, the HUD, `Game.tick`'s
    // "the dex has the screen" branch) means "close that", not the book
    // underneath it.
    if (this.prizeComes) return;
    for (const prize of this.prizes.values()) {
      if (prize.isOpen) {
        prize.close();
        return;
      }
    }
    if (!this.open) return;
    this.wantUp = null;
    if (this.reveal?.active) {
      this.reveal.cancel();
      this.heldId = null;
      this.shelf?.hold(null);
    }
    this.open = false;
    this.root.dataset.open = 'false';
    this.pill.dataset.active = 'false';
    this.shelf?.setRunning(false);
    this.pause.sync(false);
    // What she has had on the screen, and what she had chosen, is not new next time.
    const looked = this.shelf?.looked;
    if (looked) {
      if (this.selectedId !== null) looked.add(this.selectedId);
      this.store.seenInBook(looked);
      looked.clear();
    }
  }

  /**
   * The stick, the d-pad, the arrow keys and WASD — `Game.tick` hands the
   * movement input over every frame while the book is open. One push moves the
   * choice one cubby that way; holding does not race along the shelf.
   */
  steer(moveX: number, moveY: number): void {
    if (!this.open || this.prizeShowing() || this.reveal?.active) return;
    const push = Math.max(Math.abs(moveX), Math.abs(moveY));
    if (push < STEER_REARM) {
      this.steerArmed = true;
      return;
    }
    if (!this.steerArmed || push < STEER_FIRE) return;
    this.steerArmed = false;
    if (Math.abs(moveX) >= Math.abs(moveY)) this.moveChoice(Math.sign(moveX), 0);
    // The movement input's +Y is "up the screen", which is up the shelf.
    else this.moveChoice(0, -Math.sign(moveY));
  }

  /**
   * E, Enter, Space or A: does the chosen thing's first use — wears the crown,
   * brings the bunny along — or, with nothing chosen yet, chooses the first
   * cubby. A real click on the tray's button, so the tap flash comes with it.
   * In a child's own half, a celebration up over it is what it presses: OK.
   */
  pressChosen(): void {
    if (this.half) {
      for (const prize of this.prizes.values()) {
        if (prize.isOpen) return prize.close();
      }
    }
    if (!this.open || this.prizeShowing()) return;
    if (this.reveal?.active) {
      // Up front for a look: pressing again uses it.
      this.reveal.usePress();
      return;
    }
    if (this.selectedId === null) {
      const first = this.cubbies[0];
      if (first) this.choose(first.entry.id);
      return;
    }
    // Chosen: bring it up front, with its use — or its hint — offered there.
    this.view(this.selectedId);
  }

  dispose(): void {
    this.disposed = true;
    window.removeEventListener('keydown', this.onKeyDown);
    this.unsubscribe();
    this.stopListening();
    this.reveal?.dispose();
    this.shelf?.dispose();
    for (const prize of this.prizes.values()) prize.dispose();
    this.root.remove();
    this.pill.remove();
  }

  // -------------------------------------------------------------- internals

  /**
   * **For the checks, never the game**: the 3D shelf's own account of what it
   * drew and where — `null` until it has loaded. See `DexShelfView.probe`.
   */
  shelfProbe(): ShelfProbe | null {
    return this.shelf?.probe() ?? null;
  }

  /**
   * Fetches the 3D shelf the first time the book opens. It is a chunk of its
   * own, out of the park's boot (`check:boot-chunk`); once it is here it is
   * kept, and told everything it missed.
   */
  private ensureShelf(): void {
    if (this.shelf || this.shelfLoading) return;
    this.shelfLoading = true;
    import('./dexInside')
      .then((inside) => {
        this.shelfLoading = false;
        if (this.disposed) return;
        const { DexShelfView, DexReveal } = inside;
        this.words = inside;
        // Over the card: a press anywhere on it puts the thing back.
        this.reveal = new DexReveal(() => this.putBack());
        this.root.append(this.reveal.root);
        const shelf = new DexShelfView(this.viewport, {
          pick: (id) => {
            this.choose(id, true);
            this.view(id);
          },
          // The books' heading ⭐ (#717) replays the library's celebration,
          // the way the book's own ⭐ replays the dex's.
          star: (key) => {
            if (key === 'book') this.burst('book', bookParade());
          },
        });
        this.shelf = shelf;
        shelf.setShelf(this.shelfSpecs);
        shelf.setChosen(this.selectedId);
        shelf.hold(this.heldId);
        if (this.wantInView) shelf.reveal(this.wantInView.id, this.wantInView.block, false);
        this.wantInView = null;
        shelf.setRunning(this.open);
        this.reveal.warm();
        // Said without its words until now.
        this.applyChoice(this.store.get());
        const up = this.wantUp;
        this.wantUp = null;
        if (up !== null && this.open) this.view(up);
      })
      .catch((error: unknown) => {
        this.shelfLoading = false;
        console.error('Cute-o-dex: the shelf could not be loaded.', error);
      });
  }

  /** Brings a space into view — now, or as soon as the shelf has arrived. */
  private bringIntoView(id: string, block: 'nearest' | 'center', smooth: boolean): void {
    if (this.shelf) this.shelf.reveal(id, block, smooth);
    else this.wantInView = { id, block };
  }

  /** The thing has flown back into its space: the shelf has it, and it is the one chosen. */
  private landed(id: string): void {
    this.heldId = null;
    this.shelf?.hold(null);
    this.choose(id);
  }

  /** True while one of the full-screen celebrations is up. */
  prizeShowing(): boolean {
    return this.prizeComes || [...this.prizes.values()].some((prize) => prize.isOpen);
  }

  /**
   * `C` opens and closes the book.
   *
   * A DOM listener rather than a new entry in `input/actions.ts`, for the same
   * reason `Shopping` uses one: this is a screen that wants a key, not a game
   * action that wants a binding, and adding it here touches nothing else. (`I`,
   * which opened the backpack before the book replaced it, is the `inventory`
   * action and arrives through `Game.tick`.)
   */
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    // The screen's buttons are off while a pet is being asked (`Game.tick`), and so is this one's key.
    if (this.root.closest('[inert]')) return;
    // The keyboard is the other child's: her own controls work it (`PlayerMenus`).
    if (!this.keys) return;
    // Up front for a look: the use keys use it; any other key puts it back.
    if (this.reveal?.active) {
      event.preventDefault();
      if (event.code === 'Enter' || event.code === 'Space' || event.code === 'KeyE') this.reveal.usePress();
      else this.putBack();
      return;
    }
    // The page keys scroll the shelf a screenful, as they would a page.
    if (this.open && !this.prizeShowing() && (event.code === 'PageDown' || event.code === 'PageUp')) {
      event.preventDefault();
      this.shelf?.page(event.code === 'PageDown' ? 1 : -1);
      return;
    }
    if (event.code !== 'KeyC') return;
    event.preventDefault();
    this.toggle();
  };

  private render(state: GameState): void {
    const entries = dexEntries();
    const found = entries.filter((entry) => state.collection[entry.id]?.discovered).length;
    const total = entries.length;
    const pictureBooksAllRead = everyPictureBookRead(state);
    const complete = found === total;
    // The whole tally in its name: spoken, and the tooltip a mouse gets on
    // hover. On screen, just how many she has found — Jim, 19 Dec 2026:
    // *"Show it as just a number, no denominator."*
    const fresh = entries.filter((entry) => state.collection[entry.id]?.fresh).length;
    iconLabel(this.pill, `Open my Cute-o-dex: ${found} of ${total} found${fresh > 0 ? `, ${fresh} new` : ''}`);
    // Not what is still on its way there.
    const coming = this.airborne + this.flights.filter((flight) => flight.fresh).length;
    this.pillCount.textContent = String(found - coming);
    this.pill.dataset.active = this.open ? 'true' : 'false';

    // Neither celebration ever bursts out over an open library book — its last
    // page is still being looked at, and the book's full-screen layer would
    // sit over the prize's OK button, out of reach of a finger. Each waits;
    // the book's close calls `refresh`, which brings us back here with it
    // shut. Nor do the two ever show at once: the dex's goes first, and
    // closing it looks again for the library's.
    const bookOpen = this.reader?.isOpen() === true;

    // The book is full: fire the celebration, exactly once per browser ever
    // (see `hasSeenDexPrize`), and from then on keep the ⭐ button around so it
    // can be shown off again on request.
    // Nor while one is up front, nor before the last thing she needed has
    // flown to the book: `fly` comes back here as it lands.
    const waits = this.reveal?.active === true || coming > 0 || this.prizeShowing();

    this.starButton.hidden = !complete;
    if (complete && !this.prizeAutoShown && !bookOpen && !waits) {
      this.prizeAutoShown = true;
      this.flags.markDexPrizeSeen();
      this.burst('dex', this.paradeItems(state));
    }

    // Every picture book read: the library's own celebration, once, the same
    // way and under the same two waits.
    if (pictureBooksAllRead && !this.bookPrizeAutoShown && !bookOpen && !this.prizeShowing() && !waits) {
      this.bookPrizeAutoShown = true;
      this.flags.markBookPrizeSeen();
      this.burst('book', bookParade());
    }

    if (!this.open) return;

    this.countEl.textContent =
      found === 0
        ? 'None found yet — the big building has seven shops!'
        : `${found} of ${total} found!`;
    this.barFill.style.width = `${Math.round((found / total) * 100)}%`;

    // What is on the shelf, section by section. The shelf compares it with
    // what it last drew and rebuilds only on a real change.
    const specs: ShelfSectionSpec[] = [];
    this.cubbies = [];
    SECTIONS.forEach((section, index) => {
      const entries = sectionEntries(section.category, state);
      if (entries.length === 0) return;
      const wall = SHELF_WALLS[index % SHELF_WALLS.length] ?? ART.stagePlinthA;
      specs.push(this.shelfSection(section.category, section.title, section.glyph, entries, wall, true, state));
    });
    const keepsakes = keepsakeEntries(state);
    if (keepsakes.length > 0) {
      specs.push(this.shelfSection('keepsakes', KEEPSAKES.title, KEEPSAKES.glyph, keepsakes, ART.stagePlinthD, false, state));
    }
    this.shelfSpecs = specs;
    this.shelf?.setShelf(specs);

    if (this.selectedId !== null && !this.cubbies.some((cubby) => cubby.entry.id === this.selectedId)) {
      this.selectedId = null;
    }
    this.applyChoice(state);
  }

  /**
   * One section's bookcase: its heading — whose picture is the first thing
   * she has found in it, drawn from its own model (`thingIcon.ts`), never one
   * she has not, which would give the silhouettes away; until then, and for
   * secrets (deeds, with no model), its emoji — its tally, and a space for
   * every thing in it.
   */
  private shelfSection(
    key: string,
    title: string,
    glyph: IconName,
    entries: readonly ShelfEntry[],
    wall: number,
    tally: boolean,
    state: GameState,
  ): ShelfSectionSpec {
    const owned = entries.filter((entry) => entry.found).length;
    const shown = entries.find((entry) => entry.found && entry.thing.kind !== 'secret')?.thing;
    const picture = shown && shown.kind !== 'secret' ? thingIconPicture(shown) : null;
    const cubbies = entries.map((entry): ShelfCubbySpec => {
      this.cubbies.push({ entry });
      return {
        id: entry.id,
        label: shownName(entry),
        thing: entry.thing,
        found: entry.found,
        inUse: entry.found && dexInUse(entry.id, state),
        fresh: state.collection[entry.id]?.fresh === true,
      };
    });
    return {
      key,
      title,
      glyph,
      picture: typeof picture === 'string' ? picture : null,
      tally: tally ? `${owned}/${entries.length}` : null,
      // Every picture book read: the books' heading grows a ⭐.
      star: key === 'book' && everyPictureBookRead(state),
      wall,
      cubbies,
    };
  }

  /** What the chosen thing can do: nothing until it is found. */
  private usesFor(cubby: Cubby, state: GameState): DexUse[] {
    const { entry } = cubby;
    if (!entry.found || entry.thing.kind === 'secret') return [];
    if (entry.thing.kind === 'book') {
      const bookId = entry.thing.book.id;
      return [
        {
          label: 'Read it again!',
          run: () => {
            // Close first: the book pauses the park itself, and must not open on
            // top of the Cute-o-dex's own pause.
            this.close();
            this.reader?.open(bookId);
          },
        },
      ];
    }
    return dexUses(entry.id, state, this.store);
  }

  /**
   * Brings a thing up to the camera (`DexReveal`), with its first use offered on a
   * button there. Jim, 25 Dec 2026: *"selecting any item in the cute-o-dex
   * should bring it up front to the camera, like when first collected."* One
   * not found yet comes up greyed out, still "???", with a hint of where to
   * look over it (Jim, the same day).
   */
  private view(id: string): void {
    if (this.prizeShowing()) return;
    if (!this.reveal) {
      this.wantUp = id;
      return;
    }
    if (this.reveal.active) return;
    const cubby = this.cubbies.find((candidate) => candidate.entry.id === id);
    if (!cubby) return;
    const { entry } = cubby;
    const use = this.usesFor(cubby, this.store.get())[0] ?? null;
    this.heldId = id;
    this.shelf?.hold(id);
    this.bringIntoView(id, 'center', false);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.reveal.show(
      {
        thing: entry.thing,
        name: shownName(entry),
        home: () => this.shelf?.homeRect(id) ?? null,
        use,
        ...(entry.found ? {} : { hint: entry.thing.kind === 'book' ? entry.thing.book.hint : (this.words?.DEX_HINTS[id] ?? '') }),
      },
      () => this.landed(id),
    );
  }

  /**
   * Chooses a cubby: it is ringed, its thing hops round, and the tray says
   * what it can do. `tapped`: a finger or a click chose it, so it also gets the
   * HIGHLIGHT RULE's "you touched it" flash.
   */
  private choose(id: string, tapped = false): void {
    this.selectedId = id;
    this.applyChoice(this.store.get());
    if (!this.cubbies.some((candidate) => candidate.entry.id === id)) return;
    this.shelf?.celebrate(id, tapped);
    this.bringIntoView(id, 'nearest', true);
  }

  /**
   * Rings the chosen cubby and fills the tray. The ring is the HIGHLIGHT
   * RULE's rainbow, drawn round it in 3D — the same promise the book reader
   * makes a controller: this is the one `E` will use.
   */
  private applyChoice(state: GameState): void {
    this.shelf?.setChosen(this.selectedId);
    const cubby = this.cubbies.find((candidate) => candidate.entry.id === this.selectedId);
    this.tray.innerHTML = '';
    if (!cubby) {
      const hint = document.createElement('p');
      hint.className = 'shop-hint dex-tray-hint';
      hint.innerHTML = isTouchDevice()
        ? '<span>Tap a cute thing to use it!</span>'
        : dexKeyHtml() + ' open &amp; close · arrows choose · ' + useKeyHtml() + ' use it';
      this.tray.append(hint);
      return;
    }

    const { entry } = cubby;
    const words = document.createElement('div');
    words.className = 'dex-tray-words';
    const name = document.createElement('span');
    name.className = 'dex-tray-name';
    name.textContent = shownName(entry);
    const where = document.createElement('span');
    where.className = 'dex-tray-where';
    words.append(name, where);

    const uses = this.usesFor(cubby, state);
    if (!entry.found) where.textContent = named(entry) ? 'Not taken yet' : 'Not found yet';
    else if (entry.thing.kind === 'secret') where.textContent = this.words?.DEX_DONE[entry.id] ?? '';
    else if (entry.thing.kind === 'book') where.textContent = 'Read it!';
    else where.textContent = dexWhere(entry.id, state);

    const actions = document.createElement('div');
    actions.className = 'dex-tray-uses';
    for (const use of uses) {
      const press = document.createElement('button');
      press.type = 'button';
      press.className = 'dex-use';
      press.textContent = use.label;
      press.addEventListener('click', () => {
        press.blur();
        use.run();
      });
      actions.append(press);
    }
    this.tray.append(words, actions);
  }

  /**
   * Moves the choice one cubby along (`dx`) or one shelf up or down (`dy`),
   * by where the cubbies actually stand — the shelf reflows with the window,
   * so "the one above" is a question for its layout (`DexShelfView.neighbour`),
   * not for a count.
   */
  private moveChoice(dx: number, dy: number): void {
    const index = this.cubbies.findIndex((cubby) => cubby.entry.id === this.selectedId);
    const current = this.cubbies[index];
    if (!current) {
      const first = this.cubbies[0];
      if (first) this.choose(first.entry.id);
      return;
    }
    if (dx !== 0) {
      const next = this.cubbies[index + dx];
      if (next) this.choose(next.entry.id);
      return;
    }
    const above = this.shelf?.neighbour(current.entry.id, dy) ?? null;
    if (above !== null) this.choose(above);
  }

  /**
   * Every found cutie's icon and name, in book order — the parade the prize
   * celebration marches across the screen. Catalogue items first (shop order),
   * then any found flowers, so the parade reads in the same order as the pages.
   */
  private paradeItems(state: GameState): PrizeParadeItem[] {
    const catalogueFound = DEX_ITEMS.filter((item) => state.collection[item.id]?.discovered).map(
      (item): PrizeParadeItem => ({ icon: item.icon, displayName: item.displayName, thing: { kind: 'item', item } }),
    );
    const flowersFound = FLOWER_COLOURS.filter(
      (colour) => state.collection[`flower.${colour}`]?.discovered,
    ).map((colour): PrizeParadeItem => ({
      icon: FLOWER_ICON[colour],
      displayName: flowerName(colour),
      thing: { kind: 'flower', colour },
    }));
    return [...catalogueFound, ...flowersFound];
  }
}

/**
 * Every space on one section's shelf, in order — the one owner of what the
 * Cute-o-dex has a space for, which {@link dexEntries} counts and
 * {@link sectionEntries} draws. Flowers, books and secrets are not sold, so
 * they are read off their own lists rather than `DEX_ITEMS`.
 */
function sectionThings(category: CuteCategory): Omit<ShelfEntry, 'found'>[] {
  switch (category) {
    case 'flower':
      return FLOWER_COLOURS.map((colour) => ({
        id: `flower.${colour}`,
        name: flowerName(colour),
        thing: { kind: 'flower', colour },
      }));
    case 'book':
      return BOOKS.map((book) => ({ id: bookCollectionId(book.id), name: book.title, thing: { kind: 'book', book } }));
    case 'secret':
      return SECRETS.map((secret) => ({ id: secret.id, name: secret.name, thing: { kind: 'secret', secret } }));
    case 'selfie':
      return SELFIES.map((secret) => ({ id: secret.id, name: secret.name, thing: { kind: 'secret', secret }, named: true }));
    default:
      return DEX_ITEMS.filter((item) => item.category === category).map((item) => ({
        id: item.id,
        name: item.displayName,
        thing: { kind: 'item', item },
      }));
  }
}

/**
 * Everything on one section's shelf, found or not, because the gaps are the
 * point of a collection book: the silhouettes say what is still out there.
 * Found is the pill's own test (`render`) — a discovered book entry is a read
 * book (`readBooks.ts`'s `isBookRead` asks the same) — so a lit cubby and the
 * tally can never disagree.
 */
function sectionEntries(category: CuteCategory, state: GameState): ShelfEntry[] {
  return sectionThings(category).map((entry) => ({
    ...entry,
    found: state.collection[entry.id]?.discovered === true,
  }));
}

/**
 * The keepsakes she owns — things given rather than found, the library card
 * today. Read off the inventory, which owns "has she got the card"
 * (`libraryCard.ts`), one cubby per kind.
 */
function keepsakeEntries(state: GameState): ShelfEntry[] {
  const seen = new Set<string>();
  const entries: ShelfEntry[] = [];
  for (const item of state.inventory) {
    if (item.kind !== 'card' || seen.has(item.id)) continue;
    seen.add(item.id);
    entries.push({ id: item.id, name: item.displayName, thing: { kind: 'card', id: item.id }, found: true });
  }
  return entries;
}

/** Whether its card has its name before she has it: a selfie is no secret. */
const named = (entry: ShelfEntry): boolean => entry.named === true;

/** What a thing is called: its name once found (a selfie's always), `???` until then — or how far along a secret is. */
function shownName(entry: ShelfEntry): string {
  return entry.found || named(entry) ? entry.name : (secretProgressLabel(entry.id) ?? '???');
}

function flowerName(colour: FlowerColour): string {
  return `${colour.charAt(0).toUpperCase()}${colour.slice(1)} flower`;
}


/** Every picture book as a parade item, in shelf order — the books the library's prize is for. */
function bookParade(): PrizeParadeItem[] {
  return PICTURE_BOOKS.map((book, index) => ({
    icon: BOOK_PARADE_ICONS[index % BOOK_PARADE_ICONS.length] ?? 'book',
    displayName: book.title,
    thing: { kind: 'book', book },
  }));
}
