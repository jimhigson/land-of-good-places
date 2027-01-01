import type { Transitions } from '../../ui/Transitions';
import type { PlayerSession } from './PlayerSession';

/**
 * **Gives `session` the iris over her own half**: from now on her doors
 * close and open `iris` and nobody else's picture, and `session.wiping` is
 * that iris's own answer. Every session gets one together, player one's
 * included (`game/hud/PlayerHalves.ts`); with one player nobody does, and
 * both stay null.
 */
export function giveWipe(session: PlayerSession, iris: Pick<Transitions, 'irisWipe' | 'wiping'>): void {
  session.wipe = (midpoint, onOpened, ready, onOpening) => iris.irisWipe(midpoint, onOpened, ready, onOpening);
  session.wipeUp = () => iris.wiping;
}

/** Takes it away again: she is back to the whole screen's. */
export function takeWipe(session: PlayerSession): void {
  session.wipe = null;
  session.wipeUp = null;
}
