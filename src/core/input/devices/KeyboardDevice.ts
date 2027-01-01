import type { BindingLayout } from '../layouts';
import { mouseLook } from '../mouseLook';

/** Tags that own their keystrokes outright — see {@link isTextEntryTarget}. */
const TEXT_ENTRY_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/**
 * True when a keystroke belongs to something the player is *typing into*
 * rather than to the park.
 *
 * This exists because {@link KeyboardDevice} listens on `window` and stays
 * attached for the whole session (`Game.start`/`stop`), so **every** DOM field
 * rendered over the running game shares its keyboard. Without this guard the
 * `preventDefault` below swallows the keystroke entirely: `w a s d e f i p`,
 * `Space` and `Backspace` are all bound, so a child called Wren could not type
 * her own name into the character creator over a live game, and could not delete
 * a character either. See issue #189 — the character creator was simply the
 * first field to be shown over a live game, not the only one that will be
 * (the keychain shop dialog is next).
 *
 * Fixed here rather than at the call site on purpose: one guard covers every
 * dialog anyone mounts in future, whereas a fix in that one creator would have
 * protected only that creator.
 *
 * Duck-typed on `tagName`/`isContentEditable` rather than
 * `instanceof HTMLInputElement`: `instanceof` is bound to one realm, so it
 * answers "no" for a field inside an iframe — and a false "no" here is exactly
 * the bug this guard exists to prevent. `SELECT` is included because its
 * keyboard is arrows and `Space`; every `INPUT` is covered rather than just
 * the text-ish ones, because a checkbox is toggled with `Space` and a range
 * slider is driven with the arrow keys.
 */
export function isTextEntryTarget(target: EventTarget | null): boolean {
  const element = target as { tagName?: unknown; isContentEditable?: unknown } | null;
  if (!element) return false;
  if (element.isContentEditable === true) return true;
  return typeof element.tagName === 'string' && TEXT_ENTRY_TAGS.has(element.tagName);
}

function leavesTextBox(event: KeyboardEvent): boolean {
  if ((event.target as { tagName?: unknown }).tagName !== 'INPUT') return false;
  return event.code === 'ArrowUp' || event.code === 'ArrowDown' || event.code === 'Escape';
}

/** Told, as it happens, that a key went down and counted. */
export interface KeyboardWatcher {
  keyDown(code: string): void;
}

/**
 * **The keyboard, read once**: which keys are down, which went down, and which
 * mean something else for now. It knows nothing of players or of what a key is
 * for; a player's keys are a `KeyboardSource` over this, with her layout.
 *
 * One of these can serve every player on the machine. {@link poll} is called
 * once a frame (`InputDevices`), and what it fixes holds until the next.
 */
export class KeyboardDevice {
  private readonly held = new Set<string>();
  /**
   * **Keys that went down since the last {@link poll}, whether or not they
   * are still down** — so a press that starts and ends between two frames is
   * still a press (found while investigating #699/#700; see below).
   *
   * Held state alone is sampled once a frame, so a key tapped quickly enough
   * to go down *and* up inside one frame was never seen at all: no `down`, no
   * `justPressed`, nothing. At 60 fps that takes a 16 ms tap; at the 5-10 fps a
   * hitching tablet or a software renderer gives, it is an ordinary quick
   * press. Measured in a browser: keydown and keyup dispatched in one task
   * left the keychain view open (`viewOpen=true, riding=true`) on seeds 131 and
   * 208; held for 100 ms, Escape closed it every time.
   *
   * **What this did and did not cause.** It is *not* #699: that run's keys all
   * moved her with `riding=false`, so Escape had been handled — the tap failed
   * because a fixed screen spot landed on a tree, which a tap rightly selects
   * (fixed in `check:walking`'s `findOpenGround`). It is the *likely* cause of
   * #700 (the autosave refuses while she is riding, so a dropped Escape would
   * time out exactly that wait), but #700 has not been reproduced, so that is
   * unproven. The bug is real either way: `test/input/sub-frame-tap.test.ts`.
   */
  private readonly tapped = new Set<string>();
  /** This frame's keys: held plus tapped. Reused, not reallocated per frame. */
  private readonly thisFrame = new Set<string>();
  /** Keys that went down since the frame before. */
  private readonly wentDownThisFrame = new Set<string>();
  /** See {@link claim}. */
  private claimed: ReadonlySet<string> | null = null;
  /** Held as {@link claimed} changed: they mean nothing until let go. */
  private readonly stale = new Set<string>();
  /** The layouts in use: their keys are the game's, and not the page's to scroll with. */
  private readonly layouts: BindingLayout[] = [];
  private readonly watchers: KeyboardWatcher[] = [];

  attach(target: Window): void {
    target.addEventListener('keydown', this.onKeyDown);
    target.addEventListener('keyup', this.onKeyUp);
    target.addEventListener('blur', this.onBlur);
  }

  detach(target: Window): void {
    target.removeEventListener('keydown', this.onKeyDown);
    target.removeEventListener('keyup', this.onKeyUp);
    target.removeEventListener('blur', this.onBlur);
  }

  /** Fixes this frame's keys. A tap counts as down for exactly this one frame. */
  poll(): void {
    this.thisFrame.clear();
    this.wentDownThisFrame.clear();
    for (const code of this.held) this.thisFrame.add(code);
    for (const code of this.tapped) {
      this.thisFrame.add(code);
      this.wentDownThisFrame.add(code);
    }
    this.tapped.clear();
    for (const code of this.stale) if (!this.held.has(code)) this.stale.delete(code);
  }

  /** Every key down this frame, by `KeyboardEvent.code`, whatever it {@link means}. */
  get keys(): ReadonlySet<string> {
    return this.thisFrame;
  }

  /** Every key that went down since the frame before, bound to anything or not. */
  get wentDown(): ReadonlySet<string> {
    return this.wentDownThisFrame;
  }

  /** False for a key that is somebody else's for now ({@link claim}): it walks nobody and is no action. */
  means(code: string): boolean {
    return !(this.claimed?.has(code) || this.stale.has(code));
  }

  /**
   * **These keys mean something else for now**: only {@link wentDown} hears
   * them. Null gives them back. One that is held as that changes, either way,
   * does nothing until it is let go.
   *
   * One claim for the whole keyboard, because the whole keyboard is one
   * player's. Were two players ever to share one, this is what would have to
   * become each player's own.
   */
  claim(codes: ReadonlySet<string> | null): void {
    if (codes === this.claimed) return;
    for (const code of this.held) if (codes?.has(code) !== this.claimed?.has(code)) this.stale.add(code);
    this.claimed = codes;
  }

  /** A player's keys are these: the page must not scroll or search with them. */
  bind(layout: BindingLayout): void {
    this.layouts.push(layout);
  }

  unbind(layout: BindingLayout): void {
    const at = this.layouts.indexOf(layout);
    if (at >= 0) this.layouts.splice(at, 1);
  }

  watch(watcher: KeyboardWatcher): void {
    this.watchers.push(watcher);
  }

  unwatch(watcher: KeyboardWatcher): void {
    const at = this.watchers.indexOf(watcher);
    if (at >= 0) this.watchers.splice(at, 1);
  }

  private bound(code: string): boolean {
    for (const layout of this.layouts) if (layout.move[code] || layout.actions[code]) return true;
    return false;
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat) return;
    if (event.code === 'Escape' && mouseLook.tookEscape(event.timeStamp)) return;
    // She is typing, not playing — see {@link isTextEntryTarget}. Bail before
    // both the `preventDefault` (which would eat the character) and the
    // `held.add` (which would walk her off while she types).
    // Up, down and Escape spell nothing in a one-line box: they leave it.
    if (isTextEntryTarget(event.target) && !leavesTextBox(event)) return;
    // The browser's own shortcuts are the browser's: Cmd+M is not the map.
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    // Stop the page scrolling / F3 opening browser search while playing.
    if (this.bound(event.code)) event.preventDefault();
    // Down again before a frame saw it come up.
    if (!this.held.has(event.code)) this.stale.delete(event.code);
    this.held.add(event.code);
    this.tapped.add(event.code);
    for (const watcher of this.watchers) watcher.keyDown(event.code);
  };

  /**
   * Deliberately **not** guarded by {@link isTextEntryTarget}, unlike
   * {@link onKeyDown}: this only ever *releases* a key, which is always safe.
   * Guarding it would strand a key that was held while walking and then
   * released after a text field took focus — she would keep running forever.
   */
  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.held.delete(event.code);
  };

  /** Losing focus mid-stride would otherwise leave the player walking forever. */
  private readonly onBlur = (): void => {
    this.held.clear();
    // A tap still pending when focus went is dropped with the rest: nothing
    // pressed before a window switch should fire after it.
    this.tapped.clear();
  };
}
