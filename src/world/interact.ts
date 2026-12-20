import type { HighlightTarget } from './highlight';
import type { IconThing } from '../ui/thingIcon';
import { groundDistance, heightAlongUp } from './up';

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
  /** How close (in XZ metres) a tapped point must land to count as this thing. */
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
  readonly actions?: () => readonly ZoneAction[];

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
   * Ranking when two zones both hold the player. Higher wins outright; equal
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
  /** An emoji for the chip. Optional; a chip without one is just the word. */
  readonly glyph?: string;
  /**
   * The thing the chip is about, when it is a thing with a model — drawn as a
   * picture of that model in place of {@link glyph}, which stays as the
   * fallback (`ui/thingIcon.ts`). The ice cream counter's chip shows our ice
   * cream, a flower's chip that flower.
   */
  readonly thing?: IconThing;
  run(): void;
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
  return groundDistance(x, z, zone.reachX ?? zone.standX, zone.reachZ ?? zone.standZ);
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
export function pressAction(label: string, run: () => void, glyph?: string, thing?: IconThing | null): readonly ZoneAction[] {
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
  run: () => void,
  glyph?: string,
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
 * **How much higher one point stands than another, as a storey is judged** —
 * along up (`heightAlongUp`), the one measure the pick, the reach and the
 * tap-spacing rules all ask. A difference of world `y` read the ground's own
 * lean as a storey: 0.4 m a metre at the walkable boundary, so a zone a few
 * metres down the slope from where she stood was "a floor below" her.
 */
export function storeyRise(
  a: { readonly x: number; readonly y: number; readonly z: number },
  b: { readonly x: number; readonly y: number; readonly z: number },
): number {
  return Math.abs(heightAlongUp(a.x, a.y, a.z) - heightAlongUp(b.x, b.y, b.z));
}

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
): InteractZone | null {
  let best: InteractZone | null = null;
  let bestDistance = Infinity;
  const tapped = { x, y, z };
  for (const zone of zones) {
    if (storeyRise(tapped, zone) > ZONE_HEIGHT_TOLERANCE) continue;
    const distance = groundDistance(x, z, zone.x, zone.z);
    if (distance > zone.pickRadius || distance >= bestDistance) continue;
    best = zone;
    bestDistance = distance;
  }
  return best;
}
