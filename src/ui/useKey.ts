/**
 * **The "use it" key as a hint: E on a keyboard, a circled Y on a controller,
 * and nothing at all for a mouse.**
 *
 * Jim, 24 Dec 2026: with a pad the hint must show Y in a circle instead of E.
 * Jim, 1 Jan 2027: *"they should get hints appropriate to them (for the mouse
 * none since clicking is obvious enough)"*. {@link hintDeviceOf} is the one
 * owner of which of her devices a child is using.
 *
 * **Each hint shows for the nearest thing above it on the page that says
 * which device** (`data-input`): the page itself for player one
 * ({@link setHintDevice}), and each player's own pane with two
 * (`game/hud/PlayerHalves.ts`), so each half shows its own child's buttons.
 * Both letters are in the markup and CSS shows the right one (`style.css`,
 * "The use-it keycap"), so a hint never needs rebuilding when she picks up
 * the pad. Touch shows what it always did.
 */
export type HintDevice = 'keyboard' | 'gamepad' | 'none';

/** The controller button that does what E does. See `GAMEPAD_ACTION_BINDINGS`. */
export const USE_PAD_BUTTON_LABEL = 'Y';

/** What of a player's controls says which device she is using (`InputSystem`). */
export interface HintControls {
  readonly lastDevice: 'keyboard' | 'gamepad';
  readonly mouseInUse: boolean;
}

/**
 * **Which buttons a child's hints name**: her controller's while that is what
 * she last used, her keyboard's while that is, and none while she is using
 * the mouse or has neither. `hasKeyboard`: whether the keyboard is hers at
 * all (with two players it is one child's).
 */
export function hintDeviceOf(controls: HintControls, hasKeyboard = true): HintDevice {
  if (controls.mouseInUse) return 'none';
  if (controls.lastDevice === 'gamepad') return 'gamepad';
  return hasKeyboard ? 'keyboard' : 'none';
}

let current: HintDevice | null = null;

/** Player one's, on the page itself. Called every frame; writes only on a change. */
export function setHintDevice(device: HintDevice): void {
  if (device === current) return;
  current = device;
  document.documentElement.dataset.input = device;
}

/** The keycap for the main "use it" key: `E`, or a circled `Y` while a pad is in use. */
export function useKeyHtml(): string {
  return (
    '<kbd class="use-key"><span class="use-key__kb">E</span>' +
    `<span class="use-key__pad" aria-hidden="true">${USE_PAD_BUTTON_LABEL}</span></kbd>`
  );
}

/** The pad button for the second chip over a thing. See `GAMEPAD_ACTION_BINDINGS`. */
export const SECOND_PAD_BUTTON_LABEL = 'X';

/**
 * A chip's keycap for a key other than E: the key on a keyboard, and on a pad
 * either its own circled button (`padLabel`, the second chip's X) or nothing —
 * the third chip has no pad button, so a pad shows no key rather than a wrong one.
 */
export function chipKeyHtml(key: string, padLabel: string | null): string {
  const pad = padLabel
    ? `<span class="use-key__pad use-key__pad--x" aria-hidden="true">${padLabel}</span>`
    : '';
  return `<kbd class="use-key"><span class="use-key__kb">${key}</span>${pad}</kbd>`;
}

/**
 * The Cute-o-dex's key: C on a keyboard, a "Start" pill on a controller
 * (`GAMEPAD_ACTION_BINDINGS` button 9). Same two-spans-and-CSS trick as the use key.
 */
/** The hop button, on a chip that it works (`ZoneAction.hop`): Space, or A. */
export const HOP_KEY_LABEL = 'Space';
export const HOP_PAD_BUTTON_LABEL = 'A';

export const DEX_PAD_BUTTON_LABEL = 'Start';

export function dexKeyHtml(): string {
  return (
    '<kbd class="use-key"><span class="use-key__kb">C</span>' +
    `<span class="use-key__pad use-key__pad--start" aria-hidden="true">${DEX_PAD_BUTTON_LABEL}</span></kbd>`
  );
}

/**
 * The pet menu's key: B on a keyboard, "R3" (the right stick pressed in) on a
 * controller — `GAMEPAD_ACTION_BINDINGS` button 11.
 */
export function petKeyHtml(): string {
  return (
    '<kbd class="use-key"><span class="use-key__kb">B</span>' +
    '<span class="use-key__pad use-key__pad--start" aria-hidden="true">R3</span></kbd>'
  );
}

/** The selfie button's key: P on a keyboard, LB on a controller (`GAMEPAD_ACTION_BINDINGS` button 4). */
export function selfieKeyHtml(): string {
  return (
    '<kbd class="use-key"><span class="use-key__kb">P</span>' +
    '<span class="use-key__pad use-key__pad--start" aria-hidden="true">LB</span></kbd>'
  );
}
