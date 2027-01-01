import { Group, Quaternion, Vector3, type Box3, type Object3D } from 'three';
import { clamp, clamp01, TAU, turnTowards } from '../../core/mathUtils';
import { disposeTree } from '../../art/style/materials';
import { hasWalk, type AssetHandle, type CreatureHandle } from '../../art/style/asset';
import type { Expression } from '../../art/style/faces';
import { createJetpack, type JetpackHandle, WORN_PACKS } from '../../art/models/jetpack';
import { coloursOf } from '../../art/models/parachute';
import type { ParachutePackHandle } from '../../art/models/parachutePack';
import { PARACHUTE } from '../../world/balloon/parachutePart';
import { PET_CLOTHES, loadPetClothes, measurePetFit, needsPetClothes, outfitToDraw, wearOutfit, type PetFit, type WornOutfit } from '../../art/models/petClothes';
import type { PetOutfit } from '../../state/types';
import { KID_HEIGHT } from '../../art/models/kid';
import { BUILDING_STEP_UP, PLAYER_RADIUS, PLAYER_MAX_SPEED } from '../../core/constants';
import { chewNod } from './chew';
import { HerWay, type WayPoint } from './herWay';
import type { Interest } from './interests';
import type { ShopItem } from '../../world/building/shops/catalogue';
import type { PetBedSpot } from '../../world/hotel/Hotel';
import { BED_POSE_X, BED_POSE_Y, posedBox, sleepingBox } from '../../world/hotel/petBedFit';
import type { SlideSeat } from '../../world/slide/petRiders';
import type { CompanionSeat } from '../Player';
import { RIDE_RECLINE } from '../ridePose';
import { faceOnGround, upFor } from '../../world/up';
import { jumpAt } from './bushPlay';
import { ASIDE_STEP, floorBeside, strollsTo, walksStraight } from './petFooting';
import { choiceStream } from './personality';
import { PetWander, type Surroundings } from './petWander';
import { CrowdBody } from '../npc/crowdBody';
import type { BodyShape, HeldUp, Physics } from '../../physics/Physics';

/**
 * One cute thing walking behind you.
 *
 * Two sorts, decided by what the model can actually do rather than by what
 * shop it came from — which means a new asset joins the parade correctly the
 * day it is written, without anyone remembering to add it to a list:
 *
 * - **walker** — anything implementing `CreatureHandle`: RiPika, Biscuit, the
 *   pets, later the minis. Driven through `setWalkPhase`, speed-matched to the
 *   ground it covers so the legs never skate.
 * - **hopper** — a cute thing with no walk cycle at all, like the Twinkle Star.
 *   It bounces along instead, which is funnier than sliding.
 *
 * There used to be a third, **floater**, for balloons — riding along above the
 * line on their string. Balloons no longer walk at all: they are *held*, above
 * the player, on a string (see `entities/HeldBalloon.ts` and
 * `Parade.ts`'s `isOut`, which excludes them outright), so a balloon never
 * reaches a `ParadeMember` to need a style in the first place.
 */
export type MemberStyle = 'walker' | 'hopper';

/** Anything that can pull a face. Creatures can; so could a hopper, in principle. */
interface Expressive {
  setExpression(name: Expression): void;
}

/** How fast a follower has to travel to count as "flat out", in m/s. */
const TOP_SPEED = 4.2;
/** How far it leans the way it flies, at her pace, radians. */
const FLY_LEAN = 0.42;

/** Seconds for the follow spring to close most of the gap. Bigger = dreamier. */
const FOLLOW_SMOOTH = 0.19;

/** Radians per second a follower can turn. Generous — they are small and light. */
const TURN_SPEED = 7;

/** …and how fast it turns to look at something it has walked up to. */
const LOOK_TURN = 4.5;

/** Peak height of a member's copycat hop, in metres. */
const HOP_HEIGHT = 0.42;

/** Seconds a hop lasts. */
const HOP_SECONDS = 0.44;

/** Seconds the pop-in / poof-out takes. */
const POP_SECONDS = 0.34;
/** Seconds a hop into her backpack takes, and how far over the bag's mouth it is steered, metres. */
const BAG_HOP_SECONDS = 0.65;
const BAG_HOP_RISE = 2.2;
/** How often a companion waiting in her backpack for room asks again, seconds. */
const ROOM_ASK_SECONDS = 0.25;
/** How long a companion that stepped aside keeps out of the way after the walker it held up was last held, seconds. */
const ASIDE_SECONDS = 1.2;
/**
 * The crowd rule's one switch, for a check to turn it off and watch the
 * story go red (`LIBRARY_CHECK_MUTATE=no-step-aside`): a companion never
 * steps aside, as before #891. Never turned off in the game.
 */
export const STEP_ASIDE = { enabled: true };
/** How far clear of a held-up walker's way it steps, past both their widths, metres. */
const ASIDE_SLACK = 0.15;
/** In someone's way with nowhere to step aside to for this long, it hops into her backpack, seconds. */
const NO_ROOM_SECONDS = 0.4;
/** How long one that hopped into her backpack to make way stays there before it asks for room, seconds. */
const GAVE_WAY_SECONDS = 1;
/**
 * **Stuck**: asked to walk at least {@link STUCK_ASK} m/s and getting under
 * {@link STUCK_SHARE} of it, for this long, seconds — then it plans its way
 * again (see {@link ParadeMember.minds}).
 */
const STUCK_SECONDS = 0.5;
/** The slowest walk asked of it that can count as stuck, metres a second: below it, it is settling at its place. */
const STUCK_ASK = 0.5;
/** How long it keeps to exactly where she walked once it has been held up, seconds. */
const HUG_SECONDS = 0.6;
/** The share of the walk asked of it that it must make in a frame not to count as stuck. */
const STUCK_SHARE = 0.1;
/**
 * **Lost**: further than this from its place in her line, metres, and getting
 * no nearer ({@link NOT_CLOSING_SECONDS}) — then as when stuck. Walking her line it
 * keeps within a stride of its place at any pace, a dash's included (0.1 m at
 * 56 m/s, check:tap-dash). The stuck test alone asks only whether its walk is
 * getting anywhere, and a walk that is going somewhere else passes it:
 * check:tap-dash, 12 Dec 2026, seed 5 — Bunny, off her line beside a railway
 * bridge she had run up, was walked along under it at a waypoint on its deck
 * overhead, shunted a few centimetres along the fence every few frames, and
 * was 46 m behind her when she arrived.
 */
const LOST_METRES = 8;
/**
 * **Out of bed, it walks back however far that is** (#605): for this long
 * after {@link ParadeMember.getOutOfBed}, or until it is within
 * {@link LOST_METRES} of its place, distance alone does not send it into her
 * backpack — only a walk that is getting nowhere does ({@link STUCK_SECONDS}).
 * Jim: *"the pets should ALWAYS use normal path finding by default to get to
 * where they need to go."* Since the hotel suite grew 1.5× (19 Dec 2026) a
 * companion that slept in the pet room wakes 9 m or more from her line in a
 * side bedroom, and the leash popped it through the partition instead of
 * letting it walk round. Bounded, so a walk back that is going somewhere else
 * (the seed-5 bridge, above) is still brought along in the end. Seconds.
 */
const OUT_OF_BED_SECONDS = 10;
/**
 * **Gone by**: its own place in the line this far from where it stands aside,
 * metres, and the walker it gave way to has passed — it follows again, however
 * long {@link ASIDE_SECONDS} has left (see {@link ParadeMember.stepAside}).
 */
const ASIDE_PASSED = 2;

/**
 * **Out of her way before she gets there** — Jim, 21 Dec 2026: *"they should
 * actively move out of the player's way when they are trying to walk past
 * them, not merely stay as passive, and not always move behind - sometimes
 * they should move away to get out of the player's way"*. See
 * {@link ParadeMember.giveWay}. The switch is for an instrument to turn it off
 * and watch the blocking come back (`measure:pets-give-way`); never off in the
 * game.
 */
export const GIVE_WAY = { enabled: true };
/** How far clear of her way it goes when it steps aside, past the edge of her lane, metres. */
const YIELD_ASIDE_MARGIN = 0.2;
/** When it trots away instead: how far on along her way, and how far clear of her lane, metres. */
const YIELD_AWAY_AHEAD = 1.3;
const YIELD_AWAY_MARGIN = 0.55;
/** How often a companion gets out of her way by trotting off ahead and aside rather than stepping straight aside, when there is time for either. */
const YIELD_AWAY_SHARE = 0.4;
/** The least time before she reaches it for a trot away to be worth starting, seconds: any less and straight aside is soonest. */
const YIELD_AWAY_NEEDS = 0.45;
/** With no room to either side, it leaps over her once she is this close to reaching it, seconds. */
const YIELD_LEAP_WITHIN = 0.3;
/** She stands facing it: how far along in front of her it steps aside to, metres — in reach of its button (`PetPrompt`'s `PICK_REACH`) — and how long it stays there, seconds. */
const FACED_NEAREST = 1.4;
const FACED_FURTHEST = 2.8;
const HER_TURN_SECONDS = 3;
const NOTICED_WITHIN = 3.8;
const NOTICED_ASIDE = 0.7;
/** Getting out of her way and getting nowhere for this long, it leaps over her instead, seconds. */
const YIELD_STUCK = 0.25;
/** The longest it keeps out of her way for one meeting, seconds: then it rejoins her line, and looks again. */
const YIELD_LONGEST = 2.5;
/** After she stops, it stays where it stood aside this long before it falls back in: she may be setting straight off again, seconds. */
const YIELD_LINGER = 0.35;
/**
 * Where else it tries, when the spot it wanted will not do: metres further
 * along her way, and further out from it. The spot first; then on, back, out.
 */
const YIELD_NUDGES: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.5, 0],
  [-0.4, 0],
  [0, 0.6],
  [0.5, 0.6],
];
/** Having found nowhere at all, it looks again after this long rather than every frame, seconds. */
const YIELD_ASK_AGAIN = 0.1;
/** How far its nose goes down to sniff, and how far up it looks at a tree or at her, radians (see `TABLE_HEAD_DIP`). */
const SNIFF_DIP = 0.34;
const GAZE_UP = -0.3;
/** The little hop it gives at something it likes, metres. */
const LOOK_HOP = 0.24;
/** How fast it goes to catch her up, at least, metres a second, and against her own pace: it runs back to her, it is never flung. */
const CATCH_UP = 8.5;
const CATCH_UP_SHARE = 1.8;
/** How often it looks for clear ground across to the line she walked, seconds, and how far off that may be, metres. */
const CUT_ACROSS_ASK = 0.2;
const CUT_ACROSS_MOST = 12;
/** Coming back from having wandered too far, with her standing: a trot, metres a second. */
const COME_BACK = 4;
/** Out of the space in front of her as she stands: brisk, metres a second. */
const STEP_OUT = 3.4;
/** Further from its place in her line than {@link LOST_METRES}, and not a metre nearer after this long: lost, seconds. */
const NOT_CLOSING_SECONDS = 2.5;
/**
 * **Over her head**, when it is right in her way with nowhere beside it: the
 * leap, how long it takes, and how far over her it clears, metres.
 */
const LEAP_SECONDS = 0.6;
const LEAP_CLEAR = KID_HEIGHT + 0.3;
/** How far past her it comes down, metres past the two bodies, tried in turn. */
const LEAP_PAST = [0.35, 1, 1.8] as const;
/** …and round from straight behind her, radians. */
const LEAP_ROUND = [0, 0.6, -0.6, 1.2, -1.2] as const;
/** How far ahead of her it trots when there is no room to either side, metres. */
const RUN_ON = 2.4;
/**
 * **Back in behind her**: for this long after it last stood aside for her or
 * pottered off her line, seconds, it may walk straight back to its place in
 * the line ({@link ParadeMember.stepsBackTo}) rather than wait for a planned
 * route — the mirror of the step it took off her line, proven the same way.
 */
const BACK_IN_SECONDS = 2;
/** …when its place is no further than this, metres: a step or two, never across the park. */
const BACK_IN_MOST = 5;

/** Seconds a joyful face is held before going back to neutral. */
const JOY_SECONDS = 1.1;

/**
 * How close a pet has to get to its own bed's run-up spot before it starts
 * climbing in — see {@link ParadeMember.goToBed}.
 *
 * Loose enough that the critically-damped follow spring's own settle can never
 * leave a pet hovering a few centimetres short of its bed for ever; tight
 * enough that "arrived" means standing at the bed rather than somewhere in the
 * room. Measured against `root.position`, never against {@link target}, which
 * is the goal from the first frame and would call every pet arrived before it
 * had moved at all.
 */
const BED_ARRIVE_RADIUS = 0.35;

/**
 * Seconds a pet takes to trot off the floor and settle onto its own cushion.
 *
 * Long enough to read as *the pet getting into bed* — the whole point of a
 * nap for a six-year-old — and short enough to always finish long before she
 * could wake herself back up (`Hotel.wakeNap`) — a nap has no fixed length
 * of its own any more, so there is no upper bound to stay inside of, only a
 * lower one worth naming.
 */
const BED_CLIMB_SECONDS = 0.8;

/**
 * **How fast a pet hops into its bed over the beds in front of it**, metres a
 * second along the floor ({@link ParadeMember.hopIntoBed}). Jim, 10 Dec 2026:
 * the pet beds stand 0.44 m apart and no pet fits between them, so a pet
 * whose bed is behind another *hops over the other beds to reach its own*.
 * Never quicker than the ordinary climb in ({@link BED_CLIMB_SECONDS}).
 */
const BED_HOP_SPEED = 3;

/** The furthest, metres in plan, a pet hops into or out of its bed: two rows of beds, and a little. */
const BED_HOP_REACH = 4;

/** The highest, metres over its own feet, a pet hops: over a pet bed's canopy, never over a wall. */
const BED_HOP_HIGHEST = 2.2;

/** How far over the beds it hops clears them, metres. */
const BED_HOP_CLEARANCE = 0.15;

/** How often a pet on its way to a bed it cannot walk up to asks whether it can hop in from here, seconds. */
const BED_HOP_ASK_SECONDS = 0.2;

const _chuteBall = /* @__PURE__ */ new Vector3();
const _bagMouth = /* @__PURE__ */ new Vector3();
const _bagOver = /* @__PURE__ */ new Vector3();
const _approach = /* @__PURE__ */ new Vector3();
const _leapUp = /* @__PURE__ */ new Vector3();
const _walkerWay = /* @__PURE__ */ new HerWay();
const _runUp = /* @__PURE__ */ new Vector3();
const _meOnWay: WayPoint = { along: 0, off: 0, side: 1 };
const _placeOnWay: WayPoint = { along: 0, off: 0, side: 1 };
const _spotOnWay: WayPoint = { along: 0, off: 0, side: 1 };
const _yieldAt = { x: 0, z: 0 };
const _fitAt = /* @__PURE__ */ new Vector3();
/** The order it tries ways out of hers: the soonest out first, and its own side before crossing her way to the far one. */
const ASIDE_FIRST: readonly (readonly ['aside' | 'away', 1 | -1])[] = [['aside', 1], ['away', 1], ['aside', -1], ['away', -1]];
const AWAY_FIRST: readonly (readonly ['aside' | 'away', 1 | -1])[] = [['away', 1], ['aside', 1], ['away', -1], ['aside', -1]];

const NEAR_THEN_ANY: readonly boolean[] = [true, false];
const ANYWHERE: readonly boolean[] = [false];

/** Where a companion may not go, by its feet and width: the railway (`Parade.keepOff`), or a spot she must be able to stand on (`Parade.keepStandSpotsClear`). */
export type KeepOff = ((x: number, y: number, z: number, radius: number) => boolean) | null;
export type KeepClear = ((x: number, z: number, radius: number) => boolean) | null;
/** Another of her line is going to `(x, z)` already. */
export type Taken = ((self: ParadeMember, x: number, z: number, radius: number) => boolean) | null;

/** How far from its place in her line a companion is put down, at the most, before it waits in her backpack instead, metres. */
const PLACE_FURTHEST = 3;

/** How near its landing a hop's path is its own bed's middle, metres in plan: not hopped over, hopped into. */
const BED_HOP_LANDING = 0.5;

/** Where a pet is in {@link ParadeMember.goToBed}'s routine. */
export type BedPhase = 'walking' | 'climbing' | 'asleep';

/**
 * **A pet's own place at the pets' table** — issue #449.
 *
 * Jim: *"There should also be a small pets table for the pets to eat at, and
 * they go there when the player sits."* This is one setting at it: where the
 * animal stands, and which way it turns to face its bowl.
 *
 * Deliberately thinner than {@link PetBedSpot}, because getting to it needs
 * less. A bed is climbed *into* and lain *in*, so the run-up spot and the
 * cushion are two different places and the member has to hand itself from the
 * follow spring to a scripted climb. A pet at a table simply **walks up and
 * stands there**, which the follow spring already does perfectly: aim it here
 * and it arrives, slows, settles, and stops — with the same easing, the same
 * turn and the same walk cycle it crosses the park with. So there is one
 * mover, not two, and no arrival hand-off to get wrong.
 */
export interface PetTablePlace {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Which way it turns once it is there, so it faces its own bowl. */
  readonly facing: number;
  /**
   * `false` for a place with no bowl: it sits there, head up, rather than
   * eating — the row in front of the hotel telly (`SuiteTv`), where her pets
   * watch with her. Omitted, there is a bowl.
   */
  readonly bowl?: boolean;
  /**
   * Walked to on a `NavGrid` route rather than in a straight line — for a
   * place in another room from where she is (the pets' wardrobe). The
   * banquet's table is in the room she sits in, and leaves this off.
   */
  readonly routed?: boolean;
  /**
   * Once there, it looks up and along at what is in front of it, browsing,
   * rather than putting its nose down in a bowl.
   */
  readonly browse?: boolean;
}

/**
 * How close a pet has to be to its place before it turns to its bowl and
 * starts eating, in metres.
 *
 * Wider than {@link BED_ARRIVE_RADIUS} because nothing snaps here: this only
 * decides when the pet stops taking its heading from the direction it is
 * travelling and starts taking it from the table. Too tight and a pet that
 * settles 4 cm out never turns to its bowl at all; too loose and it turns
 * while still visibly walking. Half a stride is right.
 */
/**
 * Browsing at the pets' wardrobe: the head tipped up at the rail, and a slow
 * nod along it — the same `head.rotation.x` the bowl's dip writes, the other
 * way. Radians.
 */
const BROWSE_HEAD_LIFT = -0.22;
const BROWSE_NOD = 0.08;

const TABLE_ARRIVE_RADIUS = 0.55;
/** …and to a place it only {@link PetTablePlace.browse}s at: beside it will do, with another of her pets stood there. */
export const BROWSE_ARRIVE_RADIUS = 1.1;

/**
 * How far a pet's head dips into its bowl, in radians; `chew.ts` is how much it chews.
 *
 * Positive is down — the parade's idle look-up is negative (see {@link pose}).
 * The head is the only joint that moves: a pet standing at a bowl with its
 * nose in it reads instantly at this camera, and the legs staying still is
 * what makes it read as *stopped to eat* rather than as walking on the spot.
 */
const TABLE_HEAD_DIP = 0.45;


/** A body's own left-right axis, which a recline turns about. */
const X_AXIS = /* @__PURE__ */ new Vector3(1, 0, 0);

/**
 * The smallest a follower's jet pack may be shrunk, as a fraction of the one on
 * the player's back.
 *
 * Scaled off the wearer so a mouse gets a mouse-sized rocket rather than a
 * wardrobe — but floored, because past about a quarter size the tanks, the
 * nozzles and the fin stop being readable at all and it reads as a smudge on
 * the toy's back. Better slightly too big and obviously a jet pack.
 */
const MIN_JETPACK_SCALE = 0.28;
/** A pet's parachute against hers, by its height against hers: never smaller than this, so a mouse's still reads… */
const PET_CHUTE_SMALLEST = 0.38;
/** …and never as big as hers, however big the pet: Jim's "smaller ones". */
const PET_CHUTE_LARGEST = 0.72;

export class ParadeMember {
  /** The purchase this member *is* — the key everything else identifies it by. */
  readonly uid: string;
  readonly itemId: string;
  /**
   * The catalogue's own category — `'pet'`, `'toy'`, … Kept for anything that
   * wants to know *what sort* of companion this is, and deliberately **not**
   * consulted by the bedtime routine: everything in the line follows the
   * child, and everything that follows her gets a bed (Jim, 24 Aug 2026). See
   * `Parade.sendPetToBed`.
   */
  readonly kind: ShopItem['kind'];
  readonly displayName: string;
  readonly style: MemberStyle;
  /** World-space node. Origin at the feet, per the asset contract. */
  readonly root: Group;

  /** Distance back along the trail this member follows, in metres. */
  offset = 0;
  /** What its place in the line was last worked out from (`Parade.closeUp`). */
  lineKey = -1;
  /** How far back along her trail its body is, metres; infinite when it is not on it. Written by the parade as it is aimed. */
  alongTrail = Number.POSITIVE_INFINITY;
  /** How far along the line she has walked it has come ({@link PlayerTrail.walked} metres); under 0 for not on its way along it. */
  reached = -1;
  /** The bends on its way to {@link target} along her line (`x, z` pairs), and how many: {@link round}. */
  readonly bends: number[] = [];
  private bendCount = 0;
  private readonly bendsTo = new Vector3();
  /** Held up a moment ago: it keeps to exactly where she walked. */
  get hugging(): boolean {
    return this.hugFor > 0;
  }
  private hugFor = 0;
  /** The first `count` of {@link bends} are on the way to where it is aimed now. */
  round(count: number): void {
    this.bendCount = count;
    this.bendsTo.copy(this.target);
  }
  /** How far further along her line it is trying to join, the nearest of it being out of reach, metres. */
  skips = 0;
  /** Position in the line as it stands, 0 nearest the player. Drives the hop ripple. */
  slot = 0;
  /**
   * Where on the trail this member is trying to be, already resolved onto the
   * walkable surface. Written by the parade each frame — and deliberately *not*
   * written for a member that is leaving, so a poofing toy holds still while it
   * shrinks instead of chasing the line it has just left.
   */
  readonly target = new Vector3();
  /**
   * **Its place in her line**, as last aimed (`Parade.aimAtLine`) — where
   * {@link target} points unless a route round something is walking it there
   * a waypoint at a time. Written by the parade.
   */
  readonly linePlace = new Vector3();
  /**
   * Whether it is following her line this frame, to a place on the line she
   * has walked ({@link linePlace}) — not to a bed or a bowl, not riding, not
   * waiting past the end of a line just begun. Written by the parade.
   */
  followsLine = false;

  private readonly handle: AssetHandle;
  private readonly creature: CreatureHandle | null;
  private readonly expressive: Expressive | null;

  private readonly position = new Vector3();
  private readonly velocity = new Vector3();
  /**
   * **Its solid body** (#891), once {@link embody} has given it one: walked
   * through the world by the character controller the player's and every
   * child's is — it bumps into things, steps up what she steps up, and goes
   * round what it cannot. In the world while it walks; out of it while
   * something else holds it (the slide, its bed, a jet pack, the poof-out).
   */
  private body: CrowdBody | null = null;

  private facing = 0;
  /** 0..1 through one stride. Advanced by distance covered, never by time. */
  private phase = 0;
  /**
   * Scales the follow spring's time, 1 normally. While she dashes (a tapped
   * long journey, `entities/tapDash.ts`) `Parade` shortens it with the square
   * of her speed, so at full dash a follower keeps to its own place on the
   * trail she ran instead of falling ~16 m behind, off the line and onto a
   * slow route (#745).
   */
  followPace = 1;
  private gait = 0;
  private readonly cyclesPerMetre: number;

  private hopTimer = -1;
  private hopDelay = 0;
  private hopHeight = HOP_HEIGHT;

  private expression: Expression = 'neutral';
  /** The face the ride beside her has it wearing, or null for its own. */
  private seatMood: Expression | null = null;
  private joyRemaining = 0;
  private joyCountdown: number;

  private pop = 0;
  private leaving = false;
  private placedYet = false;
  /**
   * **In her backpack until there is room for it** (#891): put down where no
   * floor near its place fits it clear of everybody — her line formed up in a
   * 1.0 m niche, in a bush corner — it does not stand inside her. It pops back
   * out the moment its place in the line has room ({@link update} asks every
   * {@link ROOM_ASK_SECONDS}).
   */
  private waitingForRoom = false;
  /**
   * Whether its place in her line is on the line she has walked yet, so it
   * may pop out of her backpack onto it: set by the parade every frame it
   * waits. False keeps it in her backpack whatever room there is.
   */
  placeWalkedOut = true;
  /**
   * **Ground it is never put down on** — the railway, by the train's own
   * answer: the parade's `keepOff`, handed over by `Parade.sync`. Asked of
   * every spot the room search finds when it is put down ({@link placeAt}) or
   * pops back out of her backpack ({@link update}); refused there, it waits in
   * her backpack for its place instead. The search looks up to
   * `PLACE_FURTHEST` metres from its place and knows nothing of the line: off
   * seed 5's train, let go between platforms, it put two of six companions on
   * the railway beside a platform (check:exits, #895).
   */
  keepOff: ((x: number, y: number, z: number, radius: number) => boolean) | null = null;
  private roomAskIn = 0;
  /** On a scene's own floor, while one is set ({@link Parade.keepOffStage}). */
  onStage: ((x: number, z: number, radius: number) => boolean) | null = null;
  /** Where it stands aside to, and for how much longer ({@link stepAside}). */
  private readonly aside = new Vector3();
  private asideFor = 0;
  /** How long it has been in someone's way with nowhere to step aside to, seconds. */
  private noRoomFor = 0;
  /** How long its walk has been getting nowhere, seconds ({@link STUCK_SECONDS}). */
  private stuckFor = 0;
  /** Seconds left of walking back from a bed with no leash on distance ({@link OUT_OF_BED_SECONDS}). */
  private outOfBedFor = 0;
  /**
   * **Out of her way** ({@link giveWay}): how it is keeping out of it — `aside`
   * a step off her way, `away` trotted off ahead and aside, `wait` holding
   * still off it while its place in her line is in it, `ahead` trotting on in
   * front of her with no room to either side — or `null`.
   */
  private yielding: 'aside' | 'away' | 'ahead' | 'wait' | null = null;
  /**
   * Why the last spot it weighed getting out of her way to, or pottering to,
   * would not do (`''` when it would): for `measure:pets-give-way`, which
   * tallies it whenever a pet has nowhere and hops into her backpack.
   */
  refused = '';
  /** Seconds left in which it may step straight back in behind her ({@link BACK_IN_SECONDS}). */
  private backIn = 0;
  /** Seconds before it looks again for somewhere out of her way, having found nowhere ({@link YIELD_ASK_AGAIN}). */
  private yieldAskIn = 0;
  /** Where it is keeping out of her way. */
  private readonly yieldSpot = new Vector3();
  /** Seconds left of this meeting at most ({@link YIELD_LONGEST}), and of lingering once she stops ({@link YIELD_LINGER}). */
  private yieldFor = 0;
  private yieldLinger = 0;
  /** Its own mind: in her line, or off about its own business (`petWander.ts`). */
  readonly wander: PetWander;
  /** The fastest it goes this frame, metres a second: an amble, a trot back to her, or no limit on her line. */
  private topPace = Number.POSITIVE_INFINITY;
  /** Whether nobody could see it where it is: off her screen. Set by the parade. */
  unseen: () => boolean = () => true;
  /** Catching up: how far it was from its place, metres, this many seconds ago. */
  private awayWas = 0;
  private closingFor = 0;
  /** Stuck where she can see it: the walk it was on is to be planned again. Taken by the parade. */
  replan = false;
  /** A leap over her head under way: how far through it is, seconds (negative for none), and from where to where. */
  private leapTimer = -1;
  private readonly leapFrom = new Vector3();
  private readonly leapTo = new Vector3();
  /** A jump of its own ({@link jumpTo}): how high, metres, and how long. 0 high for a leap over her. */
  private jumpHigh = 0;
  private jumpSeconds = 0;
  /** Down from one, its body back in the world next frame. */
  private landing = false;
  /**
   * **Its own stream of choices** — which way it gets out of her way, where it
   * potters to — seeded by its uid, so a companion's choices are its own and a
   * run of the game (or of a check) is the same run every time.
   */
  private readonly choose: () => number;

  /**
   * This one's own jet pack, built the first time the player ever takes off and
   * kept thereafter.
   *
   * Lazy on purpose: most children will never buy a jet pack, and building
   * eight of these at construction would put a rocket's worth of geometry
   * behind every toy in the park for a feature nobody had bought yet. Kept
   * rather than rebuilt because a child who has one takes off constantly, and
   * this is a `new` per take-off otherwise.
   */
  private jetpack: JetpackHandle | null = null;
  /** Its own parachute pack, made the first time it jumps out of the balloon with her ({@link wearPack}). */
  private chutePack: ParachutePackHandle | null = null;
  private colours: readonly [number, number] | null = null;
  private flying = false;
  /** How far it leans forwards as it flies, radians. */
  private lean = 0;

  /**
   * This one's own bed in the hotel suite while the player naps, or `null`
   * the rest of the time — see {@link goToBed}. Holding it here, on the
   * member, is what makes this class the **single** owner of where its body
   * is and whether it is drawn, awake or asleep: nothing else in the game
   * moves, hides or poses a parade pet.
   */
  private bed: PetBedSpot | null = null;
  /**
   * This one's own place at the great hall's pets' table while the player is
   * sitting at the feast, or `null` the rest of the time — see
   * {@link goToTable}. Held here, on the member, for the same reason
   * {@link bed} is: this class is the single owner of where this body is and
   * what it is doing, and nothing else in the game moves or poses a parade pet.
   */
  private table: PetTablePlace | null = null;
  /** True once it has arrived at {@link table} and has its nose in the bowl. */
  private eating = false;
  /**
   * True while this one is coming down the ginormous slide behind her (#468),
   * and its seat on the chute for this frame.
   *
   * Held here, on the member, for the same reason {@link bed} and {@link table}
   * are: this class is the single owner of where this body is and what it is
   * doing, and nothing else in the game moves or poses a parade pet. The ride
   * says where the seat is; it never touches the animal.
   */
  private riding: 'slide' | 'seat' | null = null;
  private readonly seat: SlideSeat = {
    x: 0,
    y: 0,
    z: 0,
    facing: 0,
    turn: new Quaternion(),
    recline: 0,
  };
  private phase_: BedPhase = 'walking';
  private climbTimer = 0;
  /** How long this climb into bed takes: {@link BED_CLIMB_SECONDS}, or longer for a hop from further off. */
  private climbSeconds = BED_CLIMB_SECONDS;
  /** The height a hop into bed arcs over (the beds between); `-Infinity` for the ordinary climb in. */
  private climbOver = Number.NEGATIVE_INFINITY;
  /**
   * Whether its body can stand on its bed's run-up spot, people aside:
   * `false` when the next row's bed is too close in front of it for this
   * animal to fit between, so it hops in instead. `null` until asked.
   */
  private runUpFits: boolean | null = null;
  /**
   * Where it hops into that bed from, and back out to: the nearest floor
   * straight out from the bed's open side that its body fits on, people
   * aside, within {@link BED_HOP_REACH}. `null` when the run-up fits, or
   * nothing does.
   */
  private hopSpot: Vector3 | null = null;
  private hopAskIn = 0;
  /** A hop back out of bed under way: how long it takes, and how far through it is (`0` = none). */
  private hopOutSeconds = 0;
  private hopOutTimer = 0;
  private hopOutOver = 0;
  private readonly hopOutFrom = new Vector3();
  private readonly hopOutTo = new Vector3();
  /** Where the climb starts from, captured on arrival at the run-up spot. */
  private readonly climbFrom = new Vector3();
  private climbFromFacing = 0;

  /**
   * The offset from a bed's cushion centre that puts **this** model's own
   * lowest point exactly on the cushion and its plan footprint centred on the
   * bed — measured off the built model in {@link measureSleepOffset}, never
   * hand-written, because the four pets differ by up to 0.29 m in the y term
   * alone and a shared literal is the "two definitions of one thing"
   * CLAUDE.md warns about.
   */
  private readonly sleepOffset = new Vector3();

  /**
   * The same idea for the ginormous slide: the offset, **in the chute's own
   * frame**, that lands this model's lowest point on the seat the ride gave it
   * and its width centred on the trough, once it has been laid on its back at
   * `RIDE_RECLINE`.
   *
   * It is not optional dressing. A companion's origin is between its feet and
   * its bulk is above; tipped 1.35 rad onto its back about that origin, the
   * back half of it swings *below* the floor — 0.58 m below, for a kitten, and
   * 0.60 m for a puff. Drawn without this the pets would ride the whole way
   * buried to the shoulder in the chute, which is the mirror image of the
   * complaint that made `measureSleepOffset` exist (*"clips out of the bed and
   * floats half hanging off the edge"*, 23 Aug 2026). Measured off the built
   * model, per species, for the same reason that one is: the four pets' y terms
   * differ by more than the clearance any shared literal could carry.
   *
   * The z term is deliberately **not** centred, unlike the bed's. On a chute a
   * body is placed by its feet and lies back up-slope from them — that is what
   * the child does, and matching her is what makes one line of bodies read as
   * one line rather than as a child followed by animals lying at a different
   * offset to their own seats.
   */
  private readonly slideOffset = new Vector3();

  /**
   * **Half this body's own box**, in its own frame, unturned and at full size:
   * what the slide's chase camera predicts its share of the frame from (#803),
   * through {@link bodyHalfAxes}. Measured once in the constructor, for
   * {@link measureSlideOffset}'s reasons — the one moment the model is built,
   * unposed, at full scale and without a lazy jet pack inside the box.
   */
  private readonly ownHalfSize = new Vector3();
  /** The same box, where it is about its own feet: how the log flume's fall makes it solid. */
  readonly ownBox: Readonly<Box3>;

  /** Where its clothes go — {@link wear}. Measured once, as built. */
  private readonly fit: PetFit | null;
  /** What it has on, to take off again. */
  private worn: WornOutfit | null = null;
  /** The outfit {@link worn} was made from, so an unchanged one is not rebuilt. */
  private wornKey = '';
  /** Set by {@link dispose}: a member gone from the parade dresses no more. */
  private disposed = false;
  /** The newest outfit `wear` was handed — put on when the clothes chunk arrives. */
  private waitingFor: PetOutfit | undefined = undefined;

  /** Scratch for turning {@link slideOffset} into the world frame each frame. */
  private readonly slideLift = new Vector3();
  /** Scratch: the recline as a turn, composed onto the seat's. */
  private readonly recline = new Quaternion();

  /** `model`: a fresh one of `item`'s, which only its parade can say is here. */
  constructor(uid: string, item: ShopItem, model: AssetHandle) {
    this.uid = uid;
    this.itemId = item.id;
    this.kind = item.kind;
    this.displayName = item.displayName;

    this.handle = model;
    this.root = this.handle.root;
    this.root.name = `parade:${uid}`;

    this.creature = hasWalk(this.handle) ? this.handle : null;
    this.expressive = hasExpression(this.handle) ? this.handle : null;
    this.style = this.creature ? 'walker' : 'hopper';

    // A short creature takes more steps over the same ground than a tall one.
    // Deriving the stride from the model's own height is what keeps a bunny and
    // a teddy walking at the same *speed* without either one moon-walking.
    this.cyclesPerMetre = 1 / Math.max(0.32, this.handle.height * 0.85);

    // Before the pop-in shrinks the model to nothing: the measurement has to
    // be taken at full size, and this is the one moment in a member's life
    // when the model is built, unposed and not yet scaled or carrying a jet
    // pack (which is lazy, and would otherwise land inside the box).
    this.measureSleepOffset();
    this.measureSlideOffset();
    this.ownBox = posedBox(this.root, 0, 0);
    this.ownBox.getSize(this.ownHalfSize).multiplyScalar(0.5);

    // Where its clothes would go: measured on the same pristine model, for the
    // same reason. `null` for anything that is not a pet with a body to dress.
    this.fit = measurePetFit(item.id, this.handle);

    // Bare-headed in December it has a Santa hat, whoever's pet it is.
    this.wear(undefined);

    // Stagger the first joyful face so eight toys do not all beam at once.
    this.joyCountdown = 2 + Math.random() * 7;
    this.root.scale.setScalar(0.001);
    this.choose = choiceStream(uid);
    this.wander = new PetWander(uid, item.id);
  }

  /**
   * **Puts on what this pet chose at its wardrobe**, or takes it all off —
   * `Parade` hands every member its saved outfit on each store change, so a
   * pet that has just chosen comes away from the wardrobe wearing it, and one
   * loaded from a save walks out dressed. A no-op when nothing has changed
   * (`outfitToDraw` also gives the December hat).
   */
  wear(chosen: PetOutfit | undefined): void {
    const outfit = outfitToDraw(chosen);
    const key = outfit && this.fit ? JSON.stringify(outfit) : '';
    if (key === this.wornKey) return;
    // The real clothes are a chunk of their own (`PET_CLOTHES`): until they
    // are here she keeps what she has on, and puts on the newest outfit she
    // was handed the moment they arrive.
    this.waitingFor = chosen;
    if (key && outfit && needsPetClothes(outfit) && !PET_CLOTHES.loaded) {
      loadPetClothes().then(
        () => {
          // Gone from the parade while they were on their way: nothing to dress.
          if (this.disposed) return;
          // Forget what was last applied, so the outfit she waited in goes on.
          this.wornKey = '\u0000';
          this.wear(this.waitingFor);
        },
        // The fetch failed even after its retries (`LazyPart`): she goes
        // undressed, and the next outfit she is handed asks for them again.
        (error: unknown) => console.warn("Land of Good Places: the pets' clothes did not load.", error),
      );
      return;
    }
    this.wornKey = key;
    this.worn?.remove();
    this.worn = key && outfit && this.fit ? wearOutfit(this.fit, outfit) : null;
  }

  /** The outfit it has on right now, as `wear` last applied it — `''` for none. */
  get wearing(): string {
    return this.wornKey;
  }

  /** Height of the model in metres — the parade uses it to space the line out. */
  get height(): number {
    return this.handle.height;
  }

  /**
   * How far its body reaches out from its middle, in plan, metres: the wider
   * of its own measured box's half-width and half-depth. The radius of its
   * solid body ({@link embody}, #891).
   */
  get bodyRadius(): number {
    return Math.max(this.ownHalfSize.x, this.ownHalfSize.z);
  }

  /**
   * This one's own bed while the player naps, or `null` — the parade reads it
   * to know whether to aim this member at a trail sample or at its bed.
   */
  get bedSpot(): PetBedSpot | null {
    return this.bed;
  }

  /**
   * **Where it walks to, on its way to bed**: the bed's run-up spot, or —
   * when its body does not fit there, the next row's bed too close in front —
   * the spot it hops in from ({@link considerHopIn}). Written into `out`.
   */
  bedApproach(bed: PetBedSpot, out: Vector3): Vector3 {
    const body = this.body;
    const spot = body && this.runUpWalledOff(bed, body) ? this.hopSpot : null;
    return spot ? out.copy(spot) : out.set(bed.runUpX, bed.runUpY, bed.runUpZ);
  }

  /**
   * Where this one is in its bedtime routine, or `null` if it is not going to
   * bed at all. `'asleep'` is the only state a "Z" glyph — or a check — should
   * treat as *in bed*.
   */
  get bedPhase(): BedPhase | null {
    return this.bed ? this.phase_ : null;
  }

  /**
   * **Go to bed**: walk to `bed`'s run-up spot on the floor beside it, then
   * climb in and lie down. The hotel suite's nap is the one caller, by way of
   * `Parade.sendPetToBed`.
   *
   * The walk is the ordinary follow spring every member already uses — the
   * parade simply points {@link target} at the run-up spot instead of at a
   * trail sample — so there is no second way of moving a pet anywhere in this
   * game. The climb and the sleeping pose are this class's own, for the same
   * reason: the body a child is watching is this one, and nothing else may
   * write to it. There is no stand-in, no hand-off and no second model, so
   * there is nothing for a hand-off to get wrong (Jim, 23 Aug 2026: the pet
   * *"phases in and out of existence on alternating frames … then morphs into
   * a totally different pet"*).
   *
   * Idempotent for a pet already on its way to the same bed, so a caller may
   * re-assert it every frame if it likes.
   *
   * `asleep` enters this routine at its end, already lying in `bed`, with no
   * walk and no climb: the same bed, the same sleeping pose
   * ({@link updateInBed}'s own) and the same {@link getOutOfBed} to end it.
   * The suite's nap never asks for it; `test/parade/petsStandStill.test.ts`
   * does, to hold every follower asleep in a bed and watch it lie still.
   */
  goToBed(bed: PetBedSpot, asleep = false): void {
    if (this.bed === bed && !asleep) return;
    this.bed = bed;
    this.phase_ = asleep ? 'asleep' : 'walking';
    this.climbTimer = 0;
    this.runUpFits = null;
    this.hopSpot = null;
    this.hopAskIn = 0;
    this.hopOutSeconds = 0;
  }

  /**
   * This one's own place at the pets' table, or `null` — the parade reads it
   * to know whether to aim this member at a trail sample or at the table.
   */
  get tablePlace(): PetTablePlace | null {
    return this.table;
  }

  /** True once it has actually got there and is eating, rather than on its way. */
  get eatingAtTable(): boolean {
    return this.table !== null && this.eating;
  }

  /**
   * **Go and eat at the pets' table** (#449). The great hall's banquet is the
   * one caller, by way of `Parade.sendPetsToTable`, when the player sits down.
   *
   * It walks there on the **ordinary follow spring** — the parade points
   * {@link target} at the place instead of at a trail sample, exactly as it
   * does for a bed — and then simply stays there, because that is what the
   * spring does when its target stops moving. The only thing this class adds
   * on arrival is the turn to face the bowl and the head in it; the body is
   * never taken off the spring, so unlike the bedtime routine there is not
   * even a hand-off here for a future edit to get wrong.
   *
   * Idempotent for a pet already going to the same place, so a caller may
   * re-assert it every frame if it likes.
   *
   * A pet already on its way to bed keeps going to bed: a nap and a banquet
   * cannot both be happening, and if they somehow were, the bed is the one
   * with a scripted climb that must not be interrupted halfway up.
   */
  goToTable(place: PetTablePlace): void {
    if (this.bed || this.table === place) return;
    this.table = place;
    this.eating = false;
  }

  /**
   * Dinner is over: back into the line, from wherever it had got to. A no-op
   * for a member that was never sent to the table, so the hall may call it for
   * every companion without tracking which ones actually went.
   */
  leaveTable(): void {
    if (!this.table) return;
    this.table = null;
    this.eating = false;
    // Nothing to un-pose but the head, which `pose` writes every frame anyway.
    this.rejoice();
  }

  /** True while this one is riding the ginormous slide behind her (#468). */
  get onSlide(): boolean {
    return this.riding === 'slide';
  }

  /**
   * True while this one rides **in the seat beside her** — her companion on a
   * ride (`CompanionRide`'s `beside`), the one of her line that did not hop
   * into her backpack when she boarded.
   */
  get onSeat(): boolean {
    return this.riding === 'seat';
  }

  /**
   * **Sit in the seat beside her, this frame** — her companion on a ride, by
   * way of `Parade`, which asks the ride where its seat is every frame she
   * rides (`CompanionRide`'s `beside`). Like {@link rideSlide}, the seat is
   * written straight onto the body rather than followed by the spring: a train
   * at 4 m/s or a cart on a hill is not something a spring keeps up with, and
   * one lagging out of its seat would be a pet walking along the railway
   * behind her. Upright, its feet on the seat — the way every one of them
   * sits — and still one body: the ride never touches the animal.
   *
   * Idempotent, and boarding is simply the first frame a seat arrives.
   */
  rideSeat(seat: Readonly<CompanionSeat>): void {
    if (this.riding !== 'seat') {
      this.riding = 'seat';
      this.velocity.set(0, 0, 0);
      // Out of her backpack, if it was waiting there: see {@link seatedFromBackpack}.
      this.seatedFromBackpack();
      // Hopped up into it.
      this.rejoice();
    }
    this.seat.x = seat.x;
    this.seat.y = seat.y;
    this.seat.z = seat.z;
    this.seat.facing = seat.facing;
    this.seat.turn.copy(seat.turn);
    this.seat.recline = 0;
    this.seatMood = seat.mood ?? null;
  }

  /**
   * Out of the seat beside her, from wherever the ride had got to — she has
   * got off. A no-op for a member that was not in one. Like
   * {@link leaveSlide}, nothing is teleported here: `Parade` puts the body
   * down behind her, where her line forms up again.
   */
  leaveSeat(): void {
    if (this.riding !== 'seat') return;
    this.riding = null;
    this.root.quaternion.identity();
    this.root.rotation.set(0, this.facing, 0);
    this.velocity.set(0, 0, 0);
    this.rejoice();
  }

  /**
   * **Ride the ginormous slide, in this seat** (#468). `Building.advanceRide`
   * is the one caller, by way of `Parade.ridePetsDownSlide`, every frame of the
   * descent.
   *
   * Unlike the bed and the pets' table, this is **not** the follow spring with
   * a different target. The chute is a solved curve travelled at 6.5 m/s and a
   * spring lags behind and cuts corners, which on a corkscrew means a pet
   * outside the trough — so the seat is written straight onto the body, exactly
   * as `Player.setRidePose` writes the child's and as the grown-up's is
   * written. Still one body and one mover: the ride never touches the animal,
   * and there is no second copy of it anywhere.
   *
   * Idempotent, and boarding is simply the first frame a seat arrives.
   */
  rideSlide(seat: SlideSeat): void {
    this.byItsFeet = false;
    if (this.riding !== 'slide') {
      this.riding = 'slide';
      // Off the spring: whatever momentum it had walking is not what carries
      // it down the chute, and it must not be waiting to be spent when the
      // ride hands the body back at the bottom.
      this.velocity.set(0, 0, 0);
      // Out of her backpack, if it was waiting there: see {@link seatedFromBackpack}.
      this.seatedFromBackpack();
    }
    this.seat.x = seat.x;
    this.seat.y = seat.y;
    this.seat.z = seat.z;
    this.seat.facing = seat.facing;
    this.seat.turn.copy(seat.turn);
    // **Every field, or the body wears a stale one.** The seat is a scratch
    // object the ride refills for each companion in turn, so a field copied out
    // here is the only way its value reaches this member — and one left out
    // does not fail loudly, it silently keeps whatever this member's own seat
    // had before. Leaving `recline` out is exactly that: the pets rode the
    // whole descent bolt upright while `petSeatOnSlide` filled in a recline
    // nobody read.
    this.seat.recline = seat.recline;
    // Delighted for the whole descent. Re-asserted rather than set once so it
    // cannot time out halfway down; `updateFace` only re-uploads a texture on a
    // change of expression, so holding it costs nothing.
    this.joyRemaining = JOY_SECONDS;
  }

  /** On the log flume's fall, or waiting at the top of it: its feet here, turned so (`world/flume/petSlides.ts`). */
  carriedAt(feet: Readonly<Vector3>, turn: Readonly<Quaternion>, facing: number, trot: number): void {
    if (this.riding !== 'slide') {
      this.riding = 'slide';
      this.velocity.set(0, 0, 0);
      this.leapTimer = -1;
      // Out of her backpack, growing.
      if (this.waitingForRoom) {
        this.seatedFromBackpack();
        this.pop = 0;
      }
    }
    this.byItsFeet = true;
    this.trot = trot;
    this.seat.x = feet.x;
    this.seat.y = feet.y;
    this.seat.z = feet.z;
    this.seat.facing = facing;
    this.seat.turn.copy(turn);
    this.seat.recline = 0;
    this.joyRemaining = JOY_SECONDS;
  }

  /** Carried by its feet rather than laid back on the chute, and how much its legs are going: {@link carriedAt}. */
  private byItsFeet = false;
  private trot = 0;

  /**
   * The bottom of the slide: back into the line from wherever on the chute it
   * had got to. A no-op for a member that never boarded, so the ride may call
   * it without tracking who went.
   *
   * No teleport, and nothing to catch up: {@link position} tracked the body all
   * the way down (see {@link updateOnSlide}), so the ordinary follow spring
   * picks it up from the chute and carries it to her in the ball pit.
   */
  leaveSlide(): void {
    if (this.riding !== 'slide') return;
    this.riding = null;
    this.byItsFeet = false;
    this.root.rotation.set(0, this.facing, 0);
    this.velocity.set(0, 0, 0);
    this.rejoice();
  }

  /**
   * **Hops into its own bed, over the beds in front of it**, when it cannot
   * walk up to it. Jim, 10 Dec 2026: the pet beds stand 0.44 m apart and no
   * pet fits between, so a pet whose bed is behind another *hops over the
   * other beds to reach its own*. Asked a few times a second of a pet walking
   * to a bed whose run-up spot its body does not fit on: once it is within
   * {@link BED_HOP_REACH} of its cushion, and the air between is clear of
   * everything a hop that high would meet — a partition, a wall, a lamp; only
   * things lower than {@link BED_HOP_HIGHEST}, the beds, are hopped over —
   * it leaves its feet. The same climb as from the run-up spot, from further
   * off and arched: one owner of the body from here to the cushion.
   */
  private considerHopIn(bed: PetBedSpot, body: CrowdBody, dt: number): void {
    this.hopAskIn -= dt;
    if (this.hopAskIn > 0) return;
    this.hopAskIn = BED_HOP_ASK_SECONDS;
    if (!this.runUpWalledOff(bed, body)) return;
    const landX = bed.cushionX + this.sleepOffset.x;
    const landZ = bed.cushionZ + this.sleepOffset.z;
    const over = this.hopOver(body, this.position.x, this.position.y, this.position.z, landX, landZ);
    if (over === null) return;
    const reach = Math.hypot(landX - this.position.x, landZ - this.position.z);
    this.startClimb(Math.max(BED_CLIMB_SECONDS, reach / BED_HOP_SPEED), over);
  }

  /**
   * Can its body not stand on the bed's own run-up spot, people aside? Asked
   * once a bed, with {@link hopSpot} found then too.
   */
  private runUpWalledOff(bed: PetBedSpot, body: CrowdBody): boolean {
    if (this.runUpFits === null) {
      const asking = { exclude: body.body.collider, people: false };
      const climb = body.body.rules.maxClimbDeg;
      this.runUpFits = body.physics.restsAt(body.shape, bed.runUpX, bed.runUpY, bed.runUpZ, BUILDING_STEP_UP, climb, asking) !== null;
      this.hopSpot = null;
      const outX = bed.runUpX - bed.cushionX;
      const outZ = bed.runUpZ - bed.cushionZ;
      const out = Math.hypot(outX, outZ);
      for (let along = out; !this.runUpFits && out > 1e-6 && along <= BED_HOP_REACH; along += 0.1) {
        const x = bed.cushionX + (outX / out) * along;
        const z = bed.cushionZ + (outZ / out) * along;
        const spot = body.physics.restsAt(body.shape, x, bed.runUpY, z, BUILDING_STEP_UP, climb, asking);
        if (!spot) continue;
        this.hopSpot = new Vector3(spot.x, spot.y, spot.z);
        break;
      }
    }
    return !this.runUpFits;
  }

  /**
   * **The height a hop from `(fromX, fromY, fromZ)` to `(toX, toZ)` arcs
   * over** — the highest thing under the straight line between, its own bed's
   * middle aside (the hop comes down into it) — or `null` when there is no
   * such hop: too far, too high, or something in the air at that height.
   */
  private hopOver(body: CrowdBody, fromX: number, fromY: number, fromZ: number, toX: number, toZ: number): number | null {
    const reach = Math.hypot(toX - fromX, toZ - fromZ);
    if (reach > BED_HOP_REACH) return null;
    const physics = body.physics;
    const highest = fromY + BED_HOP_HIGHEST;
    let over = fromY;
    const samples = Math.ceil(reach / 0.1);
    for (let index = 0; index <= samples; index += 1) {
      const t = index / Math.max(1, samples);
      const x = fromX + (toX - fromX) * t;
      const z = fromZ + (toZ - fromZ) * t;
      if (Math.hypot(toX - x, toZ - z) < BED_HOP_LANDING) continue;
      const top = physics.groundBelow(x, highest, z, BED_HOP_HIGHEST + BUILDING_STEP_UP);
      if (top && top.y > over) over = top.y;
    }
    const apex = over + BED_HOP_CLEARANCE;
    if (apex > highest) return null;
    const radius = body.shape.radius;
    const asking = { exclude: body.body.collider, people: false };
    // Up from where it stands, then across at the top of the hop.
    if (!physics.sweepClear(radius, fromX, fromY + radius + BED_HOP_CLEARANCE, fromZ, fromX, apex + radius, fromZ, asking)) return null;
    if (!physics.sweepClear(radius, fromX, apex + radius, fromZ, toX, apex + radius, toZ, asking)) return null;
    return apex;
  }

  /**
   * **Wakes in a bed: hops back out**, the way it got in, onto its run-up —
   * or, in a bed it hopped into, onto the nearest floor straight out from the
   * bed's open side that it fits on. Or `false` with nowhere to hop to, and it
   * climbs out on foot as it used to.
   *
   * On foot, its walk back to her is planned from the nearest open cell of the
   * route lattice to where it lies, and that can be round a corner of the bed
   * rather than out of its open side: the rim held it there, walking 0, and
   * the stuck rule sent it through her backpack and out beside her in the next
   * room (check:hotel #605, 19 Dec 2026, once the suite grew 1.5×: a 9 m jump
   * through a partition in one drawn frame). Out of the open side first, it
   * walks back from floor its route can start on.
   */
  private hopOutOfBed(bed: PetBedSpot, body: CrowdBody): boolean {
    const spot = this.runUpWalledOff(bed, body) ? this.hopSpot : _runUp.set(bed.runUpX, bed.runUpY, bed.runUpZ);
    if (!spot) return false;
    // The same air it hopped in through, flown the other way.
    const over = this.hopOver(body, spot.x, spot.y, spot.z, this.position.x, this.position.z);
    if (over === null) return false;
    this.hopOutFrom.copy(this.position);
    this.hopOutTo.copy(spot);
    this.hopOutOver = over;
    this.hopOutTimer = 0;
    this.hopOutSeconds = Math.max(BED_CLIMB_SECONDS, Math.hypot(spot.x - this.position.x, spot.z - this.position.z) / BED_HOP_SPEED);
    return true;
  }

  /** One frame of a hop back out of bed (see {@link hopOutOfBed}): the climb in's arc, run backwards. */
  private updateHopOut(dt: number, elapsed: number): void {
    this.updatePop(dt);
    this.hopOutTimer += dt;
    const t = clamp01(this.hopOutTimer / this.hopOutSeconds);
    const eased = t * t * (3 - 2 * t);
    const from = this.hopOutFrom;
    const to = this.hopOutTo;
    // flat-ok: a pet's bed is in a hotel room, a flat space off the planet (Hotel's interiors), and the hop is the chord between two points of it
    const y = from.y + (to.y - from.y) * eased;
    const across = 2 * eased - 1;
    const lift = Math.max(0, this.hopOutOver - y) * (1 - across * across * across * across);
    const previousX = this.position.x;
    const previousZ = this.position.z;
    this.position.set(from.x + (to.x - from.x) * eased, y + lift, from.z + (to.z - from.z) * eased);
    if (Math.hypot(this.position.x - previousX, this.position.z - previousZ) > 1e-4) {
      this.facing = Math.atan2(this.position.x - previousX, this.position.z - previousZ);
    }
    this.root.position.copy(this.position);
    faceOnGround(this.root, this.facing);
    this.creature?.setWalkPhase(elapsed * 9, 1);
    this.handle.update?.(dt, elapsed);
    if (t >= 1) {
      this.hopOutSeconds = 0;
      this.position.copy(to);
    }
  }

  private startClimb(seconds: number, over: number): void {
    this.phase_ = 'climbing';
    this.climbTimer = 0;
    this.climbSeconds = seconds;
    this.climbOver = over;
    this.climbFrom.copy(this.position);
    this.climbFromFacing = this.facing;
  }

  /**
   * The nap is over: stand back up, wherever the routine had got to, and
   * rejoin the line. A no-op for a member that was never sent to bed.
   */
  getOutOfBed(): void {
    const bed = this.bed;
    if (!bed) return;
    this.bed = null;
    this.phase_ = 'walking';
    this.climbTimer = 0;
    this.root.rotation.set(0, this.facing, 0);
    // Out the way it went in, onto floor its walk back can start from.
    if (this.body && this.placedYet) this.hopOutOfBed(bed, this.body);
    // No teleport out: {@link position} tracked the body the whole way into
    // the bed (see {@link updateInBed}), so the ordinary follow spring simply
    // carries it back to its place in the line from where it was lying.
    this.velocity.set(0, 0, 0);
    this.outOfBedFor = OUT_OF_BED_SECONDS;
    this.rejoice();
  }

  /** True once the poof-out has finished and the member can be thrown away. */
  get gone(): boolean {
    return this.leaving && this.pop <= 0;
  }

  /**
   * **A seat is not a place on the floor, so it needs no room.** A companion
   * that had hopped into her backpack for want of room in her line
   * ({@link waitForRoom}) is hidden by {@link updatePop} for as long as it
   * waits, and with the ride owning its body nothing would ever ask the floor
   * again, nor pop it back — so the one animal meant to ride with her rode
   * unseen: down the chute (`check:pet-slide` on seed 0 restart 3: the puff,
   * Keeb-Kerb, the noodle plush and the snake, the widest bodies and so the
   * least likely to find a clear spot where she boards), and in the seat
   * beside her on every other ride (`check:exits`, her companions on every
   * ride, boarded with her line waiting). It is drawn from its first frame in
   * the seat, at once — she boards behind a closed iris on the slide, and
   * hopping up into a seat is a pop of its own — and its place in her line is
   * hers to walk out again when the ride puts her down.
   */
  private seatedFromBackpack(): void {
    if (!this.waitingForRoom) return;
    this.waitingForRoom = false;
    this.placeWalkedOut = true;
    this.pop = 1;
    this.updatePop(0);
  }

  /** On screen: grown in from her backpack, not shrunk away into it (the one writer is {@link updatePop}). */
  get drawn(): boolean {
    return this.root.visible;
  }

  /** False until {@link placeAt} has put this member on the ground even once. */
  get placed(): boolean {
    return this.placedYet;
  }

  /**
   * **Out of her backpack behind the line ahead of it, never in front**:
   * written by `Parade` each frame it waits — her plan position, and how far
   * from her the furthest of her line already out stands. A spot nearer her
   * than that is in the way of a companion still catching up with her, and
   * it stays in the backpack and asks again ({@link ROOM_ASK_SECONDS}).
   *
   * Its place is walked out by then, but with no room at the place itself
   * `putDownIfRoom` gives the nearest spot that has room, and on a trail
   * folded back on itself that was ahead of her companion: off a hotel bed,
   * the second pet popped out 0.48 m from its place, square in the
   * companion's way, and held it up 0.35 s while she walked away
   * (check:exits, her companion 4.15 m from her against 4).
   */
  readonly popBehind = { x: 0, z: 0, distance: 0 };

  /** In her backpack for want of room in her line (see {@link waitingForRoom}): no body, not drawn. */
  get waiting(): boolean {
    return this.waitingForRoom;
  }

  /**
   * Into her backpack until its place in her line is walked out and has room
   * (`Parade.catchUpAfterTeleport`). A no-op with no body, flying or going.
   */
  waitForItsPlace(): void {
    if (!this.body || this.flying || this.leaving || this.waitingForRoom) return;
    this.placeWalkedOut = false;
    this.waitForRoom();
    // Only ever asked off her screen, or of one just set down with her somewhere new: never seen to shrink.
    this.pop = 0;
  }

  /** Is its body, put down at `feet`, standing where it may never be put ({@link keepOff})? */
  private offLimitsAt(feet: Readonly<Vector3>): boolean {
    return this.body !== null && this.keepOff !== null && this.keepOff(feet.x, feet.y, feet.z, this.body.body.shape.radius);
  }

  /** Into her backpack until its place has room: its body out of the world, and it pops away. */
  private waitForRoom(): void {
    this.waitingForRoom = true;
    this.roomAskIn = ROOM_ASK_SECONDS;
    this.body?.setEnabled(false);
    this.stopYielding();
    this.backIn = 0;
    this.leapTimer = -1;
  }

  /** Following again: not keeping out of her way. */
  stopYielding(): void {
    if (this.yielding) this.backIn = BACK_IN_SECONDS;
    this.yielding = null;
    this.yieldFor = 0;
    this.yieldLinger = 0;
  }

  /** Whether it can be asked to keep out of her way, or potter about: out in the world, walking, and following her. */
  private get followingFree(): boolean {
    return this.body !== null && this.body.enabled && this.placedYet && !this.waitingForRoom && !this.flying && !this.leaving && !this.bag && !this.riding && !this.bed && !this.table;
  }

  /**
   * **Gets out of her way before she gets there** — Jim, 21 Dec 2026: *"they
   * should actively move out of the player's way when they are trying to walk
   * past them, not merely stay as passive, and not always move behind -
   * sometimes they should move away to get out of the player's way"*.
   *
   * `way` is where she is about to walk ({@link HerWay}: her tap route, or her
   * stick straight on, about a second of it). When its body is in her lane
   * ahead — her width, its width and a little either side of that way — it
   * picks somewhere off it, once for the meeting, and goes there now rather
   * than waiting to be walked into:
   *
   * - **aside**: straight off her way on the side it is already on, the
   *   soonest out of it;
   * - **away**: off ahead of her and aside, trotting clear — taken some of the
   *   time ({@link YIELD_AWAY_SHARE}) when there is time for it, so the line
   *   does not always do the same thing;
   * - the far side of her way, either of those, only when its own side has no
   *   room — crossing in front of her is the long way out;
   * - **ahead**: with no room to either side (a doorway, a bridge, the
   *   stairs), it trots on in front of her until there is;
   * - nowhere at all, and she is all but on it: it leaps over her head
   *   ({@link leapOver}). Never into her backpack — Jim, 21 Dec 2026: *"it
   *   just looks like it shrinks to nothing for no reason"*.
   *
   * While she stands, her way is the space in front of her
   * ({@link HerWay.setFacing}), and it walks out of that the same way, unless
   * it is already on its way through.
   *
   * A spot is somewhere its body stands, on its own floor, off the railway
   * (`keepOff`), off every spot she must be able to stand on (`keepClear`:
   * a doorway, a ride's stand spot, a seat), off where another of her line is
   * going (`taken`), and a straight walk from where it is.
   *
   * And while its **place in her line** is in her lane — she has turned back
   * along it, so the line behind her is folded under her feet — it holds
   * where it is, off her way, rather than walking into it to get there.
   *
   * It keeps out of her way until she has gone by it and its place is behind
   * her, then follows again; {@link stepAside} stays as the rule for being
   * walked into anyway (a child of the crowd, a turn too sudden for this).
   * Called after its place is aimed and before {@link stepAside}.
   */
  giveWay(dt: number, way: HerWay, keepOff: KeepOff, keepClear: KeepClear, taken: Taken): void {
    const body = this.body;
    if (!GIVE_WAY.enabled || !body || !this.followingFree) {
      if (this.yielding) this.stopYielding();
      return;
    }
    if (this.leapTimer >= 0) return;
    if (!way.moving) {
      // She has stopped: out of her way a moment longer — she may set
      // straight off again — then back to her line.
      if (this.yielding) {
        this.yieldLinger -= dt;
        if (this.yieldLinger > 0) this.target.copy(this.yieldSpot);
        else this.stopYielding();
      }
      return;
    }
    this.yieldLinger = YIELD_LINGER;
    const radius = body.body.shape.radius;
    const lane = HerWay.lane(radius);
    const me = body.feet;
    const mine = way.project(me.x, me.z, _meOnWay);
    const place = way.project(this.linePlace.x, this.linePlace.z, _placeOnWay);
    const reach = way.length;
    let bodyInWay = mine.along > 0 && mine.along < reach && mine.off < lane;
    const placeInWay = place.along > 0 && place.along < reach && place.off < lane;
    // Only crossing the space in front of her as she stands, to somewhere out of it: let it by.
    if (way.facingOnly && !way.justTurned && bodyInWay && !placeInWay && !this.yielding && !this.wander.inLine && this.wander.state === 'walk') bodyInWay = false;
    // She has just turned to it as it strolls by: it stops, near her, and looks back (`PetPrompt`'s reach and angle).
    if (way.justTurned && !bodyInWay && !this.yielding && !this.wander.inLine && this.wander.state === 'walk' && mine.along > 0 && Math.hypot(mine.along, mine.off) < NOTICED_WITHIN && mine.off < mine.along * NOTICED_ASIDE) {
      this.wander.attend(me, HER_TURN_SECONDS);
    }
    this.topPace = way.facingOnly ? STEP_OUT : Math.max(this.topPace, way.speed * CATCH_UP_SHARE);
    if (this.yielding) {
      this.yieldFor -= dt;
      // Gone by: she is past it and its place in her line is behind her too.
      if (mine.along <= 0 && !placeInWay) {
        this.stopYielding();
        return;
      }
      // About its own business, and out of the space in front of her: it goes on with that from here.
      if (way.facingOnly && !this.wander.inLine && !bodyInWay && Math.hypot(this.yieldSpot.x - me.x, this.yieldSpot.z - me.z) < 0.2) {
        this.stopYielding();
        // She turned to it: it stays by a moment, looking back at her, still easy to call (`PetPrompt`).
        this.wander.attend(me, HER_TURN_SECONDS);
        return;
      }
      // Somebody is in its way there, and she is on it: over her head instead.
      if (bodyInWay && this.stuckFor > YIELD_STUCK && this.leapOver(body, way, keepOff, taken)) return;
      const spot = way.project(this.yieldSpot.x, this.yieldSpot.z, _spotOnWay);
      const spotInWay = spot.along > 0 && spot.along < reach && spot.off < lane;
      if (!spotInWay && this.yieldFor > 0) {
        this.target.copy(this.yieldSpot);
        return;
      }
      // She has turned onto where it went, or it has waited its longest: it looks again.
      this.stopYielding();
    }
    if (!bodyInWay) {
      this.yieldAskIn = 0;
      if (!placeInWay) return;
      // Its place is in her way, and it is not: it holds where it stands.
      this.yielding = 'wait';
      this.yieldFor = YIELD_LONGEST;
      this.yieldSpot.copy(me);
      this.target.copy(me);
      return;
    }
    const time = Math.max(0, mine.along - PLAYER_RADIUS - radius) / Math.max(way.speed, 1);
    // Looked a moment ago and found nowhere: not again every frame.
    if (this.yieldAskIn > 0) {
      this.yieldAskIn -= dt;
    } else {
      const own = mine.off < 0.05 ? (this.choose() < 0.5 ? 1 : -1) : mine.side;
      const away = time > YIELD_AWAY_NEEDS && this.choose() < YIELD_AWAY_SHARE;
      // As she stands there facing it: where she could still call it, if there is room, before anywhere else.
      for (const near of way.facingOnly ? NEAR_THEN_ANY : ANYWHERE) {
        for (const [kind, flip] of away ? AWAY_FIRST : ASIDE_FIRST) {
          if (!this.yieldTo(body, way, mine.along, kind, own * flip, lane, keepOff, keepClear, taken, near)) continue;
          this.yielding = kind;
          this.yieldFor = YIELD_LONGEST;
          this.target.copy(this.yieldSpot);
          return;
        }
      }
      this.yieldAskIn = YIELD_ASK_AGAIN;
    }
    // No room to either side: on ahead of her, a moment at a time, until there is.
    if (!way.facingOnly && this.runsAhead(body, way, mine.along, keepOff)) return;
    // Nowhere off her way, and she is all but on it — or she stands there facing it: over her head.
    if (time < YIELD_LEAP_WITHIN || way.facingOnly) this.leapOver(body, way, keepOff, taken);
  }

  /** Trots on along her way in front of her, for a moment, if there is floor to. */
  private runsAhead(body: CrowdBody, way: HerWay, along: number, keepOff: KeepOff): boolean {
    way.beside(along + RUN_ON, 0, 1, _yieldAt);
    const feet = floorBeside(body, _yieldAt.x, _yieldAt.z);
    if (!feet || keepOff?.(feet.x, feet.y, feet.z, body.body.shape.radius) || !walksStraight(body, feet)) return false;
    this.yielding = 'ahead';
    this.yieldFor = YIELD_ASK_AGAIN;
    this.yieldSpot.set(feet.x, feet.y, feet.z);
    this.target.copy(this.yieldSpot);
    return true;
  }

  /**
   * **Over her head and down behind her** — in a corner, or a passage with a
   * dead end, there is no other way out of hers. Its body is out of the world
   * for the {@link LEAP_SECONDS} it takes, through air proven clear (up, over
   * and down), and comes down on floor it fits on. False with no such leap.
   */
  private leapOver(body: CrowdBody, way: HerWay, keepOff: KeepOff, taken: Taken): boolean {
    const me = body.feet;
    const radius = body.body.shape.radius;
    way.beside(0, 0, 1, _yieldAt);
    const herX = _yieldAt.x;
    const herZ = _yieldAt.z;
    way.beside(1, 0, 1, _yieldAt);
    const back = Math.atan2(herX - _yieldAt.x, herZ - _yieldAt.z);
    const asking = { exclude: body.body.collider, people: false };
    const up = upFor(me.x, me.y, me.z, _leapUp);
    const high = LEAP_CLEAR + radius;
    if (!body.physics.sweepClear(radius, me.x + up.x * (radius + ASIDE_STEP), me.y + up.y * (radius + ASIDE_STEP), me.z + up.z * (radius + ASIDE_STEP), me.x + up.x * high, me.y + up.y * high, me.z + up.z * high, asking)) return false;
    for (const past of LEAP_PAST) {
      for (const round of LEAP_ROUND) {
        const d = PLAYER_RADIUS + radius + past;
        const feet = floorBeside(body, herX + Math.sin(back + round) * d, herZ + Math.cos(back + round) * d);
        if (!feet || keepOff?.(feet.x, feet.y, feet.z, radius) || taken?.(this, feet.x, feet.z, radius)) continue;
        if (!body.physics.standsClear(body.shape, feet.x, feet.y, feet.z, { exclude: body.body.collider })) continue;
        const { x, y, z } = feet;
        if (!body.physics.sweepClear(radius, me.x + up.x * high, me.y + up.y * high, me.z + up.z * high, x + up.x * high, y + up.y * high, z + up.z * high, asking)) continue;
        if (!body.physics.sweepClear(radius, x + up.x * high, y + up.y * high, z + up.z * high, x + up.x * (radius + ASIDE_STEP), y + up.y * (radius + ASIDE_STEP), z + up.z * (radius + ASIDE_STEP), asking)) continue;
        this.leapTimer = 0;
        this.jumpHigh = 0;
        this.leapFrom.copy(this.position);
        this.leapTo.set(x, y, z);
        this.target.copy(this.leapTo);
        this.stopYielding();
        this.leaps += 1;
        this.rejoice();
        return true;
      }
    }
    this.refused = 'no leap';
    return false;
  }

  /** How many times it has leapt over her, for the instruments. */
  leaps = 0;

  /** In the air on a leap or a jump, or only just down: aim it at nothing until it is on its feet. */
  get leaping(): boolean {
    return this.leapTimer >= 0 || this.landing;
  }

  /** Its body, for whoever looks where it could go (`bushPlay.ts`). */
  get walker(): CrowdBody | null {
    return this.body;
  }

  /** On its own feet, and nothing and nobody wanting it to move. */
  get atLeisure(): boolean {
    return this.followingFree && !this.leaping && !this.givingWay;
  }

  /** Getting out of her way, or somebody's. */
  get givingWay(): boolean {
    return this.yielding !== null || this.asideFor > 0;
  }

  /** Out on its own feet with nothing it was sent to do; it may be in the air. */
  get about(): boolean {
    return this.placed && !this.waiting && !this.leaving && !this.flying && !this.bed && !this.table && !this.riding && !this.bag;
  }

  /** Aims it at `spot`, at up to `pace` metres a second. */
  goTo(spot: Readonly<Vector3>, pace: number): void {
    this.forgetCut();
    this.topPace = pace;
    this.target.copy(spot);
    this.linePlace.copy(spot);
  }

  /** A jump from where it stands to `to`, `high` metres up: the air and the landing proven by the caller. */
  jumpTo(to: Readonly<Vector3>, high: number, seconds: number): void {
    this.leapTimer = 0;
    this.jumpHigh = high;
    this.jumpSeconds = seconds;
    this.leapFrom.copy(this.position);
    this.leapTo.copy(to);
    this.target.copy(to);
    this.rejoice();
  }

  /** One frame of a leap ({@link leapOver}, {@link jumpTo}): the one owner of its body until it is down. */
  private updateLeap(dt: number, elapsed: number): void {
    this.updatePop(dt);
    this.leapTimer += dt;
    const t = clamp01(this.leapTimer / (this.jumpHigh > 0 ? this.jumpSeconds : LEAP_SECONDS));
    const across = 2 * t - 1;
    const up = upFor(this.leapFrom.x, this.leapFrom.y, this.leapFrom.z, _leapUp);
    // Steep up and down, flat over her: clear of her head by the time it is above her.
    if (this.jumpHigh > 0) jumpAt(this.leapFrom, this.leapTo, up, this.jumpHigh, t, this.position);
    else this.position.lerpVectors(this.leapFrom, this.leapTo, t * t * (3 - 2 * t)).addScaledVector(up, LEAP_CLEAR * (1 - across * across * across * across));
    this.facing = turnTowards(this.facing, Math.atan2(this.leapTo.x - this.leapFrom.x, this.leapTo.z - this.leapFrom.z), TURN_SPEED * 2 * dt);
    this.root.position.copy(this.position);
    faceOnGround(this.root, this.facing);
    this.creature?.setWalkPhase(elapsed * 9, 1);
    this.updateFace(dt);
    this.handle.update?.(dt, elapsed);
    if (t < 1) return;
    this.leapTimer = -1;
    this.landing = true;
    this.velocity.set(0, 0, 0);
    this.position.copy(this.leapTo);
    this.wander.settle(this.position, 0.4);
  }

  /** A spot `kind` of her way, on `side` of it, where its body fits: into {@link yieldSpot}. */
  private yieldTo(body: CrowdBody, way: HerWay, along: number, kind: 'aside' | 'away', side: number, lane: number, keepOff: KeepOff, keepClear: KeepClear, taken: Taken, near = false): boolean {
    // As she stands facing it, never so far on that she could not still call it, nor back past her shoulder.
    const ahead = way.facingOnly && near ? Math.max(FACED_NEAREST, Math.min(FACED_FURTHEST, along + (kind === 'away' ? YIELD_AWAY_AHEAD : 0))) - along : kind === 'away' ? YIELD_AWAY_AHEAD : 0;
    const across = lane + (kind === 'away' ? YIELD_AWAY_MARGIN : YIELD_ASIDE_MARGIN);
    // The spot itself first, then a little on, back or further out — a bench
    // or another of her line where it wanted to stand is a reason to stand
    // beside it, not to give up (the procgen's rule: on a collision, a
    // different decision, until one works).
    for (const [on, out] of YIELD_NUDGES) {
      way.beside(along + ahead + on, across + out, side, _yieldAt);
      // Out of the whole of her way, a route's later corners and all.
      const at = way.project(_yieldAt.x, _yieldAt.z, _spotOnWay);
      if (at.along > 0 && at.off < lane) {
        this.refused = 'in her way further on';
        continue;
      }
      if (way.crossesHer(body.feet.x, body.feet.z, _yieldAt.x, _yieldAt.z, body.body.shape.radius)) {
        this.refused = 'through her';
        continue;
      }
      if (!this.fitsAt(body, _yieldAt.x, _yieldAt.z, keepOff, keepClear, taken)) continue;
      this.yieldSpot.copy(_fitAt);
      return true;
    }
    return false;
  }

  /**
   * Can its body stand at `(x, z)` — on its own floor (within `ASIDE_STEP`
   * of its feet), off `keepOff` and `keepClear`, not where another of her line
   * is going, clear of every solid and everybody — and walk there straight
   * from where it is, over nothing taller than a step? The spot, into `_fitAt`.
   */
  private fitsAt(body: CrowdBody, x: number, z: number, keepOff: KeepOff, keepClear: KeepClear, taken: Taken): boolean {
    const feet = floorBeside(body, x, z);
    this.refused = 'no floor of its own';
    if (!feet) return false;
    const radius = body.body.shape.radius;
    this.refused = 'off limits';
    if (keepOff?.(feet.x, feet.y, feet.z, radius)) return false;
    this.refused = 'a stand spot';
    if (keepClear?.(feet.x, feet.z, radius)) return false;
    this.refused = 'taken';
    if (taken?.(this, feet.x, feet.z, radius)) return false;
    this.refused = 'not clear';
    if (!body.physics.standsClear(body.shape, feet.x, feet.y, feet.z, { exclude: body.body.collider })) return false;
    this.refused = 'no straight walk';
    if (!walksStraight(body, feet)) return false;
    this.refused = '';
    _fitAt.set(feet.x, feet.y, feet.z);
    return true;
  }

  /**
   * **Walks straight back in behind her**, rather than waiting on a planned
   * route — true when it may, and then `Parade` points it at `goal`, its place
   * in her line, as it does a companion already on the line.
   *
   * Only for a short while after it stepped off her line itself, to get out of
   * her way or to potter ({@link BACK_IN_SECONDS}), and only for a short walk
   * ({@link BACK_IN_MOST}) to a spot on its own floor that its body sweeps to
   * clear of every solid: the step aside, in reverse, proven the way the step
   * aside was ({@link fitsAt}). Everywhere else it routes, as ever (#602/#605:
   * no companion walks a straight line nobody has proven).
   *
   * Why it is needed: off her line by more than `ON_LINE_RADIUS`, a companion
   * plans a route back, and while a plan is being answered it holds still. Her
   * place in the line slides away as she walks, so the plan is asked again and
   * again — measured 21 Dec 2026 on seed 9, a 172 m tap-walk: a pet that stood
   * aside at the start held still for 1.25 s on end, fell 14 m behind and was
   * popped into her backpack as lost, where on main it kept 4 m behind her.
   */
  stepsBackTo(goal: Readonly<Vector3>): boolean {
    const body = this.body;
    if (this.backIn <= 0 || !body || !this.followingFree) return false;
    const me = body.feet;
    if (Math.hypot(goal.x - me.x, goal.z - me.z) > BACK_IN_MOST) return false;
    const feet = floorBeside(body, goal.x, goal.z);
    return feet !== null && walksStraight(body, feet);
  }

  /**
   * **About its own business** ({@link PetWander}): aims it where it is
   * strolling to, at its own amble, and has it hop when it has found something
   * it likes. Called instead of aiming at its place in her line.
   */
  stroll(dt: number, around: Surroundings, taken: Taken): void {
    this.forgetCut();
    const body = this.body;
    this.topPace = this.wander.pace;
    if (!body || !this.followingFree) {
      this.target.copy(this.position);
      return;
    }
    // Keeping out of her way comes first: it picks up again from where that leaves it.
    if (this.yielding || this.asideFor > 0) this.wander.settle(body.feet, 0.3);
    else this.wander.stroll(dt, body, around, (x, z, radius) => taken?.(this, x, z, radius) ?? false);
    this.target.copy(this.wander.spot);
    this.linePlace.copy(this.target);
    if (this.wander.hopDue) {
      this.wander.hopDue = false;
      this.hop(0.25, LOOK_HOP);
    }
  }

  /**
   * **Across clear ground to `point`**, on the line she walked, if there is any
   * to it: aims it there and says so. Asked of the ground every
   * {@link CUT_ACROSS_ASK} seconds and kept to in between.
   */
  cutsAcross(point: Readonly<Vector3>, dt: number): boolean {
    const body = this.body;
    if (!body || !this.followingFree || !this.wander.inLine) return false;
    this.cutAskIn -= dt;
    if (this.cutAskIn <= 0) {
      this.cutAskIn = CUT_ACROSS_ASK;
      const far = Math.hypot(point.x - body.feet.x, point.z - body.feet.z);
      this.cutting = far < CUT_ACROSS_MOST && strollsTo(body, point.x, point.z, this.keepOff, this.cutTo);
    }
    if (this.cutting) this.target.copy(this.cutTo);
    else if (this.cutAskIn === CUT_ACROSS_ASK) this.cutTry = (this.cutTry + 1) % 3;
    return this.cutting;
  }

  /** How far on along the line it tries to cut in, up to `most` metres: there, then nearer, then the nearest of it. */
  cutAhead(most: number): number {
    return most * (1 - this.cutTry / 2);
  }
  /**
   * On the line, or off about something else: the way across it last found is
   * forgotten. Kept, it was still the answer the next time it was off the
   * line, and a bunny turned and ran for a spot 140 m back, from the trip
   * before (check:tap-dash, 25 Dec 2026, seed 1).
   */
  forgetCut(): void {
    this.cutting = false;
    this.cutAskIn = 0;
  }
  private cutTry = 0;
  private cutAskIn = 0;
  private cutting = false;
  private readonly cutTo = new Vector3();

  /** How fast it may go to its place in her line: `herPace` metres a second is hers. */
  catchUp(herPace: number): void {
    this.topPace = this.wander.inLine ? Math.max(CATCH_UP, herPace * CATCH_UP_SHARE) : COME_BACK;
  }

  /** The furthest it may go in a frame of `dt`, metres: over a stride's worth, on a frame the world is fast-forwarded through. */
  reach(dt: number): number {
    return Number.isFinite(this.topPace) ? this.topPace * dt : 0;
  }

  /** No limit on its pace: to a bed, a bowl, a wardrobe. */
  anyPace(): void {
    this.topPace = Number.POSITIVE_INFINITY;
  }

  /**
   * **Steps aside for anyone whose way it is in** (#891) — her, a child of
   * the crowd, another companion: the one rule every walker gets. Her
   * companions are solid; standing in a library's aisle they held two
   * children off their cushions for good (check:library), and in a corner
   * formed up round her they walled her in (check:exits). So a walker whose
   * walk it took head-on this frame (`Physics.heldUpBy`) has it step off that
   * walker's way, to the side it is already on, clear of both their widths,
   * and keep there {@link ASIDE_SECONDS} after it was last in the way. With
   * no room either side it leaps over that walker after {@link NO_ROOM_SECONDS}
   * ({@link leapOver}); shut in with no leap either, it hops into her backpack,
   * and out again where its place has room.
   *
   * Called after its place in the line is aimed: while it stands aside, that
   * is where it aims instead. `place` is where it is going — its place in her
   * line, or its bed, its bowl — which {@link target} is not while a route
   * walks it there a waypoint at a time.
   */
  stepAside(dt: number, keepOff: ((x: number, y: number, z: number, radius: number) => boolean) | null = null, place: Readonly<Vector3> = this.target): void {
    const body = this.body;
    if (!STEP_ASIDE.enabled || this.bag || this.leapTimer >= 0 || !body?.enabled || !this.placedYet || this.waitingForRoom || this.flying || this.leaving || this.riding) {
      this.asideFor = 0;
      this.noRoomFor = 0;
      return;
    }
    const walker = body.physics.heldUpBy(body.body.collider);
    if (walker) {
      if (this.findAside(body, walker, 1, keepOff) || this.findAside(body, walker, -1, keepOff)) {
        this.asideFor = ASIDE_SECONDS;
        this.noRoomFor = 0;
      } else {
        this.noRoomFor += dt;
        if (this.noRoomFor >= NO_ROOM_SECONDS) {
          this.noRoomFor = 0;
          this.asideFor = 0;
          _walkerWay.setStraight(walker.x, walker.z, walker.dirX, walker.dirZ, 1);
          if (this.leapOver(body, _walkerWay, keepOff, null)) return;
          // Never shrinking away where she can see it (Jim, 21 Dec 2026): it
          // runs on ahead of the walker, or looks again in a moment.
          if (!this.unseen()) {
            const mine = _walkerWay.project(body.feet.x, body.feet.z, _meOnWay);
            this.runsAhead(body, _walkerWay, mine.along, keepOff);
            return;
          }
          this.waitForRoom();
          this.roomAskIn = GAVE_WAY_SECONDS;
          return;
        }
      }
    }
    if (this.asideFor <= 0) return;
    // **Out of the way until the walker has gone by**, not for a fixed time:
    // its place in her line (where it was just aimed) has moved on past where
    // it stands aside, so the one it gave way to has passed, and it follows.
    // Held for the whole {@link ASIDE_SECONDS} instead, a companion she
    // brushed at the start of a dash stood there while she ran on at 70 m/s:
    // 20-100 m behind her when she arrived (check:tap-dash, 11 Dec). Its
    // place, not its target: stood aside it is off her line, so its target is
    // the next waypoint of a route back to it, a step from its feet — which
    // never moved on, and a companion that stood aside as she went up a
    // railway bridge stood there the whole 1.2 s while she ran 40 m on
    // (check:tap-dash, 12 Dec, seed 5).
    if (!walker && Math.hypot(place.x - this.aside.x, place.z - this.aside.z) > ASIDE_PASSED) {
      this.asideFor = 0;
      return;
    }
    this.asideFor -= dt;
    this.target.copy(this.aside);
  }

  /**
   * A spot off `walker`'s way on `preferred`'s side of it (+1 the side it is
   * on, −1 the other) where its body stands clear: into {@link aside}.
   */
  private findAside(body: CrowdBody, walker: HeldUp, preferred: 1 | -1, keepOff: ((x: number, y: number, z: number, radius: number) => boolean) | null): boolean {
    const me = body.feet;
    const rx = me.x - walker.x;
    const rz = me.z - walker.z;
    // Across her way, in plan: (−dirZ, dirX).
    const flat = Math.hypot(walker.dirX, walker.dirZ) || 1;
    const dx = walker.dirX / flat;
    const dz = walker.dirZ / flat;
    const lateral = -rx * dz + rz * dx;
    const side = (lateral >= 0 ? 1 : -1) * preferred;
    const clear = walker.radius + body.body.shape.radius + ASIDE_SLACK;
    const ahead = Math.max(0, rx * dx + rz * dz);
    const x = walker.x + dx * ahead - dz * side * clear;
    const z = walker.z + dz * ahead + dx * side * clear;
    // On its own floor (never off an edge or up onto the furniture), off
    // anywhere her line may not stand (the railway: `Parade.keepOff`), and
    // clear of every solid. A step above and below it along its own up: out
    // on the planet that leans (16 degrees at the walkable boundary).
    const feet = floorBeside(body, x, z);
    if (!feet) return false;
    if (keepOff?.(feet.x, feet.y, feet.z, body.body.shape.radius)) return false;
    if (!body.physics.standsClear(body.shape, feet.x, feet.y, feet.z, { exclude: body.body.collider })) return false;
    this.aside.set(feet.x, feet.y, feet.z);
    return true;
  }

  /**
   * **Gives it a solid body** of `shape` in `physics` — the parade's
   * companions, and the pinned children's own pets. Once; a second call does
   * nothing. Without one it follows its target as a spring, through anything
   * (a harness with no world).
   */
  embody(physics: Physics, shape: BodyShape): void {
    if (this.body) return;
    this.body = new CrowdBody(physics, shape, `companion: ${this.displayName}`);
    // **She slides along what she walks into, and it goes where she went**: her
    // line ran between a coaster's stair foot and a leg of its station, she
    // slid on up the crease and her kitten stood in it, with her bunny behind
    // it, 14 m from her when she arrived (check:tap-dash, 29 Dec 2026, seed 5).
    this.body.body.slideAssist = true;
    if (!this.placedYet) {
      this.body.setEnabled(false);
      return;
    }
    const spot = this.body.putDownIfRoom(this.position.x, this.position.y, this.position.z);
    if (spot) this.position.copy(spot);
    else this.waitForRoom();
  }

  /**
   * Drops the member somewhere immediately, with no follow-lag to catch up:
   * its body on the floor it fits on nearest `(x, y, z)`.
   */
  placeAt(x: number, y: number, z: number, facing: number): void {
    this.placedYet = true;
    this.waitingForRoom = false;
    // Put somewhere new: whatever it was keeping out of, or pottering to, was somewhere else.
    this.stopYielding();
    this.backIn = 0;
    this.leapTimer = -1;
    this.closingFor = 0;
    this.forgetCut();
    this.wander.formUp();
    this.position.set(x, y, z);
    if (this.body && !this.flying && !this.leaving) {
      this.body.setEnabled(true);
      // Nearest its place first; with her line all round it (a story circle's
      // cushions, her bedside), the nearest room further off, before her
      // backpack — two of six companions off a library cushion went into it
      // with clear floor a couple of metres away (#891).
      const spot = this.body.putDownIfRoom(x, y, z) ?? this.body.putDownIfRoom(x, y, z, PLACE_FURTHEST);
      if (spot && !this.offLimitsAt(spot)) this.position.copy(spot);
      else this.waitForRoom();
    }
    this.target.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.facing = facing;
    this.root.position.copy(this.position);
    faceOnGround(this.root, facing);
  }

  /** Stood here at its full size, with no growing in: it was already here, being asked to join her (`world/petInvite/`). */
  welcomeAt(x: number, y: number, z: number, facing: number): void {
    this.placeAt(x, y, z, facing);
    if (!this.waitingForRoom) this.pop = 1;
    this.updatePop(0);
  }

  /**
   * Starts the poof-out. The member keeps updating until {@link gone}. Given
   * the mouth of her backpack (read live: she may walk on), it hops up and
   * into it instead of shrinking where it stands — {@link hopIntoBag}.
   */
  beginExit(bag: (() => Object3D) | null = null): void {
    if (this.byItsFeet) this.leaveSlide();
    this.leaving = true;
    this.bag = bag;
    this.bagTimer = 0;
    this.bagFrom.copy(this.root.position);
    if (bag) this.rejoice();
  }

  /**
   * The same hop the other way: out of the mouth of her backpack, up and over,
   * to where it has just been put in her line.
   */
  hopOutOfBag(bag: () => Object3D): void {
    this.bag = bag;
    this.bagTimer = 0;
    this.bagFrom.copy(this.position);
    this.rejoice();
  }

  private bag: (() => Object3D) | null = null;
  private bagTimer = 0;
  private readonly bagFrom = new Vector3();

  /** One frame of the hop into her backpack: up and over, dropping into it from above as it shrinks — or out of it, the same way back. */
  private hopIntoBag(bag: () => Object3D, dt: number, elapsed: number): void {
    this.body?.setEnabled(false);
    this.bagTimer += dt;
    const done = clamp01(this.bagTimer / BAG_HOP_SECONDS);
    const t = this.leaving ? done : 1 - done;
    const mouth = bag().getWorldPosition(_bagMouth);
    const over = upFor(mouth.x, mouth.y, mouth.z, _bagOver).multiplyScalar(BAG_HOP_RISE).add(mouth);
    this.root.position
      .copy(this.bagFrom)
      .multiplyScalar((1 - t) * (1 - t))
      .addScaledVector(over, 2 * t * (1 - t))
      .addScaledVector(mouth, t * t);
    if (this.leaving) this.facing = turnTowards(this.facing, Math.atan2(mouth.x - this.bagFrom.x, mouth.z - this.bagFrom.z), TURN_SPEED * dt);
    faceOnGround(this.root, this.facing);
    this.handle.update?.(dt, elapsed);
    if (!this.leaving || this.bagTimer >= BAG_HOP_SECONDS - POP_SECONDS) this.updatePop(dt);
    if (!this.leaving && done >= 1) this.bag = null;
  }

  /**
   * Changed your mind: the member swells back up and rejoins the line.
   *
   * Necessary as well as nice. Putting a toy away from the Cute-o-dex happens
   * while the book has the park paused, so the poof-out has not moved a frame by
   * the time it is brought out again — and without this it would come back as a
   * *second* copy standing inside the first.
   */
  cancelExit(): void {
    this.leaving = false;
    this.bag = null;
    this.rejoice();
  }

  /**
   * Hop, because the player just did.
   *
   * `delay` staggers the line so the hop travels down it like a Mexican wave —
   * far cuter than eight toys leaving the ground on the same frame, and it costs
   * one number. `height` is the top of it, metres: her copycat hop's own by
   * default, lower where a hop has to stay out of something's way (the telly's
   * picture, `SuiteTv`).
   */
  hop(delay: number, height = HOP_HEIGHT): void {
    if (this.hopTimer >= 0) return;
    this.hopDelay = delay;
    this.hopHeight = height;
    this.hopTimer = 0;
    this.rejoice();
  }

  /** Its parachute's size against hers — Jim, 21 Dec 2026: *"Pets get them too (smaller ones)"*. */
  get chuteScale(): number {
    return clamp(this.handle.height / KID_HEIGHT, PET_CHUTE_SMALLEST, PET_CHUTE_LARGEST);
  }

  /** Its parachute's colours: its own two, read off it as drawn. */
  get chuteColours(): readonly [number, number] {
    return (this.colours ??= coloursOf(this.handle.root));
  }

  /**
   * **Its own parachute pack** — sized and hung as its jet pack is
   * ({@link buildJetpack}), and a place its chute's strings are tied to. The
   * straps go up while it hangs, and down once it has landed.
   */
  wearPack(state: 'flying' | 'landed' | 'off'): void {
    if (state === 'off') {
      if (this.chutePack) this.chutePack.root.visible = false;
      return;
    }
    if (!this.chutePack) {
      // Loaded, or there would be no jump to wear one for (`BalloonRide.canJumpOut`).
      const kit = PARACHUTE.loaded;
      if (!kit) return;
      const { height } = this.handle;
      this.chutePack = kit.createParachutePack(clamp(height / KID_HEIGHT, MIN_JETPACK_SCALE, 1), this.chuteColours[0]);
      this.chutePack.root.position.set(0, height * 0.26, -height * 0.15);
      (this.creature?.body ?? this.root).add(this.chutePack.root);
    }
    this.chutePack.root.visible = true;
    this.chutePack.setRisers(state === 'flying');
  }

  /** Where its chute's strings are tied, world metres. */
  straps(left: Vector3, right: Vector3): void {
    const pack = this.chutePack;
    if (!pack) return;
    pack.left.getWorldPosition(left);
    pack.right.getWorldPosition(right);
  }

  /** Its body, for its canopy to come down on: a ball for its bottom half and one for its top. */
  lieOn(chute: { ball(x: number, y: number, z: number, r: number): void }): void {
    const { height } = this.handle;
    const r = Math.min(height * 0.32, Math.max(height * 0.22, this.bodyRadius));
    for (const up of [r, Math.max(r, height - r)]) {
      this.root.localToWorld(_chuteBall.set(0, up, 0));
      chute.ball(_chuteBall.x, _chuteBall.y, _chuteBall.z, r);
    }
  }

  /**
   * Straps a jet pack on this one, or takes it off.
   *
   * Eleri's rule: *"when you use it your pet gets one too."* The parade calls it
   * every frame with `player.isFlying`; it does nothing at all when the answer
   * has not changed, so a member that is walking costs one comparison.
   *
   * Everything in the line gets one, not only the pets — a teddy bear with a
   * rocket on its back is exactly the sort of thing this game is for, and
   * "everything you own comes with you" is already the rule the parade lives by.
   */
  setFlying(flying: boolean, burn = 1): void {
    if (flying && this.flying) this.jetpack?.setThrust(burn);
    if (flying === this.flying) return;
    this.flying = flying;
    if (flying && !this.jetpack) this.jetpack = this.buildJetpack();
    const pack = this.jetpack;
    if (pack) {
      pack.root.visible = flying;
      pack.setThrust(flying ? burn : 0);
    }
    // Delighted, obviously.
    if (flying) this.rejoice();
  }

  /** Pulls a delighted face for a moment. */
  rejoice(): void {
    this.joyRemaining = JOY_SECONDS;
    this.joyCountdown = 4 + Math.random() * 6;
  }

  /** Follows {@link target}, animates, and writes the result onto `root`. */
  update(dt: number, elapsed: number): void {
    if (this.bag) {
      this.hopIntoBag(this.bag, dt, elapsed);
      return;
    }
    if (this.backIn > 0) this.backIn = Math.max(0, this.backIn - dt);
    // On the chute the ride owns this body outright, the same way the bedtime
    // climb below does: the seat is written straight on, and letting the spring
    // write `root` in the same frame is the two-owners bug this class is the
    // single owner against.
    if (this.riding) {
      this.body?.setEnabled(false);
      this.updateOnSlide(dt, elapsed);
      return;
    }

    // Hopping back out of a bed: the hop owns this body, as the climb in did.
    if (this.hopOutSeconds > 0) {
      this.body?.setEnabled(false);
      this.updateHopOut(dt, elapsed);
      return;
    }

    // In the air over her head: the leap owns this body until it is down.
    if (this.leapTimer >= 0 && !this.flying && !this.leaving) {
      this.body?.setEnabled(false);
      this.updateLeap(dt, elapsed);
      return;
    }
    this.leapTimer = -1;
    this.landing = false;

    const bed = this.bed;
    // Past the run-up spot the bedtime routine owns this body outright — the
    // climb and the sleeping pose are not a spring following a target, and
    // letting both write `root` in the same frame is the two-owners bug this
    // whole class is now the single owner against.
    if (bed && this.phase_ !== 'walking') {
      this.body?.setEnabled(false);
      this.updateInBed(dt, elapsed, bed);
      return;
    }

    // **Waiting in her backpack for room** — or out with a jet pack, or
    // poofing away, when it needs no floor at all.
    if (this.waitingForRoom && (this.flying || this.leaving || !this.body)) this.waitingForRoom = false;
    if (this.waitingForRoom) {
      this.updatePop(dt);
      this.roomAskIn -= dt;
      if (this.roomAskIn > 0 || !this.placeWalkedOut) return;
      this.roomAskIn = ROOM_ASK_SECONDS;
      const body = this.body!;
      body.setEnabled(true);
      const spot = body.putDownIfRoom(this.target.x, this.target.y, this.target.z);
      const behind = this.popBehind;
      if (!spot || this.offLimitsAt(spot) || Math.hypot(spot.x - behind.x, spot.z - behind.z) < behind.distance) {
        body.setEnabled(false);
        return;
      }
      // Out it pops, onto its place in the line.
      this.waitingForRoom = false;
      this.position.copy(spot);
      this.velocity.set(0, 0, 0);
      this.root.position.copy(spot);
      this.hop(0);
    }

    const target = this.target;
    this.updatePop(dt);

    const previousX = this.position.x;
    const previousZ = this.position.z;

    const body = this.body;
    if (body && this.placedYet && !this.flying && !this.leaving && dt > 0) {
      // Walking: the spring says where it would like to be this frame, and its
      // body walks there through the world — round a corner the spring cuts,
      // up the step she went up, stopped by whatever it meets. Its walk is
      // what it actually managed, so a follower held up by a wall does not
      // wind its spring up behind it.
      if (!body.enabled) {
        body.setEnabled(true);
        const { x, y, z } = this.position;
        const seen = !this.unseen();
        const spot = body.putDownIfRoom(x, y, z) ?? (seen ? body.putDownIfRoom(x, y, z, PLACE_FURTHEST) : null);
        if (!spot) {
          // Come down where somebody has since stood: in her sight it waits there for them to move, never shrinking away.
          if (seen) body.setEnabled(false);
          else this.waitForRoom();
          return;
        }
        this.position.copy(spot);
      }
      _wanted.copy(this.position);
      smoothDamp(_wanted, this.velocity, target, FOLLOW_SMOOTH * this.followPace, dt, 'x');
      smoothDamp(_wanted, this.velocity, target, FOLLOW_SMOOTH * this.followPace, dt, 'z');
      let vx = (_wanted.x - this.position.x) / dt;
      let vz = (_wanted.z - this.position.z) / dt;
      let asked = Math.hypot(vx, vz);
      if (asked > this.topPace) {
        vx *= this.topPace / asked;
        vz *= this.topPace / asked;
        asked = this.topPace;
      }
      if (this.bendCount > 0 && asked > 0 && this.bendsTo.equals(target)) this.walkRound(body, asked, dt);
      else body.walk(vx, vz, dt);
      this.bendCount = 0;
      this.keepOffFloor(body);
      this.position.copy(body.feet);
      body.walkedOver(this.velocity, asked);
      this.minds(dt, asked, Math.hypot(this.position.x - previousX, this.position.z - previousZ));
      if (this.waitingForRoom) return;
    } else {
      // Flying with her, poofing out, or with no world to walk in: the spring
      // alone. Height is followed hard rather than sprung: a toy that lags in Y
      // sinks into the step it is climbing, and there is nothing cute about that.
      body?.setEnabled(false);
      smoothDamp(this.position, this.velocity, target, FOLLOW_SMOOTH * this.followPace, dt, 'x');
      smoothDamp(this.position, this.velocity, target, FOLLOW_SMOOTH * this.followPace, dt, 'z');
      this.position.y += (target.y - this.position.y) * clamp01(dt * 14);
    }

    const moved = Math.hypot(this.position.x - previousX, this.position.z - previousZ);
    const speed = dt > 0 ? moved / dt : 0;
    // In the air nothing trots or bounces: it leans the way it goes.
    this.gait += ((this.flying ? 0 : clamp01(speed / TOP_SPEED)) - this.gait) * clamp01(dt * 9);
    this.lean += ((this.flying ? FLY_LEAN * clamp01(speed / PLAYER_MAX_SPEED) : 0) - this.lean) * clamp01(dt * 7);

    // **Arrived at its own place at the pets' table?** Asked of the body that
    // is about to be drawn, never of {@link target}, which has been the place
    // since the first frame and would call every pet arrived before it moved.
    //
    // Nothing snaps and nothing is taken off the spring: all that changes is
    // where the heading comes from. A pet still crossing the hall takes it
    // from the direction it is travelling, like every follower always has; a
    // pet standing at its bowl takes it from the table, because by then it has
    // stopped moving and there is no travel direction left to read.
    const place = this.table;
    const arrived =
      place !== null &&
      Math.hypot(this.position.x - place.x, this.position.z - place.z) <= (place.browse ? BROWSE_ARRIVE_RADIUS : TABLE_ARRIVE_RADIUS);
    this.eating = arrived && place?.bowl !== false;

    if (arrived && place) {
      this.facing = turnTowards(this.facing, place.facing, TURN_SPEED * dt);
    } else if (this.wander.looking && !this.wander.inLine && speed < 0.3) {
      const { at } = this.wander.looking;
      this.facing = turnTowards(this.facing, Math.atan2(at.x - this.position.x, at.z - this.position.z), LOOK_TURN * dt);
    } else if (moved > 1e-4) {
      const wanted = Math.atan2(this.position.x - previousX, this.position.z - previousZ);
      this.facing = turnTowards(this.facing, wanted, TURN_SPEED * dt);
    }

    this.phase = (this.phase + moved * this.cyclesPerMetre) % 1;

    const hopLift = this.updateHop(dt);
    const styleLift = this.pose(dt, elapsed, hopLift);

    this.root.position.set(
      this.position.x,
      this.position.y + hopLift + styleLift,
      this.position.z,
    );
    // Standing on the ground she is on. The bed pose below is deliberately not
    // routed through here: a bed is indoors, `faceOnGround` would be a no-op
    // there anyway, and that branch reads its own yaw back off `root.rotation`
    // — which only stays honest while nothing has leant it.
    faceOnGround(this.root, this.facing);
    if (this.lean > 1e-3) this.root.rotateX(this.lean);
    this.handle.update?.(dt, elapsed);

    // Arrived at its own bed? Asked of the body that was just drawn, never of
    // {@link target}, which has been the run-up spot since the first frame.
    // (Or at the spot it hops in from, for a bed it cannot walk up to: then
    // the climb in is a hop, over whatever stands between.)
    const approach = bed ? this.bedApproach(bed, _approach) : null;
    if (bed && approach && Math.hypot(this.position.x - approach.x, this.position.z - approach.z) <= BED_ARRIVE_RADIUS) {
      const hopping = body && this.hopSpot && approach.equals(this.hopSpot);
      const landX = bed.cushionX + this.sleepOffset.x;
      const landZ = bed.cushionZ + this.sleepOffset.z;
      const over = hopping ? this.hopOver(body, this.position.x, this.position.y, this.position.z, landX, landZ) : null;
      const reach = Math.hypot(landX - this.position.x, landZ - this.position.z);
      this.startClimb(Math.max(BED_CLIMB_SECONDS, reach / BED_HOP_SPEED), over ?? Number.NEGATIVE_INFINITY);
    } else if (bed && body?.enabled && !this.flying && !this.leaving) {
      this.considerHopIn(bed, body, dt);
    }
  }

  /**
   * **Never onto a scene's floor by a step it did not plan**: its strolls are
   * planned round it ({@link PetWander}), but sliding along another pet takes it
   * off its line. So a step from off the floor onto it is not taken, and it
   * picks somewhere else from there.
   */
  private keepOffFloor(body: CrowdBody): void {
    const { onStage } = this;
    if (!onStage || this.bed || this.table) return;
    const { feet } = body;
    const { radius } = body.shape;
    if (!onStage(feet.x, feet.z, radius) || onStage(this.position.x, this.position.z, radius)) return;
    body.stepBack(this.position);
    this.wander.settle(this.position, 0);
  }

  /** One frame's walk at `asked` metres a second through each of its {@link bends} in turn and on to {@link target}. */
  private walkRound(body: CrowdBody, asked: number, dt: number): void {
    let left = asked * dt;
    for (let i = 0; i <= this.bendCount && left > 1e-3; i += 1) {
      const x = i < this.bendCount ? this.bends[i * 2]! : this.target.x;
      const z = i < this.bendCount ? this.bends[i * 2 + 1]! : this.target.z;
      const dx = x - body.feet.x;
      const dz = z - body.feet.z;
      const far = Math.hypot(dx, dz);
      if (far < 0.02) continue;
      const step = Math.min(far, left);
      body.walk((dx / far) * asked, (dz / far) * asked, step / asked);
      left -= step;
    }
  }

  /**
   * **Stuck, or lost?** `asked` metres a second this frame, and `went` metres.
   *
   * Going about its own business it just gives that spot up. Following her,
   * it runs back to her: a walk that is getting nowhere is planned again from
   * where it stands. Jim, 21 Dec 2026: *"it just looks like it shrinks to
   * nothing for no reason, it'd be better if they just ran away or ran back to
   * her"*. **Only off her screen** does it go into her backpack and out again
   * at its place — the companion rule of most games, and the only way back
   * from a wedge her line never went through (check:tap-dash, 11 Dec 2026,
   * seed 9: a kitten between the ground and a railway bridge's underside,
   * asked 200 m/s and walking 0, left 52 m behind her).
   */
  private minds(dt: number, asked: number, went: number): void {
    const stuck = asked > STUCK_ASK && went < asked * dt * STUCK_SHARE;
    this.hugFor = stuck ? HUG_SECONDS : Math.max(0, this.hugFor - dt);
    if (!this.wander.inLine && !this.wander.coming && !this.bed && !this.table) {
      this.stuckFor = stuck ? this.stuckFor + dt : 0;
      if (this.stuckFor >= STUCK_SECONDS) {
        this.stuckFor = 0;
        this.wander.settle(this.position, 0.2);
      }
      return;
    }
    const away = this.followsLine ? this.position.distanceTo(this.linePlace) : 0;
    const far = away > LOST_METRES;
    this.outOfBedFor = far ? Math.max(0, this.outOfBedFor - dt) : 0;
    // Any nearer than it was, a little while on?
    let lost = false;
    if (!far) this.closingFor = 0;
    else {
      if (this.closingFor === 0) this.awayWas = away;
      this.closingFor += dt;
      if (this.closingFor > NOT_CLOSING_SECONDS) {
        lost = away > this.awayWas - 1 && this.outOfBedFor === 0;
        this.closingFor = 0;
      }
    }
    this.stuckFor = stuck ? this.stuckFor + dt : 0;
    if (!lost && this.stuckFor < STUCK_SECONDS) return;
    this.stuckFor = 0;
    if (this.unseen()) {
      this.closingFor = 0;
      this.waitForItsPlace();
    } else this.replan = true;
  }

  dispose(): void {
    this.disposed = true;
    this.worn?.remove();
    this.worn = null;
    this.body?.dispose();
    this.body = null;
    this.root.removeFromParent();
    // Explicitly, rather than trusting the sweep below: a handle with its own
    // `dispose` frees what *it* built, and the jet pack was added afterwards by
    // this class.
    if (this.chutePack) {
      this.chutePack.dispose();
      this.chutePack = null;
    }
    if (this.jetpack) {
      this.jetpack.root.removeFromParent();
      disposeTree(this.jetpack.root);
      WORN_PACKS.delete(this.jetpack.fire);
      this.jetpack = null;
    }
    if (this.handle.dispose) this.handle.dispose();
    else disposeTree(this.root);
  }

  // -------------------------------------------------------------- internals

  /**
   * One frame of a companion coming down the ginormous slide behind her (#468).
   *
   * **The one owner of this body's transform while it is on the chute**, and it
   * keeps {@link position} level with what is drawn throughout — so the bottom
   * of the ride is simply handing this body back to the follow spring from
   * where it actually is, rather than a teleport she would see as a jump.
   *
   * The legs are still. `setWalkPhase(_, 0)` is every stopped pet's own idle,
   * the same one a pet at its bowl uses: legs trotting on a slide would read as
   * running down it rather than sliding.
   *
   * **And it is lying down, because she is.** Jim, 1 September 2026: *"they
   * should ride behind them, lying down like the player"*. The angle is the
   * child's own `RIDE_RECLINE`, handed over in {@link SlideSeat.recline}, and
   * composed onto the chute's own turn at the seat ({@link SlideSeat.turn}, from
   * `SlideRide.frameAt`) about the body's own left-right axis — so the turn keeps
   * the body parallel with the falling floor and `recline` lays it back on that
   * floor. That is how `Building.advanceRide` turns her too: her ride group is
   * handed the chute's frame through `Player.setRideFrame`, and her model root
   * takes the recline. One frame, one angle, two kinds of body.
   */
  private updateOnSlide(dt: number, elapsed: number): void {
    this.updatePop(dt);

    this.facing = this.seat.facing;
    // The chute's own turn, then the recline about the body's own left-right
    // axis within it — the child's composition exactly (her ride group takes
    // the turn, her model root the recline).
    this.root.quaternion
      .copy(this.seat.turn)
      .multiply(this.recline.setFromAxisAngle(X_AXIS, this.seat.recline));

    // Lifted so its lowest point rests on the seat instead of sinking through
    // the trough — see {@link slideOffset}. The lift is measured in the
    // reclined body's own frame, so it is turned into the world by the seat's
    // yaw and pitch (and *not* by the recline, which the measurement already
    // carries) before it is added. Sat upright in a seat beside her, its own
    // origin is already its feet, and nothing is lifted.
    if (this.riding === 'seat' || this.byItsFeet) this.slideLift.set(0, 0, 0);
    else this.slideLift.copy(this.slideOffset).applyQuaternion(this.seat.turn);
    this.position.set(
      this.seat.x + this.slideLift.x,
      this.seat.y + this.slideLift.y,
      this.seat.z + this.slideLift.z,
    );
    this.root.position.copy(this.position);

    this.gait = 0;
    if (this.byItsFeet && this.trot > 0) this.creature?.setWalkPhase(elapsed * 3, this.trot);
    else this.creature?.setWalkPhase(elapsed * 0.9, 0);
    this.updateFace(dt);
    this.handle.update?.(dt, elapsed);
  }

  /**
   * One frame of a pet climbing into, and then sleeping in, its own bed.
   *
   * **The one owner of this body's transform while it is in bed.** No spring,
   * no trail, no second model: the climb eases the same body from the run-up
   * spot it walked to onto the cushion, and the sleeping pose holds it there.
   * {@link position} is kept level with what is drawn throughout, so waking is
   * simply handing this body back to the spring rather than a teleport.
   */
  private updateInBed(dt: number, elapsed: number, bed: PetBedSpot): void {
    this.updatePop(dt);

    const restX = bed.cushionX + this.sleepOffset.x;
    const restY = bed.cushionTop + this.sleepOffset.y;
    const restZ = bed.cushionZ + this.sleepOffset.z;

    if (this.phase_ === 'climbing') {
      this.climbTimer += dt;
      const t = clamp01(this.climbTimer / this.climbSeconds);
      // The same smoothstep the rest of the game eases a short move with, so a
      // pet getting into bed reads like everything else that arrives softly.
      const eased = t * t * (3 - 2 * t);
      const y = this.climbFrom.y + (restY - this.climbFrom.y) * eased;
      // A hop arcs up over the beds between: high over them through the middle
      // of the leap, down into its own at the end.
      const across = 2 * eased - 1;
      const lift = Math.max(0, this.climbOver - y) * (1 - across * across * across * across);
      this.position.set(
        this.climbFrom.x + (restX - this.climbFrom.x) * eased,
        y + lift,
        this.climbFrom.z + (restZ - this.climbFrom.z) * eased,
      );
      this.root.rotation.set(
        BED_POSE_X * eased,
        this.climbFromFacing + (BED_POSE_Y - this.climbFromFacing) * eased,
        0,
      );
      // Still trotting while it climbs — the stride every pet in the park has.
      this.creature?.setWalkPhase(elapsed * 9, 1);
      if (t >= 1) this.phase_ = 'asleep';
    } else {
      this.position.set(restX, restY, restZ);
      this.root.rotation.set(BED_POSE_X, BED_POSE_Y, 0);
      // Asleep: breathing, no stride — `setWalkPhase(phase, 0)` is the pets'
      // own idle, the same one every other still pet in the park uses.
      this.creature?.setWalkPhase(elapsed * 0.7, 0);
    }

    this.root.position.copy(this.position);
    this.facing = this.root.rotation.y;
    this.gait = 0;
    this.updateFace(dt);
    this.handle.update?.(dt, elapsed);
  }

  /**
   * Measures the offset from a cushion's centre that lands **this** model's
   * lowest point on the cushion and its plan footprint centred on the bed,
   * in the {@link BED_POSE_X}/{@link BED_POSE_Y} sleeping pose.
   *
   * Measured, never written down. The pose that shipped before this put every
   * pet's *feet* at the bed's centre and let the rest of it hang off the
   * pillow end — a bunny lay from z −0.10 to −1.57 on a bolster that stops at
   * −0.67, i.e. 0.90 m of rabbit over the edge, and the kitten, mouse and puff
   * all had their lowest point *below the floor*. That was Jim's *"clips out
   * of the bed and floats half hanging off the edge"* (23 Aug 2026), and no
   * single hand-picked drop could have fixed it for all four: the four pets'
   * own y terms differ by 0.29 m.
   *
   * Taken in the constructor because that is the one moment the model is at
   * full scale, unposed, and has no lazily-built jet pack in it to inflate the
   * box.
   *
   * The measurement itself is `petBedFit.ts`'s {@link sleepingBox}, shared with
   * the code that sizes the bed off exactly the same box — so a bed can never
   * be built for one pose while a companion lies down in another.
   */
  private measureSleepOffset(): void {
    const box = sleepingBox(this.root);
    if (box.isEmpty()) return;
    this.sleepOffset.set(
      -(box.min.x + box.max.x) / 2,
      -box.min.y,
      -(box.min.z + box.max.z) / 2,
    );
  }

  /**
   * The same measurement for the ginormous slide's reclining pose — see
   * {@link slideOffset} for why a companion needs lifting at all, and
   * `petBedFit.ts`'s {@link posedBox} for the one shared way of asking how big
   * a model is when it is turned like that.
   *
   * Taken here, beside {@link measureSleepOffset}, and for its reasons: this is
   * the one moment the model is built, at full scale, unposed, and without the
   * lazily-built jet pack that would otherwise inflate the box.
   *
   * `RIDE_RECLINE` and nothing else — no yaw, no pitch. The chute supplies
   * those every frame and {@link updateOnSlide} turns this offset by them; a
   * measurement that baked in one particular bend of the slide would be right
   * at one point on the ride and wrong everywhere else.
   */
  private measureSlideOffset(): void {
    const box = posedBox(this.root, RIDE_RECLINE, 0);
    if (box.isEmpty()) return;
    this.slideOffset.set(-(box.min.x + box.max.x) / 2, -box.min.y, 0);
  }

  /**
   * **This body's own box as it is drawn right now**: three world-space
   * half-axes, each along one side of the box and half its length (#803).
   *
   * The sides are the columns of the root's world matrix — the turn of the
   * chute, the recline, and any scale (a pop-in still growing, a parent's) all
   * in it — times the size measured when the model was built. So the answer is
   * the animal as the camera sees it this frame, not a description of it that
   * has to be kept in step: read `updateWorldMatrix` first, as
   * `Parade.nearestRiderBody` does.
   */
  bodyHalfAxes(out: readonly [Vector3, Vector3, Vector3]): void {
    const e = this.root.matrixWorld.elements;
    out[0].set(e[0] ?? 0, e[1] ?? 0, e[2] ?? 0).multiplyScalar(this.ownHalfSize.x);
    out[1].set(e[4] ?? 0, e[5] ?? 0, e[6] ?? 0).multiplyScalar(this.ownHalfSize.y);
    out[2].set(e[8] ?? 0, e[9] ?? 0, e[10] ?? 0).multiplyScalar(this.ownHalfSize.z);
  }

  /**
   * Builds this one's jet pack and straps it to its back.
   *
   * Mounted on `body` where there is one, so it rides the bob and the squash
   * with the rest of the creature rather than floating steadily behind a
   * bouncing bunny. Placed and sized from the model's own measured `height`, so
   * a mouse, a teddy and a squishy star each get one that fits without a table
   * of per-asset offsets that a new toy would not be in.
   */
  private buildJetpack(): JetpackHandle {
    const height = this.handle.height;
    const pack = createJetpack(clamp(height / KID_HEIGHT, MIN_JETPACK_SCALE, 1));
    // Mid-back, and proud of it: the same fractions of a body the player's own
    // anchor sits at (0.56 / 2.12 up, 0.32 / 2.12 back — see `art/models/kid.ts`).
    pack.root.position.set(0, height * 0.26, -height * 0.15);
    (this.creature?.body ?? this.root).add(pack.root);
    WORN_PACKS.add(pack.fire);
    return pack;
  }

  /** Squash-and-stretch pop on arrival, and the reverse on the way out. */
  private updatePop(dt: number): void {
    const target = this.leaving || this.waitingForRoom ? 0 : 1;
    const step = dt / POP_SECONDS;
    // Towards it and no further: with no "there already", a full-sized pet shrank a step
    // and grew it back on alternate frames, for ever (Jim, 29 Dec 2026: RiPika "is vibrating").
    if (this.pop !== target) this.pop = target > this.pop ? Math.min(1, this.pop + step) : Math.max(0, this.pop - step);
    // Overshoot in the middle, settle at the end — the same bounce the buttons
    // and the carried item use, so the whole game pops the same way.
    const eased = 1 + Math.sin(this.pop * Math.PI) * 0.3;
    this.root.scale.setScalar(Math.max(0.001, this.pop * eased));
    // **The one and only writer of this member's visibility, ever.** It reads
    // one number, which moves at most one step a frame, so this body cannot
    // flicker: there is no second system with an opinion about whether a pet
    // is on screen (Jim, 23 Aug 2026, on the version that had one: the pet
    // *"phases in and out of existence on alternating frames"*).
    this.root.visible = this.pop > 0.002;
  }

  /** Returns the current hop height in metres, and advances the hop clock. */
  private updateHop(dt: number): number {
    if (this.hopTimer < 0) return 0;
    this.hopTimer += dt;
    if (this.hopTimer < this.hopDelay) return 0;

    const t = (this.hopTimer - this.hopDelay) / HOP_SECONDS;
    if (t >= 1) {
      this.hopTimer = -1;
      return 0;
    }
    return Math.sin(t * Math.PI) * this.hopHeight;
  }

  /** Poses the model for this frame and returns any extra height it wants. */
  private pose(dt: number, elapsed: number, hopLift: number): number {
    let lift = 0;

    switch (this.style) {
      case 'walker': {
        const creature = this.creature!;
        creature.setWalkPhase(this.phase, this.gait);
        // Airborne: legs tucked and arms up, over the top of the walk cycle.
        // Flying counts — a jet pack is the longest hop there is, and the pose
        // that reads as "off the ground" is the same one either way.
        if ((hopLift > 0.01 || this.flying) && creature.limbs) {
          creature.limbs.leftArm.rotation.x = -1.5;
          creature.limbs.rightArm.rotation.x = -1.5;
          creature.limbs.leftLeg.rotation.x = 0.5;
          creature.limbs.rightLeg.rotation.x = 0.35;
        }
        // A little look up at the player when idling right behind her — unless
        // it has its nose in a bowl at the pets' table (#449), where the head
        // is the whole of the read. `this.eating` is only ever true after it
        // has actually arrived, so a pet still trotting across the hall looks
        // where it is going and dips its head on the last stride.
        creature.head.rotation.x = this.eating
          ? this.table?.browse
            ? BROWSE_HEAD_LIFT + Math.sin(elapsed * 2.6) * BROWSE_NOD
            : TABLE_HEAD_DIP + chewNod(elapsed)
          : // Stopped to look at something of its own: nose down in a flower, up at a tree or at her.
            this.wander.looking && !this.wander.inLine && this.gait < 0.3
            ? lookPitch(this.wander.looking.kind, elapsed)
            : -0.1 * (1 - this.gait) + Math.sin(elapsed * 2.1) * 0.03;
        break;
      }
      case 'hopper': {
        // No legs, so it bounces: two hops a stride, plus a happy little tilt.
        lift = Math.abs(Math.sin(this.phase * TAU)) * 0.16 * this.gait;
        this.root.rotation.z = Math.sin(this.phase * TAU) * 0.16 * this.gait;
        break;
      }
    }

    this.updateFace(dt);
    return lift;
  }

  private updateFace(dt: number): void {
    if (!this.expressive) return;

    if (this.joyRemaining > 0) this.joyRemaining -= dt;
    else {
      this.joyCountdown -= dt;
      if (this.joyCountdown <= 0) this.rejoice();
    }

    // Faces are canvas textures: `setExpression` re-uploads one. Only ever call
    // it on a transition, never per frame. See ARCHITECTURE.md.
    //
    // Asleep in its own bed beats every other mood: a blink *is* shut eyes, so
    // holding it is the whole of "this pet is asleep" — the same one mechanism
    // `Player.sleeping` uses for the child in the bed next to it, rather than a
    // second eye-closing idea.
    const wanted: Expression =
      this.bedPhase === 'asleep' ? 'blink' : this.riding === 'seat' && this.seatMood ? this.seatMood : this.joyRemaining > 0 ? 'happy' : 'neutral';
    if (wanted === this.expression) return;
    this.expression = wanted;
    this.expressive.setExpression(wanted);
  }
}

// ------------------------------------------------------------------ helpers

/** How its head is held to look at a thing of this kind, radians: down is positive. */
function lookPitch(kind: Interest['kind'], elapsed: number): number {
  if (kind === 'flower' || kind === 'water') return SNIFF_DIP + Math.sin(elapsed * 7.3) * 0.06;
  if (kind === 'tree' || kind === 'amusement') return GAZE_UP + Math.sin(elapsed * 1.3) * 0.08;
  if (kind === 'her') return GAZE_UP * 0.7 + Math.sin(elapsed * 2.1) * 0.04;
  return Math.sin(elapsed * 2.4) * 0.09;
}

function hasExpression(handle: AssetHandle): handle is AssetHandle & Expressive {
  return typeof (handle as Partial<Expressive>).setExpression === 'function';
}

/**
 * A critically-damped spring, on one axis, that cannot explode.
 *
 * The usual `damp()` helper is an exponential ease with no velocity, which makes
 * a follower stop dead the instant the thing it follows does. This carries
 * momentum, so the line settles with a tiny lean rather than a freeze — and the
 * rational approximation of `exp` keeps it stable at any frame time, which
 * matters on a phone that has just dropped to 20 fps.
 */
const _wanted = /* @__PURE__ */ new Vector3();

function smoothDamp(
  position: Vector3,
  velocity: Vector3,
  target: Vector3,
  smoothTime: number,
  dt: number,
  axis: 'x' | 'z',
): void {
  if (dt <= 0) return;
  const omega = 2 / smoothTime;
  const x = omega * dt;
  const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = position[axis] - target[axis];
  const temp = (velocity[axis] + omega * change) * dt;
  velocity[axis] = (velocity[axis] - omega * temp) * decay;
  position[axis] = target[axis] + (change + temp) * decay;
}
