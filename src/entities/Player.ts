import { Group, Matrix4, Quaternion, Vector3, type BufferAttribute, type Mesh } from 'three';
import {
  CAMERA_YAW_DEGREES,
  PLAYER_ACCELERATION,
  PLAYER_BOB_CYCLES_PER_METRE,
  PLAYER_BOB_HEIGHT,
  BUILDING_STEP_UP,
  FALL_THRESHOLD,
  GRAVITY,
  JUMP_SPEED,
  PLAYER_DECELERATION,
  PLAYER_HEIGHT_DAMP_HALF_LIFE,
  PLAYER_MAX_SPEED,
  PLAYER_RADIUS,
  PLAYER_SPRINT_MULTIPLIER,
  PLAYER_TURN_SPEED,
} from '../core/constants';
import { clamp01, damp, DEG, lerp, smoothstep, TAU, turnTowards } from '../core/mathUtils';
// The pose itself, for `animate` to apply. A `export … from` re-export does not
// create a local binding, so this file imports what it uses like anybody else.
import { applyRidePose, type RidePosture } from './ridePose';
import { DASH_CADENCE_SPEED } from './tapDash';
import { createFramePath, type FramePath } from './framePath';
import type { FrameContext, GameSystem } from '../core/types';
import type { IsoCamera } from '../core/IsoCamera';
import type { CollisionWorld } from '../world/Collision';
import { altitudeAt, terrainHeight } from '../world/terrain';
import { carryReference } from '../world/building/surfaces';
import { STEP_DOWN_ASKED, WEDGE_DEPTH, crackFloor, dropWedges, liftOutOfSqueeze, nearestFit, riseUnder, solidStepCeiling, standingHeight, stepLookahead, teleportHeight, walkingOntoStep, wedgeDepth } from '../world/standing';
import { faceOnGround, upFor } from '../world/up';
import { aheadOf, altitudeAbove, chartStep, fallStoppedAt, flightSideways, landsOn, radialTravel, realStep, riseInColumn } from './movement/gravity';
import { CharacterModel } from './CharacterModel';
import { createGlasses } from '../art/models/glasses';
import { KID_HEIGHT } from '../art/models/kidHeight';
import { createFaceLife, type FaceLife } from '../art/style/faceLife';
import { poseRailRaceRider, type RiderPose } from '../world/railRace/duckPose';
import { createRainbowRings, type RainbowRings } from '../art/effects/rainbowRing';
import { createDustPuffs, type DustPuffs } from '../art/effects/dustPuff';
import { disposeTree } from '../art/style/materials';
import { NameLabel } from '../ui/NameLabel';
import { CharacterBody } from '../physics/CharacterBody';
import { physicsPlayerRequested } from '../physics/flag';
import { discoverSecret, gameStore, type PlayerState } from '../state';
import { BARE_SPACE, SEARCH_REACH, putDownSpot, type PutDown, type PutDownSpace, type RideExit } from '../world/dismount';
import type { WornHat } from './WornHat';
import type { WornJetpack } from './WornJetpack';

/**
 * How fast counts as *running*, in metres per second.
 *
 * GAME_DESIGN.md: *"only while running, not walking, so running feels
 * different rather than just faster"* — so this is the line between the two,
 * and it is a speed rather than `input.isDown('sprint')` on purpose. Holding
 * sprint while wading through the fountain (which sets `speedMultiplier` to
 * ~0.6) is not running, and neither is the first moment of a sprint before
 * `PLAYER_ACCELERATION` has got her anywhere. What kicks up dust is going
 * fast, which is also the only version of the rule a child can see.
 *
 * Sits between a flat-out walk (`PLAYER_MAX_SPEED`, 7.4) and a flat-out
 * sprint (× `PLAYER_SPRINT_MULTIPLIER`, 11.1), nearer the walk so the dust
 * starts early in the sprint rather than only at the very top of it.
 *
 * Private, and read in exactly one place: {@link Player.isRunning}. The dust,
 * `secret.dust` and the library owl's shush all ask that getter, so "running"
 * means one thing everywhere it is asked.
 */
const DUST_SPEED = PLAYER_MAX_SPEED * 1.12;

/**
 * How much of the stride cycle one puff of dust covers.
 *
 * A quarter of it — so **two puffs per foot**, one as it lands and one part
 * way through it carrying her weight. It was half a cycle (one puff per foot)
 * and the family wanted about twice as much dust; doing it by shortening this
 * rather than by making the puffs bigger or longer-lived keeps every puff the
 * size and life it already had, which is what was asked for.
 *
 * Which side a puff comes off is still decided per *foot* rather than per
 * puff — see {@link Player.spawnRunningDust} — or the two trails would zip
 * back and forth across each other instead of being two lines.
 */
const DUST_STRIDE = Math.PI / 2;

/** How far behind her heels a puff is dropped, in metres. */
const DUST_TRAIL = 0.3;
/** And how far to the side, so the two feet leave two lines of dust. */
const DUST_STANCE = 0.14;

/**
 * Tuned so the jump clears the low garden walls but not the tall ones (design
 * feedback #10 — "jump over walls").
 *
 * `JUMP_SPEED` gives an algebraic apex of `JUMP_SPEED² / (2·GRAVITY)` ≈ 1.28 m.
 * **That is not how tall a wall it gets you over**, and the arithmetic that
 * used to be written here (apex + `JUMP_CLEARANCE_GRACE` = 1.43 m, "comfortably
 * over every wall ≤ 1.4 m") was wrong in three separate ways at once — see
 * `Collision.ts`'s `MAX_AUTO_HOP_HEIGHT`, which carries the measured answer
 * (1.00 m, against a measured limit of 1.07–1.10 m) and the reasons. Buildings
 * and tree trunks stay `Infinity` (unjumpable) — see `Collision.ts`.
 */

/**
 * The height a jump actually reaches, in metres — the ≈1.28 m the doc above
 * derives `JUMP_SPEED` from. Shared with the auto-hop check below so "would
 * an automatic hop clear this?" asks the exact same question the manual jump
 * already answers, rather than a second, independently-tuned number that
 * could quietly drift out of step with it.
 *
 * Exported for the same reason, one consumer further out: `world/NavGrid.ts`
 * leaves a wall this clears out of the walkable map altogether, so that
 * tap-to-move hops a low garden wall instead of routing the long way round it.
 * All three questions are answered by `Collision.ts`'s `autoHopClears` from
 * this one number.
 */
export const JUMP_APEX_HEIGHT = (JUMP_SPEED * JUMP_SPEED) / (2 * GRAVITY);

/**
 * **Her body, as the put-down rule measures it** — `world/dismount.ts`'s
 * `putDownSpot`: her radius, the hop she makes without being asked, how tall
 * she is (a solid is in her way from its base to its top, as `resolve` asks
 * with `KID_HEIGHT`), and that she stands on solids — her lattice, and so the
 * rule's windows of it, takes a solid within a step for floor
 * (`playerLattice.ts`, which builds from these same numbers). One object, so
 * `endRide`, `teleportTo`, `check:exits` and the procgen invariants all ask the
 * rule about the same child.
 */
export const PLAYER_PUT_DOWN = {
  radius: PLAYER_RADIUS,
  hopApex: JUMP_APEX_HEIGHT,
  height: KID_HEIGHT,
  standsOnSolids: true,
} as const;

/**
 * The ride pose now lives in `./ridePose.ts`, and everything it used to export
 * from here is re-exported below so that no importer had to move.
 *
 * It left because the cat bus needs it and **cannot import this file**: this one
 * reaches `world/terrain`, which reaches `PARK_BOUNDARY`, and the ride's whole
 * job is to be on screen before the park has been solved. See that file's
 * header. `Player` is still the only thing that *drives* the pose; it is simply
 * no longer the only thing allowed to know what one is.
 */
export {
  applyRidePose,
  CLIMB_WAVE_ARM_X,
  CLIMB_WAVE_ARM_Z,
  CLIMB_WAVE_HEAD_PITCH,
  CLIMB_WAVE_LEAN,
  CLIMB_WAVE_LEAN_RATE,
  RIDE_RECLINE,
  WAVE_WAGGLE,
  type RidePoseTarget,
  type RidePosture,
} from './ridePose';

/**
 * How far ahead — in the direction actually being walked — the auto-hop
 * feature (design feedback #30e) looks for a wall it could jump. Small: this
 * only needs to fire a moment before contact, not give a long run-up, and a
 * bigger number would hop over things well before they were ever really in
 * the way.
 */
const AUTO_HOP_LOOKAHEAD = 0.5;

/**
 * **A wedge lets go of her.** How deep inside something solid she may stay,
 * metres, and for how long, seconds, before she is put down somewhere she
 * fits — see the wedge section of {@link Player.update}.
 *
 * `resolve` ends in exact contact, so overlap that is still this deep half a
 * second later is not ordinary contact. Mostly it is a wedge: a gap narrower
 * than she is, between things too tall to step over, that a hop dropped her
 * into — and no walk gets her out of one.
 *
 * It can also be the tail of a deep escort. An escort walks her out at
 * `Collision.ts`'s `MAX_DEPENETRATION_SPEED`, 3 m/s, so an overlap of more than
 * about 1.5 m takes longer than this — the tortoise's bay or the library owl's
 * capsule is added at runtime, and if she is standing where it lands, that is
 * the depth she starts at. Then the rescue cuts the escort short and puts her
 * down clear at once, which is where the escort was taking her anyway.
 */
const WEDGE_SECONDS = 0.5;

/**
 * **A hover is a wedge too** — airborne this long in all, never further than
 * {@link HOVER_SPAN} from where it began, and she is put down through the one
 * rule, as a wedge is. Dropped into the gap between two of the train's cars
 * (0.42 m, against her 1.24 m), the squeeze lift set her on one car's top and
 * the resolver pushed her back off it into the gap, for ever: 0.13 m up and
 * down and 0.45 m to and fro, airborne on eight frames in nine — so the wedge
 * rescue, which waits for her feet, never asked. A jump is airborne 0.78 s and
 * rises 1.28 m; a fall leaves the span at once; flying under the jet pack is
 * left alone.
 *
 * And only while something solid is pushing her about ({@link HOVER_PUSHED}):
 * jumping under a station's canopy, each jump capped at a few centimetres,
 * she is in the air most of every second and never leaves the span — and
 * each landing is shorter than {@link HOVER_LANDED_SECONDS} — so the rescue
 * fired on a child hopping on the spot, zeroed her jump and set her down
 * (PR #722's review). Between two cars the resolver corrects her on nearly
 * every frame of it; hopping under a roof, on none.
 */
const HOVER_SECONDS = 1;
/**
 * **A hover is one she is pushed about in**: the resolver corrected her on at
 * least this share of its airborne time (`resolveMovement`'s `corrected`).
 */
const HOVER_PUSHED = 0.5;
/** How far, metres, up, down or across, a hover may wander and still be one. */
const HOVER_SPAN = 0.5;
/** On her feet this long at a stretch, she has landed: the hover is over. */
const HOVER_LANDED_SECONDS = 0.25;
/**
 * **The longest a wedge waits before it tries again, seconds.** When the rule
 * finds nowhere within reach to put her, it says so and leaves her where she
 * is; asking again every half second would say so twice a second, each time
 * after a full search. So each failure doubles the wait, up to this, and
 * being free of the wedge resets it.
 */
const WEDGE_RETRY_MAX_SECONDS = 8;

/**
 * ---------------------------------------------------------------------------
 * THE JET PACK
 * ---------------------------------------------------------------------------
 * Eleri's own ask, in her words: *"Button to use it next to the jump button and
 * then you fly and control where you fly instead of walking."* It started as a
 * second button beside jump; Jim's follow-up request moved it onto jump itself
 * — one control to learn instead of two, and nothing to press "blind".
 *
 * **One button, one rule, no explaining.** Tap jump and she hops, exactly as
 * she always could, pack or no pack. Hold it — past {@link JETPACK_HOLD_THRESHOLD},
 * so a normal tap can never be mistaken for one — and, with a pack on her back
 * and room to use it, the hop turns into a climb. Let go and gravity takes over
 * immediately: there is no separate "come down" input, because there is nothing
 * to press to make gravity happen. Touch the ground and she is walking again.
 *
 * ### Why a hold threshold instead of reading the button instantly
 *
 * `jump` alone can't tell a tap from the first frame of a hold — both look
 * identical the instant the button goes down. So every press starts as an
 * ordinary hop, and only once it is still held {@link JETPACK_HOLD_THRESHOLD}
 * later does the arc she is already rising through turn into a climb, smoothly
 * — see {@link update}. Short enough that holding reads as instant, long enough
 * that even an eager stab at the button never accidentally ignites the pack.
 *
 * ### It obeys the CONTROL RULE, which is what most of this is about
 *
 * Steering in the air is the *same code* as steering on the ground: the
 * camera's ground basis from `core/screenBasis.ts`, straight out of
 * `this.moveDirection` above, with no branch for flight at all. Press left and
 * she goes left, in the air exactly as on foot. **Nothing rotates to turn**, and
 * her facing is written from the direction she ended up travelling — decoration,
 * never an input.
 *
 * ### And nobody can get stuck (the EXIT RULE's spirit)
 *
 * - Letting go always falls her towards whatever is under her feet *right
 *   now*, sampled through the same {@link Player.groundAt} the walk uses — so
 *   she lands on the deck, the stair tread or the grass, whichever is really
 *   there.
 * - Collision keeps running while she flies, with `clearance` set to her height
 *   above the local ground. That is the existing wall-clearing machinery, not a
 *   new one: fly high and a low wall stops pushing back, fly low and it pushes
 *   exactly as it always did, and a tree trunk or a building (`topHeight:
 *   Infinity`) never stops pushing at any height. **So the spot she comes down
 *   on is always a spot she was allowed to be**, and she cannot land inside
 *   anything.
 * - The collision world's own circular soft boundary applies unchanged, so she
 *   cannot fly out of the park, and {@link Player.flyCeiling} stops her leaving
 *   the top of it.
 * - Taking the pack off mid-air does not drop her: it takes the *thrust* away,
 *   and — same as letting go of the button — she finishes the descent under
 *   gravity instead.
 */
const FLY_RISE_SPEED = 4.4;

/** How briskly the climb gets up to speed. Snappy, not instant. */
const FLY_VERTICAL_ACCELERATION = 24;

/**
 * How long `jump` must stay down, past the frame it was pressed, before it
 * reads as "hold to fly" rather than a tap.
 *
 * A normal hop off this button already takes the better part of a second
 * (see `JUMP_APEX_HEIGHT`'s own comment) so there is no risk of this making a
 * deliberate hold feel late — it just needs to comfortably outlast the
 * fastest tap a six-year-old's thumb can manage, which is well under a tenth
 * of a second.
 */
const JETPACK_HOLD_THRESHOLD = 0.16;

/**
 * How high above the ground under her feet she may fly, out in the park.
 *
 * High enough to look down on the whole thing — the castle's lower storeys, the
 * tops of the trees — and low enough that coming home is never a chore.
 */
export const PARK_FLY_CEILING = 12;

/**
 * And how high indoors — which is also how "you cannot fly in here" is said.
 *
 * A castle floor is `BUILDING_FLOOR_HEIGHT` (3.6 m) below the one above it and
 * there is **no ceiling collider up there**: nothing would stop her going
 * through the slab, and a child inside the deck above has nothing to land on
 * that she chose. She is `KID_HEIGHT` (2.12 m) tall and `position` is her feet,
 * so this leaves the better part of a third of a metre of headroom.
 *
 * It does two jobs, and that is deliberate rather than a coincidence worth
 * separating into two fields:
 *
 * 1. It is the **sentinel** {@link Player.canFlyHere} compares against, so the
 *    castle refuses a take-off outright and holding jump indoors is just a
 *    hop, nothing more. The jet pack is an outdoors thing, everywhere,
 *    consistently — rather than a full flight in the park and a puzzling
 *    one-metre hover indoors that nothing tells you is even possible.
 * 2. It stays the **backstop** for a flight already in the air if the space
 *    under her ever changes, which is what it was written for.
 *
 * `world/building/Building.ts` is what writes it — see `Player.flyCeiling`.
 */


export const INDOOR_FLY_CEILING = 1.2;

/** Metres of soft approach to the ceiling, so it eases rather than clunks. */
const FLY_CEILING_EASE = 2.5;

/** Thrust shown on the pack while falling with the button released — a pilot
 * light, not a climb. */
const FLY_IDLE_THRUST = 0.3;

/**
 * How far below her feet her body looks for the ground while she is in the
 * air, metres: her height over it, for the jet pack's ceiling and the
 * parade. Further down than that she is simply very high.
 */
const LOOK_DOWN = 60;

/**
 * How far below the spot she is let go at a put-down looks for the floor,
 * metres, beyond a step: a ride may let her go above it (the slide's
 * delivery into the balls) and gravity closes the gap.
 */
const PUT_DOWN_DROP = 4;
/** A put-down this close to the spot asked, across the ground, is that spot: rounding, metres. */
const PUT_DOWN_SAME_SPOT = 0.001;
const _putDownUp = /* @__PURE__ */ new Vector3();


/**
 * The beats of the flower-picking flourish, in seconds from the pick — see
 * {@link Player.pickFlower}.
 *
 * The family asked for *bend, pick, smell*, and the whole thing is over in a
 * little over a second on purpose. A six-year-old picks a great many flowers;
 * at three seconds the third one would already be a thing she was waiting
 * through. She is never stopped from walking during it in any case — the pose
 * simply gives way (see {@link Player.applyFlowerPick}) — so this is how long
 * the flourish lasts when she chooses to stand and watch it.
 */
const PICK_BEND_IN = 0.24;
const PICK_PLUCK = 0.28;
const PICK_PLUCK_END = 0.42;
const PICK_RISE_END = 0.66;
const PICK_SNIFF_IN = 0.7;
const PICK_SECONDS = 1.1;

/**
 * Above this fraction of top speed the flourish is gone entirely.
 *
 * Not a hard cancel at the first twitch of the stick: a tap-to-walk pick
 * arrives with the character still decelerating (`gait` is damped), so a
 * zero-tolerance rule would throw the flourish away on the very frame it
 * started, every single time a flower was tapped rather than walked up to.
 * Below this the pose fades in as she settles; above it, she is walking away
 * and it fades out over a couple of frames.
 */
const PICK_WALK_AWAY = 0.38;

/**
 * Answers "how high is the ground at this point?" for a character standing at
 * height `y`.
 *
 * The default is `terrainHeight`, but the building installs its own so that
 * decks, stairs, escalators and lifts all become walkable
 * without the player knowing anything about them. Passing the walker's current
 * height is what lets the same point mean "deck three" or "the grass" depending
 * on where they came from.
 */
export type GroundSampler = (x: number, z: number, y: number) => number;


/** One point of her underside, in her own ride frame — see {@link Player.restingUnderside}. */
export interface RestPoint {
  readonly across: number;
  readonly up: number;
  readonly along: number;
}

/**
 * How wide a strip of her one underside point stands for, across her, in
 * metres. Finer than along her, because the trough's floor is not: it is flat
 * for 0.66 m either side of the middle and then climbs 0.27 m in the next 0.29,
 * so a hair crown out at 0.8 m and an elbow at 0.36 m touch the slide in very
 * different places and one point cannot speak for both. A first cut in three
 * bands lost exactly that crown, 4 cm through the floor on 215 frames.
 */
const REST_BAND = 0.1;

/**
 * Points of her that sit this far or more above the floor, in metres, on the
 * straight chute they are solved against, cannot touch it on any bend a child
 * can ride — the bends move a point by centimetres — so they are dropped
 * rather than walked every frame. Her feet, for one.
 */
const REST_REACH = 0.1;

/** Scratch for {@link Player.restingUnderside}, so boarding allocates nothing per vertex. */
const _restInverse = /* @__PURE__ */ new Matrix4();
const _restMatrix = /* @__PURE__ */ new Matrix4();
const _restVertex = /* @__PURE__ */ new Vector3();

/**
 * **Whatever has her while she rides — and how to give her back.**
 *
 * Required by {@link Player.beginRide}, for the reason {@link RideExit} is
 * required by {@link Player.endRide}: a ride that can take a child must be able
 * to say how she gets off, and say it to anybody who asks, not only to its own
 * finish line. The "Next day" button asks — from a ride, a seat, a nap, a
 * cinematic — and so does `check:exits`, which enters and leaves every one.
 */
export interface RideHolder {
  /** What has her, in a few words, for a failure message: "the train", "a breakfast chair". */
  readonly holding: string;
  /**
   * Give her back **now**, through this ride's own way off: the same exit it
   * would have used, its own state cleared, `Player.endRide` called. Must leave
   * her not riding; {@link Player.letGo} says so loudly if it does not.
   */
  letGo(): void;
  /**
   * **How her companion rides with her** — see {@link CompanionRide}. Every
   * holder says, so the compiler asks it of every one: a seat that forgot to
   * say `'not a ride'` once stowed her whole line in her backpack with every
   * check green (PR #722's review), because the default was the backpack.
   */
  readonly companion: CompanionRide;
}

/**
 * **One of her line rides with her, and the rest hop into her backpack** — Jim,
 * 19 Oct 2026: *"all the pets except one jump into her backpack on getting on
 * any ride, then one rides on the seat alongside the player"*.
 *
 * The rule has one owner: the boarding choke point. {@link Player.beginRide}
 * tells whoever watches her rides ({@link Player.watchRides}) — the parade —
 * and the parade does the rest: the one at the front of her line is her
 * companion, everyone else goes into her backpack the way a stowed toy does,
 * and when {@link Player.endRide} puts her down they all come back out behind
 * her. A ride says only where its seat beside her is:
 *
 * - **`beside`** — the parade puts her companion in this seat every frame she
 *   rides. Answering `false` for a frame hands the companion back to the line
 *   for that frame (the cat bus's walk in through the gate, say).
 * - **`'carried by the ride'`** — the ride moves her companion itself: the
 *   ginormous slide's chute, behind her (`Parade.ridePetsDownSlide`, #468).
 * - **`'drawn by the ride'`** — the ride draws her companion in a seat of its
 *   own, in its own pass: the ferris gondola's pet chair, whose car is painted
 *   over the finished frame. Her whole line goes into the backpack.
 * - **`'in her backpack'`** — no room beside her: she fills the tub, or every
 *   seat is somebody's. Her companion rides in her backpack with the rest.
 * - **`'not a ride'`** — a chair, a nap, a view, a climb: nothing carries her
 *   anywhere, and each of those places already looks after her companions
 *   (their beds, their table). Her line stays out exactly as before.
 *
 * Nothing aboard ever blocks the ride: a companion in a seat, or in her
 * backpack, is not standing anywhere ({@link Parade.standing}).
 */
export type CompanionRide =
  | { readonly beside: (seat: CompanionSeat) => boolean }
  | 'carried by the ride'
  | 'drawn by the ride'
  | 'in her backpack'
  | 'not a ride';

/**
 * Where her companion sits beside her **this frame** — written in place by
 * the ride's {@link CompanionRide} `beside`, every frame, world metres. Its
 * feet go on `(x, y, z)`; `turn` is the seat's whole frame (the vehicle's own,
 * as {@link Player.setRideFrame} takes hers), its forward the way it faces.
 */
export interface CompanionSeat {
  x: number;
  y: number;
  z: number;
  /** Yaw, radians, as `Player.facing` — the rest of the game's word for its heading. */
  facing: number;
  readonly turn: Quaternion;
}

/**
 * **A companion's place `back` metres behind her, standing as she stands** —
 * for a ride whose room is behind her rather than beside her (a lift car she
 * stands in the mouth of, facing out): her own feet, moved back along her own
 * frame, facing the way she faces. Fills `seat` and answers `true`.
 */
export function companionBehind(player: Player, back: number, seat: CompanionSeat): boolean {
  _behind.set(0, 0, -back).applyQuaternion(player.group.quaternion);
  seat.x = player.position.x + _behind.x;
  seat.y = player.position.y + _behind.y;
  seat.z = player.position.z + _behind.z;
  seat.facing = player.facing;
  seat.turn.copy(player.group.quaternion);
  return true;
}
const _behind = /* @__PURE__ */ new Vector3();

export type { RideExit } from '../world/dismount';

/**
 * The player character: movement, collision, and the walk animation.
 *
 * Movement is camera-relative — pushing the stick "up" always walks up the
 * screen, whichever of the four isometric views is active — and velocity is
 * accelerated towards the target rather than snapped, so starting and stopping
 * has a bit of weight to it.
 *
 * The walk cycle is driven by *distance travelled*, not by time. That is what
 * stops the legs skating: at half speed the character takes half as many steps
 * over the same ground, exactly as it should.
 */
export class Player implements GameSystem {
  readonly name = 'player';
  readonly group = new Group();
  /**
   * Not `readonly` — see {@link replaceModel}, the HUD's "Look" pill's whole
   * reason for existing: changing your look used to mean reloading the page
   * and rebuilding the entire park from scratch, because there was no way to
   * hand this a new one in place.
   */
  model: CharacterModel;
  readonly label: NameLabel;

  /**
   * The rainbow that flicks out from under her feet on every hop.
   *
   * Deliberately **not** a child of `this.group`: the ring is left behind in the
   * world where the jump happened, so parenting it to the character would drag
   * it along and spin it. It attaches itself to whatever the player was added
   * to, the first time it is needed — which keeps the wiring inside this class
   * instead of spreading a new field through Game and World.
   */
  readonly hopRings: RainbowRings = createRainbowRings();

  /**
   * Puffs of dust off her heels while she runs. Parented to the world beside
   * `hopRings`, and for the same reason: a puff belongs to the patch of ground
   * it was kicked off, not to the girl who is already several metres past it.
   */
  readonly dust: DustPuffs = createDustPuffs();

  /** Feet position in world space. */
  readonly position = new Vector3();
  readonly velocity = new Vector3();

  /**
   * **The height the ground sampler is asked from — the surface she is
   * actually standing on, not the height she is drawn at.**
   *
   * `position.y` is *damped* towards the ground (see the damp at the end of
   * `update`) so walking over the gentle hills is not jittery. That damping is
   * presentation: it is a smoothed picture of where her feet are. It used to
   * also be the height handed to `WalkSurfaces.sample`, and that conflation
   * was half of #358 — climbing steadily the damp never catches up, so the
   * "no more than one `BUILDING_STEP_UP` above you" rule was measured from a
   * height that lagged 0.309x the climb behind her, and a third of her
   * step-up allowance was spent on the lag before the slope got any.
   *
   * Keeping the physics query height separate costs one number and removes
   * the lag from the budget entirely: the surface she stood on last frame is
   * a fact, and it is the honest thing to ask "can she reach the next bit of
   * ground from here?" about. The damp is untouched and still does its only
   * real job, which is that she is *drawn* smoothly.
   */
  private groundHeight = 0;

  /**
   * Where the ground is. Left `null` the character walks on the terrain; the
   * building swaps in its own so the decks, stairs and lift are solid.
   */
  groundSampler: GroundSampler | null = null;

  /**
   * The system that draws whatever hat is currently worn — left `null` until
   * `Game` wires it up (it is built just after `Player`, from
   * `this.model.hatAnchor`; see `Game.ts`). Read only to size the name label
   * so it clears the hat instead of sitting at a fixed bare-head height.
   */
  wornHat: WornHat | null = null;

  /**
   * The system that draws the jet pack, if one is on her back — left `null`
   * until `Game` wires it up, exactly like {@link wornHat}. Read for two
   * things: whether she may take off at all, and where to send the thrust so
   * the painted flames light while she climbs.
   */
  wornJetpack: WornJetpack | null = null;

  /**
   * How high above the ground under her feet she may fly, in metres.
   *
   * {@link speedMultiplier}'s sibling, and written by the same sort of caller:
   * whichever system currently owns the ground underfoot. `Building` drops it
   * to a hover indoors, because a castle floor is 3.6 m from the one above it
   * and there is no ceiling collider up there to stop her — a child who flew
   * through a slab would be inside the deck above with nothing to land on that
   * she chose. Out in the park it stays at {@link PARK_FLY_CEILING}.
   *
   * One frame stale by construction, the same tolerance `hopClearance` and
   * `speedMultiplier` already document.
   */
  flyCeiling = PARK_FLY_CEILING;

  private readonly desiredVelocity = new Vector3();
  private readonly moveDirection = new Vector3();
  /**
   * Where she was when this frame's movement started — so `previousPosition →
   * position` is the *line she walked this frame*, not just the point she
   * ended on.
   *
   * Public because a walk-through trigger needs the line rather than the
   * point: a doorway sampled once a frame is a doorway a long frame steps
   * clean over (`tapSpacing.ts`'s `bandCrossed`, the same reasoning
   * `CollisionWorld.resolveMovement` applies to walls). It is read after
   * `Game.ts` has run `player.update()` — step 2, before `world.update()` at
   * step 4 — so what a trigger sees is this frame's own resolved movement.
   *
   * **Every teleport collapses it onto the destination** (`teleportTo`,
   * `setRidePose`, the constructor), which is what makes a swept test against
   * it safe for free: a change of space leaves a zero-length segment, not a
   * six-hundred-metre one sweeping through every door in the game. That
   * property is load-bearing — do not add a way of moving her that skips it.
   */
  readonly previousPosition = new Vector3();
  /**
   * **Where her feet were the last time she was resolved** — so the next
   * resolve knows how far they have risen or fallen since, and a solid that
   * leans with the planet is met along the way rather than jumped across
   * (`CollisionWorld.resolveMovement`'s `deltaY`). `NaN` after a teleport,
   * collapsed with {@link previousPosition}: feet that arrived from another
   * place did not travel.
   */
  private resolvedFeet = Number.NaN;
  /** Scratch point for the auto-hop lookahead — see `wouldAutoHopClear` below. */
  private readonly hopProbe = new Vector3();
  /** Her feet, where the auto-hop judges a wall's height from. */
  private readonly hopFeet = new Vector3();
  /** Her feet at a plan point, reached on foot from {@link hopFeet}: where the auto-hop judges a face from. */
  private readonly feetFromHop = (x: number, z: number): number =>
    this.groundAt(x, z, carryReference(this.hopFeet.x, this.hopFeet.z, this.hopFeet.y, x, z));
  /** Her feet where the step-up asks, and at a plan point reached on foot from them: where it judges a face from. */
  private readonly stepFeet = new Vector3();
  private readonly feetFromStep = (x: number, z: number): number =>
    this.groundAt(x, z, carryReference(this.stepFeet.x, this.stepFeet.z, this.stepFeet.y, x, z));
  /** {@link groundAt}, as the sampler the edge rule follows a push off a ledge with (`dropWedges`). */
  private readonly feetAt: GroundSampler = (x, z, y) => this.groundAt(x, z, y);

  /** Start facing the camera, so the first thing you see is her face. */
  private facingAngle = CAMERA_YAW_DEGREES * DEG;
  private walkPhase = 0;
  /** Last frame's `walkPhase`, so a footfall can be spotted as it is crossed. */
  private previousWalkPhase = 0;
  /** 0 = standing still, 1 = flat out. Smoothed, drives animation blending. */
  private gait = 0;
  private verticalVelocity = 0;
  private airborne = false;
  /**
   * Seconds `jump` has been held since it last went down, while she is not
   * yet flying — reset on every fresh press and every landing. Compared
   * against {@link JETPACK_HOLD_THRESHOLD} in {@link update} to tell a hold
   * from a tap; irrelevant once {@link flying} is true, when `isDown('jump')`
   * is read directly every frame instead.
   */
  private jumpHeldFor = 0;
  /**
   * True while the jet pack is holding her up — a strict subset of
   * {@link airborne}, so everything that already asks "is she off the ground?"
   * (the parade's copycat hop, the flower flourish, the dust) gets the right
   * answer for flight without being told about it.
   *
   * Only ever *entered* with a pack worn, and only ever left by touching the
   * ground. Taking the pack off mid-air therefore takes the thrust away
   * rather than the flight: `canFlyHere` goes false, thrust stops, and she
   * finishes her descent under gravity, same as letting go of the button.
   */
  private flying = false;
  /** 0..1, eased, so the flying pose fades on and off rather than snapping. */
  private flightPose = 0;
  /**
   * How high the feet are above the local ground right now — 0 while
   * walking, positive mid-jump. Fed into `collision.resolve` as `clearance`
   * so a jump can sail over a low wall (see `Collision.ts`); one frame stale
   * by construction (this frame's value is only known after this frame's
   * collision pass), which is well inside `JUMP_CLEARANCE_GRACE`.
   */
  private hopClearance = 0;

  // --- flight and the walk on the sphere (`entities/movement/gravity.ts`) -----
  /**
   * The sideways half of flight waiting for the next collision step: the frame
   * she left the ground on (which rises after its step, as it always did) and
   * a landing's give-back. A few centimetres at most; zero indoors and at the
   * park's origin. Cleared wherever she is put somewhere rather than moved.
   */
  private readonly heldSideways = new Vector3();
  /** This frame's flight sideways half, carried by this frame's step. */
  private readonly flightStep = new Vector3();
  /** What of {@link heldSideways} and {@link flightStep} this frame's step carried: taken back out of the walk's read-back. */
  private readonly carriedSideways = new Vector3();
  /**
   * **What of this flight's sideways half a solid refused her** — handed back
   * against its return, so the way down takes back no more than the way up
   * took (`returnRefused`, `keepRefused`). Up her own up, a solid standing
   * plumb leans across her: at seed 8's carriage 1 a child sat in it, 100 m
   * out, leant 24° over her, and every jump beside it pressed her into it on
   * the way up and fell her freely away on the way down — a third of a metre
   * off the carriage a jump, until she came down beside it. Cleared when a
   * flight begins, and wherever {@link heldSideways} is.
   */
  private readonly flightRefused = new Vector3();
  /** This frame's walk, in the chart metres `resolveMovement` takes. */
  private readonly walkStep = new Vector3();
  /** Scratch for {@link groundAhead}: the walk, and where the step is taking her. */
  private readonly aheadWalk = new Vector3();
  private readonly ahead = new Vector3();
  /** The resolved walk, back in real ground metres for the velocity read-back. */
  private readonly walkBack = new Vector3();
  /** Scratch: a landing's give-back. */
  private readonly giveBack = new Vector3();
  /** How far along the up this frame's rise carried her, signed — what a landing may give back the sideways half of. */
  private risen = 0;
  /** What of this frame's fall `fallStoppedAt` held back, metres along the up (`landsOn`). */
  private unspentFall = 0;

  /**
   * How she holds herself while a ride owns her.
   *
   * Set by the ride, reset to `'seated'` on every `beginRide`/`endRide` so it
   * can never leak from one ride into the next. Only the ginormous slide asks
   * for `'reclined'`, and only the cat-bus arrival asks for `'walking'` — see
   * {@link applyRidePose}, which owns what each posture means.
   *
   * A flag on the rider rather than the ride reaching in and turning her parts:
   * `update` rewrites this pose every frame while riding, so anything set from
   * outside would be overwritten within one frame and look like it had been
   * ignored.
   */
  ridePosture: RidePosture = 'seated';
  /**
   * How fast a `'walking'` posture should *look* like it is going, in metres a
   * second. Written by the sequence that is walking her; see
   * {@link setScriptedWalk}.
   */
  private scriptedWalkSpeed = 0;
  /** Edge-detects "just cleared a wall" so the poof effect fires once, not every frame. */
  private wasClearingWall = false;
  /**
   * True while an escort out of a deep overlap is still running — see the
   * velocity read-back in `update`.
   *
   * Being walked back out of something is a *process*, several frames long,
   * and only its first frames are deep enough for `resolve` to call them an
   * escort. Latching it here, and holding it until the corrections stop
   * altogether, is what stops the shallow tail of an escort being mistaken
   * for ordinary contact and banked as speed.
   */
  private escorting = false;
  /** The highest her feet have been since she last stood on something — what a squeeze in the air may lift her back to (`liftOutOfSqueeze`). */
  private flightHighest = -Infinity;
  /** How long she has been wedged inside something solid, seconds — see {@link WEDGE_SECONDS}. */
  private wedgedFor = 0;
  /** A hover's time in the air so far, where it began, and how long she has stood since — see {@link HOVER_SECONDS}. */
  private hoverFor = 0;
  /** Of {@link hoverFor}, how long something solid pushed her about — see {@link HOVER_PUSHED}. */
  private hoverPushedFor = 0;
  private readonly hoverAt = new Vector3();
  private landedFor = 0;
  /**
   * How long the current wedge must last before it lets go of her, seconds:
   * {@link WEDGE_SECONDS}, doubled after each time the rule found nowhere to
   * put her, up to {@link WEDGE_RETRY_MAX_SECONDS}.
   */
  private wedgeWait = WEDGE_SECONDS;
  /**
   * How many times a wedge has let go of her — put her down because she had
   * been stuck inside something solid too long. Read by `check:hotel`'s probe
   * 33, which says how many of its walks out of a pocket needed this, and by
   * `check:exits`, which fails if ordinary walking ever needs it.
   */
  wedgeRescues = 0;
  /**
   * Where the last wedge held her, how deep, and how long after she last came
   * down from a hop or a drop it took hold (`Infinity` if she had not) — for a
   * check that has to say where a rescue fired, and whether it was a wedge
   * she landed in.
   */
  lastWedge: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly depth: number;
    readonly afterLanding: number;
  } | null = null;
  /** Seconds on her feet since she last came down from a real hop or drop — see {@link lastWedge}. */
  private sinceLanding = Infinity;
  /** How long the current time in the air has lasted, seconds. */
  private airborneFor = 0;
  /** {@link sinceLanding} at the moment the current wedge took hold. */
  private wedgeTookHold = Infinity;
  /** Blinks, on the beat every face in the game shares. See `faceLife.ts`. */
  private readonly face: FaceLife;
  private ridingFlag = false;
  /** Who has her while {@link ridingFlag} is up — see {@link RideHolder}. */
  private holder: RideHolder | null = null;
  /** Whoever watches her rides — see {@link watchRides}. */
  private readonly rideWatchers: ((holder: RideHolder | null) => void)[] = [];
  /**
   * Where the last put-down left her — `endRide`, or a `teleportTo` that left
   * her on her own feet — and how far the rule moved her from the spot asked
   * for. Read by `check:exits`, which checks every placement went through it.
   */
  lastPutDown: PutDown | null = null;
  /** How many put-downs she has had — `check:exits` counts them across a placement. */
  putDowns = 0;
  /**
   * What the put-down rule asks of the space beyond her collision world and
   * her floor — its open area, and the router's own stairs and bridges
   * (`world/dismount.ts`'s `PutDownSpace`). `World` supplies its one object
   * (`attachPlayer`); without a world, nothing beyond the collision world.
   */
  putDownSpace: PutDownSpace = BARE_SPACE;
  /** 0..1 of the tree-climb wave. See {@link setClimbWave}. */
  private climbWave = 0;
  /**
   * Seconds into the flower-picking flourish, or `-1` when there is none.
   *
   * See {@link pickFlower} and {@link applyFlowerPick}.
   */
  private pickTime = -1;
  /** True while the flourish is at the sniff — makes her smile. */
  private smelling = false;

  /**
   * Multiplies the speed limit below — 1 normally. The fountain sets this to
   * ~0.6 while the player's feet are in its water (see `Fountain.ts`), so
   * wading feels like wading without this class knowing anything about water.
   * Read once per frame here; written externally by whichever system
   * currently owns the ground underfoot. One frame stale by construction,
   * the same tolerance `hopClearance` already documents above.
   */
  speedMultiplier = 1;

  /**
   * How many times the walk a tapped journey is running at — 1 except during a
   * dash (`entities/tapDash.ts`, the one owner of the curve). Written only by
   * `TapNavigator`, through {@link setTravelBoost}, every frame it steers.
   */
  private travelBoost = 1;

  /**
   * How much of a dash is showing in her pose, 0..1 — damped from her speed
   * above a sprint, so the extra lean comes on and goes off rather than
   * snapping. See `animate`.
   */
  private dashLean = 0;

  /**
   * False on a stride whose pose nobody will see. `FrameStrides` (the dash's
   * stride loop) clears it for every stride of a frame but the last, so the
   * pose is built once a frame however many strides the frame was cut into;
   * the skipped strides' time is carried in {@link poseSeconds}. True for
   * every ordinary frame.
   */
  poseThisUpdate = true;

  private blockedValue = false;
  /**
   * True when the last movement was mostly taken away by something solid —
   * she walked into a wall, a fence, a bench's side. A tapped dash
   * (`TapNavigator`) drops to a walk on this until she has passed the next
   * corner of her route: at a walk she grinds along a face and finds her way
   * round it as she always has, where at 60 m/s the same slide carries her
   * metres along it into a pocket she cannot leave (#745 on main, seed 9).
   */
  get blocked(): boolean {
    return this.blockedValue;
  }
  /** Seconds of movement since the pose was last drawn. See {@link poseThisUpdate}. */
  private poseSeconds = 0;

  /**
   * The path she took this frame, stride by stride — written by
   * `FrameStrides` while a dash cuts a frame into strides, empty (`count` 0)
   * otherwise. `tapSpacing.ts`'s `bandWalkedThrough` asks a doorway of these
   * segments, so a crossing follows the strides she actually ran rather than
   * one straight chord across a slow frame.
   */
  readonly framePath: FramePath = createFramePath();

  // The movement sub-steps' shared state, and the callbacks that read it —
  // bound once, here, so a stride allocates nothing. See `update`.
  private moveFollowing = false;
  /** Was her own walk, this frame, walking into a step (`walkingOntoStep`)? A shove meets the world as it did: {@link nudge}. */
  private walkStepping = false;
  private moveReference = 0;
  private moveGroundY = 0;
  private moveFromX = 0;
  private moveFromZ = 0;
  private levelGroundY = 0;
  private readonly followSample = (at: Vector3): void => {
    // In the air her own height travels with her — see "a jump is a jump
    // everywhere" in `update` — and `resolveMovement` has already carried it
    // into this piece's column (`carry`), before the piece was resolved there.
    // The sampler is asked from where her feet began the frame, carried the
    // same way: in flight the rise has already happened, and a surface she
    // fell past this frame is one she lands on (#358's deck, walked down at a run).
    this.moveReference = carryReference(this.moveFromX, this.moveFromZ, this.moveReference, at.x, at.z);
    this.moveFromX = at.x;
    this.moveFromZ = at.z;
    this.moveGroundY = this.groundAt(at.x, at.z, this.moveReference);
    if (this.moveFollowing) this.moveReference = this.moveGroundY;
  };
  private readonly stepCeilingHere = (x: number, z: number): number =>
    solidStepCeiling(this.collision, x, z, carryReference(this.moveFromX, this.moveFromZ, this.moveReference, x, z));
  private readonly levelWithGround = (x: number, z: number): boolean => this.levelWith(x, z, this.levelGroundY);

  /**
   * Sets the dash multiplier for this frame. See {@link travelBoost}.
   *
   * **A dash that is taken away rather than run down stops at once.** The
   * navigator eases the boost down to 1 over the last couple of metres itself
   * (`dashBoostNow`), so arriving changes nothing here. But a thumb on the
   * stick, a key, a new short tap or a ride cancels it mid-flight, and
   * decelerating from 40 m/s at the ordinary rate would carry her twenty
   * metres in a skid the child did not ask for. So when a boost above the walk
   * is replaced by none, her speed is clamped to the walk there and then, and
   * whatever she pressed takes over at normal speed.
   */
  setTravelBoost(boost: number): void {
    const next = boost > 1 ? boost : 1;
    if (next === 1 && this.travelBoost > 1) {
      const limit = PLAYER_MAX_SPEED * this.speedMultiplier;
      const speed = Math.hypot(this.velocity.x, this.velocity.z);
      if (speed > limit) {
        this.velocity.x *= limit / speed;
        this.velocity.z *= limit / speed;
      }
    }
    this.travelBoost = next;
  }

  /**
   * True while some other system wants the face to read happy without
   * fighting the blink state machine in `animate()` — the fountain sets this
   * while the player is standing in its water.
   */
  waterHappy = false;

  /**
   * True while some other system wants the face to read a frown without
   * fighting the blink state machine in `animate()` — the Rail Race sets this
   * for the moments a bonk's wobble is still fresh, and while she is actively
   * holding through a sparking black stretch. See `RailRace.driveRiders`.
   */
  railRaceFrown = false;

  /**
   * True while she is asleep — **eyes shut, and staying shut**.
   *
   * Jim, live play, 21 Aug 2026, of the hotel suite's nap: *"the player's
   * character doesn't close their eyes when in bed."* `Hotel.nap` really did
   * call `setExpression('blink')` — and it was overwritten by `animate()`
   * within a single frame, because {@link face} rewrites the face from its own
   * blink clock every frame and knows nothing about anybody else's one-shot
   * call. That is the same trap {@link railRaceFrown} and
   * {@link ridePosture} both exist to avoid, so this is the same shape: a flag
   * the frame reads, not a call that races the frame.
   *
   * It feeds the **resting** face rather than bypassing the blink clock, and
   * that is the whole trick — a blink *is* shut eyes (`art/style/faces.ts`),
   * so resting on `'blink'` holds them shut and the clock's own blinks punch
   * through as a no-op. No new mechanism, no second eye-closing path to keep
   * in step with the one every other face in the park uses.
   *
   * Reset by {@link beginRide} and {@link endRide} alongside
   * {@link ridePosture}, so it can never leak out of the bed and follow her
   * round the park asleep on her feet.
   */
  sleeping = false;

  /**
   * `null` when she is not on the Rail Race; otherwise everything the ride
   * wants her body doing this frame — see `RiderPose` in `railRace/duckPose.ts`.
   *
   * A field rather than the ride posing her directly, for the same reason
   * {@link railRaceFrown} is one: `animate()` below rewrites `body.rotation.x`,
   * `body.position.y`, `body.scale`, `head.rotation.x` and both legs every
   * single frame, so anything the ride set from outside would be stamped over
   * before it was ever drawn.
   *
   * **A whole pose rather than a single duck amount** because four separate
   * things now want `body.rotation.x` — sitting, ducking, the boost rock and the
   * win jump. Handing them over one at a time is how they end up fighting; the
   * ride states all of them and `poseRailRaceRider` writes the property once.
   *
   * **`null` rather than 0** because being *aboard* is the state that matters:
   * a rider is sat down for the whole ride, not only while ducking. Setting it
   * back to `null` in `RailRace.arrive()` is all the restoring that is needed —
   * `animate()`'s own walk pose owns every one of those transforms again from
   * the very next frame, so there is no list of what-was-changed to lose track
   * of. (`TreeClimbing.hidePlayerBody` kept such a list, got it wrong, and left
   * her a floating head on every ride in the park until it was deleted today.)
   */
  railRaceRide: RiderPose | null = null;

  private readonly collision: CollisionWorld;
  private readonly camera: IsoCamera;
  /**
   * **Her body in the physics world** (#891), when she walks on it
   * (`?physics=rapier` for now): a capsule the size of her, moved by the
   * character controller. `null` while the old engine still moves her.
   */
  private readonly body: CharacterBody | null;
  /** Where the body last put her: anything else that moved her since is a teleport the body is told of. */
  private readonly bodyAt = new Vector3(Number.NaN, 0, 0);

  constructor(
    collision: CollisionWorld,
    camera: IsoCamera,
    spawn: Vector3,
    onBody: boolean = physicsPlayerRequested(),
  ) {
    this.collision = collision;
    this.camera = camera;
    this.body = onBody ? new CharacterBody(collision.physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'player') : null;
    if (this.body) this.body.onSettled = () => this.settleOnBody();
    this.group.name = 'player';

    const playerState = gameStore.get().player;
    this.model = this.buildModel(playerState);
    // One blink clock, shared with every other face in the game.
    this.face = createFaceLife((expression) => this.model.setExpression(expression));
    this.group.add(this.model.root);

    // Registered with the park's `LabelManager` by `World.attachPlayer`.
    this.label = new NameLabel({ id: 'player', item: 'player', kind: 'playerName' }, playerState.name);
    this.label.sprite.position.y = this.labelTopHeight() + 0.42;
    this.group.add(this.label.sprite);

    this.position.copy(spawn);
    this.position.y = terrainHeight(spawn.x, spawn.z);
    this.groundHeight = this.position.y;
    this.previousPosition.copy(this.position);
    this.resolvedFeet = Number.NaN;
    this.heldSideways.set(0, 0, 0);
    this.flightRefused.set(0, 0, 0);
    this.group.position.copy(this.position);
    this.placeBody();
  }

  /**
   * Builds a fresh {@link CharacterModel} (and its glasses, if any) from a
   * `PlayerState` slice — the constructor's own model-building, pulled out
   * so {@link replaceModel} can do exactly the same thing later without a
   * second copy of the field mapping to drift out of step with the first.
   *
   * Glasses are attached here directly rather than through a live setter:
   * `CharacterModel` has none for them (see its own `glassesAnchor` doc
   * comment — "glasses are never sold, so nothing ever changes this
   * mid-game" was true right up until the Look pill stopped reloading the
   * page to get a new one).
   */
  private buildModel(playerState: PlayerState): CharacterModel {
    const model = new CharacterModel(
      {
        skin: playerState.skinColour,
        hair: playerState.hairColour,
        outfit: playerState.outfitColour,
        outfitArms: playerState.outfitArmsColour,
        shoe: playerState.shoeColour,
      },
      {
        hairStyle: playerState.hairStyle,
        eyeColour: playerState.eyeColour,
        backpackKind: playerState.backpackKind,
        backpackColour: playerState.backpackColour,
        shoeKind: playerState.shoeKind,
      },
    );
    if (playerState.glassesKind) {
      model.glassesAnchor.add(createGlasses(playerState.glassesKind).root);
    }
    return model;
  }

  /**
   * Rebuilds this character's own model in place from `playerState` — the
   * HUD's "Look" pill, by way of `Game.applyLiveLook`, so a new hairstyle,
   * colour or hat no longer means reloading the page and rebuilding the
   * whole park (`main.ts`'s old `reopenCharacterCreation` path). The old
   * model is fully torn down first; `model.root`, `hatAnchor`,
   * `glassesAnchor` and every other anchor on it are gone the moment this
   * returns, which is why every system that reached into one of them at
   * construction time (`WornFlower`, `WornHat`, `WornJetpack`, the shop's
   * `CarriedItem`/`EatenTreat`, the parade's `BackpackPeek`, the face-paint
   * stall) has to be told to do it again afterwards — see
   * `Game.applyLiveLook`, which is the only caller and owns that list.
   *
   * The name label is untouched here: `label.setName` already updates it
   * live, so `Game.applyLiveLook` calls that separately rather than this
   * method reaching past its own job.
   */
  replaceModel(playerState: PlayerState): void {
    const old = this.model;
    this.group.remove(old.root);
    disposeTree(old.root);

    this.model = this.buildModel(playerState);
    this.group.add(this.model.root);
  }

  /**
   * Puts the character somewhere immediately, clearing momentum, standing on
   * whatever the ground turns out to be there.
   *
   * `facing` is optional and means the same as {@link teleportTo}'s: omitted
   * leaves her looking whichever way she already was. It is here rather than
   * left to a follow-up `teleportTo` call so that "put her at x,z, facing
   * that way" stays one operation with one owner of the ground question —
   * {@link groundAt} is private, so a caller that wanted both had no way to
   * ask for the height without a second teleport landing on top of the first.
   *
   * **Where a child standing there would be** (PR #722's QA): the floor at
   * `(x, z)` — the walk surface, a deck or a bridge included — or the top of
   * something she would step up onto from it, a bench or a bed. Never the
   * highest top over the spot: asked from `Infinity`, her feet's rule found
   * the station's awning over its bench, and the reptile house's roof 7 m up.
   */
  teleport(x: number, z: number, facing?: number): void {
    this.teleportTo(x, teleportHeight((px, pz, py) => this.walkSurfaceAt(px, pz, py), this.collision, x, z), z, facing);
  }

  /**
   * The same, but you say how high as well.
   *
   * Needed by anything that moves the character between the park and the
   * building's own space, where "the ground" is not a function of the terrain
   * and asking for it at the destination before you are there gives the wrong
   * answer.
   */
  teleportTo(x: number, y: number, z: number, facing?: number): void {
    // **Through the put-down rule whenever it leaves her on her own feet** —
    // every change of space, deep link, restored save and backstop is one of
    // these (`world/dismount.ts`). A ride placing her (the keychain rack's
    // stand, a slide's top) owns her pose and is not a put-down: the rule runs
    // when that ride gives her back, in `endRide`.
    if (!this.ridingFlag) {
      const spot = this.putDown(facing === undefined ? { x, y, z } : { x, y, z, facing });
      x = spot.x;
      y = spot.y;
      z = spot.z;
    }
    this.position.set(x, y, z);
    this.previousPosition.copy(this.position);
    this.resolvedFeet = Number.NaN;
    this.heldSideways.set(0, 0, 0);
    this.flightRefused.set(0, 0, 0);
    // Collapsed onto the destination for exactly the reason `previousPosition`
    // is: a sampling reference carried across a 848 m change of space is a
    // reference to a surface in the world she just left.
    this.groundHeight = y;
    this.velocity.set(0, 0, 0);
    this.verticalVelocity = 0;
    this.airborne = false;
    // Landed, wherever this put her: a flight cannot survive being teleported
    // into the castle (or out of it), because the ground under her is now a
    // different ground entirely.
    this.flying = false;
    this.jumpHeldFor = 0;
    // Whatever she was being walked out of, she is not in it any more.
    this.escorting = false;
    // …nor in the air over anything, nor partway through a frame's strides.
    this.hopClearance = 0;
    this.framePath.count = 0;
    if (facing !== undefined) this.facingAngle = facing;
    this.group.position.copy(this.position);
    faceOnGround(this.group, this.facingAngle);
    this.placeBody();
  }

  /** Stands her body where she is, at rest (a teleport, a put-down, a spawn). */
  private placeBody(): void {
    if (!this.body) return;
    this.body.place(this.position.x, this.position.y, this.position.z);
    this.bodyAt.copy(this.position);
  }

  /**
   * After the physics step: where the body is now — carried by what she
   * stands on, moved out of the way of what moved into her — is where she is.
   */
  private settleOnBody(): void {
    const body = this.body;
    if (!body || !body.isEnabled) return;
    this.position.copy(body.feet);
    this.bodyAt.copy(this.position);
    this.facingAngle += body.carriedYaw;
    this.group.position.copy(this.position);
    faceOnGround(this.group, this.facingAngle);
  }

  /** True while a ride is driving the character instead of the player. */
  get riding(): boolean {
    return this.ridingFlag;
  }

  /**
   * Bend, pick, smell — the little flourish when a flower comes out of the
   * meadow. Called by `world/Flowers.ts` the moment one is picked.
   *
   * **It never takes the controls.** The family asked for the moment to read;
   * a six-year-old will pick a hundred flowers and an animation she has to sit
   * through is an obstacle, not a treat. So this changes nothing but the pose:
   * the flower is already hers, already in her hair (`gameStore.collectFlower`
   * wears it immediately), and she can walk off mid-bend without losing it.
   *
   * Interrupting is therefore free and there is nothing to unwind.
   * {@link applyFlowerPick} is layered on top of a pose that `animate` rebuilds
   * from scratch every frame, so dropping the flourish — because she walked,
   * jumped, got on a ride, or simply finished — restores the ordinary walk
   * cycle on the very next frame with no state left behind. That is also why
   * the timer is a bare number rather than a state machine: there is no state
   * that can be wrong.
   *
   * Starting a second pick mid-flourish restarts it, which is exactly what
   * picking two flowers in a row should look like.
   */
  pickFlower(): void {
    if (this.ridingFlag || this.airborne) return;
    this.pickTime = 0;
  }

  /**
   * Which way she is looking, in radians — the same units `teleportTo` takes.
   *
   * Exposed for the autosave (`SaveSystem`): coming back to a game facing a
   * different way than you left it is a small thing, but it is the sort of
   * small thing a six-year-old notices immediately.
   */
  get facing(): number {
    return this.facingAngle;
  }

  /** Downward speed, negative while falling. Rides and trampolines read this. */
  get verticalSpeed(): number {
    return this.verticalVelocity;
  }

  get isAirborne(): boolean {
    return this.airborne;
  }

  /**
   * **The height of what is under her feet** — what she stands on, or, in
   * the air, what she will come down on (`groundHeight`). Where she *stands*,
   * for anything that asks that rather than where she is drawn: the train
   * waits for a child standing on its roof whether or not she is mid-jump
   * (`ParkTrain.lookout` — PR #722's review: a jump took her feet out of its
   * reach, and it pulled away under her).
   */
  get feetSurface(): number {
    return this.groundHeight;
  }

  /** Is a stretch of `seconds` in the air within the span, `pushed` of it corrected by the resolver, a hover? See {@link HOVER_PUSHED}. */
  private isHover(pushed: number, seconds: number): boolean {
    return pushed >= HOVER_PUSHED * seconds;
  }

  /**
   * **Is she running?** — the one definition, read by everything that cares
   * about the difference between a run and a walk.
   *
   * True when her feet are on the ground, no ride has her, and the planar
   * speed she is actually moving at — `hypot(velocity.x, velocity.z)`, the
   * very number `update` measures for her facing, her gait and her dust — is at
   * least {@link DUST_SPEED}. That is GAME_DESIGN.md's line between a run and a
   * walk, and it is a speed rather than `input.isDown('sprint')` for the reason
   * `DUST_SPEED`'s own note gives: holding sprint while wading is not running,
   * and nor is the first instant of a sprint before she has got anywhere.
   *
   * Three things ask, and before this getter existed they could only have
   * asked by keeping a copy: the dust off her heels ({@link spawnRunningDust}),
   * the `secret.dust` card it awards, and the library owl's "Shhh!" (#718).
   * `DUST_SPEED` itself stays private, so nobody can rebuild the rule beside
   * it and drift.
   */
  get isRunning(): boolean {
    return !this.airborne && !this.ridingFlag && Math.hypot(this.velocity.x, this.velocity.z) >= DUST_SPEED;
  }

  /**
   * **Standing still, on her own feet**: nothing asks her to move — no stick,
   * no tap route, no script walking her — and she has come to rest. Not
   * riding (a ride is placing her) and not in the air.
   *
   * Asked by the crowd (`NpcSystem.separateFromPlayer`): a child walking past
   * a child who is standing still goes round her, and does not shove her.
   * Waiting on a platform for the train, children walking up to their own
   * waiting spots used to push her, a centimetre a frame, a metre across the
   * platform into the train's way — and the train, which stops for anybody in
   * its way, stood short of the station for her (22 Oct 2026, check:solids).
   * One owner, so "standing still" means one thing wherever it is asked.
   */
  get isStandingStill(): boolean {
    return !this.ridingFlag && !this.airborne && this.scriptedWalkSpeed === 0 && this.desiredVelocity.lengthSq() === 0 && this.velocity.lengthSq() < 1e-6;
  }

  /**
   * True where she may actually take off: a jet pack is on her back **and**
   * there is room here to use it.
   *
   * One question, asked in one place, because two things need the answer and
   * they must never disagree: the take-off in {@link update}, and whether
   * `ui/ScreenControls.ts` shows the on-screen hop button as also being the
   * fly button. A control that looks like it will fly while the take-off is
   * refused is exactly the promise this game does not make.
   *
   * "Room here" is read off {@link flyCeiling} rather than from a second
   * indoors flag, so there is still only one thing `Building` has to write and
   * only one thing that can be wrong. Indoors that ceiling is exactly
   * {@link INDOOR_FLY_CEILING}, so the comparison is a genuine `>` rather than
   * a float equality, and anywhere with a real ceiling over her — the park, the
   * roof terrace — comes out true.
   */
  get canFlyHere(): boolean {
    return (this.wornJetpack?.isWorn ?? false) && this.flyCeiling > INDOOR_FLY_CEILING;
  }

  /**
   * True while the jet pack is holding her up.
   *
   * Read by `entities/parade/Parade.ts`, which takes the whole line into the
   * air with her rather than dropping each toy onto the ground under the trail
   * — see its `aimAt`.
   */
  get isFlying(): boolean {
    return this.flying;
  }

  /**
   * How high her feet are above the ground under them, in metres — 0 walking,
   * positive mid-hop or in flight.
   *
   * This is the number `Collision.resolve` calls `clearance`, and the parade
   * borrows it so the line is allowed over the same low walls she is rather
   * than being shoved about by things it is currently ten metres above.
   */
  get heightAboveGround(): number {
    return this.hopClearance;
  }

  /** Throws the character upwards — the trampoline, later the corgi balloon. */
  launch(speed: number): void {
    this.verticalVelocity = speed;
    this.airborne = true;
    if (this.body) this.body.vUp = speed;
  }

  /**
   * Shoves the character sideways without them asking — escalators, and any
   * moving walkway that comes later. Collision still applies.
   */
  nudge(dx: number, dz: number, fromASeat = false): void {
    if (this.body) {
      this.syncBody();
      this.body.shove({ x: dx, y: 0, z: dz });
      this.position.copy(this.body.feet);
      this.bodyAt.copy(this.position);
      this.group.position.copy(this.position);
      return;
    }
    // Sub-stepped for the same reason her own movement is (see `update`),
    // though an escalator's per-frame shove is far too small to reach even one
    // extra sub-step: a moving walkway that ever carried her a wall's width in
    // a frame should not be able to carry her through one.
    //
    // A shove meets the world as her own walk met it this frame — the same
    // ask, {@link resolveMove}. On the default park a child of the crowd
    // (Rumi) brushing past the Sunny Side bench threw her off the seat both
    // ways when it did not (check:solids, up onto a station's bench): a shove
    // asked without the step her walk was taking met the seat's face as a
    // wall (0.04 m shoved, 0.6 m moved), and one asked at her drawn height
    // met the seat she stood on as a wall (0.05 m shoved, 0.8 m moved).
    //
    // The step is her walk's own verdict (`walkStepping`), never a shove's:
    // a shove is not her walking, and never climbs her onto what she was not
    // already walking onto. And never from a child sat on a seat
    // (`fromASeat`): what she sits on is taken, so it is a wall to the
    // player, and the shove holds her off it as it always has (check:library,
    // a seated child is furniture: nobody climbs onto an occupied cushion).
    this.resolveMove(dx, dz, Infinity, this.walkStepping && !fromASeat);
    this.group.position.copy(this.position);
  }

  /** The height a move starts from: the surface she stands on, or her own height in the air. */
  private moveStart(): number {
    return this.airborne ? this.position.y : this.groundHeight;
  }

  /**
   * **How she meets the world moving `(dx, dz)` from where she is** — the one
   * ask her walk ({@link update}) and a shove ({@link nudge}) both make, so the
   * two cannot drift apart (#826 review: the shove was a hand copy of the
   * walk's call, kept in step by a comment):
   *
   * - her radius, her hop, and her whole body, feet to the top of her head (a
   *   solid that begins above her — a canopy, the underside of a rail's deck —
   *   meets her only once her head is up there with it);
   * - standing, her feet on the surface she stands on, not her drawn height
   *   damping up to it behind them (`CollisionWorld.resolve`'s `feetY`: the
   *   foyer log's shuttle);
   * - a step's face let into her body only while `stepping` — the verdict of
   *   her walk (`walkingOntoStep`), asked from the same carried reference this
   *   sets up.
   *
   * - how far her feet have risen or fallen since she was last resolved, by
   *   her walk or a shove ({@link resolvedFeet}), so a solid that leans is met
   *   along the way (`resolveMovement`'s `deltaY`).
   *
   * What differs is the caller's: `dt` (her frame's, for the walk; none for a
   * shove), `onStep`, the walk's ground following, and `from`, the height
   * that following starts from — {@link moveStart}, except that a frame in
   * flight asks from where her feet began it, its rise already done.
   *
   * The sub-steps' shared state lives in fields, read by callbacks bound once
   * at construction (`followSample`, `stepCeilingHere`): a closure per call
   * was garbage once a stride, several strides a frame during a dash (#745).
   */
  private resolveMove(
    dx: number,
    dz: number,
    dt: number,
    stepping: boolean,
    onStep?: (at: Vector3) => void,
    from = this.moveStart(),
  ): ReturnType<CollisionWorld['resolveMovement']> {
    const following = !this.airborne;
    this.moveFollowing = following;
    this.moveReference = from;
    this.moveGroundY = this.moveReference;
    this.moveFromX = this.position.x;
    this.moveFromZ = this.position.z;
    const feetNow = following ? Math.max(this.position.y, this.groundHeight) : this.position.y;
    const result = this.collision.resolveMovement(
      this.position,
      dx,
      dz,
      PLAYER_RADIUS,
      this.hopClearance,
      dt,
      onStep,
      stepping ? this.stepCeilingHere : undefined,
      KID_HEIGHT,
      following ? Math.max(this.position.y, this.groundHeight) : undefined,
      Number.isNaN(this.resolvedFeet) ? 0 : feetNow - this.resolvedFeet,
      // Her height carried into each piece's column before it is resolved
      // there: her own `y` in the air, her feet on foot. Asked at the height
      // of the column before, a real top one piece nearer the middle read
      // `s · tan θ` higher and went solid with her inside it — a landing on
      // a box running inward stopped her dead at 30 fps (#842's review).
      true,
    );
    // Where her feet ended the step, not where they began it: in the air the
    // step carries her height at her distance from the planet's centre, and
    // the section has already been swept to it; counting it again next frame
    // would sweep it twice. Standing, her feet were the surface throughout.
    this.resolvedFeet = following ? feetNow : this.position.y;
    return result;
  }

  /**
   * Hands the character to a ride: input, collision and gravity stop applying.
   *
   * `holder` is required — see {@link RideHolder}: whatever takes her must be
   * able to give her back on request.
   */
  beginRide(holder: RideHolder): void {
    const was = this.ridingFlag ? this.holder : null;
    this.ridingFlag = true;
    this.holder = holder;
    this.body?.setEnabled(false);
    // Every ride is sat in until it says otherwise, so a ride that has never
    // heard of postures cannot inherit one from the ride before it.
    this.ridePosture = 'seated';
    // …and nobody boards anything asleep. Same reasoning, same line.
    this.sleeping = false;
    this.scriptedWalkSpeed = 0;
    this.velocity.set(0, 0, 0);
    this.verticalVelocity = 0;
    this.airborne = false;
    // The ride is flying her now. She keeps the pack on — it is hers — but it
    // stops being what holds her up, and its flames go out (see `update`).
    this.flying = false;
    // So a jump button still held from before boarding can't be mistaken for
    // a fresh hold-past-the-threshold the moment she's handed back.
    this.jumpHeldFor = 0;
    // Told last, with her already held: whoever watches her rides (her
    // parade) asks the holder how her companion rides with her.
    if (was !== holder) for (const watcher of this.rideWatchers) watcher(holder);
  }

  /**
   * **Tell `watcher` every time she boards something or is given back** —
   * with the holder that now has her, or `null` once she is on her own feet.
   * Called from inside {@link beginRide} and {@link endRide} themselves, the
   * two choke points every ride, seat and set piece goes through, so nothing
   * can take her anywhere without the watcher hearing of it; and **after**
   * each has done its work — on boarding she is already held, and on getting
   * off she already stands where the put-down rule put her.
   *
   * Her parade is the watcher (`Parade`'s constructor): it is what puts all
   * but one of her line into her backpack while she rides, and brings them out
   * again when she gets off — see {@link CompanionRide}.
   */
  watchRides(watcher: (holder: RideHolder | null) => void): void {
    this.rideWatchers.push(watcher);
  }

  /**
   * Called by the ride every frame while it owns the character.
   *
   * `pitch` defaults to 0 (upright) — most rides that call this are flat, and
   * leant onto the ground under her, which is what `faceOnGround` does. A ride
   * that seats her **in a vehicle** — a cart that climbs, a chute that drops —
   * should not rebuild her turn here from a yaw and a pitch: hand her the
   * vehicle's own frame through {@link setRideFrame}, as the Rail Race, the Sky
   * Cruiser and the ginormous slide do. Two turns of one heading, one for her
   * and one for the tub, is how the Rail Race's rider came apart from her cart.
   */
  setRidePose(x: number, y: number, z: number, facing: number, pitch = 0): void {
    this.position.set(x, y, z);
    this.previousPosition.copy(this.position);
    this.resolvedFeet = Number.NaN;
    this.heldSideways.set(0, 0, 0);
    this.flightRefused.set(0, 0, 0);
    this.groundHeight = y;
    this.facingAngle = facing;
    this.group.position.copy(this.position);
    faceOnGround(this.group, facing, pitch);
  }

  /**
   * **Ride in a vehicle's own frame, rather than on the ground's.**
   *
   * {@link setRidePose} ends in `faceOnGround`, which leans her onto the
   * **sphere normal under her feet**. That is exactly right for anything whose
   * floor is the ground, and exactly wrong for a rider inside a tube that was
   * not built on the sphere: she is then leant onto the planet inside a trough
   * that is not, and the two disagree by more the further out the ride runs.
   * Measured on the ginormous slide, canonical seed: **her head 0.62 m below
   * the trough floor**, through geometry a child can see.
   *
   * So a ride that owns a frame hands it over whole, as a turn, and nothing
   * here re-derives it. `facing` is still recorded because the rest of the game
   * asks which way she is pointing; it does not steer the model.
   */
  setRideFrame(position: Vector3, orientation: Quaternion, facing: number): void {
    this.position.copy(position);
    this.previousPosition.copy(this.position);
    this.resolvedFeet = Number.NaN;
    this.heldSideways.set(0, 0, 0);
    this.flightRefused.set(0, 0, 0);
    this.groundHeight = position.y;
    this.facingAngle = facing;
    this.group.position.copy(this.position);
    this.group.quaternion.copy(orientation);
  }

  /**
   * **The underside of her body as she will ride — the points of her that a
   * floor under her would touch first**, in her own frame: `across` to her
   * right, `up`, and `along` the way she faces, from her origin at her feet.
   *
   * Her current ride posture is applied first, so this is the shape she will
   * actually ride in. Then every vertex of every visible mesh on her model —
   * hair, hat, backpack, glasses — is asked how far it sits above a floor of
   * height `floorAt(across)` under it, and the lowest of them is kept for each
   * `binSize`-long stretch of her length and each {@link REST_BAND} of her
   * width, dropping any that sit {@link REST_REACH} clear of the rest. Those few
   * dozen points stand in for her whole body against a floor, because a floor
   * can only ever meet the lowest point of each patch.
   *
   * **Why vertices, and why here.** The ginormous slide used to lift her by two
   * constants, `RIDER_LIFT + RECLINED_LIFT` (0.24 m), chosen for a body nobody
   * had measured. Her head is the biggest thing on her and she lies on the back
   * of it: measured on the canonical ride, a party hat's tip was **0.72 m**
   * through the trough and some vertex of her was inside it on every frame. A
   * constant cannot know what she is wearing; this asks. The ride then lifts
   * these points clear of the chute where each of them actually is
   * (`SlideRide.restLift`), which is what a single lift solved at her feet
   * cannot do on a chute that bends under the length of her.
   */
  restingUnderside(floorAt: (across: number) => number, binSize: number): RestPoint[] {
    if (this.ridingFlag) applyRidePose(this.model, this.climbWave, 0, this.ridePosture);
    this.group.updateMatrixWorld(true);
    _restInverse.copy(this.group.matrixWorld).invert();
    const lowest = new Map<string, RestPoint & { need: number }>();
    this.model.root.traverseVisible((node) => {
      const mesh = node as Partial<Mesh>;
      const position = mesh.isMesh ? mesh.geometry?.attributes['position'] : undefined;
      if (!mesh.matrixWorld || !position) return;
      _restMatrix.multiplyMatrices(_restInverse, mesh.matrixWorld);
      for (let i = 0; i < position.count; i += 1) {
        _restVertex.fromBufferAttribute(position as BufferAttribute, i).applyMatrix4(_restMatrix);
        // A model faces +Z with +X on her LEFT (three.js's right-handed frame),
        // so "across to her right" is −x.
        const across = -_restVertex.x;
        const need = floorAt(across) - _restVertex.y;
        const key = `${Math.round(_restVertex.z / binSize)}:${Math.round(across / REST_BAND)}`;
        const was = lowest.get(key);
        if (!was || need > was.need) {
          lowest.set(key, { across, up: _restVertex.y, along: _restVertex.z, need });
        }
      }
    });
    let deepest = -Infinity;
    for (const point of lowest.values()) if (point.need > deepest) deepest = point.need;
    return [...lowest.values()]
      .filter((point) => point.need >= deepest - REST_REACH)
      .map(({ across, up, along }) => ({ across, up, along }));
  }

  /**
   * How much of the "waving from up a tree" pose to wear, 0 to 1.
   *
   * Written every frame by `world/TreeClimbing.ts` while she is peeking out of
   * a canopy. It lives here, rather than TreeClimbing simply posing the arm
   * itself, because the riding branch of {@link update} rewrites *both* arms
   * from scratch every frame — a ride's "holding on" pose — so an arm posed
   * from outside would survive exactly one tick before being overwritten.
   *
   * Same rule as `applyFlowerPick`: it is only ever *blended over* the pose
   * `update` already wrote, and it cannot get stuck, because the next frame
   * that does not set it goes straight back to the plain ride pose.
   */
  setClimbWave(amount: number): void {
    this.climbWave = clamp01(amount);
  }

  /**
   * How fast a `'walking'` posture should look like it is going, in metres a
   * second — the same number her own movement would have had.
   *
   * Written every frame by whatever is walking her, alongside the
   * {@link setRidePose} that actually moves her, so the stride matches the
   * ground she is covering instead of being a rate somebody guessed. Ignored
   * entirely under any other posture, and reset by {@link endRide}, so it
   * cannot leak into the next thing she gets on.
   */
  setScriptedWalk(speed: number): void {
    this.scriptedWalkSpeed = Math.max(0, speed);
  }

  /** Whatever has her right now, or `null` on her own two feet. */
  get rideHolder(): RideHolder | null {
    return this.ridingFlag ? this.holder : null;
  }

  /**
   * **Give her back from whatever has her, now** — the "Next day" button's
   * first step, and `check:exits`' way off every ride. Asks the holder to let
   * go through its own exit; a holder that leaves her riding is a bug, said out
   * loud, and she is put down where she is through {@link endRide}'s own rule
   * rather than left a statue.
   */
  letGo(): void {
    const holder = this.rideHolder;
    if (!holder) return;
    holder.letGo();
    if (!this.ridingFlag) return;
    console.error(`Player.letGo: ${holder.holding} did not let her go — putting her down where she is`);
    this.endRide({ x: this.position.x, y: this.position.y, z: this.position.z });
  }

  /**
   * **Gives the character back, at `exit`.**
   *
   * `exit` is required: a ride cannot hand her back without saying where. And
   * it is not taken on trust — {@link putDown}, the one put-down
   * (`world/dismount.ts`), checks it is in bounds, solid underfoot, clear and
   * connected to the space's open area, and moves her to the nearest spot that
   * is when it is not (an exit that passes is used exactly as given). She is put
   * there before anything else happens: `previousPosition` collapses onto it,
   * as every teleport's does, so no doorway trigger sweeps the jump.
   *
   * Handed back moving when the exit says so — the slide's delivery into the
   * balls, the tortoise's hop off — and standing still on the floor otherwise.
   */
  endRide(exit: RideExit): void {
    const spot = this.putDown(exit);
    this.holder = null;
    this.ridingFlag = false;
    // Stand her back up before handing her over, or she walks away lying down.
    this.ridePosture = 'seated';
    // …and wake her up, or she walks away with her eyes shut.
    this.sleeping = false;
    this.scriptedWalkSpeed = 0;
    this.model.root.rotation.x = 0;
    this.model.head.rotation.x = 0;
    // The sleeping pose lolls her head to one side; unloll it with the rest.
    this.model.head.rotation.z = 0;
    this.climbWave = 0;
    const velocity = exit.velocity;
    this.velocity.set(velocity?.x ?? 0, 0, velocity?.z ?? 0);
    this.verticalVelocity = velocity?.y ?? 0;
    this.position.set(spot.x, spot.y, spot.z);
    this.previousPosition.copy(this.position);
    this.resolvedFeet = Number.NaN;
    this.heldSideways.set(0, 0, 0);
    this.flightRefused.set(0, 0, 0);
    // The surface under her, not the height she is let go at: the slide's
    // little drop is gravity's to close, from the floor's own reference.
    this.groundHeight = spot.floor;
    // Moving, or let go above the floor: in the air, and gravity closes it.
    // Otherwise on her feet already — a put-down is a placing, not a drop.
    this.airborne = velocity !== undefined || spot.y > spot.floor + 1e-6;
    this.flying = false;
    this.jumpHeldFor = 0;
    if (exit.facing !== undefined) this.facingAngle = exit.facing;
    this.group.position.copy(this.position);
    faceOnGround(this.group, this.facingAngle);
    if (this.body) {
      this.body.setEnabled(true);
      this.placeBody();
      this.body.vUp = this.verticalVelocity;
    }
    // A ride hands back a fresh velocity of its own choosing; nothing about
    // the overlap she was in before it took over still applies.
    this.escorting = false;
    // Told last, standing where she was put down — see {@link watchRides}.
    for (const watcher of this.rideWatchers) watcher(null);
  }

  /**
   * **What she is asked to do this frame**: the stick (or keys, or a tap's
   * route) laid onto the camera's ground basis, so "up" is always
   * up-screen, and her walk eased towards it. Returns how hard the stick is
   * pushed; 0 is let go.
   */
  private steer(context: FrameContext): number {
    const { dt, input } = context;
    // --- intent -----------------------------------------------------------
    // Map stick/keys onto the camera's ground basis so "up" is always up-screen.
    this.moveDirection
      .set(0, 0, 0)
      .addScaledVector(this.camera.right, input.moveX)
      .addScaledVector(this.camera.forward, input.moveY);

    const inputLength = this.moveDirection.length();
    // A dash (`tapDash.ts`) is a multiple of the walk, and never slower than
    // the sprint she would otherwise have: a double-tapped "run there" keeps
    // its sprint on a journey too short to dash.
    const speedLimit =
      PLAYER_MAX_SPEED *
      Math.max(input.isDown('sprint') ? PLAYER_SPRINT_MULTIPLIER : 1, this.travelBoost) *
      this.speedMultiplier;

    if (inputLength > 1e-4) {
      this.desiredVelocity.copy(this.moveDirection).multiplyScalar(speedLimit);
    } else {
      this.desiredVelocity.set(0, 0, 0);
    }

    // --- acceleration -------------------------------------------------------
    // Scaled by the square of the dash, so a dash turns in the same *distance*
    // a walk does: the arc a change of direction swings through is speed ×
    // (speed / rate), and keeping it a walk's arc is what keeps her on the
    // route round a corner instead of swinging wide into whatever the route
    // went round. It also makes the run-up to a dash as quick as a walk's.
    const rate = (inputLength > 1e-4 ? PLAYER_ACCELERATION : PLAYER_DECELERATION) * this.travelBoost * this.travelBoost;
    approach(this.velocity, this.desiredVelocity, rate * dt);
    return inputLength;
  }

  /**
   * **A frame on her physics body** (#891). She asks; the body moves.
   *
   * Her walk ({@link steer}) and her hop or jet pack set what the body is
   * asked for, the character controller sweeps it through the world —
   * stopped by walls, stepped up onto anything knee-high, kept on the ground
   * going down a slope or a stair — and what it actually moved is her walk
   * from then on: walking into a wall stops her, landing stops her fall.
   * Being carried by a carriage or a deck, or moved out of the way of
   * something that moved into her, happens after everything has moved, in
   * the physics step ({@link settleOnBody}).
   */
  private updateOnBody(context: FrameContext, body: CharacterBody): void {
    const { dt, input } = context;
    this.syncBody();
    this.steer(context);
    this.previousPosition.copy(this.position);
    const speedBefore = Math.hypot(this.velocity.x, this.velocity.z);
    const wasFlying = this.flying;

    // --- hop, and — held past a beat — the jet pack --------------------------
    // One button does both, as ever: a tap is a hop from anything holding her
    // up, and still held after {@link JETPACK_HOLD_THRESHOLD} the hop becomes
    // a take-off where there is room to fly.
    const canFly = this.canFlyHere;
    let hopped = false;
    if (input.justPressed('jump') && body.supported && !this.flying) {
      body.vUp = JUMP_SPEED;
      this.jumpHeldFor = 0;
      hopped = true;
      this.spawnHopRing(this.position.y);
    }
    if ((hopped || !body.grounded) && !this.flying) {
      this.jumpHeldFor = input.isDown('jump') ? this.jumpHeldFor + dt : 0;
      if (canFly && this.jumpHeldFor >= JETPACK_HOLD_THRESHOLD) this.flying = true;
    }
    if (this.flying && !canFly) this.flying = false;
    // The pack, held: climb, easing off into the ceiling over her own ground.
    // Let go: gravity, exactly as if there were no pack at all.
    const thrusting = this.flying && input.isDown('jump');
    if (thrusting) {
      const headroom = clamp01((this.flyCeiling - this.hopClearance) / FLY_CEILING_EASE);
      body.vUp = approachScalar(body.vUp, FLY_RISE_SPEED * headroom, FLY_VERTICAL_ACCELERATION * dt);
    }

    // --- the move -------------------------------------------------------------
    body.velocity.set(this.velocity.x, 0, this.velocity.z);
    body.move(dt, thrusting ? 0 : GRAVITY);
    this.position.copy(body.feet);
    this.bodyAt.copy(this.position);
    this.verticalVelocity = body.vUp;

    // Keep what she moved: the body's walk, along the ground, at the speed it
    // carried her and in the direction it went. A wall takes speed away and
    // never adds it.
    this.blockedValue = false;
    if (dt > 0) {
      const moved = body.velocity.length();
      const across = Math.hypot(body.velocity.x, body.velocity.z);
      this.blockedValue = speedBefore > 1 && moved < speedBefore * 0.5;
      if (moved <= speedBefore + 1e-6) {
        const scale = across > 1e-9 ? moved / across : 0;
        this.velocity.set(body.velocity.x * scale, 0, body.velocity.z * scale);
      }
    }

    // --- where she is: on the ground, or how high over it ---------------------
    this.airborne = !body.grounded;
    let hopHeight = 0;
    if (this.airborne) {
      const drop = body.drop(LOOK_DOWN);
      hopHeight = Number.isFinite(drop) ? drop : LOOK_DOWN;
      this.groundHeight = this.position.y - hopHeight * body.up.y;
      this.airborneFor += dt;
      this.wornJetpack?.setThrust(this.flying ? (thrusting ? 1 : FLY_IDLE_THRUST) : 0);
    } else {
      this.groundHeight = this.position.y;
      this.sinceLanding = this.airborneFor > 0.1 ? 0 : this.sinceLanding + dt;
      this.airborneFor = 0;
      if (wasFlying) this.spawnHopRing(this.position.y);
      this.flying = false;
      this.jumpHeldFor = 0;
      this.flightHighest = this.position.y;
      this.wornJetpack?.setThrust(0);
    }
    this.hopClearance = hopHeight;
    this.group.position.copy(this.position);
    this.poseFrame(context, hopHeight);
  }

  /**
   * Has something other than her body moved her since the body last put her
   * somewhere — a ride's pose, a space change writing `position` straight?
   * Then that is where she is: the body is stood there, at rest.
   */
  private syncBody(): void {
    const body = this.body;
    if (!body) return;
    if (!body.isEnabled) body.setEnabled(true);
    if (this.bodyAt.distanceToSquared(this.position) > 1e-10 || Number.isNaN(this.bodyAt.x)) this.placeBody();
  }

  update(context: FrameContext): void {
    const { dt, input } = context;

    // Before the ride check, so a rainbow started on the ground still finishes
    // if you hop straight onto something. Dust settles on the same terms — the
    // puffs from her last stride should not freeze in mid-air because she
    // stepped onto the escalator.
    this.hopRings.update(dt);
    this.dust.update(dt);
    this.walkStepping = false;

    if (this.ridingFlag) {
      // The ride positions us; all we do is hold a suitably delighted pose.
      //
      // The ride pose itself is applied *inside* `animate`, not after it — see
      // the end of that method for why the difference cost this project three
      // days. Calling it out here, after `animate` returned, made it the last
      // writer of `body.rotation.x` and silently deleted the Rail Race's entire
      // pose from the screen.
      this.wornJetpack?.setThrust(0);
      if (this.ridePosture === 'walking') {
        // A sequence is walking her rather than carrying her. Her *position*
        // still arrives through `setRidePose`, like any ride; her *pose* is the
        // ordinary walk cycle, driven through the very same `gait`/`walkPhase`
        // pair her own movement writes below — the two lines are deliberately
        // identical to the ones in the movement path, so the game has one walk
        // and not a second copy of it that can drift out of step.
        this.gait = damp(this.gait, clamp01(this.scriptedWalkSpeed / PLAYER_MAX_SPEED), 0.07, dt);
        this.walkPhase += this.scriptedWalkSpeed * PLAYER_BOB_CYCLES_PER_METRE * TAU * dt;
        if (this.walkPhase > TAU) this.walkPhase -= TAU;
        // No `applyRidePose` call here, and that is the merge of #223 talking:
        // `animate` is now the one place the ride pose is applied, at its very
        // end. A second call out here would be the last writer of
        // `body.rotation.x` again — the exact thing that deleted the Rail
        // Race's pose from the screen. It happened to be harmless for this
        // branch (`applyRidePose` returns immediately for `'walking'`, which is
        // what keeps the walk cycle `animate` just wrote), but a no-op that
        // contradicts the comment above it is a trap for the next reader.
        this.animate(context, 0);
        return;
      }
      // The ride positions us; all we do is hold a suitably delighted pose.
      this.gait = damp(this.gait, 0, 0.1, dt);
      this.animate(context, 0);
      return;
    }

    if (this.body) {
      this.updateOnBody(context, this.body);
      return;
    }

    const inputLength = this.steer(context);

    // --- horizontal movement + collision ------------------------------------
    this.previousPosition.copy(this.position);
    // `resolveMovement`, not `resolve`: it walks the step in sub-steps short
    // enough that nothing solid can be crossed without ever being overlapped.
    // At `MAX_FRAME_DELTA` a sprint covers 0.93 m in one frame — wider than a
    // garden wall's whole footprint — and the plain point test would let her
    // land beyond the middle and then be pushed out the *far* side, through
    // the wall, at any height. See `Collision.ts`'s `resolveMovement`. At any
    // ordinary frame rate the step is short enough that this is the old single
    // `resolve` call, unchanged, so the walk feels exactly as it did.
    //
    // `hopClearance` (this jumper's height above local ground, as of last
    // frame) lets a wall the player has jumped above stop pushing back — see
    // Collision.ts. Grounded, it's 0, so every wall blocks exactly as before.
    // Passing `dt` is what lets a *deep* overlap (spawned or stepped inside
    // something) resolve as a gentle, capped escort rather than a one-frame
    // shove — see `Collision.ts`'s `MAX_DEPENETRATION_SPEED` (design feedback
    // #17, "the fling"). Ordinary shallow contact against a wall is
    // unaffected and stays exactly as crisp as before. `dt` is shared out
    // among the sub-steps, so the escort still moves at the same metres per
    // second and the latch below still sees the same escort it always did.
    // --- the ground sample rides the same sub-steps (#358) -------------------
    // The lateral sub-stepping above stops a long frame carrying her *through*
    // a wall. Sampling the ground once, at the end of that whole movement, let
    // a long frame carry her *through the deck she is walking up* — the same
    // bug on the other axis, and the reason a steep ramp was unclimbable
    // rather than merely steep.
    //
    // `WalkSurfaces.sample` will not hand back a surface more than
    // `BUILDING_STEP_UP` above the height it is asked from. Asked once per
    // frame, that ceiling has to cover the *whole* frame's climb — 0.925 m of
    // travel at `MAX_FRAME_DELTA` on a sprint — so a slope steeper than about
    // half simply stopped being found, and she got the terrain far below
    // instead and fell. Asked once per sub-step, with each answer becoming the
    // height the next one is asked from, the same rule applies to each short
    // piece instead: she *follows* the surface up, the way she has always
    // followed it laterally past walls.
    //
    // This is emphatically not a weakening of the step-up rule — it is applied
    // more often, at a finer grain, and never relaxed. A genuine discontinuity
    // (a deck edge, a wall top) is still a single sub-step's jump and is still
    // rejected exactly as before, which is what keeps her from climbing things
    // she should not.
    //
    // Airborne she is not following any surface, so the reference is her own
    // height and the last sub-step's answer is the one used — identical to
    // the single end-of-frame sample this replaced.
    //
    // **The reference travels with her at her own distance from the planet's
    // centre** (#643). It is a height in the column she was standing in; asked
    // unchanged in the next column it would be a point below or above her foot
    // by the sub-step times the sine of the lean, and the step-up reach would
    // spend that on the planet instead of the ramp. `carryReference` is the
    // identity indoors, so the castle and the hotel are untouched.
    //
    // **And in the air her own height travels with her the same way — a jump
    // is a jump everywhere.** Gravity pulls along world `y`, and a flight that
    // kept its world `y` while she moved in plan rose off a ground falling
    // away under her by the sine of the lean. Measured with `playerSim.mts` on
    // the bare planet, a sprint-jump outwards reached 2.37 m over the ground
    // at 44 m from the middle of the park, 2.84 m at 60 m and 3.1 m beyond
    // 70 m, against 1.23 m in the middle, and inwards less every metre out.
    // On screen the rig is turned to the local up (`eyeForFocus`), so that
    // read as a jump that floats one way and not the other — and no guard can
    // be taller than she can reach while her reach depends on where she
    // stands. Carried, a sprint-jump reaches 1.10–1.41 m everywhere, in every
    // direction; what spread is left is the damped height's lag over the
    // ground on a run downhill (see the take-off below), inside every guard's
    // margin.
    // --- a frame already in the air: its vertical work, before the step -----
    // **A hop on a ball runs along the planet's up, not along world `y`**
    // (`entities/movement/gravity.ts` owns the whole of it). Along `y` at the
    // park's rim it reached `cos θ` of its height, 30 % short, and leaned
    // `apex · sin θ` towards the middle of the park in her own frame — and a
    // solid drawn leaning with the planet (#832) met her side as she fell
    // straight down past it.
    //
    // So in flight the frame's vertical work comes first: thrust or gravity,
    // then the rise in her own column (`riseInColumn`, the head stopped at an
    // underside as ever), and its sideways half (`flightSideways`) goes into
    // the one collision step below with the walk, which is handed the rise as
    // `deltaY` so a leaning solid's section sweeps past her in the same pieces
    // she moves sideways in. Everything this frame asks after the step — a
    // crack floor, the landing, the fall test — then sees her on the radial
    // line. Semi-implicit Euler, gravity before the move, as always.
    //
    // The frame she leaves the ground on is the exception: it rises after its
    // step, in the airborne block below, exactly as it always did, so a jump
    // takes off on the frame it is pressed; its sideways half waits for the
    // next step in `heldSideways`.
    const inFlight = this.airborne;
    // **The one owner of "is the pack pushing her up this frame".** Held:
    // climb. Released: gravity, exactly as if there were no pack at all — that
    // absence *is* "come down", there is nothing else to press.
    const thrusting = inFlight && this.flying && this.canFlyHere && input.isDown('jump');
    this.flightStep.set(0, 0, 0);
    if (inFlight) {
      // Her real height above her own ground, so the pack's ceiling is the
      // same height everywhere in the park; one frame stale, as `hopClearance`
      // always is, and imperceptible against a ceiling ease.
      this.fall(dt, thrusting, this.hopClearance);
      // Stopped at the surface she is falling to (`fallStoppedAt`): never
      // past it and back up her column, inside a leaning solid's face.
      this.rise(dt, this.groundHeight, this.groundAhead(dt));
      // The clearance the step is asked at is this frame's: her `y` has
      // already risen, and a wall judged from last frame's height would go
      // solid a frame early on the way down.
      this.hopClearance = Math.max(0, this.hopClearance + this.risen);
    }
    // The walk, from the real ground she covers to the chart metres the step
    // takes (`chartStep`): walking outward near the rim she covered about 1.5x
    // the ground she was asked to. The flight's sideways half is a
    // displacement, not an arc, and is added after the conversion.
    chartStep(this.position.x, this.position.y, this.position.z, this.velocity.x * dt, this.velocity.z * dt, this.walkStep);
    this.carriedSideways.copy(this.heldSideways).add(this.flightStep);
    this.heldSideways.set(0, 0, 0);
    if (inFlight) this.returnRefused(this.carriedSideways);
    else this.flightRefused.set(0, 0, 0);
    const stepFromX = this.position.x;
    const stepFromZ = this.position.z;
    const following = !this.airborne;
    const reference = this.moveStart();
    // --- stepping up onto a solid --------------------------------------------
    // A solid's top within one step of the surface she stands on is climbed
    // exactly as a deck of that height is — walking into a 0.44 m bench puts
    // her on it, as walking into the castle's porch always did. Only while she
    // is walking *into* one (`walkingOntoStep` looks just past her front edge),
    // so walking past a bench she brushes its side instead of sinking into it.
    // The reach is the sampler's own, asked from the same carried reference
    // the sampler below is asked from, so every top the lateral rule lets her
    // climb onto is a top she is then stood on.
    // Judged from where her body meets the face, on the level she walks
    // (`walkingOntoStep`'s `feetAt`): the point the auto-hop judges it from.
    this.stepFeet.set(this.position.x, reference, this.position.z);
    const stepping =
      following &&
      inputLength > 1e-4 &&
      walkingOntoStep(
        this.collision,
        this.position.x,
        this.position.z,
        this.moveDirection.x / inputLength,
        this.moveDirection.z / inputLength,
        reference,
        undefined,
        undefined,
        this.feetFromStep,
        // As far as this stride will carry her: a dash stride is longer than the hand's breadth past her front edge.
        stepLookahead(Math.hypot(this.velocity.x, this.velocity.z) * dt),
      );
    this.walkStepping = stepping;
    // The walk in chart metres, and whatever sideways half of flight this
    // frame carries; in the air the ground is asked from where her feet began
    // the frame (`followSample`), the rise having already happened.
    const { clearedWall, escorting, corrected } = this.resolveMove(
      this.walkStep.x + this.carriedSideways.x,
      this.walkStep.z + this.carriedSideways.z,
      dt,
      stepping,
      this.followSample,
      this.airborne ? this.previousPosition.y : this.groundHeight,
    );

    let groundY = this.moveGroundY;
    if (inFlight) this.keepRefused(this.position.x - stepFromX - this.walkStep.x, this.position.z - stepFromZ - this.walkStep.z);

    // An escort runs until the pushing stops, not until it goes quiet.
    //
    // `escorting` is true only while *this frame's* correction is deeper than
    // ordinary contact, and the last frames of any escort are shallow by
    // definition — the overlap is nearly gone, which is the point of it. So
    // the flag drops while the mover is still being pushed, and the frame it
    // drops on gets its correction banked as velocity after all.
    //
    // That is the wall fling ("jumping over walls the player sometimes gets a
    // burst of extreme speed"): a wall the jump only just clears stops being
    // solid at the apex, goes solid again under her on the way down while she
    // is inside its footprint, and the resulting escort's tail is still ~0.4 m
    // — a hair under `SHALLOW_OVERLAP`, so it is called ordinary contact and
    // read back as ~25 m/s against a walking pace of 7.4. Same feedback loop
    // as design feedback #17, entered through the door the #17 fix left open.
    //
    // Latching until `corrected` goes false closes it: the whole escort, deep
    // frames and shallow tail alike, is treated as the external nudge it is.
    this.escorting = corrected && (escorting || this.escorting);

    // Trust the resolved position over the intended one, so walking into a wall
    // actually kills the momentum instead of grinding against it — but never
    // while an escort is running: that distance is an external nudge, not
    // something achieved under her own power. Leaving velocity alone lets it
    // simply decelerate normally, as if nothing solid were there at all.
    this.blockedValue = false;
    if (dt > 0 && !this.escorting) {
      const previousSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      // Her walk only, and in real ground metres: the flight's sideways half
      // comes back out (banked as walking speed, the input smoothing would
      // fight it on the way up and again on the way down), and the chart step
      // goes back through `realStep` — read a chart delta back as a real speed
      // and `chartStep` compresses it again next frame, a decay to a crawl.
      realStep(
        this.position.x,
        this.position.y,
        this.position.z,
        this.position.x - this.previousPosition.x - this.carriedSideways.x,
        this.position.z - this.previousPosition.z - this.carriedSideways.z,
        this.walkBack,
      );
      const derivedX = this.walkBack.x / dt;
      const derivedZ = this.walkBack.z / dt;
      // Something solid took most of this step away. Read by a dash
      // (`TapNavigator`), which then walks until it is past whatever it met.
      this.blockedValue = previousSpeed > 1 && Math.hypot(derivedX, derivedZ) < previousSpeed * 0.5;
      // Second line of defence, and an invariant worth stating outright:
      // being blocked is a *constraint*, so it can only ever take speed away.
      // If a resolved position ever implies she came out of a collision going
      // faster than she went in, that is not her walking into a wall, whatever
      // produced it — so decline it rather than launch a six-year-old across
      // the park. Never fires on ordinary contact, where the correction can
      // only undo part of the step that caused it.
      if (Math.hypot(derivedX, derivedZ) <= previousSpeed) {
        this.velocity.x = derivedX;
        this.velocity.z = derivedZ;
      }
    }

    // A step down off anything — a wall's top, a bush, the edge of a deck —
    // into a crack she does not fit is not taken (`dropWedges`): the edge
    // holds her on what she was standing on, as a ledge over a gap too narrow
    // to step into would. Nor onto a ledge she would be pushed off, into such
    // a crack (`dropWedges` follows the push, with her own feet's sampler).
    // And on the level: a walk that ends wedged — pressed into a slot between
    // a wall's end and a lamp post — is not taken either, unless she was
    // wedged already (then any way out is hers).
    //
    // Held where the frame began — unless she was wedged there already: a
    // hold that puts her back into a wedge is no hold, and the push out of it
    // `resolve` gave her is hers, at the height she stands (seed 6: come down
    // on a bush's edge against a sky cruiser pylon, the hold put her back
    // into the pylon every frame the push took her out of it).
    // And no edge is gone over by coasting: with nothing asked of the stick
    // she stops at a top's edge rather than sliding off it on her own
    // momentum. Walked up onto the station bench at a run and let go, she
    // carried on over its back and down (QA on PR #742) — its seat is half a
    // metre deep, under her stopping distance; a child who lets go has
    // stopped, and walking on off it is hers to ask for.
    const coastingOff = inputLength <= 1e-4 && !this.escorting && groundY < this.groundHeight - STEP_DOWN_ASKED;
    if (
      !this.airborne &&
      ((groundY < this.groundHeight - STEP_DOWN_ASKED && dropWedges(this.collision, this.position.x, this.position.z, groundY, this.groundHeight, this.feetAt)) ||
        coastingOff ||
        this.walksIntoWedge(groundY))
    ) {
      if (wedgeDepth(this.collision, this.previousPosition, this.groundHeight) <= WEDGE_DEPTH) {
        this.position.x = this.previousPosition.x;
        this.position.z = this.previousPosition.z;
        this.velocity.x = 0;
        this.velocity.z = 0;
      }
      groundY = this.groundHeight;
    }
    // Walk off the edge of a deck — or over one of the shafts inside the big
    // building — and the surface under your feet drops away. Start falling.
    // Her height over it is radial (`altitudeAbove`): a `y` difference
    // over-reads by `1 / cos θ` near the rim, 1.4x, and spent
    // `FALL_THRESHOLD`'s forgiveness on the planet's lean.
    if (!this.airborne && altitudeAbove(this.position.x, this.position.y, this.position.z, groundY) > FALL_THRESHOLD) {
      this.airborne = true;
      this.verticalVelocity = 0;
    }

    // --- auto-hop (design feedback #30e) -------------------------------------
    // Walking into a jumpable wall — most naturally via tap-to-move, which
    // steers exactly like a thumbstick held down (see `TapNavigator`) — used
    // to just stop there. A short lookahead in the direction actually being
    // walked asks `Collision.ts` the same question the button already
    // answers: "would a jump from here clear what's in the way?" Only
    // `autoHoppable` colliders count — the garden's wooden and stone walls,
    // registered that way in `Scenery.ts` — so this can never fire for the
    // fountain rim, a deck edge (which isn't a collider at all) or a wall
    // too tall to clear; manual jump is completely untouched.
    let autoHopWanted = false;
    if (!this.airborne && inputLength > 1e-4) {
      const inverse = 1 / inputLength;
      this.hopProbe
        .copy(this.position)
        .addScaledVector(this.moveDirection, AUTO_HOP_LOOKAHEAD * inverse);
      // Judged from her feet: a top within a step of them is a step, and the
      // wall she stands on is no height at all (`CollisionWorld.hopsOver`).
      this.hopFeet.set(this.position.x, groundY, this.position.z);
      // …and from where she will meet the face, on the level she walks:
      // the decision a face gets must not move with the frame clock.
      autoHopWanted = this.collision.wouldAutoHopClear(this.hopProbe, PLAYER_RADIUS, JUMP_APEX_HEIGHT, this.hopFeet, this.feetFromHop);
    }

    // --- hop, and — held past a beat — the jet pack --------------------------
    // One button does both; see "THE JET PACK" above. A tap is the ordinary
    // hop, unconditionally, pack or no pack: `canFlyHere` is never consulted
    // here. Only whether it is *still* held once {@link JETPACK_HOLD_THRESHOLD}
    // has passed decides whether that hop turns into a take-off.
    const canFly = this.canFlyHere;
    if ((input.justPressed('jump') || autoHopWanted) && !this.airborne) {
      // She leaves the ground from the ground. Her drawn height is damped and
      // lags *below* the surface on a climb, and a jump started from there was
      // still under it after its first frame and landed at once: sprinting up
      // the planet's lean, a jump did nothing anywhere past about 38 m from
      // the middle of the park (walking, past about 55 m). Running downhill
      // the lag is *above* the surface, and that is left alone: snapping her
      // down would dip her at the start of every such jump, for at most
      // 0.18 m of reach (a sprint at the park's outer edge).
      if (this.position.y < groundY) this.position.y = groundY;
      this.verticalVelocity = JUMP_SPEED;
      this.airborne = true;
      this.jumpHeldFor = 0;
      this.spawnHopRing(groundY);
    }
    if (this.airborne && !this.flying) {
      this.jumpHeldFor = input.isDown('jump') ? this.jumpHeldFor + dt : 0;
      if (canFly && this.jumpHeldFor >= JETPACK_HOLD_THRESHOLD) {
        // No snap to climbing speed: she is already moving, mid-hop, and
        // `approachScalar` below eases the existing velocity towards the
        // climb target exactly as it eases any other change of heart in the
        // air. The take-off is the hop that never came back down.
        this.flying = true;
      }
    }

    let hopHeight = 0;
    if (this.airborne) {
      // Where her feet were before this frame's rise, in the column she is in
      // now — what a crack floor asks she came down past. In flight the rise
      // came before the step and the step carried her across at her own
      // distance from the planet's centre, so her pre-rise height is carried
      // the same way (`carryReference`).
      let before: number;
      if (inFlight) {
        before = carryReference(this.previousPosition.x, this.previousPosition.z, this.previousPosition.y, this.position.x, this.position.z);
      } else {
        // The frame she left the ground on — a hop pressed, or a walk off an
        // edge: its vertical work here, after the step, as it always was, and
        // its sideways half held for the next step.
        before = this.position.y;
        this.fall(dt, false, 0);
        this.rise(dt, groundY, groundY);
        this.heldSideways.add(this.flightStep);
      }
      groundY = this.comeDownOn(before, groundY);
      if (landsOn(this.position.x, this.position.y, this.position.z, groundY, this.unspentFall)) {
        // The landing: onto the surface in her column — back up onto one she
        // overshot (a top the step brought her over), or down by no more than
        // the fall this frame held back (`landsOn`). An overshoot was along the
        // up, so its sideways half has been carried already (or is held); the
        // give-back returns it on the next step — without it every hop at the
        // rim drifted outward (#621: 0.0319 m). Down onto it gives back nothing.
        this.heldSideways.add(
          flightSideways(this.position.x, this.position.y, this.position.z, groundY, -this.risen, this.giveBack),
        );
        this.position.y = groundY;
        this.verticalVelocity = 0;
        this.airborne = false;
        if (this.flying) {
          this.flying = false;
          // And a rainbow on the way back in, so landing is an event too.
          this.spawnHopRing(groundY);
        }
      }
      hopHeight = Math.max(0, altitudeAbove(this.position.x, this.position.y, this.position.z, groundY));
      this.wornJetpack?.setThrust(this.flying ? (thrusting ? 1 : FLY_IDLE_THRUST) : 0);
    } else {
      this.wornJetpack?.setThrust(0);
      this.flightHighest = this.position.y;
      // Damp onto the ground so walking over the gentle hills isn't jittery.
      // The half-life is a shared constant, not a literal: it sets how far
      // behind the ground this height lags on a climb, and so how steep a
      // slope the park is allowed to build — see its own note, and the
      // sprint-climb budget in `everyBridgeIsWalkableAndReachable`.
      this.position.y = damp(this.position.y, groundY, PLAYER_HEIGHT_DAMP_HALF_LIFE, dt);
    }
    // Squeezed after all of that — between two lamp posts and a wall's end —
    // she is at the nearest place she fits (`nearestFit`): on her feet, on
    // her own floor's level, never over a drop or up onto a top.
    if (this.airborne) nearestFit(this.collision, this.position, this.position.y);
    else {
      this.levelGroundY = groundY;
      if (nearestFit(this.collision, this.position, groundY, this.levelWithGround)) groundY = this.groundAt(this.position.x, this.position.z, groundY);
    }
    this.hopClearance = hopHeight;
    // Next frame's sampling reference: the surface she is on, not the damped
    // height she is drawn at. See `groundHeight`.
    this.groundHeight = groundY;

    // --- a wedge lets go of her ---------------------------------------------
    // Stood inside something solid, frame after frame, is a wedge (see
    // `WEDGE_SECONDS`). QA on PR #721 hopped her into a pocket behind the
    // lobby café's tables, and `check:hotel`'s probe 33, written to find every
    // such place, found wedges in four of the hotel's six rooms: the gap
    // behind a bathroom's pan and basin, behind a gallery sofa. Walking cannot
    // get her out of one, and on a phone a hop cannot either — the button has
    // no direction. So once it has held her for `WEDGE_SECONDS` she is put down
    // through the one rule (`world/dismount.ts`): the nearest spot her body is
    // clear and she can walk out of. On her feet only — mid-hop she may pass
    // through a prop's footprint on her way over it.
    // A landing is coming down from a real hop or drop — not the instant
    // re-landing of a put-down (`launch(0)`), which is no time in the air.
    if (this.airborne) {
      this.airborneFor += dt;
    } else {
      this.sinceLanding = this.airborneFor > 0.1 ? 0 : this.sinceLanding + dt;
      this.airborneFor = 0;
    }
    // Inside a body below its top — and above its base, her whole height asked,
    // as `resolve` asks it: standing on a solid's top is standing, not a wedge.
    // Nor is leaning on one within a step of where she stands: that is a step
    // she walks up onto (`resolve`'s 'stepped'), not a gap she is caught in —
    // pressed into the corner between the suite's wall and a pet bed (0.41 m),
    // the two pushes leave her 0.11 m into the bed, and she walks out of it.
    // (`standing.ts`'s `wedgeDepth`: the one owner, which the census asks too.)
    const wedged = this.airborne ? 0 : wedgeDepth(this.collision, this.position, groundY);
    if (wedged > WEDGE_DEPTH) {
      if (this.wedgedFor === 0) this.wedgeTookHold = this.sinceLanding;
      this.wedgedFor += dt;
      if (this.wedgedFor >= this.wedgeWait) {
        this.wedgedFor = 0;
        this.wedgeRescues += 1;
        this.lastWedge = {
          x: this.position.x,
          y: this.position.y,
          z: this.position.z,
          depth: wedged,
          afterLanding: this.wedgeTookHold,
        };
        this.teleportTo(this.position.x, groundY, this.position.z);
        // Nowhere within reach: the rule has said so and left her be. Wait
        // longer before asking again — see `WEDGE_RETRY_MAX_SECONDS`.
        this.wedgeWait = this.lastPutDown?.found === false ? Math.min(this.wedgeWait * 2, WEDGE_RETRY_MAX_SECONDS) : WEDGE_SECONDS;
      }
    } else {
      this.wedgedFor = 0;
      this.wedgeWait = WEDGE_SECONDS;
    }
    // --- a hover lets go of her too ({@link HOVER_SECONDS}) ------------------
    if (this.airborne && !this.flying) {
      this.landedFor = 0;
      const p = this.position;
      // Her height is her altitude over the ground in her own column, never a
      // world-y difference between two columns (mostly planet, not height).
      if (this.hoverFor === 0 || Math.hypot(p.x - this.hoverAt.x, p.z - this.hoverAt.z) > HOVER_SPAN || Math.abs(altitudeAt(p.x, p.y, p.z) - altitudeAt(this.hoverAt.x, this.hoverAt.y, this.hoverAt.z)) > HOVER_SPAN) {
        this.hoverAt.copy(p);
        this.hoverFor = dt;
        this.hoverPushedFor = corrected ? dt : 0;
      } else {
        this.hoverFor += dt;
        if (corrected) this.hoverPushedFor += dt;
      }
      if (this.hoverFor >= HOVER_SECONDS && this.isHover(this.hoverPushedFor, this.hoverFor)) {
        this.hoverFor = 0;
        this.hoverPushedFor = 0;
        this.wedgeRescues += 1;
        this.lastWedge = { x: p.x, y: p.y, z: p.z, depth: 0, afterLanding: this.sinceLanding };
        this.teleportTo(p.x, groundY, p.z);
      } else if (this.hoverFor >= HOVER_SECONDS) {
        // A second in the air with nothing pushing her: no hover. Judged
        // afresh from here, so hopping on the spot never dilutes a real one.
        this.hoverFor = 0;
        this.hoverPushedFor = 0;
      }
    } else {
      this.landedFor += dt;
      if (this.landedFor >= HOVER_LANDED_SECONDS || this.flying) {
        this.hoverFor = 0;
        this.hoverPushedFor = 0;
      }
    }

    // A little sparkle the moment the jump actually carries her over a wall's
    // footprint, rather than every frame she's above it.
    if (clearedWall && !this.wasClearingWall) this.spawnClearPoof();
    this.wasClearingWall = clearedWall;

    this.group.position.copy(this.position);
    this.poseFrame(context, hopHeight);
  }

  /** Her facing, her gait and her pose, from how she moved this frame — the same on either engine. */
  private poseFrame(context: FrameContext, hopHeight: number): void {
    const { dt } = context;
    // --- facing -------------------------------------------------------------
    const planarSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (planarSpeed > 0.35) {
      const target = Math.atan2(this.velocity.x, this.velocity.z);
      this.facingAngle = turnTowards(this.facingAngle, target, PLAYER_TURN_SPEED * dt);
    }
    // She stands perpendicular to the ground she is on, which out in the park
    // means leaning away from its centre. `facingAngle` is still the only thing
    // that means "which way is she pointing" — the trig at `forwardX`/`forwardZ`
    // and the camera's screen basis both read it, and neither can read it back
    // off `group.rotation` any more. Indoors this is a plain yaw and nothing
    // else.
    faceOnGround(this.group, this.facingAngle);

    // --- animation ----------------------------------------------------------
    this.gait = damp(this.gait, clamp01(planarSpeed / PLAYER_MAX_SPEED), 0.07, dt);
    // The legs stop speeding up at `DASH_CADENCE_SPEED`; past it each stride
    // covers more ground. Below it — every walk and sprint — this is the
    // stride-locked cycle it always was.
    this.walkPhase += Math.min(planarSpeed, DASH_CADENCE_SPEED) * PLAYER_BOB_CYCLES_PER_METRE * TAU * dt;
    if (this.walkPhase > TAU) this.walkPhase -= TAU;
    // How far past a sprint she is going, as a share of a sprint: 0 at a
    // sprint and below, 1 at twice a sprint and above. Only a dash gets there.
    const sprintSpeed = PLAYER_MAX_SPEED * PLAYER_SPRINT_MULTIPLIER;
    this.dashLean = damp(this.dashLean, clamp01((planarSpeed - sprintSpeed) / sprintSpeed), 0.08, dt);

    this.spawnRunningDust();

    // The pose is drawn once a frame, not once a stride: during a dash
    // `FrameStrides` clears {@link poseThisUpdate} on every stride but the
    // last, and the time those strides took is handed to the one that draws.
    this.poseSeconds += dt;
    if (this.poseThisUpdate) {
      this.animate(context, hopHeight, this.poseSeconds);
      this.poseSeconds = 0;
    }
  }

  /** Renames the character and rebuilds the floating label. */
  setName(name: string): void {
    gameStore.setPlayerName(name);
    this.label.setName(gameStore.get().player.name);
  }

  dispose(): void {
    this.label.dispose();
    this.hopRings.root.removeFromParent();
    this.hopRings.dispose();
    this.dust.root.removeFromParent();
    this.dust.dispose();
  }

  // -------------------------------------------------------------- internals

  /**
   * Drops a rainbow ring at the feet, in world space.
   *
   * The effect group is parented lazily to whatever holds the player — the
   * scene, in practice — because a `Player` is constructed before it is added to
   * anything, and rings pinned to the character would ride around with her.
   */
  private spawnHopRing(groundY: number): void {
    const world = this.group.parent;
    if (!world) return;
    if (this.hopRings.root.parent !== world) world.add(this.hopRings.root);
    this.hopRings.burst(this.position.x, groundY, this.position.z);
  }

  /**
   * A dinky puff at wall-top height the instant a jump clears a wall.
   *
   * Reuses the hop rainbow's own pool at low strength rather than building a
   * second effect — it is already a free-floating, ground-agnostic ring, so
   * bursting it at the current (elevated, mid-air) position just works.
   */
  /**
   * One puff of dust per footfall, while she is running.
   *
   * Tied to `walkPhase` rather than to a timer, because `walkPhase` is what
   * the legs are already swinging on — so the dust lands in time with her
   * feet, and speeds up and slows down with her instead of ticking along at
   * its own rate beside her. `walkPhase` runs 0…TAU per stride cycle and
   * wraps, so a change in `floor(phase / DUST_STRIDE)` is one step of that
   * cycle; the wrap from the top of the range back to 0 counts as one of them.
   *
   * At {@link DUST_STRIDE} = π/2 that is four steps a cycle, two per foot.
   * Halving `step` recovers which foot it is, so a foot's pair of puffs both
   * come off the same heel.
   *
   * Only while she {@link isRunning} — which is also why it is not while
   * airborne (dust comes off the ground, and there is none up there) and not
   * while riding (her feet are not doing the moving). That getter is the one
   * owner of the rule; this asks it rather than restating it.
   *
   * The early return comes **after** the walk-phase bookkeeping, never before
   * it: `previousWalkPhase` has to follow her on walking frames too, or the
   * first frame of a sprint would compare against a phase left over from her
   * last run and drop a puff with no footfall under it.
   *
   * Allocates nothing. The trig is on `facingAngle`, which is already the
   * direction she is actually pointing, so the puffs come off her heels rather
   * than out of her velocity vector during a turn.
   */
  private spawnRunningDust(): void {
    const previous = this.previousWalkPhase;
    this.previousWalkPhase = this.walkPhase;

    if (!this.isRunning) return;
    const step = Math.floor(this.walkPhase / DUST_STRIDE);
    if (step === Math.floor(previous / DUST_STRIDE)) return;

    const world = this.group.parent;
    if (!world) return;
    if (this.dust.root.parent !== world) world.add(this.dust.root);

    // `facingAngle` is measured so that forward is (sin, cos); behind is the
    // negative of that, and the sideways axis is the perpendicular.
    const forwardX = Math.sin(this.facingAngle);
    const forwardZ = Math.cos(this.facingAngle);
    // Alternate feet, so two lines of dust trail her rather than one — per
    // foot, not per puff, which is why `step` is halved first.
    const side = Math.floor(step / 2) % 2 === 0 ? 1 : -1;

    this.dust.puff(
      this.position.x - forwardX * DUST_TRAIL + forwardZ * DUST_STANCE * side,
      this.position.y + 0.08,
      this.position.z - forwardZ * DUST_TRAIL - forwardX * DUST_STANCE * side,
      -forwardX,
      -forwardZ,
    );

    // She has done the thing. Idempotent and cheap after the first time — see
    // `discoverSecret` on why this is not a flag kept out here.
    discoverSecret('secret.dust');
  }

  private spawnClearPoof(): void {
    const world = this.group.parent;
    if (!world) return;
    if (this.hopRings.root.parent !== world) world.add(this.hopRings.root);
    this.hopRings.burst(this.position.x, this.position.y - 0.05, this.position.z, 0.4);
  }

  /** One frame's change of her speed along the up in the air: the pack's climb while it is held, gravity otherwise. */
  private fall(dt: number, thrusting: boolean, altitude: number): void {
    if (!thrusting) {
      this.verticalVelocity -= GRAVITY * dt;
      return;
    }
    // Ease off into the ceiling instead of stopping dead against it.
    const headroom = clamp01((this.flyCeiling - altitude) / FLY_CEILING_EASE);
    this.verticalVelocity = approachScalar(this.verticalVelocity, FLY_RISE_SPEED * headroom, FLY_VERTICAL_ACCELERATION * dt);
  }

  /**
   * One frame of vertical motion in the air, along the planet's up: the rise
   * in her own column (`riseInColumn`), her head stopped at an underside
   * (`riseUnder`, its one owner) and her feet at the surface she is falling
   * to (`fallStoppedAt`: the lower of `groundHere` and `groundAhead`), and the
   * sideways half of what that actually travelled into {@link flightStep} for
   * a step to carry. See `entities/movement/gravity.ts`.
   */
  private rise(dt: number, groundHere: number, groundAhead: number): void {
    const { x, y: before, z } = this.position;
    const asked = this.verticalVelocity * dt;
    const intended = fallStoppedAt(x, before, z, asked, groundHere, groundAhead);
    this.unspentFall = intended - asked;
    this.verticalVelocity = riseUnder(this.collision, this.position, this.verticalVelocity, riseInColumn(x, before, z, intended), KID_HEIGHT);
    this.risen = radialTravel(x, before, z, this.position.y, intended);
    flightSideways(x, before, z, this.position.y, intended, this.flightStep);
  }

  /**
   * The surface under where this frame's step is taking her (`aheadOf`),
   * asked from her feet carried there as the step's own sampler asks it: half
   * of what her fall stops at (`fallStoppedAt`). **Handed back in her own
   * column**, at the same distance from the planet's centre
   * (`carryReference`), because `fallStoppedAt` compares it with the ground
   * under her: read in its own column, the same radial ground one step further
   * out stands `s · tan θ` lower in `y`, and a hop landing while she ran
   * outward was not stopped at it (#842's review: 0.1075 m inside her radial
   * line at 12 fps, sprinting, 26° out).
   */
  private groundAhead(dt: number): number {
    const { x, y, z } = this.position;
    chartStep(x, y, z, this.velocity.x * dt, this.velocity.z * dt, this.aheadWalk);
    aheadOf(x, y, z, this.aheadWalk, this.heldSideways, this.verticalVelocity * dt, this.ahead);
    const ground = this.groundAt(this.ahead.x, this.ahead.z, carryReference(x, z, y, this.ahead.x, this.ahead.z));
    return carryReference(this.ahead.x, this.ahead.z, ground, x, z);
  }

  /**
   * **The one put-down** — `world/dismount.ts`'s rule, asked with her own
   * collision world, her own walk surface, her own body and the space's own
   * {@link putDownSpace}. `endRide` and `teleportTo` are its only callers. The
   * rule stands her on solids by her feet's own rule (`PLAYER_PUT_DOWN` says
   * she stands on them), exactly as {@link groundAt} does.
   */
  private putDown(spot: RideExit): PutDown {
    if (this.body) return this.putDownOnBody(spot, this.body);
    const result = putDownSpot(
      this.collision,
      (x, z, y) => this.walkSurfaceAt(x, z, y),
      spot,
      PLAYER_PUT_DOWN,
      this.putDownSpace,
    );
    this.lastPutDown = result;
    this.putDowns += 1;
    return result;
  }

  /**
   * Where her feet come to rest at `(x, z)`, reached from `y`: the ground
   * there, or the top of a solid she is over, whichever is higher and within
   * a step — {@link standingHeight}, the one owner of that rule. A bench, a
   * crate or a garden wall is somewhere to land because it is solid; nothing
   * marks a floor on top of it.
   */
  /**
   * **Put down, on her body** (#891): onto the floor under the spot asked —
   * found by dropping her body onto it — or, where her body does not fit
   * there, the nearest spot within {@link SEARCH_REACH} where it does, on the
   * same floor (within a step of it). Let go above the floor (the slide's
   * delivery into the balls) she is put that far above wherever she lands,
   * and gravity does the rest.
   */
  private putDownOnBody(exit: RideExit, body: CharacterBody): PutDown {
    // How far the spot is from the one asked, across the ground: dropping her
    // onto the floor along a leaning up is no move at all.
    const acrossGround = (from: RideExit, to: { x: number; y: number; z: number }): number => {
      upFor(to.x, to.y, to.z, _putDownUp);
      const dx = to.x - from.x;
      // flat-ok: one component of a 3-D offset, laid onto the ground plane below
      const dy = to.y - from.y;
      const dz = to.z - from.z;
      const along = dx * _putDownUp.x + dy * _putDownUp.y + dz * _putDownUp.z;
      const moved = Math.hypot(dx - along * _putDownUp.x, dy - along * _putDownUp.y, dz - along * _putDownUp.z);
      return moved < PUT_DOWN_SAME_SPOT ? 0 : moved;
    };
    this.putDowns += 1;
    const under = body.floorBelow(exit.x, exit.y + body.rules.stepHeight, exit.z, body.rules.stepHeight + PUT_DOWN_DROP);
    const floorY = under ? under.y : exit.y;
    const lift = Math.max(0, exit.y - floorY);
    const spot = body.standingSpot(exit.x, floorY, exit.z, SEARCH_REACH);
    const result: PutDown = spot
      ? { x: spot.x, z: spot.z, y: spot.y + lift, floor: spot.y, moved: acrossGround(exit, spot), found: true, cells: 0 }
      : { x: exit.x, z: exit.z, y: exit.y, floor: floorY, moved: 0, found: false, cells: 0 };
    if (!spot) console.warn(`put-down: nowhere her body fits within ${SEARCH_REACH} m of (${exit.x.toFixed(2)}, ${exit.y.toFixed(2)}, ${exit.z.toFixed(2)})`);
    this.lastPutDown = result;
    return result;
  }

  /** Is the floor at `(x, z)` the one she stands on at `groundY` — no drop off it, nothing more than a step up? */
  private levelWith(x: number, z: number, groundY: number): boolean {
    const there = this.groundAt(x, z, groundY);
    return there >= groundY - STEP_DOWN_ASKED && there <= groundY + BUILDING_STEP_UP;
  }

  /** Has this frame's walk left her wedged, where the frame began she was not? */
  /**
   * **The way down gives back no more than the way up took** — this frame's
   * carried sideways half (`carried`, changed in place) less whatever of it
   * runs back against what a solid refused her on the way up
   * ({@link flightRefused}), and that much of the refusal spent. The flight
   * is radial, its sideways half the planet's lean, never a push of hers:
   * what a wall took from it going up is not taken again coming down.
   */
  private returnRefused(carried: Vector3): void {
    const owed = Math.hypot(this.flightRefused.x, this.flightRefused.z);
    if (owed < 1e-9) return;
    const ux = this.flightRefused.x / owed;
    const uz = this.flightRefused.z / owed;
    const along = carried.x * ux + carried.z * uz;
    if (along >= 0) return;
    const back = Math.min(-along, owed);
    carried.x += ux * back;
    carried.z += uz * back;
    this.flightRefused.x -= ux * back;
    this.flightRefused.z -= uz * back;
  }

  /**
   * What of this frame's carried sideways half the step refused — the step's
   * travel, less the walk (`travelledX`/`travelledZ`), short of the half it
   * carried, along it, and never more than it — kept in
   * {@link flightRefused} for the way back.
   */
  private keepRefused(travelledX: number, travelledZ: number): void {
    const cx = this.carriedSideways.x;
    const cz = this.carriedSideways.z;
    const carried = Math.hypot(cx, cz);
    if (carried < 1e-9) return;
    const short = ((cx - travelledX) * cx + (cz - travelledZ) * cz) / carried;
    if (short <= 0) return;
    const kept = Math.min(short, carried) / carried;
    this.flightRefused.x += cx * kept;
    this.flightRefused.z += cz * kept;
  }

  private walksIntoWedge(groundY: number): boolean {
    if (this.position.x === this.previousPosition.x && this.position.z === this.previousPosition.z) return false;
    if (wedgeDepth(this.collision, this.position, groundY) <= WEDGE_DEPTH) return false;
    return wedgeDepth(this.collision, this.previousPosition, this.groundHeight) <= WEDGE_DEPTH;
  }

  /**
   * Coming down from `before` to where she is now: over a crack she does not
   * fit, she comes down on what stands either side of it (`crackFloor`) —
   * the ground she lands on, as far as this frame is concerned.
   */
  private comeDownOn(before: number, groundY: number): number {
    this.flightHighest = Math.max(this.flightHighest, before);
    if (this.verticalVelocity >= 0) return groundY;
    const floor = crackFloor(this.collision, this.position.x, this.position.z, before, this.position.y, groundY);
    if (floor !== null && floor > groundY) return floor;
    // …and if a crack holds her anyway, out onto what holds her.
    const lifted = liftOutOfSqueeze(this.collision, this.position, this.flightHighest);
    return lifted !== null && lifted > groundY ? lifted : groundY;
  }

  private groundAt(x: number, z: number, y: number): number {
    return standingHeight(this.walkSurfaceAt(x, z, y), this.collision, x, z, y);
  }

  /** The walk surface at `(x, z)` from `y` — the sampler's ground, no solid's top: what her lattice is built over. */
  private walkSurfaceAt(x: number, z: number, y: number): number {
    return this.groundSampler ? this.groundSampler(x, z, y) : terrainHeight(x, z);
  }

  /**
   * **Where feet come to rest at `(x, z)`, reached from `y`, by her rule** —
   * the ground there or the top of a solid, whichever is higher within a step
   * ({@link groundAt}). Public for the one thing that walks where she walks
   * and must stand where she stood: her parade, which retraces her steps
   * (`Parade.groundAt`), so a companion following her up onto a bed is on the
   * bed rather than inside it.
   */
  standingAt(x: number, z: number, y: number): number {
    return this.groundAt(x, z, y);
  }

  /**
   * Top of the character right now, in metres above the feet, for the name
   * label to clear — bare hair height normally, or the top of whatever hat is
   * worn when that reaches higher. `Math.max` rather than a straight swap
   * because a few hats (the flower crown, say) sit lower than the hair itself
   * does; only a hat that actually reaches above the hair should ever move
   * the label, so a bare-headed child's label — or one in a low hat — stays
   * exactly where it always was.
   */
  private labelTopHeight(): number {
    const hatHeight = this.wornHat?.hatHeight ?? null;
    if (hatHeight === null) return this.model.height;
    return Math.max(this.model.height, this.model.hatAnchorHeight + hatHeight);
  }

  /**
   * How tall she is right now, hat and all, in metres — the Noodle-o-meter's
   * reading (`world/reptileHouse/stall.ts`). The same figure the name label
   * clears, so a hat that reaches above the hair changes the answer and a
   * low one does not; `model.height` alone is the bare rig and never moves.
   */
  get topHeight(): number {
    return this.labelTopHeight();
  }

  /**
   * The flower flourish, laid over this frame's finished pose.
   *
   * Four beats, all read off one clock: she bends and reaches down, tugs the
   * stem free, straightens up bringing her hand to her face, and has a couple
   * of little sniffs of it before letting her arm fall. Angles are *added* to
   * what `animate` has already written, so she can walk, run, bob and blink
   * through the whole thing.
   *
   * **Nothing here can get stuck**, which is the whole reason it is shaped
   * this way. Every pose value it touches is overwritten from scratch at the
   * top of the next `animate`, so the flourish exists only for as long as it
   * keeps re-applying itself: walking away (or a ride, or a jump, or simply
   * running out of clock) stops it re-applying and the ordinary pose is back
   * on the next frame with nothing to tidy up.
   *
   * `weight` is what makes walking away read as her giving up on the sniff
   * rather than as a snap: it fades with `gait`, so a step or two out of the
   * flowerbed dissolves the pose. Below {@link PICK_WALK_AWAY} it also fades
   * back *in*, which is what makes a tapped flower work — she arrives still
   * slowing down, and the flourish eases on as she comes to rest.
   *
   * Angles follow the rig's own convention (see the asset contract: forward is
   * +Z), where a **negative** `rotation.x` pitches a body or a limb forwards.
   */
  private applyFlowerPick(dt: number, gait: number): void {
    if (this.pickTime < 0) {
      this.smelling = false;
      return;
    }
    // A ride or a jump takes the character away from us outright; there is no
    // sensible way to bend down off the ground or out of a dodgem.
    if (this.ridingFlag || this.airborne) {
      this.pickTime = -1;
      this.smelling = false;
      return;
    }

    const t = this.pickTime;
    this.pickTime += dt;
    if (this.pickTime >= PICK_SECONDS) this.pickTime = -1;

    // Eased on at the start and off at the end so neither edge snaps, and
    // faded out by walking.
    const envelope = Math.min(
      smoothstep(0, 0.07, t),
      smoothstep(PICK_SECONDS, PICK_SECONDS - 0.18, t),
    );
    const weight = envelope * clamp01(1 - gait / PICK_WALK_AWAY);
    if (weight <= 0.001) {
      this.smelling = false;
      return;
    }

    // How far into the bend she is: down, held through the pluck, then up.
    const bend = Math.min(smoothstep(0, PICK_BEND_IN, t), 1 - smoothstep(PICK_PLUCK_END, PICK_RISE_END, t));
    // The reaching hand, which lets go of the ground as the stem comes free.
    const reach = Math.min(smoothstep(0, PICK_BEND_IN * 0.9, t), 1 - smoothstep(PICK_PLUCK, PICK_RISE_END * 0.8, t));
    // And the flower at her nose, from halfway up until the very end.
    const sniff = Math.min(
      smoothstep(PICK_PLUCK_END, PICK_SNIFF_IN, t),
      1 - smoothstep(PICK_SECONDS - 0.2, PICK_SECONDS, t),
    );
    // The pluck itself: one quick up-flick of the hand, in and out.
    const tug = t < PICK_PLUCK || t > PICK_PLUCK_END
      ? 0
      : Math.sin(((t - PICK_PLUCK) / (PICK_PLUCK_END - PICK_PLUCK)) * Math.PI);

    const model = this.model;

    // Bending at the waist, with the feet planted — the legs hang off `body`
    // in the rig, so lowering it would take her shoes into the grass.
    model.body.rotation.x -= bend * 0.78 * weight;
    // Head down to look at the flower on the way in, tipped towards her hand
    // on the way back.
    model.head.rotation.x -= (bend * 0.34 - sniff * 0.2) * weight;

    // The picking hand is the one a carried toy is held in (`holdAnchor` hangs
    // off `rightArm`), so the flower goes where her hands already do things.
    // Down for the stem, then folded up to her face for the sniff.
    model.rightArm.rotation.x -= (reach * 0.6 + sniff * 2.25 - tug * 0.5) * weight;
    model.rightArm.rotation.z += sniff * 0.42 * weight;
    // The other arm swings back a little as she goes down, for balance.
    model.leftArm.rotation.x += bend * 0.4 * weight;
    // A small bounce out of the knees as the stem gives way.
    model.leftLeg.rotation.x -= tug * 0.12 * weight;
    model.rightLeg.rotation.x -= tug * 0.12 * weight;

    // Two quick sniffs — small and fast, so they read as a nose rather than a
    // nod. Driven off the flourish's own clock, not `elapsed`, so every pick
    // sniffs at the same place in the movement.
    model.head.rotation.x -= Math.sin(t * 38) * 0.045 * sniff * weight;

    // She only smiles once the flower is actually under her nose — a grin
    // through the bend would be smiling at the ground.
    this.smelling = sniff * weight > 0.4;
  }

  /**
   * The flying pose: arms out like wings, legs together and trailing, leaning
   * into wherever she is going.
   *
   * Eased in and out on {@link flightPose} rather than switched, so taking off
   * and landing are a moment rather than a snap — and so the pose survives the
   * frame she touches down on, which is the frame `flying` goes false.
   *
   * Angles follow the rig's own convention (forward is +Z), where a **negative**
   * `rotation.x` pitches a body or a limb forwards.
   */
  private applyFlightPose(dt: number): void {
    const wanted = this.flying ? 1 : 0;
    this.flightPose = damp(this.flightPose, wanted, 0.08, dt);
    const weight = this.flightPose;
    if (weight <= 0.002) return;

    const model = this.model;
    const planarSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    // Lean into the travel — but off *speed*, not off direction, because the
    // model is already turned to face the way it is going. A lean derived from
    // the direction would be the facing feeding back into the pose, and the
    // whole point of the CONTROL RULE is that it never does.
    const lean = clamp01(planarSpeed / PLAYER_MAX_SPEED);

    model.body.rotation.x = lerp(model.body.rotation.x, -0.34 * lean - 0.06, weight);
    model.body.rotation.z = lerp(model.body.rotation.z, 0, weight);

    // Arms out and back, palms trailing — the shape a child makes when she
    // pretends to fly, which is the only reference that matters here.
    model.leftArm.rotation.x = lerp(model.leftArm.rotation.x, 0.55, weight);
    model.rightArm.rotation.x = lerp(model.rightArm.rotation.x, 0.55, weight);
    model.leftArm.rotation.z = lerp(model.leftArm.rotation.z, 1.05, weight);
    model.rightArm.rotation.z = lerp(model.rightArm.rotation.z, -1.05, weight);

    // Legs together and trailing, with the smallest kick apart so she is not a
    // plank. Off the walk phase, so they keep paddling at the pace she moves.
    const kick = Math.sin(this.walkPhase) * 0.12 * lean;
    model.leftLeg.rotation.x = lerp(model.leftLeg.rotation.x, 0.34 + kick, weight);
    model.rightLeg.rotation.x = lerp(model.rightLeg.rotation.x, 0.34 - kick, weight);

    // Chin up, looking where she is going rather than at her own shoes.
    model.head.rotation.x = lerp(model.head.rotation.x, 0.16, weight);
    model.head.rotation.z = lerp(model.head.rotation.z, 0, weight);
  }

  private animate(context: FrameContext, hopHeight: number, dt: number = context.dt): void {
    const { elapsed } = context;
    const model = this.model;
    // Applied at the very end of this method — see `railRaceDuck`.
    const gait = this.gait;
    const phase = this.walkPhase;

    // Bob: the body rises on each step. Two bumps per stride, hence phase * 2.
    const bob = Math.abs(Math.sin(phase)) * PLAYER_BOB_HEIGHT * gait;
    // Idle breathing keeps the character alive when standing still.
    const breathe = Math.sin(elapsed * 1.9) * 0.014 * (1 - gait);
    model.body.position.y = bob + breathe + hopHeight * 0.12;

    // Squash and stretch: compressed at the bottom of the step, stretched at
    // the top. Small numbers — any more and it looks like jelly.
    const squash = 1 - Math.cos(phase * 2) * 0.045 * gait;
    model.body.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));

    // Lean into the run, and roll gently side to side.
    // A dash leans further in still, and swings everything wider: a child
    // pelting flat out, not a walk played fast (`dashLean`).
    const dash = this.dashLean;
    model.body.rotation.x = lerp(0, -0.13, gait) - 0.22 * dash + (this.airborne ? -0.1 : 0);
    model.body.rotation.z = Math.sin(phase) * 0.045 * gait;

    // Head lags behind the body a touch — a tiny bit of secondary motion does
    // more for the feeling of weight than anything else here.
    model.head.rotation.z = -Math.sin(phase) * 0.07 * gait;
    model.head.rotation.x = Math.sin(phase * 2 + 0.6) * 0.035 * gait + breathe * 2;
    model.head.position.y = model.headHeight + Math.sin(phase * 2 + 1.2) * 0.012 * gait;

    // Arms and legs swing in opposition.
    const swing = Math.sin(phase) * (0.95 * gait + 0.35 * dash);
    const armLift = this.airborne ? -0.9 : 0;
    model.leftArm.rotation.x = swing + armLift;
    model.rightArm.rotation.x = -swing + armLift;
    model.leftArm.rotation.z = 0.12 + gait * 0.08;
    model.rightArm.rotation.z = -0.12 - gait * 0.08;

    const legSwing = Math.sin(phase) * (0.85 * gait + 0.3 * dash);
    model.leftLeg.rotation.x = -legSwing;
    model.rightLeg.rotation.x = legSwing;

    // Bend, pick, smell. Layered on top of everything above, and on top of a
    // pose that has just been written from scratch — see `applyFlowerPick`.
    this.applyFlowerPick(dt, gait);

    // Flying. Also layered rather than branched, and for the same reason: every
    // value it touches is rewritten from scratch at the top of the next
    // `animate`, so landing restores the walk on the very next frame with
    // nothing to unwind.
    this.applyFlightPose(dt);

    // Blinking: a long pause, then a quick close-and-open.
    //
    // The face is painted onto a canvas now rather than built out of spheres,
    // so a blink is a texture swap. That makes it cheap, but only if it happens
    // on the two TRANSITIONS — calling `setExpression` every frame would flip
    // `needsUpdate` every frame and re-upload the texture to the GPU.
    //
    // `sleeping` outranks everything, because a child asleep in a bed is not
    // having a mood — and `'blink'` **is** shut eyes, so resting on it holds
    // them shut for the whole nap and the clock's own blinks land on the face
    // that is already showing. See {@link sleeping}.
    //
    // `railRaceFrown` outranks `waterHappy`/`smelling` because a bonk is a
    // sudden thing that happens *to* her and should win over an ambient good
    // mood, but a blink still outranks the lot — `faceLife` punches one
    // through whatever resting face it is handed, so the ordinary blink cycle
    // keeps interrupting a held frown exactly as it does a held smile.
    this.face.update(
      dt,
      this.sleeping
        ? 'blink'
        : this.railRaceFrown
          ? 'frown'
          : this.waterHappy || this.smelling
            ? 'happy'
            : 'neutral',
    );

    // The pose worn on any ride — "holding on, delighted", with the tree-climb
    // wave blended over it. See `applyRidePose`.
    //
    // **Here, and not in `update`'s riding branch where it used to be.** It ran
    // there for months, immediately *after* this method returned, which made it
    // the last writer of `body.rotation.x` — so it stamped
    // `RIDE_POSE_BODY_PITCH` (0.3) over whatever the line below had just
    // written. `poseRailRaceRider` was correctly built as the single owner of
    // that property and correctly checked as one, and none of that mattered:
    // the Rail Race's waist fold, boost rock and victory lean were computed
    // exactly right and then thrown away before they were drawn, every frame,
    // for the whole life of the feature. The measured cost was a duck worth
    // 0.42 m against a bar sized for 0.73 m — a duck bar that went through her
    // head *while she was ducking*, under a check that reported a clearance.
    //
    // So the rule this ordering encodes: **one owner, and that owner writes
    // last.** Anything that wants a say in `body.rotation.x` on a ride goes
    // into `RiderPose` (or into `applyRidePose`, above this line) — never into
    // a new assignment after the pose, however local and harmless it looks.
    // `check:rail-race` drives a real `Player` through this exact order and
    // compares what she ends up drawing against what the pose asked for, so a
    // writer added below here fails the build rather than the family.
    if (this.ridingFlag) applyRidePose(model, this.climbWave, elapsed, this.ridePosture);

    // The Rail Race's own pose, last of all — everything above has just
    // finished writing `body.rotation.x`, `body.scale` and `head.rotation.x`,
    // which are the three things it needs to own outright while she is ducking.
    // See `railRace/duckPose.ts` and `railRaceRide`.
    if (this.railRaceRide !== null) poseRailRaceRider(model, this.railRaceRide);

    // Secondary motion the model owns: the swishy ponytail, if that is what
    // the child chose. Last, and deliberately so — it is pinned to the world
    // position of an anchor on the head, and the head's pose for this frame
    // was only just written above (the duck included). See
    // `CharacterModel.update`.
    model.update(dt);

    // The name label counter-rotates so it never tips with the character.
    this.label.sprite.position.y = this.labelTopHeight() + 0.42 + bob + Math.sin(elapsed * 1.3) * 0.03;
    // Kept a constant size on screen rather than in the world — see
    // `NameLabel.updateScreenSize` for why a fixed world scale is the bug.
    // Distance is measured from what the camera is *looking at*, not from the
    // camera's own position — this is an orthographic rig, so the camera sits
    // a fixed distance back at every zoom level, and a straight line to it is
    // roughly constant regardless of what's actually on screen.
    this.label.updateScreenSize(
      this.camera.worldUnitsPerPixel,
      this.camera.focusPoint.distanceTo(this.position),
    );
  }
}

/** Moves one number towards another by at most `maxDelta`. */
function approachScalar(current: number, target: number, maxDelta: number): number {
  const delta = target - current;
  if (Math.abs(delta) <= maxDelta) return target;
  return current + Math.sign(delta) * maxDelta;
}

/** Moves `current` towards `target` by at most `maxDelta`, componentwise in XZ. */
function approach(current: Vector3, target: Vector3, maxDelta: number): void {
  const dx = target.x - current.x;
  const dz = target.z - current.z;
  const distance = Math.hypot(dx, dz);
  if (distance <= maxDelta || distance < 1e-6) {
    current.x = target.x;
    current.z = target.z;
    return;
  }
  const scale = maxDelta / distance;
  current.x += dx * scale;
  current.z += dz * scale;
}
