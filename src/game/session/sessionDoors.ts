import type { Transitions } from '../../ui/Transitions';
import type { SpaceTransitionControls } from '../../world/SpaceManager';
import type { PlayerSession, SessionWipe } from './PlayerSession';

type Ready = Promise<unknown> | (() => Promise<unknown>);

/**
 * **A change of space with no iris**: what `Transitions.irisWipe` promises, at
 * once. A `ready` that is a function is called now, once (it builds the room),
 * and waited on; a promise is waited on; settled either way, `midpoint` runs
 * and then `opened`. With no `ready` both run before this returns.
 */
export function cut(midpoint: () => void, ready?: Ready, opened?: () => void): void {
  const go = (): void => {
    midpoint();
    opened?.();
  };
  if (ready === undefined) {
    go();
    return;
  }
  (typeof ready === 'function' ? ready() : ready).then(go, go);
}

/**
 * **A child's own doors**: her tapped walk stopped, her camera put on her, and
 * the iris over her own half of the screen, so the other child plays on.
 * Until her half has an iris ({@link PlayerSession.wipe}) a door is a {@link cut}.
 *
 * No `throughDoor`: a door of hers is the plain iris, with no close-up
 * (`SpaceManager.change`). `session` is asked each time, so the controls can
 * be handed to the park before her session is built.
 */
export function doorControlsFor(session: () => PlayerSession): SpaceTransitionControls {
  return {
    cancelWalk: () => session().tapNavigator.cancel(),
    snapCamera: () => {
      const { camera, player } = session();
      camera.snapToPlayer(player.position);
    },
    iris: (midpoint, ready, opened) => {
      const { wipe } = session();
      if (wipe) wipe(midpoint, opened, ready);
      else cut(midpoint, ready, opened);
    },
  };
}

/**
 * **The iris player one's own doors close**: over her half when the screen is
 * shared and her half has one, so her door does not cover the other child's
 * picture; the whole screen's otherwise, which is every door with one player.
 */
export function doorWipe(first: PlayerSession, whole: Transitions): SessionWipe {
  return first.wipe ?? ((midpoint, onOpened, ready, onOpening) => whole.irisWipe(midpoint, onOpened, ready, onOpening));
}
