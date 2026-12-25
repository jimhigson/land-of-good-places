/**
 * **The "use it" key as a hint: E on a keyboard, a circled Y on a controller.**
 *
 * Jim, 24 Dec 2026: with a pad the hint must show Y in a circle instead of E.
 * `InputSystem.lastDevice` is the one owner of which device she is using, and
 * `Game` copies it to `<html data-input>` each frame ({@link setHintDevice});
 * both letters are in the markup and CSS shows the right one, so a hint never
 * needs rebuilding when she picks up the pad. Touch shows what it always did.
 */
export type HintDevice = 'keyboard' | 'gamepad';

/** The controller button that does what E does. See `GAMEPAD_ACTION_BINDINGS`. */
export const USE_PAD_BUTTON_LABEL = 'Y';

let current: HintDevice | null = null;

/** Called every frame; writes only on a change. */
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
