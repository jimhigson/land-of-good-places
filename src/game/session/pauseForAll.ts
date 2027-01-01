import type { PlayerSession } from './PlayerSession';

/**
 * **Whether a child who is not player one may pause the park, or carry it
 * on**, with her Escape, her controller's pause or the button in her corner.
 *
 * Jim, 1 Jan 2027: *"Only the real pause stops both."* So her pause is the
 * park's one pause (`gameStore.setPaused`), the same one player one's is, and
 * either child carries on from the other's.
 *
 * Not while a panel has her buttons (Escape is its way out), a ride has her
 * picture (it is her way off), her own iris is shut or her picture is not on
 * the screen. And not where player one's could not either (`parkPausable`:
 * a panel of hers, a ride that Escape ends, a game behind the curtain): some
 * of those hold the park still themselves, and her press must not start it
 * under them.
 */
export function mayPause(session: Pick<PlayerSession, 'screen' | 'wiping' | 'unseen'>, parkPausable: boolean): boolean {
  return parkPausable && !session.screen.controlsTaken && session.screen.claim === null && !session.wiping && !session.unseen;
}
