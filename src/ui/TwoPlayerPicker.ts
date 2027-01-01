import './twoPlayerSelect.css';
import { iconSvg } from '../core/icons';
import { Pushes } from '../game/setup/deviceBoard';
import type { PlaySetup, Seat } from '../game/setup/playSetup';
import { pointerKind, type BothSeats, type SeatFrame } from '../game/setup/seatControls';
import { bothReady, chooseCard, moveMarker, openMarkers, pointAtCard, pointerSeat, pressCard, unchooseCard, type Markers } from '../game/setup/slotMarkers';
import type { SaveSlot } from '../state/slots';
import { iconLabel } from './Hud';
import { slotCardFace, type SlotEntry } from './SlotPicker';

/**
 * **"Who's playing?" for two**: the same five cards, and a marker for each
 * child.
 *
 * Jim, 1 January 2027: *"The character select would then be two markers for
 * which to choose"*; *"it needs to be more obvious who is selecting, show
 * 'player 1' or 'player 2' on the selected rectangles, and also on the mouse
 * pointer"*; *"slot selection should only exit in 2p mode when both have
 * chosen"*.
 *
 * ## What a child sees
 *
 * Her marker is a frame in her colour round the card she is on (pink for
 * player one, blue for player two, as on the device screen), with a tag on it
 * that says "Player 1" or "Player 2". When she chooses, the frame goes solid,
 * the tag gets a tick and the strip at the bottom says she is ready. The two
 * are never on one card.
 *
 * ## How each works hers
 *
 * **With her own things only** (`game/setup/seatControls.ts`): her stick,
 * d-pad, arrows or WASD move her marker, her use button (A, Space, Enter)
 * chooses, and B or Escape backs out of having chosen, or, with nothing
 * chosen, goes back to the screen before. The mouse is player one's: the card
 * it is over is where her marker is, and a click chooses it. A finger is the
 * same for whoever has the touch screen; where they have a half of it each
 * the two take turns (`pointerSeat`).
 *
 * It goes on a moment after both have chosen, so the second child sees her
 * own tick, and either can still back out in that moment.
 *
 * Deleting a game is not here: it is a one-child thing with a hold to be
 * sure, and is on the one-player board (`SlotPicker.ts`).
 */
export interface PlayerPick {
  readonly slot: SaveSlot;
  /** An empty card: she makes somebody for it. */
  readonly fresh: boolean;
}

export interface TwoPlayerPickerHandlers {
  onBoth(picks: readonly [PlayerPick, PlayerPick]): void;
  /** Back to the screen before. */
  onBack(): void;
  /**
   * What the mouse pointer says while this is open ("Player 1"), null when it
   * shuts. The drawn pointers are `mp/w2-cursors`' (`setPointerBadge`): until
   * that branch is joined to this one nothing is passed, and nothing is said.
   */
  readonly pointerBadge?: (words: string | null) => void;
}

/** How long both ticks are shown before it goes on. */
const GO_AFTER_MS = 650;
const NAME = ['Player 1', 'Player 2'] as const;

export class TwoPlayerPicker {
  private readonly root: HTMLElement;
  private readonly setup: PlaySetup;
  private readonly slots: readonly SlotEntry[];
  private readonly handlers: TwoPlayerPickerHandlers;
  private readonly cards: HTMLElement[] = [];
  private readonly tags: [HTMLElement, HTMLElement];
  private readonly chips: [HTMLElement, HTMLElement];
  private readonly pushes = new Pushes();
  private readonly stopFrames: () => void;
  private markers: Markers;
  private closed = false;
  private goTimer = 0;
  private fillHandle = 0;

  constructor(container: HTMLElement, slots: readonly SlotEntry[], lastPlayed: SaveSlot | null, setup: PlaySetup, seats: BothSeats, handlers: TwoPlayerPickerHandlers) {
    this.setup = setup;
    this.slots = slots;
    this.handlers = handlers;
    this.markers = openMarkers(
      slots.map((entry) => entry.save !== null),
      lastPlayed === null ? null : slots.findIndex((entry) => entry.slot === lastPlayed),
    );

    this.root = document.createElement('div');
    this.root.className = 'shop-panel slot-picker slot-picker--two';
    this.root.dataset.open = 'true';

    const board = document.createElement('div');
    board.className = 'slot-board';
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'device-back';
    back.tabIndex = -1;
    back.innerHTML = `<span class="emoji" aria-hidden="true">${iconSvg('before')}</span>`;
    iconLabel(back, 'Back');
    back.addEventListener('click', () => this.back());
    const title = document.createElement('h2');
    title.className = 'slot-title';
    title.innerHTML = `<span class="emoji" aria-hidden="true">${iconSvg('rainbow')}</span><span>Who’s playing?</span>`;

    const grid = document.createElement('div');
    grid.className = 'slot-grid';
    const pictures: (() => void)[] = [];
    slots.forEach((entry, index) => {
      const { card, button } = slotCardFace(entry, false, pictures);
      // Nobody's focus: each marker is moved by its own child's things.
      button.tabIndex = -1;
      button.addEventListener('click', (event) => this.pressed(index, event));
      button.addEventListener('pointermove', (event) => this.pointed(index, event));
      this.cards.push(card);
      grid.append(card);
    });

    this.tags = [this.tag(0), this.tag(1)];
    this.chips = [this.chip(0), this.chip(1)];
    const strip = document.createElement('div');
    strip.className = 'slot-seats';
    strip.append(...this.chips);

    board.append(back, title, grid, strip);
    this.root.append(board);
    container.append(this.root);
    this.show();
    this.fillPictures(pictures);
    const mouseSeat = setup.devices[1]?.mouse ? 1 : 0;
    handlers.pointerBadge?.(NAME[mouseSeat]);
    this.stopFrames = seats.eachFrame((frame) => this.frame(seats, frame));
  }

  // ------------------------------------------------------------ each frame

  private frame(seats: BothSeats, frame: SeatFrame): void {
    if (this.closed) return;
    let next = this.markers;
    let left: Seat | null = null;
    for (const { seat, input } of seats.seats) {
      const dx = this.pushes.read(seat, input.moveX);
      // Up is positive on a stick; down the rows is positive here.
      const dy = this.pushes.read(seat + 2, -input.moveY);
      if (dx !== 0 || dy !== 0) next = moveMarker(next, seat, Math.abs(dx) >= Math.abs(dy) ? dx : 0, Math.abs(dx) >= Math.abs(dy) ? 0 : dy, this.cards.length, this.columns());
      if (input.justPressed('cancel') || input.justPressed('menu')) {
        const backedOut = unchooseCard(next, seat);
        if (backedOut === next) left = seat;
        next = backedOut;
      } else if (frame.used[seat]) next = chooseCard(next, seat);
    }
    if (left !== null && next === this.markers) {
      this.back();
      return;
    }
    this.change(next);
  }

  /** How many cards to a row, as they are drawn: five in a row on a wide screen, two on a tall one. */
  private columns(): number {
    const top = this.cards[0]?.offsetTop;
    return Math.max(1, this.cards.filter((card) => card.offsetTop === top).length);
  }

  // ------------------------------------------------- the mouse and fingers

  private pressed(card: number, event: MouseEvent): void {
    (event.currentTarget as HTMLElement).blur();
    // A key on a button is not a press of it here: keys are their own child's.
    if (this.closed || event.detail === 0) return;
    const seat = pointerSeat(this.setup, this.markers, pointerKind((event as PointerEvent).pointerType ?? 'mouse'), card);
    if (seat !== null) this.change(pressCard(this.markers, seat, card));
  }

  /** The mouse over a card: its child's marker is there. */
  private pointed(card: number, event: PointerEvent): void {
    if (this.closed || event.pointerType !== 'mouse') return;
    const seat = pointerSeat(this.setup, this.markers, 'mouse', card);
    if (seat !== null) this.change(pointAtCard(this.markers, seat, card));
  }

  // --------------------------------------------------------------- drawing

  private tag(seat: Seat): HTMLElement {
    const tag = document.createElement('span');
    tag.className = 'slot-tag';
    tag.dataset.seat = String(seat);
    tag.innerHTML = `<span class="slot-tag-tick" aria-hidden="true">${iconSvg('ok')}</span><span>${NAME[seat]}</span>`;
    return tag;
  }

  private chip(seat: Seat): HTMLElement {
    const chip = document.createElement('div');
    chip.className = 'slot-seat';
    chip.dataset.seat = String(seat);
    chip.setAttribute('role', 'status');
    return chip;
  }

  private change(next: Markers): void {
    if (next === this.markers) return;
    this.markers = next;
    this.show();
    window.clearTimeout(this.goTimer);
    if (bothReady(next)) this.goTimer = window.setTimeout(() => this.go(), GO_AFTER_MS);
  }

  private show(): void {
    const { at, ready } = this.markers;
    this.cards.forEach((card, index) => {
      const seat = at[0] === index ? 0 : at[1] === index ? 1 : null;
      if (seat === null) {
        delete card.dataset.marker;
        delete card.dataset.chosen;
        return;
      }
      card.dataset.marker = String(seat);
      card.dataset.chosen = String(ready[seat]);
      const tag = this.tags[seat];
      tag.dataset.chosen = String(ready[seat]);
      if (tag.parentElement !== card) card.append(tag);
    });
    for (const seat of [0, 1] as const) {
      const entry = this.slots[at[seat]];
      const chip = this.chips[seat];
      chip.dataset.chosen = String(ready[seat]);
      const words = ready[seat] ? 'is ready!' : entry?.save ? 'pick who you are' : 'pick a card';
      chip.innerHTML = `<span class="emoji" aria-hidden="true">${iconSvg(ready[seat] ? 'ok' : 'kid')}</span><span><b>${NAME[seat]}</b> ${words}</span>`;
    }
  }

  /** The pictures, a card at a time after the board is up: as `SlotPicker.fillPictures`. */
  private fillPictures(pictures: (() => void)[]): void {
    const next = (): void => {
      const make = pictures.shift();
      if (!make || this.closed) return;
      make();
      this.fillHandle = requestAnimationFrame(next);
    };
    this.fillHandle = requestAnimationFrame(next);
  }

  // ---------------------------------------------------------------- leaving

  private go(): void {
    if (this.closed || !bothReady(this.markers)) return;
    const pick = (seat: Seat): PlayerPick => {
      const entry = this.slots[this.markers.at[seat]]!;
      return { slot: entry.slot, fresh: entry.save === null };
    };
    const picks = [pick(0), pick(1)] as const;
    this.dispose();
    this.handlers.onBoth(picks);
  }

  private back(): void {
    if (this.closed) return;
    this.dispose();
    this.handlers.onBack();
  }

  dispose(): void {
    if (this.closed) return;
    this.closed = true;
    window.clearTimeout(this.goTimer);
    cancelAnimationFrame(this.fillHandle);
    this.stopFrames();
    this.handlers.pointerBadge?.(null);
    this.root.remove();
  }
}
