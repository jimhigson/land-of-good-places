import type { PlayerSession } from './PlayerSession';

/**
 * **Whether a child who is not player one may pause the park, or carry it
 * on**, with her Escape, her controller's pause or the button in her corner.
 *
 * Jim, 1 Jan 2027: *"Only the real pause stops both."* So her pause is the
 * park's one pause (`gameStore.setPaused`), the same one player one's is, and
 * either child carries on from the other's.
 *
 * This is her **Escape**, which is also her way out of things: so not while
 * a panel has her buttons (it is its way out), a ride has her picture (her
 * way off), her own iris is shut or her picture is not on the screen. Her
 * pause that is only a pause (O, RB, the button in her corner) stops the
 * park from any of those: `menus/pausePresses.ts`. `parkPausable`: a pause
 * button would do anything at all just now (`realPause.pressable`).
 */
export function mayPause(session: Pick<PlayerSession, 'screen' | 'wiping' | 'unseen'>, parkPausable: boolean): boolean {
  return parkPausable && !session.screen.controlsTaken && session.screen.claim === null && !session.wiping && !session.unseen;
}
