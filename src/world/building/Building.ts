import { GARDEN_PLAY_BOUNDARY } from '../boundary';
import { registerDoorFrameSolids, type PlacedDoorFrame } from '../../art/models/doorFrames';
import { castleFloorBounds } from './floorBounds';
import type { ManagedLabel } from '../../ui/LabelManager';
import { damp } from '../../core/mathUtils';
import { isDrawn } from '../../core/drawn';
import { CylinderGeometry, Group, Mesh, Object3D, Quaternion, Vector3, type PerspectiveCamera } from 'three';
import { BUILDING_FLOOR_COUNT, BUILDING_FLOOR_HEIGHT, BUILDING_HALF_X, BUILDING_HALF_Z, BUILDING_SLAB, INTERIOR_HALF_Z, INTERIOR_ORIGIN_X, INTERIOR_ORIGIN_Z, SLIDE_SPEED } from '../../core/constants';
import { BUILDING_CENTRE_X, BUILDING_CENTRE_Z } from './layout';
import { bandContains, distanceToBand, type PortalBand } from '../tapSpacing';
import { SpaceManager } from '../SpaceManager';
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
import { LANDING_DROP, slideLandingSpot } from '../slide/landing';
import { buildSlideSupports, type SlideLeg } from '../slide/supports';
import { decideBuilt } from '../prebuilt/built';
import { planSlideShots, SlideShotDirector, type SlideShot } from '../slide/cameras';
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
import type { CollisionWorld } from '../Collision';
import { standFrameInPlot, type AnchorPlots } from '../AnchorPlots';
import { INDOOR_FLY_CEILING, PARK_FLY_CEILING, type Player, type RestPoint, type RideHolder } from '../../entities/Player';
import type { OpenAreaPoint } from '../dismount';

import { BallPit } from './BallPit';
import { solveChaseEye, resetChaseCeilingCounters } from '../slide/chaseEye';
import { LiftRide, type LiftPanelSource } from './liftRide';
import { GrownUp } from './GrownUp';
import { InteriorLighting } from './InteriorLighting';
import { BuildingShell, ROOF_BATTLEMENT_TOP, ROOF_SLIDE_GAPS, ROOF_TURRET_TOP } from './Shell';
import { CASTLE_TURRET_FOOTPRINT_RADIUS } from './castleMasonry';
import { ROOF_EDGE_Z, ROOF_PARAPET_THICKNESS, roofTurretSpots } from './layout';
import { ShopUnits } from './ShopUnits';
import { Shops } from './shops/Shops';
import { CHUTE_ENVELOPE, SlideFrame, SlideRide, troughBankAt, troughFloorAt } from './SlideRide';
import { SlideBody, SLIDE_RIDER_RADIUS } from '../slide/SlideBody';
import { Toilets } from './Toilets';
import { Trampoline } from './Trampoline';
import { WalkSurfaces } from './surfaces';
import { buildingInteractZones } from './interactZones';
import {
  benchFootprints,
  dressDeck,
  PLANTER_RADIUS,
  PLANTER_TOP,
  keepOutsFor,
  planterRing,
} from './dressing';
import type { PetTableLink } from './greatHallBanquet';
import type { GreatHallSeat } from './castleFurniture';
import type { FeastProp } from '../../art/models/castleAssets';
import type { CastleInteriorContent } from './castleInterior';
import { CASTLE_INTERIOR } from '../interiors';
import type { WayOut } from '../wayOut';
import { SpeechBubble } from '../../ui/SpeechBubble';
import { WildPets } from './WildPets';
import { roofHabitat } from './roofWildlife';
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

/**
 * How near the front door she must be for the interior's chunk to be fetched
 * ahead of it, in metres from the door's own band (`castleEntranceBand`, the
 * one owner of where the door is) — the Reptile House's figure. Only fetched,
 * not built: walking up costs nothing, and the door then builds it behind its
 * iris without waiting on the network.
 */
const CASTLE_PREFETCH_RADIUS = 18;

/** What the door says when the interior could not be fetched (offline before it was ever cached). */
const DOOR_REFUSED_LINE = 'The knights are still laying the tables — try again in a moment!';

/** How high over the doorstep that line hangs, in metres — over her head. */
const DOOR_LINE_HEIGHT = 2.6;
import type { IsoCamera } from '../../core/IsoCamera';
import type { InteractZone } from '../interact';
import { softMaterial } from './parts';
import { LiftAlcove } from '../lift/LiftAlcove';
import { markMoving, markSolid, registerMarkedSolids } from './solidMarks';
import {
  BALL_PIT_RADIUS,
  LIFT_CAR_X,
  CASTLE_LIFT_ALCOVE,
  LIFT_DOOR_Z,
  BALL_PIT_X,
  BALL_PIT_Z,
  BUILDING_BASE_Y,
  CASTLE_FRAME,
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
  LIFT_DOOR_MAX_Z,
  LIFT_DOOR_MIN_Z,
  LIFT_OUT_YAW,
  LIFT_STAND_X,
  ROOF_PAVILION_HALF_X,
  ROOF_PAVILION_HALF_Z,
  ROOF_PAVILION_ROOF_HEIGHT,
  ROOF_PAVILION_ROOF_Y,
  ROOF_PAVILION_X,
  ROOF_PAVILION_Z,
  CASTLE_MERLON_HEIGHT,
  CASTLE_TOWERS,
  CASTLE_WALL_HEIGHT,
  castleTopY,
  TOWER_HEIGHT,
  TOWER_ROOF_HEIGHT,
  TOILET_DECK,
  TOILET_ROOM,
  TOP_DECK,
  facadeX,
  facadeZ,
  regionContains,
} from './layout';

const RIDER_LIFT = 0.06;

/**
 * How far clear of the trough's drawn floor the **lowest vertex** of a child
 * lying in the ginormous slide rests, in metres.
 *
 * This replaced `RECLINED_LIFT` (0.18 m on top of `RIDER_LIFT`), a constant set
 * for a backpack and never measured against the rest of her: on the canonical
 * ride a party hat's tip was 0.72 m through the trough and some vertex of her
 * was inside it on every one of 743 frames. The lift is now measured off her
 * own posed body at boarding (`Player.restingUnderside`), whatever she is
 * wearing, and lifted clear of the chute where each part of her actually is
 * (`SlideRide.restLift`) — so this is the only number left: two centimetres,
 * so she lies *on* the slide rather than hovering over it. `check:slide-rider`
 * measures every vertex of her against the bent chute and holds it at zero.
 */
const TROUGH_REST_MARGIN = 0.02;

/** Metres past the top of the ginormous slide's chute where she is laid in it to set off. */
const SLIDE_BOARD_AT = 0.3;
/** Slower than this, m/s, she is going nowhere on the slide. */
const SLIDE_STILL_SPEED = 0.2;
/**
 * Seconds going nowhere on the slide before the ride gives up and ends, into
 * the balls. She pushes herself along whenever she is slow, so only something
 * standing in the chute can hold her this long — and nothing should
 * (`nothingStandsInTheSlide`); this is so that if something ever does, she is
 * not left lying there.
 */
const SLIDE_GIVE_UP = 3;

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
 * **The most the chase lens's boom may accelerate, m/s²** — the easing's
 * guarantee, not its hope. Two easing stages smooth one 0.1 m flick of the
 * solve, but a bigger jump (several steps at once, when a companion crosses
 * its near bound) still kinked the lens: 11.0 mm/frame² on seed 5 restart 3
 * (#708), against `check:pet-slide`'s 10. Capped here, the boom's own second
 * difference is at most 21.6 m/s² x (1/60 s)² = 6 mm/frame² at 60 Hz on any
 * park, leaving the rest of the 10 for the rider's own path (3.5 mm worst).
 */
const CHASE_MAX_ACCELERATION = 21.6;

/**
 * How long a stretch of her body one underside point stands for, in metres.
 * A tenth of a metre of a 1.3 m child is thirteen or so points along her,
 * which is what `SlideRide.restLift` walks every frame.
 */
const REST_BIN = 0.1;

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

/**
 * How hard the balls are thrown when a rider lands in them.
 *
 * Multiplies `BallPit.splash`'s own `SPLASH_OUT_STRENGTH`/`SPLASH_UP_STRENGTH`,
 * so it stays one number describing "harder than walking in" rather than a
 * second set of physics constants beside the pit's. Was 1.15, fired from the
 * chute's mouth before she got there; she arrives at `GIANT_SLIDE_SPEED` and
 * this is the shot the ride exists for.
 */
const LANDING_SPLASH = 1.9;

/**
 * How long the landing watcher will wait for a touchdown before giving up.
 *
 * A dead-man's handle. `LANDING_DROP` is 0.85 m, which is about 0.4 s of fall,
 * so anything approaching this means the touchdown test never became true and
 * the scatter should fire once and stop rather than stay armed.
 */
const SPLASH_PATIENCE = 2;

interface ActiveRide {
  readonly slide: SlideRide;
  readonly giant: boolean;
  distance: number;
}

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
  /** A soft blink. */
  flash(): void;
  /** Put the camera exactly on the player, with no travelling. */
  snapCamera(): void;
  /** Open shop unit `unitId`'s purchase panel — `Shopping` owns it, not us. */
  openShop(unitId: string): void;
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
 * soft play boundary (`CollisionWorld.setPlayBounds`) and the camera, which is
 * snapped rather than followed across the join — both behind a closed iris, so
 * neither is ever seen doing it.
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
 * Two things make it work without a physics engine:
 *
 * - {@link WalkSurfaces} answers "how high is the ground here?" for the player,
 *   so decks, ramps and moving platforms are all just answers to that question.
 * - {@link FloorFader} fades away every floor above the one the player is on,
 *   which is what gives the Theme Park cutaway look indoors.
 */

/** Scratch for `checkDoorways`' frame-local height. */
const _doorLocal = new Vector3();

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

export class Building implements GameSystem {
  readonly name = 'building';
  readonly surfaces = new WalkSurfaces();
  readonly units: ShopUnits;
  /** The fitted-out shops: stock, shopkeepers, and where you stand to buy. */
  readonly shops: Shops;
  readonly ballPit = new BallPit();
  /** The wild pets roaming the roof garden (#406). */
  private readonly wildPets: WildPets;
  /** The clouds drifting past the roof garden's parapet (#455). */
  private readonly roofClouds: RoofClouds;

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

  /** Told when the ginormous slide is boarded and left, so `Game` can swap camera. */
  onRideChange: ((riding: boolean) => void) | null = null;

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

  /** Follows the chute: position and heading. */
  private readonly rideMount = new Group();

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
  /**
   * Half her width as she lies, off the same points: how far across the trough
   * her middle can lie before her side is in its wall.
   */
  private riderHalfWidth = 0;
  /**
   * **Her body on the ginormous slide, as the physics moves it**: the planet
   * pulls her down the chute, it rubs, the air slows her, she pushes herself
   * along when she is slow. The ride reads where she has got to.
   */
  private readonly slideBody: SlideBody;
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

  /** Scratch for the rider's head, which is what the trackside camera aims at. */
  private readonly riderHead = new Vector3();

  /**
   * A landing that has been set up but not yet hit the balls.
   *
   * Jim, 5 August 2026: *"when the player lands in it via chase cam we should
   * see the balls scatter"*. The scatter therefore has to happen on the frame
   * she **touches** them. Splashing at `finishRide` — which is what the code did
   * before, and from the chute's mouth rather than from where she lands — fires
   * it a few frames early and a couple of metres short, so the balls have
   * already finished moving by the time she arrives and it reads as the pit
   * twitching on its own rather than as her landing in it.
   *
   * `waited` is a dead-man's handle, not a timer: nothing here should ever take
   * {@link SPLASH_PATIENCE}, and if the touchdown is somehow never detected the
   * scatter should still happen once and then stop, rather than being armed
   * forever waiting for a frame that is not coming.
   */
  private pendingSplash: { x: number; z: number; waited: number } | null = null;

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
  private readonly chaseAim = new Vector3();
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
  readonly exitDoorFrame: PlacedDoorFrame;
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
   * House's door).
   */
  private doorRefused = false;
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
    petSeatOnSlide(ride.slide, ride.distance, slot, seat);
  };

  private player: Player | null = null;
  private ride: ActiveRide | null = null;
  /**
   * Which of the banquet's blank places she is sitting in, or `null`. Read by
   * `interactZones.ts` to decide whether a free place offers the invitation or
   * the food. The hotel's `seatedAt` is the same field.
   */
  private banquetSeat: number | null = null;
  /** What she chose to eat, on the table in front of her. See `eatAtFeast`. */
  private feastDish: Object3D | null = null;
  private grownUpComing = false;
  private wasOnPad = false;
  private wasAirborne = false;

  /** True while the player is in the building's own space. */
  private inside = false;
  /** The floor the player is on, or `null` when she is not in the castle. */
  private floor: CastleFloor | null = null;
  /**
   * The change-of-space dance — iris, teleport, camera snap, cooldown — which
   * this building shares with the hotel and no longer owns a copy of. See
   * `world/SpaceManager.ts`. Assigned in the constructor because it needs
   * `controls`, and its teardown hook needs `stairRide`.
   */
  private readonly spaces: SpaceManager;

  private readonly point = new Vector3();
  private readonly tangent = new Vector3();

  private readonly collision: CollisionWorld;
  private readonly controls: InteriorControls;

  constructor(
    collision: CollisionWorld,
    anchorPlots: AnchorPlots,
    controls: InteriorControls,
    /** Sizes the wild pets' "a wild X appears!" bubble on screen — the same
     *  reason `Hotel` takes one for its receptionist. */
    camera: IsoCamera,
  ) {
    this.collision = collision;
    this.controls = controls;
    this.camera = camera;
    // ---------------------------------------------------------- the interior
    this.interiorRoot.name = 'the-big-building-inside';
    this.interiorRoot.position.set(INTERIOR_ORIGIN_X, BUILDING_BASE_Y, INTERIOR_ORIGIN_Z);
    this.interiorRoot.add(this.shell.group);
    // Nobody is in there yet, and six hundred metres of nothing still costs a
    // frustum test per object.
    this.interiorRoot.visible = false;

    this.units = new ShopUnits(this.shell.floorGroups, collision);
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
    this.liftRide = new LiftRide({
      currentFloor: () => this.currentFloor(),
      travelTo: (floor, arrived) => this.travelTo(floor, arrived),
      cancelWalk: () => this.controls.cancelWalk(),
      player: () => this.player,
    });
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
        labels: CASTLE_FLOORS.map((floor) => ({ at: floor.index, text: floor.glyph })),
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

    addRideEntrances(this.shell.floorGroups);
    // Roundels, planters and benches, so sixty metres of floor plate reads as a
    // place rather than a car park. Must be before the fader claims materials.
    // The rest of each storey's dressing — fire, cloth, clutter, the banquet —
    // is drawn from the castle kit and comes with the interior's lazy chunk
    // (`furnishIfLoaded`, below).
    this.shell.floorGroups.forEach((floor, deck) => dressDeck(deck, floor));
    // The wild animals in the roof garden's long grass (#406). The burrows
    // they live in are `roofMeadow.ts`'s pure answer, the same one
    // `dressCastle` builds the mounds from when the interior is furnished, and
    // they are parented to
    // the roof's own floor group — which since #377/#380 is what puts them in
    // the roof's *space*, 600 m along +X from the mall, rather than what hid
    // them behind a cutaway. Their positions are floor-local and unchanged by
    // that: the offset belongs to the group.
    this.wildPets = new WildPets(roofHabitat(CASTLE_ROOF.index), camera);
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

    this.interiorRoot.add(this.grownUp.root);
    this.placeGrownUp();

    // The trampoline pad still rises and falls under her feet, so it is still a
    // moving platform. The lift is no longer one: there is no car.
    this.surfaces.addPlatform(this.trampoline);

    // **Every floor gets its own walls.** Collision is height-blind, which used
    // to mean one registration guarded all five storeys at once; now each floor
    // is somewhere else entirely, so each needs its own. That is the split
    // paying for itself — a wall on the mall can no longer be a wall in the
    // great hall.
    for (const floor of CASTLE_FLOORS) registerInteriorCollision(collision, floor);
    // The ground floor's doorway frame (`doorFrames.ts`), solid beside the walls.
    const exitFrame = this.shell.exitFrame;
    if (!exitFrame) throw new Error('Building: the interior shell built no doorway frame');
    this.exitDoorFrame = {
      frame: exitFrame,
      solids: registerDoorFrameSolids(collision, exitFrame, floorX(CASTLE_MALL, 0), floorZ(CASTLE_MALL, 0), BUILDING_BASE_Y),
      originX: floorX(CASTLE_MALL, 0),
      originZ: floorZ(CASTLE_MALL, 0),
      originY: BUILDING_BASE_Y,
    };

    // The banquet's runs (#453) and everything the dressing stands on the
    // floor (17 Oct 2026) are solid too — registered by `castleInterior.ts` in
    // the same call that builds them, when the interior is furnished. Her feet
    // land on the wood because the wood is solid: a run is one filled box at
    // the tables' height, and a solid's top is where a jump over it comes down
    // (`world/standing.ts`).

    // **And the benches are solid** (#459). Jim, on the roof garden: *"benches
    // need to be solid (can't walk through them) on the roof garden and
    // everywhere else."* Registered through the same per-floor loop as the
    // shell, which is what carries them wherever a floor moves to. See
    // `dressing.ts`'s `keepOutsFor` for why a castle prop may have a collider
    // at all now, and `registerBenchCollision` for the two details that decide
    // whether she stops at one or gets stuck inside it.
    for (const floor of CASTLE_FLOORS) registerBenchCollision(collision, floor);
    // Her feet land on the seat because the seat is solid: a bench is 0.44 m,
    // well inside a jump, and a solid's top is where a jump over it comes
    // down (`world/standing.ts`) — Jim's rule that anything solid and not too
    // high is something she can get on top of, with no plate to say so.

    // **And the planters, and the pavilion** (#459). Jim: *"the general rule
    // should be that nothing can be run through — the player is not a ghost."*
    // Same per-floor loop for the same reason, and each registration returns
    // nothing on a storey that does not have the thing — so a floor that ever
    // gains a roundel or loses a pavilion brings its own collision with it
    // rather than needing a line added here.
    for (const floor of CASTLE_FLOORS) registerPlanterCollision(collision, floor);
    for (const floor of CASTLE_FLOORS) registerPavilionCollision(collision, floor);
    for (const floor of CASTLE_FLOORS) registerRoofTurretCollision(collision, floor);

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
    collision.physics.solid(this.ginormousSlide.solidParts, 'smooth', 'the ginormous slide');
    this.slideBody = new SlideBody(collision.physics, this.ginormousSlide);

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
    this.slideShots = new SlideShotDirector(
      planSlideShots(
        this.ginormousSlide,
        { x: BUILDING_CENTRE_X, z: BUILDING_CENTRE_Z },
        // The chute as **built**, so the placement search probes the real
        // geometry it has to see past rather than a model of it.
        this.ginormousSlide.group,
        GIANT_SLIDE_SPEED,
      ),
    );

    // Something to stand it on. ~95 m of chute with nothing under it reads as
    // floating, and this park's things are meant to look built — see
    // `slide/supports.ts` for why the legs are sparse rather than regular.
    // Read from the park file; searched only in build tooling
    // (`procgen/world/slide/legs.ts`, `docs/design/PREBUILT-PARKS.md`).
    this.slideLegs = decideBuilt('slideLegs', (solver) =>
      solver.slideLegs(SLIDE_PLAN.points, (x, z, radius) => collision.isClearCircle(x, z, radius)),
    );
    // At park level, not under the castle's plot — the ride spans two plots and
    // its legs stand in the park between them. See `buildSlideSupports`.
    anchorPlots.group.add(buildSlideSupports(this.slideLegs, collision));

    // The rider's seat hangs off the **same group as the chute** — so the
    // chute's points and the mount's position are the same coordinates and
    // cannot drift apart. That pairing is the whole reason both moved to park
    // level together rather than one of them: `pointAt` feeds the mount, the
    // grown-up and the player teleport below, and any of them left behind in
    // the castle's frame would sit a castle's-width off the chute.
    this.eyeMount.rotation.y = Math.PI;
    // The mount is turned by the chute's own frame, handed over as a quaternion
    // in `advanceRide` — no euler, so no composition order to get wrong.
    this.rideMount.add(this.eyeMount);
    this.parkRoot.add(this.rideMount);

    registerFacadeCollision(collision);
    registerFacadeRoofCollision(collision);
    registerCastleTowerCollision(collision);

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
    // (`castleInterior.ts`). The old registrations above stay until step 7.
    registerMarkedSolids(collision.physics, this.interiorRoot);
    registerMarkedSolids(collision.physics, this.gardenRoot);
    registerMarkedSolids(collision.physics, this.ballPit.group);

    // **No teardown hook.** `SpaceManager`'s second argument existed for the
    // castle alone, to close the stair menu and stop the stair ride before the
    // iris shut. Both are deleted, so the castle now asks for exactly what the
    // hotel always did: the transition and nothing else.
    this.spaces = new SpaceManager(controls);
  }

  /** True while the player is in the building's own space. */
  get playerIsInside(): boolean {
    return this.inside;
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
    return [castleEntranceBand(), castleExitBand()];
  }

  interactZones(): InteractZone[] {
    return [...this.wildPets.interactZones(), ...this.buildingZones()];
  }

  /** The building's world labels, for `World` to register with the park's `LabelManager`. */
  get screenLabels(): readonly ManagedLabel[] {
    return [...this.wildPets.screenLabels, this.doorBubble];
  }

  private buildingZones(): InteractZone[] {
    return buildingInteractZones({
      inside: this.inside,
      trampolineSurfaceY: this.trampoline.surfaceY,
      // Asked from a metre over the leaning steps themselves, not over the
      // plumb deck height, which can be further from them than a step.
      doorstepY: this.surfaces.sample(
        facadeX(1.5),
        facadeZ(BUILDING_HALF_Z + 1.4),
        castleWorldY(1.5, 1, BUILDING_HALF_Z + 1.4),
      ),
      // The lift's "Call" chip and the panel's big round button are the same
      // summon — see `liftRide.ts`'s `LiftPanelSource`.
      callLift: () => this.liftRide.call(),
      useToilets: () => this.useToilets(),
      askGrownUp: () => this.askGrownUp(),
      // Opening the purchase panel is `Shopping`'s, not the building's — the
      // building owns the geometry and `Game` owns the join. See
      // `InteriorControls.openShop`.
      openShop: (unitId) => this.controls.openShop(unitId),
      banquetSeats: this.hallSeats(),
      banquetSeatPickRadius: this.castle?.seatPickRadius ?? 0,
      banquetSeat: this.banquetSeat,
      sitAtFeast: (index) => this.sitAtFeast(index),
      eatAtFeast: (kind) => this.eatAtFeast(kind),
      leaveFeast: () => this.leaveFeast(),
    });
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
  private sitAtFeast(index: number): void {
    const player = this.player;
    const seat = this.hallSeats()[index];
    if (!player || !seat || player.riding) return;

    player.beginRide(this.feastHolder);
    player.setRidePose(
      floorX(CASTLE_HALL, seat.x),
      BUILDING_BASE_Y,
      floorZ(CASTLE_HALL, seat.z),
      seat.yaw,
    );
    player.ridePosture = 'dining';
    this.banquetSeat = index;

    // **And the pets go to their own table** (#449). This is the moment the
    // ticket is for: her cat leaves her side, trots across the hall and puts
    // its nose in a bowl at a little table of its own.
    //
    // One call, and everything about it belongs to somebody else already: the
    // places are `castleFurniture.ts`'s (which also laid the bowls at them),
    // and the animals are the parade's, which is the one owner of every
    // companion's body. This file builds no animal and moves none.
    this.sendPetsToTheirTable();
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
  private sendPetsToTheirTable(): void {
    const castle = this.castle;
    if (castle) this.petParade?.sendPetsToTable(castle.petTablePlaces);
  }

  /**
   * She has chosen something to eat. A happy face, and the dish itself on the
   * table in front of her.
   *
   * The hotel's `eat` puts a bowl of the cereal she picked in front of her for
   * the same reason: choosing is the one thing she came to the table to *do*,
   * and a choice with no result on screen is not a choice. The dish is one of
   * the castle's own `FEAST_PROPS` — the same roast, pie and loaf already laid
   * down the middle of every table in the room — built once per choice and
   * swapped, never accumulated.
   */
  private eatAtFeast(kind: FeastProp): void {
    const player = this.player;
    const index = this.banquetSeat;
    const seat = index === null ? undefined : this.hallSeats()[index];
    if (!player || !seat) return;
    player.model.setExpression('happy');

    const floor = this.shell.floorGroups[CASTLE_HALL.index];
    if (!floor || !this.castle) return;
    this.feastDish?.removeFromParent();
    // On the table's measured top, half a stride towards it from her seat —
    // which is where she is looking (`castleInterior.ts`'s `feastDish`).
    const dish = this.castle.feastDish(kind, seat, FEAST_DISH_REACH);
    floor.add(dish);
    this.feastDish = dish;
  }

  /** Whoever sits at the banquet is held by this, and let go by leaving it. */
  private readonly feastHolder: RideHolder = {
    holding: 'a seat at the banquet',
    letGo: () => this.leaveFeast(),
    // A seat, not a ride — and her companions have their own table (#449).
    companion: 'not a ride',
  };

  /**
   * Up from the table: she stands, and the pets come back to the line from
   * wherever they had got to.
   *
   * `callPetsBackFromTable` is a no-op for a companion that never went, so
   * there is no list of "which ones did I actually send" to keep in step —
   * the same shape as the hotel's `standPetsDown`.
   */
  private leaveFeast(): void {
    const player = this.player;
    const index = this.banquetSeat;
    const seat = index === null ? undefined : this.hallSeats()[index];
    this.banquetSeat = null;
    this.feastDish?.removeFromParent();
    this.feastDish = null;
    this.petParade?.callPetsBackFromTable();
    if (!player) return;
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

  /** Hands the building the player, so it can carry, bounce and ride them. */
  attachPlayer(player: Player): void {
    this.player = player;
    player.groundSampler = (x, z, y) => this.surfaces.sample(x, z, y);
    this.ballPit.attachPlayer(player);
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
   * Fit **both** of the slide's cameras to the viewport.
   *
   * One call rather than two reachable fields, so a ride that grows a third
   * camera does not need `Game` edited to keep it from going fish-eyed on a
   * phone. The trackside camera is the reason this exists: it is a plain
   * `PerspectiveCamera`, so it does not carry `RideCamera.resize` with it, and
   * the portrait widening they share lives in `fitCameraToViewport`.
   */
  resizeRideCameras(width: number, height: number): void {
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
    const player = this.player;
    if (!player || player.riding || this.ride || this.spaces.isChanging) return false;
    this.grownUpComing = withGrownUp;
    this.startGiantSlide(player);
    return true;
  }

  update(context: FrameContext): void {
    const { dt, elapsed } = context;
    this.elapsed = elapsed;

    this.spaces.update(dt);

    this.liftRide.update(dt);
    this.updateLiftAlcoves();
    this.trampoline.update(dt);
    this.toilets.update(dt, elapsed, this.toiletOccupied());
    // The pit is the park's: stepped while it is drawn, or while its pile is
    // still settling from the spawn (which must be over before she can ever
    // see it, wherever she starts). Measured in the hotel lobby before this:
    // 4.7 ms of every second on a pile of balls six hundred metres away.
    if (this.ballPit.settling || isDrawn(this.ballPit.group)) this.ballPit.update(dt, elapsed);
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
    if (this.floor?.index === CASTLE_ROOF.index) this.roofClouds.update(dt, elapsed);
    // Companions that joined the line since she sat down go and eat too. See
    // `sendPetsToTheirTable`.
    if (this.banquetSeat !== null) this.sendPetsToTheirTable();

    if (this.doorBubbleFor > 0) {
      this.doorBubbleFor -= dt;
      if (this.doorBubbleFor <= 0) this.doorBubble.setText(null);
      else this.doorBubble.updateScreenSize(this.camera);
    }

    const player = this.player;
    if (!player) return;

    // **Fetch the interior's chunk on approach** — only fetch, not build; the
    // door builds it behind its iris. Entering is still what furnishes it.
    // Asked only until the chunk is here: after that (the rest of the session,
    // for a child who walks past and never goes in) the door's band is not
    // rebuilt every frame for a fetch that has nothing left to do.
    if (
      !this.castle &&
      !this.inside &&
      CASTLE_INTERIOR.loaded === null &&
      distanceToBand(castleEntranceBand(), player.position.x, player.position.z) < CASTLE_PREFETCH_RADIUS
    ) {
      CASTLE_INTERIOR.load().catch(() => {
        // The door asks again, and says so if it still cannot.
      });
    }

    // Unconditionally, not inside the branch below: the whole point is that it
    // runs on the frames just *after* a ride, and it must not be skipped
    // because the iris happens still to be closing.
    this.settleIntoTheBalls(player, dt);

    if (this.ride) {
      this.advanceRide(dt, player);
    } else if (!this.spaces.isChanging && !player.riding) {
      this.handleTrampoline(player);
      this.checkRideTriggers(player);
      this.checkDoorways(player);
    }

    // How high she may fly. There is no deck above to put her head through any
    // more, but the storey still has a ceiling and the jet pack is still a
    // hover rather than a flight indoors: enough to lift her over the
    // furniture, never enough to poke through the roof of the room. Written
    // every frame from one place, the way `speedMultiplier` already is — see
    // `entities/Player.ts`.
    player.flyCeiling = this.inside ? INDOOR_FLY_CEILING : PARK_FLY_CEILING;

    // Breathing and blinking, nothing she could arrive in the middle of: only
    // while the grown-up is drawn (`check:undrawn-still` found it posed in
    // every space, the park included, 494 changes in four seconds).
    if (isDrawn(this.grownUp.root)) this.grownUp.update(dt, elapsed, this.grownUpComing);
    this.shops.update(dt, elapsed);
    this.updateVisibleFloor(player);
  }

  // -------------------------------------------------------- changing space

  /**
   * Walking through a door.
   *
   * Both directions are the same shape: notice the character has crossed a
   * threshold, close the iris, move them (and the camera, and the play boundary)
   * while nobody can see, open it again.
   */
  private checkDoorways(player: Player): void {
    if (this.spaces.settling) return;
    // How far she is off the floor of the door she might be crossing: the
    // interior is plumb at `BUILDING_BASE_Y`; the facade leans with the castle,
    // so its threshold is asked in the castle's own frame (a plumb compare was
    // off by the lean across nine metres of facade — up to ~1.7 m).
    const offFloor = this.inside
      ? player.position.y - BUILDING_BASE_Y
      : worldToCastle(player.position, _doorLocal).y;
    if (Math.abs(offFloor) > 1.6) return;
    const { x, z } = player.position;

    if (!this.inside) {
      const inBand = bandContains(castleEntranceBand(), x, z);
      // A door whose interior could not be fetched stays shut until she has
      // stepped out of it (`refuseDoor`).
      if (this.doorRefused) {
        if (!inBand) this.doorRefused = false;
        return;
      }
      if (inBand) this.changeToInterior(() => this.enterInterior());
      return;
    }

    if (bandContains(castleExitBand(), x, z)) {
      this.spaces.changeTo(() => this.leaveInterior());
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
  private enterInterior(): void {
    this.stepThroughDoor(CASTLE_MALL, CASTLE_DOOR_ARRIVAL_X, CASTLE_MALL.halfZ - CASTLE_DOOR_ARRIVAL_IN, Math.PI);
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
  ): void {
    const player = this.player;
    if (!player) return;
    this.inside = true;
    this.interiorRoot.visible = true;
    this.showOnly(floor);
    this.boundTo(floor);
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
  private travelTo(floor: CastleFloor, arrived: () => void): void {
    this.spaces.hop(() => {
      const player = this.player;
      // Only while the lift still has her — see `Hotel.travelTo`, the same rule.
      if (!player || !this.liftRide.holds(player)) return;
      if (player) {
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
      this.showOnly(floor);
      this.boundTo(floor);
      // …and only now does she step out, on this side of the iris.
      arrived();
    });
  }

  /**
   * Which floor the player is on, purely from where she is standing.
   *
   * Nothing is *told* when she changes floor: `castleFloorAt` answers from
   * position, which is Decision 3's load-bearing choice and the reason no mode
   * flag threads through `CollisionWorld` or `WalkSurfaces`.
   */
  private currentFloor(): CastleFloor | null {
    const player = this.player;
    if (!player) return null;
    return castleFloorAt(player.position.x, player.position.z);
  }

  /** The soft play boundary, bound to one floor's own plate. */
  private boundTo(floor: CastleFloor): void {
    this.collision.setPlayBounds(castleFloorBounds(floor));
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
    const active = this.liftRide.activeFloor();
    const openness = this.liftRide.doorOpenness();
    const storey = this.liftRide.indicatedFloor();
    this.liftAlcoves.forEach((alcove, index) => {
      const live = index === active?.index;
      alcove.setOpen(live ? openness : 0);
      alcove.setStorey(storey);
    });
  }

  /**
   * **Only one floor is ever drawn.** This is what replaces the cutaway fader:
   * rather than fading away the storeys above her, there is simply nothing else
   * switched on. Three hundred metres of nothing still costs a frustum test per
   * object, which is the same reason `interiorRoot` starts hidden.
   */
  private showOnly(floor: CastleFloor): void {
    this.shell.floorGroups.forEach((group, index) => {
      group.visible = index === floor.index;
    });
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
    if (!floor) return false;
    // **Through `spaces.changeTo`, not straight to the arrival.** The first cut
    // called `enterInterior()` on its own and photographed an empty sky: the
    // interior really was switched on and the player really was standing in it,
    // but the *camera* was still out over the garden, because it is
    // `SpaceManager` that irises and calls `snapCamera`. Being inside is a
    // camera and a set of play bounds as much as it is a position — so this
    // takes the whole door sequence rather than the one part of it that looked
    // like the important one.
    this.changeToInterior(() => {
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
    return true;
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
    return CASTLE_INTERIOR.load().then(() => this.furnishIfLoaded());
  }

  /** Builds the interior's furnishings if their chunk is here and nobody has yet. */
  private furnishIfLoaded(): void {
    const module = CASTLE_INTERIOR.loaded;
    if (this.castle || !module) return;
    this.castle = this.collision.ownedBy('castle', () => module.furnishCastle(this.collision, this.shell.floorGroups));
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
  private changeToInterior(midpoint: () => void): void {
    this.spaces.changeToFurnished(
      () => CASTLE_INTERIOR.loaded !== null,
      () => CASTLE_INTERIOR.load(),
      () => {
        try {
          this.furnishIfLoaded();
        } catch (error) {
          console.error('Land of Good Places: the castle interior failed to build, so she stays where she is', error);
          this.refuseDoor();
          return;
        }
        midpoint();
      },
      () => this.refuseDoor(),
    );
  }

  /**
   * The interior could not be fetched (offline before it was ever cached, or
   * a dropped connection): she is still outside, so say why over the door, and
   * keep the door from firing again under her until she has stepped out of it
   * (`checkDoorways`). The next try fetches afresh once `LazyPart`'s short
   * back-off has passed.
   */
  private refuseDoor(): void {
    this.doorRefused = true;
    // Over the doorway she is standing in: the door's own band, not a second
    // idea of where the door is.
    const band = castleEntranceBand();
    const y = this.surfaces.sample(band.centreX, band.centreZ, band.y + 1);
    if (this.doorBubble.sprite.parent !== this.parkRoot) this.parkRoot.add(this.doorBubble.sprite);
    this.doorBubble.anchorAt(band.centreX, y + DOOR_LINE_HEIGHT, band.centreZ);
    this.doorBubble.setText(DOOR_REFUSED_LINE);
    this.doorBubbleFor = 1.6 + DOOR_REFUSED_LINE.length * 0.07;
  }

  private leaveInterior(): void {
    const player = this.player;
    if (!player) return;
    this.exitToGarden();

    const out = this.wayOut();
    player.teleportTo(out.x, out.y, out.z, out.facing);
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
    return { x, y: this.surfaces.sample(x, z, castleWorldY(1.5, 1, BUILDING_HALF_Z + 2.4)), z, facing: 0 };
  }

  /**
   * **Out through the front door now, from any floor** — the park map's pick
   * from inside (#789). The door's own change of space and the door's own
   * midpoint ({@link leaveInterior}); the mall is the only floor with a door,
   * so from the hall or the roof this is the door she would reach by the lift.
   * `then` runs once the iris is open again, so the first frame she is seen
   * on is the doormat (`LeavableBuilding.leaveNow`).
   */
  leaveNow(then: () => void): boolean {
    const player = this.player;
    if (!player || player.riding || !this.inside || this.ride || this.spaces.isChanging) return false;
    this.spaces.changeTo(() => this.leaveInterior(), undefined, then);
    return true;
  }

  /**
   * The shared first half of leaving the interior: shared by `leaveInterior`
   * (the door) and `startGiantSlide` (the roof, via the slide), the two
   * independent paths out of the building's own space. Kept as one method so
   * anything added to "the player has left the interior" can't be added to
   * one path and silently miss the other, the way this pair once did.
   */
  private exitToGarden(): void {
    this.inside = false;
    this.interiorRoot.visible = false;
    this.collision.setPlayBounds(GARDEN_PLAY_BOUNDARY);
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
   * **She has been taken somewhere else, behind an iris somebody else is
   * running** — the "Next day" button, from inside the castle. The castle stops
   * being where she is: its interior hidden, `inside` false, exactly as walking
   * out would leave it. It does not teleport her or touch the play bounds; the
   * space she was taken to owns both. A no-op if she was not in here.
   */
  releasePlayer(): void {
    if (!this.inside) return;
    this.inside = false;
    this.interiorRoot.visible = false;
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
    if (!this.inside && !this.ride) {
      this.floor = null;
      this.interiorLighting.setActive(false);
      this.grownUp.root.visible = false;
      return;
    }

    this.floor = this.surfaces.floorAt(player.position.x, player.position.z);
    this.interiorLighting.setActive(this.playerInRoofedInterior);

    // The grown-up belongs to the roof garden. He has to stay visible during
    // most rides, when the player is nowhere near a floor. The ginormous slide
    // is the exception: that's the one ride he can be *absent* from, riding
    // only when invited (see `startGiantSlide`), and by then the player isn't
    // in the castle at all so `floor` is a stale reading of outdoor
    // coordinates — not a real "nowhere near a floor" signal worth falling
    // back on.
    this.grownUp.root.visible =
      this.ride !== null && this.ride.giant
        ? this.grownUpComing
        : this.ride !== null || this.floor === null || !this.floor.roofed;
  }

  // ------------------------------------------------------------------ rides

  /**
   * The one ride you board by arriving: the ginormous slide, on the roof
   * garden.
   *
   * **No height test any more.** It used to check `|localY − TOP_DECK *
   * BUILDING_FLOOR_HEIGHT| < 1.4`, because the boarding pad's x and z were
   * shared with four other decks and only height could tell them apart. The
   * roof garden is its own space now, so being *near the pad* already means
   * being on the roof — and the helter-skelter's trigger, which sat above this
   * one, is gone with the ride.
   */
  private checkRideTriggers(player: Player): void {
    if (!this.inside) return;
    const floor = this.currentFloor();
    if (floor?.index !== CASTLE_ROOF.index) return;

    const localX = player.position.x - floor.originX;
    const localZ = player.position.z - floor.originZ;
    if (near(localX, localZ, SLIDE_PLAN.entryX, SLIDE_PLAN.entryZ, 1.9)) {
      this.startGiantSlide(player);
    }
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
  private startGiantSlide(player: Player): void {
    this.spaces.changeTo(() => {
      this.exitToGarden();

      // The grown-up rides in the garden, so they have to be in the garden —
      // but only if they were actually invited. Reparenting unconditionally
      // here left an uninvited grown-up hanging in the sky beside the tower
      // for the whole descent, since `updateCutaway` used to show him
      // whenever any ride ran, invited or not.
      if (this.grownUpComing) this.parkRoot.add(this.grownUp.root);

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
      this.startRide(this.ginormousSlide, true, player);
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
      this.riderHalfWidth = Math.max(0, ...this.riderUnderside.map((point) => Math.abs(point.across)));
      // Lying in the chute just past its top, at rest: her own push sets her
      // off, as a child shoves off on a slide.
      this.slideBody.board(SLIDE_BOARD_AT / this.ginormousSlide.length, 0);
      this.slideStill = 0;
      this.rideView?.board();
      // Back to before the cut, so this ride opens on its plan's first shot
      // rather than inheriting whichever one the last ride ended on.
      this.slideShots.reset();
      this.liveRideCamera = null;
      // **After the reset**, because `Game` answers this by asking
      // {@link rideCameraNow}, and a stale live shot would hand it the camera
      // the previous descent finished on.
      this.onRideChange?.(true);
    });
  }

  private startRide(slide: SlideRide, giant: boolean, player: Player): void {
    this.controls.cancelWalk();
    this.ride = { slide, giant, distance: 0 };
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
        const player = this.player;
        if (ride && player) this.finishRide(ride, player);
      },
      // Down any slide her companion rides the chute behind her, carried by
      // the ride itself (`ridePetsDownSlide`, #468) — the ginormous one and
      // the little ones alike (Jim, 19 Oct 2026: *"one rides on the seat
      // alongside the player"*: on a slide, the chute behind her is the seat).
      companion: 'carried by the ride',
    };
  })();

  private advanceRide(dt: number, player: Player): void {
    const ride = this.ride;
    if (!ride) return;

    // **Down the ginormous slide she goes as fast as she slides**: where the
    // physics step left her body (`SlideBody`). The little helter-skelter is
    // still a fixed-speed ride.
    if (ride.giant) {
      const body = this.slideBody;
      body.follow();
      ride.distance = body.t * ride.slide.length;
      this.slideStill = body.speed < SLIDE_STILL_SPEED ? this.slideStill + dt : 0;
      // Out of the mouth, she is done. And if anything ever holds her in the
      // chute or throws her out of it — nothing should, and `slide-lab` and the
      // procgen invariant `nothingStandsInTheSlide` are what say so on every
      // park — she is not left there: the ride ends, into the balls, and says so.
      const stuck = this.slideStill > SLIDE_GIVE_UP;
      const thrown = body.offLine > CHUTE_ENVELOPE.halfWidth + CHUTE_ENVELOPE.above;
      if (body.t >= 1 || stuck || thrown) {
        if (stuck || thrown) {
          console.warn(
            `the ginormous slide: she was ${stuck ? 'stuck' : 'thrown out'} ${(body.t * ride.slide.length).toFixed(1)} m down (${body.across.toFixed(2)} across, ${body.lift.toFixed(2)} up); ended the ride`,
          );
        }
        body.leave();
        this.finishRide(ride, player);
        return;
      }
      // And what moves her over the coming step: the planet's pull, the air,
      // and her own push if she is slow.
      body.drive(dt);
    } else {
      ride.distance += SLIDE_SPEED * dt;
    }
    const t = ride.distance / ride.slide.length;

    if (t >= 1) {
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
      // **In the trough's frame, not on the ground's.** `setRidePose` ends in
      // `faceOnGround`, which leans her onto the sphere normal under her feet —
      // right for anything standing on the park, wrong inside a tube swept
      // about world up. She was pitched onto the planet inside a chute that is
      // not, and her head rode 0.62 m below the trough floor (`-0.676 m` in the
      // chute's own frame, against a floor at `-0.06`) through the middle of
      // the descent. `SlideRide.frameAt` is the single owner of that frame and
      // the sweep that drew the trough is written in terms of it, so the shape
      // she lies in and the turn she is given are now the same arithmetic.
      // Laid along the chord from her feet back to her head rather than along
      // the tangent at her feet, so a bend does not swing her head into the
      // wall — see `SlideRide.lyingFrameAt`.
      const frame = ride.slide.lyingFrameAt(t, this.riderSpan, this.rideFrame);
      // **Where she has slid to across the trough, lying on it there**: up its
      // side on a bend, banked with it. As far across as her body is; as far
      // as her own width lets her before her side is in the wall.
      const room = Math.max(0, CHUTE_ENVELOPE.halfWidth - this.riderHalfWidth - TROUGH_REST_MARGIN);
      const across = Math.max(-room, Math.min(room, this.slideBody.across));
      this.riderPoint.addScaledVector(frame.right, across);
      frame.position.addScaledVector(frame.right, across);
      frame.bank(troughBankAt(across, SLIDE_RIDER_RADIUS));
      // Lifted along the trough's own up, not world `+Y` — on a 28 degree pitch
      // those differ by the whole of the lift — and by exactly enough for the
      // lowest of her to clear the drawn trough where it actually is.
      this.riderPoint.addScaledVector(
        frame.up,
        ride.slide.restLift(frame, t, this.riderUnderside, TROUGH_REST_MARGIN),
      );
      player.setRideFrame(
        this.riderPoint,
        frame.orientation(this.rideTurn),
        Math.atan2(this.tangent.x, this.tangent.z),
      );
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
      this.rideMount.quaternion.copy(frame.orientation(this.rideTurn));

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
        petSeatOnSlide(ride.slide, ride.distance, 0, this.chaseSeat);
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
      this.eyeBoom.position.set(0, this.chaseHigh, this.chaseBack);

      // **Aim by vectors, never by an angle in a guessed frame.** The lens's
      // unpitched forward is `-behind`; the wanted forward is the direction to
      // the solved aim point. Decomposing one against the other in the mount's
      // own up/forward plane gives the boom's pitch with no frame to get the
      // sign of wrong — which is the trap `RideCamera`'s header records two
      // agents falling into. `startPitch` is subtracted because the camera
      // carries it on top of whatever the boom does.
      this.chaseEye
        .copy(this.rideMount.position)
        .addScaledVector(this.chaseBehind, this.chaseBack)
        .addScaledVector(this.chaseUp, this.chaseHigh);
      this.chaseAim.copy(solved.aimAt).sub(this.chaseEye).normalize();
      const forward = -this.chaseAim.dot(this.chaseBehind);
      const rise = this.chaseAim.dot(this.chaseUp);
      this.eyeBoom.rotation.x = Math.atan2(rise, forward) - CHASE_START_PITCH;

      // **The chase camera keeps running while a trackside shot is live.** It is
      // the ride's own view and it has damping and idle sway with state in them;
      // freezing it for two seconds and cutting back would hand over a view that
      // had stopped following the chute.
      this.rideView?.update(dt, this.elapsed);
      this.cutTheSlideShot(t, player);
    }

    // **And the pets come down behind her** (#468). Every frame, in line order,
    // from the same curve at the same instant — so a companion cannot be left
    // standing at the top, cannot lag on the ground under the chute, and cannot
    // arrive somewhere the ride is not. The seats come from
    // `slide/petRiders.ts`; the parade owns the animals, and this file never
    // touches one.
    // Down a little slide too: her companion comes down behind her on every chute.
    const riders = this.petParade?.ridePetsDownSlide(this.petSeat) ?? 0;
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
   * 0.11 m at {@link GIANT_SLIDE_SPEED}, invisible in the game, but in a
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
    this.onRideCameraCut?.(camera);
  }

  /**
   * **The balls scatter when she lands in them.**
   *
   * Watches the frames after the ginormous slide hands her back and fires
   * `BallPit.splash` on the one where she reaches the balls — see
   * {@link pendingSplash} for why it is not fired at `finishRide`.
   *
   * Touchdown is "she is no longer airborne, or she is at/below the ball
   * surface". The second clause is not belt-and-braces: `LANDING_DROP` is short
   * and the pit floor is scooped, so on a slow frame she can cross the whole
   * drop within one step and arrive already resting, having never been observed
   * airborne at all.
   *
   * The strength is above the walk-in splash the pit already does for a child
   * wading in (`BallPit.splash`'s default 1) because this is an arrival, not a
   * step — she comes out of the chute at {@link GIANT_SLIDE_SPEED} and the shot
   * is the whole payoff for the ride. It is still one impulse into the existing
   * simulation, not a second effect bolted beside it: the pit already knows how
   * to be disturbed, and `ballPhysics.ts` settles it back down on its own.
   */
  private settleIntoTheBalls(player: Player, dt: number): void {
    const pending = this.pendingSplash;
    if (!pending) return;

    pending.waited += dt;
    const ballsY = this.surfaces.sample(pending.x, pending.z, player.position.y);
    const landed = !player.isAirborne || player.position.y <= ballsY + 0.05;
    if (!landed && pending.waited < SPLASH_PATIENCE) return;

    this.pendingSplash = null;
    // Centred on where she actually is, not on where the plan said she would
    // be: if anything has moved her in the meantime, the balls should burst
    // away from the child, which is the thing a six-year-old is watching.
    this.ballPit.splash(
      player.position.x - BALL_PIT_X,
      player.position.z - BALL_PIT_Z,
      LANDING_SPLASH,
    );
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
      this.slideBody.leave();
      // **She lands in the balls** — see `slide/landing.ts` for why she used to
      // land inside the chute instead, and why an offset could not have fixed
      // it. Carried on past the mouth along the heading she is already
      // travelling, so there is one description of where the ride ends rather
      // than two fanned off the same bearing with nothing keeping them level.
      //
      // The exit node is untouched and still means what it meant: it is what
      // `check:park` proves she can walk away from (GAME_DESIGN.md's EXIT
      // rule). She climbs out of the pit onto it. It is simply no longer the
      // place the ride drops her.
      const spot = slideLandingSpot(worldPosition.x, worldPosition.z, this.tangent.x, this.tangent.z, {
        x: BALL_PIT_X,
        z: BALL_PIT_Z,
        radius: BALL_PIT_RADIUS,
      });
      // The scooped pit floor, from the same sampler her own feet use all the
      // rest of the time — not `terrainHeight`, which is a pure function of the
      // hills and does not know the pit has been dug out of them.
      const ballsY = this.surfaces.sample(spot.x, spot.z, worldPosition.y);
      // Back to the default order (see `startGiantSlide`), and level: she
      // arrives feet first.
      player.group.rotation.order = 'XYZ';
      player.group.rotation.x = 0;
      // Handed back still moving, so the last thing the slide does is deliver
      // her rather than switch off. Gravity closes the {@link LANDING_DROP}.
      player.endRide({
        x: spot.x,
        y: ballsY + LANDING_DROP,
        z: spot.z,
        facing: Math.atan2(this.tangent.x, this.tangent.z),
        velocity: { x: this.tangent.x * 1.4, y: -0.6, z: this.tangent.z * 1.4 },
      });
      // The balls scatter when she *hits* them, not now — `update` watches for
      // the touchdown. See {@link pendingSplash}.
      this.pendingSplash = { x: spot.x, z: spot.z, waited: 0 };
      // **The companions get off too** (#468) — from wherever on the chute each
      // had got to, back onto the ordinary follow spring, which carries them
      // down to her in the balls with no jump and nothing to catch up. Called
      // unconditionally: `callPetsOffSlide` is a no-op for anybody who never
      // boarded, so a ride taken with an empty backpack costs one call.
      this.petParade?.callPetsOffSlide();
      this.grownUpComing = false;
      // Back up onto the roof, to wait for the next one.
      this.interiorRoot.add(this.grownUp.root);
      // All three, not `.x` alone: he was turned by a quaternion down the chute,
      // and zeroing one euler component of it leaves the other two as whatever
      // three.js decomposed — a lean he would keep standing on the roof.
      this.grownUp.root.rotation.set(0, 0, 0);
      this.placeGrownUp();
      this.spaces.holdOff();
      this.slideShots.reset();
      this.liveRideCamera = null;
      this.onRideChange?.(false);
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
  useToilets(): void {
    if (!this.inside || this.ride || this.spaces.isChanging) return;
    const player = this.player;
    if (!player || player.riding) return;
    const floor = this.currentFloor();
    if (floor?.index !== TOILET_DECK) return;
    const localX = player.position.x - floor.originX;
    const localZ = player.position.z - floor.originZ;
    if (!regionContains(TOILET_ROOM, localX, localZ)) return;
    this.toilets.use();
  }

  /** "Come with me!" / "never mind" — the grown-up follows, or stops. */
  askGrownUp(): void {
    if (!this.inside || this.ride || this.spaces.isChanging) return;
    const player = this.player;
    if (!player || player.riding) return;
    this.grownUpComing = !this.grownUpComing;
  }

  /**
   * Is a child in the toilet room right now?
   *
   * Asked fresh every frame and answered only from her current position — no
   * flag set on the way in and cleared on the way out, because a flag is
   * something a reload or an unexpected exit can leave stuck, and the one
   * thing the privacy roof must never do is shut her in. See `Toilets`.
   *
   * `floorAt` returns `null` out in the park, so the world-space test and the
   * floor-local one can never be confused for each other.
   */
  private toiletOccupied(): boolean {
    const player = this.player;
    if (!player) return false;
    const { x, z } = player.position;
    const floor = this.surfaces.floorAt(x, z);
    if (floor?.index !== TOILET_DECK) return false;
    return this.toilets.occupies(x - floor.originX, z - floor.originZ);
  }

  private placeGrownUp(): void {
    this.grownUp.root.position.set(GROWN_UP_X, TOP_DECK * BUILDING_FLOOR_HEIGHT, GROWN_UP_Z);
    this.grownUp.root.rotation.y = Math.PI * 0.75;
  }

  // -------------------------------------------------------------- machinery

  private handleTrampoline(player: Player): void {
    const onPad =
      this.trampoline.covers(player.position.x, player.position.z) &&
      Math.abs(player.position.y - this.trampoline.surfaceY) < 0.4;

    if (onPad && (!this.wasOnPad || (this.wasAirborne && !player.isAirborne))) {
      player.launch(this.trampoline.bounce());
    }

    this.wasOnPad = onPad;
    this.wasAirborne = player.isAirborne;
  }


}

// ---------------------------------------------------------------- geometry

function near(x: number, z: number, targetX: number, targetZ: number, radius: number): boolean {
  const dx = x - targetX;
  const dz = z - targetZ;
  return dx * dx + dz * dz <= radius * radius;
}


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

  return new SlideRide(points, {
    name: 'ginormous-slide',
    colour: PALETTE.slideChute,
    railColour: PALETTE.slideRail,
  });
}

/**
 * Little painted pads so a child can see where a thing begins.
 *
 * Each of these used to have a small board beside it naming the ride. The
 * boards went with every other sign in the park on 28 July 2026 (the family:
 * they are hard to read), and the pads — a disc of the ride's own colour,
 * readable from right across the deck at the camera's fixed angle — turned out
 * to be doing most of the work anyway. The stairs and the grown-up say their
 * names on the sign card now (`building/interactZones.ts`); the helter-skelter
 * and the ginormous slide are things you use by *arriving*, so they offer no
 * actions, are not selectable, and have only their pad. Which is the same
 * answer the SELECTION RULE already gave them.
 */
function addRideEntrances(floorGroups: readonly Group[]): void {
  // One pad left, and it is the one that matters: the ginormous slide's, on the
  // roof garden. The stairs had a pad on every deck — *"the one thing in the
  // building you press a button at rather than walk up, so it has to be the
  // most obvious thing on the floor"* — and the helter-skelter had its own.
  // Both rides are gone; the lift is a doorway in a wall, not a spot on the
  // floor, so it is marked by its alcove rather than by a disc.
  const roof = floorGroups[CASTLE_ROOF.index];
  if (roof) {
    roof.add(entrancePad(SLIDE_PLAN.entryX, SLIDE_PLAN.entryZ, PALETTE.slideChute));
  }
}

function entrancePad(x: number, z: number, colour: number): Mesh {
  const pad = new Mesh(new CylinderGeometry(1.2, 1.2, 0.08, 24), softMaterial(colour, 0.6));
  pad.receiveShadow = true;
  pad.position.set(x, 0.04, z);
  return pad;
}

// --------------------------------------------------------------- collision

/**
 * The interior shell is solid apart from its two doorways.
 *
 * **Once per floor.** This used to say the walls "hold on every deck at once",
 * which was true of a stacked castle and is exactly what #377/#380 undid: three
 * floors, 300 m apart, each needing its own shell — see the loop that calls
 * this. That is the split paying for itself rather than costing.
 */
export function registerInteriorCollision(collision: CollisionWorld, floor: CastleFloor): void {
  // **The roof garden's edge is its parapet's, not its plate's** (#462).
  //
  // Every enclosed storey's wall is drawn from `halfX - HALF_WALL` outwards, so
  // a wall centred on `halfX` stops a child's body 0.075 m *short* of the stone
  // — generous-light, which is the right direction (`hotel/place.ts`).
  //
  // The roof has no wall; it has a parapet, and that parapet is a **0.6 m**
  // band rather than a 0.45 m one, so it reaches 0.075 m further inboard than
  // the storeys below. The same line therefore let a child's body 0.075 m
  // *inside* the drawn rampart — generous-heavy, and on the one edge #462
  // invites her to walk up and lean on. Measured by `check:benches`, which
  // holds the two together from here on.
  //
  // So the roof's line is derived from the stone rather than from the plate.
  const inset = floor.index === TOP_DECK ? ROOF_PARAPET_EDGE_INSET : 0;
  const west = floorX(floor, -floor.halfX + inset);
  const east = floorX(floor, floor.halfX - inset);
  const north = floorZ(floor, -floor.halfZ + inset);
  const south = floorZ(floor, floor.halfZ - inset);

  // **Real heights** (Jim, 17 Oct 2026: no `Infinity` on a drawn thing). A
  // storey's wall stands to its ceiling; the roof garden's battlement to its
  // merlons' tops, which a crenel too narrow for her body never lets her below.
  const top = BUILDING_BASE_Y + (floor.index === TOP_DECK ? ROOF_BATTLEMENT_TOP : BUILDING_FLOOR_HEIGHT);
  const kind = floor.index === TOP_DECK ? 'castle roof battlement' : 'castle storey wall';
  const wall = (ax: number, az: number, bx: number, bz: number): void => {
    collision.kinded(kind, () => collision.addWall(ax, az, bx, bz, INTERIOR_WALL_HALF_THICKNESS, top, false, true));
  };

  wall(west, north, east, north);

  // South face. The way out is only cut on the **mall** — it is the only floor
  // with a front door, and a gap in the great hall's or the roof garden's south
  // wall would be a hole a child could walk out of into three hundred metres of
  // nothing.
  if (floor.index === CASTLE_MALL.index) {
    wall(west, south, floorX(floor, INTERIOR_DOOR_MIN_X), south);
    wall(floorX(floor, INTERIOR_DOOR_MAX_X), south, east, south);
  } else if (floor.index === TOP_DECK) {
    // The roof's south battlement stops for the ginormous slide's mouth
    // (`ROOF_SLIDE_GAPS`, the gaps the drawn parapet steps round), and so does
    // its solid: across the gap there is nothing drawn to stand to. What holds
    // her at the mouth is the roof's own edge (`castleFloorBounds`), the soft
    // edge at the battlement's outer face that holds her everywhere else on
    // the rampart too — the invisible wall that stood across the gap until 17
    // Oct 2026 is gone with the reason it was there.
    let from = west;
    for (const [gapMin, gapMax] of ROOF_SLIDE_GAPS) {
      wall(from, south, floorX(floor, gapMin), south);
      from = floorX(floor, gapMax);
    }
    wall(from, south, east, south);
  } else {
    wall(west, south, east, south);
  }

  // East face: solid all the way since the lift moved off it (#450).
  wall(east, north, east, south);

  // West face, minus the way into the lift alcove. Every floor has one.
  wall(west, north, west, floorZ(floor, LIFT_DOOR_MIN_Z));
  wall(west, floorZ(floor, LIFT_DOOR_MAX_Z), west, south);

  // The stairs' and the escalator's side walls were registered here — a wall
  // down each side of every ramp, so a wobbly step sideways met a rail instead
  // of open air, and the shared inner edge of the switchback walled twice over
  // because stepping across it was stepping off a ledge. There are no ramps
  // left inside the castle at all.
}

/**
 * How far the roof garden's perimeter collision sits inboard of the plate's own
 * half-extents, so that the surface a child's body meets is the inner face of
 * the drawn parapet.
 *
 * Derived from the two things that decide it and typed from neither: the
 * parapet's outer face is half a wall past the plate, its band is
 * {@link ROOF_PARAPET_THICKNESS} thick, and `addWall`'s own 0.3 m half-thickness
 * is what her body is held off the line by. Comes out at 0.075 m.
 */
/** The half-thickness every run of `registerInteriorCollision`'s shell uses. */
const INTERIOR_WALL_HALF_THICKNESS = 0.3;

const ROOF_PARAPET_EDGE_INSET =
  INTERIOR_HALF_Z -
  (ROOF_EDGE_Z - ROOF_PARAPET_THICKNESS + INTERIOR_WALL_HALF_THICKNESS);

/**
 * Half-thickness of the walls a solid bench footprint is built from.
 *
 * The same 0.2 m `hotel/place.ts` uses, and for its reason rather than for
 * symmetry: `CollisionWorld.maxSafeStep` divides the **thinnest** collider in
 * the whole world into sub-steps for every mover in it, so a hair-thin bench
 * edge would make the park's collision loop run more sub-steps per frame for
 * ever. 0.2 m is already the park's own thinnest (the entrance's rope posts),
 * so nothing here lowers it.
 */
const BENCH_HALF_THICKNESS = 0.2;

/**
 * **The deck benches are solid** (#459).
 *
 * `dressing.ts` owns where they are and how big they are; this owns only the
 * registration. Three details are load-bearing, and the third is the one that
 * nearly shipped a soft-lock on the banquet tables (#453):
 *
 * - **The half-extents are inset by the wall's own half-thickness**, so the
 *   face her body meets is the wood she can see rather than 0.2 m outside it.
 *   `hotel/place.ts`'s rule: generous-light, never generous-heavy.
 * - **`topIsAbsolute`, with the bench's real top.** Solid to feet on the
 *   floor, air to feet in a jump, and still there beneath the feet standing on
 *   it. The default `Infinity` would make a 0.44 m bench an invisible pillar to
 *   the ceiling — the bug the hotel's furniture already paid for once.
 * - **There is no hollow middle to get stuck in.** `addRectangle` registers
 *   one filled box (`Collision.ts`'s `BoxCollider`), and a body anywhere
 *   inside it is pushed out through the nearest face. `check:benches` still
 *   drops a body at the centre of every bench on every deck and watches it
 *   come out.
 * - **Its top is the seat**, and the seat is where a jump over the bench
 *   lands: `CollisionWorld.highestTopAt`, asked by `world/standing.ts`. No
 *   walkable plate is laid on it.
 */
export function registerBenchCollision(collision: CollisionWorld, floor: CastleFloor): void {
  for (const bench of benchFootprints(floor.index)) {
    collision.addRectangle(
      floorX(floor, bench.x),
      floorZ(floor, bench.z),
      bench.halfX - BENCH_HALF_THICKNESS,
      bench.halfZ - BENCH_HALF_THICKNESS,
      BENCH_HALF_THICKNESS,
      BUILDING_BASE_Y + bench.top,
      false,
      true,
    );
  }
}

/**
 * **The planters are solid** (#459) — the pots, not the bushes.
 *
 * A circle each, at the pot's own rim radius, with an **absolute** top at the
 * pot's own height. `dressing.ts`'s {@link planterRing} says at length why the
 * shrub above it is deliberately left soft, and why ten pots in a ring do not
 * enclose the roundel; this owns only the registration.
 *
 * A circle rather than a rectangle, and not only because a pot is round: a
 * circle collider has no interior at all, so the hollow-middle soft-lock the
 * rectangles have to be argued out of cannot arise here in the first place.
 */
export function registerPlanterCollision(collision: CollisionWorld, floor: CastleFloor): void {
  // Which storeys have planters at all is `planterRing`'s own question, and it
  // answers with an empty list rather than a flag — so a floor that gains or
  // loses its roundel brings its colliders with it and there is nothing here
  // to remember to update.
  for (const planter of planterRing(floor.index)) {
    collision.kinded('mall planter', () =>
      collision.addCircle(
        floorX(floor, planter.x),
        floorZ(floor, planter.z),
        PLANTER_RADIUS,
        BUILDING_BASE_Y + PLANTER_TOP,
        false,
        true,
      ),
    );
  }
}

/**
 * **The roof pavilion is solid** (#459).
 *
 * Jim: *"Why does the roof garden have a big shed-like building on it that you
 * can run through?"* Sized straight off the half-extents `Shell.ts` builds the
 * block from, so the shed she can see and the shed she is stopped by are the
 * same 10.8 × 9.2 m.
 *
 * **Its real top, the apex of its pyramid roof** (5.3 m over the deck). This
 * was the one prop left `Infinity`, on the argument that a finite top invites
 * the question whether she can get over it. Jim's ruling of 17 Oct 2026 asks
 * that question of everything and answers it with physics: no solid has a
 * flag for a top, and a 1.28 m jump apex cannot reach 2.9 m eaves, which the
 * solids census measures rather than this paragraph asserting.
 *
 * ## The hollow middle, at the one size where it matters
 *
 * CLAUDE.md's rule is that a rectangle's hollow interior is either genuinely
 * enterable **and leavable**, or unreachable. Eleven metres by nine is
 * emphatically a size a child could be stuck in, so which of the two this is
 * has to be a fact rather than an intention.
 *
 * It is **unreachable**, and by two independent margins: there is no doorway
 * in the drawn block at all, and the walls are 2.9 m against a jump apex of
 * 1.28 m, so nothing can carry her over them. `check:benches` asserts it,
 * flooding the roof from the lift lobby and requiring the middle of the
 * pavilion **not** to be in the reachable set — the same instrument that
 * requires every keep-out to *be* in it, so a single fill answers both and
 * neither answer can be true by accident.
 *
 * A version with a doorway was built and reverted. It worked — she walked in,
 * was stopped by the far wall, and walked out — and then she **vanished**,
 * because the pyramid roof is opaque from beneath and nothing fades it. See
 * `Shell.ts`.
 */
export function registerPavilionCollision(collision: CollisionWorld, floor: CastleFloor): void {
  if (floor.index !== TOP_DECK) return;
  collision.kinded('roof pavilion', () =>
    collision.addRectangle(
      floorX(floor, ROOF_PAVILION_X),
      floorZ(floor, ROOF_PAVILION_Z),
      ROOF_PAVILION_HALF_X - PAVILION_HALF_THICKNESS,
      ROOF_PAVILION_HALF_Z - PAVILION_HALF_THICKNESS,
      PAVILION_HALF_THICKNESS,
      BUILDING_BASE_Y + ROOF_PAVILION_ROOF_Y + ROOF_PAVILION_ROOF_HEIGHT / 2,
      false,
      true,
    ),
  );
}

/**
 * **The roof garden's corner turrets are solid** (#462).
 *
 * They stand on the plate's own corners, so half of each one overhangs the edge
 * and half stands on floor a child can walk on — she can get right up beside a
 * turret, and CLAUDE.md's first rule is that anything she can see stops her.
 *
 * **A disc, not a rectangle, and that is what makes it safe.** The pavilion
 * above is four walls round a hollow middle and needs a whole clause of
 * `check:benches` to prove she can never get inside one. A circular collider
 * has no inside to be trapped in: `CollisionWorld` pushes a mover out along the
 * radius from wherever it is, so even a body that somehow started at the centre
 * leaves. That is the reason to prefer one for a round solid, not merely that
 * the turret happens to be round.
 *
 * The radius is the turret's own — `CASTLE_TURRET_FOOTPRINT_RADIUS`, the wider
 * of the flared foot and the overhanging cone, since the cone is what a tall
 * child's hat meets. The spots come from `roofTurretSpots()`, the same list
 * `Shell.ts` draws from and `keepOutsFor` keeps benches off: one footprint,
 * three consumers, `hotel/place.ts`'s shape.
 *
 * Its top is the cone's apex (`ROOF_TURRET_TOP`): a real height, like every
 * solid since 17 Oct 2026, and far over anything she can jump to.
 */
export function registerRoofTurretCollision(
  collision: CollisionWorld,
  floor: CastleFloor,
): void {
  if (floor.index !== TOP_DECK) return;
  for (const spot of roofTurretSpots()) {
    collision.kinded('roof turret', () =>
      collision.addCircle(
        floorX(floor, spot.x),
        floorZ(floor, spot.z),
        CASTLE_TURRET_FOOTPRINT_RADIUS,
        BUILDING_BASE_Y + ROOF_TURRET_TOP,
        false,
        true,
      ),
    );
  }
}

/** Half-thickness of the four walls the pavilion's footprint is built from —
 *  the same 0.2 m the benches and `hotel/place.ts` use, and for the same
 *  `maxSafeStep` reason. The half-extents are inset by it, so the face she
 *  meets is the face she sees. */
const PAVILION_HALF_THICKNESS = 0.2;

/**
 * The facade out in the garden is a solid block with a doorway in it.
 *
 * The doorway leads to a metre and a half of lobby and then a wall, because
 * there is nothing behind it: cross that threshold and the game takes you
 * somewhere else entirely. The back wall is what stops a child who keeps walking
 * during the quarter-second the iris takes to close from ending up inside a
 * solid tower.
 */
function registerFacadeCollision(collision: CollisionWorld): void {
  const west = facadeX(-BUILDING_HALF_X);
  const east = facadeX(BUILDING_HALF_X);
  const north = facadeZ(-BUILDING_HALF_Z);
  const south = facadeZ(BUILDING_HALF_Z);

  // Each to the top of the battlement it carries — a real height, in the
  // leaning castle's own frame (`castleTopY`), far over anything she can reach.
  const wall = (ax: number, az: number, bx: number, bz: number): void => {
    const midX = (ax + bx) / 2;
    const midZ = (az + bz) / 2;
    const top = castleTopY(midX, midZ, midX - BUILDING_CENTRE_X, CASTLE_WALL_HEIGHT + CASTLE_MERLON_HEIGHT, midZ - BUILDING_CENTRE_Z);
    collision.kinded('castle curtain wall', () => collision.addWall(ax, az, bx, bz, FACADE_WALL_COLLIDER_HALF, top, false, true));
  };
  wall(west, north, east, north);
  wall(west, north, west, south);
  wall(east, north, east, south);

  wall(west, south, facadeX(ENTRANCE_MIN_X), south);
  wall(facadeX(ENTRANCE_MAX_X), south, east, south);

  // The back of the lobby.
  const lobbyZ = facadeZ(BUILDING_HALF_Z - 1.8);
  wall(facadeX(ENTRANCE_MIN_X), lobbyZ, facadeX(ENTRANCE_MAX_X), lobbyZ);
}

/** Half the curtain wall's collider thickness — {@link registerFacadeCollision}'s, which the roof meets. */
const FACADE_WALL_COLLIDER_HALF = 0.3;
/** The roof deck's tiles: about this square, so each one's top sits on the deck's leaning plane. */
const FACADE_ROOF_TILE = 2;

/**
 * **The roof garden the park sees is a floor.**
 *
 * The facade's courtyard is walled in all round to the battlement and roofed
 * by the roof garden's paving, drawn over the whole inside of the curtain wall
 * at `CASTLE_WALL_HEIGHT` (`Shell.ts`'s `buildCastleRoofGarden`). Its walls
 * stood to `Infinity` once, so nothing ever got above them; with real tops
 * (17 Oct 2026) the jet pack flies over them — 9.4 m against its 12 m — and the
 * paving had no solid at all: she fell through the deck she could see into a
 * courtyard walled in on every side, and with the pack off would have stayed
 * there.
 *
 * Tiles about 2 m square over the inside of {@link registerFacadeCollision}'s
 * walls, flush with their inner faces, each banded from the deck's underside to
 * its top at the tile's middle in the castle's own leaning frame
 * (`castleTopY`) — on the same plan as the walls, which is where the courtyard
 * is sealed. Banded, so no route lattice stamps them: nine metres up,
 * nobody walks.
 */
function registerFacadeRoofCollision(collision: CollisionWorld): void {
  const innerX = BUILDING_HALF_X - FACADE_WALL_COLLIDER_HALF;
  const innerZ = BUILDING_HALF_Z - FACADE_WALL_COLLIDER_HALF;
  const across = Math.max(1, Math.round((2 * innerX) / FACADE_ROOF_TILE));
  const along = Math.max(1, Math.round((2 * innerZ) / FACADE_ROOF_TILE));
  const halfX = innerX / across;
  const halfZ = innerZ / along;
  collision.kinded('castle roof deck', () => {
    for (let i = 0; i < across; i += 1) {
      for (let j = 0; j < along; j += 1) {
        const localX = -innerX + (2 * i + 1) * halfX;
        const localZ = -innerZ + (2 * j + 1) * halfZ;
        const x = facadeX(localX);
        const z = facadeZ(localZ);
        const top = castleTopY(x, z, localX, CASTLE_WALL_HEIGHT, localZ);
        const base = castleTopY(x, z, localX, CASTLE_WALL_HEIGHT - BUILDING_SLAB, localZ);
        collision.addBox(x, z, halfX, halfZ, 0, 0, top, false, true, base);
      }
    }
  });
}

/**
 * **The four corner turrets are solid** (issue #549).
 *
 * The facade above is a 24 x 18 m rectangle, and the towers stand *outside* it:
 * their axes sit half a wall thickness beyond each corner and their flared feet
 * bulge 2.21 m further out again. So there was about **2.1 m of drawn stone at
 * each of four corners with nothing behind it**, and a child walked into a
 * turret and came out the other side. Measured before the fix, on 48 bearings
 * at two strides: a player-sized body reached **0.60 m** from the axis of a
 * 2.214 m turret, on all four.
 *
 * Nobody saw it because nothing was missing from a list — `CASTLE_TOWERS`
 * existed and was correct, `slide/plan.ts` routed around it properly, and the
 * procgen invariant measured it. The collision world simply had never been told
 * the towers were there. That is CLAUDE.md's opening rule and its stated cause:
 * scenery built with no collider at all.
 *
 * **A disc, not a rectangle, and that is what makes it safe** — the same
 * argument {@link registerRoofTurretCollision} makes, and it is a property of
 * `CollisionWorld` rather than a preference. `addRectangle` is four walls round
 * a hollow middle and a mover inside one is never pushed out; a circle has no
 * inside to be trapped in, because `resolve()` pushes radially outward from
 * wherever the mover is and shoves it off dead centre rather than dividing by
 * zero. So there is no "is the interior enterable and leavable?" question to
 * answer here: it is leavable by construction.
 *
 * **The radius is the tower body's own flared foot, read off {@link CASTLE_TOWERS}**
 * — one owner for the mesh, the slide's routing and this collider, so a turret
 * that is moved or re-flared takes its collision with it.
 *
 * Deliberately **not** `CASTLE_TURRET_FOOTPRINT_RADIUS` (2.45), which
 * {@link registerRoofTurretCollision} uses, and the reason is measured off the
 * built meshes rather than argued:
 *
 * | mesh | height span | max radius |
 * | --- | --- | --- |
 * | `tower-bodies` | y 0.73 - 11.33 | **2.2140** |
 * | `tower-roofs`  | y 11.33 - 15.53 | 2.4500 |
 *
 * 2.45 is the *cone's* radius and the cone starts **10.6 m above the tower's
 * base** — ten metres over a child's head. At every height she can occupy the
 * drawn stone is 2.214 or less, so a 2.45 collider would hold her 0.236 m off
 * visible stone: an invisible wall, which is the same mesh-versus-collider
 * disagreement issue #562 is about, pointed the other way. Walking through
 * stone is the worse fault; standing away from it is still a fault.
 *
 * `CASTLE_TOWERS[i].radiusBottom` is not a recomputation of
 * `TOWER_RADIUS * TOWER_BASE_FLARE` — it is the field where that product is
 * published once, and the same data `Shell.ts` composes the instance matrices
 * from. Measured: the drawn `tower-bodies` mesh's max radius is 2.2140, equal
 * to `radiusBottom` exactly.
 *
 * **The shaft is a 16-segment cylinder, so the collider takes the
 * circumradius**, which is what keeps a circular collider from ever sitting
 * *inside* the drawn surface: the flats of a 16-gon lie at `cos(pi/16)` =
 * 0.98079 of the circumradius, so she is held at most 43 mm proud of a flat
 * face and never inside one. That is the general rule for a faceted solid of
 * revolution, and worth applying to the next one.
 *
 * ## One radius at every height, and why `topIsAbsolute` is not the answer here
 *
 * The obvious worry is that the stone she meets at head height is not the stone
 * at her feet, which is exactly what `topIsAbsolute` exists for. Measured off
 * the built `tower-bodies` mesh, the shaft has just two vertex rings:
 *
 * | ring | drawn radius |
 * | --- | --- |
 * | y 0.73 (its foot) | **2.2140** |
 * | y 11.33 (its top) | 2.0500 |
 *
 * So it is a plain linear taper that gets **narrower** with height, and the
 * widest stone at any height a child can occupy is the one at her feet. Her
 * head at ~1.6 m stands at y 2.33, where the shaft is 2.189 — so a single
 * collider at 2.214 never admits her inside drawn stone at any height, and
 * holds her at most **25 mm** proud of it at head height.
 *
 * `topIsAbsolute` answers the opposite shape — a prop solid to feet on the
 * floor and air to feet mid-jump, or a top she can stand on (`hotel/place.ts`).
 * There is no reachable height band here where the right answer differs, so a
 * banded collider would be machinery with nothing to do.
 *
 * Its top is the tip of the 4.2 m cone on the 10.6 m body, in the castle's own
 * leaning frame (`castleTopY`): a real height, like every solid since 17 Oct
 * 2026, and nothing a 1.28 m jump apex comes near.
 */
function registerCastleTowerCollision(collision: CollisionWorld): void {
  for (const tower of CASTLE_TOWERS) {
    // The roof cones sit on top of the bodies and share their axis, so the body
    // alone is the whole footprint a child can walk into.
    if (!tower.name.startsWith('tower-body-')) continue;
    // `radiusBottom` is `CASTLE_TURRET_BASE_RADIUS`, which the drawn shaft is
    // also built from — one owner, so the two cannot drift. Its top is the tip
    // of the cone on it, in the castle's own frame.
    const top = castleTopY(tower.x, tower.z, tower.localX, TOWER_HEIGHT + TOWER_ROOF_HEIGHT, tower.localZ);
    collision.kinded('castle tower', () => collision.addCircle(tower.x, tower.z, tower.radiusBottom, top, false, true));
  }
}
