import { iconSvg } from '../core/icons';
import { screens } from '../core/input/Screens';

/**
 * "A new park is ready" — the full-screen, unskippable update notice.
 *
 * GAME_DESIGN.md, "Updates are not optional" (27 July 2026), in the family's
 * words: *"let's make the new version unskippable and the notification for it
 * full screen with only the option to go there. No option to not upgrade."*
 *
 * So this is a **gate**, not a toast. It used to be a gentle pill near the
 * bottom of the screen with a Refresh button and a ✕ — which had two problems
 * the family hit at once: it could be dismissed, and (separately reported, and
 * superseded by this) it sat on top of the character-creation card and
 * obstructed the hair-style row. A full-screen panel with one button fixes
 * both, because there is nothing left to obstruct and nothing left to dismiss.
 *
 * ## Getting behind it must be impossible
 *
 * Not merely discouraged — a six-year-old presses everything. Four ways out
 * are closed deliberately:
 *
 * 1. **No dismiss control exists.** There is one button and it goes forwards.
 * 2. **Clicking outside does nothing.** The backdrop is part of the panel and
 *    swallows pointer events; the canvas underneath never sees them, so
 *    `PointerControls` cannot walk her anywhere either.
 * 3. **Escape does nothing, and neither does any other key** or controller
 *    button: it is the one `urgent` screen (`core/input/Screens.ts`). Every keydown
 *    and keyup is swallowed in the capture phase before `InputSystem` or any
 *    panel can read it — the one exception being Enter/Space on the button
 *    itself, which is how a keyboard presses it.
 * 4. **Focus cannot leave.** Tab is swallowed by the same handler, and a
 *    `focusin` trap puts focus back on the button if anything else takes it.
 *
 * ## It must survive the day the park does not
 *
 * `bootstrap.ts` sets this up before the park's file or the game is even
 * loaded, and that is load-bearing: a new version of the **code** is exactly
 * what a family needs on the day `Game`'s constructor throws and the splash
 * turns into an apology.
 * So nothing here touches `gameStore`, `Game` or any world system — it is
 * plain DOM over whatever is (or is not) on screen.
 *
 * ## And it must look like the game
 *
 * A browser's own "reload?" bar reads as something has gone wrong. This reads
 * as a present: the park's own card, the park's own colours, a balloon, and a
 * button that says where it goes.
 */

/**
 * The gate's one way forwards, as `updateGateSetup.ts` supplies it. Resolves
 * `true` once the swap to the new build has been asked for, or `false` when
 * there was nothing to swap to in time — in which case the caller has already
 * stood the gate down ({@link UpdateGate.standDown}).
 */
export type TakeIt = () => Promise<boolean>;

const LINE = 'There is a newer Land of Good Places ready for you, with new things in it.';
const GO_LABEL = `<span class="emoji">${iconSvg('sparkle')}</span><span>Take me there!</span>`;

/**
 * How long the gate says "it is still on its way" before getting out of the
 * way — long enough to be read aloud to a six-year-old, short enough that the
 * park she already has is not kept from her for nothing.
 */
const STAND_DOWN_NOTE_MS = 2_500;

/** Highest thing in the game. Above `.lgp-burst` (90), which was the previous top. */
export class UpdateGate {
  private readonly root: HTMLElement;
  private readonly line: HTMLParagraphElement;
  private readonly button: HTMLButtonElement;
  private readonly bar: HTMLElement;
  private readonly barFill: HTMLElement;

  private open = false;
  private onRefresh: TakeIt | null = null;
  private reloadFallback = 0;
  private readonly leaveScreens: () => void;

  /**
   * Swallows the whole keyboard while the gate is up.
   *
   * Capture phase on `window`, so it runs before `InputSystem`'s own listeners
   * and before any panel that closes on Escape. Enter and Space on the button
   * are let through untouched — that is a real press, and cancelling it would
   * make the gate unusable without a mouse.
   */
  private readonly onKey = (event: KeyboardEvent): void => {
    if (!this.drawn) return;
    if (event.target === this.button && (event.key === 'Enter' || event.key === ' ')) return;
    event.stopPropagation();
    event.preventDefault();
    // E presses it too, as it presses everything else.
    if (event.type === 'keydown' && event.code === 'KeyE' && !event.repeat) this.button.click();
  };

  /** Puts focus back if anything at all steals it. */
  private readonly onFocusIn = (event: FocusEvent): void => {
    if (!this.drawn) return;
    const target = event.target;
    if (target instanceof Node && this.root.contains(target)) return;
    this.button.focus();
  };

  /** `container`: the page's body, never `#ui-root`, which `Hud` empties as the park is built. */
  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'update-gate';
    this.root.dataset.show = 'false';
    // It is the only thing on screen and it is not optional, so say so to a
    // screen reader as well: nothing behind it is reachable anyway.
    this.root.setAttribute('role', 'alertdialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'A new version of the park is ready');

    const card = document.createElement('div');
    card.className = 'update-gate-card';
    card.innerHTML =
      `<div class="update-gate-glyph">${iconSvg('balloon')}</div>` + '<h1 class="update-gate-title">A brand new park!</h1>';

    this.line = document.createElement('p');
    this.line.className = 'update-gate-line';
    this.line.textContent = LINE;

    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'shop-buy update-gate-go';
    this.button.innerHTML = GO_LABEL;
    this.button.addEventListener('click', () => void this.go());

    this.bar = document.createElement('div');
    this.bar.className = 'dex-bar update-gate-bar';
    this.bar.setAttribute('role', 'progressbar');
    this.bar.setAttribute('aria-label', 'Getting it…');
    this.bar.hidden = true;
    this.barFill = document.createElement('span');
    this.barFill.className = 'dex-bar-fill';
    this.barFill.style.width = '0%';
    this.bar.append(this.barFill);

    card.append(this.line, this.bar, this.button);
    this.root.append(card);
    container.append(this.root);
    this.leaveScreens = screens.add({ name: 'updateGate', root: this.root, isOpen: () => this.drawn, urgent: true });
  }

  /**
   * Up, and really there to be seen. Whatever takes the keys, the focus or the
   * controller asks this: a card thrown out of the page once went on taking
   * every key, and she could not play or see why (29 Dec 2026).
   */
  private get drawn(): boolean {
    return this.open && this.root.getClientRects().length > 0 && getComputedStyle(this.root).visibility === 'visible';
  }

  /** Whether the gate is on screen — asking, getting the new build, or saying it is still on its way. */
  get isUp(): boolean {
    return this.open;
  }

  /**
   * Raises the gate, wiring `onRefresh` to the one button.
   *
   * A no-op once it is up: an arrival reported twice must not rebuild the
   * panel under a finger that is already on its way to the button.
   */
  show(onRefresh: TakeIt): void {
    if (this.open) return;
    this.open = true;
    this.onRefresh = onRefresh;
    this.root.dataset.show = 'true';

    window.addEventListener('keydown', this.onKey, true);
    window.addEventListener('keyup', this.onKey, true);
    document.addEventListener('focusin', this.onFocusIn, true);
    this.button.focus();
  }

  /**
   * `arrived` of the `of` files she did not have are here: a bar on the card,
   * drawn only while it says "Getting it…", so she sees it move.
   */
  progress(arrived: number, of: number): void {
    if (of === 0) return;
    const percent = Math.round((100 * arrived) / of);
    this.barFill.style.width = `${percent}%`;
    this.bar.setAttribute('aria-valuenow', String(percent));
    this.bar.hidden = false;
  }

  /**
   * Raises the gate **and presses its own button** — the returning-player path
   * (issue #341).
   *
   * A plain reload cannot promote a waiting service worker (see
   * `update-adoption.ts` for why), so on a page nobody has touched yet the page
   * presses the button itself: same card, same copy, same one code path
   * forwards, just with no six-year-old required in the middle of it. She sees
   * the balloon and "Getting it…" for as long as the swap takes, and then the
   * new park.
   *
   * That includes the new build's *download*, when the gate goes up as soon as
   * `version.txt` says there is one (`updateGateSetup.ts`): on a phone that is
   * seconds, and "Getting it…" is the truth for all of them.
   *
   * Deliberately the same `show`/`go` pair a finger goes through rather than a
   * shortcut past them: two ways into an update is how you end up with one of
   * them rotting.
   */
  showAndGo(onRefresh: TakeIt): void {
    this.show(onRefresh);
    void this.go();
  }

  /**
   * Lowers a gate that went up to fetch a new build that has not arrived —
   * `FETCH_NEW_BUILD_WITHIN_MS`, a stopped network — and lets her play the park
   * she already has. Says so first, for a moment, rather than vanishing: a
   * balloon that disappears without a word reads as something broken.
   *
   * The only way the gate ever comes down without a reload, and only from
   * "Getting it…" when nothing was asked of her: a gate she was *asked* at
   * stays up until its button is pressed (GAME_DESIGN.md, "Updates are not
   * optional"). Resolves once it is gone and ready to go up again as new.
   */
  async standDown(): Promise<void> {
    if (!this.open) return;
    this.line.textContent = 'It is still on its way — here is your park for now!';
    this.button.hidden = true;
    delete this.root.dataset.getting;
    await new Promise((resolve) => window.setTimeout(resolve, STAND_DOWN_NOTE_MS));

    this.open = false;
    this.onRefresh = null;
    this.root.dataset.show = 'false';
    window.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('keyup', this.onKey, true);
    document.removeEventListener('focusin', this.onFocusIn, true);
    this.button.blur();
    this.line.textContent = LINE;
    this.button.innerHTML = GO_LABEL;
    this.button.disabled = false;
    this.button.hidden = false;
  }

  dispose(): void {
    window.clearTimeout(this.reloadFallback);
    this.leaveScreens();
    window.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('keyup', this.onKey, true);
    document.removeEventListener('focusin', this.onFocusIn, true);
    this.root.remove();
  }

  // -------------------------------------------------------------- internal

  private async go(): Promise<void> {
    if (this.button.disabled) return;
    this.button.disabled = true;
    this.root.dataset.getting = 'true';
    this.button.innerHTML = `<span class="emoji">${iconSvg('swirl')}</span><span>Getting it…</span>`;
    // Waits for the new build to finish downloading, if it has not yet, and
    // then asks it to take over. `false`: it never came, and the gate has
    // been stood down — there is no handover to watch.
    const handedOver = await this.onRefresh?.();
    if (handedOver === false) return;

    // `updateSW(true)` tells the waiting service worker to take over and
    // reloads the page when it does. If that handover stalls — a worker in an
    // odd state, a flaky network on the last fetch — a child is left looking
    // at a spinner with no way forward, which is precisely the dead end this
    // whole feature exists to avoid. Reload ourselves after a few seconds:
    // worst case the new version is picked up on the load after this one.
    // Started only once the handover has been asked for, never during the
    // download before it: a reload then would only start the wait again.
    this.reloadFallback = window.setTimeout(() => window.location.reload(), 4000);
  }
}
