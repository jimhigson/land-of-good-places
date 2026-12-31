import {
  FLOWER_COLOURS,
  FLOWER_HINT,
  FLOWER_ICON,
  SECRETS,
  SELFIES,
  gameStore,
  secretProgressLabel,
  type CuteCategory,
  type FlowerColour,
  type GameState,
} from '../state';
import { DEX_ITEMS } from '../world/building/shops/catalogue';
import { isTouchDevice } from '../core/device';
import { dexKeyHtml, useKeyHtml } from './useKey';
import { ART } from '../art/style/artPalette';
import { saveFlags } from '../state/flags';
import { BOOKS, PICTURE_BOOKS, bookCollectionId } from '../world/library/books';
import { everyPictureBookRead } from '../world/library/readBooks';
import type { DexShelfView, ShelfCubbySpec, ShelfProbe, ShelfSectionSpec } from './DexShelfView';
import type { ShelfThing } from './dexShelfModels';
import { dexInUse, dexUses, dexWhere, type DexUse } from './dexUse';
import { DEX_PRIZE_COPY, DexPrize, hasSeenDexPrize, markDexPrizeSeen, type PrizeCopy, type PrizeParadeItem } from './DexPrize';
import { note } from '../core/blackBox';
import { DexReveal } from './DexReveal';
import { catalogueThing, thingIcon, thingIconPicture } from './thingIcon';
import { playIntoBook } from './chime';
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
 * **And it shows off every new thing** (Jim, 16 Dec 2026: *"every time you
 * collect something for the cute-o-dex it should switch to the c-o-d screen
 * with that item shown over the whole page, and then moving/shrinking down
 * into its compartment space when the user clicks/presses button"*). Every
 * first collect the store announces (`gameStore.onCollect`) is queued here — a
 * repeat shows nothing (Jim, 25 Dec 2026); `Game`
 * asks {@link CuteODex.revealWaiting} each frame and, when nothing else has
 * the screen, {@link CuteODex.showNextReveal} opens the book with the thing big
 * over it (`DexReveal`). Her press sends it into its space; the book stays
 * open, and the next one in the queue follows.
 *
 * It also owns the moment the book fills up completely: `render` is where the
 * count is already being worked out, so it is also where "is that 100%?" is
 * asked, and where the one-time completion prize (`DexPrize.ts`) is set off.
 * The book's own ⭐ button asks for the same prize again on demand, for a
 * grown-up who missed it the first time.
 */

/**
 * The library's prize (#717): every picture book read. The Cute-o-dex prize's
 * celebration with its own words — see `DexPrize`'s `PrizeCopy`.
 *
 * Tied to the picture books alone ({@link everyPictureBookRead}), so the
 * littlest reader's road to it is exactly what it was before the chapter books
 * came; reading every chapter book is the Big reader card instead
 * (`readBooks.ts`). Its words say "picture book" because she may well have
 * chapter books still unread when it bursts out — "every book" would be a fib
 * a six-year-old would catch.
 */
const BOOK_PRIZE_COPY: PrizeCopy = {
  label: 'You read every picture book!',
  title: 'YOU READ EVERY PICTURE BOOK!',
  note: (name) =>
    `Dear Mummy or Daddy: <strong>${name}</strong> read every picture book in the ` +
    'library. Please award one extra bedtime story.<br>' +
    '<span class="dexprize-sign">— The Library</span>',
};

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
  /** Where to look for it, shown until she has it. */
  readonly hint: string;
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
    sectionThings(category).map(({ id, name, hint }) => ({ id, name, category, hint })),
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

/** A beat between one thing landing in its space and the next one appearing, so the hop is seen. */
const NEXT_REVEAL_MS = 450;
/** A thing she had already, up and into the book's button. */
const AGAIN_MS = 1100;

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
  /** Where to look for it. `null` only for a keepsake, which has no space until it is hers. */
  readonly hint: string | null;
  readonly named?: true;
}

/** One cubby on the shelf, in shelf order. */
interface Cubby {
  readonly entry: ShelfEntry;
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
  /** The space whose thing is out of it, flying home in the reveal. */
  private heldId: string | null = null;
  private disposed = false;
  private readonly prize: DexPrize;
  /** The every-book-read celebration (#717) — the same prize, its own words. */
  private readonly bookPrize: DexPrize;
  /**
   * **Every other prize moment in the park** — the same celebration with its
   * own words, raised by whoever knows the moment has come (the arcade's
   * Keeb-Kerb keychain, #791: `celebrate`). Kept here, one per copy, so the
   * screen gating that already knows about the two above (`isOpen`, `close`)
   * covers them without a third list anywhere else.
   */
  private readonly moments = new Map<PrizeCopy, DexPrize>();
  private readonly prizeContainer: HTMLElement;
  private readonly unsubscribe: () => void;
  /** The library's reader, once `Game` has built it. */
  private reader: DexBookReader | null = null;

  private open = false;
  /** True when we are the reason the park is paused — see `Shopping.setPaused`. */
  private pausedByUs = false;
  /** Guards the automatic celebration so it only ever fires once per browser. */
  private prizeAutoShown = hasSeenDexPrize();
  /** The same guard for the book prize. */
  private bookPrizeAutoShown = saveFlags.bookPrizeSeen;

  /** The cubbies as last drawn, in shelf order. */
  private cubbies: Cubby[] = [];
  /** The chosen cubby's id, kept across redraws. */
  private selectedId: string | null = null;
  /** The thing up front to be looked at, when it is not a fresh collection. */
  private viewingId: string | null = null;
  /** False after a steer has moved the choice, until the stick comes back towards the middle. */
  private steerArmed = true;

  /** The new thing shown big, then flown into its space. */
  private readonly reveal: DexReveal;
  /** The ids of new things not shown off yet, oldest first. */
  private readonly reveals: string[] = [];
  /** The new one on screen now: its cubby is drawn empty until it lands. */
  private current: string | null = null;
  /** Things she had already, on their way into the book: {@link flyAgain}. */
  private readonly agains: string[] = [];
  /** When the next reveal may appear — see {@link NEXT_REVEAL_MS}. */
  private nextRevealAt = 0;
  private readonly stopListening: () => void;

  constructor(container: HTMLElement) {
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
      this.prize.show(this.paradeItems(gameStore.get()), gameStore.get().player.name);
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
    // Over the card: a press anywhere on it is a press for the reveal.
    this.reveal = new DexReveal(() => this.revealPress());
    this.root.append(card, this.reveal.root);
    container.append(this.root);

    // The full-screen celebration. A separate class (its own confetti,
    // fireworks and parade), but triggered from here — see the class doc.
    // Closing either one looks again, because the other may be waiting for
    // the screen: the two never show at once.
    const lookAgain = (): void => this.refresh();
    this.prizeContainer = container;
    this.prize = new DexPrize(container, DEX_PRIZE_COPY, lookAgain);
    this.bookPrize = new DexPrize(container, BOOK_PRIZE_COPY, lookAgain);

    window.addEventListener('keydown', this.onKeyDown);
    this.unsubscribe = gameStore.subscribe((state) => this.render(state));
    const stopFinds = gameStore.onCollect((id) => {
      this.reveals.push(id);
    });
    const stopAgains = gameStore.onAgain((id) => {
      this.agains.push(id);
    });
    this.stopListening = () => {
      stopFinds();
      stopAgains();
    };
  }

  /** Something she had already, given to her again, is waiting to go into the book. */
  get againWaiting(): boolean {
    return this.agains.length > 0;
  }

  /**
   * It flies to the book's button, which hops: the book stays shut for a thing
   * it has (Jim, 25 and 28 December 2026). `Game` asks when nothing else has the
   * screen.
   */
  flyAgain(): void {
    // Not on screen yet: she has only just got her menu back.
    const to = this.pill.getBoundingClientRect();
    if (to.width === 0 || !this.pill.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return;
    const id = this.agains.shift();
    if (id === undefined) return;
    const picture = thingIcon(catalogueThing(id), 'sparkle');
    picture.classList.add('dex-again');
    this.root.parentElement?.append(picture);
    const box = this.root.parentElement!.getBoundingClientRect();
    // From about where she is, in the middle.
    const [x, y] = [box.width / 2, box.height * 0.42];
    const [dx, dy] = [to.left + to.width / 2 - box.left - x, to.top + to.height / 2 - box.top - y];
    picture.style.left = `${x}px`;
    picture.style.top = `${y}px`;
    const at = (part: number, up: number, size: number): string => `translate(-50%, -50%) translate(${dx * part}px, ${dy * part - up}px) scale(${size})`;
    const flight = picture.animate(
      [
        { transform: at(0, 0, 0.2), opacity: 0 },
        { transform: at(0, 0, 1.15), opacity: 1, offset: 0.2 },
        { transform: at(0, 0, 1), opacity: 1, offset: 0.4, easing: 'ease-in' },
        { transform: at(0.55, box.height * 0.06, 0.7), opacity: 1, offset: 0.75 },
        { transform: at(1, 0, 0.25), opacity: 0.6 },
      ],
      { duration: AGAIN_MS },
    );
    flight.onfinish = () => {
      picture.remove();
      this.pill.animate([{ transform: 'none' }, { transform: 'translateY(-0.5rem) scale(1.15)' }, { transform: 'none' }], { duration: 320, easing: 'ease-out' });
      playIntoBook();
    };
  }

  /** Something collected is waiting to be shown off. `Game` opens it once nothing else has the screen. */
  get revealWaiting(): boolean {
    return this.reveals.length > 0 && !this.reveal.active && performance.now() >= this.nextRevealAt;
  }

  /** {@link revealWaiting}, or will be in a moment: there is something still to show. */
  get revealsLeft(): boolean {
    return this.reveals.length > 0;
  }

  /** A new thing is on screen — big, or flying home. Every press is for it. */
  get revealing(): boolean {
    return this.reveal.active;
  }

  /**
   * Opens the book with the next collected thing big over it — **over a shop,
   * too**: the shop is left open underneath (`Shopping`'s `covered`), so
   * closing the book puts her back in it. Never over a library book or another
   * celebration; `Game` only calls this when nothing else has the screen.
   */
  showNextReveal(): void {
    if (this.reveal.active || this.prizeShowing()) return;
    if (!this.open) this.openShelf();
    for (let next = this.reveals.shift(); next !== undefined; next = this.reveals.shift()) {
      const id = next;
      const cubby = this.cubbies.find((candidate) => candidate.entry.id === id);
      // Nothing on the shelf for it (nothing collected lacks a space today):
      // there is nowhere for it to fly.
      if (!cubby) continue;
      this.current = id;
      note(`showing ${id}`);
      this.heldId = id;
      this.shelf?.hold(id);
      // Its space is put on screen now, behind the reveal, so the flight has
      // somewhere to go the moment she presses.
      this.bringIntoView(id, 'center', false);
      // Whatever had the keyboard — a shop's Buy button — must not be pressed
      // by the Enter that sends this home.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      this.reveal.show(
        {
          thing: cubby.entry.thing,
          name: cubby.entry.name,
          home: () => this.shelf?.homeRect(id) ?? null,
        },
        () => this.landed(id),
      );
      return;
    }
  }

  /** A click, a tap, any key or any button while a new thing is on screen: off it goes, home. */
  revealPress(): void {
    this.reveal.press();
  }

  get isOpen(): boolean {
    return this.open || this.prize.isOpen || this.bookPrize.isOpen || [...this.moments.values()].some((moment) => moment.isOpen);
  }

  /**
   * **Celebrate a prize** with the Cute-o-dex's own full-screen moment —
   * confetti, fireworks, the prize marching past and a note to the grown-up —
   * in `copy`'s words. The caller owns *when*; this owns *what*. Never over
   * another prize: one already showing is left alone and this one is dropped.
   */
  celebrate(copy: PrizeCopy, items: readonly PrizeParadeItem[]): void {
    if (this.isOpen) return;
    let moment = this.moments.get(copy);
    if (!moment) {
      moment = new DexPrize(this.prizeContainer, copy, () => this.refresh());
      this.moments.set(copy, moment);
    }
    moment.show(items, gameStore.get().player.name);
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
    this.render(gameStore.get());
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
    // and closing this would un-pause it out from under them. (A reveal
    // does, and leaves the pause to them — see `showNextReveal`.)
    if (gameStore.get().paused && !this.pausedByUs) return;
    this.openShelf();
  }

  private openShelf(): void {
    this.open = true;
    this.root.dataset.open = 'true';
    this.pill.dataset.active = 'true';
    if (!gameStore.get().paused) {
      this.pausedByUs = true;
      gameStore.setPaused(true);
    }
    this.render(gameStore.get());
    this.ensureShelf();
    this.shelf?.setRunning(true);
  }

  close(): void {
    // The celebration sits on top of the book and owns its own pause flag —
    // if it's showing, a "close" gesture (Escape, the HUD, `Game.tick`'s
    // "the dex has the screen" branch) means "close that", not the book
    // underneath it.
    if (this.prize.isOpen) {
      this.prize.close();
      return;
    }
    if (this.bookPrize.isOpen) {
      this.bookPrize.close();
      return;
    }
    for (const moment of this.moments.values()) {
      if (moment.isOpen) {
        moment.close();
        return;
      }
    }
    if (!this.open) return;
    if (this.reveal.active) {
      // Closed from outside while it was still waiting for her ("Next day"):
      // shown again next time rather than lost.
      if (this.reveal.waiting && this.current !== null) this.reveals.unshift(this.current);
      this.reveal.cancel();
      this.current = null;
      this.viewingId = null;
      this.heldId = null;
      this.shelf?.hold(null);
    }
    this.open = false;
    this.root.dataset.open = 'false';
    this.pill.dataset.active = 'false';
    this.shelf?.setRunning(false);
    if (this.pausedByUs) {
      this.pausedByUs = false;
      gameStore.setPaused(false);
    }
  }

  /**
   * The stick, the d-pad, the arrow keys and WASD — `Game.tick` hands the
   * movement input over every frame while the book is open. One push moves the
   * choice one cubby that way; holding does not race along the shelf.
   */
  steer(moveX: number, moveY: number): void {
    if (!this.open || this.prizeShowing() || this.reveal.active) return;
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
   */
  pressChosen(): void {
    if (!this.open || this.prizeShowing()) return;
    if (this.reveal.active) {
      // Up front for a look: pressing again uses it. A fresh collection just goes home.
      if (this.viewingOnly) this.reveal.usePress();
      else this.revealPress();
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
    this.reveal.dispose();
    this.shelf?.dispose();
    this.prize.dispose();
    this.bookPrize.dispose();
    for (const moment of this.moments.values()) moment.dispose();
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
    import('./DexShelfView')
      .then(({ DexShelfView }) => {
        this.shelfLoading = false;
        if (this.disposed) return;
        const shelf = new DexShelfView(this.viewport, {
          pick: (id) => {
            this.choose(id, true);
            this.view(id);
          },
          // The books' heading ⭐ (#717) replays the library's celebration,
          // the way the book's own ⭐ replays the dex's.
          star: (key) => {
            if (key === 'book') this.bookPrize.show(bookParade(), gameStore.get().player.name);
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

  /** The thing has flown into its space: the shelf has it back, and it is the one chosen. */
  private landed(id: string): void {
    note(`on the shelf ${id}`);
    this.current = null;
    this.viewingId = null;
    this.heldId = null;
    this.shelf?.hold(null);
    this.nextRevealAt = performance.now() + NEXT_REVEAL_MS;
    // Redrawn, which also lets a celebration that waited for the reveals
    // (the book is full!) go off now — see `render`.
    this.render(gameStore.get());
    this.choose(id);
  }

  /** True while one of the full-screen celebrations is up. */
  prizeShowing(): boolean {
    return this.prize.isOpen || this.bookPrize.isOpen || [...this.moments.values()].some((moment) => moment.isOpen);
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
    // A new thing on screen: any key at all sends it home.
    if (this.reveal.active) {
      event.preventDefault();
      // Up front for a look, the use keys use it; any other key puts it back.
      if (this.viewingOnly && (event.code === 'Enter' || event.code === 'Space' || event.code === 'KeyE')) {
        this.reveal.usePress();
      } else this.revealPress();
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
    iconLabel(this.pill, `Open my Cute-o-dex: ${found} of ${total} found`);
    this.pillCount.textContent = String(found);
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
    // Nor over a new thing being shown off, nor before the queue of them is
    // done: the last thing she needed lands in its space first, then the
    // book bursts. `landed` comes back here.
    const revealsDue = this.reveal.active || this.reveals.length > 0;

    this.starButton.hidden = !complete;
    if (complete && !this.prizeAutoShown && !bookOpen && !revealsDue) {
      this.prizeAutoShown = true;
      markDexPrizeSeen();
      this.prize.show(this.paradeItems(state), state.player.name);
    }

    // Every picture book read: the library's own celebration, once, the same
    // way and under the same two waits.
    if (pictureBooksAllRead && !this.bookPrizeAutoShown && !bookOpen && !this.prize.isOpen && !revealsDue) {
      this.bookPrizeAutoShown = true;
      saveFlags.markBookPrizeSeen();
      this.bookPrize.show(bookParade(), state.player.name);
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
    return dexUses(entry.id, state);
  }

  /**
   * Brings a thing up to the camera — the same moment as when
   * she first collects it (`DexReveal`), with its first use offered on a
   * button there. Jim, 25 Dec 2026: *"selecting any item in the cute-o-dex
   * should bring it up front to the camera, like when first collected."* One
   * not found yet comes up greyed out, still "???", with a hint of where to
   * look over it (Jim, the same day).
   */
  private view(id: string): void {
    if (this.reveal.active || this.prizeShowing()) return;
    const cubby = this.cubbies.find((candidate) => candidate.entry.id === id);
    if (!cubby) return;
    const { entry } = cubby;
    const use = this.usesFor(cubby, gameStore.get())[0] ?? null;
    this.current = null;
    this.viewingId = id;
    this.heldId = id;
    this.shelf?.hold(id);
    this.bringIntoView(id, 'center', false);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.reveal.show(
      {
        thing: entry.thing,
        name: shownName(entry),
        home: () => this.shelf?.homeRect(id) ?? null,
        view: { use },
        ...(entry.found || entry.hint === null ? {} : { hint: entry.hint }),
      },
      () => this.landed(id),
    );
  }

  /** A thing is up front just to be looked at (and maybe used), not newly collected. */
  get viewing(): boolean {
    return this.viewingOnly;
  }

  private get viewingOnly(): boolean {
    return this.reveal.active && this.viewingId !== null;
  }

  /**
   * Chooses a cubby: it is ringed, its thing hops round, and the tray says
   * what it can do. `tapped`: a finger or a click chose it, so it also gets the
   * HIGHLIGHT RULE's "you touched it" flash.
   */
  private choose(id: string, tapped = false): void {
    this.selectedId = id;
    this.applyChoice(gameStore.get());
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
    else if (entry.thing.kind === 'secret') where.textContent = entry.thing.secret.done;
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
function sectionThings(category: CuteCategory): (Omit<ShelfEntry, 'found'> & { readonly hint: string })[] {
  switch (category) {
    case 'flower':
      return FLOWER_COLOURS.map((colour) => ({
        id: `flower.${colour}`,
        name: flowerName(colour),
        thing: { kind: 'flower', colour },
        hint: FLOWER_HINT[colour],
      }));
    case 'book':
      return BOOKS.map((book) => ({ id: bookCollectionId(book.id), name: book.title, thing: { kind: 'book', book }, hint: book.hint }));
    case 'secret':
      return SECRETS.map((secret) => ({ id: secret.id, name: secret.name, thing: { kind: 'secret', secret }, hint: secret.hint }));
    case 'selfie':
      return SELFIES.map((secret) => ({ id: secret.id, name: secret.name, thing: { kind: 'secret', secret }, hint: secret.hint, named: true }));
    default:
      return DEX_ITEMS.filter((item) => item.category === category).map((item) => ({
        id: item.id,
        name: item.displayName,
        thing: { kind: 'item', item },
        hint: item.hint,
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
    entries.push({ id: item.id, name: item.displayName, thing: { kind: 'card', id: item.id }, found: true, hint: null });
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
