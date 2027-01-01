import { isTouchDevice } from '../core/device';
import type { ControlOwner } from '../core/input/Controls';
import type { PlayerControls } from '../core/input/PlayerControls';
import { companionsInBackpack, gameStore, type CharacterStore } from '../state';
import { shopItem } from '../world/building/shops/catalogue';
import { iconLabel } from './Hud';
import { hasPicture, thingIconHtml, type IconThing } from './thingIcon';
import { petKeyHtml } from './useKey';

/**
 * **The pets in her backpack, at the top left** (Jim, 25 Dec 2026: *"let's have
 * a third icon in the top-left menu that's a representation of any pets in the
 * backpack, shown as the head of one of them. Then, this opens a drop-down menu
 * of all pets with their heads and clicking one brings it out."*).
 *
 * The button is there only while somebody is in the backpack, last in the row
 * so it comes and goes without moving the others. "Pets" is whatever walks with
 * her, toys too: `companionsInBackpack`, in the store, is the one answer.
 *
 * The list stays open after a choice, so she can call out several, and closes
 * itself when the backpack is empty. The park plays on behind it, so she sees
 * each one hop out; `Controls` gives this menu her controls while it is open.
 */

/** Seconds a held stick or arrow waits before it steps again, first and then after. */
const FIRST_REPEAT = 0.4;
const NEXT_REPEAT = 0.16;
const STICK = 0.5;

interface BagPet {
  readonly uid: string;
  readonly name: string;
  readonly head: IconThing;
}

export interface PetMenuDeps {
  /** Brings this one out: `Parade.bringOut`. */
  bringOut(uid: string): void;
  /** False while something else has the screen or has her. */
  mayOpen(): boolean;
  /** Whose backpack: player one's, where none is given. A child after her has her own menu over her own (`game/session/sessionPets.ts`). */
  readonly store?: CharacterStore;
  /**
   * Whether a press anywhere else on the page shuts it: yes, where nothing is
   * said. No for a child with no pointer of her own (a second child on keys or
   * a controller): what catches that press lies over the whole page, so it took
   * the *other* child's click, in her own half too, shut this child's menu with
   * it and did not walk the child who clicked. She shuts hers as she opened it.
   */
  readonly shutByPressElsewhere?: boolean;
}

export class PetMenu implements ControlOwner {
  readonly name = 'petMenu';
  /** Everything of it, for `Hud.mountPetMenu`: the button, the list under it, and what catches a press elsewhere. */
  readonly root: HTMLElement;
  private readonly button: HTMLButtonElement;
  private readonly elsewhere: HTMLElement;
  private readonly list: HTMLElement;
  private readonly deps: PetMenuDeps;
  private readonly store: CharacterStore;
  private readonly unsubscribe: () => void;

  private pets: readonly BagPet[] = [];
  /** Whose head is on the button. */
  private face: string | null = null;
  private open = false;
  /** Which row the keys or the stick are on; -1 until they are used. */
  private at = -1;
  private pushed = 0;
  private repeatIn = 0;
  /** Everything drawn, so the DOM is only touched on a real change. */
  private signature = '';

  constructor(deps: PetMenuDeps) {
    this.deps = deps;
    this.root = document.createElement('div');
    this.root.className = 'petmenu';

    this.elsewhere = document.createElement('div');
    this.elsewhere.className = 'petmenu-elsewhere';
    this.elsewhere.addEventListener('click', () => this.close());

    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'pill pill--icon pill--pets';
    this.button.setAttribute('aria-expanded', 'false');
    this.button.addEventListener('click', () => {
      this.button.blur();
      this.toggle();
    });

    this.list = document.createElement('div');
    this.list.className = 'petmenu-list';

    if (deps.shutByPressElsewhere ?? true) this.root.append(this.elsewhere);
    this.root.append(this.button, this.list);
    this.show();
    this.store = deps.store ?? gameStore;
    this.unsubscribe = this.store.subscribe(() => this.refresh());
  }

  get isOpen(): boolean {
    return this.open;
  }

  /** `byKey`: opened by a key or a pad button, so its first row is lit ready to choose. */
  toggle(byKey = false): void {
    if (this.open) {
      this.close();
      return;
    }
    if (this.pets.length === 0 || !this.deps.mayOpen()) return;
    this.open = true;
    this.at = byKey ? 0 : -1;
    // Whatever direction is held already is her walking, not a choice.
    this.pushed = byKey ? NaN : 0;
    this.show();
    this.list.scrollTop = 0;
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.show();
  }

  /** Once a frame: shuts it when anything else takes the screen, and fills in a picture that has just been made. */
  update(): void {
    if (this.open && !this.deps.mayOpen()) this.close();
    if (this.pets.length > 0) this.draw();
  }

  /**
   * **Keys and pad, once a frame.** Its own button (B, or the right stick
   * pressed in) opens and shuts it. Open, the movement input goes up and down
   * the list, A or Space brings the lit one out (E, Enter and Y come through
   * `InteractRouter`'s claim, to {@link pressChosen}), and Escape or the pad's
   * B shuts it. True when it had the controls, which `Controls` then silences:
   * not one press of it may walk her or make her hop.
   */
  control(input: PlayerControls, dt: number): boolean {
    if (!this.open) {
      if (!input.justPressed('pets')) return false;
      this.toggle(true);
      if (!this.open) return false;
    } else if (input.justPressed('pets') || input.justPressed('menu') || input.justPressed('cancel')) {
      this.close();
    } else {
      this.steer(input.moveY, dt);
      if (input.justPressed('jump')) this.pressChosen();
    }
    return true;
  }

  /** The stick, d-pad or arrows, up and down the list (`y` is up). */
  private steer(y: number, dt: number): void {
    const push = Math.abs(y) < STICK ? 0 : -Math.sign(y);
    if (Number.isNaN(this.pushed)) {
      if (push !== 0) return;
      this.pushed = 0;
    }
    this.repeatIn -= dt;
    if (push !== 0 && (push !== this.pushed || this.repeatIn <= 0)) {
      this.repeatIn = push === this.pushed ? NEXT_REPEAT : FIRST_REPEAT;
      const last = this.pets.length - 1;
      this.at = this.at < 0 ? 0 : Math.min(last, Math.max(0, this.at + push));
      this.light();
    }
    this.pushed = push;
  }

  /** The use button: brings out the one that is lit, or lights the first. */
  pressChosen(): void {
    const pet = this.pets[this.at];
    if (pet) this.deps.bringOut(pet.uid);
    else {
      this.at = 0;
      this.light();
    }
  }

  dispose(): void {
    this.unsubscribe();
    this.root.remove();
  }

  // -------------------------------------------------------------- internals

  private refresh(): void {
    const before = new Set(this.pets.map((pet) => pet.uid));
    const pets: BagPet[] = [];
    for (const item of companionsInBackpack(this.store.get())) {
      const kind = shopItem(item.id);
      if (kind) pets.push({ uid: item.uid, name: kind.displayName, head: { kind: 'petHead', item: kind } });
    }
    this.pets = pets;
    // The one that has just gone in shows; it stays until it comes out again.
    const newest = pets.filter((pet) => !before.has(pet.uid)).pop();
    if (newest) this.face = newest.uid;
    else if (!pets.some((pet) => pet.uid === this.face)) this.face = pets[pets.length - 1]?.uid ?? null;
    this.at = Math.min(this.at, pets.length - 1);
    if (pets.length === 0) this.open = false;
    this.show();
    this.draw();
  }

  private show(): void {
    this.root.style.display = this.pets.length > 0 ? '' : 'none';
    this.root.dataset.open = this.open ? 'true' : 'false';
    this.button.dataset.active = this.open ? 'true' : 'false';
    this.button.setAttribute('aria-expanded', this.open ? 'true' : 'false');
    this.light();
  }

  private draw(): void {
    let signature = this.face ?? '';
    for (const pet of this.pets) signature += `|${pet.uid}${hasPicture(pet.head) ? '+' : ''}`;
    if (signature === this.signature) return;
    this.signature = signature;

    const face = this.pets.find((pet) => pet.uid === this.face);
    iconLabel(this.button, `Pets in my backpack: ${this.pets.length}`);
    // Never a picture made as she walks: one made behind a cover (`companionThings`), or the paw.
    this.button.innerHTML = thingIconHtml(face?.head ?? null, 'paw', 'small', true) + (isTouchDevice() ? '' : petKeyHtml());

    this.list.replaceChildren(
      ...this.pets.map((pet) => {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'petmenu-pet';
        row.innerHTML = thingIconHtml(pet.head, 'paw', 'small', true);
        const name = document.createElement('span');
        name.textContent = pet.name;
        row.append(name);
        row.addEventListener('click', () => {
          row.blur();
          this.deps.bringOut(pet.uid);
        });
        return row;
      }),
    );
    this.light();
  }

  private light(): void {
    [...this.list.children].forEach((row, index) => {
      const lit = this.open && index === this.at;
      (row as HTMLElement).dataset.padFocus = lit ? 'true' : 'false';
      if (lit) row.scrollIntoView?.({ block: 'nearest' });
    });
  }
}
