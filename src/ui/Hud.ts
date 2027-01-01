import { gameStore, type CharacterStore, type GameState } from '../state';
import { iconSvg } from '../core/icons';
import { isTouchDevice } from '../core/device';
import { selfieKeyHtml } from './useKey';

/** How long "Controller connected" stays up after a gamepad is plugged in, before it fades (260 ms, `style.css`). */
export const PAD_PILL_SHOWN_MS = 1800;

/**
 * The on-screen overlay: one row of buttons along the top, and the prompts
 * along the bottom.
 *
 * Plain DOM on top of the canvas rather than in-world geometry — it is crisp at
 * every resolution, costs nothing to render, and a six-year-old's tablet can
 * still read it. Styling lives in `src/style.css`.
 *
 * The HUD is a *subscriber*: it never reaches into game systems, it just reacts
 * to the store. Per-frame values that are too noisy for the store (the FPS
 * counter) come in through {@link setFps}.
 *
 * ## The row (no menu any more)
 *
 * The top-left used to be one ☰ button hiding everything behind it (the
 * family: *"All the buttons at the top take up too much space. Hide them
 * behind a single menu button"*). Since then the clock, the park's name, the
 * help, the "Look" pill and the backpack have all gone, which left three
 * things behind it. Jim, 19 December 2026: *"With just three the menu is
 * redundant and simplified, icon-only buttons can show all the time."*
 *
 * So the menu button is gone and its drawer with it. The top-left is one row,
 * always shown: the purse (a count, so it keeps its number), then the
 * Cute-o-dex and the map as **icon-only** buttons — the emoji, a
 * spoken name in `aria-label`, the same name as a `title` for a mouse, and a
 * tap target a six-year-old's thumb can find (`.pill--icon` in `style.css`).
 *
 * The row owns no game state at all — no pause, no input capture, no
 * `uiOpen` — and now it has no open/closed state either, so there is nothing
 * in it that can be left in the wrong position.
 */
export class Hud {
  private readonly root: HTMLElement;
  /** The top row: the purse and the icon buttons. See {@link setMenuAvailable}. */
  private readonly bar: HTMLElement;
  private readonly menu: HTMLElement;
  private readonly moneyPill: HTMLElement;
  private readonly padPill: HTMLElement;
  /** Whether a gamepad was connected last frame, and the timer that fades its pill. */
  private padConnected = false;
  private padPillTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly debugPill: HTMLElement;
  private readonly promptPill: HTMLElement;

  private readonly unsubscribe: () => void;
  private fps = 60;
  /** See {@link setMenuAvailable}. Starts true: she spawns on her own feet. */
  private menuAvailable = true;
  private promptText: string | null = null;

  /** Whose purse and whose debug line: player one's, unless a second child's is given. */
  private readonly store: CharacterStore;

  /**
   * `store`: the player this HUD is for. Player one's by default; a second
   * child's own (`game/hud/PlayerHalves.ts`) shows her purse in her half, and
   * nothing is mounted in its row that would act on player one.
   */
  constructor(container: HTMLElement, store: CharacterStore = gameStore) {
    this.store = store;
    this.root = container;
    this.root.innerHTML = '';

    const top = document.createElement('div');
    top.className = 'hud-bar';
    this.bar = top;

    // One row, always shown. `hud-menu` is also what `ParkMap` looks for when
    // it mounts its own button, so a panel that wants a button in the row says
    // so by name rather than by position. (The Cute-o-dex's has a position,
    // straight after the purse, so the HUD places it: `mountDexPill`.)
    this.menu = document.createElement('div');
    this.menu.className = 'hud-row hud-menu';
    // One element by that id on the page: player one's row, which is the one panels mount into.
    if (store === gameStore) this.menu.id = 'hud-menu';

    this.moneyPill = pill('pill pill--money');

    // There is no "Look" pill any more. Jim, 16 Dec 2026: *"I want the 'look'
    // menu item removing from the menu, and instead should be a
    // walk-in-wardrobe in the player's room"* — her clothes are changed by
    // walking into the wardrobe in her hotel bedroom (`Game.openWardrobe`).

    // There is no "Next day" pill any more either. Jim, 21 Dec 2026: *"let's
    // also remove the 'next day' icon from the main menu"*; and on 1 Jan 2027
    // the rest of it went, *"We can remove next day entirely if it is not
    // possible to reach now"*: nothing in the game skips to tomorrow morning.

    this.menu.append(this.moneyPill);
    top.append(this.menu);

    const bottom = document.createElement('div');
    bottom.className = 'hud-row bottom';

    const hints = document.createElement('div');
    hints.className = 'hint-stack';

    this.padPill = pill('pill pill--pad');
    this.padPill.dataset.connected = 'false';
    this.padPill.innerHTML =
      `<span class="emoji">${iconSvg('pad')}</span><span>Controller connected — left stick to walk!</span>`;

    // "Press E to shop!" — shown only when standing at something you can use.
    this.promptPill = pill('pill pill--prompt');
    this.promptPill.dataset.show = 'false';

    hints.append(this.promptPill, this.padPill);

    this.debugPill = pill('pill pill--soft');
    this.debugPill.style.display = 'none';

    bottom.append(hints, this.debugPill);
    this.root.append(top, bottom);

    this.unsubscribe = store.subscribe((state) => this.render(state));
  }

  /** The row of buttons at the top left, which no action chip may come near (`ActionChips`). */
  get menuRow(): HTMLElement {
    return this.menu;
  }

  setFps(fps: number): void {
    this.fps = fps;
  }

  /**
   * Puts the Cute-o-dex's pill where the backpack's used to be, straight after
   * the purse (Jim, 16 Dec 2026: the Cute-o-dex *"replacing the backpack icon
   * in the menu"*). The pill is the book's own (`CuteODex.pill`); the HUD only
   * owns where it stands, so the menu's order is written in one place.
   */
  mountDexPill(pill: HTMLElement): void {
    this.moneyPill.after(pill);
  }

  /**
   * "Save a selfie" (#1072), after the map: `press` takes one. The camera's
   * key and pad button go on it, as on the Cute-o-dex.
   */
  mountSelfiePill(press: () => void): void {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pill pill--icon pill--map pill--selfie';
    iconLabel(button, 'Save a selfie');
    button.innerHTML = `<span class="emoji" aria-hidden="true">${iconSvg('photo')}</span>${isTouchDevice() ? '' : selfieKeyHtml()}`;
    button.addEventListener('click', () => {
      button.blur();
      press();
    });
    this.menu.append(button);
    this.selfiePill = button;
  }

  private selfiePill: HTMLElement | null = null;
  private selfieAvailable = true;

  /** The selfie button is there only while a press of it would take one. */
  setSelfieAvailable(available: boolean): void {
    if (!this.selfiePill || this.selfieAvailable === available) return;
    this.selfieAvailable = available;
    this.selfiePill.hidden = !available;
    this.showRow();
  }

  /** The pets-in-her-backpack button (`ui/PetMenu.ts`), last in the row: it comes and goes, and must move nothing. */
  mountPetMenu(root: HTMLElement): void {
    this.menu.append(root);
  }

  /**
   * Whether the top row is offered at all — the purse and every button in it.
   * False while an attraction has her (issue #404).
   *
   * Jim, 30 August 2026: *"There are times when the menu button is not
   * appropriate, nor the map. The menu button should only show during normal
   * gameplay. It should hide during attractions."* The menu button has gone
   * since (19 December 2026) but the rule has not: the row it became hides
   * the same way.
   *
   * ## Why this hides the row and not each button
   *
   * `this.menu` is where every panel that wants a button mounts one by name —
   * `ParkMap` appends into it from outside this file, and `CuteODex`'s pill
   * is placed in it by `mountDexPill`. Hiding the row therefore takes the map
   * away too, and takes away **any button added there in future** without its
   * author knowing this rule exists. Hiding each button would have been a list
   * to keep in step by hand.
   *
   * The map was *already* refused mid-ride (`ParkMap.openMap`'s `blocked()`
   * dependency, and the `M` key goes through the same `toggle`). What this
   * adds is that its button is not sitting there pressable and inert: a button
   * that does nothing when a six-year-old presses it reads as the game being
   * broken. So it hides rather than greys out — the same choice the money
   * pill already makes.
   *
   * Called every frame from `Game.tick`, so it short-circuits when nothing has
   * changed, for the reason every per-frame setter here does:
   * re-asserting a derived fact every frame is what stops it drifting.
   */
  setMenuAvailable(available: boolean): void {
    if (this.menuAvailable === available) return;
    this.menuAvailable = available;
    this.showRow();
  }

  /** On a ride the selfie button may be there by itself (Jim, 30 Dec 2026), and nothing else of the row with it. */
  private showRow(): void {
    const alone = !this.menuAvailable && this.selfiePill !== null && this.selfieAvailable;
    this.menu.style.display = this.menuAvailable || alone ? '' : 'none';
    this.bar.classList.toggle('hud-bar--selfie', alone);
  }

  /**
   * The little "you can use this" line. Pass `null` to clear it.
   *
   * Called every frame by whoever is watching the player's surroundings, so it
   * short-circuits when the text has not changed.
   */
  setPrompt(text: string | null): void {
    if (text === this.promptText) return;
    this.promptText = text;
    this.promptPill.dataset.show = text ? 'true' : 'false';
    if (text) this.promptPill.innerHTML = `<span class="emoji">${iconSvg('sparkle')}</span><span>${escapeHtml(text)}</span>`;
  }

  /**
   * The controller hint: shown for a moment when a gamepad is plugged in, then
   * faded (Jim, 4 December: it should "only last a moment"), and gone at once
   * if it is unplugged. Called every frame; it acts only on a change.
   */
  setGamepadConnected(connected: boolean): void {
    if (connected === this.padConnected) return;
    this.padConnected = connected;
    if (this.padPillTimer !== null) clearTimeout(this.padPillTimer);
    this.padPillTimer = null;
    this.padPill.dataset.connected = connected ? 'true' : 'false';
    if (connected) {
      this.padPillTimer = setTimeout(() => {
        this.padPillTimer = null;
        this.padPill.dataset.connected = 'false';
      }, PAD_PILL_SHOWN_MS);
    }
  }

  /** Refreshes the debug line. Cheap enough to call every frame when visible. */
  updateDebug(lines: readonly string[]): void {
    if (!this.store.get().debugOverlay) {
      if (this.debugPill.style.display !== 'none') this.debugPill.style.display = 'none';
      return;
    }
    this.debugPill.style.display = '';
    this.debugPill.textContent = `${this.fps.toFixed(0)} fps · ${lines.join(' · ')}`;
  }

  dispose(): void {
    if (this.padPillTimer !== null) clearTimeout(this.padPillTimer);
    this.unsubscribe();
    this.root.innerHTML = '';
  }

  // -------------------------------------------------------------- internals

  private render(state: GameState): void {
    // Money only means anything once it can run out (mayhem mode) — in normal
    // mode there is no number worth showing, so the pill is hidden entirely
    // rather than saying "Lots!".
    this.moneyPill.style.display = state.moneyIsFinite ? '' : 'none';
    if (state.moneyIsFinite) {
      this.moneyPill.innerHTML = `<span class="emoji">${iconSvg('coin')}</span><span>${state.money}</span>`;
    }
  }
}

/**
 * Names an icon-only button: `aria-label` for a screen reader, `title` for
 * the tooltip a mouse gets on hover. The one place both are written, so they
 * cannot say different things. Used by the HUD's own button and by the
 * buttons other panels mount into its row (`CuteODex`, `ParkMap`).
 */
export function iconLabel(button: HTMLElement, label: string): void {
  button.setAttribute('aria-label', label);
  button.title = label;
}

function pill(className: string): HTMLElement {
  const element = document.createElement('div');
  element.className = className;
  return element;
}

function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ?? character,
  );
}
