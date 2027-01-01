import './twoPlayerSelect.css';
import { iconSvg } from '../core/icons';
import { hexToCss } from '../core/palette';
import { kidLookOf } from '../entities/kidLook';
import type { PlaySetup, Seat } from '../game/setup/playSetup';
import { ownsPointer, pointerKind, type BothSeats } from '../game/setup/seatControls';
import { CharacterStore, stateFromSave, type CharacterCreationChoice, type GameState } from '../state';
import type { SaveFile } from '../state/save';
import { CharacterCreation } from './CharacterCreation';
import { thingIcon } from './thingIcon';

/**
 * **Making a character in her half of the screen**, and two at once.
 *
 * Jim, 1 January 2027: *"if going into a new character the character creation
 * goes into the player's split"*, and *"should show character creation screen
 * as split-screen so both players can do it, if creating new characters"*.
 *
 * The screen is in halves the way the park will be: on its longer side,
 * player one's first (left, or top on a tall screen). A child who chose an
 * empty card has the whole creator in her half (`CharacterCreation`'s
 * `seat`); a child who chose a saved game has her own character there,
 * waiting. A child who has finished making hers waits the same way, so it is
 * plain who is ready and who is still choosing. It goes on when nobody is
 * still making anybody.
 *
 * ## Each half is its own child's
 *
 * - Her creator's buttons are worked by her controls only (`seatControls`).
 * - A press with the mouse, or a finger, in a half that is not its child's
 *   is swallowed here before anything in the half hears it: the mouse is
 *   player one's, and the pointer over player two's half says so.
 * - The browser's one focus is the keyboard's child's. A press in the other
 *   child's half never takes it (she would stop the first mid-name).
 */
export interface HalfPlan {
  /** She chose an empty card: she makes somebody. */
  readonly fresh: boolean;
  /** Her saved game, when she chose one. */
  readonly save: SaveFile | null;
}

export interface SplitCreatorsHandlers {
  /** Whom each made; null for a child who carries on a saved game. */
  onDone(made: readonly [CharacterCreationChoice | null, CharacterCreationChoice | null]): void;
}

/** How long the last "ready" is shown before it goes on. */
const GO_AFTER_MS = 700;
const NAME = ['Player 1', 'Player 2'] as const;
const GUARDED = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel', 'touchstart', 'touchend'] as const;

export class SplitCreators {
  private readonly root: HTMLElement;
  private readonly creators: (CharacterCreation | null)[] = [null, null];
  private readonly made: [CharacterCreationChoice | null, CharacterCreationChoice | null] = [null, null];
  private readonly waiting: [boolean, boolean];
  private readonly handlers: SplitCreatorsHandlers;
  private goTimer = 0;
  private closed = false;

  constructor(container: HTMLElement, plans: readonly [HalfPlan, HalfPlan], setup: PlaySetup, seats: BothSeats, handlers: SplitCreatorsHandlers) {
    this.handlers = handlers;
    this.waiting = [!plans[0].fresh, !plans[1].fresh];
    this.root = document.createElement('div');
    this.root.className = 'select-split';
    container.append(this.root);

    for (const seat of [0, 1] as const) {
      const plan = plans[seat];
      const controls = seats.seats[seat];
      const half = document.createElement('section');
      half.className = 'select-half';
      half.dataset.seat = String(seat);
      half.dataset.mouse = String(ownsPointer(setup, seat, 'mouse'));
      // Nothing that points is hers: the mouse passing over lights nothing up here.
      half.dataset.pointed = String(ownsPointer(setup, seat, 'mouse') || ownsPointer(setup, seat, 'touch'));
      half.setAttribute('aria-label', NAME[seat]);
      const body = document.createElement('div');
      body.className = 'select-half-body';
      const tag = document.createElement('div');
      tag.className = 'select-half-tag';
      tag.innerHTML = `<span class="emoji" aria-hidden="true">${iconSvg('kid')}</span><span>${NAME[seat]}</span>`;
      half.append(body, tag);
      this.root.append(half);
      this.guard(half, setup, seat, controls.choice.keyboard);

      if (!plan.fresh) {
        if (plan.save) body.append(waitingCard(seat, stateFromSave(plan.save)));
        continue;
      }
      this.creators[seat] = new CharacterCreation(body, {
        seat: { index: seat, screens: controls.screens, keyboard: controls.choice.keyboard },
        onComplete: (choice) => {
          this.made[seat] = choice;
          this.waiting[seat] = true;
          this.creators[seat] = null;
          // Whom she made, as her own store would hold her: the same picture her card will have.
          const hers = new CharacterStore();
          hers.completeCharacterCreation(choice);
          body.append(waitingCard(seat, hers.get()));
          this.settle();
        },
      });
    }
    this.settle();
  }

  /** Keeps presses that are not `seat`'s out of her half, and the focus where it belongs. */
  private guard(half: HTMLElement, setup: PlaySetup, seat: Seat, keyboard: boolean): void {
    // A mouse event that is not a pointer event says nothing of what made it: the pointer press before it does.
    let kind: 'mouse' | 'touch' = 'mouse';
    const listener = (event: Event): void => {
      const type = (event as PointerEvent).pointerType;
      if (typeof type === 'string' && type !== '') kind = pointerKind(type);
      else if (event.type.startsWith('touch')) kind = 'touch';
      // A press made by a key or by her own controls (`element.click()`) is not a pointer's.
      else if (event.type === 'click' && (event as MouseEvent).detail === 0) return;
      if (!ownsPointer(setup, seat, kind)) {
        event.stopPropagation();
        event.preventDefault();
      } else if (!keyboard && event.type === 'mousedown') {
        // Hers, but the focus is not: the press still presses.
        event.preventDefault();
      }
    };
    for (const each of GUARDED) half.addEventListener(each, listener, { capture: true, passive: false });
  }

  private settle(): void {
    window.clearTimeout(this.goTimer);
    if (this.closed || !this.waiting[0] || !this.waiting[1]) return;
    this.goTimer = window.setTimeout(() => {
      if (this.closed) return;
      const made = [this.made[0], this.made[1]] as const;
      this.dispose();
      this.handlers.onDone(made);
    }, GO_AFTER_MS);
  }

  dispose(): void {
    if (this.closed) return;
    this.closed = true;
    window.clearTimeout(this.goTimer);
    for (const creator of this.creators) creator?.dispose();
    this.root.remove();
  }
}

/** Her character, her name and "is ready!": what a half shows while the other child is still choosing. */
function waitingCard(seat: Seat, state: Readonly<GameState>): HTMLElement {
  const look = kidLookOf(state);
  const card = document.createElement('div');
  card.className = 'select-waiting';
  card.style.setProperty('--slot-accent', hexToCss(look.outfit));
  const portrait = document.createElement('span');
  portrait.className = 'slot-portrait select-waiting-portrait';
  portrait.append(thingIcon({ kind: 'kid', look }, 'kid', 'big'));
  const name = document.createElement('span');
  name.className = 'slot-name';
  name.textContent = state.player.name;
  const ready = document.createElement('span');
  ready.className = 'select-waiting-ready';
  ready.setAttribute('role', 'status');
  ready.innerHTML = `<span class="emoji" aria-hidden="true">${iconSvg('ok')}</span><span>${NAME[seat]} is ready!</span>`;
  card.append(portrait, name, ready);
  return card;
}
