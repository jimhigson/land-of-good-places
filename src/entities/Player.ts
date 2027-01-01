import { Group, Matrix4, Quaternion, Vector3, type BufferAttribute, type Mesh, type Object3D } from 'three';
import {
  CAMERA_YAW_DEGREES,
  PLAYER_ACCELERATION,
  PLAYER_BOB_CYCLES_PER_METRE,
  PLAYER_BOB_HEIGHT,
  BUILDING_STEP_UP,
  GRAVITY,
  JUMP_SPEED,
  PARK_FLY_CEILING,
  PLAYER_DECELERATION,
  PLAYER_MAX_SPEED,
  PLAYER_RADIUS,
  PLAYER_SPRINT_MULTIPLIER,
  PLAYER_TURN_SPEED,
} from '../core/constants';
import { clamp01, damp, DEG, lerp, smoothstep, TAU, turnTowards } from '../core/mathUtils';
// The pose itself, for `animate` to apply. A `export … from` re-export does not
// create a local binding, so this file imports what it uses like anybody else.
import { Eating } from './Eating';
import { HAND_UP, holdStrings } from './balloonPose';
import { holdUmbrella, UMBRELLA_TOPS } from './umbrellaPose';
import { applyRidePose, type RidePosture } from './ridePose';
import { KICK_SECONDS, kickSwing, layKick } from './kickPose';
import { layFlight } from './flightPose';
import { JetpackFlight } from './jetpackFlight';
import { SnowArm } from './SnowArm';
import { DASH_CADENCE_SPEED } from './tapDash';
import { createFramePath, type FramePath } from './framePath';
import type { FrameContext, GameSystem } from '../core/types';
import type { IsoCamera } from '../core/IsoCamera';
import type { Collider, Physics } from '../physics/Physics';
import { terrainHeight } from '../world/terrain';
import { SPACE_GARDEN, spaceAt } from '../world/spaces';
import { localToWorld } from '../world/spaceOrigins';
import { faceOnGround } from '../world/up';
import { CharacterModel } from './CharacterModel';
import { createGlasses } from '../art/models/glasses';
import { leanWheelchair, poseInWheelchair, tipWheelie } from '../art/models/wheelchair';
import { clothesOf } from './kidLook';
import { KID_HEIGHT } from '../art/models/kidHeight';
import { createFaceLife, type FaceLife } from '../art/style/faceLife';
import type { Expression } from '../art/style/faces';
import { keepInWheelchair, poseRailRaceRider, type RiderPose } from '../world/railRace/duckPose';
import { createRainbowRings, type RainbowRings } from '../art/effects/rainbowRing';
import { EarSteam } from './EarSteam';
import { createDustPuffs, type DustPuffs } from '../art/effects/dustPuff';
import { disposeTree } from '../art/style/materials';
import { NameLabel } from '../ui/NameLabel';
import type { LabelView, ScreenRect } from '../ui/LabelManager';
import { minTextPx, safeTopPx } from '../core/uiScale';
import { CharacterBody } from '../physics/CharacterBody';
import { gameStore, type CharacterStore, type PlayerState } from '../state';
import { BARE_SPACE, putDown, type PutDown, type PutDownSpace, type RideExit } from '../world/dismount';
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
 * Private, and read in exactly one place: {@link Player.isRunning}. The dust
 * and the library owl's shush both ask that getter, so "running" means one
 * thing everywhere it is asked.
 */
const DUST_SPEED = PLAYER_MAX_SPEED * 1.12;

/** Clear air over her name at the top of the screen, in lines of text. */
const NAME_MARGIN = 0.4;
/** How far down over her hat it may come for that, metres. */
const NAME_OVER_HAT = 0.5;
const nameRect: ScreenRect = { left: 0, top: 0, right: 0, bottom: 0 };
const nameAt = new Vector3();
const nameUpward = new Vector3();
const nameAbove = new Vector3();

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
 * **The height a jump reaches**, in metres: `JUMP_SPEED² / (2·GRAVITY)`, about
 * 1.28 m. Her body integrates gravity exactly (`CharacterBody.move`), so this
 * is the apex at any frame rate, measured over the ground along her own up.
 *
 * Tuned so a jump gets her up onto the low garden walls and over the fountain's
 * rim, and not onto anything taller (design feedback #10, "jump over walls").
 * What a jump actually clears is her body against the drawn solid: she lands
 * on a top she gets her feet above, and the solid's side stops her otherwise.
 *
 * Exported for the Reptile House, which refuses an enclosure wall she could
 * jump into, and `check:reptile-house`. Her route map plans no hops (#891): a
 * route only goes where her feet walk (`world/NavGrid.ts`).
 */
export const JUMP_APEX_HEIGHT = (JUMP_SPEED * JUMP_SPEED) / (2 * GRAVITY);

/**
 * **How long she takes to get up from lying in the balls**, seconds, once the
 * giant slide has let her go (Jim, 14 December 2026, of the landing: *"she just
 * appears at the bottom of the slide, not like a real physics model slowed
 * down by the balls"*). She was lying where her body came to rest; she rises
 * from there, in place, and has her feet back once she is up.
 */
export const GET_UP_SECONDS = 0.8;

/** The parts of her a lying pose bends, in the order {@link Player.lyingPose} reads them. */
type PosedPart = 'root' | 'body' | 'head' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg';
const POSED_PARTS: readonly PosedPart[] = ['root', 'body', 'head', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'];

/** Her drawn self lying, as {@link Player.lyingPose} copied it: where and how she lay, and each part's bend. */
export interface LyingPose {
  readonly at: Vector3;
  readonly turn: Quaternion;
  readonly parts: readonly { readonly turn: Quaternion; readonly at: Vector3 }[];
}

/** A get-up under way: how far through, what she rises from, and each part as her own pose had it this frame. */
interface GettingUp {
  t: number;
  readonly from: LyingPose;
  /** Each part's own turn and place this frame, before the rise is laid over them. */
  readonly own: { readonly turn: Quaternion; readonly at: Vector3 }[];
  /** The rise is laid over the parts now: put them back before her own pose is written again. */
  laid: boolean;
}

const _standing = /* @__PURE__ */ new Quaternion();
const _standAt = /* @__PURE__ */ new Vector3();

/**
 * **Her body, as the route map and the put-down rule size it** — her radius,
 * how tall she is (her capsule stands `KID_HEIGHT` tall), that she stands on
 * solids, and the apex of her jump (which neither of them plans with since
 * #891: the put-down drops her body onto the floor, and a route only goes
 * where her feet walk). One object, so `endRide`, `teleportTo`, `check:exits`,
 * the procgen invariants and her route map (`playerLattice.ts`) all ask about
 * the same child.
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
 * - Flying is her body moving like any other frame: the character controller
 *   sweeps it, so whatever is solid stops her at any height, and letting go
 *   falls her onto whatever is really under her — the deck, the stair tread
 *   or the grass. **She cannot come down inside anything**, because her body
 *   never ends a move inside anything.
 * - The park's edge is solid all the way up past where she can fly, so she
 *   cannot fly out of the park, and {@link Player.flyCeiling} stops her
 *   leaving the top of it.
 * - Taking the pack off mid-air does not drop her: it takes the *thrust* away,
 *   and — same as letting go of the button — she finishes the descent under
 *   gravity instead.
 */
const FLY_RISE_SPEED = 4.4;
/** …and quicker the higher she is, so the top is a few seconds off and the first metres are still gentle: this, from {@link FLY_RISES_FASTEST_AT} up. */
const FLY_RISE_SPEED_HIGH = 14;
const FLY_RISES_FASTEST_AT = 24;

/**
 * **How fast she comes down with it on**, metres/second — Jim, 31 December 2026: *"falling is too fast with the jetpack,
 * make it always on so that it lets down gently"*. It never stops burning while she is off the ground: let go, and it
 * idles and lets her down. Slowest as she touches down, a gentle {@link FLY_DESCENT} from two metres up, and faster by a
 * little for each metre above that, or the whole way down from the top would take half a minute.
 */
const FLY_TOUCHDOWN = 1.8;
export const FLY_DESCENT = 2.5;
export const FLY_SOFTENS_AT = 2;
export const FLY_DESCENT_PER_METRE = 0.11;
/** How hard she slows, coming up to the ceiling, metres/second²: her weight alone does it. */
const FLY_SLOWS_AT = 11;
/** How the climb turns into the way down, metres/second²: under half of a fall. */
const FLY_LET_GO = 7;
/** A drop beneath her deeper than this, metres, is more than a step down: the pack lights. A kerb or a stair is only walking. */
const OFF_THE_GROUND = BUILDING_STEP_UP;
/** …and this far over it she is flying, not hopping: over the top of a hop. */
const OVER_A_HOP = 1.6;
/** Up, hopping out of a train's way: over the rail beside her. */
const HOP_ASIDE = 3.4;
/** Her name in flight, seen from steeply over her: this share of its own height over her hat, so it is never on it. */
const NAME_CLEAR = 0.85;
/** The most of a push that something running into her gives her in the air, metres a second. */
const SHOVED_MOST = 6;
const _shoved = /* @__PURE__ */ new Vector3();
const _flown = /* @__PURE__ */ new Vector3();
const _still = /* @__PURE__ */ new Vector3();
/** This near what is under her, metres, she is on it. */
const TOUCHING = 0.1;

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
 * And how high over the castle's roof garden, metres: a small place with the
 * sky all round it, which from much higher is a speck. Out over its
 * battlements she is in the park, and {@link PARK_FLY_CEILING} is the height.
 */
export const ROOF_FLY_CEILING = 12;

/**
 * And how high indoors — which is also how "you cannot fly in here" is said.
 *
 * Indoors the ceiling is close over her head: a castle floor is
 * `BUILDING_FLOOR_HEIGHT` (3.6 m) below the one above it and she is
 * `KID_HEIGHT` (2.12 m) tall. A climb would only bump her head on the slab.
 *
 * It does two jobs, and that is deliberate rather than a coincidence worth
 * separating into two fields:
 *
 * 1. It is the **sentinel** {@link Player.canFlyHere} compares against, so the
 *    castle's rooms refuse a take-off outright and holding jump indoors is just
 *    a hop, nothing more. The jet pack is an outdoors thing, everywhere,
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
const LOOK_DOWN = PARK_FLY_CEILING * 2;

/**
 * The floor a spot without a height means: the ground in the garden, and an
 * interior's own flat floor plate anywhere else — the interiors are six
 * hundred metres off across the planet, where the terrain's height means
 * nothing (`world/spaces.ts`).
 */
function floorOfSpaceAt(x: number, z: number): number {
  const space = spaceAt(x, z);
  if (space === SPACE_GARDEN) return terrainHeight(x, z);
  return localToWorld(space, x, 0, z)?.y ?? terrainHeight(x, z);
}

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

/** Once round, in new clothes: {@link Player.turnAbout}. */
const TURN_ABOUT_SECONDS = 1.2;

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
 * **A space's walk surfaces, as its route lattice reads them**: the height of
 * the floor at `(x, z)` for a walker reached from height `y` — the terrain, or
 * the deck, stair or lift a building lays over it. Her own body never asks
 * one: it stands on whatever is solid under it.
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

/**
 * **The underside of a child lying in a trough** — of every point of her
 * drawn self `forEachPoint` gives, in her ride frame (`across` to her right,
 * `up`, `along` towards her feet), the lowest against `floorAt` in each strip
 * of her `binSize` long and {@link REST_BAND} wide, and of those only the
 * ones that could touch it. What `SlideRide.restLift` walks. The one owner,
 * for her ({@link Player.restingUnderside}) and for one of the crowd going down
 * the ginormous slide (`world/slide/roofRiders.ts`).
 */
export function lowestUnderside(
  forEachPoint: (visit: (across: number, up: number, along: number) => void) => void,
  floorAt: (across: number) => number,
  binSize: number,
): RestPoint[] {
  const lowest = new Map<string, RestPoint & { need: number }>();
  forEachPoint((across, up, along) => {
    const need = floorAt(across) - up;
    const key = `${Math.round(along / binSize)}:${Math.round(across / REST_BAND)}`;
    const was = lowest.get(key);
    if (!was || need > was.need) lowest.set(key, { across, up, along, need });
  });
  let deepest = -Infinity;
  for (const point of lowest.values()) if (point.need > deepest) deepest = point.need;
  return [...lowest.values()]
    .filter((point) => point.need >= deepest - REST_REACH)
    .map(({ across, up, along }) => ({ across, up, along }));
}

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
 * finish line. `check:exits` asks — of a ride, a seat, a nap, a cinematic —
 * entering and leaving every one; nothing a child can press does.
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
 * companion, everyone else hops into her backpack, out of the line just as a
 * toy on her shelf is,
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
 * - **`'every one carried by the ride'`** — her whole line comes out of her
 *   backpack and the ride carries every one of them, each in a seat of its
 *   own every frame: jumping out of the hot air balloon, where every pet gets
 *   a parachute too (Jim, 21 Dec 2026: *"Pets get them too (smaller ones)"*;
 *   `Parade.carryUnderChutes`). Handed straight on from the ride before, with
 *   nobody put down in between, and put down round her when she lands.
 *
 * - **`'each after her, by the ride'`** — nobody hops into her backpack: the
 *   ride takes each of them after her, one at a time, and hands it back to
 *   her line when it is down (the log flume's fall, `flume/petSlides.ts`).
 *
 * Nothing aboard ever blocks the ride: a companion in a seat, or in her
 * backpack, is not standing anywhere ({@link Parade.standing}).
 */
export type CompanionRide =
  | { readonly beside: (seat: CompanionSeat) => boolean }
  | 'carried by the ride'
  | 'drawn by the ride'
  | 'in her backpack'
  | 'not a ride'
  | 'every one carried by the ride'
  | 'each after her, by the ride';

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
  /** The face the ride has it wearing, if it has a say. */
  mood?: Expression;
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
const _landing = new Vector3();
const _landingUp = new Vector3();
const _carried = /* @__PURE__ */ new Vector3();

export type { RideExit } from '../world/dismount';

/** How far she rolls from side to side walking in the penguin suit, radians. */
const WADDLE = 0.17;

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
   * Not `readonly` — see {@link replaceModel}, her wardrobe's whole
   * reason for being able to exist: changing your look used to mean reloading the page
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
  /** Out of her ears after spicy sauce. */
  readonly steam = new EarSteam();

  /** Feet position in world space. */
  readonly position = new Vector3();
  readonly velocity = new Vector3();

  /**
   * **The height of what is under her feet**: where her feet are while she
   * stands, and in the air the floor she will come down on — her body looks
   * down for it (`CharacterBody.drop`). See {@link feetSurface}.
   */
  private groundHeight = 0;

  /**
   * The walk-surface sampler of the space she is in ({@link GroundSampler}),
   * installed by whichever space owns the floors (the building's decks, the
   * fountain's water). Read by her route lattice and her parade, which plan
   * over it; never by her body, which stands on what is solid.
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
   * to {@link INDOOR_FLY_CEILING} indoors, where the floor above is close over
   * her head and the jet pack is not for flying. Out in the park it stays at
   * {@link PARK_FLY_CEILING}.
   *
   * One frame stale by construction, the same tolerance `speedMultiplier`
   * documents.
   */
  flyCeiling: number = PARK_FLY_CEILING;

  private readonly desiredVelocity = new Vector3();
  private readonly moveDirection = new Vector3();
  /**
   * Where she was when this frame's movement started — so `previousPosition →
   * position` is the *line she walked this frame*, not just the point she
   * ended on.
   *
   * Public because a walk-through trigger needs the line rather than the
   * point: a doorway sampled once a frame is a doorway a long frame steps
   * clean over (`tapSpacing.ts`'s `bandCrossed`, the same reasoning her body
   * applies to walls: it is swept, never jumped). It is read after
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
  private readonly flight = new JetpackFlight();
  private burns = 0;
  /**
   * How high her feet are above the ground under them right now — 0 on her
   * feet, positive mid-jump or in flight: how far her body would drop to land
   * (`CharacterBody.drop`). The jet pack's ceiling is measured from it.
   */
  private hopClearance = 0;
  /** Held up by her jet pack: from when she is off the ground with it on until she is on something again — with it taken off on the way down, too. */
  private aloft = false;
  /** Sent up by something else — a trampoline, the end of a slide — which her pack leaves alone until she lands or lights it. */
  private thrown = false;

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
  /** Rising from where a ride left her lying ({@link getUpFrom}); null on her feet. */
  private gettingUpNow: GettingUp | null = null;
  /**
   * How fast a `'walking'` posture should *look* like it is going, in metres a
   * second. Written by the sequence that is walking her; see
   * {@link setScriptedWalk}.
   */
  private scriptedWalkSpeed = 0;
  /** Blinks, on the beat every face in the game shares. See `faceLife.ts`. */
  private readonly face: FaceLife;
  /** What is in her hand on its way to her mouth, whoever gave it to her. */
  readonly eating: Eating;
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
   * The space's open area and the router's own stairs and bridges
   * (`world/dismount.ts`'s `PutDownSpace`), which `World` hands her
   * (`attachPlayer`). Transitional (#891): her put-down drops her body onto
   * the floor and needs none of it; it goes when `World` stops writing it.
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
  /** Seconds into a kick ({@link kickBalls}), or `-1` when there is none. */
  private kickTime = -1;

  /**
   * Multiplies the speed limit below — 1 normally. The fountain sets this to
   * ~0.6 while the player's feet are in its water (see `Fountain.ts`), so
   * wading feels like wading without this class knowing anything about water.
   * Read once per frame here; written externally by whichever system
   * currently owns the ground underfoot. One frame stale by construction.
   */
  speedMultiplier = 1;

  /**
   * How much of her speed the leaves she is pushing through leave her, 1
   * outside them. `world/SoftBushes.ts` owns it, as the fountain does
   * {@link speedMultiplier}: a bush is not water, and one must not undo the other.
   */
  leafDrag = 1;

  /**
   * **How much grip the ground under her gives**, 1 everywhere but on ice: the
   * share of her push that gets her going, turns her and stops her. Written,
   * like {@link speedMultiplier}, by whoever owns the ground she is on (the
   * Penguin House's floor, `world/penguinHouse/layout.ts`), who sets it back.
   */
  grip = 1;
  /** How much she is gliding on it, 0..1: moving, and not walking. See `animate`. */
  private glide = 0;

  /**
   * How much of a dash is showing in her pose, 0..1 — damped from her speed
   * above a sprint, so the extra lean comes on and goes off rather than
   * snapping. See `animate`.
   */
  private dashLean = 0;

  /**
   * False on a stride whose pose nobody will see. `FrameStrides` (the stride
   * loop of a fast-forwarded frame) clears it for every stride of a frame but the last, so the
   * pose is built once a frame however many strides the frame was cut into;
   * the skipped strides' time is carried in {@link poseSeconds}. True for
   * every ordinary frame.
   */
  poseThisUpdate = true;

  private blockedValue = false;
  /**
   * True when the last movement was mostly taken away by something solid —
   * she walked into a wall, a fence, a bench's side. A tapped walk
   * (`TapNavigator`) hops on this when it starts off her route map.
   */
  get blocked(): boolean {
    return this.blockedValue;
  }

  /**
   * Is her way ahead clear — her body, above a step, carried `distance`
   * metres along `(dirX, dirZ)` meeting nothing solid? See
   * `CharacterBody.clearAhead`.
   */
  clearAhead(dirX: number, dirZ: number, distance: number): boolean {
    return this.body.clearAhead(dirX, dirZ, distance);
  }
  /** Seconds of movement since the pose was last drawn. See {@link poseThisUpdate}. */
  private poseSeconds = 0;

  /**
   * The path she took this frame, stride by stride — written by
   * `FrameStrides` while a fast-forwarded frame is cut into strides, empty (`count` 0)
   * otherwise. `tapSpacing.ts`'s `bandWalkedThrough` asks a doorway of these
   * segments, so a crossing follows the strides she actually ran rather than
   * one straight chord across a slow frame.
   */
  readonly framePath: FramePath = createFramePath();

  /**
   * True while some other system wants the face to read happy without
   * fighting the blink state machine in `animate()` — the fountain sets this
   * while the player is standing in its water.
   */
  waterHappy = false;

  /** Smiling because of who she is with: a pet she is asking to join her (`world/petInvite/`). */
  beaming = false;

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

  /** The face a ride has her wearing (a big ride's drop), or null for her own. Written each frame; reset as {@link ridePosture} is. */
  rideFace: Expression | null = null;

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

  /**
   * **A ride that carries her chair and all**, rather than sitting her in a
   * seat of its own — the lifts, and the Rail Race's flat-bed cart. Set by the
   * ride right after {@link beginRide} (which clears it, as {@link endRide}
   * does), to {@link usesWheelchair}: she stays in her chair, her bag on its
   * back, posed in it rather than in the ride's own seated pose, instead of
   * the chair folding away. A ride that never sets it sits her in its seat.
   */
  ridesInChair = false;

  /** Metres her wheels have rolled — what turns them. See `WheelchairHandle.roll`. */
  private chairRolled = 0;
  /** Where she was when the wheels were last turned, to measure the next roll from. */
  private readonly chairAt = new Vector3(Number.NaN, 0, 0);
  /** How far into a wheelie she is, 0..1 — eased, so a hop tips back and lands. */
  private wheelie = 0;

  private readonly physics: Physics;
  private readonly camera: IsoCamera;
  /**
   * **Her body in the physics world**: a capsule the size of her, moved by
   * the character controller (`physics/CharacterBody.ts`) — swept through the
   * world, stopped by walls, stepped up onto anything knee-high, kept on the
   * ground going down a slope or a stair, carried by whatever she stands on
   * and moved out of the way of whatever moves into her.
   */
  private readonly body: CharacterBody;
  /** Where the body last put her: anything else that moved her since is a teleport the body is told of. */
  private readonly bodyAt = new Vector3(Number.NaN, 0, 0);
  /** Whose character this is: the store her look and her name are read from. Player one's unless another child's is handed in. */
  private readonly store: CharacterStore;

  constructor(physics: Physics, camera: IsoCamera, spawn: Vector3, store: CharacterStore = gameStore) {
    this.physics = physics;
    this.camera = camera;
    this.store = store;
    this.body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'player');
    // A thumb steers her: what she walks into, she slides along.
    this.body.slideAssist = true;
    this.body.onSettled = () => {
      this.settleOnBody();
      this.holdGettingUp();
    };
    this.group.name = 'player';

    const playerState = store.get().player;
    this.model = this.buildModel(playerState);
    // One blink clock, shared with every other face in the game.
    this.eating = new Eating(() => this.model);
    this.face = createFaceLife((expression) => this.model.setExpression(expression));
    this.group.add(this.model.root);

    // Registered with the park's `LabelManager` by `World.attachPlayer`.
    this.label = new NameLabel({ id: 'player', item: 'player', kind: 'playerName' }, playerState.name);
    this.label.sprite.position.y = this.labelTopHeight() + 0.42;
    this.group.add(this.label.sprite);

    this.position.copy(spawn);
    this.position.y = floorOfSpaceAt(spawn.x, spawn.z);
    this.groundHeight = this.position.y;
    this.previousPosition.copy(this.position);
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
   * mid-game" was true right up until the old Look pill stopped reloading the
   * page to get a new one; her wardrobe changes them now).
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
        seasonalHat: false,
        hairStyle: playerState.hairStyle,
        clothes: clothesOf(playerState),
        eyeColour: playerState.eyeColour,
        backpackKind: playerState.backpackKind,
        backpackColour: playerState.backpackColour,
        shoeKind: playerState.shoeKind,
        wheelchair: playerState.wheelchair,
      },
    );
    if (playerState.glassesKind) {
      model.glassesAnchor.add(
        createGlasses(playerState.glassesKind, playerState.glassesFrameColour, playerState.glassesLensColour).root,
      );
    }
    return model;
  }

  /**
   * Rebuilds this character's own model in place from `playerState` — her
   * wardrobe, by way of `Game.applyClothes`, so new clothes, shoes or a hat
   * no longer mean reloading the page and rebuilding the
   * whole park (`main.ts`'s old `reopenCharacterCreation` path). The old
   * model is fully torn down first; `model.root`, `hatAnchor`,
   * `glassesAnchor` and every other anchor on it are gone the moment this
   * returns, which is why every system that reached into one of them at
   * construction time (`WornFlower`, `WornHat`, `WornJetpack`, the shop's
   * `CarriedItem`, the parade's `BackpackPeek`, the face-paint
   * stall) has to be told to do it again afterwards — see
   * `Game.applyClothes`, which is the only caller and owns that list.
   *
   * The name label is untouched here: the wardrobe never changes her name.
   */
  replaceModel(playerState: PlayerState): void {
    const old = this.model;
    this.eating.stop();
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
   * that way" stays one operation.
   *
   * **Where a child standing there would be** (PR #722's QA): the floor of
   * the space `(x, z)` is in — the ground, in the garden; an interior's own
   * floor plate (`spaceOrigins.ts`), in the castle, the hotel, the library and
   * the rest — or the top of something she would step up onto from it, a
   * bench or a bed: the put-down drops her body onto the floor from a step
   * above it. Never a roof or an awning over the spot. Somewhere the floor is
   * neither (a deck, a bridge, a stage) is said with a height: {@link teleportTo}.
   */
  teleport(x: number, z: number, facing?: number): void {
    this.teleportTo(x, floorOfSpaceAt(x, z), z, facing);
  }

  /**
   * The same, but you say how high as well.
   *
   * Needed by anything that moves the character between the park and the
   * building's own space, where "the ground" is not a function of the terrain
   * and asking for it at the destination before you are there gives the wrong
   * answer.
   *
   * `searchReach`, given, widens how far the put-down may look for a spot she
   * fits ({@link putDown}'s own default otherwise) — only a restored save asks
   * (`Game.restorePlace`), when the new build has put something on her spot.
   */
  teleportTo(x: number, y: number, z: number, facing?: number, searchReach?: number): void {
    // **Through the put-down rule whenever it leaves her on her own feet** —
    // every change of space, deep link, restored save and backstop is one of
    // these (`world/dismount.ts`). A ride placing her (the keychain rack's
    // stand, a slide's top) owns her pose and is not a put-down: the rule runs
    // when that ride gives her back, in `endRide`.
    if (!this.ridingFlag) {
      const spot = this.putDown(facing === undefined ? { x, y, z } : { x, y, z, facing }, searchReach);
      x = spot.x;
      y = spot.y;
      z = spot.z;
    }
    this.position.set(x, y, z);
    this.previousPosition.copy(this.position);
    this.groundHeight = y;
    this.velocity.set(0, 0, 0);
    this.verticalVelocity = 0;
    this.airborne = false;
    // Landed, wherever this put her: the ground under her is now a different
    // ground entirely. A flight that goes on across is {@link carryTo}'s.
    this.flying = false;
    this.aloft = false;
    this.thrown = false;
    this.jumpHeldFor = 0;
    // Not in the air over anything, nor partway through a frame's strides.
    this.hopClearance = 0;
    this.framePath.count = 0;
    if (facing !== undefined) this.facingAngle = facing;
    this.group.position.copy(this.position);
    faceOnGround(this.group, this.facingAngle);
    this.placeBody();
  }

  /** The iris is held shut over her: `Game` says, every frame. */
  behindCover = false;
  private justCarried = false;

  /**
   * **She has gone inside something the park cannot see into**: a booth's
   * curtain game with two players, where the park goes on for the other
   * child (`game/stalls/booths.ts`). She is not drawn, not solid and not
   * moved, and comes out where she went in. Anything that counts who is
   * standing in the park (the crowd) may ask this as it asks `riding`.
   * Never set with one player: the park stands still for her game.
   */
  get away(): boolean {
    return this.awayFlag;
  }

  setAway(away: boolean): void {
    if (away === this.awayFlag) return;
    this.awayFlag = away;
    this.group.visible = !away;
    // Out of everybody's way; stood again where she is by her next update (`syncBody`).
    if (away) this.body.setEnabled(false);
  }

  private awayFlag = false;

  /**
   * **Into another space without breaking her stride** — over the castle's
   * battlements with the jet pack (`building/roofCrossing.ts`): her feet at
   * `(x, y, z)`, and flying, falling or walking on exactly as she was.
   *
   * In the air she is left in the air wherever her body fits. Otherwise, and
   * on her feet, `floorY` is the floor there and the put-down rule finds her
   * spot on it ({@link teleportTo}).
   */
  carryTo(x: number, y: number, z: number, floorY: number): void {
    this.justCarried = true;
    const inTheAir = this.airborne;
    const { flying, jumpHeldFor, verticalVelocity } = this;
    const { x: goingX, z: goingZ } = this.velocity;
    const clear = (atX: number, atZ: number): boolean => this.fitsAt(_carried.set(atX, y, atZ));
    let spot = { x, y, z };
    if (!inTheAir || !clear(x, z)) {
      const down = this.putDown({ x, y: floorY, z });
      spot = { x: down.x, y: inTheAir && clear(down.x, down.z) ? y : down.y, z: down.z };
    }
    this.position.set(spot.x, spot.y, spot.z);
    this.previousPosition.copy(this.position);
    this.groundHeight = inTheAir ? floorY : spot.y;
    this.hopClearance = Math.max(0, spot.y - floorY);
    this.framePath.count = 0;
    this.group.position.copy(this.position);
    faceOnGround(this.group, this.facingAngle);
    this.placeBody();
    this.velocity.set(goingX, 0, goingZ);
    this.verticalVelocity = verticalVelocity;
    this.body.vUp = verticalVelocity;
    this.airborne = inTheAir;
    this.flying = flying;
    this.jumpHeldFor = jumpHeldFor;
  }

  /** Is there room for her body, its feet at `at`? */
  fitsAt(at: Readonly<Vector3>): boolean {
    return this.physics.standsClear(PLAYER_PUT_DOWN, at.x, at.y, at.z, { exclude: this.body.collider });
  }

  /** Stands her body where she is, at rest (a teleport, a put-down, a spawn). */
  private placeBody(): void {
    this.body.place(this.position.x, this.position.y, this.position.z);
    this.bodyAt.copy(this.position);
  }

  /**
   * After the physics step: where the body is now — carried by what she
   * stands on, moved out of the way of what moved into her — is where she is.
   */
  private settleOnBody(): void {
    const body = this.body;
    if (!body.isEnabled) return;
    // Put somewhere straight since her body last stood her — nothing in the
    // game does, a check's scripted walk does: that is where she is, as
    // {@link syncBody} says at her next update, and the step does not stand
    // her back where her body was left (#891: check:hotel's pet walks, which
    // step the world as `Game` does, had her snap back onto the mattress).
    if (this.bodyAt.distanceToSquared(this.position) > 1e-10 || Number.isNaN(this.bodyAt.x)) {
      this.placeBody();
      return;
    }
    this.position.copy(body.feet);
    this.bodyAt.copy(this.position);
    // Carried or pushed after her strides were written: the frame's path ends
    // where she is, or a doorway reads a line that stops short of her (the
    // path's end and her position differed: check:tap-dash's frame contract).
    const path = this.framePath;
    if (path.count > 0) {
      path.xz[path.count * 2 - 2] = this.position.x;
      path.xz[path.count * 2 - 1] = this.position.z;
    }
    this.facingAngle += body.carriedYaw;
    this.group.position.copy(this.position);
    faceOnGround(this.group, this.facingAngle);
  }

  /** Is she getting about by herself, on the ground: not on a ride or a seat, and not flying? */
  get onOwnFeet(): boolean {
    return !this.ridingFlag && !this.flying;
  }

  /** How far up her umbrella is, 0..1: her left arm holds it (`world/weather/show.ts` says, every frame). */
  umbrella = 0;

  /** Her throwing arm, and any snowball in it (`world/snowballs/Snowballs.ts` says, every frame). */
  readonly snowArm = new SnowArm();
  /** Seconds she still has to smile for. */
  private smiling = 0;

  /** Something has tickled her: she smiles, whatever she is doing. */
  smileFor(seconds: number): void {
    this.smiling = seconds;
  }

  /** Seconds left of {@link turnAbout}. */
  private turning = 0;

  /** To the camera, and once round on the spot with her arms out, to show off what she has on. */
  turnAbout(): void {
    this.faceTheCamera();
    this.turning = TURN_ABOUT_SECONDS;
    this.smileFor(TURN_ABOUT_SECONDS + 1.5);
  }

  faceTheCamera(): void {
    this.facingAngle = CAMERA_YAW_DEGREES * DEG;
    faceOnGround(this.group, this.facingAngle);
  }

  /** Her own solid body, to know her by in an answer from the physics world. */
  get collider(): Collider {
    return this.body.collider;
  }

  /** Which hand has balloon strings in it: 1 her right, -1 her left, 0 neither (`HeldBalloon.ts` says, every frame). */
  stringHand: 1 | 0 | -1 = 0;
  /** How far up that arm is, 0..1, and which it was: an arm lets go as gently as it took hold. */
  /** The top of what she holds on a string, metres over her hand at rest: her name goes over it. */
  stringTop = 0;
  private nameUp = 0;
  private stringArm = 0;
  private stringArmSide: 1 | -1 = 1;

  /** Her hands and her face are free to eat with: not asleep, on the slide, up in the air or in the Rail Race. */
  private get canEat(): boolean {
    if (this.sleeping || this.flying || this.railRaceRide !== null) return false;
    return !this.ridingFlag || this.ridePosture === 'walking' || this.ridePosture === 'seated' || this.ridePosture === 'dining';
  }

  /** What the solid she stands on is called, or null off her feet. */
  get standsOn(): string | null {
    return this.body.standsOn;
  }

  /** True while a ride is driving the character instead of the player. */
  get riding(): boolean {
    return this.ridingFlag;
  }

  /**
   * **Does she use a wheelchair?** The one question anything that treats a
   * wheelchair user differently asks — the ride lifts that will carry her up
   * where a ride is boarded by stairs (`feat/ride-lifts`), the Rail Race's
   * flat-bed cart. Read off the model she is drawn as, which is built from
   * `PlayerState.wheelchair` (the character creator's choice, saved with her),
   * so it changes exactly when her model does.
   *
   * Stairs today: she rolls up them as she walked up them — the character
   * controller's step-up carries her and nothing here special-cases a stair,
   * so a lift, once there is one, is free to take over.
   */
  get usesWheelchair(): boolean {
    return this.model.wheelchair !== null;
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
    this.snowArm.letGo();
    this.pickTime = 0;
  }

  /**
   * **A kick**, as she sends the ball pit's balls flying (`BallPit.kick`,
   * from its "Kick balls" chip): one swing of her right leg, forwards and
   * back. Like {@link pickFlower} it changes nothing but the pose, layered
   * over the one `animate` writes from scratch every frame ({@link applyKick}),
   * so walking off mid-kick or a hop simply takes over.
   */
  kickBalls(): void {
    if (this.ridingFlag || this.airborne) return;
    this.kickTime = 0;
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

  /**
   * **The walk she is asked for this frame**, m/s in the world — the stick, the
   * keys or a tap's route laid onto the ground, before she has eased into it.
   * Zero when nothing asks her to move. Her line reads it to see where she is
   * about to go, not only where she has been going: turned round on the spot,
   * her velocity still points the old way for a few frames, and the pets she
   * is turning back into need those frames to get out of her way.
   */
  get walkAsked(): Readonly<Vector3> {
    return this.desiredVelocity;
  }

  /** Downward speed, negative while falling. Rides and trampolines read this. */
  get verticalSpeed(): number {
    return this.verticalVelocity;
  }

  get isAirborne(): boolean {
    return this.airborne;
  }

  /**
   * **Where she stands** — her feet, or, in the air, the point on what she
   * will come down on straight down her up (`groundHeight` is its height),
   * written into `target`. For anything that asks where she *stands* rather
   * than where she is drawn: the train waits for a child standing on its roof
   * whether or not she is mid-jump (`ParkTrain.lookout` — PR #722's review: a
   * jump took her feet out of its reach, and it pulled away under her).
   *
   * **A point, not a height.** Out in the park up leans, so what she will come
   * down on is not under her in world `x` and `z`: 1.3 m up a jump on the
   * train's roof, 11° out, it is 0.25 m from her drawn `x`/`z`. Her drawn `x`
   * and `z` with this height was a place she never was (#895: the train read
   * her as off its roof and crept on under her).
   */
  feetSurfaceAt(target: Vector3): Vector3 {
    const up = this.body.up;
    const hop = Math.abs(up.y) > 0.1 ? (this.position.y - this.groundHeight) / up.y : 0;
    return target.copy(this.position).addScaledVector(up, -hop);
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
   * Two things ask, and before this getter existed they could only have
   * asked by keeping a copy: the dust off her heels ({@link spawnRunningDust})
   * and the library owl's "Shhh!" (#718).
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

  /** Turns her where she stands, by `most` radians at the most: to face whoever she is talking to. */
  turnTo(facing: number, most: number): void {
    this.facingAngle = turnTowards(this.facingAngle, facing, most);
    faceOnGround(this.group, this.facingAngle);
  }

  /**
   * How high her feet are above the ground under them, in metres — 0 walking,
   * positive mid-hop or in flight: how far her body would drop to land.
   *
   * The parade borrows it, so the line is up in the air with her rather than
   * shoved about by things it is currently ten metres above.
   */
  get heightAboveGround(): number {
    return this.hopClearance;
  }

  /** {@link heightAboveGround} while her jet pack has her up there, and 0 for a hop or a bounce: how far back the camera stands. */
  get flightHeight(): number {
    return this.flying || (this.aloft && this.hopClearance > OVER_A_HOP) ? this.hopClearance : 0;
  }

  /** Throws the character upwards — the trampoline, later the corgi balloon. */
  launch(speed: number): void {
    this.thrown = true;
    this.aloft = false;
    this.verticalVelocity = speed;
    this.airborne = true;
    this.body.vUp = speed;
  }

  /**
   * **Hops her out of the way of something that is coming** — a train, on a track she has landed on: up and to the side
   * along `(dx, dz)`, metres a second, for `seconds`, whatever her stick says; her pack lets her down from there.
   */
  hopAside(dx: number, dz: number, seconds: number): void {
    this.asideVelocity.set(dx, 0, dz);
    this.asideFor = seconds;
    this.body.vUp = Math.max(this.body.vUp, HOP_ASIDE);
  }

  private readonly asideVelocity = new Vector3();
  private asideFor = 0;

  /**
   * Shoves the character sideways without them asking — escalators, a moving
   * walkway, a child brushing past. Her body is swept along the shove, so
   * whatever is in the way stops it, and it changes neither her walk nor her
   * fall (`CharacterBody.shove`).
   *
   * `_fromASeat` is the crowd's word for a shove from a child sat on a seat
   * (`NpcSystem`); a seated child is solid like any other, so the seat she is
   * on is taken whoever asks. Transitional (#891): it goes when the crowd
   * stops passing it.
   */
  nudge(dx: number, dz: number, _fromASeat = false): void {
    this.syncBody();
    this.body.shove({ x: dx, y: 0, z: dz });
    this.position.copy(this.body.feet);
    this.bodyAt.copy(this.position);
    this.group.position.copy(this.position);
  }

  /**
   * Hands the character to a ride: input, her body and gravity stop applying.
   *
   * `holder` is required — see {@link RideHolder}: whatever takes her must be
   * able to give her back on request.
   */
  beginRide(holder: RideHolder): void {
    const was = this.ridingFlag ? this.holder : null;
    this.ridingFlag = true;
    this.holder = holder;
    // Onto the ride's own seat: her chair folds away and her bag goes on her
    // back, ready for the pets who ride with her. A ride that carries her in
    // her chair says so straight after this (`ridesInChair`); a scripted walk
    // gets it back on its first frame (`animate`).
    this.ridesInChair = false;
    this.model.wheelchair?.setOut(false);
    // The ride holds her: her body is out of the world until she is given back.
    this.body.setEnabled(false);
    // Every ride is sat in until it says otherwise, so a ride that has never
    // heard of postures cannot inherit one from the ride before it.
    this.ridePosture = 'seated';
    // …and nobody boards anything asleep. Same reasoning, same line.
    this.sleeping = false;
    this.rideFace = null;
    this.scriptedWalkSpeed = 0;
    this.velocity.set(0, 0, 0);
    this.verticalVelocity = 0;
    this.airborne = false;
    // The ride is flying her now. She keeps the pack on — it is hers — but it
    // stops being what holds her up, and its flames go out (see `update`).
    this.flying = false;
    this.aloft = false;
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
    return lowestUnderside((visit) => {
      this.model.root.traverseVisible((node) => {
        const mesh = node as Partial<Mesh>;
        const position = mesh.isMesh ? mesh.geometry?.attributes['position'] : undefined;
        if (!mesh.matrixWorld || !position) return;
        _restMatrix.multiplyMatrices(_restInverse, mesh.matrixWorld);
        for (let i = 0; i < position.count; i += 1) {
          _restVertex.fromBufferAttribute(position as BufferAttribute, i).applyMatrix4(_restMatrix);
          // A model faces +Z with +X on her LEFT (three.js's right-handed frame),
          // so "across to her right" is −x.
          visit(-_restVertex.x, _restVertex.y, _restVertex.z);
        }
      });
    }, floorAt, binSize);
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
   * **Give her back from whatever has her, now** — `check:exits`' way off
   * every ride, and the other checks' and tests' way to start from her own two
   * feet; the game itself never calls it. Asks the holder to let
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
    this.ridesInChair = false;
    // Stand her back up before handing her over, or she walks away lying down.
    this.ridePosture = 'seated';
    // …and wake her up, or she walks away with her eyes shut.
    this.sleeping = false;
    this.rideFace = null;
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
    // The surface under her, not the height she is let go at: the slide's
    // little drop is gravity's to close, from the floor's own reference.
    this.groundHeight = spot.floor;
    // Moving, or let go above the floor: in the air, and gravity closes it.
    // Otherwise on her feet already — a put-down is a placing, not a drop.
    this.airborne = velocity !== undefined || spot.y > spot.floor + 1e-6;
    this.flying = false;
    this.aloft = false;
    this.thrown = velocity !== undefined;
    this.jumpHeldFor = 0;
    if (exit.facing !== undefined) this.facingAngle = exit.facing;
    this.group.position.copy(this.position);
    faceOnGround(this.group, this.facingAngle);
    this.body.setEnabled(true);
    this.placeBody();
    this.body.vUp = this.verticalVelocity;
    // Told last, standing where she was put down — see {@link watchRides}.
    for (const watcher of this.rideWatchers) watcher(null);
  }

  /**
   * **Her drawn self as it lies now**: where and how the whole of her is laid,
   * and each part's bend — copied, for {@link getUpFrom} to rise from once the
   * ride has let her go and her parts are put back.
   */
  lyingPose(): LyingPose {
    return {
      at: this.group.position.clone(),
      turn: this.group.quaternion.clone(),
      parts: POSED_PARTS.map((name) => ({ turn: this.model[name].quaternion.clone(), at: this.model[name].position.clone() })),
    };
  }

  /**
   * **She gets up from where she lay**, over {@link GET_UP_SECONDS}: her drawn
   * self turns and lifts from `lying` to standing where {@link endRide} has
   * just put her, and her own walk is held still until she is up. Her body is
   * stood there already; this is how she is drawn on the way.
   */
  getUpFrom(lying: LyingPose): void {
    this.gettingUpNow = {
      t: 0,
      from: lying,
      own: POSED_PARTS.map((name) => ({ turn: this.model[name].quaternion.clone(), at: this.model[name].position.clone() })),
      laid: false,
    };
    this.velocity.set(0, 0, 0);
    this.holdGettingUp();
  }

  /** True while she is getting up from lying ({@link getUpFrom}). */
  get gettingUp(): boolean {
    return this.gettingUpNow !== null;
  }

  /** Each frame, first: her parts back as her own pose had them, and the rise moved on. */
  private advanceGettingUp(dt: number): void {
    const rise = this.gettingUpNow;
    if (!rise) return;
    if (rise.laid) {
      POSED_PARTS.forEach((name, i) => {
        this.model[name].quaternion.copy(rise.own[i]!.turn);
        this.model[name].position.copy(rise.own[i]!.at);
      });
      rise.laid = false;
    }
    rise.t += dt;
    if (rise.t >= GET_UP_SECONDS || this.ridingFlag) this.gettingUpNow = null;
  }

  /**
   * After the step, last: the rise laid over her as the frame stood her —
   * the whole of her from where she lay to where she stands, and each part
   * from its bend to her own pose. Asked twice in one frame, it lays it once.
   */
  private holdGettingUp(): void {
    const rise = this.gettingUpNow;
    if (!rise) return;
    if (!rise.laid) {
      POSED_PARTS.forEach((name, i) => {
        rise.own[i]!.turn.copy(this.model[name].quaternion);
        rise.own[i]!.at.copy(this.model[name].position);
      });
    }
    const k = smoothstep(0, 1, rise.t / GET_UP_SECONDS);
    _standAt.copy(this.position);
    faceOnGround(this.group, this.facingAngle);
    _standing.copy(this.group.quaternion);
    this.group.position.lerpVectors(rise.from.at, _standAt, k);
    this.group.quaternion.slerpQuaternions(rise.from.turn, _standing, k);
    POSED_PARTS.forEach((name, i) => {
      const part = this.model[name];
      part.quaternion.slerpQuaternions(rise.from.parts[i]!.turn, rise.own[i]!.turn, k);
      part.position.lerpVectors(rise.from.parts[i]!.at, rise.own[i]!.at, k);
    });
    rise.laid = true;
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
    // A long tapped journey does not make her faster: it fast-forwards the
    // whole world (`entities/timeWarp.ts`), and she walks through it.
    const speedLimit = PLAYER_MAX_SPEED * (input.isDown('sprint') ? PLAYER_SPRINT_MULTIPLIER : 1) * this.speedMultiplier * this.leafDrag;

    if (inputLength > 1e-4) {
      this.desiredVelocity.copy(this.moveDirection).multiplyScalar(speedLimit);
      // **Into the way she is heading roughly at**: a thumb aimed within 30°
      // of a narrow way in — the slide's mouth, a doorway, a gap — is turned
      // into it (`CharacterBody.wayIn`). Her own thumb only, on her feet: a
      // tapped route is already planned through the way it takes.
      if (input.manualMoveActive && !this.airborne && !this.flying) {
        const turn = this.body.wayIn(this.desiredVelocity.x, this.desiredVelocity.z);
        if (turn !== 0) {
          const { x, z } = this.desiredVelocity;
          this.desiredVelocity.x = x * Math.cos(turn) + z * Math.sin(turn);
          this.desiredVelocity.z = -x * Math.sin(turn) + z * Math.cos(turn);
        }
      }
    } else {
      this.desiredVelocity.set(0, 0, 0);
    }

    // --- acceleration -------------------------------------------------------
    const rate = inputLength > 1e-4 ? PLAYER_ACCELERATION : PLAYER_DECELERATION;
    // In the air her pack does it (`JetpackFlight`).
    if (!this.flying || this.hopClearance <= TOUCHING) approach(this.velocity, this.desiredVelocity, rate * this.grip * dt);
    if (this.asideFor > 0) {
      this.asideFor -= dt;
      this.desiredVelocity.copy(this.asideVelocity);
      if (!this.flying) this.velocity.copy(this.asideVelocity);
    }
    return inputLength;
  }

  update(context: FrameContext): void {
    // Carried into another space, and nobody can see her yet: she goes on from
    // the spot she was carried to, not from wherever she got to in the dark.
    if (!this.behindCover) this.justCarried = false;
    if (this.justCarried && !this.ridingFlag) return;
    if (this.awayFlag) return;

    const { dt } = context;
    this.advanceGettingUp(dt);

    // Before the ride check, so a rainbow started on the ground still finishes
    // if you hop straight onto something. Dust settles on the same terms — the
    // puffs from her last stride should not freeze in mid-air because she
    // stepped onto the escalator.
    this.hopRings.update(dt);
    this.dust.update(dt);

    if (this.ridingFlag) {
      // The ride positions us; all we do is hold a suitably delighted pose.
      //
      // The ride pose itself is applied *inside* `animate`, not after it — see
      // the end of that method for why the difference cost this project three
      // days. Calling it out here, after `animate` returned, made it the last
      // writer of `body.rotation.x` and silently deleted the Rail Race's entire
      // pose from the screen.
      this.wornJetpack?.setThrust(0);
      this.hopRings.unmark();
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

    this.move(context);
  }

  /**
   * **A frame on her own feet.** She asks; her body moves.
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
  private move(context: FrameContext): void {
    const { dt, input } = context;
    const body = this.body;
    this.syncBody();
    this.steer(context);
    // Getting up: not walking yet (`getUpFrom`).
    if (this.gettingUpNow) this.velocity.set(0, 0, 0);
    this.previousPosition.copy(this.position);
    const wasFlying = this.flying;

    // --- hop, and — held past a beat — the jet pack --------------------------
    // One button does both; see "THE JET PACK" above. A tap is a hop from
    // anything holding her up, pack or no pack, and still held after
    // {@link JETPACK_HOLD_THRESHOLD} the hop becomes a take-off where there is
    // room to fly: the hop that never came back down.
    const canFly = this.canFlyHere;
    let hopped = false;
    if ((input.justPressed('jump') || input.navigationHop) && body.supported && !this.flying && !this.gettingUpNow) {
      body.vUp = JUMP_SPEED;
      this.jumpHeldFor = 0;
      hopped = true;
      this.spawnHopRing(this.position.y);
    }
    if ((hopped || !body.grounded) && !this.flying) {
      this.jumpHeldFor = input.isDown('jump') ? this.jumpHeldFor + dt : 0;
      if (canFly && this.jumpHeldFor >= JETPACK_HOLD_THRESHOLD) this.flying = true;
    }
    if (this.flying || hopped || (this.hopClearance > OFF_THE_GROUND && !this.thrown)) this.aloft ||= canFly;
    // Off an edge or a roof: that is flying too, and the line comes with her.
    if (this.aloft && canFly && !body.grounded && this.hopClearance > OVER_A_HOP) this.flying = true;
    // Taking the pack off mid-air takes the thrust away, not the flight: she
    // finishes the way down as if she had let go.
    if (this.flying && !canFly) this.flying = false;
    // The pack, held: climb, easing off into the ceiling over her own ground.
    // Let go: gravity, and there is nothing else to press to come down — held
    // back from a hard landing ({@link FLY_DESCENT_AT_GROUND}).
    const thrusting = this.flying && input.isDown('jump');
    // How fast she would go down: gently, and gentler still at the ground.
    const high = this.hopClearance - FLY_SOFTENS_AT;
    const most = high > 0 ? FLY_DESCENT + FLY_DESCENT_PER_METRE * high : FLY_DESCENT + ((FLY_DESCENT - FLY_TOUCHDOWN) * high) / FLY_SOFTENS_AT;
    let gravity: number = GRAVITY;
    const flew = this.flying && dt > 0 && (thrusting || this.hopClearance > TOUCHING);
    if (flew) {
      let wantUp = -most;
      if (thrusting) {
        const rise = FLY_RISE_SPEED + (FLY_RISE_SPEED_HIGH - FLY_RISE_SPEED) * clamp01(this.hopClearance / FLY_RISES_FASTEST_AT);
        // Room to slow down in, however fast she is coming up to it.
        wantUp = rise * clamp01((this.flyCeiling - this.hopClearance) / Math.max(FLY_CEILING_EASE, (rise * rise) / FLY_SLOWS_AT));
      }
      // What ran into her since (a train, `CharacterBody.afterStep`) gave her its push.
      const { pushed } = body;
      const push = pushed.length();
      if (push > 1e-4) this.velocity.addScaledVector(_shoved.set(pushed.x, 0, pushed.z), Math.min(push / dt, SHOVED_MOST) / push);
      this.flight.advance(dt, this.velocity, this.gettingUpNow ? _still : this.desiredVelocity, body.vUp, wantUp, FLY_VERTICAL_ACCELERATION, thrusting ? GRAVITY : FLY_LET_GO);
      gravity = (body.vUp - this.flight.rises) / dt;
      _flown.copy(this.velocity).sub(this.flight.mean);
      this.velocity.copy(this.flight.mean);
    } else {
      this.flight.rest(dt);
      // Down on a roof she slides off it under her own weight, no faster than that; and a hop goes up as it always did.
      if (this.aloft && body.vUp <= 0 && dt > 0) {
        if (this.hopClearance > TOUCHING) gravity = Math.max(-FLY_VERTICAL_ACCELERATION, Math.min(FLY_LET_GO, (body.vUp + most) / dt));
        else gravity = Math.min(GRAVITY, Math.max(0, (body.vUp + most) / dt));
      }
    }
    const speedBefore = Math.hypot(this.velocity.x, this.velocity.z);

    // --- the move -------------------------------------------------------------
    body.velocity.set(this.velocity.x, 0, this.velocity.z);
    // What the stick asks for, so what she walks into she slides along at a
    // share of it (`CharacterBody.slideAlong`) — nothing while she gets up.
    if (this.gettingUpNow) body.walkIntent.set(0, 0, 0);
    else body.walkIntent.copy(this.desiredVelocity);
    body.move(dt, gravity);
    this.position.copy(body.feet);
    this.bodyAt.copy(this.position);
    this.verticalVelocity = body.vUp;

    // Keep what she moved: the body's walk, along the ground, at the speed it
    // carried her and in the direction it went. A wall takes speed away and
    // never adds it. Mostly taken away is {@link blocked}: a dash
    // (`TapNavigator`) walks until it is past whatever she met.
    //
    // **Back to a plan walk by undoing how the body laid it**, not by dropping
    // its height. The body lays her plan walk onto the ground along her up
    // (`CharacterBody.move`), which shortens the part of it along the way up
    // leans; dropping the height of what it moved did not lengthen that part
    // back, so every frame the part *across* the lean grew against it — by
    // 1/cos² of her lean a frame, double at 45°. Out at the rim, pushed
    // straight down a steep deck, she flew off it and drifted 3 m sideways
    // in the air, off its side (check:deck-fallthrough, 60 fps). The plan walk
    // that lays onto what she moved is that move less as much of up as cancels
    // its height: exactly the walk the body was given, when nothing turned it.
    this.blockedValue = false;
    if (dt > 0) {
      const walked = body.velocity;
      const moved = walked.length();
      this.blockedValue = speedBefore > 1 && moved < speedBefore * 0.5;
      if (moved <= speedBefore + 1e-6) {
        const up = body.up;
        const unlay = Math.abs(up.y) > 0.1 ? walked.y / up.y : 0;
        const planX = walked.x - up.x * unlay;
        const planZ = walked.z - up.z * unlay;
        const across = Math.hypot(planX, planZ);
        const scale = across > 1e-9 ? moved / across : 0;
        this.velocity.set(planX * scale, 0, planZ * scale);
      }
      // Swept at the frame's mean speed; she goes on at its last, less whatever she met took.
      if (flew) this.velocity.add(_flown);
    }

    // --- where she is: on the ground, or how high over it ---------------------
    this.airborne = !body.grounded;
    let hopHeight = 0;
    if (this.airborne) {
      const drop = body.drop(LOOK_DOWN);
      hopHeight = Number.isFinite(drop) ? drop : LOOK_DOWN;
      this.groundHeight = this.position.y - hopHeight * body.up.y;
      this.burns = thrusting ? 1 : this.aloft ? FLY_IDLE_THRUST : 0;
      this.wornJetpack?.setThrust(this.burns);
    } else {
      this.groundHeight = this.position.y;
      // And a rainbow on the way back in, so landing from a flight is an event too.
      if (wasFlying) this.spawnHopRing(this.position.y);
      this.flying = false;
      this.aloft = false;
      this.thrown = false;
      this.jumpHeldFor = 0;
      this.wornJetpack?.setThrust(0);
    }
    this.hopClearance = hopHeight;
    this.markLanding();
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
    if (!body.isEnabled) body.setEnabled(true);
    if (this.bodyAt.distanceToSquared(this.position) > 1e-10 || Number.isNaN(this.bodyAt.x)) this.placeBody();
  }

  /** Her facing, her gait and her pose, from how she moved this frame. */
  private poseFrame(context: FrameContext, hopHeight: number): void {
    const { dt } = context;
    // --- facing -------------------------------------------------------------
    const planarSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    // In the air, where she steers: not round again as she drifts to a stop.
    const heading = this.flying ? this.desiredVelocity : this.velocity;
    if (planarSpeed > 0.35 && Math.hypot(heading.x, heading.z) > 0.35) {
      const target = Math.atan2(heading.x, heading.z);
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
    // Let go on ice, she stops walking and goes on: her feet stand, her arms balance.
    const gliding = this.grip < 1 && !this.airborne && this.desiredVelocity.lengthSq() === 0 && planarSpeed > 0.6;
    this.glide = damp(this.glide, gliding ? clamp01(planarSpeed / PLAYER_MAX_SPEED) : 0, 0.07, dt);
    this.gait = damp(this.gait, gliding ? 0 : clamp01(planarSpeed / PLAYER_MAX_SPEED), 0.07, dt);
    // The legs stop speeding up at `DASH_CADENCE_SPEED` **on the wall clock**;
    // past it each stride covers more ground. In real time — every walk and
    // sprint — this is the stride-locked cycle it always was. While a long
    // journey fast-forwards the world (`timeWarp.ts`) a walk would cycle ten
    // times a frame's worth and strobe, so the cap comes down with the scale.
    const cadence = DASH_CADENCE_SPEED / Math.max(1, context.timeScale ?? 1);
    if (!gliding) this.walkPhase += Math.min(planarSpeed, cadence) * PLAYER_BOB_CYCLES_PER_METRE * TAU * dt;
    if (this.walkPhase > TAU) this.walkPhase -= TAU;
    // How far past a sprint she is going, as a share of a sprint: 0 at a
    // sprint and below, 1 at twice a sprint and above. Only a dash gets there.
    const sprintSpeed = PLAYER_MAX_SPEED * PLAYER_SPRINT_MULTIPLIER;
    this.dashLean = damp(this.dashLean, clamp01((planarSpeed - sprintSpeed) / sprintSpeed), 0.08, dt);

    this.spawnRunningDust();

    // The pose is drawn once a frame, not once a stride: in a fast-forwarded
    // frame `FrameStrides` clears {@link poseThisUpdate} on every stride but the
    // last, and the time those strides took is handed to the one that draws.
    this.poseSeconds += dt;
    if (this.poseThisUpdate) {
      this.animate(context, hopHeight, this.poseSeconds);
      this.poseSeconds = 0;
    }
  }

  /** Renames the character and rebuilds the floating label. */
  setName(name: string): void {
    this.store.setPlayerName(name);
    this.label.setName(this.store.get().player.name);
    this.model.setShirtName(this.store.get().player.name);
  }

  /**
   * Her name whole on the screen `view` is about to draw, notch and all: lifted
   * over her balloons, it comes back down from the top edge as far as it must,
   * over the tip of her hat if she is seen very close.
   */
  keepNameInView(view: LabelView): void {
    const { sprite } = this.label;
    sprite.material.depthTest = true;
    if (this.nameUp < 0.01) return;
    sprite.updateWorldMatrix(true, false);
    if (!this.label.measure(view, nameRect)) return;
    const over = safeTopPx() + NAME_MARGIN * minTextPx() - nameRect.top;
    // Brought down among her balloons, it is drawn in front of them.
    sprite.material.depthTest = over <= 0;
    if (over <= 0) return;
    // A metre up her own body, in dots of the screen.
    nameAt.setFromMatrixPosition(sprite.matrixWorld);
    const upright = nameUpward.setFromMatrixColumn(this.group.matrixWorld, 1).normalize();
    const above = nameAbove.copy(nameAt).add(upright).project(view.camera).y;
    const here = nameAt.project(view.camera).y;
    const dots = ((above - here) * view.height) / 2; // flat-ok: screen heights, not the world
    if (dots > 1) sprite.position.y -= Math.min(this.nameUp + NAME_OVER_HAT, over / dots);
  }

  dispose(): void {
    this.label.dispose();
    this.hopRings.root.removeFromParent();
    this.hopRings.dispose();
    this.dust.root.removeFromParent();
    this.dust.dispose();
    this.steam.dispose();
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

  /** The hop's rainbow, laid on whatever is straight under her while she flies: where she comes down if she lets go. */
  private markLanding(): void {
    const world = this.group.parent;
    if (this.flightHeight === 0 || !world) {
      this.hopRings.unmark();
      return;
    }
    const { up } = this.body;
    if (!this.body.under(this.hopClearance + 1, _landing, _landingUp)) _landing.copy(this.position).addScaledVector(up, -this.hopClearance);
    if (this.hopRings.root.parent !== world) world.add(this.hopRings.root);
    // Beside a wall or a trunk what is under her is steep, and a ring stood on it says nothing.
    if (_landingUp.dot(up) < 0.7) _landingUp.copy(up);
    this.hopRings.mark(_landing, _landingUp, this.hopClearance);
  }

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
  }

  /**
   * **The one put-down** — `world/dismount.ts`'s rule, asked of her own body.
   * `endRide` and `teleportTo` are its only callers.
   */
  private putDown(spot: RideExit, searchReach?: number): PutDown {
    const result = putDown(this.physics, spot, PLAYER_PUT_DOWN, { exclude: this.body.collider }, searchReach);
    this.lastPutDown = result;
    this.putDowns += 1;
    return result;
  }

  /**
   * **Where feet come to rest at `(x, z)`, reached from `y`**: the first solid
   * straight down from a step above `y` — the ground there, or the top of
   * something within a step of it. Public for the one thing that walks where
   * she walks and must stand where she stood: her parade, which retraces her
   * steps (`Parade.groundAt`), so a companion following her up onto a bed is
   * on the bed rather than inside it. `y` itself when nothing is there.
   */
  standingAt(x: number, z: number, y: number): number {
    const step = BUILDING_STEP_UP;
    const ground = this.physics.groundBelow(x, y + step, z, step + LOOK_DOWN);
    return ground ? ground.y : y;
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
  /** How hard her pack burns now, 0..1. */
  get packBurns(): number {
    return this.burns;
  }

  /** Her own up, where she is. Not to be written to. */
  get up(): Vector3 {
    return this.body.up;
  }

  get topHeight(): number {
    return this.labelTopHeight();
  }

  /** The hat she has on, as drawn; `null` for none. */
  get hatShape(): Object3D | null {
    return this.wornHat?.shape ?? null;
  }

  /** One frame of {@link kickBalls}'s swing, over the pose `animate` has just written. */
  private applyKick(dt: number): void {
    if (this.kickTime < 0) return;
    if (this.ridingFlag || this.airborne) {
      this.kickTime = -1;
      return;
    }
    const t = this.kickTime;
    this.kickTime += dt;
    if (this.kickTime >= KICK_SECONDS) this.kickTime = -1;
    // The one kick, shared with the crowd's (`kickPose.ts`).
    layKick(this.model, kickSwing(t));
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
   * The flying pose: arms out like wings, legs trailing, leaning the way her
   * pack is pushing her.
   *
   * Eased in and out on {@link flightPose} rather than switched, so taking off
   * and landing are a moment rather than a snap — and so the pose survives the
   * frame she touches down on, which is the frame `flying` goes false. The
   * pose itself is `flightPose.ts`'s, which a flying child of the crowd shares.
   */
  private applyFlightPose(dt: number): void {
    const wanted = this.flying ? 1 : 0;
    this.flightPose = damp(this.flightPose, wanted, 0.08, dt);
    const weight = this.flightPose;
    if (weight <= 0.002) return;

    // The lean that carries her (`JetpackFlight.lean`), as she faces: turned into the way she goes, it is forwards.
    const { lean } = this.flight;
    const sin = Math.sin(this.facingAngle);
    const cos = Math.cos(this.facingAngle);
    const pitch = Math.atan(lean.x * sin + lean.z * cos);
    const roll = -Math.atan(lean.x * cos - lean.z * sin);
    if (this.model.wheelchair && !this.ridingFlag) leanWheelchair(this.model.root, pitch * weight, roll * weight);
    else layFlight(this.model, weight, pitch, roll);
  }

  /**
   * **Her wheelchair, this frame**, if she uses one: whether she is sat in it,
   * and if so the push in place of the walk, the wheels rolling the ground she
   * covered, and a wheelie while she is off the ground.
   *
   * She is in it on her own wheels, on a scripted walk (`'walking'` — the bus
   * arrival rolls her into the park) and on a ride that carries the chair
   * ({@link ridesInChair}). On any other ride or seat she has transferred to
   * the ride's seat: the chair folds away and her bag is on her back.
   */
  private animateWheelchair(gait: number, phase: number, breathe: number, dt: number): void {
    const model = this.model;
    const chair = model.wheelchair;
    if (!chair) return;
    const inChair = !this.ridingFlag || this.ridePosture === 'walking' || this.ridesInChair;
    chair.setOut(inChair);
    if (!inChair) {
      // Square again, in case she boarded mid-wheelie; the ride's own pose
      // (written after this) owns the turn from here.
      this.wheelie = 0;
      tipWheelie(model.root, 0);
      leanWheelchair(model.root, 0, 0);
      this.chairAt.set(Number.NaN, 0, 0);
      return;
    }
    poseInWheelchair(model, { phase, gait, breathe, headHeight: model.headHeight });
    // The ground she covered since last frame turns the wheels: always
    // forwards, because she always faces the way she goes. A teleport is not
    // a roll, so a jump of more than a stride does not spin them; nor is being
    // carried along a track on the flat-bed.
    if (!Number.isNaN(this.chairAt.x) && this.railRaceRide === null) {
      const covered = Math.hypot(this.position.x - this.chairAt.x, this.position.z - this.chairAt.z);
      if (covered < 1) this.chairRolled += covered;
    }
    this.chairAt.copy(this.position);
    chair.chair.roll(this.chairRolled);
    this.wheelie = damp(this.wheelie, this.airborne && !this.flying && !this.ridingFlag ? 1 : 0, 0.06, dt);
    tipWheelie(model.root, this.wheelie);
    leanWheelchair(model.root, 0, 0);
  }

  private animate(context: FrameContext, hopHeight: number, dt: number = context.dt): void {
    const { elapsed } = context;
    const model = this.model;
    // Applied at the very end of this method — see `railRaceDuck`.
    // Nothing of the walk, nor of standing about, while she flies.
    const flown = 1 - this.flightPose;
    const gait = this.gait * flown;
    const phase = this.walkPhase;

    // Bob: the body rises on each step. Two bumps per stride, hence phase * 2.
    const bob = Math.abs(Math.sin(phase)) * PLAYER_BOB_HEIGHT * gait;
    // Idle breathing keeps the character alive when standing still.
    const breathe = Math.sin(elapsed * 1.9) * 0.014 * (1 - gait) * flown;
    model.body.position.y = bob + breathe + Math.min(hopHeight, JUMP_APEX_HEIGHT) * 0.12 * flown;

    // Squash and stretch: compressed at the bottom of the step, stretched at
    // the top. Small numbers — any more and it looks like jelly.
    const squash = 1 - Math.cos(phase * 2) * 0.045 * gait;
    model.body.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));

    // Lean into the run, and roll gently side to side.
    // A dash leans further in still, and swings everything wider: a child
    // pelting flat out, not a walk played fast (`dashLean`).
    const dash = this.dashLean;
    model.body.rotation.x = lerp(0, -0.13, gait) - 0.22 * dash + (this.airborne ? -0.1 : 0);
    model.body.rotation.z = Math.sin(phase) * (this.wornHat?.inOutfit ? WADDLE : 0.045) * gait;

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

    if (this.glide > 0.01) {
      const { glide } = this;
      model.body.rotation.x += 0.16 * glide;
      model.leftArm.rotation.z += 0.95 * glide;
      model.rightArm.rotation.z -= 0.95 * glide;
      model.leftLeg.rotation.x -= 0.32 * glide;
      model.rightLeg.rotation.x += 0.22 * glide;
    }

    // In her wheelchair: the walk above becomes a push, and the flourishes
    // below (a flower, a kick, flying) layer over her sitting just as they do
    // over her walking.
    this.animateWheelchair(gait, phase, breathe, dt);
    holdUmbrella(model, this.umbrella);
    const raised = this.stringHand !== 0;
    if (raised) this.stringArmSide = this.stringHand < 0 ? -1 : 1;
    this.stringArm = damp(this.stringArm, raised ? 1 : 0, 0.08, dt);
    holdStrings(model, this.stringArmSide, this.stringArm);

    // Bend, pick, smell. Layered on top of everything above, and on top of a
    // pose that has just been written from scratch — see `applyFlowerPick`.
    this.applyFlowerPick(dt, gait);
    // A kick at the ball pit's balls, layered the same way.
    this.applyKick(dt);
    this.snowArm.pose(model, gait);
    this.smiling = Math.max(0, this.smiling - dt);
    if (this.turning > 0) {
      this.turning = Math.max(0, this.turning - dt);
      const through = 1 - this.turning / TURN_ABOUT_SECONDS;
      const out = Math.sin(through * Math.PI);
      model.root.rotation.y = smoothstep(0, 1, through) * Math.PI * 2;
      if (this.turning === 0) model.root.rotation.y = 0;
      model.leftArm.rotation.z += 1.1 * out;
      model.rightArm.rotation.z -= 1.1 * out;
    }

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
    this.eating.update(dt, this.canEat);
    this.face.update(
      dt,
      this.sleeping
        ? 'blink'
        : this.eating.face !== null
          ? this.eating.face
        : this.railRaceFrown
          ? 'frown'
          : (this.rideFace ?? (this.waterHappy || this.beaming || this.smiling > 0 || this.smelling ? 'happy' : 'neutral')),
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
    // A ride carrying her in her chair keeps her chair's pose, not its seat's.
    if (this.ridingFlag && !this.ridesInChair) {
      applyRidePose(model, this.climbWave, elapsed, this.ridePosture);
      // The fireworks are watched in the rain too, umbrella in hand.
      holdUmbrella(model, this.umbrella);
    }
    // Over all of those, sat down or walking: the hand with the food in it, and her head.
    this.eating.pose(this.ridingFlag && this.ridePosture !== 'walking');

    // The Rail Race's own pose, last of all — everything above has just
    // finished writing `body.rotation.x`, `body.scale` and `head.rotation.x`,
    // which are the three things it needs to own outright while she is ducking.
    // See `railRace/duckPose.ts` and `railRaceRide`.
    if (this.railRaceRide !== null) {
      poseRailRaceRider(model, this.railRaceRide);
      // On the flat-bed, in her own chair (`RailRace.requestBoard`).
      if (this.ridesInChair && model.wheelchair) keepInWheelchair(model);
    }

    // Secondary motion the model owns: the swishy ponytail, if that is what
    // the child chose. Last, and deliberately so — it is pinned to the world
    // position of an anchor on the head, and the head's pose for this frame
    // was only just written above (the duck included). See
    // `CharacterModel.update`.
    model.update(dt);

    this.steam.update(dt, this.eating.spicy.since, model, this.group.parent);

    // The name label counter-rotates so it never tips with the character.
    // Over her umbrella, or over her balloons, which are never quite straight up.
    const nameTop = this.labelTopHeight();
    this.nameUp = damp(this.nameUp, this.stringHand === 0 ? 0 : Math.max(0, HAND_UP + this.stringTop - 0.5 - nameTop), 0.12, dt);
    this.label.sprite.position.y = nameTop + Math.max(this.umbrella * UMBRELLA_TOPS, this.nameUp) + Math.max(0.42, this.label.sprite.scale.y * NAME_CLEAR * clamp01(this.flightHeight / FLY_SOFTENS_AT)) + bob + Math.sin(elapsed * 1.3) * 0.03;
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
