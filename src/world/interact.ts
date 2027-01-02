import type { HighlightTarget } from './highlight';
import type { IconThing } from '../ui/thingIcon';
import type { IconName } from '../core/icons';
import type { Actor } from './players/Actor';

/**
 * The tap-target registry, and the SELECTION RULE's vocabulary.
 *
 * Interaction in this game used to be proximity-based: you walked up to the lift
 * and it came, you stood on the slide pad and you were off, you pressed E next
 * to the grown-up and they came down with you. That is a lovely model for a
 * keyboard and a hopeless one for a finger, which points at a *thing* rather
 * than at a place — and, the family found, it is also how a six-year-old ends up
 * on a train she did not mean to board.
 *
 * So GAME_DESIGN.md's **SELECTION RULE** (28 July 2026) puts one step in front of
 * every action. Each interactive thing declares a zone here: where it is (so a
 * tap can land on it), where a child should stand (so a walk has somewhere to
 * go), and **what you can do to it right now** ({@link InteractZone.actions}).
 * `world/Selection.ts` picks exactly one of these as *selected* — by proximity,
 * by hover or by tap — the rainbow outline draws around it, and `ui/ActionChips`
 * floats its actions over the item itself. Nothing happens until one of those
 * chips (or the key it names) is pressed.
 *
 * Zones are rebuilt on demand rather than cached, because several of them move
 * (the lift doors follow the car, the trampoline pad rides its own bounce) and
 * because `actions` is evaluated live: "Get off" is on offer while the train
 * stands at a platform and gone the moment it rolls.
 */
export interface InteractZone {
  readonly id: string;
  /** For the HUD / debugging. Not shown anywhere yet. */
  readonly label: string;

  /** World position of the thing itself — what the tap has to land near. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** The height its chips hang from, when a set lift over {@link y} would lay them on the thing itself: a tall cover she should see. */
  readonly chipY?: number;
  /** How close (in XZ metres) a tapped point must land to count as this thing. */
  /** Metres over {@link y} its chip hangs, where the usual height would cover something. Omitted: worked out from the pick radius. */
  readonly chipLift?: number;
  readonly pickRadius: number;

  /** Where the character should end up. Often, but not always, the thing itself. */
  readonly standX: number;
  readonly standZ: number;
  /**
   * The height of the stand, when it is not the zone's own {@link y}: which
   * floor the walk goes to, where floors stand over each other. A tap on the
   * Rail Race walks her up its station's stairs to the platform, 8.6 m over
   * the lawn under it. `check:park` routes to it at this height. See
   * {@link standYOf}.
   */
  readonly standY?: number;

  /**
   * What a child can do to this thing **right now** — one chip each, over the
   * item itself.
   *
   * A function, and called every frame, because the interesting answers are
   * stateful: the train offers "Get off" while you are on it and it stands at
   * a platform, and nothing at all while it is rolling.
   * Returning an empty list is how a zone says "not now", and a zone with no
   * actions is never selected — which is what makes the rainbow outline mean
   * exactly one thing (see `world/Selection.ts`).
   *
   * Omitted entirely by the things you use by *arriving* rather than by
   * pressing: the trampoline, the slides, the front door. They have
   * never had a prompt and this does not give them one.
   */
  readonly actions?: (by?: Actor) => readonly ZoneAction[];

  /**
   * **This zone serves every child**: its {@link actions} are worked out for
   * the child they are asked for (`by`), and each action's `run(by)` is done
   * to her and nobody else: her body, her store, her controls.
   *
   * Without it the zone is player one's, as every zone was: it is never
   * offered to another child, so that a chip in her half can never move
   * player one (`zonesFor`). Set it in the same commit that makes the
   * subsystem behind the zone ask "who is this for".
   */
  readonly everyone?: true;

  /**
   * How close (in XZ metres, from `standX/standZ`) counts as "standing at it",
   * for proximity selection. Defaults to {@link DEFAULT_STAND_RADIUS}.
   *
   * Set it when the system that owns the zone gates its own E key *tighter*
   * than that — the flowers pick within 1.3 m — so that a chip saying "Pick"
   * can never be showing somewhere the press would be ignored.
   */
  readonly standRadius?: number;

  /**
   * Where {@link standRadius} is measured from, when that is not the stand:
   * a creature you can walk up to from every side (the Library's baby dragon,
   * #719) is "stood at" within a ring round itself, while a tap still walks
   * her to `standX/standZ`. Both or neither. See {@link reachDistance}.
   */
  readonly reachX?: number;
  readonly reachZ?: number;

  /**
   * Ranking when two zones both hold the player and offer actions of the same
   * {@link ACTION_PRIORITY}. Higher wins outright; equal
   * ranks are settled by distance. Defaults to 0.
   *
   * This is the old "an interactable you can act on beats a sign you can read"
   * precedence, promoted out of `Game`'s wiring: signs sit at -1, everything
   * else at 0.
   */
  readonly selectRank?: number;

  /**
   * Selectable while a ride owns the character. Defaults to false.
   *
   * True for exactly one thing today — the train's own stations, so that a child
   * sitting in a carriage at a platform is offered "Get off". Everything else in
   * the park is, by definition, out of reach while you are on a ride, and a
   * rainbow flashing past the window as the train rolls by a flowerbed would be
   * noise.
   */
  readonly selectableWhileRiding?: boolean;

  /** One tap does it, as a click does: there is nothing here to do by accident. */
  readonly atOnce?: boolean;
  /** One of a row: left and right go to the next along, however much taller one is than another. */
  readonly inRow?: boolean;

  /**
   * The short word the action chip shows when a zone does not spell out its own
   * actions — "Shop", "Ride", "Climb", "Play". Optional and additive, because
   * {@link defaultVerb} derives a sensible one from `id` for every zone that
   * doesn't set it.
   */
  readonly verb?: string;

  /**
   * What to draw the rainbow around, for GAME_DESIGN.md's HIGHLIGHT RULE — the
   * `Object3D` (or the one `InstancedMesh` instance) this zone stands for. See
   * `world/highlight.ts` for the helpers, `world/Highlights.ts` for the system.
   *
   * Optional, and deliberately so: **a zone that omits it is still
   * highlighted**, with a rainbow ring sized from its own `pickRadius`. Naming
   * an object upgrades that ring to an outline of the real silhouette.
   */
  readonly highlight?: HighlightTarget;
  /**
   * What a mouse points at, and what the rainbow goes round while it does, for
   * a zone with no {@link highlight}: a tap still picks it by its own ball, and
   * by a tap or by standing there it still has the ring.
   */
  readonly outline?: readonly HighlightTarget[];
  /** She is inside it, with no thing to tell from another: no rainbow round it, and no ring at her feet. */
  readonly unringed?: true;

  /**
   * **What a tap must hit to pick this zone, part by part**, when one box round
   * the whole {@link highlight} would be mostly air: each part is picked by its
   * own box (`world/pickBox.ts` measures each), the nearest hit wins, and the
   * rainbow still hugs the whole highlight. Omitted, the highlight's one box
   * picks it, as for every other zone.
   *
   * The hot air balloon is why: a basket 2.3 m across under an envelope 9.2 m
   * across, so one box round both is the envelope's width all the way down to
   * the deck, and a tap on the grass beside the basket — 4.5 m from anything
   * drawn — boarded her (`check:tap-open-ground`, park 3).
   */
  readonly pickParts?: readonly HighlightTarget[];
}

/**
 * One thing you can do to a selected item: one chip, and a short call to action
 * on it.
 *
 * Since the sign card was removed (10 August 2026) the chip is the *only* thing
 * shown over an item, so its `label` carries the whole call to action — "See the
 * view", "Race the carts!", "Pick the flower!". It still obeys GAME_DESIGN.md's
 * BREVITY RULE: a very short phrase that implies what the thing is by naming what
 * you do to it, never a sentence and never a separate heading.
 */
export interface ZoneAction {
  readonly id: string;
  readonly label: string;
  /** A drawing for the chip (`core/icons.ts`). Optional; a chip without one is just the word. */
  readonly glyph?: IconName;
  /**
   * The thing the chip is about, when it is a thing with a model — drawn as a
   * picture of that model in place of {@link glyph}, which stays as the
   * fallback (`ui/thingIcon.ts`). The ice cream counter's chip shows our ice
   * cream, a flower's chip that flower. `null` when the thing it would picture
   * is not there to picture, which shows {@link glyph}.
   */
  readonly thing?: IconThing | null;
  /**
   * **How much this action matters against everything else on offer** — see
   * {@link ACTION_PRIORITY}. Omitted: ordinary.
   */
  readonly priority?: number;
  /**
   * Always on the second chip's key (F, or X on a pad), even with no first chip
   * beside it — so that a key never changes from this to the first one's
   * action under her finger.
   */
  readonly second?: true;
  /**
   * Her hop button does this too, and it is the button the chip names (Space,
   * or A on a pad): a fourth chip's way up from a table, past the three chips'
   * own keys. Whoever offers it hears the button itself.
   */
  readonly hop?: true;
  /** Every word this chip may say here: it is as wide as the longest, so that no button moves as she goes from thing to thing. */
  readonly wideAs?: readonly string[];
  /** Another child has it (`players/Busy.ts`): the chip is drawn faint, names no key and does nothing. See {@link takenChip}. */
  readonly taken?: true;
  /**
   * Does it, for `by`: the child whose chip, key or tap this was. Absent
   * (a check calling it bare, a subsystem not yet converted) means player
   * one: `ParkPlayers.or(by)`.
   */
  run(by?: Actor): void;
}

/**
 * **The action button's priorities** (Jim, 25 Dec 2026: *"low priority actions
 * can be shown, which don't override higher priority ones"*). Higher wins, and
 * wins outright: only the actions of the highest priority on offer are shown,
 * whatever is nearer, and whatever {@link InteractZone.selectRank} says —
 * that settles between things of the *same* priority.
 *
 * `low` is something nice to offer when there is nothing else to do. It is
 * offered only by where she stands and looks, never by pointing at it, so it
 * cannot swallow a tap or a hover meant for something else; and it waits for
 * her to have finished with the button (`Selection`'s `LOW_PRIORITY_WAIT`).
 * `world/Selection.ts` applies all of it, for every action there is.
 */
export const ACTION_PRIORITY = { ordinary: 0, low: -1 } as const;

/** The highest priority among `actions`; `-Infinity` for none. */
export function topPriority(actions: readonly ZoneAction[]): number {
  let top = -Infinity;
  for (const action of actions) top = Math.max(top, action.priority ?? ACTION_PRIORITY.ordinary);
  return top;
}

/** Those of a zone's `actions` that show: the ones of its highest priority. */
export function actionsOnShow(actions: readonly ZoneAction[]): readonly ZoneAction[] {
  const top = topPriority(actions);
  const shows = (action: ZoneAction): boolean => (action.priority ?? ACTION_PRIORITY.ordinary) === top;
  return actions.every(shows) ? actions : actions.filter(shows);
}

/** Has this zone nothing better than a low priority action to offer? Such a zone cannot be pointed at. */
export function onlyLowPriority(zone: InteractZone, by?: Actor): boolean {
  const actions = zone.actions?.(by) ?? [];
  return actions.length > 0 && topPriority(actions) < ACTION_PRIORITY.ordinary;
}

/** Standing this close to a zone's stand point selects it. */
export const DEFAULT_STAND_RADIUS = 3;

export function standRadiusOf(zone: InteractZone): number {
  return zone.standRadius ?? DEFAULT_STAND_RADIUS;
}

/**
 * **How far (x, z) is from where a zone's reach is measured** — its
 * `reachX/reachZ` if it has them, else its stand: the one owner of "is she
 * standing at it", against {@link standRadiusOf}.
 */
/** The height a tap walks her to: {@link InteractZone.standY}, else the zone's own. */
export function standYOf(zone: InteractZone): number {
  return zone.standY ?? zone.y;
}

export function reachDistance(zone: InteractZone, x: number, z: number): number {
  return Math.hypot(x - (zone.reachX ?? zone.standX), z - (zone.reachZ ?? zone.standZ));
}

/**
 * The one-action list for a single-purpose zone: "what pressing E here does",
 * named, and wired straight to the thing that does it.
 *
 * `id` is always `primary`, which is also what makes it the action E runs and
 * the one whose key hint the chip shows.
 *
 * ### `run` used to be a broadcast, and that was issue #122
 *
 * Until 5 August 2026 this built `run: () => interactPress?.()` — a module-level
 * hook `Game` wired to `input.pressVirtual('interact')`. A chip therefore did
 * not call the thing it named; it **shouted "somebody use something"** into the
 * input system, and twelve systems each read that edge and each decided, from
 * its own proximity radius, whether the press had been meant for it. Those radii
 * disagreed with each other and with {@link standRadiusOf}, so at a station with
 * a flower 1.2 m away the chip said "Get on" and E picked the flower.
 *
 * `run` is now a real closure onto one named thing. There is no longer any way
 * for a press to reach a system that the selection was not pointing at — see
 * `world/InteractRouter.ts`, and `InputSystem.takeInteractPress`, which is now
 * the only reader of the key at all.
 */
export function pressAction(label: string, run: (by?: Actor) => void, glyph?: IconName, thing?: IconThing | null): readonly ZoneAction[] {
  return [
    {
      id: PRIMARY_ACTION,
      label,
      ...(glyph === undefined ? {} : { glyph }),
      ...(thing ? { thing } : {}),
      run,
    },
  ];
}

/**
 * **The one chip of a thing another child is using** (`players/Busy.ts`):
 * it says so, faintly, and pressing it does nothing. For where an absent chip
 * would leave her wondering why the seat she is stood at offers nothing;
 * return `[]` instead where there is nothing to wonder about.
 */
export function takenChip(label = 'Taken', glyph?: IconName): readonly ZoneAction[] {
  return [{ id: PRIMARY_ACTION, label, ...(glyph === undefined ? {} : { glyph }), taken: true, run: () => {} }];
}

/**
 * **The zones on offer to `by`**: all of them to player one, and to any other
 * child only those that say they serve {@link InteractZone.everyone}. So a
 * subsystem not yet converted is simply not offered to a second child, never
 * offered and then done to the wrong one. `out` is filled and returned for a
 * second child; player one gets `zones` itself.
 */
export function zonesFor(zones: readonly InteractZone[], by: Actor | undefined, out: InteractZone[]): readonly InteractZone[] {
  if (by === undefined || by.index === 0) return zones;
  out.length = 0;
  for (const zone of zones) if (zone.everyone) out.push(zone);
  return out;
}

/** The action E runs, and the one a chip shows a key hint on. */
export const PRIMARY_ACTION = 'primary';

/**
 * A zone with exactly one action, named by {@link zoneVerb} and doing `run`.
 *
 * Every zone the SELECTION RULE inherited was single-purpose — a shop shops, a
 * flower is picked, a tree is climbed — and each one already had a word for
 * itself in {@link DEFAULT_VERBS}. This is that word, with an exclamation mark
 * on it, wrapped as the zone's one chip. Boring on purpose: the interesting
 * zones (the train) spell their actions out by hand.
 *
 * `run` is second rather than last because it is the part that matters: a zone
 * that names an action without saying what it does is the shape of bug this
 * whole file was rewritten to make unwriteable (see {@link pressAction}).
 */
export function pressZone(
  zone: Omit<InteractZone, 'actions'>,
  run: (by?: Actor) => void,
  glyph?: IconName,
  label?: string,
  /** The thing the chip is about — see {@link ZoneAction.thing}. Asked each time the chip is built. */
  thing?: () => IconThing | null,
): InteractZone {
  const full = zone as InteractZone;
  return { ...full, actions: () => pressAction(label ?? `${zoneVerb(full)}!`, run, glyph, thing?.()) };
}

/**
 * A sensible default verb for a zone that doesn't set {@link
 * InteractZone.verb} explicitly, keyed off the `id` prefixes every
 * registration site already uses. Order matters — more specific prefixes
 * (individual stalls) are checked before the generic `stall:` fallback.
 */
const DEFAULT_VERBS: readonly (readonly [prefix: string, verb: string])[] = [
  ['shop-', 'Shop'],
  ['stall:dodgems', 'Ride'],
  ['stall:spaceFerrisWheel', 'Ride'],
  ['stall:spookyHouse', 'Enter'],
  ['stall:keebHouse', 'Go in'],
  ['stall:chips', 'Eat'],
  ['stall:', 'Play'], // waterFight, facePaint and any future stall
  ['frontDoor', 'Enter'],
  ['lift-', 'Ride'],
  ['stairs-', 'Climb'],
  ['tree-', 'Climb'],
  ['flower:', 'Pick'],
  ['grownUp', 'Ask'],
  ['toilets', 'Go'],
  ['train-station-', 'Ride'],
];

export function defaultVerb(zone: InteractZone): string {
  for (const [prefix, verb] of DEFAULT_VERBS) {
    if (zone.id.startsWith(prefix)) return verb;
  }
  return 'Go';
}

/** The verb to show for this zone: its own if set, else {@link defaultVerb}. */
export function zoneVerb(zone: InteractZone): string {
  return zone.verb ?? defaultVerb(zone);
}

/** How far above or below a zone a tapped point may land and still count. */
export const ZONE_HEIGHT_TOLERANCE = 2.2;

/**
 * The zone whose centre is nearest the tapped point, or `null` if the tap landed
 * on plain ground.
 *
 * Nearest-centre rather than first-match: the lift doors and the lift car
 * overlap, and a child aiming at the middle of a thing should get that thing.
 */
export function pickInteractZone(
  zones: readonly InteractZone[],
  x: number,
  y: number,
  z: number,
  by?: Actor,
): InteractZone | null {
  let best: InteractZone | null = null;
  let bestDistance = Infinity;
  for (const zone of zones) {
    if (Math.abs(y - zone.y) > ZONE_HEIGHT_TOLERANCE) continue;
    const dx = x - zone.x;
    const dz = z - zone.z;
    const distance = Math.hypot(dx, dz);
    if (distance > zone.pickRadius || distance >= bestDistance) continue;
    if (onlyLowPriority(zone, by)) continue;
    best = zone;
    bestDistance = distance;
  }
  return best;
}
