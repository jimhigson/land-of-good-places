import { gameStore, type GameState } from '../state';

/** How long "Controller connected" stays up after a gamepad is plugged in, before it fades (260 ms, `style.css`). */
export const PAD_PILL_SHOWN_MS = 1800;

/**
 * The on-screen overlay: one menu button, the things behind it, and the
 * prompts along the bottom.
 *
 * Plain DOM on top of the canvas rather than in-world geometry — it is crisp at
 * every resolution, costs nothing to render, and a six-year-old's tablet can
 * still read it. Styling lives in `src/style.css`.
 *
 * The HUD is a *subscriber*: it never reaches into game systems, it just reacts
 * to the store. Per-frame values that are too noisy for the store (the FPS
 * counter) come in through {@link setFps}.
 *
 * ## The menu (GAME_DESIGN.md, "The top bar takes too much space")
 *
 * The family: *"All the buttons at the top take up too much space. Hide them
 * behind a single menu button that expands to show them. The clock icon isn't
 * even useful so remove it entirely."*
 *
 * So the top-left is now **one** button. Pressing it drops the purse, the
 * backpack, the Cute-o-dex and the map out underneath it; pressing
 * it again, pressing any of them, or touching anything else puts them away.
 * The clock is **gone** — not moved in here, deleted, along with
 * `Hud.setClock` and its call site. The day/night cycle itself is untouched;
 * `DayNight.formatClock()` survives for the debug line and for whatever wants
 * it later.
 *
 * The park's name and the controls help are gone too (Jim, 16 December 2026:
 * *"there's also a menu item that says 'Land of Good Places' that does nothing
 * and can be removed. Help can also be removed from the menu."*). The name was
 * a label in a drawer of buttons, so a child pressed it and nothing happened;
 * the help was the only way to its panel, so the panel went with it.
 *
 * **The menu owns no game state at all** — no pause, no input capture, no
 * `uiOpen`. That is deliberate, and it is the lesson of the backpack bug that
 * once left taps, hops and the camera dead after a panel closed: the fix there
 * was `Shopping.syncPaused` re-deriving pause from `uiOpen` every frame rather
 * than toggling it at each call site, and the same principle taken one step
 * further says a dropdown that pauses nothing cannot leave anything paused.
 * The one flag it does own, {@link menuOpen}, is written to the DOM in exactly
 * one place ({@link applyMenu}) so the button, its `aria-expanded` and the
 * panel can never disagree either.
 *
 * The panel is `visibility: hidden` when closed, not merely transparent, so
 * the pills inside it — which carry `pointer-events: auto` of their own —
 * cannot swallow a tap meant for the park.
 */
export class Hud {
  private readonly root: HTMLElement;
  private readonly menu: HTMLElement;
  private readonly menuButton: HTMLButtonElement;
  private readonly menuItems: HTMLElement;
  private readonly moneyPill: HTMLElement;
  private readonly padPill: HTMLElement;
  /** Whether a gamepad was connected last frame, and the timer that fades its pill. */
  private padConnected = false;
  private padPillTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly debugPill: HTMLElement;
  private readonly backpackButton: HTMLButtonElement;
  private readonly lookButton: HTMLButtonElement;
  private readonly nextDayButton: HTMLButtonElement;
  private readonly promptPill: HTMLElement;

  private readonly unsubscribe: () => void;
  private fps = 60;
  private menuOpen = false;
  private backpackHandler: (() => void) | null = null;
  private lookHandler: (() => void) | null = null;
  private nextDayHandler: (() => void) | null = null;
  /** See {@link setLookAvailable}. Starts true: she spawns on her own feet. */
  private lookAvailable = true;
  /** See {@link setMenuAvailable}. Starts true: she spawns on her own feet. */
  private menuAvailable = true;
  private promptText: string | null = null;

  constructor(container: HTMLElement) {
    this.root = container;
    this.root.innerHTML = '';

    const top = document.createElement('div');
    top.className = 'hud-bar';

    // One button, and everything else tucked behind it.
    this.menu = document.createElement('div');
    this.menu.className = 'hud-menu';
    this.menu.dataset.open = 'false';

    this.menuButton = document.createElement('button');
    this.menuButton.type = 'button';
    // A real `<button>`, so GAME_DESIGN.md's HIGHLIGHT RULE covers it for
    // nothing: the rainbow hover/focus outline and pointer cursor come from
    // the global rule in `style.css`, and the activation flash from the
    // delegated listener in `ui/TapBurst.ts`.
    this.menuButton.className = 'pill pill--menu is-new';
    this.menuButton.setAttribute('aria-controls', 'hud-menu-items');
    this.menuButton.addEventListener('click', (event) => {
      event.stopPropagation();
      // Deliberately NOT blurred, unlike the pills that open a panel: this one
      // is a toggle, and a keyboard player has to be able to press it again to
      // put the menu away. A tap leaves no visible ring — `:focus-visible`
      // only lights up for keyboard focus.
      this.setMenuOpen(!this.menuOpen);
    });
    this.menuButton.addEventListener(
      'animationend',
      () => this.menuButton.classList.remove('is-new'),
      { once: true },
    );

    // Carries `hud-row` as well as its own class so it keeps the pill spacing
    // the top row always had — and `hud-menu-items` is what `CuteODex` and
    // `ParkMap` look for when they mount their own pills, so a panel that
    // wants a pill in the menu says so by name rather than by position.
    this.menuItems = document.createElement('div');
    this.menuItems.className = 'hud-row hud-menu-items';
    this.menuItems.id = 'hud-menu-items';
    // Choosing something is also "I am done with the menu". Delegated, so the
    // pills mounted later by other panels are covered without them knowing.
    this.menuItems.addEventListener('click', () => this.setMenuOpen(false));

    this.moneyPill = pill('pill pill--money');

    // The backpack is the one HUD element you can press. It is a real button so
    // that a finger, a mouse and a screen reader all get the same thing; the
    // handler is injected, because the HUD still knows nothing about the game.
    this.backpackButton = document.createElement('button');
    this.backpackButton.type = 'button';
    this.backpackButton.className = 'pill pill--backpack';
    this.backpackButton.setAttribute('aria-label', 'Open my backpack');
    this.backpackButton.addEventListener('click', () => {
      this.backpackButton.blur();
      this.backpackHandler?.();
    });

    // "Change how I look" — reopens the character creator over the running
    // park. Requested directly, mid-session, on 31 July 2026: a child picks a
    // hairdo once at the very start and has no way back to that screen ever
    // again otherwise. The handler is injected exactly like the backpack's,
    // for the same reason — the HUD still knows nothing about the game, only
    // that something wants to hear about a tap.
    this.lookButton = document.createElement('button');
    this.lookButton.type = 'button';
    this.lookButton.className = 'pill pill--look';
    this.lookButton.setAttribute('aria-label', 'Change how I look');
    this.lookButton.innerHTML = '<span class="emoji">🪞</span><span>Look</span>';
    this.lookButton.addEventListener('click', () => {
      this.lookButton.blur();
      this.lookHandler?.();
    });

    // "Next day" — a way out of anywhere (Jim, 17 Oct 2026: *"a 'manual
    // rescue' feature like in the menu an option that says 'next day' and then
    // you wake up in the hotel bed"*). Wherever she is and whatever she is
    // stuck in, it is tomorrow morning and she wakes up in her own bed. The
    // handler is injected like the backpack's: the HUD knows nothing about
    // beds.
    this.nextDayButton = document.createElement('button');
    this.nextDayButton.type = 'button';
    this.nextDayButton.className = 'pill pill--next-day';
    this.nextDayButton.setAttribute('aria-label', 'Next day: wake up in your bed');
    this.nextDayButton.innerHTML = '<span class="emoji">🌅</span><span>Next day</span>';
    this.nextDayButton.addEventListener('click', () => {
      this.nextDayButton.blur();
      this.nextDayHandler?.();
    });

    this.menuItems.append(
      this.moneyPill,
      this.backpackButton,
      this.lookButton,
      this.nextDayButton,
    );
    this.menu.append(this.menuButton, this.menuItems);
    top.append(this.menu);
    this.applyMenu();

    const bottom = document.createElement('div');
    bottom.className = 'hud-row bottom';

    const hints = document.createElement('div');
    hints.className = 'hint-stack';

    this.padPill = pill('pill pill--pad');
    this.padPill.dataset.connected = 'false';
    this.padPill.innerHTML =
      '<span class="emoji">🎮</span><span>Controller connected — left stick to walk!</span>';

    // "Press E to shop!" — shown only when standing at something you can use.
    this.promptPill = pill('pill pill--prompt');
    this.promptPill.dataset.show = 'false';

    hints.append(this.promptPill, this.padPill);

    this.debugPill = pill('pill pill--soft');
    this.debugPill.style.display = 'none';

    bottom.append(hints, this.debugPill);
    this.root.append(top, bottom);

    // Tapping/clicking anywhere that isn't the menu closes it — "tap
    // elsewhere", and just as much "start playing": the very next tap-to-walk
    // on the canvas reaches this listener too, since it is not stopped or
    // prevented here.
    document.addEventListener('pointerdown', this.onOutsidePointerDown, true);

    this.unsubscribe = gameStore.subscribe((state) => this.render(state));
  }

  setFps(fps: number): void {
    this.fps = fps;
  }

  /** Who to tell when the backpack pill is pressed. */
  setBackpackHandler(handler: () => void): void {
    this.backpackHandler = handler;
  }

  /** Who to tell when the "Look" pill is pressed. */
  setLookHandler(handler: () => void): void {
    this.lookHandler = handler;
  }

  /** Who to tell when the "Next day" pill is pressed. */
  setNextDayHandler(handler: () => void): void {
    this.nextDayHandler = handler;
  }

  /**
   * Whether the "Look" pill is offered at all — hidden outright while she is
   * on a ride or up a tree, the same way the money pill is hidden in normal
   * mode rather than greyed out.
   *
   * Changing her look rebuilds the player's model in place
   * (`Player.replaceModel`), and a ride or a climb has already written state
   * onto the model she is *currently* wearing: `RailRace` scales it up on
   * boarding, and `TreeClimbing` holds a list of the very body parts it hid to
   * leave only her head showing through the leaves. A brand-new model has
   * neither, so it would ride at the wrong size or pop its whole body out of
   * the canopy. Offering the pill only when she is on her own two feet is far
   * cheaper, and far harder to get wrong later, than teaching every ride to
   * re-apply itself to a model that changed underneath it.
   *
   * Called every frame, so it short-circuits when nothing has changed.
   */
  setLookAvailable(available: boolean): void {
    if (this.lookAvailable === available) return;
    this.lookAvailable = available;
    this.lookButton.style.display = available ? '' : 'none';
  }

  /**
   * Whether the menu is offered at all — the button **and** everything behind
   * it. False while an attraction has her (issue #404).
   *
   * Jim, 30 August 2026: *"There are times when the menu button is not
   * appropriate, nor the map. The menu button should only show during normal
   * gameplay. It should hide during attractions."*
   *
   * ## Why this hides the drawer and not the button
   *
   * `this.menu` is the button *and* `hud-menu-items`, and `hud-menu-items` is
   * where every panel that wants a pill mounts one by name — `ParkMap` and
   * `CuteODex` both append into it from outside this file. Hiding the parent
   * therefore takes the map away with the button, which is the other half of
   * what Jim asked for, and takes away **any pill added there in future**
   * without that pill's author knowing this rule exists. Hiding
   * `this.menuButton` alone would have left the drawer's own contents as a
   * second thing to remember, and the map would have had to be told
   * separately — two definitions of "not now", kept in step by hand.
   *
   * The map was *already* refused mid-ride (`ParkMap.openMap`'s `blocked()`
   * dependency, and the `M` key goes through the same `toggle`). What changes
   * is that its pill is no longer sitting there pressable and inert: a button
   * that does nothing when a six-year-old presses it reads as the game being
   * broken. So it hides rather than greys out — the same choice the money
   * pill and the "Look" pill already make.
   *
   * An open menu is **closed** on the way in, before it is hidden. `menuOpen`
   * left true behind a hidden element is a drawer sitting open on the frame
   * the ride ends, which is not what "the ride is over" should look like.
   *
   * Called every frame from `Game.tick`, so it short-circuits when nothing has
   * changed — same shape as {@link setLookAvailable}, and for the same reason:
   * re-asserting a derived fact every frame is what stops it drifting.
   */
  setMenuAvailable(available: boolean): void {
    if (this.menuAvailable === available) return;
    this.menuAvailable = available;
    if (!available) this.setMenuOpen(false);
    this.menu.style.display = available ? '' : 'none';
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
    if (text) this.promptPill.innerHTML = `<span class="emoji">✨</span><span>${escapeHtml(text)}</span>`;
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
    if (!gameStore.get().debugOverlay) {
      if (this.debugPill.style.display !== 'none') this.debugPill.style.display = 'none';
      return;
    }
    this.debugPill.style.display = '';
    this.debugPill.textContent = `${this.fps.toFixed(0)} fps · ${lines.join(' · ')}`;
  }

  dispose(): void {
    if (this.padPillTimer !== null) clearTimeout(this.padPillTimer);
    document.removeEventListener('pointerdown', this.onOutsidePointerDown, true);
    this.unsubscribe();
    this.root.innerHTML = '';
  }

  // -------------------------------------------------------------- internals

  /**
   * Opens or closes the menu.
   *
   * Nothing else in the game is told, because nothing else in the game needs
   * to know: the menu pauses nothing, captures no keys and blocks no taps.
   */
  private setMenuOpen(open: boolean): void {
    if (this.menuOpen === open) return;
    this.menuOpen = open;
    this.applyMenu();
  }

  /** The single place the menu's one flag reaches the DOM. */
  private applyMenu(): void {
    this.menu.dataset.open = this.menuOpen ? 'true' : 'false';
    // On the whole HUD too, so what floats over the park steps back while
    // she chooses from the menu — see `[data-menu-open]` in `style.css`.
    this.root.dataset.menuOpen = this.menuOpen ? 'true' : 'false';
    this.menuButton.setAttribute('aria-expanded', this.menuOpen ? 'true' : 'false');
    this.menuButton.setAttribute('aria-label', this.menuOpen ? 'Close the menu' : 'Open the menu');
    this.menuButton.innerHTML =
      `<span class="emoji">${this.menuOpen ? '✕' : '☰'}</span><span>Menu</span>`;
    if (this.menuOpen) this.menuButton.classList.remove('is-new');
  }

  private readonly onOutsidePointerDown = (event: PointerEvent): void => {
    const target = event.target as Node | null;

    // This listener does not stop or prevent the event: the tap that puts the
    // menu away is also the tap that walks the character, which is what "get
    // out of the way" means.
    if (this.menuOpen && !(target && (this.menuButton.contains(target) || this.menuItems.contains(target)))) {
      this.setMenuOpen(false);
    }
  };

  private render(state: GameState): void {
    // Money only means anything once it can run out (mayhem mode) — in normal
    // mode there is no number worth showing, so the pill is hidden entirely
    // rather than saying "Lots!".
    this.moneyPill.style.display = state.moneyIsFinite ? '' : 'none';
    if (state.moneyIsFinite) {
      this.moneyPill.innerHTML = `<span class="emoji">💰</span><span>${state.money}</span>`;
    }

    const count = state.inventory.length;
    this.backpackButton.innerHTML =
      `<span class="emoji">🎒</span><span>${count === 0 ? 'Backpack' : count}</span>`;
  }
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
