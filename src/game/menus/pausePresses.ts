import type { GamepadFrame, PlayerControls } from '../../core/input/PlayerControls';
import type { InteractFreeAction } from '../../core/input/actions';
import { gameStore } from '../../state';
import { realPause } from './realPause';

/** The keyboard's own pause, by `KeyboardEvent.code`: a pause and nothing else. Escape stays the way out of things. */
export const PAUSE_KEY = 'KeyO';
/** What the pause button in a keyboard child's corner says. */
export const PAUSE_KEY_LABEL = 'O';
/** What it says for a pad: the button that is `menu` there (`GAMEPAD_ACTION_BINDINGS`). */
export const PAUSE_PAD_LABEL = 'RB';

/** What of one child's controls her pause reads and takes (`InputSystem`). */
export interface PauseControls extends Pick<PlayerControls, 'justPressed'> {
  readonly gamepadFrame: Pick<GamepadFrame, 'held'> | null;
  keyJustPressed(code: string): boolean;
  takePress(action: InteractFreeAction): void;
  swallow(): void;
  takeAnyPress(): void;
}

/**
 * **Each child's own pause, heard before anything else hears her buttons**
 * (two players only). Jim, 2 Jan 2027: either child can pause wherever she
 * is, and one press never does two things.
 *
 * Escape and RB were the pause *and* the way out of a ride, a panel and a
 * game, so where either was a way out nobody could pause, and a press that
 * carried on also left what she was in. So, with two players:
 *
 * - **Every device has a pause that is only a pause**: O on the keyboard,
 *   RB on a pad (B is its way out), and the button in her own corner for a
 *   mouse or a finger (`realPause.press`, straight from the button). It
 *   stops the park from anywhere: a ride's seat, a shop, a game behind a
 *   curtain.
 * - **Escape is still the way out of things, and pauses where there is
 *   nothing to leave**: that is heard where it always was (`Game.parkControls`,
 *   `ChildMenus.parkKeys`).
 * - **While a pause button holds the park, nothing any child presses is for
 *   anything but carrying on**: her pause or Escape carries on, and every
 *   press is swallowed here, so the same Escape cannot also leave her
 *   wardrobe, and the other child's panel does not move under the card.
 *
 * A park something else is holding still (player one's book, a controller
 * gone to sleep) is left to what holds it.
 */
export class PausePresses {
  private readonly players: readonly PauseControls[];
  /** Whether player `index`'s RB belongs to the game she is in (Keeb-Kerb pauses itself on it). */
  private readonly padIsAGames: (index: number) => boolean;
  private readonly padWas: boolean[];

  constructor(players: readonly PauseControls[], padIsAGames: (index: number) => boolean = () => false) {
    this.players = players;
    this.padIsAGames = padIsAGames;
    this.padWas = players.map(() => false);
  }

  /** Once a frame, straight after every child's controls are read. */
  hear(): void {
    const { players } = this;
    const paused = gameStore.get().paused;
    const held = paused && realPause.holder >= 0;
    let by = -1;
    for (let i = 0; i < players.length; i += 1) {
      const input = players[i]!;
      const pad = input.gamepadFrame?.held.has('menu') === true;
      const padPressed = pad && !this.padWas[i] && !this.padIsAGames(i);
      this.padWas[i] = pad;
      // RB is a pause and nothing else: what it used to leave is left by B. (Over a park something else holds, it is that thing's to hear.)
      if (padPressed && (held || !paused)) input.takePress('menu');
      const own = padPressed || input.keyJustPressed(PAUSE_KEY);
      if (by < 0 && (own || (held && input.justPressed('menu')))) by = i;
    }
    if (by >= 0 && (held || !paused)) realPause.toggle(by);
    else if (!held) return;
    // Stopped by a pause button, or just carried on by one: that press, and every other this frame, was for nothing else.
    for (const input of players) {
      input.swallow();
      input.takeAnyPress();
    }
  }
}
