import { DOOR_FRAMES_GLB, doorFrameSolid, type PlacedDoorFrame } from '../../art/models/doorFrames';
import type { ManagedLabel } from '../../ui/LabelManager';
import { damp } from '../../core/mathUtils';
import { isDrawn } from '../../core/drawn';
import { Group, Object3D, Quaternion, Raycaster, Vector2, Vector3, type PerspectiveCamera } from 'three';
import { BUILDING_FLOOR_COUNT, BUILDING_HALF_Z, BUILDING_SLAB, BUILDING_STEP_UP, INTERIOR_HALF_Z, INTERIOR_ORIGIN_X, INTERIOR_ORIGIN_Z, PARK_FLY_CEILING, SLIDE_SPEED } from '../../core/constants';
import { BUILDING_CENTRE_X, BUILDING_CENTRE_Z } from './layout';
import { bandContains, bandWalkedThrough, distanceToBand, type PortalBand } from '../tapSpacing';
import type { SpaceChangeKind, SpaceManager, SpaceTransitionControls } from '../SpaceManager';
import { Occupancy, type Visitor, type VisitorHost } from '../occupancy';
import {
  CASTLE_FLOORS,
  CASTLE_HALL,
  CASTLE_MALL,
  CASTLE_ROOF,
  castleFloorAt,
  floorX,
  floorZ,
  type CastleFloor,
} from './floors';
import { GIANT_SLIDE_SPEED, SLIDE_PLAN } from '../slide/plan';
import { CASTLE_SLIDE_STEPS, onStepsPlatform, ROOF_SLIDE_STEPS, stepsFootBehind, stepsPoint, stepsWalk } from '../slide/steps';
import { STEPS_HALF_WIDTH } from '../slide/stepsSize';
import { buildSlideSupports, type SlideLeg } from '../slide/supports';
import { decideBuilt } from '../prebuilt/built';
import { castleTowersAsDrawn, disposeOccluders, parkSlideShots, SlideShotDirector, type SlideShot } from '../slide/cameras';
import {
  emptyRiderBody,
  petSeatOnSlide,
  type PetSlideLink,
  type RiderBody,
  type SlideSeat,
  type SlideSeatFor,
} from '../slide/petRiders';
import { RideCamera } from '../../core/RideCamera';
import { PALETTE } from '../../core/palette';
import type { FrameContext, GameSystem } from '../../core/types';
import { standFrameInPlot, type AnchorPlots } from '../AnchorPlots';
import { INDOOR_FLY_CEILING, ROOF_FLY_CEILING, type Player, type RestPoint, type RideExit, type RideHolder } from '../../entities/Player';
import type { OpenAreaPoint } from '../dismount';

import { BALL_PIT_SECRET, discoverSecret } from '../../state';
import { BallPit } from './BallPit';
import { registerBallPitForCrowd } from '../../entities/npc/activities/crowdBallPit';
import { solveChaseEye, resetChaseCeilingCounters } from '../slide/chaseEye';
import { LiftRide, type FloorInfo, type LiftPanelSource } from './liftRide';
import { LiftPlate } from '../../ui/liftPlate';
import { GrownUp } from './GrownUp';
import { InteriorLighting } from './InteriorLighting';
import { addRoofGuard, BuildingShell } from './Shell';
import { ShopUnits } from './ShopUnits';
import { Shops } from './shops/Shops';
import { CHUTE_ENVELOPE, SlideFrame, SlideRide, ginormousSlideRide, troughFloorAt } from './SlideRide';
import { SlideBody } from '../slide/SlideBody';
import type { NpcCharacter } from '../../entities/npc/NpcCharacter';
import { RoofRiders } from '../slide/roofRiders';
import { setRoofSlideService } from '../slide/roofService';
import {
  REST_BIN,
  SLIDE_AT_REST_FOR,
  SLIDE_BOARD_AT,
  SLIDE_FLIGHT_PATIENCE,
  SLIDE_GIVE_UP,
  SLIDE_LANDED_SPEED,
  SLIDE_STILL_SPEED,
  TROUGH_REST_MARGIN,
} from '../slide/rideEnds';
import { Toilets } from './Toilets';
import { Trampoline } from './Trampoline';
import { LevelConnectors } from '../levelConnectors';
import { groundNear } from './ground';
import { terrainHeight } from '../terrain';
import { upFor } from '../up';
import type { Physics, Solid } from '../../physics/Physics';
import { buildingInteractZones } from './interactZones';
import { dressDeck, keepOutsFor } from './dressing';
import { faceFlownOver, gardenSpotFor, isOnFacadeRoof, spotsOutside, type RoofFace, type RoofSpot } from './roofCrossing';
import type { PetTableLink } from './greatHallBanquet';
import type { PetTablePlace } from '../../entities/parade/ParadeMember';
import type { GreatHallSeat } from './castleFurniture';
import type { FeastProp } from '../../art/models/castleAssets';
import type { CastleInteriorContent } from './castleInterior';
import { HOTEL_SHARED_GLB } from '../../art/models/hotelAssets';
import { TOY_BALLOONS_GLB } from '../../art/models/balloons';
import { CASTLE_INTERIOR } from '../interiors';
import { allOf } from '../LazyPart';
import type { WayOut } from '../wayOut';
import { SpeechBubble } from '../../ui/SpeechBubble';
import { WildPets } from './WildPets';
import { roofHabitat } from './roofWildlife';
import type { RoofGrass } from './roofGrass';
import { createRoofClouds, type RoofClouds } from './roofClouds';

/**
 * How far towards the table her chosen dish is set down, in metres.
 *
 * Half the 0.45 m of clear floor between the bench plank's inner face and the
 * table's edge, plus a little, so the dish lands **on** the table in front of
 * her rather than balanced on its edge. The hotel's breakfast bowl uses 0.42 m
 * for the same job at a round table she sits further back from.
 */
const FEAST_DISH_REACH = 0.5;
/** How far each side of the middle of the lift's doorway a child stands when two are playing, metres: the doorway is 3 m wide and a child 1.24 m. */
const LIFT_SIDE_BY_SIDE = 0.7;

/**
 * How near the front door she must be for the interior's chunk to be fetched
 * ahead of it, in metres from the door's own band (`castleEntranceBand`, the
 * one owner of where the door is) — the Reptile House's figure. Only fetched,
 * not built: walking up costs nothing, and the door then builds it behind its
 * iris without waiting on the network.
 */
const CASTLE_PREFETCH_RADIUS = 18;

/**
 * **The column a slide leg is asked to stand in**, metres: from a hand over the
 * ground, this tall (or its own width, if wider). Low on purpose — a leg's foot
 * must be clear of the walls, posts and trunks round it, and the chute it holds
 * up is left out of the question; a canopy overhead is not the leg's business.
 */
const SLIDE_LEG_CLEAR_LIFT = 0.1;
const SLIDE_LEG_CLEAR_HEIGHT = 1;

/** What the door says when the interior could not be fetched (offline before it was ever cached). */
/** The ball pit's kick, as a zone ({@link Building.ballPitZones}): one id, so the selection holds it as she moves. */
export const BALL_PIT_KICK_ZONE = 'ball-pit-kick';
/** How near the balls she would kick a tap must land to pick the kick, metres. */
const KICK_PICK_RADIUS = 0.9;

const DOOR_REFUSED_LINE = 'The knights are still laying the tables — try again in a moment!';

/** Asked to walk at the lift's doors at least this fast, m/s, a second child is walking into them (`atTheLiftDoorsUpstairs`). */


/** How high over the doorstep that line hangs, in metres — over her head. */
const DOOR_LINE_HEIGHT = 2.6;

/** How far to one side of player one another child is stood by a link that puts both in the castle, metres: a body's width and a little. */
const BESIDE_HER = 1.2;
import type { IsoCamera } from '../../core/IsoCamera';
import { pressAction, takenChip, type InteractZone } from '../interact';
import { someoneIsHere, type Actor, type ActorScreen, type ParkPlayers } from '../players';
import { LiftAlcove } from '../lift/LiftAlcove';
import { markMoving, markSolid, registerMarkedSolids } from './solidMarks';
import { LANDING_DROP, slideLandingSpot } from '../slide/landing';
import {
  BALL_PIT_RADIUS,
  LIFT_CAR_X,
  CASTLE_LIFT_ALCOVE,
  LIFT_DOOR_Z,
  BALL_PIT_X,
  BALL_PIT_Z,
  BUILDING_BASE_Y,
  CASTLE_FRAME,
  CASTLE_WALL_HEIGHT,
  castleQuaternionAt,
  castleToWorld,
  castleWorldY,
  worldToCastle,
  ENTRANCE_MAX_X,
  ENTRANCE_MIN_X,
  GROWN_UP_X,
  GROWN_UP_Z,
  CASTLE_DOOR_ARRIVAL_IN,
  CASTLE_DOOR_ARRIVAL_X,
  INTERIOR_DOOR_MAX_X,
  INTERIOR_DOOR_MIN_X,
  LIFT_OUT_YAW,
  LIFT_STAND_X,
  TOILET_DECK,
  TOILET_ROOM,
  facadeX,
  facadeZ,
  regionContains,
} from './layout';

const RIDER_LIFT = 0.06;



/**
 * How quickly the chase lens eases to where `solveChaseEye` puts it: the
 * half-life, in seconds, of **each of two** easing stages in a row.
 *
 * One stage turns the solve's 0.1 m flick into a 1.1 cm step in the lens's
 * *speed* on the next frame — still a kink, measured at 11.8 mm/frame² on the
 * canonical ride. Two in a row start from rest and ease out again, so the lens
 * never changes speed abruptly at all; a real change — a companion arriving in
 * shot — is still most of the way there in under half a second, while the
 * chute carries her about three metres.
 */
const CHASE_EASE_HALF_LIFE = 0.08;

/**
 * **The most the chase lens's boom may accelerate, m/s², in its own two
 * numbers** (how far back, how high). Two easing stages smooth one 0.1 m flick
 * of the solve, but a bigger jump (several steps at once, when a companion
 * crosses its near bound) still kinked the lens: 11.0 mm/frame² on seed 5
 * restart 3 (#708), against `check:pet-slide`'s 10. Capped here, those two
 * numbers change by at most 21.6 m/s² x (1/60 s)² = 6 mm/frame² at 60 Hz.
 *
 * **That is not a bound on the lens**, and this comment once said it was,
 * leaving "the rest of the 10 for the rider's own path (3.5 mm worst)". The
 * lens is the anchor plus `behind`·back + `up`·high, and `behind` and `up` turn
 * with the chute — and with the boom's own length, since the lying frame is laid
 * along a chord that long. Measured on the canonical ride with Trilla in front
 * (#999's puff), at the worst frame: the anchor 3.96 mm/frame², the boom's two
 * numbers 6.00 (on this cap) and the frame turning under a 5.33 m boom 2.19,
 * nearly in phase: 10.2. The guarantee is {@link CHASE_EYE_MAX_ACCELERATION}'s.
 */
const CHASE_MAX_ACCELERATION = 21.6;

/**
 * **The most the chase lens itself may accelerate, m/s², in the world** — the
 * one bound on what the child sees, taken last, after every stage above has had
 * its say. Each of those caps acts in its own terms (the anchor along the chute,
 * the boom in its two numbers), and the chute's curvature and the turning frame
 * come on top of both; this caps the sum, where it lands.
 *
 * 9 mm/frame² at 60 Hz, under `check:pet-slide`'s 10. It is for one-frame
 * kinks: everything she does for longer than a frame is well inside it (her
 * steepest chute is about 5.6 m/s², and a bend at her speed a few times that),
 * so a clipped kink is caught up within a frame or two.
 *
 * **Only while the chase is the shot on screen.** At the chute's end her anchor
 * stops dead from about 6.5 m/s, during the last trackside shot; capped there,
 * the lens coasted 0.75 m past where the boom put it (1.1 m with Trilla) and
 * that was latent state nobody saw, but carried. Off the chase it tracks the
 * boom exactly and keeps the boom's velocity, so a cut back to the chase
 * starts from the true motion. `chaseLensWorstHoldMetres` reports the furthest
 * it ever held the lens on screen, and `check:pet-slide` prints it.
 */
const CHASE_EYE_MAX_ACCELERATION = 0.009 * 60 * 60;

/**
 * **How the chase lens's anchor follows her along the chute** (`check:pet-slide`,
 * "chase lens steady"). The lens hangs off her place on the chute, and her place
 * is where a jointed ragdoll's middle has got to: every knock of a limb against
 * the trough, and every joint spring pulling on the middle, lands in it as a
 * change of speed. Measured on park seed 3, restart 0, riding the canonical line:
 * her middle's along-chute step changes by 18.6 mm/frame² in the one frame she
 * is knocked on the outside of the bend at 43 m, against 10 allowed for the
 * lens — a lens bolted to her rides every one of those knocks. (Her centre of
 * mass has most of them cancelled, 9.7 at the same frame; her legs 8.6 — but
 * "most" leaves the next park's worst frame to chance.)
 *
 * So the anchor is *eased*, the way every game camera follows a physics body:
 * two half-life stages in a row, and capped in how fast its speed may change.
 * The half-life is short on purpose — a lens that trails her costs the framing
 * of the pets behind her, which are 1.7% of the frame for the smallest rider at
 * seed 3's 1% floor — and 20 ms leaves it a mean of 0.19 m (0.29 at worst)
 * behind her. The cap takes the knocks: 14.4 m/s² is a 4 mm/frame² change at
 * 60 Hz *along the chute* whatever she hits, and her own acceleration down the
 * steepest chute (about 5.6 m/s²) is well inside it. Along the chute only: the
 * chute's curvature comes on top (the anchor measured 4 to 7 mm/frame² in the
 * world on the canonical ride), so the lens's guarantee is
 * {@link CHASE_EYE_MAX_ACCELERATION}'s, not this one's.
 */
const LENS_ANCHOR_HALF_LIFE = 0.02;
const LENS_ANCHOR_MAX_ACCELERATION = 14.4;


/**
 * How far **ahead** of you the grown-up rides, in metres of slide.
 *
 * In front, not behind, and lying down — the family asked for it that way
 * (REQUIREMENTS §9) and it is how two people actually go down a slide together:
 * the grown-up goes first with the child tucked in behind. Lying down is what
 * makes it work from a first-person seat, because a grown-up sitting upright
 * 2.6 m ahead of a six-year-old's eyeline is a wall of back where the view
 * should be.
 */
const GROWN_UP_LEAD = 2.6;

/**
 * The angle a grown-up lies back at, riding in front.
 *
 * A quarter turn about their own left-right axis, composed onto the chute's own
 * frame (`SlideRide.frameAt`) as a quaternion, so they end up on their back with
 * their feet pointing the way they are going. It used to be a `rotation.x` with
 * the root's `rotation.order` set to `YXZ` — an order that three.js's
 * `setFromEuler` paths ignored where it mattered; a turn composed onto a frame
 * has no order to get wrong.
 */
const GROWN_UP_RECLINE = -Math.PI / 2;

/**
 * Where the chase camera sits relative to the seat — up and **behind**.
 *
 * Jim's note after riding it, 5 August 2026: *"I'd like this to now be a chase
 * cam instead, not first person, so just behind the player"*. The offsets are
 * written in camera terms because `eyeMount` is turned to face the camera's way
 * round (`rotation.y = Math.PI`), exactly as the coaster's chase view does — so
 * **+Z here is behind the rider**, not in front.
 *
 * Further back than the coaster's `{ y: 2.1, z: 3.4 }` because a slide is a
 * *trough*: the camera has to clear the chute's own side walls
 * (`CHUTE_ENVELOPE.above` is 0.86 m) and the hand-rails on top of them, or the
 * near wall swings through the lens on every bend.
 *
 * **Lowered when she lay down** (6 August 2026). At 2.35 m this was framed for
 * a rider sitting bolt upright, whose head was 1.36 m above the chute; lying on
 * her back her head is about 0.5 m above it, so the old height looked down on a
 * small figure at the bottom of the shot. Dropped by roughly the same amount
 * her eye-line dropped, which keeps the framing she had. Pushed back a little
 * too, because a reclining child is 1.33 m *longer* along the chute than a
 * sitting one — at 4.1 m the camera sat only 2.77 m behind her head.
 *
 * **Reasoned, not seen** — there was no browser in either session that touched
 * it. This is the first number to move if the shot is wrong.
 */
const CHASE_EYE = { x: 0, y: 1.62, z: 4.35 } as const;

/**
 * The look pitch `RideCamera` starts the chase view at.
 *
 * Named rather than typed inline because the boom's own aim has to **subtract**
 * it — the camera carries this on top of whatever the boom does, so a copy of
 * the number in two places would silently double or cancel the aim.
 */
const CHASE_START_PITCH = -0.14;

/**
 * `CHASE_EYE`'s numbers now live in `slide/chaseEye.ts` as the solve's floor.
 * Kept here, referenced, so the historical offset and the reasoning above it
 * stay findable from the file that used to own them — and so nobody
 * reintroduces a second copy by "restoring" it.
 */
export const CHASE_EYE_FLOOR = CHASE_EYE;

/**
 * How steeply the chute is falling here — **`slide/petRiders.ts` owns it now.**
 *
 * It moved there when the companions started riding down behind her (#468),
 * because the child, the grown-up in front of her and every pet behind her all
 * need the same answer from the same tangent, and a second copy of it here
 * would be exactly the two-definitions-kept-in-step-by-hand bug CLAUDE.md files
 * most often. Its reasoning — why `atan2` of the run rather than `asin` of the
 * rise, and why the composition order matters — is written up there.
 */


interface ActiveRide {
  readonly slide: SlideRide;
  readonly giant: boolean;
  /** The child riding: one at a time (`Building.slideFor`). */
  readonly rider: Visitor;
  /** With two players, her own part of the screen, which the ride's camera has claimed; null with one, whose camera is `Game`'s (`onRideChange`). */
  screen: ActorScreen | null;
  /** Lets go of {@link screen}'s camera. */
  letGo: (() => void) | null;
  /** The claim itself: a cut is its camera changed in place. */
  claim: { camera: PerspectiveCamera; readonly vehicle: object } | null;
  distance: number;
  /** The same, for those behind her: see {@link PETS_KEEP_UP}. */
  behind: number;
}

/**
 * **How fast the pets behind her may come down, for how fast she does.** Her
 * `distance` is the place on the chute nearest her: flying over its last crest
 * into the ball pit, that runs on far faster than she goes, and the pet
 * seated behind it lurched 0.40 m in one frame (`check:pet-slide`, 29 Dec
 * 2026). So theirs follows hers no faster than this times her own speed: over
 * one, so what it is held back it makes up again.
 */
const PETS_KEEP_UP = 1.1;

/**
 * Everything the building needs from the rest of the game, in one seam.
 *
 * The building owns two *places*, and moving a child between them means moving
 * the camera, the collision boundary and a screen wipe as well — none of which
 * are the building's to own. Rather than reach up into `Game`, it is handed this
 * on construction and calls back through it.
 */
export interface InteriorControls {
  /** Stop whatever the character was told to do. */
  cancelWalk(): void;
  /**
   * Close the iris, run `midpoint` behind it, open it again.
   *
   * With `ready`, the iris **holds shut** until it settles before running
   * `midpoint` — a room whose furnishings are still being fetched
   * (`world/LazyPart.ts`) is never shown half-built, and the screen is the
   * closed iris rather than a frozen frame. A function is called only once
   * the iris is shut, so the work it starts is never on a frame she sees
   * (`SpaceManager.changeToFurnished`).
   *
   * With `opened`, that runs once the iris is **open again** — for what must
   * start on a frame she can see, not behind the iris: the park map's walk
   * out of a door (#794 QA: started at the midpoint, she was already metres
   * down the path on the first frame anyone saw).
   */
  iris(midpoint: () => void, ready?: Promise<unknown> | (() => Promise<unknown>), opened?: () => void): void;
  /**
   * {@link iris}, for walking through a door (`SpaceManager.throughDoor`): the
   * camera comes in close on her as she walks on into the doorway, the iris
   * closes over that and `midpoint` runs behind it as ever, and it opens on
   * her close up the far side, walking in, as the camera goes back out.
   * Optional — without it a door is the plain iris (the headless harnesses).
   */
  throughDoor?(midpoint: () => void, ready?: Promise<unknown> | (() => Promise<unknown>), opened?: () => void): void;
  /** A soft blink. */
  flash(): void;
  /** Put the camera exactly on the player, with no travelling. */
  snapCamera(): void;
  /**
   * Open shop unit `unitId`'s purchase panel — `Shopping` owns it, not us.
   * `by` is the child whose chip it was: handed on for `Shopping` to open it
   * for her, in her own half; absent means player one.
   */
  openShop(unitId: string, by?: Actor): void;
}

/**
 * The big building, and everything inside its shell.
 *
 * ## Bigger on the inside
 *
 * The family asked for the classic trick, and this is how it is done: the
 * building is **two places**. Out in the garden stands a facade — a 24 x 18 m
 * tower with a door in it, which is scenery. Walking through that door does not
 * walk you into the tower above; it transitions you into the building's *own
 * space*, a 60 x 44 m floor plate parked six hundred metres from the park, past
 * the terrain disc and past the far fog plane, so neither place can ever appear
 * in a frame of the other.
 *
 * **Why a far offset rather than a second scene.** Everything in this game that
 * asks "where am I?" — the ground sampler, the collision world, the tap
 * navigator's ray march, the camera rig, the sun that follows the player — takes
 * world coordinates and does not care what they are. Putting the interior at an
 * offset therefore kept *all* of it working unchanged: one scene, one renderer,
 * one collision world, one sampler. A second scene graph would have meant a
 * second of each and a seam through every system in the game, for a trick the
 * player is never supposed to notice. Only two things had to learn about it: the
 * soft play boundary (`spaceBounds.ts`'s `playBoundsAt`, which answers from
 * where she stands) and the camera, which is snapped rather than followed
 * across the join — behind a closed iris, so it is never seen doing it.
 *
 * ## The rest of it
 *
 * Five levels, and the top one is the **roof** — genuinely outdoors, open to the
 * sky, where the ginormous slide launches from. Five ways between them: the tap
 * stairs, an escalator per storey, a glass lift on the outside wall, a
 * trampoline and a helter-skelter. Seven shops with proper
 * room to breathe, and the toilets on deck one.
 *
 * There were six until the floating bubble was removed (issue #377) — Jim:
 * "remove it and keep only the lift, it's the only one that works very well".
 * Reducing the rest to just the lift is #377's remaining work.
 *
 * Two things make it work:
 *
 * - The physics world answers "how high is the ground here?" for the player
 *   (`groundNear`), so decks, ramps and moving platforms are all just solids
 *   she stands on.
 * - {@link FloorFader} fades away every floor above the one the player is on,
 *   which is what gives the Theme Park cutaway look indoors.
 */

/** Scratch for `checkDoorways`' frame-local height. */
const _doorLocal = new Vector3();
const _slideTopUp = new Vector3();
const _slideTopAt = new Vector3();
const _slideTopOff = new Vector3();

/**
 * The castle's front-door trigger, out in the garden — the rectangle
 * `Building.checkDoorways` walks through, published (like the hotel's
 * `hotelDoorBands`) so `scripts/check-tap-spacing.mts` can hold every tap
 * target clear of it.
 */
export function castleEntranceBand(): PortalBand {
  return {
    what: "the castle's front door",
    centreX: BUILDING_CENTRE_X + (ENTRANCE_MIN_X + ENTRANCE_MAX_X) / 2,
    centreZ: BUILDING_CENTRE_Z + BUILDING_HALF_Z - 0.85,
    halfAlong: 1.35,
    halfAcross: (ENTRANCE_MAX_X - ENTRANCE_MIN_X) / 2 + 0.4,
    yaw: 0,
    // The threshold's own height, as the leaning shell stands — not the deck's
    // plumb `BUILDING_BASE_Y`, which is up to ~1.7 m off it at the facade.
    y: castleWorldY((ENTRANCE_MIN_X + ENTRANCE_MAX_X) / 2, 0, BUILDING_HALF_Z - 0.85),
    // The 'frontDoor' zone *is* this door — its "Enter!" chip walks you in —
    // so it alone may cover the band.
    ownZoneId: 'frontDoor',
  };
}

/**
 * The interior's way back out — everything south of the door wall counts, so
 * the band runs deep rather than guessing how far the porch reaches.
 */
export function castleExitBand(): PortalBand {
  return {
    what: "the castle interior's exit door",
    centreX: INTERIOR_ORIGIN_X + (INTERIOR_DOOR_MIN_X + INTERIOR_DOOR_MAX_X) / 2,
    centreZ: INTERIOR_ORIGIN_Z + INTERIOR_HALF_Z + 11.7,
    halfAlong: 10,
    halfAcross: (INTERIOR_DOOR_MAX_X - INTERIOR_DOOR_MIN_X) / 2 + 1.4,
    yaw: 0,
    y: BUILDING_BASE_Y,
  };
}

/**
 * **How far back down the chute from its top end the slide's top band reaches**,
 * metres, and how far past the end. Jim, 11 Dec 2026: *"climb up the slide, but
 * then on reaching the top, it transitions like walking into the castle, to the
 * top floor of the castle, with the player positioned near the top of the lift
 * as if just walked off it"*. The chute's top end stands in the air over the
 * castle's own roof (seed 5: 8.4 m over its curtain wall), so climbing out of it
 * put her on the castle's roof and towers — places with nothing to do on them,
 * and no way down but a jump (check:solids clause 4: 2149 of them). The band
 * catches her inside the chute, before its end is under her feet. Jim again,
 * 12 Dec, having climbed it: *"you appear near the lift, not near the slide
 * when getting to the top"* — so she arrives by the slide's own top on the roof
 * garden ({@link Building.arriveFromTheSlide}), not at the lift.
 */
const SLIDE_TOP_INSIDE = 1.5;
const SLIDE_TOP_PAST = 1;
/** How far off the chute's floor at its top she may be and still be climbing through it, metres: the front door's figure. */
const SLIDE_TOP_STOREY = 1.6;

/**
 * **The top of the ginormous slide, as a door** — crossed climbing up the
 * chute, it takes her into the castle's top floor, as the front door takes her
 * into the mall (`Building.checkDoorways`). Across the chute at its top end,
 * along the way down it; on the chute's floor there.
 */
export function slideTopBand(slide: SlideRide): PortalBand {
  const end = slide.pointAt(0, new Vector3());
  const down = slide.tangentAt(0, new Vector3());
  const flat = Math.hypot(down.x, down.z);
  const dx = down.x / flat;
  const dz = down.z / flat;
  const centre = (SLIDE_TOP_INSIDE - SLIDE_TOP_PAST) / 2;
  return {
    what: 'the top of the ginormous slide',
    centreX: end.x + dx * centre,
    centreZ: end.z + dz * centre,
    halfAlong: (SLIDE_TOP_INSIDE + SLIDE_TOP_PAST) / 2,
    halfAcross: CHUTE_ENVELOPE.halfWidth,
    yaw: Math.atan2(dx, dz),
    y: end.y - CHUTE_ENVELOPE.below,
  };
}

/** What on the roof garden is the slide, to a tap: `Shell.ts`'s chute mouth and `art/models/slideSteps.ts`. */
const SLIDE_TOP_PARTS: ReadonlySet<string> = new Set(['slide-roof-mouth', 'slide-steps']);
const _tap = /* @__PURE__ */ new Raycaster();
const _tapAt = /* @__PURE__ */ new Vector2();

/** The castle's inside, and what it is built with. */
const CASTLE_PARTS = allOf(CASTLE_INTERIOR, DOOR_FRAMES_GLB, TOY_BALLOONS_GLB, HOTEL_SHARED_GLB);

export class Building implements GameSystem, VisitorHost {
  /** Either child walks in and out of the castle on her own, and it stays drawn while anyone is in it. */
  readonly servesVisitors = true;

  readonly name = 'building';
  /** The declared ways between levels (the hotel lobby's stair): `NavGrid`'s route data, not a floor. */
  readonly connectors = new LevelConnectors();
  readonly units: ShopUnits;
  /** The fitted-out shops: stock, shopkeepers, and where you stand to buy. */
  readonly shops: Shops;
  readonly ballPit = new BallPit();
  /** The pets pottering about the roof garden (#406). `World.wildPets` lists it, so `Game` can have one asked to join her. */
  readonly wildPets: WildPets;
  /** The clouds drifting past the roof garden's parapet (#455). */
  private readonly roofClouds: RoofClouds;
  /** The roof garden's long grass, once it is there (`roofGrass.ts`). */
  private roofGrass: RoofGrass | undefined;

  /**
   * The chase camera for the ginormous slide (REQUIREMENTS §9).
   *
   * `RideCamera` rather than a second look-around of its own: it is guarded by
   * `npm run check:ride-camera`, and every other ride in the park already uses
   * it, so the slide gets the same damping, the same pitch limits and the same
   * portrait handling for free.
   *
   * Null until the ride is attached to a player, exactly like the coaster's.
   */
  rideView: RideCamera | null = null;

  /**
   * True: the ginormous slide is ridden **chase**, so her model stays on screen.
   *
   * Named and typed to match `Coaster.playerStaysVisible` and
   * `RailRace.playerStaysVisible`, because `Game.ts` reads exactly this field
   * off each ride to decide whether to hide her — one question, asked the same
   * way of every ride, rather than a special case per ride.
   *
   * **This is what makes her ride pose load-bearing.** For as long as the slide
   * was first person nothing on this ride was ever seen, so nobody noticed it
   * never passed a pitch to `setRidePose` — see {@link advanceRide}.
   */
  readonly playerStaysVisible = true;

  /**
   * **The trackside cameras, and the cut between them and the chase.**
   *
   * Jim, 6 August 2026: *"let's change the slide camera to alternate between a
   * fixed camera aimed at the character and a chase camera behind them, then I
   * don't mind the body being hidden because it will still be shown for the
   * static camera"*. `slide/cameras.ts` owns the whole of that decision — the
   * rhythm, where an eye may stand, and why it is a hard cut.
   *
   * Built here in the constructor rather than in {@link attachPlayer}, unlike
   * {@link rideView}: a camera bolted to the ground needs the *route*, which is
   * solved, and nothing at all from the rider.
   */
  readonly slideShots: SlideShotDirector;

  /**
   * Told when the ginormous slide is boarded and left, so `Game` can swap
   * camera. Left with `inTheBalls` true when her body came to rest in the ball
   * pit and she gets up where she lies — nothing to hide, so no wipe — and false
   * when the ride put her somewhere else (it ended in the chute).
   */
  onRideChange: ((riding: boolean, inTheBalls?: boolean) => void) | null = null;

  /**
   * Told **mid-ride** when the shot changes, so `Game` can swap camera again.
   *
   * Separate from {@link onRideChange} because the two are different edits:
   * boarding and alighting are behind an iris wipe (a change of place), and this
   * is a **hard cut** between two views of the same moment, which is what an
   * on-ride video does and what a wipe here would ruin. See `slide/cameras.ts`
   * for why a blend is worse than either.
   */
  onRideCameraCut: ((camera: PerspectiveCamera) => void) | null = null;

  /**
   * The camera the slide should be watched through **right now**.
   *
   * `Game` asks this on boarding rather than reaching for `rideView.camera`,
   * so the opening shot is decided in exactly one place — `slide/cameras.ts`'s
   * shot plan — instead of being a fact about the plan that `Game` also has to
   * know. Change which shot the ride opens on and nothing here moves.
   *
   * **Before the first frame there is no live shot**, because {@link boardSlide}
   * resets the director so a ride cannot inherit the shot the last one ended on.
   * So this falls back to the plan's **first** shot rather than to the chase
   * camera. Those are the same camera today — `BEATS` is even, so beat 0 is the
   * chase — but writing the chase here would be the plan's opening restated as
   * a second fact about it, and reversing the plan would then open on one camera
   * and cut to the other a frame later. See CLAUDE.md, "Two definitions of one
   * thing".
   */
  get rideCameraNow(): PerspectiveCamera | null {
    return this.cameraForShot(this.slideShots.liveShot ?? this.slideShots.shots[0] ?? null);
  }

  /**
   * Which of the ride's two cameras shows `shot`.
   *
   * The single owner of that mapping — {@link rideCameraNow} and
   * {@link cutTheSlideShot} both ask it, so the shot the ride opens on and the
   * shots it cuts to can never disagree about which lens they mean.
   */
  private cameraForShot(shot: SlideShot | null): PerspectiveCamera | null {
    if (shot?.kind === 'trackside') return this.slideShots.camera;
    return this.rideView?.camera ?? null;
  }

  /** The last camera handed out, so a cut is fired on the frame the shot changes. */
  private liveRideCamera: PerspectiveCamera | null = null;

  /**
   * **Where she is on the chute** — the seat. Position only: `check:slide-rider`
   * holds it up against the child, and the chase solve frames her from it.
   * The lens does not hang off this; see {@link lensMount}.
   */
  private readonly rideMount = new Group();
  /**
   * **What the chase lens hangs off**: the same chute frame as {@link rideMount},
   * but at {@link lensAnchor} — her place on the chute, eased — so a knock that
   * changes her speed in one frame does not change the picture's. See
   * {@link LENS_ANCHOR_HALF_LIFE}.
   */
  private readonly lensMount = new Group();
  private readonly lensFrame = new SlideFrame();
  private readonly lensTurn = new Quaternion();
  /** Metres down the chute the lens's anchor is, its first and second easing stages, and its speed. `NaN` until a descent starts. */
  private lensAnchor = Number.NaN;
  private lensAnchorEasing = Number.NaN;
  private lensAnchorVelocity = 0;

  /**
   * Scratch for the chute's cross-section and the turn it implies, so the ride
   * allocates nothing per frame. Both are refilled from `SlideRide.frameAt`
   * every frame — never read one expecting last frame's value.
   */
  private readonly rideFrame = new SlideFrame();
  private readonly rideTurn = new Quaternion();
  /**
   * The underside of her body as she rides, measured at boarding by
   * `Player.restingUnderside` — what `SlideRide.restLift` lifts clear of the
   * trough every frame. See {@link TROUGH_REST_MARGIN}.
   */
  private riderUnderside: readonly RestPoint[] = [];
  /**
   * How far back up the slide her underside reaches from her feet, in metres —
   * the chord `SlideRide.lyingFrameAt` lays her along. Taken from the same
   * points, so it is her length as drawn and not a number about her.
   */
  private riderSpan = 0;
  /** How she is turned on the ginormous slide, as her body there is. */
  private readonly riderTurn = new Quaternion();
  /**
   * **Her body on the ginormous slide, as the physics moves it**: the planet
   * pulls her down the chute, it rubs, the air slows her, she pushes herself
   * along when she is slow. The ride reads where she has got to.
   */
  private readonly slideBody: SlideBody;
  /** The crowd up on the castle's roof and down the slide (`slide/roofRiders.ts`). */
  private readonly roofRiders: RoofRiders;
  /**
   * The chute's own solid, so a question about the ground under it — where a
   * leg may stand, where she lands in the balls — can look past it.
   */
  private readonly slideSolid: Solid;
  /** The top of the chute, as a door into the top floor ({@link slideTopBand}). */
  private readonly slideTop: PortalBand;
  /** Seconds she has been going nowhere on the slide: see {@link SLIDE_GIVE_UP}. */
  private slideStill = 0;
  /**
   * The grown-up's recline, as a turn about his own left-right axis. Built once
   * from {@link GROWN_UP_RECLINE} — the one owner of how far back he lies — and
   * composed onto the chute's frame rather than written into a world-referenced
   * `rotation.x`.
   */
  private readonly grownUpRecline = new Quaternion().setFromAxisAngle(
    new Vector3(1, 0, 0),
    GROWN_UP_RECLINE,
  );
  /** Scratch for {@link ridePointToWorld}, so the ride allocates nothing per frame. */
  private readonly riderPoint = new Vector3();
  /** Scratch for the ball pit's kick: her forward, and where the balls she would kick are ({@link ballPitZones}). */
  private readonly kickForward = new Vector3();
  private readonly kickAt = new Vector3();

  /** Scratch for the rider's head, which is what the trackside camera aims at. */
  private readonly riderHead = new Vector3();

  /** Seconds she has been out of the chute's mouth, flying into the balls: see {@link SLIDE_FLIGHT_PATIENCE}. */
  private slideFlight = 0;
  /** Seconds out of the chute she has been under {@link SLIDE_LANDED_SPEED}, without a break. */
  private slideResting = 0;

  /** The frame clock, kept so the ride camera's idle sway can be driven. */
  private elapsed = 0;

  /**
   * The eye, turned to face the way the ride is going.
   *
   * The park's models face +Z and a three.js camera looks down −Z, so something
   * has to turn round. It lives here on the ride rather than inside
   * `RideCamera`, which is the convention the coaster and the train already
   * follow — the flip is a fact about how this park models things, not about
   * how cameras work.
   */
  private readonly eyeMount = new Group();
  /**
   * **The chase lens's boom**, inside {@link eyeMount}.
   *
   * `RideCamera.mountOn` is a boot-time call, so the eye offset cannot be moved
   * through it — and the offset now has to move, because it is solved against
   * the ride that was actually built rather than fixed (#514, #516). Its own
   * header names this as the way out: *"a ride that wants the eye somewhere
   * else moves its own mount, and then there is one place where the seat's
   * position is decided."* This is that mount.
   *
   * A `Group`'s local matrix is `T(position) * R(rotation)`, so where the lens
   * sits and where it points stay independent — which is exactly what the solve
   * hands back.
   */
  private readonly eyeBoom = new Group();

  /** Scratch for the chase solve — allocated once; this runs every frame. */
  private readonly chaseUp = new Vector3();
  private readonly chaseBehind = new Vector3();
  private readonly chaseEye = new Vector3();
  /**
   * The chase lens's distance back and up from the seat **as drawn** — eased
   * towards what `solveChaseEye` asks for rather than jumped to it. See
   * {@link CHASE_EASE_HALF_LIFE}. `NaN` until the first frame of a descent,
   * which takes the solve's answer outright.
   */
  private chaseBack = Number.NaN;
  private chaseHigh = Number.NaN;
  /** The first of the two easing stages — see {@link CHASE_EASE_HALF_LIFE}. */
  private chaseBackEasing = Number.NaN;
  private chaseHighEasing = Number.NaN;
  /** The boom's last velocity, m/s, for {@link CHASE_MAX_ACCELERATION}. */
  private chaseBackVelocity = 0;
  private chaseHighVelocity = 0;
  /**
   * The lens where {@link CHASE_EYE_MAX_ACCELERATION} lets it be — in the
   * lens mount's parent's space, as `chaseEye` — and its velocity, m/s.
   */
  private readonly chaseEyeHeld = new Vector3();
  private readonly chaseEyeVelocity = new Vector3();
  /** Frames of this descent the held lens has seen: it needs two before it has a velocity to cap. */
  private chaseEyeFrames = 0;
  /** The furthest the cap has held the lens from where the boom put it, on screen, this descent, m. */
  private chaseEyeWorstHold = 0;
  /** Scratch: where the boom puts the lens this frame, the change of velocity, the mount's right. */
  private readonly chaseEyeWant = new Vector3();
  private readonly chaseEyeKick = new Vector3();
  private readonly chaseRight = new Vector3();
  private readonly chaseAim = new Vector3();
  /** Scratch for {@link levelTheChaseLens}: where the lens is and what it looks at, in the world. */
  private readonly levelEye = new Vector3();
  private readonly levelAt = new Vector3();
  private readonly chasePet = new Vector3();
  /** The body the near bound used this frame — centre (#518) and size (#803) — and whether it is set. */
  private readonly chaseBody: RiderBody = emptyRiderBody();
  private chaseBodyValid = false;
  private readonly chaseSeat: SlideSeat = {
    x: 0, y: 0, z: 0, facing: 0, turn: new Quaternion(), recline: 0,
  };
  /**
   * How many companions rode last frame, from `ridePetsDownSlide`'s own return.
   *
   * **One frame stale, deliberately.** The pets are seated later in the same
   * update than the camera is placed, so asking now would be asking before the
   * answer exists. A companion joining or leaving the line changes this a frame
   * later than the shot — invisible at 60 fps, and the alternative is a second
   * idea of how many animals are on the chute, which is worse.
   */
  private chaseCompanions = 0;
  /**
   * Frames the chase solve could not place the lens (see `slide/chaseEye.ts`).
   * Counted rather than thrown: a shipped game must not crash at a child
   * mid-ride. `check:pet-slide` asserts this is zero.
   */
  private chaseGaveUp = 0;

  /**
   * How many frames of this descent the chase solve could not place the lens.
   *
   * Exposed because a counter nobody reads is not a guard — and this one
   * carried a comment saying `check:pet-slide` asserted it was zero for as long
   * as no such assertion existed. The check now really does read it.
   */
  chaseSolveGaveUpFrames(): number {
    return this.chaseGaveUp;
  }

  /**
   * The furthest {@link CHASE_EYE_MAX_ACCELERATION} has held the chase lens
   * from where the boom put it while the chase was on screen, this descent, in
   * metres — what the steadiness cost. `check:pet-slide` prints it beside the
   * steadiness it bought.
   */
  chaseLensWorstHoldMetres(): number {
    return this.chaseEyeWorstHold;
  }

  /**
   * **The body point the chase solve's near bound actually reasoned about this
   * frame** (#518), or `null` if there was no companion to reason about.
   *
   * Exposed for one purpose: so `check:pet-slide` can hold it up against
   * `Box3.setFromObject` of the **real drawn animal** and **fail** if the two
   * disagree — see that clause for the threshold and why it is where it is.
   *
   * The point itself comes from `Parade.nearestRiderBody`, which measures
   * the drawn mesh; nothing here derives it from the pose. An earlier attempt
   * did derive it and was **0.70 m out**, so what this accessor guards against
   * is not a formula drifting but the solve being handed the wrong point at
   * all — most obviously a reversion to the **seat**, which is ~0.95 m away.
   *
   * **It is read one frame before the pets are moved** (`advanceRide` places
   * the lens at the top of the frame and seats the animals at the bottom), so
   * it is deliberately one frame stale, exactly as `chaseCompanions` above is
   * and for the same reason: asking now would be asking before the answer
   * exists. `check:pet-slide` measures that frame of travel rather than
   * restating it, and asserts its drift threshold keeps clear of it.
   */
  chaseNearestBodyCentre(): Vector3 | null {
    return this.chaseBodyValid ? this.chaseBody.centre : null;
  }

  /**
   * The whole body the near bound used this frame — centre and turned box —
   * or `null` when there was none: what `check:pet-slide` predicts the frame
   * share from, to set the solve's own estimate beside the raster (#803).
   * One frame stale, as {@link chaseNearestBodyCentre} is and for its reason.
   */
  chaseNearestBody(): RiderBody | null {
    return this.chaseBodyValid ? this.chaseBody : null;
  }

  /**
   * The building's own space. Added straight to the scene rather than to the
   * `building` anchor plot, because it is nowhere near the plot — that is the
   * whole idea.
   */
  readonly interiorRoot = new Group();

  private readonly shell = new BuildingShell('interior');
  /** The doorway frame round the ground floor's way out (`doorFrames.ts`). */
  private exitFrame: PlacedDoorFrame | null = null;
  private readonly facade = new BuildingShell('facade');
  /** The facade, the ginormous slide, and the grown-up while they ride it. */
  /**
   * The castle as it stands in the garden: the facade shell and the ginormous
   * slide. Readable rather than private so the #113 invariant can sweep the
   * Sky Cruiser's envelope against **every mesh actually in it**, instead of
   * against a list of fixtures somebody wrote down and has to remember to keep
   * up to date.
   */
  readonly gardenRoot = new Group();
  /**
   * Park level — the same group the slide's legs stand in.
   *
   * The ginormous slide spans the castle *and* the ball pit, so it is not the
   * castle's content and does not hang off the castle's plot. Everything that
   * moves along the chute lives here with it; see the note where they are added.
   */
  private parkRoot!: Group;

  private readonly liftRide: LiftRide;
  /**
   * **Every child's own lift**, by `Visitor.index`: her call, her boarding,
   * her floors and her ride, through the same doors. Nothing travels (it is a
   * portal), so two children can be at different points of it at once; the
   * first is {@link liftRide}, player one's, whose panel is `ui/LiftPanel.ts`.
   * A child who is not player one has its buttons as chips over the doors.
   */
  private readonly lifts: LiftRide[] = [];
  /** Each child after the first's own plate for her lift, by `Visitor.index` (`ui/liftPlate.ts`): made when she first has one to see. */
  private readonly liftPlates: (LiftPlate | undefined)[] = [];
  /**
   * The lift you can see, one per floor — see the constructor. Indexed by deck,
   * so `activeFloor().index` picks the one whose doors are the live ones.
   */
  private readonly liftAlcoves: LiftAlcove[] = [];
  private readonly trampoline = new Trampoline();

  /**
   * **The castle's interior, furnished** — every torch, brazier and hearth
   * (#376), the cloth and clutter on every storey, the great hall's banquet
   * (#413) and the solids they all stand as — or `null` until she first goes
   * in.
   *
   * A lazy chunk (`castleInterior.ts`, `world/interiors.ts`'s
   * `CASTLE_INTERIOR`): `castle.glb` and everything measured off it load when
   * she walks through the door, behind its iris, not at boot. Held here
   * because the fire and the feast have a per-frame life. Their groups go
   * into each storey's own **floor group**, never `interiorRoot` — see
   * `greatHallBanquet.ts` on why that is the difference between a child at a
   * table and a child 589 m away in the air (#412).
   */
  private castle: CastleInteriorContent | null = null;
  /**
   * The interior failed to load at the door, so the door stays shut until she
   * has stepped out of its band — one clear try per approach, never an iris
   * opening and closing under her once a second (QA on #749, the Reptile
   * House's door). Each child's own: `Visitor.doorRefused`.
   */
  /** The door's one line, said when it could not open — see {@link refuseDoor}. */
  private readonly doorBubble = new SpeechBubble({ id: 'castle-door-say', item: '', kind: 'actionFeedback' }, PALETTE.markerMint);
  private doorBubbleFor = 0;
  private readonly camera: IsoCamera;
  private readonly grownUp = new GrownUp();
  private readonly toilets: Toilets;
  /** The ginormous slide itself, so `test/procgen` can measure what was built. */
  readonly ginormousSlide: SlideRide;

  /** Where its legs stand, so `test/procgen` can measure those too. */
  readonly slideLegs: readonly SlideLeg[];
  /** The building's own fixed lights — on indoors, off outside and on the roof. */
  private readonly interiorLighting = new InteriorLighting();

  /**
   * The seam the banquet sends her companions to their own table down (#449).
   *
   * The same one-way shape as `Hotel.petParade`, and assigned in the same
   * place, `Game`: the hall says *there is a place laid here, and it is your
   * cat's*; the parade walks the animal there and holds it. Nothing comes back
   * the other way, and this file never touches a pet's body — which is what
   * makes the flickering, species-swapping stand-in of Jim's 23 Aug report
   * impossible here rather than merely absent.
   */
  petParade: (PetTableLink & PetSlideLink) | null = null;

  /**
   * Where the slot-th companion rides, this frame — handed to
   * {@link PetSlideLink.ridePetsDownSlide} (#468).
   *
   * A field rather than an arrow written at the call site, because that call
   * site runs sixty times a second for the length of every descent and a fresh
   * closure each time would be a garbage-collection pause in the middle of the
   * ride the whole feature is for.
   */
  private readonly petSeat: SlideSeatFor = (slot, seat) => {
    const ride = this.ride;
    if (!ride) return;
    petSeatOnSlide(ride.slide, ride.behind, slot, seat);
  };

  /**
   * **Who is in the castle, child by child** (`world/occupancy.ts`): each with
   * her own `inside`, her own door and her own change of space. Player one is
   * the first, and everything below that says `player`, `inside`, `floor` or
   * `spaces` with no visitor named means hers: the lift, the slide, the
   * feast, the toilets and the trampoline are still player one's.
   */
  private readonly occupancy = new Occupancy();
  /** Player one, once the castle has her. */
  private get player(): Player | null {
    return this.occupancy.first?.player ?? null;
  }
  private ride: ActiveRide | null = null;
  /**
   * Which of the banquet's blank places each child is sitting in, by
   * `Visitor.index`, or `null`: a place is one child's, first come, first
   * served. Read by `interactZones.ts` to decide whether a free place offers
   * her the invitation or the food. The hotel's `seatedAt` is the same field.
   */
  private readonly banquetSeats: (number | null)[] = [];
  /** What each child chose to eat, on the table in front of her. See `eatAtFeast`. */
  private readonly feastDishes: (Object3D | null)[] = [];
  /** The pets' table's places for a child who is not player one: from its other end, so two children's pets are not sent to one bowl. */
  private otherPetPlaces: readonly PetTablePlace[] | null = null;
  /**
   * The child the slide has, from her step onto its platform until she is
   * off it at the bottom: one at a time, first come, first served. Another
   * child on the platform meanwhile waits there and goes when it is free.
   */
  private slideFor: Visitor | null = null;
  /** The child the grown-up said yes to ("Ask them along"), or null: one at a time. */
  private grownUpWith: Visitor | null = null;
  /** His solid while he stands on the roof garden ({@link placeGrownUp}); none while he rides the slide. */
  private grownUpSolid: Solid | null = null;
  /** He is coming down the slide: with nobody riding, he has said yes to somebody; with somebody riding, to her. */
  private get grownUpComing(): boolean {
    return this.grownUpWith !== null && (this.ride === null || this.ride.rider === this.grownUpWith);
  }
  /** Each child's last frame on the trampoline, by `Visitor.index`. */
  private readonly wasOnPad: boolean[] = [];
  private readonly wasAirborne: boolean[] = [];
  /** The park's list of players ({@link attachPlayers}): who a chip was pressed by, and each child's own pets, screen and store. */
  private players: ParkPlayers | null = null;

  /** True while player one is in the building's own space. */
  private get inside(): boolean {
    return this.occupancy.first?.inside ?? false;
  }
  /**
   * A save restored her onto a deck before the castle's furnishings could be
   * built round her ({@link adoptRestoredPlayer}): taken in through the door's
   * own sequence, behind its iris, to that spot, on the first frame. Deck
   * index and floor-local metres.
   */
  private restoreOnto: { readonly deck: number; readonly x: number; readonly z: number } | null = null;
  /**
   * The floor each child is on, by `Visitor.index`, or `null` for one who is
   * not in the castle. Kept in step by {@link updateVisibleFloor}.
   */
  private readonly floors: (CastleFloor | null)[] = [];
  /** Some child is on the roof garden: its clouds drift and its grass is trodden. With one child, her floor is the roof. */
  private roofLive = false;
  /** The floor player one is on, or `null` when she is not in the castle. */
  private get floor(): CastleFloor | null {
    return this.floors[0] ?? null;
  }
  /**
   * The change-of-space dance — iris, teleport, camera snap, cooldown — which
   * this building shares with the hotel and no longer owns a copy of. See
   * `world/SpaceManager.ts`. **Player one's**: each child has her own
   * (`Visitor.spaces`), made when the castle is told of her
   * ({@link attachPlayer}, {@link attachVisitor}), so one child's iris and
   * cooldown never hold the other's door. The checks ask for it by this name.
   */
  private get spaces(): SpaceManager {
    const first = this.occupancy.first;
    if (!first) throw new Error('Building.spaces: no player yet (attachPlayer first)');
    return first.spaces;
  }

  private readonly point = new Vector3();
  private readonly tangent = new Vector3();

  private readonly physics: Physics;
  private readonly controls: InteriorControls;

  constructor(
    physics: Physics,
    anchorPlots: AnchorPlots,
    controls: InteriorControls,
    /** Sizes the roof pets' "Hello from X!" bubble on screen — the same
     *  reason `Hotel` takes one for its receptionist. */
    camera: IsoCamera,
  ) {
    this.physics = physics;
    this.controls = controls;
    this.camera = camera;
    // ---------------------------------------------------------- the interior
    this.interiorRoot.name = 'the-big-building-inside';
    this.interiorRoot.position.set(INTERIOR_ORIGIN_X, BUILDING_BASE_Y, INTERIOR_ORIGIN_Z);
    this.interiorRoot.add(this.shell.group);
    // Nobody is in there yet, and six hundred metres of nothing still costs a
    // frustum test per object.
    this.interiorRoot.visible = false;

    this.units = new ShopUnits(this.shell.floorGroups);
    // Fitted out straight away, and before the floor fader claims materials —
    // anything added to a floor group after that is not part of the cutaway.
    this.shops = new Shops(this.units);
    this.toilets = new Toilets(this.shell.floorGroups);
    // The lift's *experience* — call panel, automatic boarding, straight to the
    // floor you pressed — lives in `liftRide.ts` behind Decision 3's
    // `floors()` / `go(n)` seam. It is a **portal** now: nothing travels, so
    // there is no car to build and no shaft to collide with. `travelTo` is the
    // one thing it asks of this file, and it is the same method the hotel's
    // lift asks of `Hotel`.
    this.liftRide = this.liftFor(() => this.occupancy.first);
    this.lifts.push(this.liftRide);
    // **And the lift you can see and stand in**, one per floor, in that floor's
    // own group. This is the same `LiftAlcove` the hotel hangs in its west wall
    // — car, architrave, sliding doors, pointer dial — reused rather than
    // rebuilt, which is Jim's instruction on #450 (*"it should be like in the
    // hotel"*) and CLAUDE.md's rule besides. Before it there was nothing here
    // at all: `GlassLift` went with the floor split and `liftRide.ts` glided
    // her out through the hole in the east wall to hang in open air for the
    // whole ride.
    //
    // Built here, before `dressDeck` and the fader, for the same reason the
    // dressing is: anything added to a floor group afterwards is not part of
    // the cutaway.
    this.shell.floorGroups.forEach((group, index) => {
      const alcove = new LiftAlcove({
        // Out of the west wall — the same quarter turn the hotel's takes.
        ...CASTLE_LIFT_ALCOVE,
        topOfScale: CASTLE_FLOORS.length - 1,
        // Three floors, so every one of them is labelled — and with the glyph
        // off its own button, so the dial and the button she just pressed
        // cannot say different things about the same floor.
        labels: CASTLE_FLOORS.map((floor) => ({ at: floor.index, icon: floor.glyph })),
      });
      group.add(alcove.root);
      this.liftAlcoves[index] = alcove;
      // The car's floor plate is the floor of the lift (`LIFT_PIT`): the
      // storey's slab stops round it, so without it she would stand on air
      // (#891). The car does not travel — the lift is a portal — so it is a
      // static solid; the doors slide, each leaf a moving solid posed by its
      // own drawing (the hotel's own reasoning, `fitLiftAlcove`).
      const carFloor = alcove.root.getObjectByName('lift-car-floor');
      if (!carFloor) throw new Error('Building: the lift car has no lift-car-floor');
      markSolid(carFloor, 'box', 'castle lift car floor');
      for (const leaf of alcove.leaves) markMoving(leaf, 'box', 'castle lift door');
    });

    // Off until the player is actually indoors under a ceiling (see `update`);
    // starts invisible for the same reason `interiorRoot` does.
    this.interiorRoot.add(this.interiorLighting.group);
    this.interiorLighting.setActive(false);

    // The trampoline is a toy on the roof garden now, not a way upstairs.
    const roof = this.shell.floorGroups[CASTLE_ROOF.index];
    if (roof) roof.add(this.trampoline.group);

    // Roundels, planters and benches, so sixty metres of floor plate reads as a
    // place rather than a car park. Must be before the fader claims materials.
    // The rest of each storey's dressing — fire, cloth, clutter, the banquet —
    // is drawn from the castle kit and comes with the interior's lazy chunk
    // (`furnishIfLoaded`, below).
    this.shell.floorGroups.forEach((floor, deck) => dressDeck(deck, floor));
    // The animals in the roof garden's long grass (#406). The burrows
    // they live in are `roofMeadow.ts`'s pure answer, the same one
    // `dressCastle` builds the mounds from when the interior is furnished, and
    // they are parented to
    // the roof's own floor group — which since #377/#380 is what puts them in
    // the roof's *space*, 600 m along +X from the mall, rather than what hid
    // them behind a cutaway. Their positions are floor-local and unchanged by
    // that: the offset belongs to the group.
    this.wildPets = new WildPets(roofHabitat(CASTLE_ROOF.index, physics), camera);
    // The clouds that say how high up the roof garden is (#455). Parented to
    // the same floor group for the same reason, and given the roof's own
    // half-extents from `floors.ts` rather than a second copy of them, so a
    // resized castle takes its weather with it.
    this.roofClouds = createRoofClouds(CASTLE_ROOF.halfX, CASTLE_ROOF.halfZ);
    const roofFloor = this.shell.floorGroups[CASTLE_ROOF.index];
    if (roofFloor) {
      roofFloor.add(this.wildPets.root);
      roofFloor.add(this.roofClouds.root);
    }

    this.placeGrownUp();

    // **Every solid in here is its drawing** (#891): the shell's walls and
    // battlements, the benches, the planters, the pavilion, the roof's turrets
    // and the trampoline were each marked solid where they were drawn
    // (`solidMarks.ts`) and are made into physics solids below, once every
    // group is in its place. Each floor is its own space 279 m from the next,
    // so a solid on one blocks nothing on another. The trampoline's pad is a
    // moving solid, posed by its own squash every step (`Trampoline.ts`).

    // The banquet's runs (#453) and everything the dressing stands on the
    // floor (17 Oct 2026) are solid too — registered by `castleInterior.ts` in
    // the same call that builds them, when the interior is furnished. Her feet
    // land on the wood because the wood is solid, and a bench's seat, at
    // 0.44 m, is well inside a step: anything solid and not too high is
    // something she can get on top of, with no plate to say so. See
    // `dressing.ts`'s `keepOutsFor` for why solidity never costs her a place
    // she has to be able to stand.

    // The interior's furnishings, if their chunk is already here: Node's checks
    // provide it up front (`scripts/lib/eagerInteriors.mts`), and `main.ts`
    // loads it before the game for `/castle`. Otherwise the door fetches it.
    this.furnishIfLoaded();

    // `buildShaftGuards` was called here. There are no shafts to guard.
    //
    // The floor fader was fed its layers here too. Per-space visibility
    // replaces it: only one floor is ever switched on, so there is nothing
    // above the player to fade away. `floorFade.ts` itself survives — the
    // hotel's `overhangFader` is a live consumer of it — but the castle is no
    // longer one, and the material claiming and cloning it needed goes with it,
    // which the texture budget will thank us for.

    // ------------------------------------------------------------ the garden
    this.gardenRoot.name = 'the-big-building-outside';
    this.gardenRoot.add(this.facade.group);

    // The ginormous slide is a fact about the park, not about the interior: it
    // leaves the roof and lands in the ball pit on the grass, and both of those
    // are out here. Riding it from the roof terrace inside therefore *changes
    // space* — see `startGiantSlide`.
    //
    // At park level, not under the castle's plot, and for the reason the legs
    // already were: `check:park` measures everything under an anchor's group
    // against the `boundingRadius` that anchor declares, and this chute reaches
    // 28.2 m from a castle that promises 19 m. It passed before only because
    // its bounding-sphere *centre* happened to sit near the tower — luck that
    // ran out the moment the route changed shape. A ride that spans two plots
    // is the park's content, not the tower's.
    this.parkRoot = anchorPlots.group;
    this.ginormousSlide = buildGinormousSlide();
    this.parkRoot.add(this.ginormousSlide.group);
    // **Solid as drawn**: a child slides down the inside of it as a body the
    // physics moves (`slide/SlideBody.ts`), and anyone walking under its low
    // end bumps their head on it. Its seams smoothed, so a sliding body runs
    // over them rather than catching on every one.
    this.slideSolid = physics.solid(this.ginormousSlide.solidParts, 'smooth', 'the ginormous slide');
    this.slideBody = new SlideBody(physics, this.ginormousSlide);
    this.slideTop = slideTopBand(this.ginormousSlide);
    // The crowd up on the roof and down this chute, as bodies of their own:
    // taken in at the front door, where the crowd's portal takes children in.
    const door = castleEntranceBand();
    this.roofRiders = new RoofRiders({
      physics,
      slide: this.ginormousSlide,
      door: { x: door.centreX, y: door.y, z: door.centreZ },
      wayOut: () => this.wayOut(),
      playerOnSlide: () => this.ride?.giant === true,
      floorUnder: (x, z, y) => this.groundNear(x, z, y, this.slideSolid),
    });
    setRoofSlideService(this.roofRiders);

    // The trackside cameras, stood beside the chute that was just built — so
    // they are placed against the **solved route**, on whatever seed this is,
    // and never against coordinates somebody wrote down once.
    //
    // **Deliberately not added to any group.** Its eye positions are world
    // coordinates straight off the chute, and an unparented camera's local
    // transform *is* its world transform — so there is no parent offset that has
    // to be zero for the arithmetic to work, and nothing to fall out of step if
    // one ever is not. three.js supports this directly: `WebGLRenderer.render`
    // updates a camera with no parent itself.
    // The chute as **built**, so the placement search probes the real
    // geometry it has to see past rather than a model of it; and the castle's
    // towers as drawn, which stand where the castle will (`castleTowersAsDrawn`).
    let towers: Group | null = null;
    this.slideShots = new SlideShotDirector(
      parkSlideShots(
        this.ginormousSlide,
        { x: BUILDING_CENTRE_X, z: BUILDING_CENTRE_Z },
        () => [this.ginormousSlide.group, (towers = castleTowersAsDrawn())],
        GIANT_SLIDE_SPEED,
      ),
    );
    if (towers) disposeOccluders(towers);

    // Something to stand it on. ~95 m of chute with nothing under it reads as
    // floating, and this park's things are meant to look built — see
    // `slide/supports.ts` for why the legs are sparse rather than regular.
    // Read from the park file; searched only in build tooling
    // (`procgen/world/slide/legs.ts`, `docs/design/PREBUILT-PARKS.md`).
    //
    // **Clear of what is solid there**, asked of the physics world as it stands
    // now — the garden and every plot built before the castle, and the chute
    // itself left out, since a leg stands under it by design. Asked only when a
    // park is solved (build tooling), never in the game, which reads the legs
    // from the park file: by then everything pending in the world was built
    // already in its place (the garden, the plots, the chute, the door frame),
    // so the early build this question forces builds nothing out of place.
    this.slideLegs = decideBuilt('slideLegs', (solver) =>
      solver.slideLegs(SLIDE_PLAN.points, (x, z, radius) => {
        physics.flush();
        return physics.standsClear(
          { radius, height: Math.max(2 * radius, SLIDE_LEG_CLEAR_HEIGHT) },
          x,
          terrainHeight(x, z) + SLIDE_LEG_CLEAR_LIFT,
          z,
          { people: false, exclude: this.slideSolid.collider },
        );
      }),
    );
    // At park level, not under the castle's plot — the ride spans two plots and
    // its legs stand in the park between them. See `buildSlideSupports`.
    anchorPlots.group.add(buildSlideSupports(this.slideLegs, physics));

    // The rider's seat hangs off the **same group as the chute** — so the
    // chute's points and the mount's position are the same coordinates and
    // cannot drift apart. That pairing is the whole reason both moved to park
    // level together rather than one of them: `pointAt` feeds the mount, the
    // grown-up and the player teleport below, and any of them left behind in
    // the castle's frame would sit a castle's-width off the chute.
    this.eyeMount.rotation.y = Math.PI;
    // The mount is turned by the chute's own frame, handed over as a quaternion
    // in `advanceRide` — no euler, so no composition order to get wrong.
    this.lensMount.add(this.eyeMount);
    this.parkRoot.add(this.lensMount);
    this.parkRoot.add(this.rideMount);


    const plot = anchorPlots.getGroup('building');
    plot.add(this.gardenRoot);
    // **Stood on the ground under the facade's own centre**, not offset from the
    // plot's anchor by a world-space vector. The plot leans now, so a raw
    // subtraction of world positions gets turned by the tilt on its way in —
    // the facade is nudged `BUILDING_CENTRE_NUDGE` off the anchor, and at the
    // park's edge that leaked about half a metre into the castle's height. See
    // `standInPlot`, which also owns the same fix for the hotel.
    // Placed **from** `CASTLE_FRAME`, the transform the route solver and the
    // window cut describe the castle in — one call, one owner.
    standFrameInPlot(plot, this.gardenRoot, CASTLE_FRAME);
    anchorPlots.setPlaceholderVisible('building', false);

    const pitPlot = anchorPlots.getGroup('ballPit');
    pitPlot.add(this.ballPit.group);
    anchorPlots.setPlaceholderVisible('ballPit', false);

    // **Every solid the castle draws is a physics solid too** (#891): each
    // builder marked its drawn parts as it made them (`solidMarks.ts`), and
    // they are made into solids here, from the drawings, now that every group
    // is in its place. The interior's furnishings follow when it is furnished
    // (`castleInterior.ts`). They are the castle's only solids: nothing is
    // registered with the old engine any more.
    registerMarkedSolids(physics, this.interiorRoot);
    registerMarkedSolids(physics, this.gardenRoot);
    // The slide's steps, on both roofs, for the router: a channel between two
    // handrails is narrower than its lattice.
    this.connectors.add(stepsWalk(ROOF_SLIDE_STEPS).map((p) => ({ x: floorX(CASTLE_ROOF, p.x), y: BUILDING_BASE_Y + p.y, z: floorZ(CASTLE_ROOF, p.z) })));
    this.connectors.add(stepsWalk(CASTLE_SLIDE_STEPS).map((p) => castleToWorld(new Vector3(p.x, CASTLE_WALL_HEIGHT + p.y, p.z), new Vector3())));
    // The ball pit: its floor, its wall, and every ball a body (`BallPit`).
    this.ballPit.addToWorld(physics);
    // …and the crowd told where it is, to come and play in it
    // (`ballPitPlay.ts`): its middle, and her own kick.
    const pitMiddle = this.ballPit.group.getWorldPosition(new Vector3());
    registerBallPitForCrowd({
      x: pitMiddle.x,
      z: pitMiddle.z,
      kick: (feet, forward) => this.ballPit.kick(feet, forward),
    });
    addLobbyBackWall(physics);
    // The roof garden's one other undrawn solid: the wall over its battlement.
    const guardedRoof = this.shell.floorGroups[CASTLE_ROOF.index];
    if (!guardedRoof) throw new Error('Building: the interior shell built no roof garden to guard');
    addRoofGuard(physics, guardedRoof);

    // **No teardown hook.** `SpaceManager`'s second argument existed for the
    // castle alone, to close the stair menu and stop the stair ride before the
    // iris shut. Both are deleted, so the castle now asks for exactly what the
    // hotel always did: the transition and nothing else. Each child's is made
    // when the castle is told of her (`Occupancy`).
  }

  /** True while player one is in the building's own space. */
  get playerIsInside(): boolean {
    return this.inside;
  }

  /** Whether `player`, either child, is in the building's own space. */
  isInside(player: Player): boolean {
    return this.occupancy.of(player)?.inside ?? false;
  }

  /**
   * True while the player is indoors under a ceiling — i.e. anywhere in the
   * building's own space *except* the roof terrace, which is genuinely
   * outdoors (GAME_DESIGN.md items 5 and 30c).
   *
   * `World` feeds this straight to `DayNight.setIndoors`, which is what turns
   * the sun's moving shadows off indoors and hands lighting over to
   * {@link InteriorLighting} instead (item 18).
   *
   * Since the split this is a property of the **floor**, asked of the floor
   * table rather than derived from a deck index: the roof garden is `roofed:
   * false` and the other two are `true`. It also no longer lags a frame behind
   * `inside` — `floor` is resolved from position on the same frame.
   */
  get playerInRoofedInterior(): boolean {
    return this.inside && this.floor !== null && this.floor.roofed;
  }

  /**
   * The height above which surfaces are hidden from the player right now —
   * what the tap's pick treats as tappable (`pickWalkable.ts`).
   *
   * **Everything is on show now.** This existed because the cutaway drew the
   * floors below the one she stood on, so a tap had to be stopped from landing
   * on a deck she could see but not reach. Only one floor is ever visible since
   * the split, and every surface on it is hers, so there is nothing to hide and
   * nothing for a tap to land on by mistake. Kept as a member rather than
   * deleted because `pickWalkable.ts` asks the question of the park and the
   * hotel too, and both have always answered `Infinity`.
   */
  get visibleSurfaceCeiling(): number {
    return Infinity;
  }

  /**
   * Everything in the building a finger can point at, with the two moving ones
   * (the lift's doors, the trampoline pad) at wherever they currently are.
   *
   * Rebuilt per call rather than cached — it is a handful of object literals and
   * it is only ever called on a tap.
   */
  /**
   * Both castle doorways' trigger bands, off the instance so
   * `check:tap-spacing` and the procgen invariants can reach them through the
   * built world — a static import of this module fixes the park's seed before
   * a test harness can set it (the `test/procgen` trap CLAUDE.md describes).
   */
  doorBands(): PortalBand[] {
    return [castleEntranceBand(), castleExitBand(), this.slideTop];
  }

  interactZones(by?: Actor): InteractZone[] {
    return [...this.wildPets.interactZones(by), ...this.shops.interactZones(by), ...this.buildingZones(by), ...this.ballPitZones(by), ...this.slideWaitZones(by)];
  }

  /** On the platform at the top of the slide while another child is on it: told plainly that hers is the next turn. It presses nothing; she goes when it is free. */
  private slideWaitZones(by?: Actor): InteractZone[] {
    const visitor = this.slideFor && this.visitorFor(by);
    if (!visitor || visitor === this.slideFor || !this.onSlidePlatform(visitor)) return [];
    const { x, y, z } = visitor.player.position;
    return [{ id: 'giant-slide-wait', label: 'Slide', x, y, z, pickRadius: 0.1, standX: x, standY: y, standZ: z, everyone: true, actions: () => takenChip('Your turn next!', 'slide') }];
  }

  /**
   * **"Kick balls"**, whenever balls are in front of her, wherever they are
   * (Jim, 14 December 2026: *"while in the ball pit with balls in front, the
   * action label should be 'kick balls' and pressing this should send them
   * flying too"*, and later the same day, *"should be able to kick balls no
   * matter where they are, not only while they're in the ball pit area"*).
   * The chip floats over the balls she would kick, and she is always
   * standing at it: its stand is where she is.
   *
   * **Ranked under everything she can properly do something with**
   * (`selectRank` -1, as flowers and signs). Its stand is her own feet, so at
   * the default rank it was the nearest zone wherever it was offered, and a
   * ball rolled to a door, a ride, a stall or a person would have taken the
   * button from them. Those win now; against a flower or a sign, the same
   * rank, the nearer stand wins, which is the kick's.
   */
  private ballPitZones(by?: Actor): InteractZone[] {
    // The balls in front of the child it is asked for: each child has her own
    // kick, over her own balls. Player one where nobody is named.
    const player = by?.player ?? this.player;
    if (!player || player.riding || player.isAirborne) return [];
    const forward = this.kickForward.set(0, 0, 1).applyQuaternion(player.group.quaternion); // flat-ok: her model's own forward (+Z), turned by her pose
    if (this.ballPit.ballsInFront(player.position, forward, this.kickAt) === 0) return [];
    return [
      {
        id: BALL_PIT_KICK_ZONE,
        label: 'Kick balls',
        x: this.kickAt.x,
        y: this.kickAt.y,
        z: this.kickAt.z,
        pickRadius: KICK_PICK_RADIUS,
        standX: player.position.x,
        standZ: player.position.z,
        selectRank: -1,
        // Hers: it was made for her, and it is her leg that swings.
        everyone: true,
        actions: () => pressAction('Kick balls', (asker) => this.kickBalls(player, asker ?? by), 'foot'),
      },
    ];
  }

  /** Sends the balls in front of `player` flying, and swings her leg. Player one where nobody is named. */
  private kickBalls(player: Player | null = this.player, by?: Actor): void {
    if (!player || player.riding) return;
    const forward = this.kickForward.set(0, 0, 1).applyQuaternion(player.group.quaternion); // flat-ok: her model's own forward (+Z), turned by her pose
    if (this.ballPit.kick(player.position, forward, by ?? true) > 0) player.kickBalls();
  }

  /** The building's world labels, for `World` to register with the park's `LabelManager`. */
  get screenLabels(): readonly ManagedLabel[] {
    return [...this.wildPets.screenLabels, this.doorBubble, this.shops.bubble];
  }

  private buildingZones(by?: Actor): InteractZone[] {
    return buildingInteractZones({
      grownUp: this.grownUp.root,
      shopFront: (unitId) => this.units.getGroup(unitId),
      shopRests: (unitId) => this.shops.stall(unitId)?.view.resting ?? false,
      shopTaken: (unitId, by) => {
        const view = this.shops.stall(unitId)?.view;
        return view?.takenByOther(by) ? takenChip(someoneIsHere(view.occupant)) : null;
      },
      liftDoors: (floor) => this.liftAlcoves[floor]?.leaves ?? [],
      toilet: this.toilets.pan,
      inside: this.visitorFor(by)?.inside ?? false,
      trampolineSurfaceY: this.trampoline.surfaceY,
      // Asked from a metre over the leaning steps themselves, not over the
      // plumb deck height, which can be further from them than a step.
      doorstepY: this.groundNear(
        facadeX(1.5),
        facadeZ(BUILDING_HALF_Z + 1.4),
        castleWorldY(1.5, 1, BUILDING_HALF_Z + 1.4),
      ),
      // The lift's "Call" chip and the panel's big round button are the same
      // summon — see `liftRide.ts`'s `LiftPanelSource`.
      callLift: (by) => this.liftOf(by)?.call(),
      liftFloors: (by) => this.liftFloorsFor(by),
      goInLift: (floor, by) => this.liftOf(by)?.go(floor),
      useToilets: (by) => this.useToilets(by),
      askGrownUp: (by) => this.askGrownUp(by),
      grownUpIsWithAnother: (by) => this.grownUpIsWithAnother(by),
      // Opening the purchase panel is `Shopping`'s, not the building's — the
      // building owns the geometry and `Game` owns the join. See
      // `InteriorControls.openShop`.
      openShop: (unitId, by) => this.controls.openShop(unitId, by),
      banquetSeats: this.hallSeats(),
      banquetSeatPickRadius: this.castle?.seatPickRadius ?? 0,
      banquetSeat: this.banquetSeats[this.visitorFor(by)?.index ?? 0] ?? null,
      banquetSeatTaken: (index) => this.seatTakenByAnother(index, this.visitorFor(by)),
      sitAtFeast: (index, by) => this.sitAtFeast(index, by),
      eatAtFeast: (kind, by) => this.eatAtFeast(kind, by),
      leaveFeast: (by) => this.leaveFeast(this.visitorFor(by)),
    }, by);
  }

  /**
   * **Sit down in one of the banquet's blank places** — #449's third ask, and
   * the door to its fourth.
   *
   * The hotel breakfast room's `sitAt` is the model, line for line: hand the
   * player to a ride, put her on the seat, and remember which one so the zone
   * offers the food instead of the invitation. What is different is the two
   * lines after it, and both are the great hall's rather than the hotel's.
   *
   * **The posture is `'dining'`, not `'seated'`.** `beginRide` sets `'seated'`
   * on every ride, deliberately, so a ride that has never heard of postures
   * cannot inherit one. `'seated'` is the fairground pose: arms thrown back,
   * legs at −0.7. The kid rig has no knee, so a rotated leg does not bend, it
   * swings — at −0.7 her foot ends up 0.176 m out in front of her and in the
   * air. Invisible in a gondola; absurd on a bench. `'dining'` is the posture
   * the two dozen children beside her are already wearing, so she sits down
   * *the same way they are sitting*, which is the whole point of sitting with
   * them. See `ridePose.ts`.
   *
   * **Her feet land on the floor, and `y` is the storey's floor for that
   * reason.** The bench is cut to `KID_HIP_HEIGHT` exactly — the one height at
   * which a vertical leg reaches the ground — so a diner's root is on the
   * flagstones, not on the plank. Passing the bench top here would sit her
   * 0.36 m in the air.
   */
  private sitAtFeast(index: number, by?: Actor): void {
    const visitor = this.visitorFor(by);
    const seat = this.hallSeats()[index];
    if (!visitor || !seat || visitor.player.riding || this.seatTakenByAnother(index, visitor)) return;
    const { player } = visitor;

    player.beginRide(this.feastHolderOf(visitor));
    player.setRidePose(
      floorX(CASTLE_HALL, seat.x),
      BUILDING_BASE_Y,
      floorZ(CASTLE_HALL, seat.z),
      seat.yaw,
    );
    player.ridePosture = 'dining';
    this.banquetSeats[visitor.index] = index;

    // **And the pets go to their own table** (#449). This is the moment the
    // ticket is for: her cat leaves her side, trots across the hall and puts
    // its nose in a bowl at a little table of its own.
    //
    // One call, and everything about it belongs to somebody else already: the
    // places are `castleFurniture.ts`'s (which also laid the bowls at them),
    // and the animals are the parade's, which is the one owner of every
    // companion's body. This file builds no animal and moves none.
    this.sendPetsToTheirTable(visitor);
  }

  /** Another child than `visitor` is sitting in place `index`. */
  private seatTakenByAnother(index: number, visitor: Visitor | null): boolean {
    const seats = this.banquetSeats;
    for (let i = 0; i < seats.length; i += 1) if (seats[i] === index && i !== visitor?.index) return true;
    return false;
  }

  /**
   * Points every companion at its own place at the pets' table.
   *
   * **Called every frame she is sitting, not once when she sits down.** The
   * parade's visible line is not fixed: it rotates one place every 22 seconds
   * for a child who owns more than eight things (`Parade`'s `ROTATE_SECONDS`),
   * and a toy taken out of the backpack joins it immediately. A one-shot
   * dispatch leaves those newcomers standing at her elbow while the animals
   * that happened to be out when she sat are eating — which is precisely what
   * a six-year-old would notice and nobody testing with one pet would.
   * `goToTable` is idempotent for a pet already going to the same place, so
   * re-asserting costs a comparison per companion.
   */
  private sendPetsToTheirTable(visitor: Visitor): void {
    const castle = this.castle;
    if (!castle) return;
    const places = visitor.index === 0 ? castle.petTablePlaces : (this.otherPetPlaces ??= [...castle.petTablePlaces].reverse());
    this.paradeOf(visitor)?.sendPetsToTable(places);
  }

  /**
   * She has chosen something to eat. The dish itself on the table in front of
   * her, and a piece of it in her hand, eaten.
   *
   * The hotel's `eat` puts a bowl of the cereal she picked in front of her for
   * the same reason: choosing is the one thing she came to the table to *do*,
   * and a choice with no result on screen is not a choice. The dish is one of
   * the castle's own `FEAST_PROPS` — the same roast, pie and loaf already laid
   * down the middle of every table in the room — built once per choice and
   * swapped, never accumulated.
   */
  private eatAtFeast(kind: FeastProp, by?: Actor): void {
    const visitor = this.visitorFor(by);
    const index = visitor ? (this.banquetSeats[visitor.index] ?? null) : null;
    const seat = index === null ? undefined : this.hallSeats()[index];
    if (!visitor || !seat) return;
    visitor.player.eating.start(`feast.${kind}`);

    const floor = this.shell.floorGroups[CASTLE_HALL.index];
    if (!floor || !this.castle) return;
    this.feastDishes[visitor.index]?.removeFromParent();
    // On the table's measured top, half a stride towards it from her seat —
    // which is where she is looking (`castleInterior.ts`'s `feastDish`).
    const dish = this.castle.feastDish(kind, seat, FEAST_DISH_REACH);
    floor.add(dish);
    this.feastDishes[visitor.index] = dish;
  }

  /** Whoever sits at the banquet is held by hers of these, and let go by leaving it. One a child, made when she first sits. */
  private readonly feastHolders: RideHolder[] = [];
  private feastHolderOf(visitor: Visitor): RideHolder {
    return (this.feastHolders[visitor.index] ??= {
      holding: 'a seat at the banquet',
      letGo: () => this.leaveFeast(visitor),
      // A seat, not a ride — and her companions have their own table (#449).
      companion: 'not a ride',
    });
  }

  /**
   * Up from the table: she stands, and the pets come back to the line from
   * wherever they had got to.
   *
   * `callPetsBackFromTable` is a no-op for a companion that never went, so
   * there is no list of "which ones did I actually send" to keep in step —
   * the same shape as the hotel's `standPetsDown`.
   */
  private leaveFeast(visitor: Visitor | null = this.occupancy.first): void {
    if (!visitor) return;
    const { player } = visitor;
    const index = this.banquetSeats[visitor.index] ?? null;
    const seat = index === null ? undefined : this.hallSeats()[index];
    this.banquetSeats[visitor.index] = null;
    this.feastDishes[visitor.index]?.removeFromParent();
    this.feastDishes[visitor.index] = null;
    this.paradeOf(visitor)?.callPetsBackFromTable();
    player.eating.stop();
    // **She steps back from the table as she gets up**, onto the same spot the
    // Sit chip walked her to: her seat is half inside the bench. (The hotel's
    // chairs once stood her up on the seat instead, on the theory that a hotel
    // chair is pulled out from its table; the lobby café's were not, and that
    // was Jim's soft-lock of 17 Oct 2026. Both now go through `endRide`'s
    // put-down rule, which checks the spot rather than the theory.)
    player.endRide(
      seat
        ? {
            x: floorX(CASTLE_HALL, seat.standX),
            y: BUILDING_BASE_Y,
            z: floorZ(CASTLE_HALL, seat.standZ),
            facing: seat.yaw,
          }
        : { x: player.position.x, y: BUILDING_BASE_Y, z: player.position.z },
    );
  }

  /** A lift for one child: `who` is asked each time, since player one's body can change (`Occupancy.setFirst`). */
  private liftFor(who: () => Visitor | null): LiftRide {
    return new LiftRide({
      currentFloor: () => {
        const player = who()?.player;
        return player ? castleFloorAt(player.position.x, player.position.z) : null;
      },
      travelTo: (floor, arrived) => this.travelTo(floor, arrived, who()),
      cancelWalk: () => who()?.controls.cancelWalk(),
      player: () => who()?.player ?? null,
      // With two playing, a side of the doorway each: two children in the car are not in one spot.
      aside: () => (this.players?.shared ? ((who()?.index ?? 0) === 0 ? -LIFT_SIDE_BY_SIDE : LIFT_SIDE_BY_SIDE) : 0),
    });
  }

  /** The ground under anybody who walks the park as she does: what {@link attachPlayer} gives her, for a second child. */
  readonly walkersGround = (x: number, z: number, y: number): number => this.groundNear(x, z, y);

  /**
   * **Every child in the park** (`PlayerHost`): the lift, the slide, the
   * trampoline, the feast, the toilets and the grown-up are each child's, for
   * whoever walked up or pressed.
   */
  attachPlayers(players: ParkPlayers): void {
    this.players = players;
    this.ballPit.attachPlayers(players);
  }

  /** The lift of the child a chip was pressed by; player one's where nobody is named. */
  private liftOf(by?: Actor | null): LiftRide | null {
    const visitor = this.visitorFor(by);
    return visitor ? (this.lifts[visitor.index] ?? null) : null;
  }

  /**
   * **The lift's floor buttons, as chips**, for a child who is not player
   * one and is standing in the car: every floor, top first, as the panel
   * lists them. Null for player one, whose buttons are the panel's
   * (`ui/LiftPanel.ts`), and for a child who is not in the car.
   */
  private liftFloorsFor(by?: Actor | null): readonly FloorInfo[] | null {
    const visitor = this.visitorFor(by);
    if (!visitor || visitor.index === 0) return null;
    // Her floors are on her own plate in her pane, where she has one (`ui/liftPlate.ts`).
    if (this.liftPlates[visitor.index]?.showing) return null;
    const lift = this.lifts[visitor.index];
    return lift?.panelState()?.mode === 'floors' ? lift.floors() : null;
  }

  /** Where a child on the roof garden is, for what is heard up there: player one if she is, else the first other child who is, else `otherwise`. */
  private childOnTheRoof(otherwise: Readonly<Vector3>): Readonly<Vector3> {
    const { floors } = this;
    if (floors[0]?.index === CASTLE_ROOF.index) return otherwise;
    const visitors = this.occupancy.all;
    for (let i = 1; i < visitors.length; i += 1) if (floors[i]?.index === CASTLE_ROOF.index) return visitors[i]!.player.position;
    return otherwise;
  }

  /** The castle's own record of the child a chip was pressed by; player one where nobody is named. */
  private visitorFor(by?: Actor | null): Visitor | null {
    return by ? this.occupancy.of(by.player) : this.occupancy.first;
  }

  /** The park's record of one of the castle's visitors: her pets, her screen, her store. Null for a check's stand-in. */
  private actorOf(visitor: Visitor): Actor | null {
    return this.players?.of(visitor.player) ?? null;
  }

  /** The pets that follow `visitor`: player one's as `World.attachParade` gave them, another child's her own. */
  private paradeOf(visitor: Visitor): (PetTableLink & PetSlideLink) | null {
    return visitor.index === 0 ? this.petParade : (this.actorOf(visitor)?.parade ?? null);
  }

  /** Hands the building the player, so it can carry, bounce and ride them. */
  attachPlayer(player: Player): void {
    this.occupancy.setFirst(player, this.controls);
    // **Her ground is the physics world's** (#891): the highest solid under
    // her no more than a step over her feet — the castle's floors, the steps,
    // the bridges, the terrain — read from the same solids her body stands on.
    player.groundSampler = (x, z, y) => this.groundNear(x, z, y);
    this.ballPit.attachPlayer(player);
    // Whoever's kick emptied it: the secret is hers, in her own Cute-o-dex.
    this.ballPit.onEmptied = (by) => discoverSecret(BALL_PIT_SECRET, by?.store);
    // **Chase, not first person** (Jim, 5 August 2026). Same shared camera,
    // mounted behind and above the seat, looking along the chute with only a
    // little look-around — the point of this view is watching *her* go down the
    // slide, not steering the eye.
    //
    // `sensorLook: false` is not a preference, it is Jim's rule of 3 August:
    // tilt-to-look belongs to first-person rides and to nothing else. A
    // third-person camera that swings when the handset does is a camera that
    // has come loose. Its yaw stays clamped for the same reason — the ride is
    // ahead of you. These are the coaster's chase settings, deliberately not
    // re-derived (`Coaster.attachPlayer`).
    this.rideView = new RideCamera({
      yawLimit: 0.55,
      startPitch: CHASE_START_PITCH,
      fov: 60,
      sensorLook: false,
    });
    // Mounted on the boom at zero: `CHASE_EYE`'s numbers are now the solve's
    // FLOOR (see `slide/chaseEye.ts`), not a fixed offset, and the boom carries
    // whatever it decides each frame.
    this.eyeMount.add(this.eyeBoom);
    this.rideView.mountOn(this.eyeBoom, { x: 0, y: 0, z: 0 });
  }

  /**
   * **A child who is not player one** (`VisitorHost`), with her own doors: she
   * walks in and out at the front door, flies down onto the roof and off it,
   * and climbs in at the top of the slide, on her own change of space. Her
   * ground is already the castle's ({@link walkersGround}, from
   * `World.attachVisitor`); the slide's camera, the ball pit's player and
   * everything with a chip stay player one's.
   */
  attachVisitor(player: Player, controls: SpaceTransitionControls): void {
    const visitor = this.occupancy.add(player, controls);
    this.lifts[visitor.index] ??= this.liftFor(() => visitor);
  }

  /**
   * Fit **both** of the slide's cameras to the viewport.
   *
   * One call rather than two reachable fields, so a ride that grows a third
   * camera does not need `Game` edited to keep it from going fish-eyed on a
   * phone. The trackside camera is the reason this exists: it is a plain
   * `PerspectiveCamera`, so it does not carry `RideCamera.resize` with it, and
   * the portrait widening they share lives in `fitCameraToViewport`.
   */
  resizeRideCameras(width: number, height: number): void {
    this.wholeWidth = width;
    this.wholeHeight = height;
    // Fitted to her half while she rides with two players ({@link fitRideCamerasTo}).
    if (this.ride?.screen) return;
    this.rideView?.resize(width, height);
    this.slideShots.resize(width, height);
  }

  /**
   * The lift's control panel, as `ui/LiftPanel.ts` sees it.
   *
   * Typed as {@link LiftPanelSource} rather than as `LiftRide` on purpose: the
   * UI must only ever reach Decision 3's `floors()` / `go(n)` seam and the two
   * pieces of glue beside it, so that the castle floor split can swap the
   * implementation out from under it.
   */
  get liftPanel(): LiftPanelSource {
    return this.liftRide;
  }

  /**
   * Board the ginormous slide from wherever the player is standing.
   *
   * The `/slide` deep link, for QA and for developers. Normally you reach this
   * ride by walking into the castle and climbing to the roof, which is right
   * for a child and a real tax on anyone testing it dozens of times.
   *
   * Safe from anywhere: `startGiantSlide` changes space behind a closed iris
   * and teleports the rider onto the top of the chute, so it does not care
   * where they were when they asked.
   */
  requestBoardSlide(withGrownUp: boolean): boolean {
    const first = this.occupancy.first;
    if (!first || first.player.riding || this.ride || this.slideFor || first.spaces.isChanging) return false;
    this.grownUpWith = withGrownUp ? first : null;
    this.startGiantSlide(first);
    return true;
  }

  update(context: FrameContext): void {
    const { dt, elapsed } = context;
    this.elapsed = elapsed;

    const visitors = this.occupancy.all;
    for (let i = 0; i < visitors.length; i += 1) visitors[i]!.spaces.update(dt);
    const restore = this.restoreOnto;
    if (restore && visitors.length > 0 && !this.spaces.isChanging) {
      this.restoreOnto = null;
      this.enterCastleSpawn(restore.deck, restore);
    }

    const { lifts } = this;
    for (let i = 0; i < lifts.length; i += 1) lifts[i]?.update(dt);
    // A child after the first has her own plate with her floor choices, in her own pane.
    for (let i = 1; i < lifts.length; i += 1) {
      const lift = lifts[i];
      const visitor = visitors[i];
      if (lift && visitor) (this.liftPlates[i] ??= new LiftPlate(lift)).update(this.actorOf(visitor), dt);
    }
    this.updateLiftAlcoves();
    this.trampoline.update(dt);
    this.toilets.update(dt, elapsed, this.toiletOccupied());
    // The pit's balls drawn where their bodies are, wherever she is: only the
    // ones the physics has awake are read, so a sleeping pile costs nothing,
    // and a ball thrown out goes home while she is elsewhere.
    this.ballPit.update(dt);
    // Deliberately above the `!player` return: the fire burns whether or not
    // anybody is standing in the room, which is also what makes it screenshot.
    this.castle?.fire.update(elapsed);
    // Above the `!player` return with the fire: the feast is in progress
    // whether or not she has walked in yet — the whole of #413's brief ("a
    // feast in progress, not a set waiting for one"). **Posed only while the
    // great hall is drawn** (120 fps plan, step 3): the pose is a pure function
    // of `elapsed`, so the first frame she can see it is already mid-meal, and
    // posing it from the park was most of a millisecond a frame for nobody.
    // Until she has first walked in there is no banquet to pose at all
    // (`castleInterior.ts`, loaded on entry).
    const banquet = this.castle?.banquet;
    const diners = banquet?.root;
    if (banquet && diners && isDrawn(diners)) banquet.update(elapsed);
    // The roof garden's animals live their lives whether or not she is up
    // there, so she arrives to a roof that was already going rather than one
    // that starts when she looks at it. **Lived in arrears** while the roof is
    // not drawn (step 3): nobody is animated, the time is banked, and the
    // first frame it is drawn — behind the lift's iris — lives it in coarse
    // steps. See `WildPets.passUnseen`.
    if (isDrawn(this.wildPets.root)) this.wildPets.update(context);
    else this.wildPets.passUnseen(dt);
    // Only while the roof garden is the space being drawn. Unlike the animals
    // above, nothing about the clouds is a simulation anybody can arrive in the
    // middle of — they are a hundred and thirty instance matrices whose only
    // job is to be moving while she watches, so re-posing them from inside the
    // mall is pure cost. See `roofClouds.ts`'s `update`.
    if (this.roofLive) {
      this.roofClouds.update(dt, elapsed);
      // Drawn from the castle kit with the rest of the roof, so it comes when that does.
      this.roofGrass ??= this.shell.floorGroups[CASTLE_ROOF.index]?.getObjectByName(`castle-roof-grass-${CASTLE_ROOF.index}`) as RoofGrass | undefined;
      this.roofGrass?.update(dt, this.physics, this.childOnTheRoof(context.playerPosition));
    }
    // Companions that joined the line since she sat down go and eat too. See
    // `sendPetsToTheirTable`.
    for (let i = 0; i < visitors.length; i += 1) if ((this.banquetSeats[i] ?? null) !== null) this.sendPetsToTheirTable(visitors[i]!);

    if (this.doorBubbleFor > 0) {
      this.doorBubbleFor -= dt;
      if (this.doorBubbleFor <= 0) this.doorBubble.setText(null);
      else this.doorBubble.updateScreenSize(this.camera);
    }

    const first = this.occupancy.first;
    if (!first) return;
    const { player } = first;

    // **Fetch the interior's chunk on approach** — only fetch, not build; the
    // door builds it behind its iris. Entering is still what furnishes it.
    // Asked only until the chunk is here: after that (the rest of the session,
    // for a child who walks past and never goes in) the door's band is not
    // rebuilt every frame for a fetch that has nothing left to do.
    if (
      !this.castle &&
      !this.inside &&
      CASTLE_PARTS.loaded === null &&
      (player.isFlying
        ? Math.hypot(player.position.x - BUILDING_CENTRE_X, player.position.z - BUILDING_CENTRE_Z) < CASTLE_PREFETCH_RADIUS * 2
        : distanceToBand(castleEntranceBand(), player.position.x, player.position.z) < CASTLE_PREFETCH_RADIUS)
    ) {
      CASTLE_PARTS.load().catch(() => {
        // The door asks again, and says so if it still cannot.
      });
    }

    // The slide has one child at a time, whichever she is.
    const riding = this.ride;
    if (riding) this.advanceRide(dt, riding.rider.player);
    // Taken and never begun (she was let go of behind her iris): free again.
    else if (this.slideFor && !this.slideFor.spaces.isChanging) this.slideFor = null;
    if (riding?.rider !== first && !this.spaces.isChanging && !player.riding) {
      this.handleTrampoline(first);
      this.checkRideTriggers(first);
      this.checkDoorways(first);
    }
    // **The other child's doors, trampoline and slide**, on her own change of
    // space: while player one rides the slide too.
    for (let i = 1; i < visitors.length; i += 1) this.updateDoorsOf(visitors[i]!);

    // How high she may fly: in a storey with a ceiling the jet pack is a hover,
    // enough to lift her over the furniture and never through the roof of the
    // room. The roof garden has none, and she flies there, less high than in the park. Written
    // every frame from one place, the way `speedMultiplier` already is — see
    // `entities/Player.ts`.
    for (let i = 0; i < visitors.length; i += 1) {
      const visitor = visitors[i]!;
      const at = visitor.player.position;
      visitor.player.flyCeiling = !visitor.inside ? PARK_FLY_CEILING : castleFloorAt(at.x, at.z)?.roofed !== false ? INDOOR_FLY_CEILING : ROOF_FLY_CEILING;
    }

    // Breathing and blinking, nothing she could arrive in the middle of: only
    // while the grown-up is drawn (`check:undrawn-still` found it posed in
    // every space, the park included, 494 changes in four seconds).
    if (isDrawn(this.grownUp.root)) this.grownUp.update(dt, elapsed, this.grownUpComing);
    this.shops.update(dt, elapsed, this.camera);
    this.updateVisibleFloor(player);
  }

  /**
   * One frame of the doors of a child who is not player one: the chunk
   * fetched as she nears the front door, and {@link checkDoorways}.
   *
   * **Found standing on a floor without having come through a door** (put
   * beside player one by `PlayerSessions.standBeside`), she is taken for
   * inside: that is where she is. Only once the castle is furnished, which it
   * is if player one is in it.
   */
  private updateDoorsOf(visitor: Visitor): void {
    const { player, spaces } = visitor;
    if (spaces.isChanging) return;
    if (!visitor.inside) {
      const floor = this.castle ? castleFloorAt(player.position.x, player.position.z) : null;
      if (floor) {
        visitor.inside = true;
        this.interiorRoot.visible = true;
        this.showOnly(floor, visitor);
        spaces.holdOff();
        return;
      }
      if (!this.castle && CASTLE_PARTS.loaded === null && distanceToBand(castleEntranceBand(), player.position.x, player.position.z) < CASTLE_PREFETCH_RADIUS) {
        CASTLE_PARTS.load().catch(() => {
          // The door asks again, and says so if it still cannot.
        });
      }
    }
    if (player.riding) return;
    this.handleTrampoline(visitor);
    this.checkRideTriggers(visitor);
    this.checkDoorways(visitor);
  }

  // -------------------------------------------------------- changing space

  /**
   * Walking through a door.
   *
   * Both directions are the same shape: notice the character has crossed a
   * threshold, close the iris, move them (and the camera, and the play boundary)
   * while nobody can see, open it again.
   */
  private checkDoorways(visitor: Visitor): void {
    const { player, spaces } = visitor;
    if (spaces.settling) return;
    // Up the slide to its top: in, onto the top floor, as through a door.
    if (!visitor.inside && !visitor.doorRefused && this.climbedToTheSlideTop(player)) {
      this.changeToInterior(visitor, () => this.arriveFromTheSlide(visitor));
      return;
    }
    // Down onto the castle's own roof: over into the roof garden.
    if (!visitor.inside && !visitor.doorRefused && isOnFacadeRoof(player.position, _doorLocal)) {
      this.changeToInterior(visitor, () => this.arriveByAir(visitor));
      return;
    }
    if (visitor.inside && castleFloorAt(player.position.x, player.position.z)?.index === CASTLE_ROOF.index) {
      const face = faceFlownOver(this.roofSpot(player), player.walkAsked, player.isFlying);
      if (face) spaces.changeTo(() => this.leaveByAir(face, visitor));
      return;
    }
    // How far she is off the floor of the door she might be crossing: the
    // interior is plumb at `BUILDING_BASE_Y`; the facade leans with the castle,
    // so its threshold is asked in the castle's own frame (a plumb compare was
    // off by the lean across nine metres of facade — up to ~1.7 m).
    const offFloor = visitor.inside
      ? player.position.y - BUILDING_BASE_Y
      : worldToCastle(player.position, _doorLocal).y;
    if (Math.abs(offFloor) > 1.6) return;
    const { x, z } = player.position;

    if (!visitor.inside) {
      const inBand = bandContains(castleEntranceBand(), x, z);
      // A door whose interior could not be fetched stays shut until she has
      // stepped out of it (`refuseDoor`).
      if (visitor.doorRefused) {
        if (!inBand) visitor.doorRefused = false;
        return;
      }
      if (inBand) this.changeToInterior(visitor, () => this.enterInterior(visitor), 'door');
      return;
    }

    if (bandContains(castleExitBand(), x, z)) {
      spaces.throughDoor(() => this.leaveInterior(visitor));
    }
  }

  /**
   * Walking in through the front door — onto **the mall**, which is the only
   * floor with a door in it.
   *
   * Well clear of the south wall, facing north into the room. Not on the
   * threshold, which is the obvious place and the wrong one: the camera looks
   * in along the +X+Z diagonal, so the south wall and its parapet are between
   * it and anybody standing within about three metres of them. Land a child
   * there and her first sight of the market is the back of a wall.
   */
  private enterInterior(visitor: Visitor): void {
    this.stepThroughDoor(CASTLE_MALL, CASTLE_DOOR_ARRIVAL_X, CASTLE_MALL.halfZ - CASTLE_DOOR_ARRIVAL_IN, Math.PI, visitor);
  }

  /**
   * **Did she climb through the top of the slide this frame?** Its band
   * ({@link slideTopBand}) crossed on the path she walked
   * (`bandWalkedThrough`, as every door asks), on the chute's floor there, and
   * going up it — not, if she were ever stood at its end, sliding off down it.
   */
  private climbedToTheSlideTop(player: Player): boolean {
    const band = this.slideTop;
    // How far her feet are off the chute's floor at its top, along the up
    // there: out of a chute standing over the planet's lean, not a y difference.
    upFor(band.centreX, band.y, band.centreZ, _slideTopUp);
    const offFloor = _slideTopOff.copy(player.position).sub(_slideTopAt.set(band.centreX, band.y, band.centreZ)).dot(_slideTopUp);
    if (Math.abs(offFloor) > SLIDE_TOP_STOREY) return false;
    const up = (player.position.x - player.previousPosition.x) * -Math.sin(band.yaw) + (player.position.z - player.previousPosition.z) * -Math.cos(band.yaw);
    return up > 0 && bandWalkedThrough(band, player);
  }

  /**
   * **In at the top of the slide** — onto the roof garden, by the slide's own
   * steps there, as if she had just climbed out of it and down them (Jim, 12
   * Dec 2026: *"you appear near the lift, not near the slide when getting to
   * the top"*): at their foot, facing away, the slide behind her. Not on the
   * platform, where standing is boarding: she would go straight back down.
   * Through {@link stepThroughDoor}, the front door's
   * own arrival; her companions follow as through any door.
   */
  private arriveFromTheSlide(visitor: Visitor): void {
    const foot = stepsWalk(ROOF_SLIDE_STEPS)[0]!;
    this.stepThroughDoor(CASTLE_ROOF, foot.x, foot.z, Math.PI, visitor);
  }

  /** Where she is over the roof garden's floor. */
  private roofSpot(player: Player): RoofSpot {
    const { x, y, z } = player.position;
    return { x: x - CASTLE_ROOF.originX, z: z - CASTLE_ROOF.originZ, up: y - BUILDING_BASE_Y };
  }

  /**
   * **Onto the roof garden from the castle's roof out in the park** (Jim, 28
   * Dec 2026), over the same spot of it and going as she was: still flying,
   * still falling, or walking on. `roofCrossing.ts` says when and where.
   */
  private arriveByAir(visitor: Visitor): void {
    const { player } = visitor;
    const spot = gardenSpotFor(player.position, this.point);
    visitor.inside = true;
    this.interiorRoot.visible = true;
    this.showOnly(CASTLE_ROOF, visitor);
    player.carryTo(floorX(CASTLE_ROOF, spot.x), BUILDING_BASE_Y + spot.up, floorZ(CASTLE_ROOF, spot.z), BUILDING_BASE_Y);
  }

  /** **And off it again, over the battlement** at `face`: out in the air beside the castle, by the same stretch of its wall. */
  private leaveByAir(face: RoofFace, visitor: Visitor): void {
    const { player } = visitor;
    const spots = [...spotsOutside(face, this.roofSpot(player))].map((at) => castleToWorld(this.point.copy(at), new Vector3()));
    const out = spots.find((at) => player.fitsAt(at)) ?? spots[0]!;
    this.exitToGarden(visitor);
    player.carryTo(out.x, out.y, out.z, this.groundNear(out.x, out.z, out.y));
  }

  /**
   * **A tap on the slide in the roof garden** — its chute, its platform or its
   * steps, as drawn: the platform, world metres, where standing is boarding it.
   * Null for a tap anywhere else, or from any other floor.
   */
  slideTopTapped(ndcX: number, ndcY: number, camera: PerspectiveCamera): Vector3 | null {
    if (!this.inside || this.ride || this.currentFloor()?.index !== CASTLE_ROOF.index) return null;
    const roof = this.shell.floorGroups[CASTLE_ROOF.index];
    _tap.setFromCamera(_tapAt.set(ndcX, ndcY), camera);
    const hit = roof?.children.some((child) => SLIDE_TOP_PARTS.has(child.name) && _tap.intersectObject(child, true).length > 0);
    if (!hit) return null;
    const top = stepsWalk(ROOF_SLIDE_STEPS).at(-1)!;
    return new Vector3(floorX(CASTLE_ROOF, top.x), BUILDING_BASE_Y + top.y, floorZ(CASTLE_ROOF, top.z));
  }

  /** `/slide-steps`: on the roof garden beside the foot of the slide's steps, for looking at them and walking up them. */
  requestSlideSteps(): boolean {
    const beside = stepsPoint(ROOF_SLIDE_STEPS, -(STEPS_HALF_WIDTH + 1.65), stepsFootBehind(ROOF_SLIDE_STEPS) + 0.6);
    return this.enterCastleSpawn(CASTLE_ROOF.index, beside);
  }

  /**
   * **Arriving on a floor**, from a door or from the lift — the castle's
   * version of `Hotel.stepThroughDoor`, and deliberately the same four
   * arguments, because Jim asked for the castle to work like the hotel and two
   * shapes for one idea is how they would drift.
   *
   * `localX`/`localZ` are in the destination floor's **own** metres.
   */
  private stepThroughDoor(
    floor: CastleFloor,
    localX: number,
    localZ: number,
    facing: number,
    visitor: Visitor | null = this.occupancy.first,
  ): void {
    if (!visitor) return;
    const { player } = visitor;
    visitor.inside = true;
    this.interiorRoot.visible = true;
    this.showOnly(floor, visitor);
    player.teleportTo(floorX(floor, localX), BUILDING_BASE_Y, floorZ(floor, localZ), facing);
  }

  /**
   * **The lift's portal hop** — the same shape as a door, wrapped in its own
   * iris. `Hotel.travelTo`, for the castle.
   *
   * `hop` rather than `changeTo`: she is already being posed by the lift, so
   * there is no walk to cancel, and gating four `!changingSpace` tests
   * differently for one frame is a behaviour change nobody asked for. She keeps
   * the ride pose across it; only the world jumps, and it jumps behind a closed
   * iris — posing her before it closed gave a visible cross-space camera whip
   * when the hotel first did this (reviewer finding 2 on PR #247).
   */
  private travelTo(floor: CastleFloor, arrived: () => void, visitor: Visitor | null = this.occupancy.first): void {
    if (!visitor) return;
    visitor.spaces.hop(() => {
      const { player } = visitor;
      // Only while the lift still has her — see `Hotel.travelTo`, the same rule.
      if (!this.lifts[visitor.index]?.holds(player)) return;
      {
        // Land in the destination floor's own lift alcove. Every floor's alcove
        // is at the same floor-local spot — a lift that wandered from floor to
        // floor would read as broken.
        player.setRidePose(
          floorX(floor, LIFT_CAR_X),
          BUILDING_BASE_Y,
          floorZ(floor, LIFT_DOOR_Z),
          LIFT_OUT_YAW,
        );
      }
      // Her new floor, and any floor the other child is on: the lift never
      // takes the floor from under somebody else.
      this.showOnly(floor, visitor);
      // …and only now does she step out, on this side of the iris.
      arrived();
    });
  }

  /**
   * Which floor the player is on, purely from where she is standing.
   *
   * Nothing is *told* when she changes floor: `castleFloorAt` answers from
   * position, which is Decision 3's load-bearing choice and the reason no mode
   * flag threads through the physics world or the play bounds.
   */
  private currentFloor(): CastleFloor | null {
    const player = this.player;
    if (!player) return null;
    return castleFloorAt(player.position.x, player.position.z);
  }

  /**
   * **The ground under (x, z), for a walker whose feet are at `y`**: the highest
   * solid there no more than a step ({@link BUILDING_STEP_UP}) over them, from
   * the physics world — the castle's floors and steps, the ball pit's scooped
   * floor, the park's ground. Asked of the solids her body actually stands on.
   * `pastSolid` is left out of the question (the chute, over the balls).
   * Never asked while the park is being built: it builds the world's pending
   * solids, which must wait until every drawing is in its place.
   */
  private groundNear(x: number, z: number, y: number, pastSolid?: Solid): number {
    const past = pastSolid?.collider;
    return groundNear(this.physics, x, z, y, past ? { exclude: past } : {});
  }

  /**
   * One frame of every lift alcove — the doors, and the needle.
   *
   * Driven from `LiftRide.doorOpenness()` rather than from its phase: the lift
   * owns *when*, the alcove owns what that looks like, and a copy of that
   * switch statement over here would go stale the next time a phase is added.
   * Same reason `activeFloor()` exists — while she is "travelling" the doors
   * that matter are the ones on the floor she is about to be standing in, and
   * only the lift knows which that is.
   *
   * Line for line the hotel's `updateDoors`, because it is the same lift.
   */
  private updateLiftAlcoves(): void {
    const { lifts, liftAlcoves } = this;
    for (let index = 0; index < liftAlcoves.length; index += 1) {
      const alcove = liftAlcoves[index]!;
      // Each floor's doors are as open as the widest any child's lift has them
      // there, and its needle is hers; with nobody at it, player one's lift's.
      let open = 0;
      let storey = this.liftRide.indicatedFloor();
      for (let i = 0; i < lifts.length; i += 1) {
        const lift = lifts[i];
        if (lift?.activeFloor()?.index !== index) continue;
        const openness = lift.doorOpenness();
        if (openness > open || i === 0) storey = lift.indicatedFloor();
        open = Math.max(open, openness);
      }
      alcove.setOpen(open);
      alcove.setStorey(storey);
    }
  }

  /**
   * **Only the floors somebody is on are drawn**: with one child, exactly
   * one. This is what replaces the cutaway fader: rather than fading away the
   * storeys above her, there is simply nothing else switched on. Three hundred
   * metres of nothing still costs a frustum test per object, which is the
   * same reason `interiorRoot` starts hidden.
   *
   * `floor` is where `visitor` (player one, unless named) is arriving, asked
   * before she is moved there; every other child inside keeps the floor she
   * is standing on. The floors are disjoint spaces 279 m apart, so drawing
   * two hides nothing from anybody.
   */
  private showOnly(floor: CastleFloor, visitor: Visitor | null = this.occupancy.first): void {
    const groups = this.shell.floorGroups;
    for (let index = 0; index < groups.length; index += 1) {
      groups[index]!.visible = index === floor.index || this.anotherIsOn(index, visitor);
    }
  }

  /** Whether a child other than `visitor` is inside, standing on the floor of that index. */
  private anotherIsOn(index: number, visitor: Visitor | null): boolean {
    const visitors = this.occupancy.all;
    for (let i = 0; i < visitors.length; i += 1) {
      const other = visitors[i]!;
      if (other === visitor || !other.inside) continue;
      if (castleFloorAt(other.player.position.x, other.player.position.z)?.index === index) return true;
    }
    return false;
  }

  /**
   * **Somebody has left**: the floors still drawn are the ones the children
   * still inside are on. With nobody inside, the floors are left as they were
   * under a hidden {@link interiorRoot}, as one child's leaving always left them.
   */
  private showOccupiedFloors(): void {
    if (!this.occupancy.any) return;
    const groups = this.shell.floorGroups;
    for (let index = 0; index < groups.length; index += 1) groups[index]!.visible = this.anotherIsOn(index, null);
  }

  /**
   * **`/castle` and `/castle?deck=N`** — put the player inside the castle, on
   * the storey named, without walking her across the park and through the door
   * (issue #363).
   *
   * The same QA problem `/hotel` and `/slide` were added for, and worse here
   * than for either: `/spawn?pos=600,0.73,600` lands on the interior's
   * coordinates and shows **nothing at all**, because being inside this
   * building is not a position. `interiorRoot` is hidden, the play bounds are
   * the garden's and the cutaway has no deck to fade to, so a coordinate
   * inside the castle gets you the empty space where a castle would be. That
   * is a genuinely confusing way to fail, and it cost this ticket a screenshot
   * round to discover.
   *
   * So this goes through {@link enterInterior} — the door's own code, not a
   * reimplementation of it — and only then climbs. Everything the door does
   * (visibility, play bounds, the fact of being `inside`) therefore happens
   * exactly once, in one place, and a change to the door transition cannot
   * leave this link behind.
   *
   * Returns false if the deck asked for does not exist, so `main.ts` can fail
   * loudly rather than silently showing the ground floor and letting somebody
   * report that floor 9 looks identical to floor 0.
   */
  enterCastleSpawn(deck: number, at?: { readonly x: number; readonly z: number }): boolean {
    const player = this.player;
    if (!player) return false;
    if (!Number.isInteger(deck) || deck < 0 || deck >= BUILDING_FLOOR_COUNT) return false;
    // **Through `spaces.changeTo`, not straight to `enterInterior`.** The first cut
    // called `enterInterior()` on its own and photographed an empty sky: the
    // interior really was switched on and the player really was standing in it,
    // but the *camera* was still out over the garden, because it is
    // `SpaceManager` that irises and calls `snapCamera`. Being inside is a
    // camera, a set of play bounds and a cutaway deck as much as it is a
    // position — so this takes the whole door sequence rather than the one part
    // of it that looked like the important one.
    const floor = CASTLE_FLOORS[deck];
    const first = this.occupancy.first;
    if (!floor || !first) return false;
    // **Through `spaces.changeTo`, not straight to the arrival.** The first cut
    // called `enterInterior()` on its own and photographed an empty sky: the
    // interior really was switched on and the player really was standing in it,
    // but the *camera* was still out over the garden, because it is
    // `SpaceManager` that irises and calls `snapCamera`. Being inside is a
    // camera and a set of play bounds as much as it is a position — so this
    // takes the whole door sequence rather than the one part of it that looked
    // like the important one.
    this.changeToInterior(first, () => {
      // **`stepThroughDoor`, not a teleport by height.** This used to call
      // `enterInterior()` and then raise her by `deck * BUILDING_FLOOR_HEIGHT`,
      // because the storeys were stacked and height was what picked one. Since
      // the split it is the *floor* that picks one, and `stepThroughDoor` is
      // the same method the front door and the lift arrive through — so this
      // link cannot drift from them, which is what the note it replaces was
      // asking for.
      //
      // `at` is in the **floor's own metres** — the frame `layout.ts`,
      // `dressing.ts` and every prop placer work in, and the frame anybody
      // reading a coordinate off `castleFurniture.ts` will type.
      //
      // Getting that wrong does not fail: it stands her at the same numbers
      // relative to a different floor, hundreds of metres away, and the shot
      // comes back a picture of nothing. Caught by looking at the first
      // screenshot rather than by trusting the link.
      this.stepThroughDoor(
        floor,
        at ? at.x : CASTLE_DOOR_ARRIVAL_X,
        at ? at.z : floor.halfZ - CASTLE_DOOR_ARRIVAL_IN,
        Math.PI,
      );
    });
    // **And every other child with her**, beside her, through her own door
    // sequence: a link typed for two players puts both of them there, not one
    // in the castle and one at the park's gate.
    const visitors = this.occupancy.all;
    for (let i = 1; i < visitors.length; i += 1) {
      const other = visitors[i]!;
      if (other.inside || other.player.riding || other.spaces.isChanging) continue;
      this.changeToInterior(other, () =>
        this.stepThroughDoor(
          floor,
          (at ? at.x : CASTLE_DOOR_ARRIVAL_X) + i * BESIDE_HER,
          at ? at.z : floor.halfZ - CASTLE_DOOR_ARRIVAL_IN,
          Math.PI,
          other,
        ),
      );
    }
    return true;
  }

  /**
   * **A continued game saved on a castle deck** — she comes back onto it, the
   * hall, the mall or the roof, rather than to the gate (Jim, 20 Dec 2026:
   * *"same building, same room"*). Before this a save inside the castle was
   * never restored at all (`Game.ts`'s `resolveSpawn` left the castle out),
   * so every reload or update that found her on a deck put her back at the
   * park's start.
   *
   * The hotel's shape (`Hotel.adoptRestoredPlayer`): `Game` has already stood
   * her at her saved world position, and this makes being *there* true — the
   * furnishings built (their chunk loaded before the game, `interiorsToPreload`),
   * the interior switched on and only her deck drawn, exactly what the door's
   * {@link stepThroughDoor} does. `Game` then puts her back on her saved spot
   * through the put-down rule, now that the furniture's solids exist. A no-op
   * for a park spawn.
   *
   * If the furnishings are not here — that load failed, or timed out — she is
   * **never** left on a deck to have them built round her: a prop's solid made
   * on top of her is one she can never leave. On the first frame she is taken
   * in through the door's own sequence ({@link enterCastleSpawn}) to the same
   * spot, behind its iris, once they are built.
   */
  adoptRestoredPlayer(): void {
    const first = this.occupancy.first;
    const floor = this.currentFloor();
    if (!first || !floor) return;
    const { player } = first;
    if (CASTLE_PARTS.loaded) {
      try {
        this.furnishIfLoaded();
        first.inside = true;
        this.interiorRoot.visible = true;
        this.showOnly(floor);
        first.spaces.holdOff();
        return;
      } catch (error) {
        console.error('Land of Good Places: the castle interior failed to build for a restored save; she is taken in through the door.', error);
      }
    } else {
      console.error('Land of Good Places: restored onto a castle deck before its interior was loaded — see interiorsToPreload in world/interiors.ts. She is taken in through the door.');
    }
    this.restoreOnto = { deck: floor.index, x: player.position.x - floor.originX, z: player.position.z - floor.originZ };
  }

  /** Set once there is a crowd: what stands in the castle now may be where a child is. */
  onFurnished: (() => void) | null = null;

  /** The frame round the way out: there once the interior is furnished. */
  get exitDoorFrame(): PlacedDoorFrame {
    if (!this.exitFrame) throw new Error('Building.exitDoorFrame: the interior is not built — furnish() first');
    return this.exitFrame;
  }

  /** True once the interior's furnishings are built (`castleInterior.ts`). */
  get furnished(): boolean {
    return this.castle !== null;
  }

  /**
   * Fetches the interior's furnishings and builds them, if nobody has — for a
   * check or a test that wants the castle furnished without walking in. The
   * door and `/castle` do not come through here: they fetch at once and build
   * behind their shut iris ({@link changeToInterior}).
   */
  furnish(): Promise<void> {
    if (this.castle) return Promise.resolve();
    return CASTLE_PARTS.load().then(() => this.furnishIfLoaded());
  }

  /** Builds the interior's furnishings if their chunk is here and nobody has yet. */
  private furnishIfLoaded(): void {
    const parts = CASTLE_PARTS.loaded;
    if (this.castle || !parts) return;
    const [module, frames, toys, kit] = parts;
    const physics = this.physics;
    this.castle = physics.ownedBy('castle', () => {
      // The ground floor's doorway frame (`doorFrames.ts`), solid beside the walls.
      const frame = this.shell.standExitFrame(frames);
      this.exitFrame = {
        frame,
        solid: doorFrameSolid(physics, frame),
        originX: floorX(CASTLE_MALL, 0),
        originZ: floorZ(CASTLE_MALL, 0),
        originY: BUILDING_BASE_Y,
      };
      return module.furnishCastle(physics, this.shell.floorGroups, this.shops, toys, kit);
    });
    this.onFurnished?.();
  }

  /** Every place at the banquet — none until the interior is furnished, when she cannot be in the hall. */
  private hallSeats(): readonly GreatHallSeat[] {
    return this.castle?.seats ?? [];
  }

  /**
   * Into the castle — **its chunk fetched, its furnishings built behind the
   * shut iris**, and only then is she stood in it.
   *
   * `SpaceManager.changeToFurnished` is handed only the fetch: what it asks
   * as "furnished" is "the chunk is here", and the build is the first thing
   * the midpoint does, which the iris runs once it has closed. Handing it the
   * build as well (a `furnish` that fetches and builds) ran the build in the
   * very frame that asked the iris to close whenever the chunk had been
   * prefetched on her way to the door — which is every time. QA on #759, and
   * this branch's own measurement on a production build (M4 Pro): a frozen
   * picture at the door of 223–256 ms in Chromium and 297–303 ms in Safari's
   * engine, where the iris's timer fell due during that frame and the world
   * was swapped with no iris over it at all.
   *
   * If the chunk cannot be fetched — or the build throws — she stays where
   * she was, and the door says why ({@link refuseDoor}). A throw is caught
   * here because the midpoint runs inside the iris: one escaping it would
   * stop the iris before it reopens, a dark screen for good.
   */
  private changeToInterior(visitor: Visitor, midpoint: () => void, kind: SpaceChangeKind = 'iris'): void {
    visitor.spaces.changeToFurnished(
      () => CASTLE_PARTS.loaded !== null,
      () => CASTLE_PARTS.load(),
      () => {
        try {
          this.furnishIfLoaded();
        } catch (error) {
          console.error('Land of Good Places: the castle interior failed to build, so she stays where she is', error);
          this.refuseDoor(visitor);
          return;
        }
        midpoint();
      },
      () => this.refuseDoor(visitor),
      kind,
    );
  }

  /**
   * The interior could not be fetched (offline before it was ever cached, or
   * a dropped connection): she is still outside, so say why over the door, and
   * keep the door from firing again under her until she has stepped out of it
   * (`checkDoorways`). The next try fetches afresh once `LazyPart`'s short
   * back-off has passed.
   */
  private refuseDoor(visitor: Visitor): void {
    visitor.doorRefused = true;
    // Over the doorway she is standing in: the door's own band, not a second
    // idea of where the door is.
    const band = castleEntranceBand();
    const y = this.groundNear(band.centreX, band.centreZ, band.y + 1);
    if (this.doorBubble.sprite.parent !== this.parkRoot) this.parkRoot.add(this.doorBubble.sprite);
    this.doorBubble.anchorAt(band.centreX, y + DOOR_LINE_HEIGHT, band.centreZ);
    this.doorBubble.setText(DOOR_REFUSED_LINE);
    this.doorBubbleFor = 1.6 + DOOR_REFUSED_LINE.length * 0.07;
  }

  /**
   * **The crowd on the roof and the slide, for a frame** (`slide/roofRiders.ts`):
   * after her own ride has moved, before the crowd's update commits their
   * poses. From `World.update`, beside the Sky Cruiser's riders.
   */
  carryRoofRiders(characters: readonly NpcCharacter[], dt: number): void {
    this.roofRiders.carry(characters, dt);
  }

  /** The crowd, for instruments: who the roof has, and doing what. */
  get roofRidersNow(): RoofRiders {
    return this.roofRiders;
  }

  /** Everyone the roof has back in the park, and the crowd no longer told it is there. */
  dispose(): void {
    this.roofRiders.dispose();
    setRoofSlideService(null);
  }

  private leaveInterior(visitor: Visitor | null = this.occupancy.first): void {
    if (!visitor) return;
    this.exitToGarden(visitor);

    const out = this.wayOut();
    visitor.player.teleportTo(out.x, out.y, out.z, out.facing);
  }

  /** `/castle-door`: in the park at the front door, as if she had just walked out of it. */
  requestAtDoor(): boolean {
    if (!this.player || this.player.riding || this.spaces.isChanging) return false;
    this.spaces.changeTo(() => this.leaveInterior());
    return true;
  }

  /**
   * **Where the front door puts her on the way out** — the one owner, read by
   * the door's own exit ({@link leaveInterior}) and by the park map's "you are
   * here" while she is anywhere in the castle (#789). Just outside the front
   * door, facing +Z out into the park — which is also the way the camera looks.
   */
  wayOut(): WayOut {
    const x = facadeX(1.5);
    const z = facadeZ(BUILDING_HALF_Z + 2.4);
    return { x, y: this.groundNear(x, z, castleWorldY(1.5, 1, BUILDING_HALF_Z + 2.4)), z, facing: 0 };
  }

  /**
   * **Out through the front door now, from any floor** — the park map's pick
   * from inside (#789). The door's own change of space and the door's own
   * midpoint ({@link leaveInterior}); the mall is the only floor with a door,
   * so from the hall or the roof this is the door she would reach by the lift.
   * `then` runs once the iris is open again, so the first frame she is seen
   * on is the doormat (`LeavableBuilding.leaveNow`).
   */
  leaveNow(then: () => void, player?: Player): boolean {
    const visitor = player ? this.occupancy.of(player) : this.occupancy.first;
    if (!visitor || visitor.player.riding || !visitor.inside || this.slideFor === visitor || visitor.spaces.isChanging) return false;
    visitor.spaces.changeTo(() => this.leaveInterior(visitor), undefined, then);
    return true;
  }

  /**
   * The shared first half of leaving the interior: shared by `leaveInterior`
   * (the door) and `startGiantSlide` (the roof, via the slide), the two
   * independent paths out of the building's own space. Kept as one method so
   * anything added to "the player has left the interior" can't be added to
   * one path and silently miss the other, the way this pair once did.
   */
  private exitToGarden(visitor: Visitor | null = this.occupancy.first): void {
    if (!visitor) return;
    visitor.inside = false;
    // Still drawn while the other child is in it, and on her floor only.
    this.interiorRoot.visible = this.occupancy.any;
    this.showOccupiedFloors();
  }

  /**
   * **A castle floor's open area**, for the put-down rule (`world/dismount.ts`):
   * where the lift lets her out — the only way between floors — and every disc
   * of `keepOutsFor`, the single owner of where a child must be able to stand
   * on that floor. World metres.
   */
  openArea(floor: CastleFloor): OpenAreaPoint[] {
    return [
      { x: floorX(floor, LIFT_STAND_X), z: floorZ(floor, LIFT_DOOR_Z) },
      ...keepOutsFor(floor.index).map((disc) => ({ x: floorX(floor, disc.x), z: floorZ(floor, disc.z) })),
    ];
  }

  /**
   * **She has been taken somewhere else, by something that is not the castle's
   * own door.** The castle stops being where she is: its interior hidden,
   * `inside` false, exactly as walking out would leave it. It does not teleport
   * her or touch the play bounds; the space she was taken to owns both. A no-op
   * if she was not in here. The checks move her between spaces this way
   * (`check:exits`' `releaseEverywhere`, `check:castle-floors`); nothing in the
   * game does.
   */
  releasePlayer(): void {
    const first = this.occupancy.first;
    if (first) this.release(first);
  }

  /** The same for a child who is not player one (`VisitorHost`): put beside player one, she is no longer in here. */
  releaseVisitor(player: Player): void {
    const visitor = this.occupancy.of(player);
    if (visitor) this.release(visitor);
  }

  private release(visitor: Visitor): void {
    if (this.grownUpWith === visitor) this.grownUpWith = null;
    // Her place at the banquet is free again, and her dish cleared.
    this.banquetSeats[visitor.index] = null;
    this.feastDishes[visitor.index]?.removeFromParent();
    this.feastDishes[visitor.index] = null;
    if (!visitor.inside) return;
    this.exitToGarden(visitor);
  }

  // ----------------------------------------------------- which floor shows

  /**
   * Keeps `floor`, the interior lighting and the grown-up in step with where
   * she actually is.
   *
   * This was `updateCutaway`, and it drove `FloorFader` and
   * `Shops.setVisibleDeck` — "draw the floors below her, fade the ones above,
   * and only stock the shelves on her own deck". None of that has anything to
   * work on now: {@link showOnly} switches exactly one floor on at the moment
   * she arrives, so there is no stack to fade and no other floor's shelves to
   * skip. What is left is the two things that were never about the cutaway.
   */
  private updateVisibleFloor(player: Player): void {
    // Every other child's floor, and whether any of them is under a ceiling.
    const visitors = this.occupancy.all;
    let othersRoofed = false;
    let othersOnRoof = false;
    for (let i = 1; i < visitors.length; i += 1) {
      const visitor = visitors[i]!;
      const floor = visitor.inside ? castleFloorAt(visitor.player.position.x, visitor.player.position.z) : null;
      this.floors[i] = floor;
      if (floor?.roofed) othersRoofed = true;
      else if (floor) othersOnRoof = true;
    }
    // He comes with one child at a time: with two playing, one who has left the roof without riding has let him go.
    const asked = this.grownUpWith;
    if (asked && visitors.length > 1 && this.ride?.rider !== asked && this.slideFor !== asked && !(asked.inside && castleFloorAt(asked.player.position.x, asked.player.position.z)?.index === CASTLE_ROOF.index)) {
      this.grownUpWith = null;
    }
    if (!this.inside && !this.ride) {
      this.floors[0] = null;
      this.roofLive = othersOnRoof;
      this.interiorLighting.setActive(othersRoofed);
      this.grownUp.root.visible = othersOnRoof;
      return;
    }

    this.floors[0] = castleFloorAt(player.position.x, player.position.z);
    this.roofLive = othersOnRoof || this.floors[0]?.index === CASTLE_ROOF.index;
    // The castle's own lights are on while any child is under one of its ceilings.
    this.interiorLighting.setActive(this.playerInRoofedInterior || othersRoofed);

    // The grown-up belongs to the roof garden. He has to stay visible during
    // most rides, when the player is nowhere near a floor. The ginormous slide
    // is the exception: that's the one ride he can be *absent* from, riding
    // only when invited (see `startGiantSlide`), and by then the player isn't
    // in the castle at all so `floor` is a stale reading of outdoor
    // coordinates — not a real "nowhere near a floor" signal worth falling
    // back on.
    this.grownUp.root.visible =
      this.ride !== null && this.ride.giant
        ? // Riding with her, or waiting on the roof where a child who is not riding can see him.
          this.grownUpComing || this.roofLive
        : this.ride !== null || this.floor === null || !this.floor.roofed || othersOnRoof;
  }

  // ------------------------------------------------------------------ rides

  /**
   * The one ride you board by arriving: the ginormous slide, on the roof
   * garden.
   *
   * On the platform at the top of the slide's steps, and by its height: the
   * roof under the platform is somewhere she walks.
   */
  private checkRideTriggers(visitor: Visitor): void {
    // One child at a time: another on the platform waits, and goes when it is free.
    if (!visitor.inside || this.slideFor) return;
    if (this.onSlidePlatform(visitor)) this.startGiantSlide(visitor);
  }

  /** Is she on the platform at the top of the slide's steps? */
  private onSlidePlatform({ inside, player: { position } }: Visitor): boolean {
    const floor = inside ? castleFloorAt(position.x, position.z) : null;
    if (floor?.index !== CASTLE_ROOF.index) return false;
    return onStepsPlatform(ROOF_SLIDE_STEPS, position.x - floor.originX, position.z - floor.originZ, position.y - BUILDING_BASE_Y);
  }

  /**
   * The ginormous slide, the one ride that crosses between the two spaces.
   *
   * You step onto it on the roof terrace inside; you land in the ball pit on the
   * grass outside. Rather than try to make a spline span six hundred metres of
   * nothing, the launch *is* the transition: the iris closes on the roof, the
   * world becomes the garden, and it opens again with the chute already carrying
   * you out over the park. From a child's seat it is one continuous whoosh.
   */
  private startGiantSlide(visitor: Visitor): void {
    const { player } = visitor;
    this.slideFor = visitor;
    visitor.spaces.changeTo(() => {
      this.exitToGarden(visitor);

      // The grown-up rides in the garden, so they have to be in the garden —
      // but only if they were actually invited. Reparenting unconditionally
      // here left an uninvited grown-up hanging in the sky beside the tower
      // for the whole descent, since `updateCutaway` used to show him
      // whenever any ride ran, invited or not.
      if (this.grownUpComing) {
        this.parkRoot.add(this.grownUp.root);
        // Off the roof, so not in anybody's way there: and never a solid in the chute ahead of her.
        if (this.grownUpSolid) this.physics.removeSolid(this.grownUpSolid);
        this.grownUpSolid = null;
      }

      // The chute is in world coordinates now, so there is nothing to add back.
      this.ginormousSlide.pointAt(0, this.point);
      // **Not for composing her turn** — the ride hands that over whole, as a
      // quaternion (`Player.setRideFrame`), and no euler order touches it. This
      // is for the readers that take `group.rotation.y` as the way she faces
      // (`HeldBalloon`, the parade, the park map): three.js decomposes the
      // quaternion in this order when they read, and only `YXZ` hands back the
      // chute's heading as `.y` — `XYZ` folds any heading past 90° back into
      // ±90° once she is pitched. Put back in `finishRide`.
      player.group.rotation.order = 'YXZ';
      this.startRide(this.ginormousSlide, true, visitor);
      // At the top of the chute, **once the ride has her**: a placement onto a
      // ride is the ride's own pose, never a put-down (`Player.teleportTo`), and
      // the top of a slide is no floor to be put down on.
      player.setRidePose(this.point.x, this.point.y + RIDER_LIFT, this.point.z, player.facing);
      // **On her back, feet first** (Jim, 6 August 2026) — the way a child
      // actually goes down a slide, and the way the grown-up in front of her
      // has ridden all along. The ride chooses the posture; `Player` owns what
      // it looks like, because it rewrites the pose every frame.
      //
      // **After `startRide`, not before.** `startRide` calls `beginRide`, which
      // resets the posture to `'seated'` so one ride cannot inherit another's —
      // so setting it first is silently undone. Caught by `check:slide-rider`,
      // which is the whole reason that check asserts her *body* rather than
      // that a ride is running.
      player.ridePosture = 'reclined';
      // **Lying on the slide, measured off her.** Her underside — the lowest
      // vertex of her posed body, hat, hair, backpack and all, per stretch of
      // her length — is taken once, here, because nothing about her shape
      // changes mid-descent; after the posture, because that is the shape
      // asked about. `advanceRide` lifts those points clear of the chute.
      this.riderUnderside = player.restingUnderside(troughFloorAt, REST_BIN);
      this.riderSpan = Math.max(0, ...this.riderUnderside.map((point) => -point.along));
      // **Laid in the chute and her body made now, as she boards**, and her
      // companion seated behind her: this runs behind the iris, after the
      // frame's `advanceRide`, so left to the next one her first ridden frame
      // drew her at the chute's lip and her companion still standing on the
      // roof, and the frame after jumped them both down to where they ride
      // (`check:pet-slide`: 4.33 m in one frame). From rest: she shoves off.
      this.slideBody.leave();
      this.slideStill = 0;
      this.slideResting = 0;
      const ride = this.ride;
      if (ride) {
        this.boardGiantSlide(ride, player);
        this.paradeOf(visitor)?.ridePetsDownSlide(this.petSeat);
      }
      this.rideView?.board();
      // Back to before the cut, so this ride opens on its plan's first shot
      // rather than inheriting whichever one the last ride ended on.
      this.slideShots.reset();
      this.liveRideCamera = null;
      // **After the reset**, because `Game` answers this by asking
      // {@link rideCameraNow}, and a stale live shot would hand it the camera
      // the previous descent finished on.
      if (ride) this.showRide(ride, true);
    });
  }

  /**
   * **Her picture goes to the slide's camera, or back to her own.** With one
   * player it is `Game`'s to do, as ever ({@link onRideChange}). With two it
   * is her own part of the screen that the ride's camera claims
   * (`ActorScreen.claimCamera`), so the other child's picture is left alone
   * and she plays on. Which of the two a ride is, is settled as it starts.
   */
  private showRide(ride: ActiveRide, riding: boolean, inTheBalls?: boolean): void {
    const actor = this.actorOf(ride.rider);
    if (riding) ride.screen = this.players?.shared ? (actor?.screen ?? null) : null;
    // The mouse is player one's: it looks round her ride and never another child's.
    if (riding && this.rideView) this.rideView.mouse = (actor?.index ?? 0) === 0;
    const { screen } = ride;
    if (!screen) {
      this.onRideChange?.(riding, inTheBalls);
      return;
    }
    ride.letGo?.();
    ride.letGo = null;
    const camera = riding ? this.rideCameraNow : null;
    if (camera) {
      this.fitRideCamerasTo(screen);
      ride.claim = { camera, vehicle: this.ginormousSlide };
      ride.letGo = screen.claimCamera(ride.claim);
    } else {
      // Her own camera again, on her where she got up.
      actor?.camera?.snapToPlayer(ride.rider.player.position);
      this.rideView?.resize(this.wholeWidth, this.wholeHeight);
      this.slideShots.resize(this.wholeWidth, this.wholeHeight);
      this.fittedWidth = this.fittedHeight = 0;
    }
  }

  /** A cut between the ride's cameras, mid-ride: `Game`'s with one player, her own claim swapped with two. */
  private cutRideTo(ride: ActiveRide, camera: PerspectiveCamera): void {
    const { screen } = ride;
    if (!screen) {
      this.onRideCameraCut?.(camera);
      return;
    }
    // The same claim through the next camera: a photo she is taking from the slide stands over it, and goes on doing so.
    if (ride.claim) ride.claim.camera = camera;
  }

  /** The window's size, as `Game` last gave it ({@link resizeRideCameras}). */
  private wholeWidth = 1;
  private wholeHeight = 1;
  /** Her half's size the ride's cameras were last fitted to, with two players. */
  private fittedWidth = 0;
  private fittedHeight = 0;

  /** The ride's cameras fitted to her own part of the screen: a half is not the window's shape. Nothing to do while it has not changed. */
  private fitRideCamerasTo(screen: ActorScreen): void {
    const pane = screen.overlay();
    const width = pane.clientWidth;
    const height = pane.clientHeight;
    if (!(width > 0 && height > 0) || (width === this.fittedWidth && height === this.fittedHeight)) return;
    this.fittedWidth = width;
    this.fittedHeight = height;
    this.rideView?.resize(width, height);
    this.slideShots.resize(width, height);
  }

  private startRide(slide: SlideRide, giant: boolean, visitor: Visitor): void {
    const { player } = visitor;
    visitor.controls.cancelWalk();
    this.ride = { slide, giant, rider: visitor, screen: null, letGo: null, claim: null, distance: 0, behind: 0 };
    // **Both chase counters describe THIS descent, so this descent starts them
    // at zero.** Their docs said "this descent" while the fields were
    // cumulative for the `Building`'s whole lifetime, so a second ride in one
    // session reported the first ride's frames added to its own — a comment
    // asserting something the code did not do, which is the fault this repo
    // files most often. `check:pet-slide` rides once and so never saw it; a
    // child who goes down the slide twice would have.
    this.chaseGaveUp = 0;
    this.chaseCompanions = 0;
    // A fresh descent opens on the solve's own answer, not eased in from where
    // the last one ended.
    this.chaseBack = Number.NaN;
    this.chaseHigh = Number.NaN;
    this.chaseBackEasing = Number.NaN;
    this.chaseHighEasing = Number.NaN;
    this.chaseBackVelocity = 0;
    this.chaseHighVelocity = 0;
    this.chaseEyeFrames = 0;
    this.chaseEyeVelocity.set(0, 0, 0);
    this.chaseEyeWorstHold = 0;
    this.lensAnchor = Number.NaN;
    this.lensAnchorEasing = Number.NaN;
    this.lensAnchorVelocity = 0;
    // The near bound's counters describe this descent too (#518), and they live
    // on the solver's module rather than here because the solver is where the
    // rejection happens. Same reasoning as the two above: a counter whose doc
    // says "this descent" must be zeroed by the descent starting.
    resetChaseCeilingCounters();
    player.beginRide(this.slideHolder);
  }

  /**
   * Whoever is on a slide is held by this — and let go by being at the bottom
   * now: {@link finishRide}, the same landing every descent ends on, with its
   * splash, its companions and its camera, just sooner.
   */
  private readonly slideHolder: RideHolder = (() => {
    return {
      holding: 'a slide',
      letGo: () => {
        const ride = this.ride;
        if (ride) this.finishRide(ride, ride.rider.player);
      },
      // Down any slide her companion rides the chute behind her, carried by
      // the ride itself (`ridePetsDownSlide`, #468) — the ginormous one and
      // the little ones alike (Jim, 19 Oct 2026: *"one rides on the seat
      // alongside the player"*: on a slide, the chute behind her is the seat).
      companion: 'carried by the ride',
    };
  })();

  /**
   * **Lays her in the ginormous slide `t` of the way down, as she is drawn**:
   * along the chord from her feet back to her head (`SlideRide.lyingFrameAt`),
   * lifted clear of the trough by exactly enough for the lowest of her
   * (`SlideRide.restLift`). Her body on the slide is made from her laid here,
   * on the ride's first frame; after that the physics places her.
   */
  /**
   * **Laid in the chute just past its top, the way she is drawn**, and her
   * body made from her drawn self there: legs, middle and head, joined at
   * the hips and neck. From here the physics has her.
   */
  private boardGiantSlide(ride: ActiveRide, player: Player): void {
    const start = (this.riderSpan + SLIDE_BOARD_AT) / ride.slide.length;
    this.layInChute(ride, player, start);
    const model = player.model;
    this.slideBody.board(start, 0, {
      group: player.group,
      root: model.root,
      head: model.head,
      leftLeg: model.leftLeg,
      rightLeg: model.rightLeg,
    });
    this.slideBody.follow();
    ride.distance = ride.behind = this.slideBody.t * ride.slide.length;
  }

  private layInChute(ride: ActiveRide, player: Player, t: number): void {
    const frame = ride.slide.lyingFrameAt(t, this.riderSpan, this.rideFrame);
    ride.slide.pointAt(t, this.point);
    ride.slide.tangentAt(t, this.tangent);
    this.ridePointToWorld(ride, this.point, this.riderPoint);
    this.riderPoint.addScaledVector(
      frame.up,
      ride.slide.restLift(frame, t, this.riderUnderside, TROUGH_REST_MARGIN),
    );
    player.setRideFrame(this.riderPoint, frame.orientation(this.rideTurn), Math.atan2(this.tangent.x, this.tangent.z));
    player.group.updateMatrixWorld(true);
  }

  private advanceRide(dt: number, player: Player): void {
    const ride = this.ride;
    if (!ride) return;
    if (ride.screen) this.fitRideCamerasTo(ride.screen);

    // **Down the ginormous slide she goes as fast as she slides**: where the
    // physics step left her body (`SlideBody`). The little helter-skelter is
    // still a fixed-speed ride.
    if (ride.giant) {
      const body = this.slideBody;
      if (!body.sliding) this.boardGiantSlide(ride, player);
      body.follow();
      ride.distance = body.t * ride.slide.length;
      ride.behind = Math.min(ride.distance, ride.behind + PETS_KEEP_UP * body.speed * dt);
      this.slideStill = body.speed < SLIDE_STILL_SPEED ? this.slideStill + dt : 0;
      if (body.out) {
        // **Out of the mouth, she flies on into the balls as the body she
        // slid down as**, and it is her body hitting them that throws them
        // (Jim, 11 December 2026). The ride hands her back once she has
        // slowed to a wade, the last trackside camera still on her.
        this.slideFlight += dt;
        this.slideResting = body.speed < SLIDE_LANDED_SPEED ? this.slideResting + dt : 0;
        if (this.slideResting >= SLIDE_AT_REST_FOR || this.slideFlight > SLIDE_FLIGHT_PATIENCE) {
          this.finishRide(ride, player);
          return;
        }
      } else {
        this.slideFlight = 0;
        this.slideResting = 0;
        // If anything ever holds her in the chute or throws her out of it —
        // nothing should, and `slide-ride` and the procgen invariant
        // `nothingStandsInTheSlide` are what say so on every park — she is not
        // left there: the ride ends where she is, and says so.
        const stuck = this.slideStill > SLIDE_GIVE_UP;
        const thrown = body.offLine > CHUTE_ENVELOPE.halfWidth + CHUTE_ENVELOPE.above;
        if (stuck || thrown) {
          console.warn(
            `the ginormous slide: she was ${stuck ? 'stuck' : 'thrown out'} ${(body.t * ride.slide.length).toFixed(1)} m down (${body.across.toFixed(2)} across, ${body.lift.toFixed(2)} up); ended the ride`,
          );
          this.finishRide(ride, player);
          return;
        }
      }
      // And what moves her over the coming step: the planet's pull, the air,
      // and — in the chute — her own push if she is slow.
      body.drive(dt);
    } else {
      ride.behind = ride.distance += SLIDE_SPEED * dt;
    }
    // The giant slide's `t` stops at its mouth while she flies on: the
    // cameras and the seat stay on the chute's last frame.
    const t = Math.min(1, ride.distance / ride.slide.length);

    if (t >= 1 && !ride.giant) {
      this.finishRide(ride, player);
      return;
    }

    ride.slide.pointAt(t, this.point);
    ride.slide.tangentAt(t, this.tangent);
    // The one owner for "where is this really?" — see `ridePointToWorld`. The
    // rider and the seat the camera hangs off now read the same answer, which
    // they did not before: the rider was 26.65 m off the chute for the whole
    // ride, and only the fact that she was hidden kept it out of sight.
    this.ridePointToWorld(ride, this.point, this.riderPoint);
    // **Pitched down the slope, not bolt upright.** `setRidePose`'s own
    // docstring warns about this: a ride that positions the player model
    // independently of any parent vehicle, and that drops, has to hand the
    // slope over explicitly or she stays vertical while the chute visibly falls
    // away under her. This ride has always failed that test and it never
    // showed, because until 5 August nobody could see her — the camera was
    // inside her head. Turning on the chase view is what made it visible, so
    // the fix belongs with it.
    if (ride.giant) {
      // **Where her body has slid to, bent as it bent**: her middle places all
      // of her, and her legs and head turn at the hips and neck as theirs did.
      this.slideBody.pose(this.riderPoint, this.riderTurn);
      player.setRideFrame(this.riderPoint, this.riderTurn, Math.atan2(this.tangent.x, this.tangent.z));
    } else {
      player.setRidePose(
        this.riderPoint.x,
        this.riderPoint.y + RIDER_LIFT,
        this.riderPoint.z,
        Math.atan2(this.tangent.x, this.tangent.z),
        0,
      );
    }

    // The seat the chase camera hangs off, following the same curve the rider
    // does, so what you see and where you are can never disagree.
    if (ride.giant) {
      // The same frame the rider is in, asked of the same owner rather than
      // rebuilt out of a yaw and a `slopeOf` — which is how the seat and the
      // rider came to be in different frames in the first place. The mount
      // leans with the chute so the camera rides *in the tube's own frame*:
      // left level (as it was for first person, where it did not matter) a
      // camera 4.1 m behind sits 1.4 m off the chute floor on a 20 degree
      // pitch, and the trough's uphill side wall swings through the lens.
      //
      // **Along the chord back to the lens, not the tangent at her feet** —
      // `SlideRide.lyingFrameAt`, as she is laid. The lens hangs 4.35 m behind
      // on a boom; turned by the tangent at the seat, every knot of the chute's
      // Catmull-Rom (continuous in direction, not in curvature) swung it by the
      // curvature's jump times that lever — 47-54 mm in one frame at the top
      // bend, on the canonical ride, once the solve's own flicker was gone. On
      // the chord, the lens runs along the chute itself behind her and moves as
      // smoothly as she does.
      const chord = Number.isNaN(this.chaseBack) ? CHASE_EYE.z : this.chaseBack;
      const frame = ride.slide.lyingFrameAt(t, chord, this.rideFrame);
      this.rideMount.position.copy(frame.position).addScaledVector(frame.up, RIDER_LIFT);
      // The lens's own anchor: the same lying frame, a little behind where she
      // is when she has just been knocked (see {@link LENS_ANCHOR_HALF_LIFE}).
      const anchorFrame = ride.slide.lyingFrameAt(
        Math.min(1, this.easeLensAnchor(ride.distance, dt) / ride.slide.length),
        chord,
        this.lensFrame,
      );
      this.lensMount.position.copy(anchorFrame.position).addScaledVector(anchorFrame.up, RIDER_LIFT);
      this.lensMount.quaternion.copy(anchorFrame.orientation(this.lensTurn));

      // **Solve where the lens goes, against the ride that was actually built**
      // (#514, #516). `CHASE_EYE` was a fixed offset picked for a rider with
      // nobody behind her; companions arrived in #468 and it never moved, so
      // the lens has been sitting INSIDE the line it films — the nearest pet
      // 34-45 degrees below its own axis against a 30 degree half-fov, on every
      // raster of every seed.
      // **`updateWorldMatrix(true, false)`, walking UP** (#803): `rideMount`
      // was moved and turned a few lines above, and `updateMatrixWorld` on the
      // child multiplies by the parent's matrix **as last computed** — by the
      // renderer, a frame ago, in the game; and in headless checks, which
      // render nothing, by whoever last happened to ask. `check:pet-slide`
      // only asks on chase frames, so through every trackside shot this basis
      // froze while the chute turned under it, and on the cut back the lens
      // jumped 7 m to 1.2 m from the puff on park 6 — a camera no player ever
      // saw, filling 54% of a raster. Taking this frame's mount, here, is the
      // same answer in both places.
      this.eyeMount.updateWorldMatrix(true, false);
      const basis = this.eyeMount.matrixWorld.elements;
      // `eyeMount` is yawed by PI, so its +Z is BEHIND the rider and its +Y is
      // up out of the trough. Read off the matrix rather than re-derived, so a
      // change to how the mount is turned cannot leave this behind.
      this.chaseUp.set(basis[4] ?? 0, basis[5] ?? 0, basis[6] ?? 0).normalize();
      this.chaseBehind.set(basis[8] ?? 0, basis[9] ?? 0, basis[10] ?? 0).normalize();
      let nearestPet: Vector3 | null = null;
      if (this.chaseCompanions > 0) {
        petSeatOnSlide(ride.slide, ride.behind, 0, this.chaseSeat);
        nearestPet = this.chasePet.set(this.chaseSeat.x, this.chaseSeat.y, this.chaseSeat.z);
        // The same point the solve's near bound will derive, kept so
        // `check:pet-slide` can measure it against the drawn animal (#518).
        // **Ask the parade where the animal actually is** (#518). It owns the
        // bodies and measures the drawn one; the ride only ever knew where it
        // offered a seat, which is an origin at the animal's feet.
        this.chaseBodyValid = this.petParade?.nearestRiderBody(this.chaseBody) ?? false;
      }
      const solved = solveChaseEye(
        this.rideMount.position,
        nearestPet,
        this.chaseBodyValid ? this.chaseBody : null,
        this.chaseBehind,
        this.chaseUp,
        // Vertical half-fov in radians, asked of the camera rather than
        // restated: `RideCamera` owns it and a copy would drift.
        (this.rideView!.camera.fov * Math.PI) / 360,
        // Aspect from the live camera too, for the same reason: the solve's
        // frame-share estimate is about the shot as it will actually be drawn,
        // and a portrait phone frames a companion very differently from a
        // landscape desktop.
        this.rideView!.camera.aspect,
        // The lens hangs off the eased anchor; she is framed from where she is.
        this.lensMount.position,
      );
      if (solved.gaveUp) this.chaseGaveUp += 1;
      // **Eased, not jumped.** The solve walks 0.1 m steps and takes the first
      // that frames her and the pets; where a companion sits on the edge of its
      // near bound the answer flicks between two neighbouring steps from one
      // frame to the next, and the lens went out and back 10 cm in a single
      // frame eight times down the canonical ride — the judder Jim felt. The
      // solve still decides where the lens belongs; this decides how it gets
      // there.
      if (Number.isNaN(this.chaseBack)) {
        this.chaseBack = this.chaseBackEasing = solved.back;
        this.chaseHigh = this.chaseHighEasing = solved.up;
      } else {
        this.chaseBackEasing = damp(this.chaseBackEasing, solved.back, CHASE_EASE_HALF_LIFE, dt);
        this.chaseHighEasing = damp(this.chaseHighEasing, solved.up, CHASE_EASE_HALF_LIFE, dt);
        const back = damp(this.chaseBack, this.chaseBackEasing, CHASE_EASE_HALF_LIFE, dt);
        const high = damp(this.chaseHigh, this.chaseHighEasing, CHASE_EASE_HALF_LIFE, dt);
        if (dt > 0) {
          // The velocity the easing asks for, and how far it may move from the
          // last one this frame: both axes together, so a diagonal change is
          // bounded as one vector, not two.
          const wantBack = (back - this.chaseBack) / dt;
          const wantHigh = (high - this.chaseHigh) / dt;
          const dvBack = wantBack - this.chaseBackVelocity;
          const dvHigh = wantHigh - this.chaseHighVelocity;
          const dv = Math.hypot(dvBack, dvHigh);
          const limit = CHASE_MAX_ACCELERATION * dt;
          const scale = dv > limit ? limit / dv : 1;
          this.chaseBackVelocity += dvBack * scale;
          this.chaseHighVelocity += dvHigh * scale;
          this.chaseBack += this.chaseBackVelocity * dt;
          this.chaseHigh += this.chaseHighVelocity * dt;
        }
      }
      // **Where the boom puts the lens, then where the lens may go** — capped
      // in the world, last (see {@link CHASE_EYE_MAX_ACCELERATION}), and the
      // boom hung at the answer in the mount's own axes. Uncapped, that is
      // exactly `(0, high, back)`.
      this.chaseEyeWant
        .copy(this.lensMount.position)
        .addScaledVector(this.chaseBehind, this.chaseBack)
        .addScaledVector(this.chaseUp, this.chaseHigh);
      // On screen is last frame's shot: the cut is decided after this, so the
      // frame that cuts *to* the chase is tracked exactly — a cut is a jump.
      this.holdChaseEye(dt, this.slideShots.liveShot?.kind === 'chase');
      this.chaseRight.set(basis[0] ?? 0, basis[1] ?? 0, basis[2] ?? 0).normalize();
      this.chaseEyeKick.subVectors(this.chaseEye, this.lensMount.position);
      this.eyeBoom.position.set(
        this.chaseEyeKick.dot(this.chaseRight),
        this.chaseEyeKick.dot(this.chaseUp),
        this.chaseEyeKick.dot(this.chaseBehind),
      );

      // **Aim by vectors, never by an angle in a guessed frame.** The lens's
      // unpitched forward is `-behind`; the wanted forward is the direction to
      // the solved aim point. Decomposing one against the other in the mount's
      // own up/forward plane gives the boom's pitch with no frame to get the
      // sign of wrong — which is the trap `RideCamera`'s header records two
      // agents falling into. `startPitch` is subtracted because the camera
      // carries it on top of whatever the boom does.
      this.chaseAim.copy(solved.aimAt).sub(this.chaseEye).normalize();
      const forward = -this.chaseAim.dot(this.chaseBehind);
      const rise = this.chaseAim.dot(this.chaseUp);
      this.eyeBoom.rotation.x = Math.atan2(rise, forward) - CHASE_START_PITCH;

      // **The chase camera keeps running while a trackside shot is live.** It is
      // the ride's own view and it has damping and idle sway with state in them;
      // freezing it for two seconds and cutting back would hand over a view that
      // had stopped following the chute.
      this.rideView?.update(dt, this.elapsed);
      this.levelTheChaseLens();
      this.cutTheSlideShot(t, player);
    }

    // **And the pets come down behind her** (#468). Every frame, in line order,
    // from the same curve at the same instant — so a companion cannot be left
    // standing at the top, cannot lag on the ground under the chute, and cannot
    // arrive somewhere the ride is not. The seats come from
    // `slide/petRiders.ts`; the parade owns the animals, and this file never
    // touches one.
    // Down a little slide too: her companion comes down behind her on every chute.
    const riders = this.paradeOf(ride.rider)?.ridePetsDownSlide(this.petSeat) ?? 0;
    if (ride.giant) this.chaseCompanions = riders;

    if (ride.giant && this.grownUpComing) {
      // In front, and lying down. Clamped to the end of the chute so the
      // grown-up never runs off the far end while the child is still aboard.
      const lead = Math.min(ride.slide.length, ride.distance + GROWN_UP_LEAD) / ride.slide.length;
      // The same frame the child rides in, from the same owner. Before this he
      // was lifted along world `+Y` and reclined against the world horizon, so
      // on the steep middle of the chute he sank into the trough exactly as she
      // did — the identical defect, one body ahead.
      const frame = ride.slide.frameAt(lead, this.rideFrame);
      this.grownUp.root.position
        .copy(frame.position)
        .addScaledVector(frame.up, RIDER_LIFT);
      // Reclined about his own left-right axis *within* the chute's frame, so
      // "lying back" means lying back along the slide rather than against a
      // horizon the slide does not share.
      this.grownUp.root.quaternion
        .copy(frame.orientation(this.rideTurn))
        .multiply(this.grownUpRecline);
    }
  }

  /**
   * **Where along the chute the chase lens's anchor is this frame**, in metres,
   * following `distance` — hers — as {@link LENS_ANCHOR_HALF_LIFE} describes:
   * two easing stages, then the change of its speed capped at
   * {@link LENS_ANCHOR_MAX_ACCELERATION}. The first frame of a descent takes
   * `distance` outright.
   */
  private easeLensAnchor(distance: number, dt: number): number {
    if (Number.isNaN(this.lensAnchor)) {
      this.lensAnchor = this.lensAnchorEasing = distance;
      this.lensAnchorVelocity = 0;
      return distance;
    }
    if (dt <= 0) return this.lensAnchor;
    this.lensAnchorEasing = damp(this.lensAnchorEasing, distance, LENS_ANCHOR_HALF_LIFE, dt);
    const wanted = (damp(this.lensAnchor, this.lensAnchorEasing, LENS_ANCHOR_HALF_LIFE, dt) - this.lensAnchor) / dt;
    const limit = LENS_ANCHOR_MAX_ACCELERATION * dt;
    this.lensAnchorVelocity += Math.max(-limit, Math.min(limit, wanted - this.lensAnchorVelocity));
    this.lensAnchor += this.lensAnchorVelocity * dt;
    return this.lensAnchor;
  }

  /**
   * **The chase lens, upright** (Jim, 14 December 2026, via the coordinator:
   * the slide's cameras pan left and right and tilt up and down only, like a
   * gimbal, with the world's up always up). It hangs off the chute's own
   * frame (`lensMount` → `eyeMount` → `eyeBoom`), so it banked with every
   * turn of the chute. Re-aimed here from where it is, along where it looks,
   * about the park's up at the lens (`upFor`): the same pan and the same
   * tilt, and no roll. `Object3D.lookAt` takes `up` in the world and allows
   * for the mounts' turn. `RideCamera.update` sets the lens's turn afresh
   * every frame, so this is undone and redone each frame, never compounded.
   */
  /**
   * **Move the chase lens towards where the boom puts it, never faster than
   * {@link CHASE_EYE_MAX_ACCELERATION} lets its velocity change** — into
   * `chaseEye`. The first frame of a descent takes the boom's answer outright,
   * the second takes its velocity from the first two; from the third, while the
   * chase is `onScreen`, the velocity that would land on the boom's answer is
   * asked for and the change towards it capped as one vector. Off screen it
   * tracks the boom exactly, keeping its velocity. A paused frame (`dt` 0)
   * holds still.
   */
  private holdChaseEye(dt: number, onScreen: boolean): void {
    const want = this.chaseEyeWant;
    const held = this.chaseEyeHeld;
    if (this.chaseEyeFrames === 0) {
      held.copy(want);
      this.chaseEyeVelocity.set(0, 0, 0);
      this.chaseEyeFrames = 1;
    } else if (dt > 0 && (this.chaseEyeFrames === 1 || !onScreen)) {
      this.chaseEyeVelocity.subVectors(want, held).divideScalar(dt);
      held.copy(want);
      this.chaseEyeFrames = 2;
    } else if (dt > 0) {
      const kick = this.chaseEyeKick.subVectors(want, held).divideScalar(dt).sub(this.chaseEyeVelocity);
      const limit = CHASE_EYE_MAX_ACCELERATION * dt;
      const size = kick.length();
      if (size > limit) kick.multiplyScalar(limit / size);
      this.chaseEyeVelocity.add(kick);
      held.addScaledVector(this.chaseEyeVelocity, dt);
      this.chaseEyeWorstHold = Math.max(this.chaseEyeWorstHold, held.distanceTo(want));
    }
    this.chaseEye.copy(held);
  }

  private levelTheChaseLens(): void {
    const camera = this.rideView?.camera;
    if (!camera) return;
    camera.updateWorldMatrix(true, false);
    camera.getWorldPosition(this.levelEye);
    camera.getWorldDirection(this.levelAt);
    upFor(this.levelEye.x, this.levelEye.y, this.levelEye.z, camera.up);
    camera.lookAt(this.levelAt.add(this.levelEye));
  }

  /**
   * Point the trackside camera at her, and **cut** if the beat has changed.
   *
   * The aim is taken from her model's own two ends — her feet and her head — so
   * nothing here restates how big she is. That matters more than it looks: her
   * origin is at her feet and she is *lying down*, so aiming at the origin would
   * frame her ankles with the rest of her trailing out of the top of the shot,
   * and any constant written here to fix that would be a second definition of a
   * child's length, kept in step with `CharacterModel` by hand. Character scale
   * is a thing this project changes.
   *
   * `updateMatrixWorld` first, because {@link Player.setRidePose} writes the
   * group's position and rotation and leaves the world matrices to the renderer.
   * Reading her head without this aims the camera at where she was last frame —
   * about 0.11 m at her speed down the slide, invisible in the game, but in a
   * headless check nothing renders at all and the aim would be at wherever she
   * stood before boarding. The same idiom as {@link rideSeatWorldPosition}:
   * measure the scene graph, having first made sure it is current.
   */
  private cutTheSlideShot(t: number, player: Player): void {
    player.group.updateMatrixWorld(true);
    player.model.head.getWorldPosition(this.riderHead);
    const shot = this.slideShots.update(t, player.position, this.riderHead);

    const camera = this.cameraForShot(shot);
    if (!camera || camera === this.liveRideCamera) return;
    this.liveRideCamera = camera;
    const ride = this.ride;
    if (ride) this.cutRideTo(ride, camera);
  }

  /**
   * Where the ginormous slide's **seat** is — the mount the chase camera hangs
   * off — in world space.
   *
   * Exposed for `npm run check:slide-rider`, which asserts that the seat and
   * the rider are in the same place. They were not: the rider was 26.65 m away
   * for the whole ride (see {@link ridePointToWorld}), and because the camera
   * followed the seat and her model was hidden, nothing on screen disagreed.
   * A check that recomputed either one would have missed it, so the check reads
   * the real mount out of the real scene graph.
   */
  rideSeatWorldPosition(target: Vector3): Vector3 {
    this.rideMount.updateMatrixWorld(true);
    return target.setFromMatrixPosition(this.rideMount.matrixWorld);
  }

  /**
   * **Where a point on a ride's curve actually is, in the world.**
   *
   * The one owner for a question two functions used to answer differently, and
   * the bug that hid behind the disagreement is worth stating in full because
   * it survived a first-person ride, a peer review and a procgen suite.
   *
   * `advanceRide` placed the **rider** at `pointAt(t) + (BUILDING_CENTRE_X,
   * BUILDING_BASE_Y, BUILDING_CENTRE_Z)`, while `rideMount` — the **seat the
   * camera hangs off** — copied `pointAt(t)` straight through. Only one of them
   * can have been right, and it was the mount: the chute is built from
   * `SLIDE_PLAN.points`, which are already world coordinates, and it is added to
   * `parkRoot`, whose world offset is measured at exactly (0, 0, 0). Confirmed
   * against the built park: the chute ends at (8.86, 1.09, −28.46), 2.00 m from
   * the ball pit's centre, and the arithmetic above put the rider at (−6.48,
   * 1.53, −50.25) — **26.65 m away, in mid-air, for the whole ride**.
   *
   * Nobody could see it. The camera was on the mount and therefore correct, and
   * the rider's model was hidden because the ride was first person, so the one
   * thing in the wrong place was the one thing not being drawn. `boardGiantSlide`
   * had it right all along (`pointAt(0)` with nothing added, and a comment saying
   * why), which is what made the two versions look like a considered difference
   * rather than a mistake.
   *
   * Jim found it the moment the camera turned round: *"in the chase cam it seems
   * the player is still not drawn"*. She was drawn. She was 26 m away.
   *
   * The helter-skelter genuinely does need an offset — it is authored around the
   * interior's origin and ridden there — so the frame is a property of the ride,
   * asked once, here.
   */
  private ridePointToWorld(ride: ActiveRide, point: Vector3, target: Vector3): Vector3 {
    if (ride.giant) return target.copy(point);
    return target.set(
      point.x + INTERIOR_ORIGIN_X,
      point.y + BUILDING_BASE_Y,
      point.z + INTERIOR_ORIGIN_Z,
    );
  }

  private finishRide(ride: ActiveRide, player: Player): void {
    ride.slide.pointAt(1, this.point);
    ride.slide.tangentAt(1, this.tangent);

    // Same one owner as `advanceRide`, so where the ride *ends* and where it
    // was a frame earlier cannot be in different coordinate frames.
    const worldPosition = this.ridePointToWorld(ride, this.point, new Vector3());
    if (ride.giant) {
      // **Where her body came to rest in the balls**, if it flew out of the
      // mouth: she gets up there, facing the way she lies. The balls it hit
      // on the way in are its own doing (`BallPit`); nothing here throws them.
      const landed = this.slideBody.out;
      const at = new Vector3();
      if (landed) this.slideBody.position(at);
      // As she lies, before her parts are put back: she gets up from this.
      const lying = landed ? player.lyingPose() : null;
      this.slideBody.leave();
      // Back to the default order (see `startGiantSlide`), and level: she
      // stands up.
      player.group.rotation.order = 'XYZ';
      player.group.rotation.x = 0;
      // Where she is stood up, however the ride ended: one put-down below for
      // both, so whichever ending a ride takes, it is the same line that
      // places her (`check:exits` asks that every placement is driven).
      let put: RideExit;
      if (landed) {
        // The pit's floor under her, past the chute she came out of; her
        // put-down (`Player.endRide`) stands her clear of everything solid.
        // At rest, and stood there: she gets up from where she lies
        // (`Player.getUpFrom`), facing the way her feet point. Not the way she
        // was last going: the balls stop her with a little bounce back, and
        // she spun right round to face the slide as she sat up.
        const ahead = new Vector3(0, 0, 1).applyQuaternion(lying ? lying.turn : player.group.quaternion);
        const floorY = this.groundNear(at.x, at.z, at.y, this.slideSolid);
        const heading = Math.atan2(ahead.x, ahead.z);
        put = { x: at.x, y: floorY, z: at.z, facing: heading };
      } else {
        // **Ended in the chute** (let go, or the stuck / thrown-out guard
        // above): she is put into the balls past the mouth — see
        // `slide/landing.ts` for why there, along the heading she was
        // travelling, and not beside the chute. The exit node is untouched
        // and still what `check:park` proves she can walk away from.
        const spot = slideLandingSpot(worldPosition.x, worldPosition.z, this.tangent.x, this.tangent.z, {
          x: BALL_PIT_X,
          z: BALL_PIT_Z,
          radius: BALL_PIT_RADIUS,
        });
        // The scooped pit floor, from the same sampler her own feet use all
        // the rest of the time — not `terrainHeight`, which is a pure function
        // of the hills and does not know the pit has been dug out of them.
        const ballsY = this.groundNear(spot.x, spot.z, worldPosition.y, this.slideSolid);
        // Handed back still moving; gravity closes the {@link LANDING_DROP}.
        put = {
          x: spot.x,
          y: ballsY + LANDING_DROP,
          z: spot.z,
          facing: Math.atan2(this.tangent.x, this.tangent.z),
          velocity: { x: this.tangent.x * 1.4, y: -0.6, z: this.tangent.z * 1.4 },
        };
      }
      player.endRide(put);
      if (lying) player.getUpFrom(lying);
      // **The companions get off too** (#468) — from wherever on the chute each
      // had got to, back onto the ordinary follow spring, which carries them
      // down to her in the balls with no jump and nothing to catch up. Called
      // unconditionally: `callPetsOffSlide` is a no-op for anybody who never
      // boarded, so a ride taken with an empty backpack costs one call.
      this.paradeOf(ride.rider)?.callPetsOffSlide();
      if (this.grownUpWith === ride.rider) this.grownUpWith = null;
      // Back up onto the roof, to wait for the next one.
      // All three, not `.x` alone: he was turned by a quaternion down the chute,
      // and zeroing one euler component of it leaves the other two as whatever
      // three.js decomposed — a lean he would keep standing on the roof.
      this.grownUp.root.rotation.set(0, 0, 0);
      this.placeGrownUp();
      ride.rider.spaces.holdOff();
      this.slideShots.reset();
      this.liveRideCamera = null;
      this.showRide(ride, false, landed);
    } else {
      player.endRide({
        x: worldPosition.x,
        y: worldPosition.y,
        z: worldPosition.z,
        facing: Math.atan2(this.tangent.x, this.tangent.z),
        velocity: { x: this.tangent.x * 3.5, y: 1.2, z: this.tangent.z * 3.5 },
      });
    }
    this.ride = null;
    this.slideFor = null;
  }

    /**
   * Inside the room, not near it. GAME_DESIGN.md, 27 July 2026: *"you do not use
   * the toilet from the doorway"* — a radius round the stand spot reached back
   * out into the corridor, which is precisely what the family objected to. The
   * rectangle is the room, so this only lands once she is in.
   *
   * `TOILET_STAND` is a spot *inside* `TOILET_ROOM`, so a chip pressed from the
   * corridor walks her in and then passes this; pressing it while standing in
   * the doorway does not.
   */
  useToilets(by?: Actor): void {
    const visitor = this.visitorFor(by);
    if (!visitor || !visitor.inside || this.slideFor === visitor || visitor.spaces.isChanging) return;
    const { player } = visitor;
    if (player.riding) return;
    const floor = castleFloorAt(player.position.x, player.position.z);
    if (floor?.index !== TOILET_DECK) return;
    const localX = player.position.x - floor.originX;
    const localZ = player.position.z - floor.originZ;
    if (!regionContains(TOILET_ROOM, localX, localZ)) return;
    this.toilets.use();
  }

  /** "Come with me!" / "never mind" — the grown-up follows, or stops. */
  askGrownUp(by?: Actor): void {
    const visitor = this.visitorFor(by);
    if (!visitor || !visitor.inside || this.ride || visitor.spaces.isChanging || visitor.player.riding) return;
    // One child at a time: he has said yes to the other one.
    if (this.grownUpWith === visitor) this.grownUpWith = null;
    else if (this.grownUpWith === null) this.grownUpWith = visitor;
  }

  /** He has said yes to another child than the one asking: her chip says so and does nothing. */
  private grownUpIsWithAnother(by?: Actor): boolean {
    return this.grownUpWith !== null && this.grownUpWith !== this.visitorFor(by);
  }

  /**
   * Is a child in the toilet room right now?
   *
   * Asked fresh every frame and answered only from her current position — no
   * flag set on the way in and cleared on the way out, because a flag is
   * something a reload or an unexpected exit can leave stuck, and the one
   * thing the privacy roof must never do is shut her in. See `Toilets`.
   *
   * `castleFloorAt` returns `null` out in the park, so the world-space test and the
   * floor-local one can never be confused for each other.
   */
  private toiletOccupied(): boolean {
    // Whichever child: the roof leads anyone in, and shuts nobody in.
    const visitors = this.occupancy.all;
    for (let i = 0; i < visitors.length; i += 1) {
      const { x, z } = visitors[i]!.player.position;
      const floor = castleFloorAt(x, z);
      if (floor?.index === TOILET_DECK && this.toilets.occupies(x - floor.originX, z - floor.originZ)) return true;
    }
    return false;
  }

  /**
   * **He stands on the roof garden**: in that floor's own group, on its
   * paving, at the spot its planting is kept clear of (`dressing.ts`), as the
   * trampoline is. He used to be put in `interiorRoot` at the old stacked
   * roof's height, which since the floors became separate spaces is in the
   * air over the mall, 600 m from the roof: nobody could reach him or see him
   * (1 Jan 2027). His zone asks the same place (`interactZones.ts`).
   */
  private placeGrownUp(): void {
    (this.shell.floorGroups[CASTLE_ROOF.index] ?? this.interiorRoot).add(this.grownUp.root);
    this.grownUp.root.position.set(GROWN_UP_X, 0, GROWN_UP_Z);
    this.grownUp.root.rotation.y = Math.PI * 0.75;
    // Somebody a child can walk up to is solid, as he is drawn: while he stands here, and not while he rides.
    this.grownUpSolid ??= this.physics.solid(this.grownUp.root, 'hull', 'the grown-up on the roof garden');
  }

  // -------------------------------------------------------------- machinery

  private handleTrampoline(visitor: Visitor): void {
    const { player, index } = visitor;
    const onPad =
      this.trampoline.covers(player.position.x, player.position.z) &&
      Math.abs(player.position.y - this.trampoline.surfaceY) < 0.4;

    if (onPad && (!this.wasOnPad[index] || (this.wasAirborne[index] && !player.isAirborne))) {
      player.launch(this.trampoline.bounce());
    }

    this.wasOnPad[index] = onPad;
    this.wasAirborne[index] = player.isAirborne;
  }


}

// ---------------------------------------------------------------- geometry

/**
 * The ginormous slide, built from its solved plan.
 *
 * This used to be twelve hand-authored absolute world coordinates, and #118 is
 * what that cost: the castle's position is per-seed and those numbers were not,
 * so eight of the twelve ended up inside the tower's own footprint — including
 * the last one, which landed behind a solid wall segment and sealed a
 * six-year-old inside with no way out.
 *
 * Now the shape comes from `slide/plan.ts`, solved from the park layout at
 * module load. The only thing left here is the shift from world space into the
 * facade's, which the garden group's own offset then cancels exactly.
 */
function buildGinormousSlide(): SlideRide {
  // Straight through in world space: the chute hangs at park level, whose group
  // is the identity, so the plan's own coordinates are the ones to build with.
  // Everything that travels along it — the seat, the grown-up, the teleport —
  // reads `pointAt` and therefore reads world space too.
  const points = SLIDE_PLAN.points.map((p) => new Vector3(p.x, p.y, p.z));

  return ginormousSlideRide(points);
}

/**
 * **The back of the facade's lobby — the castle's one solid nobody draws.**
 *
 * The facade's front door opens on a metre and a half of lobby and then the
 * walled, roofed courtyard, which is scenery: cross the door's band and the
 * game takes her somewhere else entirely. But the door does not always take
 * her — while the interior is still being fetched (`refuseDoor`), or just after
 * the slide, while the door holds off (`SpaceManager.holdOff`) — and then
 * nothing drawn stops her walking on into a courtyard roofed over from the
 * camera, where she cannot be seen. This wall stops her where the old engine's
 * lobby wall always did, {@link LOBBY_DEPTH} in, across the doorway's width, from the
 * courtyard floor to the underside of the roof deck — in the castle's own
 * leaning frame, so it stands as the facade does. Named `(not drawn)` so the
 * physics census can tell it from a drawing.
 */
function addLobbyBackWall(physics: Physics): void {
  const halfY = (CASTLE_WALL_HEIGHT - BUILDING_SLAB) / 2;
  const add = (x: number, z: number, halfX: number, halfZ: number, what: string): void => {
    const local = new Vector3(x, halfY, z);
    const centre = castleToWorld(local, new Vector3());
    // On the local up where it stands: the castle is bent onto the planet.
    const q = castleQuaternionAt(local, new Quaternion());
    physics.addStatic(
      physics.R.ColliderDesc.cuboid(halfX, halfY, halfZ)
        .setTranslation(centre.x, centre.y, centre.z)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
      what,
      { warped: true },
    );
  };
  add(
    (ENTRANCE_MIN_X + ENTRANCE_MAX_X) / 2,
    BUILDING_HALF_Z - LOBBY_DEPTH,
    (ENTRANCE_MAX_X - ENTRANCE_MIN_X) / 2 + LOBBY_WALL_HALF,
    LOBBY_WALL_HALF,
    'castle lobby back wall (not drawn)',
  );
  // **And its two sides, from the facade back to that wall.** The facade is a
  // drawn mesh with no thickness, so the lobby behind the door was open along
  // the whole facade: a child who came in at the door's edge turned along the
  // back of the facade and walked round the back wall's end into the
  // courtyard — her own body, walked by `scripts/realPlayer.mts`, did it from
  // the west edge (17 Dec 2026, seed 5), and the walk lattice, once it could
  // see a band narrower than a cell, routed taps that way. Each side stands
  // just outside the doorway's own width, behind the drawn stone beside it,
  // so the doorway is exactly as wide as before.
  const sideHalfZ = (LOBBY_DEPTH + LOBBY_WALL_HALF) / 2;
  const sideZ = BUILDING_HALF_Z - sideHalfZ;
  add(ENTRANCE_MIN_X - LOBBY_WALL_HALF, sideZ, LOBBY_WALL_HALF, sideHalfZ, 'castle lobby side wall (not drawn)');
  add(ENTRANCE_MAX_X + LOBBY_WALL_HALF, sideZ, LOBBY_WALL_HALF, sideHalfZ, 'castle lobby side wall (not drawn)');
}

/** How far in from the facade the lobby's back wall stands, metres: where the old engine's lobby wall did. */
const LOBBY_DEPTH = 1.8;

/** Half the lobby wall's thickness, metres: the old engine's facade walls' 0.3 m. */
const LOBBY_WALL_HALF = 0.3;
