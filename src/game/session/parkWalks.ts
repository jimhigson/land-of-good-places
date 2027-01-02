import { Vector3 } from 'three';
import { PLAYER_RADIUS } from '../../core/constants';
import { doorwayTapTarget } from '../../entities/doorwayTap';
import { parkInterests, type Interest } from '../../entities/parade/interests';
import { inOverBattlement } from '../../world/building/roofCrossing';
import type { InteractZone } from '../../world/interact';
import { terrainHeight } from '../../world/terrain';
import type { World } from '../../world/World';
import type { ScreenWipe } from '../../world/players';
import type { PlayerSession } from './PlayerSession';
import { ferrisForSecond } from './ferrisForTwo';
import { SessionInvites } from './sessionInvites';

/**
 * **What every child's tapped walks and line of pets know of the park**, for
 * player one as for any other (`Game` calls it for each session):
 *
 * - a tap in an interior's way out walks her on through it (QA on #743);
 * - a tap over the castle's battlements is a walk onto its roof;
 * - her line never gets out of her way onto, or potters to, a spot somebody
 *   must be able to stand on: a zone's own stand spot (a door, a ride, a
 *   seat), or an interior's doorway (Jim, 21 Dec 2026);
 * - and what there is for her pets to go and look at (Jim, 25 Dec 2026).
 *
 * `zones` is every zone in the park, whoever it is offered to: where a child
 * must be able to stand is the same spot for both.
 *
 * Not here, and still player one's alone: a ride's lift in place of its
 * stairs (`TapNavigator.byLift`, which asks `RideLifts` about the one player
 * it knows).
 */
export function walksInPark(session: PlayerSession, world: World, zones: () => readonly InteractZone[]): void {
  const { tapNavigator, parade, player } = session;
  tapNavigator.throughDoorway = (x, y, z) => doorwayTapTarget(world.doorwayExits, x, y, z);
  const roofScratch = new Vector3();
  tapNavigator.ontoRoof = (at) => inOverBattlement(at, roofScratch);
  parade.keepStandSpotsClear((x, z, radius) => {
    const y = player.position.y;
    if (doorwayTapTarget(world.doorwayExits, x, y, z)) return true;
    // A flower she could pick is stood at anywhere round it: a pet sniffing it is in nobody's place. Nor is one she is facing.
    return zones().some((zone) => !zone.id.startsWith('flower:') && !zone.id.startsWith('pet:') && Math.hypot(zone.standX - x, zone.standZ - z) < radius + PLAYER_RADIUS);
  });
  const known = new Map<string, Interest>();
  parade.lookOutFor((x, z, reach, out) => parkInterests(world, zones(), terrainHeight, known, x, z, reach, out));
}

/**
 * **A child's session, given its place in the park's list of players**
 * (`World.players`): from here what is done for her is done with her own
 * controls, store, camera, line of pets and screen (`players/Actor.ts`).
 * She is already in the park (`World.attachPlayer`, or `attachVisitor` for a
 * second child). `page` is where her panels go while the screen is hers
 * alone, and `whole` the whole screen's iris, for a child with no half.
 */
export function seatInPark(session: PlayerSession, world: World, page: HTMLElement, whole: ScreenWipe | null = null) {
  const actor = session.index === 0 ? world.players.first : world.players.add(session.player);
  world.players.seat(actor, session);
  session.screen.page = page;
  session.screen.whole = whole;
  // A second child's pets: what of the park is every line's (`World.attachVisitorParade`). Player one's are introduced by `attachParade`.
  if (session.index > 0) world.attachVisitorParade(session.parade);
  // …and her own scene for asking a pet to join her (`sessionInvites.ts`). Player one's is the game's.
  if (session.index > 0) session.invites = new SessionInvites(session, world);
  // …and her own car of the Space Ferris Wheel, its cars' card and its words in her half (`ferrisForTwo.ts`).
  if (session.index > 0) ferrisForSecond(world, session);
  return actor;
}
