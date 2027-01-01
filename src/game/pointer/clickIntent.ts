import { Vector3, type Ray } from 'three';
import type { IconName } from '../../core/icons';
import type { ScreenPoint, TapPoint } from '../../core/input/PointerControls';
import type { TapDestination } from '../../entities/TapNavigator';
import { zoneVerb, type InteractZone, type ZoneAction } from '../../world/interact';
import type { PortalBand } from '../../world/tapSpacing';
import { doorEntered, doorPointedAt, doorWalk, type ClickDoor } from './clickDoors';

/**
 * **What would a click here do?** The one owner of the question, for the
 * click itself and for the mouse cursor that says it beforehand.
 *
 * Jim, 1 January 2027: *"implement novelty/interesting cursors that show thing
 * that will happen on click, ie if a click will make the user walk to a spot,
 * show a legs walking icon, and also pre-highlight the spot they will walk to
 * under the cursor on click"*, *"if hovering on a door, show a door mouse
 * cursor with an arrow pointing into the door etc"*, and *"if the mouse player
 * moves their cursor to the other player's split, make it show a 'no action'
 * cursor."*
 *
 * A cursor that says one thing over a click that does another is worse than
 * no cursor, so there is one decision and two readers of it:
 *
 * - {@link resolveClick} says what a press at a place on the screen would do
 *   ({@link ClickIntent}) and changes nothing.
 * - {@link performClick} does exactly what an intent says. The tap handler is
 *   `performClick(resolveClick(...))` and nothing else (`Game`'s `onTap`), so
 *   there is no second list of cases for a click to follow.
 * - `HoverIntent` resolves the same way for where the mouse is, and shows it:
 *   the cursor ({@link ClickIntent.cursor}) and the spot on the ground
 *   ({@link ClickIntent.spot}).
 *
 * The cases, in the order a press is offered to them, are {@link ClickDoes}.
 * Everything the park has to be asked is in {@link ClickDeps}, which is what
 * lets `test/input/click-intent.test.ts` hold the two readers together.
 */

/**
 * Every outcome a press on the park can have, in the order they are tried.
 * The first that applies is the one, as it always was in `Game`'s tap handler.
 */
export type ClickDoes =
  /** The mouse is over another player's picture: nothing of hers is there. */
  | 'otherView'
  /** The park is not given presses at all just now: an invite is up, a photo is being taken, the mouse is looking round. */
  | 'ignored'
  /** Asleep in a hotel bed: a press anywhere wakes her. */
  | 'wake'
  /** A baby snake's close-up: a press anywhere skips it. */
  | 'skip'
  /** Up a tree: a press anywhere means come down. */
  | 'comeDown'
  /** On the tortoise: a press anywhere hops her off. */
  | 'hopOff'
  /** On a story cushion: a press anywhere gets her up. */
  | 'standUp'
  /** Watching the telly, on one of the remote's buttons: it is pressed. */
  | 'remote'
  /** Watching the telly, anywhere else: nothing. */
  | 'remoteNothing'
  /** Under a parachute, on the park: she steers for there. */
  | 'steer'
  /** Under a parachute, on nothing: nothing. */
  | 'steerNothing'
  /** A mouse on a thing with something to do: it is done, after a walk to it if she is not there. */
  | 'zone'
  /** One of her companions: into her backpack. */
  | 'pet'
  /** A finger on a thing: it is selected, and no more (the SELECTION RULE). */
  | 'select'
  /** The slide on the castle's roof: she walks up its steps to the top. */
  | 'slide'
  /** A doorway: she walks in through it. */
  | 'door'
  /** Open ground: she walks there. */
  | 'walk'
  /** Able to fly, and somewhere above her: she flies there. */
  | 'fly'
  /** She is on a ride, or being walked somewhere: a press on the park moves nothing. */
  | 'busy'
  /** Nowhere she can go: the sky, a roof she cannot reach, too far away. */
  | 'nothing';

/** The drawings a mouse cursor can be (`cursors.ts`). `plain` is the browser's own arrow. */
export type CursorKind = 'plain' | 'none' | 'walk' | 'door' | 'talk' | 'use' | 'ride' | 'getUp' | 'comeDown' | 'skip' | 'steer';

/** What a press at one place would do. One is kept and written over: see {@link resolveClick}. */
export interface ClickIntent {
  does: ClickDoes;
  /** The cursor that says so. */
  cursor: CursorKind;
  /** The thing, for `zone` and `select`. */
  zone: InteractZone | null;
  /** Which companion, for `pet`. */
  pet: string | null;
  /** Where she would go or steer for: `walk`, `fly`, `slide`, `door`, `steer`. */
  readonly at: Vector3;
  /** Is {@link at} a spot to mark on the ground before the press: where she would walk or fly to. */
  spot: boolean;
  /** A `door` out in the park: she is walked to {@link at}, through it (`clickDoors.ts`'s `doorWalk`). Not an interior's way out, which the tap itself walks her through. */
  toDoor: boolean;
}

export function newClickIntent(): ClickIntent {
  return { does: 'nothing', cursor: 'none', zone: null, pet: null, at: new Vector3(), spot: false, toDoor: false };
}

/** The presses that mean one thing wherever they land, while she is doing something a press ends. */
export type AnywherePress = 'wake' | 'skip' | 'comeDown' | 'hopOff' | 'standUp';

/** Everything {@link resolveClick} and {@link performClick} ask of the park. `Game` answers (`parkClicks.ts`). */
export interface ClickDeps {
  /** The park is given no presses: the mouse is looking round, an invite is up, a photo is being taken. */
  ignored(): boolean;
  /** What a press anywhere does just now, or null for the usual. */
  anywhere(): AnywherePress | null;
  doAnywhere(which: AnywherePress): void;
  /** The telly's remote, while she sits watching; null when she is not. */
  remote(): { pointing(): boolean; tap(ndcX: number, ndcY: number): void } | null;
  parachuting(): boolean;
  /** Where on the park a press lands for steering a parachute, into `out`; false for nowhere. */
  parachuteSpot(point: ScreenPoint, out: Vector3): boolean;
  steerParachute(x: number, z: number): void;

  /** What a click of the mouse here would be on (`Selection.zoneClicked`). */
  zoneClicked(point: ScreenPoint): InteractZone | null;
  /** The same for where the mouse is, from this frame's one pick (`Selection.hoveredZone`). */
  zoneHovered(): InteractZone | null;
  /** What a finger's tap here would land on (`Selection.zoneTapped`). */
  zoneTapped(point: ScreenPoint): InteractZone | null;
  /** What using `zone` does: its first chip. */
  primaryOf(zone: InteractZone): ZoneAction | null;
  /** The mouse was clicked on `zone`, or on no thing at all (`Selection.click`). */
  clickZone(zone: InteractZone | null): void;
  /** A finger tapped `zone`, or no thing at all (`Selection.tap`). */
  tapZone(zone: InteractZone | null): void;

  /** Which companion is under a press, by its `uid`. */
  petAt(point: ScreenPoint): string | null;
  putAway(uid: string): void;

  /** The top of the slide on the castle's roof, if the press is on the slide. */
  slideTop(point: ScreenPoint): { readonly x: number; readonly y: number; readonly z: number } | null;

  /** Can a press on the park move her at all: not on a ride, not being walked somewhere. */
  takesTaps(): boolean;
  /** Where a tap here would send her (`TapNavigator.tapDestination`). */
  tapDestination(point: ScreenPoint, out: TapDestination): boolean;
  /** The tap itself (`TapNavigator.handleTap`). */
  walkTap(point: TapPoint): void;
  /** Walk to a place, routed (`TapNavigator.navigateTo`). */
  walkTo(x: number, y: number, z: number): void;
  /** A tap that selected a thing is also where to fly to, should she take off (`TapNavigator.aimAt`). */
  aimAt(point: ScreenPoint): void;

  /** Every doorway she goes through by walking into it. */
  doors(): readonly ClickDoor[];
  /** The ray through a place on her picture, from the park's own camera. Written over by the next call. */
  ray(point: ScreenPoint): Ray;
  /** Is something drawn in the way along `ray` before `reach` metres? */
  hides(ray: Ray, reach: number): boolean;
  /** Can she walk to a place from where she stands, by her route map (`TapNavigator.canWalkTo`). */
  canWalkTo(x: number, y: number, z: number): boolean;
  /** Where she is, and the furthest from there a walk may be asked for, metres. */
  her(): Readonly<Vector3>;
  readonly furthest: number;

  /**
   * The press was for something: nobody further on takes it for the start of
   * a look round. `always`: also while a ride's own camera has the picture.
   */
  pressed(always: boolean): void;
}

/** A press at a place, as the tap handler and the hover both give it. */
export type PressPoint = ScreenPoint & { readonly mouse?: boolean };

const destination: TapDestination = { kind: 'walk', x: 0, y: 0, z: 0, reach: Infinity, through: false };

/**
 * **What a press at `point` would do**, written into `out` and returned.
 * Changes nothing in the park.
 *
 * `hovering`: for where the mouse is resting, not for a press being made. The
 * same cases in the same order; the one difference is where the thing under
 * the mouse comes from, which is the hover's pick of this frame rather than a
 * second pick of the same place ({@link ClickDeps.zoneHovered}).
 */
export function resolveClick(deps: ClickDeps, point: PressPoint, hovering: boolean, out: ClickIntent): ClickIntent {
  out.zone = null;
  out.pet = null;
  out.spot = false;
  out.toDoor = false;

  if (Math.abs(point.ndcX) > 1 || Math.abs(point.ndcY) > 1) return say(out, 'otherView', 'none');
  if (deps.ignored()) return say(out, 'ignored', 'none');

  const anywhere = deps.anywhere();
  if (anywhere) return say(out, anywhere, anywhere === 'comeDown' ? 'comeDown' : anywhere === 'skip' ? 'skip' : 'getUp');

  const remote = deps.remote();
  if (remote) return remote.pointing() ? say(out, 'remote', 'use') : say(out, 'remoteNothing', 'plain');

  if (deps.parachuting()) return deps.parachuteSpot(point, out.at) ? say(out, 'steer', 'steer') : say(out, 'steerNothing', 'none');

  const mouse = hovering || point.mouse === true;
  if (mouse) {
    const zone = hovering ? deps.zoneHovered() : deps.zoneClicked(point);
    if (zone) {
      out.zone = zone;
      return say(out, 'zone', cursorForZone(zone, deps.primaryOf(zone)));
    }
  }

  const pet = deps.petAt(point);
  if (pet !== null) {
    out.pet = pet;
    return say(out, 'pet', 'use');
  }

  if (!mouse) {
    const zone = deps.zoneTapped(point);
    if (zone) {
      out.zone = zone;
      return say(out, 'select', 'use');
    }
  }

  const top = deps.slideTop(point);
  if (top) {
    out.at.set(top.x, top.y, top.z);
    out.spot = true;
    return say(out, 'slide', 'walk');
  }

  if (!deps.takesTaps()) return say(out, 'busy', 'plain');

  const found = deps.tapDestination(point, destination);
  if (found) out.at.set(destination.x, destination.y, destination.z);
  if (found && destination.kind === 'fly') {
    out.spot = true;
    return say(out, 'fly', 'walk');
  }

  // An interior's way out: the tap itself walks her on through it.
  if (found && destination.through) return say(out, 'door', 'door');
  const doors = deps.doors();
  const ray = deps.ray(point);
  const entered = found ? doorEntered(doors, destination.x, destination.z) : null;
  // The floor of a doorway indoors: the tap walks her onto it.
  if (entered && !entered.outdoors) return say(out, 'door', 'door');
  // A door out in the park: the ground she would walk to is in its doorway,
  // or the mouse is on the door itself, as it is drawn, and not on ground
  // this side of it. Either way she is walked in through it.
  let door: { readonly band: PortalBand; readonly floorY: number } | null = entered;
  if (!door) {
    const met = doorPointedAt(doors, ray, found ? destination.reach : Infinity);
    if (met && !deps.hides(ray, met.near)) door = met;
  }
  if (door) {
    const her = deps.her();
    doorWalk(door, her.x, her.z, out.at);
    // Only a doorway her route map reaches: sent to one it does not, she would stop at its step, and the cursor would have lied.
    if (out.at.distanceTo(her) <= deps.furthest && deps.canWalkTo(out.at.x, out.at.y, out.at.z)) {
      out.toDoor = true;
      return say(out, 'door', 'door');
    }
    if (found) out.at.set(destination.x, destination.y, destination.z);
  }

  if (!found) return say(out, 'nothing', 'none');
  out.spot = true;
  return say(out, 'walk', 'walk');
}

function say(out: ClickIntent, does: ClickDoes, cursor: CursorKind): ClickIntent {
  out.does = does;
  out.cursor = cursor;
  return out;
}

/**
 * **Does what `intent` says**, for the press at `point` it was resolved for.
 * Nothing here decides anything: every branch is one outcome of
 * {@link ClickDoes}, done the way `Game`'s tap handler always did it.
 */
export function performClick(deps: ClickDeps, point: TapPoint, intent: ClickIntent): void {
  const { does } = intent;
  switch (does) {
    case 'otherView':
    case 'ignored':
    case 'steerNothing':
      return;
    case 'wake':
    case 'skip':
    case 'comeDown':
    case 'hopOff':
    case 'standUp':
      deps.doAnywhere(does);
      return;
    case 'remote':
    case 'remoteNothing':
      // The remote's own say on whether a button is under it: nothing, if not.
      deps.remote()?.tap(point.ndcX, point.ndcY);
      return;
    case 'steer':
      deps.steerParachute(intent.at.x, intent.at.z);
      return;
    case 'zone':
      deps.clickZone(intent.zone);
      deps.pressed(true);
      return;
    default:
  }

  // A click of the mouse that was on no thing puts away what was chosen.
  if (point.mouse) deps.clickZone(null);

  if (does === 'pet') {
    if (intent.pet !== null) deps.putAway(intent.pet);
    deps.pressed(false);
    return;
  }

  if (!point.mouse) {
    // GAME_DESIGN.md's SELECTION RULE, step 1: a tap that lands on a thing
    // *selects* it and goes no further. Selection is free — it costs no walk —
    // and that is exactly what makes a distant thing take two taps and stops
    // a child doing anything by accident.
    if (does === 'select') {
      deps.tapZone(intent.zone);
      deps.aimAt(point); // and where to fly to, if she does
      deps.pressed(false);
      return;
    }
    // A tap on open ground is also "never mind that".
    deps.tapZone(null);
  }

  // A tap on the slide on the castle's roof walks her up its steps to it: the
  // chute itself runs out past the battlement, where no tap can land.
  if (does === 'slide' || (does === 'door' && intent.toDoor)) {
    deps.walkTo(intent.at.x, intent.at.y, intent.at.z);
    return;
  }
  // `walk`, `fly` and an interior's way out are the tap itself; so are `busy`
  // and `nothing`, which it refuses as it always has.
  deps.walkTap(point);
}

const DOOR_WORDS = /^(enter|go in|come in)\b/i;
const TALK_WORDS = /^(talk|ask|say h|hello|hiss hello|check in)/i;
const RIDE_WORDS = /^(ride|get on|call the lift)\b/i;
const RIDE_GLYPHS: ReadonlySet<IconName> = new Set<IconName>(['ferris', 'car', 'cart', 'train', 'balloon', 'lift', 'slide', 'waterslide', 'parachute']);

/**
 * **Which cursor a thing gets**: what kind of doing its first chip is. A door
 * to go in, somebody to talk to, a ride to get on, and a hand for everything
 * else she uses, takes or looks at.
 *
 * Read off what the thing already says of itself, the chip's words, its
 * drawing and the zone's verb, so a thing added to the park tomorrow gets a
 * cursor without knowing there are any. A thing that reads wrongly here is a
 * hand, which is never a lie.
 */
export function cursorForZone(zone: InteractZone, action: ZoneAction | null): CursorKind {
  const words = action?.label ?? '';
  const verb = zoneVerb(zone);
  if (DOOR_WORDS.test(words) || verb === 'Enter' || verb === 'Go in') return 'door';
  if (TALK_WORDS.test(words) || verb === 'Ask' || verb === 'Talk') return 'talk';
  if (RIDE_WORDS.test(words) || verb === 'Ride' || (action?.glyph !== undefined && RIDE_GLYPHS.has(action.glyph))) return 'ride';
  return 'use';
}
