import { Raycaster, Vector2, type PerspectiveCamera, type Ray } from 'three';
import type { InputSystem } from '../../core/input';
import type { IsoCamera } from '../../core/IsoCamera';
import type { Player } from '../../entities/Player';
import type { Parade } from '../../entities/parade/Parade';
import { MAX_TARGET_DISTANCE, type TapNavigator } from '../../entities/TapNavigator';
import type { TvWatch } from '../../world/hotel/tv/SuiteTv';
import type { Selection } from '../../world/Selection';
import { SPACE_GARDEN, spaceAt } from '../../world/spaces';
import type { PortalBand } from '../../world/tapSpacing';
import { terrainHeight } from '../../world/terrain';
import type { TreeClimbing } from '../../world/TreeClimbing';
import type { World } from '../../world/World';
import type { ClickDoor } from './clickDoors';
import type { ClickDeps } from './clickIntent';

/** What of the game a press on the park reaches. `Game` hands these over once; the closures read what changes. */
export interface ParkClickParts {
  readonly world: World;
  readonly player: Player;
  readonly camera: IsoCamera;
  readonly input: InputSystem;
  readonly parade: Parade;
  readonly tapNavigator: TapNavigator;
  /** Built after the pointer that asks, like the selection: read when asked. */
  treeClimbing(): TreeClimbing;
  selection(): Selection;
  /** The telly she is sat watching, or null. */
  tvWatch(): TvWatch | null;
  /** What the park is drawn through this frame: a ride's camera, a photo's, or her own. */
  view(): PerspectiveCamera;
  /** Something other than her own camera has the picture. */
  ownView(): boolean;
  /** The park is given no presses (`PointerControls`' `ignores`, but for where the press landed). */
  ignored(): boolean;
  /**
   * These are a child's who is not player one. What a press anywhere means
   * while something has player one (asleep, up a tree, on the tortoise, on a
   * story cushion, the telly's remote, under a parachute) is asked of player
   * one's state alone, so none of it is asked for her: each becomes hers as
   * its subsystem learns who it is for.
   */
  readonly second?: true;
}

/**
 * **The park's answers to `clickIntent.ts`**: each thing a press can do, asked
 * of and done by whoever owns it. This is the list that was `Game`'s tap
 * handler, with each case split into its question and its doing so that the
 * cursor can ask the question without the doing.
 */
export function parkClickDeps(parts: ParkClickParts): ClickDeps {
  const { world, player, camera, input, parade, tapNavigator } = parts;
  const raycaster = new Raycaster();
  const ndc = new Vector2();
  const rayThrough = (point: { readonly ndcX: number; readonly ndcY: number }, lens: PerspectiveCamera): Ray => {
    raycaster.setFromCamera(ndc.set(point.ndcX, point.ndcY), lens);
    return raycaster.ray;
  };

  // The doors as `World` lists them, with what a pointer needs to know of each. Made again only when that list is another one.
  let listed: readonly PortalBand[] | null = null;
  let doors: readonly ClickDoor[] = [];

  return {
    ignored: parts.ignored,
    anywhere: () => {
      // A nap ends on her own say-so (issue #279's follow-up, Jim 24 Aug 2026:
      // *"tapping anywhere, clicking anywhere … wakes them"*). First, the way
      // the tree's "tap anywhere means come down" is: whatever else the tap
      // might have hit is not what she asked for while she is asleep. Her own
      // nap, whichever child she is: the other's sleep is not hers to end.
      if (world.hotel.nappingOf(player)) return 'wake';
      if (parts.second) return null;
      // A baby snake's close-up: a tap anywhere skips it.
      if (world.reptileHouse.babyCloseup.active) return 'skip';
      // Up a tree, a tap anywhere means "come down": it is not a place to walk
      // to, and she cannot walk while riding the climb anyway.
      if (parts.treeClimbing().playerClimbing) return 'comeDown';
      // On the tortoise, likewise (Jim, 2 October 2026).
      if (world.reptileHouse.playerOnTortoise) return 'hopOff';
      // On a story cushion in the Library, the same (#718).
      if (world.library.playerIsSeated) return 'standUp';
      return null;
    },
    doAnywhere: (which) => {
      if (which === 'wake') world.hotel.wakeNap(player);
      else if (which === 'skip') world.reptileHouse.babyCloseup.skip();
      else if (which === 'comeDown') parts.treeClimbing().requestDescend();
      else if (which === 'hopOff') world.reptileHouse.dismountTortoise();
      else world.library.standUp();
    },
    // On the telly sofa, a tap is for the remote in her hand: on one of its
    // buttons, it presses it; anywhere else it does nothing, and a tap on the
    // picture should not throw her off the sofa.
    // With two players the watch is in her own half and the hotel's (`TvInPane`), for either child.
    remote: () => parts.tvWatch() ?? world.hotel.tvWatchOf(player),
    // Floating down under her own parachute, a tap on the park is where to steer for.
    // Another child's parachute is not hers to steer: her press is a walk as ever.
    parachuting: () => world.balloon?.parachutes(player) === true,
    parachuteSpot: (point, out) => tapNavigator.pick(rayThrough(point, parts.view()), out),
    steerParachute: (x, z) => world.balloon?.steerParachuteTo(x, z, player),

    zoneClicked: (point) => parts.selection().zoneClicked(point.ndcX, point.ndcY),
    zoneHovered: () => parts.selection().hoveredZone,
    zoneTapped: (point) => parts.selection().zoneTapped(point.ndcX, point.ndcY),
    primaryOf: (zone) => parts.selection().primaryOf(zone),
    clickZone: (zone) => void parts.selection().click(zone),
    tapZone: (zone) => void parts.selection().tap(zone),

    petAt: (point) => parade.memberAt(point),
    putAway: (uid) => parade.putInBackpack(uid),

    slideTop: (point) => world.building.slideTopTapped(point.ndcX, point.ndcY, camera.camera),

    takesTaps: () => tapNavigator.takesTaps,
    tapDestination: (point, out) => tapNavigator.tapDestination(point, out),
    walkTap: (point) => void tapNavigator.handleTap(point),
    walkTo: (x, y, z) => tapNavigator.navigateTo(x, y, z),
    aimAt: (point) => tapNavigator.aimAt(point),

    doors: () => {
      const bands = world.walkThroughDoors;
      if (bands !== listed) {
        listed = bands;
        doors = bands.map((band) => {
          const outdoors = spaceAt(band.centreX, band.centreZ) === SPACE_GARDEN;
          // The doorstep as it is built, a plinth or a porch over the lawn, where the park has one.
          const ground = terrainHeight(band.centreX, band.centreZ);
          const floor = outdoors ? tapNavigator.floorAt(band.centreX, band.centreZ, ground + 1) : ground;
          return { band, outdoors, floorY: Number.isFinite(floor) ? Math.max(floor, ground) : ground };
        });
      }
      return doors;
    },
    ray: (point) => rayThrough(point, camera.camera),
    hides: (ray, reach) => world.physics.hides(ray.origin, ray.direction, reach, null),
    canWalkTo: (x, y, z) => tapNavigator.canWalkTo(x, y, z),
    her: () => player.position,
    furthest: MAX_TARGET_DISTANCE,

    // A ride's own view shows none of what a press there could be for.
    pressed: (always) => {
      if (always || !parts.ownView()) input.takePointerPress();
    },
  };
}
