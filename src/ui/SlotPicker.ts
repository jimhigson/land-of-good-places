import { screens, workedBy } from '../core/input/Screens';
import { hexToCss } from '../core/palette';
import { kidLookOf } from '../entities/kidLook';
import { stateFromSave, walksInParade, type GameState, type InventoryItem } from '../state';
import type { SaveFile } from '../state/save';
import type { SaveSlot } from '../state/slots';
import { dexEntries } from './CuteODex';
import { iconLabel } from './Hud';
import { catalogueThing, thingIcon } from './thingIcon';
import { iconNameOr, iconSvg, type IconName } from '../core/icons';

/**
 * **"Who's playing?"** — the five saved games, as five big picture cards.
 *
 * Jim, 20 Dec 2026: *"multiple saved games. Like, 5 slots. When coming back to
 * the game, should give the option of which one to resume."* This is the
 * welcome-back screen now: the first thing on screen when there is any game to
 * come back to (`main.ts`'s `boot()`), and what `/slots` opens directly.
 *
 * ## No reading needed
 *
 * Every card is recognisable before a word on it is read: **her own
 * character**, drawn from her own model in what she is wearing
 * (`thingIcon`'s `kid` picture, `entities/kidLook.ts`); her pets' faces; the
 * Cute-o-dex with how many she has found, exactly as its menu pill shows it;
 * and when it was last played as a picture — a sun for today, a moon a
 * night. Her name is there too, because a child can read her own name long
 * before she can read anything else. An empty slot is a big "+".
 *
 * **The whole card is the button.** Tapping it carries on that game, or, on an
 * empty one, starts a new game in it — nothing to aim at but the card itself.
 * The last-played card wears a ▶️ and starts focused, so Enter carries on the
 * game she was just playing; it also answers to `.welcome-keep`, the
 * welcome-back screen's old "Keep playing!", which is what the browser checks
 * press to carry on.
 *
 * ## Deleting a game cannot happen by accident
 *
 * A game is the one thing in the park that cannot be got back, so deleting one
 * takes two deliberate acts. The 🗑️ on a card only *asks*: it swaps the board
 * for a card with her picture on it, whose big, focused button is "Keep it!".
 * The other button has to be **held down** for {@link HOLD_MS} while it fills
 * up; letting go early drains it and nothing happens. A tap, a double tap, a
 * stray palm or a held Enter on the safe button cannot get through.
 *
 * Built before `Game` exists, like the character creator, for the same reason
 * (`main.ts`'s `boot()` comment) — and it reads each save through
 * `stateFromSave`, never `gameStore`, because the store must still be a fresh
 * one if the tap turns out to be a new game.
 */
export interface SlotPickerHandlers {
  /** Carry on the game in `slot`. */
  onResume(slot: SaveSlot): void;
  /** Start a new game in the empty `slot`: character creation. */
  onNew(slot: SaveSlot): void;
  /** Throw away the game in `slot`, for good. */
  onDelete(slot: SaveSlot): void;
}

export interface SlotEntry {
  readonly slot: SaveSlot;
  /** `null` for an empty slot. */
  readonly save: SaveFile | null;
}

/** How long the delete button has to be held down. Long enough to be deliberate, short enough not to be a chore. */
export const HOLD_MS = 2000;

/** How many pet faces a card shows before the rest become "+N". */
const PETS_SHOWN = 3;

/** What a card shows about one game, read once from its save. */
export interface CardFacts {
  readonly name: string;
  readonly state: Readonly<GameState>;
  readonly pets: readonly InventoryItem[];
  readonly morePets: number;
  readonly found: number;
  readonly when: LastPlayed | null;
}

export class SlotPicker {
  private readonly root: HTMLElement;
  private readonly handlers: SlotPickerHandlers;
  private slots: SlotEntry[];
  private lastPlayed: SaveSlot | null;
  private closed = false;
  private closeTimer = 0;
  /** The picture-filling chain — see {@link fillPictures}. */
  private fillHandle = 0;
  private hold: HoldButton | null = null;
  private readonly leaveScreens: () => void;

  constructor(
    container: HTMLElement,
    slots: readonly SlotEntry[],
    lastPlayed: SaveSlot | null,
    handlers: SlotPickerHandlers,
  ) {
    this.slots = [...slots];
    this.lastPlayed = lastPlayed;
    this.handlers = handlers;

    this.root = document.createElement('div');
    this.root.className = 'shop-panel slot-picker';
    this.root.dataset.open = 'true';
    container.append(this.root);
    this.leaveScreens = screens.add({
      name: 'slotPicker',
      root: this.root,
      isOpen: () => !this.closed,
      back: () => {
        if (this.hold) this.showBoard();
      },
    });

    this.showBoard();
  }

  // ---------------------------------------------------------------- board

  private showBoard(): void {
    this.cancelHold();
    const board = document.createElement('div');
    board.className = 'slot-board';

    const title = document.createElement('h2');
    title.className = 'slot-title';
    title.innerHTML = `<span class="emoji" aria-hidden="true">${iconSvg('rainbow')}</span><span>Who’s playing?</span>`;

    const grid = document.createElement('div');
    grid.className = 'slot-grid';
    const pictures: (() => void)[] = [];
    for (const entry of this.slots) grid.append(this.card(entry, pictures));

    board.append(title, grid);
    this.root.replaceChildren(board);
    this.focus('.slot-card[data-last="true"] .slot-play') || this.focus('.slot-play, .slot-new');
    this.fillPictures(pictures);
  }

  private card(entry: SlotEntry, pictures: (() => void)[]): HTMLElement {
    const { card, button, facts } = slotCardFace(entry, entry.slot === this.lastPlayed, pictures);
    if (!facts) {
      button.addEventListener('click', () => this.answer(() => this.handlers.onNew(entry.slot)));
      return card;
    }
    button.addEventListener('click', () => this.answer(() => this.handlers.onResume(entry.slot)));

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'slot-delete';
    iconLabel(remove, `Delete ${facts.name}’s game`);
    remove.innerHTML = `<span class="emoji" aria-hidden="true">${iconSvg('bin')}</span>`;
    remove.addEventListener('click', () => this.showConfirm(entry, facts));

    card.append(remove);
    return card;
  }

  /**
   * The pictures, made a card at a time after the board is on screen: each is
   * a render of a real model (`thingIcon`), and five characters plus their pets
   * made all at once would hold the first frame of the screen back for them.
   */
  private fillPictures(pictures: (() => void)[]): void {
    cancelAnimationFrame(this.fillHandle);
    const next = (): void => {
      const make = pictures.shift();
      if (!make || this.closed) return;
      make();
      this.fillHandle = requestAnimationFrame(next);
    };
    this.fillHandle = requestAnimationFrame(next);
  }

  // ------------------------------------------------------- are you sure?

  private showConfirm(entry: SlotEntry, facts: CardFacts): void {
    if (this.closed) return;
    cancelAnimationFrame(this.fillHandle);
    const card = document.createElement('div');
    card.className = 'shop-card slot-confirm';
    card.style.setProperty('--slot-accent', hexToCss(kidLookOf(facts.state).outfit));

    const portrait = document.createElement('div');
    portrait.className = 'slot-portrait slot-confirm-portrait';
    portrait.append(thingIcon({ kind: 'kid', look: kidLookOf(facts.state) }, 'kid', 'big'));

    const words = document.createElement('div');
    words.className = 'slot-confirm-words';
    const heading = document.createElement('h2');
    heading.className = 'shop-title';
    heading.textContent = `Delete ${facts.name}’s game?`;
    const warning = document.createElement('p');
    warning.textContent = `${facts.name}’s pets and Cute-o-dex go too, for ever.`;
    words.append(heading, warning);

    const keep = document.createElement('button');
    keep.type = 'button';
    keep.className = 'shop-buy slot-keep';
    keep.innerHTML = `<span class="emoji" aria-hidden="true">${iconSvg('heart')}</span><span>Keep it!</span>`;
    keep.addEventListener('click', () => this.showBoard());

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'slot-hold';
    remove.innerHTML =
      '<span class="slot-hold-fill" aria-hidden="true"></span>' +
      `<span class="emoji" aria-hidden="true">${iconSvg('bin')}</span><span>Hold to delete</span>`;
    iconLabel(remove, `Hold to delete ${facts.name}’s game`);
    this.hold = new HoldButton(remove, () => this.deleted(entry.slot));

    const foot = document.createElement('div');
    foot.className = 'shop-foot slot-confirm-foot';
    foot.append(keep, remove);

    card.append(portrait, words, foot);
    this.root.replaceChildren(card);
    // The safe answer takes focus, so Enter here means "no".
    keep.focus();
  }

  private deleted(slot: SaveSlot): void {
    this.handlers.onDelete(slot);
    this.slots = this.slots.map((entry) => (entry.slot === slot ? { slot, save: null } : entry));
    if (this.lastPlayed === slot) this.lastPlayed = null;
    this.showBoard();
  }

  private cancelHold(): void {
    this.hold?.dispose();
    this.hold = null;
  }

  // ------------------------------------------------------------- answering

  private answer(act: () => void): void {
    if (this.closed) return;
    this.closed = true;
    act();
    this.fadeOut();
  }

  /** The `.shop-panel` fade, so this closes like every other overlay. */
  private fadeOut(): void {
    this.root.dataset.open = 'false';
    this.closeTimer = window.setTimeout(() => this.dispose(), 220);
  }

  dispose(): void {
    this.closed = true;
    window.clearTimeout(this.closeTimer);
    cancelAnimationFrame(this.fillHandle);
    this.cancelHold();
    this.leaveScreens();
    this.root.remove();
  }

  private focus(selector: string): boolean {
    const button = this.root.querySelector(selector);
    if (!(button instanceof HTMLElement)) return false;
    button.focus();
    return true;
  }
}

/** One card of "Who's playing?": the card, its one big button, and what it shows of a saved game (null for an empty card). */
export interface SlotCardFace {
  readonly card: HTMLElement;
  readonly button: HTMLButtonElement;
  readonly facts: CardFacts | null;
}

/**
 * **A card's face, with nothing listening to it**: her picture, name, pets,
 * Cute-o-dex and when she last played, or the big "+" of an empty one. The
 * one-player board ({@link SlotPicker}) and the two-marker board
 * (`TwoPlayerPicker.ts`) both draw these, so a game looks the same on both.
 * Each picture is pushed onto `pictures` to be made later, a card at a time.
 */
export function slotCardFace(entry: SlotEntry, isLast: boolean, pictures: (() => void)[]): SlotCardFace {
  const card = document.createElement('div');
  card.className = 'slot-card';
  card.dataset.slot = String(entry.slot);

  if (!entry.save) {
    card.dataset.filled = 'false';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'slot-new';
    iconLabel(button, 'Start a new game');
    button.innerHTML =
      '<span class="slot-plus" aria-hidden="true">+</span>' + '<span class="slot-new-words">New game</span>';
    card.append(button);
    return { card, button, facts: null };
  }

  const facts = cardFacts(entry.save);
  const look = kidLookOf(facts.state);
  card.dataset.filled = 'true';
  card.dataset.last = isLast ? 'true' : 'false';
  card.style.setProperty('--slot-accent', hexToCss(look.outfit));

  const play = document.createElement('button');
  play.type = 'button';
  // `.welcome-keep` on the last-played card: see the class comment.
  play.className = isLast ? 'slot-play welcome-keep' : 'slot-play';
  iconLabel(play, `Play ${facts.name}’s game`);

  const portrait = document.createElement('span');
  portrait.className = 'slot-portrait';
  pictures.push(() => portrait.append(thingIcon({ kind: 'kid', look }, 'kid', 'big')));

  const name = document.createElement('span');
  name.className = 'slot-name';
  name.textContent = facts.name;

  const petRow = document.createElement('span');
  petRow.className = 'slot-pets';
  for (const pet of facts.pets) {
    const face = document.createElement('span');
    face.className = 'slot-pet';
    petRow.append(face);
    pictures.push(() => face.append(thingIcon(catalogueThing(pet.id), iconNameOr(pet.icon))));
  }
  if (facts.morePets > 0) {
    const more = document.createElement('span');
    more.className = 'slot-pet slot-pet--more';
    more.textContent = `+${facts.morePets}`;
    petRow.append(more);
  }
  // The Cute-o-dex count, on the corner of her picture like the menu pill's.
  const dex = document.createElement('span');
  dex.className = 'slot-dex';
  dex.innerHTML = `<span class="emoji" aria-hidden="true">${iconSvg('book')}</span><span>${facts.found}</span>`;
  portrait.append(dex);

  play.append(portrait, name);
  if (facts.pets.length > 0) play.append(petRow);
  if (facts.when) {
    const when = document.createElement('span');
    when.className = 'slot-when';
    when.innerHTML = `<span class="emoji" aria-hidden="true">${iconSvg(facts.when.glyph)}</span><span>${facts.when.words}</span>`;
    play.append(when);
  }
  if (isLast) {
    const badge = document.createElement('span');
    badge.className = 'slot-badge';
    badge.setAttribute('aria-hidden', 'true');
    badge.innerHTML = iconSvg('right');
    play.append(badge);
  }
  card.append(play);
  return { card, button: play, facts };
}

/**
 * A button that does its thing only once held down for {@link HOLD_MS} —
 * finger, mouse, or Space/Enter held on it. Its fill shows how far along the
 * hold is; letting go early drains it and does nothing.
 */
class HoldButton {
  private readonly button: HTMLElement;
  private readonly done: () => void;
  private startedAt = 0;
  private raf = 0;
  private holding = false;
  private finished = false;

  constructor(button: HTMLElement, done: () => void) {
    this.button = button;
    this.done = done;
    button.dataset.holding = 'false';
    button.style.setProperty('--hold', '0');
    button.addEventListener('pointerdown', this.onPointerDown);
    button.addEventListener('pointerup', this.release);
    button.addEventListener('pointercancel', this.release);
    button.addEventListener('pointerleave', this.release);
    workedBy(button, { press: () => this.press(), release: this.release });
    button.addEventListener('blur', this.release);
    // A long press is a context menu on some phones; this one is ours.
    button.addEventListener('contextmenu', this.swallow);
    // A click is not a hold: the button does nothing when merely tapped.
    button.addEventListener('click', this.swallow);
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    event.preventDefault();
    this.button.setPointerCapture?.(event.pointerId);
    this.press();
  };

  private readonly swallow = (event: Event): void => {
    event.preventDefault();
  };

  private press(): void {
    if (this.holding || this.finished) return;
    this.holding = true;
    this.startedAt = performance.now();
    this.button.dataset.holding = 'true';
    const step = (): void => {
      if (!this.holding) return;
      const progress = Math.min(1, (performance.now() - this.startedAt) / HOLD_MS);
      this.button.style.setProperty('--hold', progress.toFixed(3));
      if (progress >= 1) {
        this.holding = false;
        this.finished = true;
        this.done();
        return;
      }
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  private readonly release = (): void => {
    if (!this.holding) return;
    this.holding = false;
    cancelAnimationFrame(this.raf);
    this.button.dataset.holding = 'false';
    this.button.style.setProperty('--hold', '0');
  };

  dispose(): void {
    this.holding = false;
    cancelAnimationFrame(this.raf);
  }
}

/** Everything a card shows, read from `save` through the store's own hydration. */
function cardFacts(save: SaveFile): CardFacts {
  const state = stateFromSave(save);
  // Her companions, the ones walking with her first, one face per kind.
  const seen = new Set<string>();
  const companions: InventoryItem[] = [];
  const walkers = state.inventory.filter((item) => walksInParade(item.kind));
  for (const item of [...walkers.filter((w) => w.following), ...walkers.filter((w) => !w.following)]) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    companions.push(item);
  }
  const found = dexEntries().filter((entry) => state.collection[entry.id]?.discovered).length;
  return {
    name: state.player.name,
    state,
    pets: companions.slice(0, PETS_SHOWN),
    morePets: Math.max(0, companions.length - PETS_SHOWN),
    found,
    when: lastPlayed(save.at, Date.now()),
  };
}

/** When a game was last played, as a picture and a couple of words. */
export interface LastPlayed {
  readonly glyph: IconName;
  readonly words: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * "Last played", the way a six-year-old counts time: a star for just now, the
 * sun for today, the moon for nights since, a calendar for weeks.
 * Calendar days in her own time zone, not 24-hour spans — last night at nine
 * is "Yesterday" at breakfast. `null` for a save that never said when.
 */
export function lastPlayed(at: number, now: number): LastPlayed | null {
  if (!(at > 0)) return null;
  if (now - at < 5 * 60 * 1000) return { glyph: 'star', words: 'Just now' };
  const startOfDay = (time: number): number => {
    const date = new Date(time);
    date.setHours(0, 0, 0, 0);
    return date.getTime();
  };
  // Rounded, so a day with a clock change in it still counts as one.
  const nights = Math.max(0, Math.round((startOfDay(now) - startOfDay(at)) / DAY_MS));
  if (nights === 0) return { glyph: 'sun', words: 'Today' };
  if (nights === 1) return { glyph: 'moon', words: 'Yesterday' };
  if (nights < 7) return { glyph: 'moon', words: `${nights} days ago` };
  if (nights < 14) return { glyph: 'calendar', words: 'Last week' };
  if (nights < 60) return { glyph: 'calendar', words: `${Math.floor(nights / 7)} weeks ago` };
  return { glyph: 'clock', words: 'Ages ago' };
}
