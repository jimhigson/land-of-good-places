import { PALETTE } from '../../core/palette';

/**
 * **Each player's own colour.** Jim, 1 Jan 2027: *"give player 1 and 2 a
 * distinct colour to show their destination waypoints, name label, cursors
 * etc in"*. The one owner: the frame and tag on "Who's playing?", the tag
 * under the mouse pointer, the ring round a name over a child's head, the
 * middle of the spot she is walking to, the ring of the badge that points
 * the way to her and the trim of her own half's buttons all ask here.
 *
 * Player one's is the pink the game has always marked her things with, and
 * player two's a blue that reads on grass, on paving and on the night sky.
 * Both are the palette's. Light on purpose (the palette and nothing else):
 * the cursors are drawn before anything else is on the page.
 */
export const PLAYER_COLOURS: readonly number[] = [PALETTE.markerPink, PALETTE.skyDayTop];

/** Player `index`'s colour (player one is 0). A third child would share player two's until she has one. */
export function playerColour(index: number): number {
  return PLAYER_COLOURS[Math.min(Math.max(0, index), PLAYER_COLOURS.length - 1)]!;
}

/** The same, as CSS. */
export function playerColourCss(index: number): string {
  return `#${playerColour(index).toString(16).padStart(6, '0')}`;
}

/**
 * Puts the colours on the page as `--player-0` and `--player-1`, for the
 * style sheets that draw in them. Once, as early as the page has a script.
 */
export function sharePlayerColours(root: HTMLElement | null = typeof document === 'undefined' ? null : document.documentElement): void {
  if (!root) return;
  for (let index = 0; index < PLAYER_COLOURS.length; index += 1) root.style.setProperty(`--player-${index}`, playerColourCss(index));
}
