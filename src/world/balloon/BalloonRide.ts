import { CylinderGeometry, Group, Mesh, Object3D, Quaternion, Vector3, type PerspectiveCamera } from 'three';
import {
  BALLOON_BASKET_HALF_WIDTH,
  BALLOON_COMPANION_SPOT,
  BALLOON_FLOOR_TOP,
  BALLOON_HER_SPOT,
  BALLOON_RIM_TOP,
  createHotAirBalloon,
  type HotAirBalloonHandle,
  BALLOON_HEIGHT,
  BALLOON_THROAT_Y,
} from '../../art/models/hotAirBalloon';
import { addOutline, solid as castsShadow, toonMaterial } from '../../art/style/materials';
import { boarded, BOARDS_X, planked } from '../../art/style/planks';
import { PLAYER_RADIUS } from '../../core/constants';
import { angleDelta, clamp01, damp, lerp, smoothstep } from '../../core/mathUtils';
import { PALETTE } from '../../core/palette';
import { RideCamera } from '../../core/RideCamera';
import type { FrameContext, GameSystem } from '../../core/types';
import { companionBehind, type CompanionSeat, type Player, type RideHolder } from '../../entities/Player';
import type { Mover, Physics } from '../../physics/Physics';
import { highlightObject, type HighlightTarget } from '../highlight';
import { pressAction, pressZone, type InteractZone } from '../interact';
import type { StallProp } from '../../minigames/types';
import { TICKET_BOOTH_STAND } from '../ticketBooth/dimensions';
import { createTicketBoothProp } from '../ticketBooth/prop';
import { BOOTH_FACING, boothStand } from '../ticketBooth/spots';
import type { ModelThing } from '../../ui/thingIcon';
import { LIFT_COMPANION_BACK } from '../liftCompanion';
import { PARK_BOUNDARY } from '../boundary';
import { altitudeAt, liftFromGround, terrainHeight } from '../terrain';
import { faceOnGround, upFor } from '../up';
import { BALLOON_EYE, BALLOON_EYE_YAW, BALLOON_LENS } from './eye';
import { BalloonFlight, SQUARES_UP_SECONDS } from './BalloonFlight';
import { CRUISE_HEIGHT, planRoute, type BalloonRoute, type ObstacleTops } from './route';
import { BurnerFire, HEARD_WITHIN } from './BurnerFire';
import { Chute, HER_CHUTE } from './Chute';
import type { HerPack } from './herPack';
import type { FallenChute, ParachuteJump, ParachuteStart, PetChuteLink } from './ParachuteJump';
import { PARACHUTE } from './parachutePart';
import { BalloonFriend } from './friend';
import { BalloonViews, type BalloonView } from './views';
import { DECK_HEIGHT, DECK_RADIUS, type BalloonSite } from './site';
import { buildStones } from './steppingStones';
import type { Actor, ParkPlayers } from '../players';
import { aboard, lookWith, Riders, type Boarding } from '../rides/aboard';

/**
 * **The hot air balloon ride** — Jim, 19 Dec 2026: *"hot air balloon rides.
 * This should ride at a low altitude around the park, giving views of the park
 * all over, and passing somewhat over the park bounds. The balloon should have
 * a loosely woven basket that can be seen through and be first-person. Like
 * elsewhere, the transition to first-person should be a camera sweep."*
 *
 * A launch deck on open lawn (`site.ts` chose where), solid, with the balloon
 * standing on it — the basket and the envelope each solid too, wherever they
 * are. "Ride Balloon" on the basket: she walks to its side and hops in over
 * the rim, the view comes in close on her and sweeps into her eyes (`Game`,
 * the Skyride's `RideGlide`), and up it goes: straight up off the deck, round
 * the park and out past its wall three times (`route.ts`), and straight down
 * onto the deck again, flown by its burner, its vent and the wind
 * (`BalloonFlight.ts`), where the view sweeps back out of her eyes as she hops
 * out. One of her pets stands in the basket beside her; the rest ride in her
 * backpack (`Player.beginRide`'s rule).
 *
 * "Let me off" (Escape, B, the ✕) puts her down on the deck at
 * once, behind the iris, and the balloon is back on it.
 *
 * **Jump** (Space, A, the on-screen button, which turns into a parachute up
 * here — or, where there is no such button, E or Y on the "Use parachute" chip) once it is {@link JUMP_FROM_HEIGHT} up: she leaps out over the front
 * and floats down under a parachute, her pets under theirs
 * (`ParachuteJump.ts`; Jim, 21 Dec 2026). The balloon carries on round empty
 * and comes back down onto its deck as it always does.
 */

/** How long the balloon waits on the deck for the other child to get in beside her, seconds. */
const FRIEND_WAIT = 12;
/** How far to one side of the first child the other is put down on the deck, metres. */
const FRIEND_ASIDE = 1.4;
/** How high the basket must be before she may jump out, metres over the ground: room for the chute to open. */
export const JUMP_FROM_HEIGHT = 5;
/** `/parachute` jumps her out on its own once the basket is up at this share of its cruise height… */
const AUTO_JUMP_HEIGHT = CRUISE_HEIGHT - 1;
/** …and over the park this far in from its wall, metres, so she floats down over the park. */
const AUTO_JUMP_INSIDE = 14;
/** Her parachute is fetched once she is this near the deck, metres: long before she can jump. */
const FETCH_WITHIN = 30;

/** Her pace walking to the basket's side, metres a second, and the longest it takes. */
const STEP_TO_THE_BASKET_SPEED = 3.2;
const STEP_TO_THE_BASKET_LONGEST = 1;
/** Her hop over the rim, seconds, and how high it lifts her over the straight line, metres. */
const HOP_SECONDS = 0.7;
const HOP_LIFT = BALLOON_RIM_TOP + 0.2;
/**
 * **How long the view takes from close on her, in the basket, into her eyes**,
 * seconds (`Game`'s glide) — and so how long the balloon waits on the deck for
 * it before it lifts.
 */
export const BALLOON_INTO_HER_EYES_SECONDS = 1.1;
/** Home, how long she stands on in the basket while the view draws out of her eyes, seconds, before she hops out. */
const STAND_ON_SECONDS = SQUARES_UP_SECONDS;
/** How far from the deck's middle she stands to get in and lands getting out, metres: clear of the basket. */
const BESIDE_THE_BASKET = BALLOON_BASKET_HALF_WIDTH + PLAYER_RADIUS + 0.35;
/** How much of the basket's lean her eyes take: enough to feel it, and never sickening. */
const EYES_LEAN = 0.3;
/** How quickly the vent's lid lifts and falls, seconds. */
const VENT_HALF_LIFE = 0.12;
/** The balloon rocks on its deck while she is this near, metres. */
const ROCKS_WITHIN = 90;
/** Seconds the balloon waits where it was let go before it is back on the deck — the iris is shut by then. */
const BACK_ON_THE_DECK_AFTER = 0.8;

/** How far through getting in she is, for the camera (`Game`): her walk and hop (`climb`), then the view into her eyes (`intoEyes`). */
export interface BalloonBoardingShot {
  climb: number;
  intoEyes: number;
}

type Phase = 'parked' | 'in' | 'flying' | 'out';

const _tmp = /* @__PURE__ */ new Vector3();
const _turn = /* @__PURE__ */ new Quaternion();
const _level = /* @__PURE__ */ new Quaternion();
const _stand = /* @__PURE__ */ new Object3D();
// flat-ok: the yaw's own frame, that up is turned onto to read a heading
const _Y = /* @__PURE__ */ new Vector3(0, 1, 0);
/** The eye's own half turn in the basket. */
const _about = /* @__PURE__ */ new Quaternion().setFromAxisAngle(_Y, BALLOON_EYE_YAW);


/**
 * **The balloon's chip is a picture of the balloon** (`ui/thingIcon.ts`) —
 * envelope, basket and all, from the builder the ride itself is built with.
 */
const BALLOON_THING: ModelThing = {
  kind: 'model',
  id: 'ride:hotAirBalloon',
  build: createHotAirBalloon,
  view: { yaw: 0.6, pitch: 0.15 },
};

export class BalloonRide implements GameSystem {
  readonly name = 'hotAirBalloon';
  readonly group = new Group();
  /** Where the deck stands. */
  readonly site: BalloonSite;
  /** The deck's radius, metres. */
  readonly deckRadius = DECK_RADIUS;
  rideView: RideCamera | null = null;
  /**
   * In (`true`, as she starts to get in), or out: `home` when the balloon
   * brought her back and she is getting out on the deck, seen close (`Game`
   * glides out of her eyes); not when she is let go.
   */
  onRideChange: ((riding: boolean, home: boolean) => void) | null = null;
  /** The view has been cut to another ({@link BalloonViews}): from her eyes, to them, or between two from outside. */
  onViewCut: (() => void) | null = null;
  /** She has jumped out ({@link jumpOut}): `Game` takes the view out of her eyes onto her, floating down. */
  onJumpOut: (() => void) | null = null;

  private readonly balloon: HotAirBalloonHandle;
  /** The burner's flame, light and roar. */
  private readonly fire: BurnerFire;
  /** Its ticket booth, beside the deck. */
  private readonly booth: StallProp;
  /** Is its gas on. */
  private burning = false;
  /** How far open its vent is, 0 to 1. */
  private vent = 0;
  /** How far into the evening it is, 0 to 1: `World` says, every frame. */
  nightFactor = 0;
  /** What a tap picks the balloon by: the basket and the envelope, each by its own box — not the air between and beside them. */
  private readonly pickParts: readonly HighlightTarget[];
  private readonly physics: Physics;
  private readonly views: BalloonViews;
  /** How it is flying, for {@link views}. */
  private readonly flying: { root: Group; velocity: Vector3; height: number; blast: boolean; secondsLeft: number; along: number };
  private readonly movers: Mover[] = [];
  private readonly obstacles: ObstacleTops;
  /** The eye in the basket (`eye.ts`: above the rim and leant out), turned to face the camera's convention (the Skyride's `buildCar`). */
  private readonly eye = new Group();
  private readonly deckTop: Vector3;
  /** Who is playing: either child may ride, one at a time (first come, first served: the basket has one place for a child). */
  private readonly who = new Riders();
  /** The child it has: from her press until she is on her feet again, down on the deck or under her parachute. */
  private rider: Actor | null = null;
  /** What her screen is told while she is in the basket (`rides/aboard.ts`). */
  private boarding: Boarding | null = null;

  /** The child it has, or else player one. */
  private get player(): Player | null {
    return (this.rider ?? this.who.first)?.player ?? null;
  }

  /** Whether what `Game` is told of (her camera in and out, the cuts, the jump) is player one's to be told. */
  private get firsts(): boolean {
    return (this.rider?.index ?? 0) === 0;
  }
  private route: BalloonRoute | null = null;
  /** What moves it: on its deck, and round the park. */
  private flightNow: BalloonFlight;
  private phase: Phase = 'parked';
  /** The basket's yaw, radians. */
  private yaw: number;
  /** Seconds until a let-go balloon is put back on the deck; 0 when it is not waiting. */
  private backOnTheDeckIn = 0;
  private readonly boardingNow: BalloonBoardingShot = { climb: 0, intoEyes: 0 };
  private move: { t: number; walk: number; readonly from: Vector3; readonly edge: Vector3; readonly to: Vector3 } | null = null;
  private viewSize: { width: number; height: number } | null = null;
  /** Her line, for the parachutes ({@link attachParade}). */
  private pets: PetChuteLink | null = null;
  /** The other child, stood in the basket beside her, with her own parachute (`friend.ts`). Made with the ride; nothing of it is built until a second child gets in. */
  private readonly friend: BalloonFriend;
  /** How long the balloon has waited on the deck for the other child to get in beside her, seconds. */
  private waitedForFriend = 0;
  /** The children whose own hop button is on the screen wearing its parachute (`PlayerHalves`): each has no "Use parachute" chip then. */
  readonly jumpButtons = new Set<Player>();
  /** Her jump, from the leap until she is on her feet. */
  private jump: ParachuteJump | null = null;
  /** Her parachute, packed until she jumps: made with the ride, so its shaders are ready before she does. */
  private readonly chute = new Chute(HER_CHUTE);
  /** Her pack, made once the parachute has been fetched ({@link fetchParachute}). */
  private pack: HerPack | null = null;
  /** The chutes of a landed jump, coming down over whoever hung from them ({@link Chute.fall}). */
  private falling: FallenChute[] = [];
  /** True once she has jumped out: the balloon flies on round empty. */
  private empty = false;
  /** Boarded by `/parachute`: jump out on her own, high over the park. */
  private jumpWhenHigh = false;

  constructor(physics: Physics, site: BalloonSite, obstacles: ObstacleTops) {
    this.physics = physics;
    this.friend = new BalloonFriend(this.group, physics);
    this.views = new BalloonViews(physics);
    this.views.onCut = () => {
      // Of the other child riding on alone, nothing is the first's to see.
      if (this.firsts && !this.empty) this.onViewCut?.();
    };
    this.site = site;
    this.obstacles = obstacles;
    this.yaw = site.facing;
    this.group.name = 'hotAirBalloon';

    // The deck: a low round of planks, one easy step up, solid as drawn.
    const deckGround = terrainHeight(site.x, site.z);
    const sunk = 0.18;
    const deckGeometry = new CylinderGeometry(DECK_RADIUS, DECK_RADIUS + 0.08, DECK_HEIGHT + sunk, 32, 1);
    deckGeometry.translate(0, (DECK_HEIGHT - sunk) / 2, 0);
    const deck = new Mesh(boarded(deckGeometry, BOARDS_X), planked(toonMaterial(PALETTE.woodLight)));
    deck.name = 'hotAirBalloon:deck';
    deck.position.set(site.x, deckGround, site.z);
    faceOnGround(deck, site.facing);
    addOutline(deck, 0.02);
    this.group.add(castsShadow(deck));
    physics.solid(deck, 'hull', 'balloon deck');
    this.deckTop = liftFromGround(site.x, site.z, DECK_HEIGHT);

    const [boothX, boothZ] = site.booth;
    this.booth = createTicketBoothProp('hotAirBalloon');
    this.booth.root.position.set(boothX, terrainHeight(boothX, boothZ), boothZ);
    faceOnGround(this.booth.root, BOOTH_FACING);
    this.group.add(this.booth.root);
    this.booth.root.updateMatrixWorld(true);
    this.booth.addSolids(physics);
    if (site.stones.length > 0) this.group.add(buildStones(site.stones));

    this.group.add(this.chute.root);
    this.balloon = createHotAirBalloon();
    this.group.add(this.balloon.root);
    this.fire = new BurnerFire(this.balloon);
    this.flying = { root: this.balloon.root, velocity: new Vector3(), height: 0, blast: false, secondsLeft: 0, along: 0 };
    this.pickParts = [highlightObject(this.balloon.basket), highlightObject(this.balloon.envelope)];
    this.eye.position.set(BALLOON_EYE.x, BALLOON_EYE.y, BALLOON_EYE.z);
    this.balloon.basket.add(this.eye);
    this.flightNow = this.onItsDeck();
    this.placeBalloon();
    // The basket and the envelope are each solid as drawn, and go where they go.
    this.balloon.root.updateMatrixWorld(true);
    this.movers.push(physics.movingSolid(this.balloon.basket, 'hull', 'balloon basket'));
    this.movers.push(physics.movingSolid(this.balloon.envelope, 'hull', 'balloon envelope'));
    this.movers.push(physics.movingSolid(this.balloon.burnerRig, 'hull', 'balloon burner'));
  }

  attachPlayer(player: Player): void {
    this.who.attachFirst(player);
  }

  /** The park's list of players, once: whoever asks is the one who rides. */
  attachPlayers(players: ParkPlayers): void {
    this.who.attach(players);
  }

  /** Her line, which jumps out with her under parachutes of its own (`Parade.carryUnderChutes`). */
  attachParade(pets: PetChuteLink): void {
    this.pets = pets;
  }

  /** The window's size, for the eye's lens — kept for when the eye is made. */
  resize(width: number, height: number): void {
    this.viewSize = { width, height };
    this.rideView?.resize(width, height);
    this.views.resize(width, height);
  }

  /** True from the moment she starts to get in until she is out — or has jumped out. */
  get isRiding(): boolean {
    return this.hasHer && this.firsts;
  }

  /** The same, whichever child it is. */
  private get hasHer(): boolean {
    return this.phase !== 'parked' && !this.empty;
  }

  /**
   * Is the on-screen jump button there, wearing its parachute? Then that is
   * the one way out she is shown, and there is no chip (Jim, 26 Dec 2026:
   * *"we have two buttons to jump out. It should only be one"*). `Game` says,
   * from `ScreenControls`, every frame.
   */
  jumpButtonOnScreen = false;

  /** A selfie is being taken: she is seen through her own eyes and no other way until it is over. */
  set eyesOnly(only: boolean) {
    this.views.eyesOnly = only;
  }

  /** The camera the ride is seen through while it flies: her eyes, or one from outside. */
  get viewCamera(): PerspectiveCamera | null {
    return this.views.view === 'eyes' ? (this.rideView?.camera ?? null) : this.views.camera;
  }

  /** Is she to be drawn: in every view but her own eyes. */
  get showsHer(): boolean {
    return this.views.view !== 'eyes';
  }

  /** Which view it is, for an instrument. */
  get view(): BalloonView {
    return this.views.view;
  }

  /** May she jump out now? In the basket, flying, high enough up for the chute, and the chute here ({@link PARACHUTE}). */
  get canJumpOut(): boolean {
    if (this.phase !== 'flying' || this.empty || !this.player?.riding || !this.pack) return false;
    const at = this.balloon.root.position;
    return altitudeAt(at.x, at.y, at.z) >= JUMP_FROM_HEIGHT;
  }

  /** True from her leap until she is on her feet again. */
  get parachuting(): boolean {
    return this.jump?.active ?? false;
  }

  /** Whether it is `player` who floats down: a press on the park steers her own parachute and never another child's. */
  parachutes(player: Player): boolean {
    return (this.parachuting && this.player === player) || this.friend.parachutes(player);
  }

  /** Her jump while it lasts, for an instrument; null otherwise. */
  get parachute(): ParachuteJump | null {
    return this.jump;
  }

  /** A tap on the park while she floats down: steer for there. */
  steerParachuteTo(x: number, z: number, player: Player | null = this.player): void {
    if (player && this.friend.parachutes(player)) this.friend.steerTo(x, z);
    else this.jump?.steerTo(x, z);
  }

  /** How far through getting in she is, for the camera — null unless she is getting in. */
  get boardingShot(): Readonly<BalloonBoardingShot> | null {
    return this.phase === 'in' ? this.boardingNow : null;
  }

  /** Where it goes, measured on first ask — for instruments as well as the ride. */
  plannedRoute(): BalloonRoute {
    this.route ??= planRoute(this.site.x, this.site.z, DECK_HEIGHT, this.obstacles);
    return this.route;
  }

  /** What moves it, for an instrument. */
  get flight(): BalloonFlight {
    return this.flightNow;
  }

  private get holder(): RideHolder {
    return this.who.shared ? this.withFriend : this.withPet;
  }

  /** With two playing the place beside her in the basket is the other child's: her pets ride in her backpack. */
  private readonly withFriend: RideHolder = { holding: 'the hot air balloon', letGo: () => this.letHerOff(), companion: 'in her backpack' };

  /** Whoever rides the balloon is held by this — and let go by being put down on the deck now. */
  private readonly withPet: RideHolder = {
    holding: 'the hot air balloon',
    letGo: () => this.letHerOff(),
    // Her companion stands in the basket beside her; the rest ride in her backpack.
    companion: { beside: (seat) => this.companionSpot(seat) },
  };

  /**
   * Her companion's place this frame: at her heels across the deck as she walks
   * to the basket, then in the basket beside her — it hops in as she does, and
   * stays in until she is down on the deck again.
   */
  private companionSpot(seat: CompanionSeat): boolean {
    const player = this.player;
    if (!player || this.phase === 'parked') return false;
    if (this.phase === 'in' && this.move !== null && this.move.t < this.move.walk) return companionBehind(player, LIFT_COMPANION_BACK, seat);
    const basket = this.balloon.basket;
    basket.updateMatrixWorld();
    basket.localToWorld(_tmp.set(BALLOON_COMPANION_SPOT.x, BALLOON_FLOOR_TOP, BALLOON_COMPANION_SPOT.z));
    seat.x = _tmp.x;
    seat.y = _tmp.y;
    seat.z = _tmp.z;
    seat.facing = this.yaw;
    basket.getWorldQuaternion(seat.turn);
    return true;
  }

  /**
   * **"Ride Balloon"** on the basket, while it stands on the deck — the rainbow
   * round the whole balloon, the chip pressed as every other is. A tap picks it
   * on the basket or the envelope, never on the grass beside the basket under
   * the envelope's overhang ({@link InteractZone.pickParts}).
   */
  interactZones(by?: Actor): InteractZone[] {
    const asks = this.who.or(by);
    // The other child, stood in the basket beside the first: her own "Use parachute".
    if (asks && this.friend.has(asks.player)) return this.mayJump(asks.player) ? [this.friendZone(asks.player)] : [];
    // Up in the basket: the chips of the child who is in it, and nobody else's.
    if (this.canJumpOut) return asks === (this.rider ?? this.who.first) ? [this.flyingZone()] : [];
    // On the deck: offered to either child; and while the first is getting in, to the other, who may get in beside her.
    if (!(asks && this.roomBeside(asks)) && (this.phase !== 'parked' || this.backOnTheDeckIn > 0 || this.rider)) return [];
    const stand = this.besideTheBasket(_tmp);
    return [
      {
        id: 'hotAirBalloon-basket',
        label: 'Balloon',
        x: this.site.x,
        y: this.deckTop.y,
        z: this.site.z,
        pickRadius: BALLOON_BASKET_HALF_WIDTH * 1.5,
        standX: stand.x,
        standZ: stand.z,
        standY: stand.y,
        standRadius: DECK_RADIUS + 1.5,
        verb: 'Ride',
        highlight: highlightObject(this.balloon.root),
        pickParts: this.pickParts,
        actions: () => pressAction('Ride Balloon', (who) => this.requestBoard({}, who), 'balloon', BALLOON_THING),
        // Whoever presses is the one who rides: nothing under it is player one's alone.
        everyone: true,
      },
      this.boothZone(),
    ];
  }

  /** The views, fitted to the shape of her picture: her half, or the whole screen. */
  private readonly fitViews = (shape: number): void => {
    this.rideView?.resize(shape, 1);
    this.views.resize(shape, 1);
  };

  /** May `her` get in beside the child whose flight it is? Two playing, that child still getting in, and the place beside her free. */
  private roomBeside(her: Actor): boolean {
    return this.who.shared && this.rider !== null && her !== this.rider && this.phase === 'in' && !this.friend.busy && !her.player.riding;
  }

  /** Into the basket beside her: carried with it, with her own parachute, and put down on the deck as she is. */
  private sitBeside(her: Actor): boolean {
    this.friend.board(her, {
      holding: this.withPet.holding,
      vehicle: this.balloon.root,
      fit: this.fitViews,
      seat: (at, turn) => {
        const basket = this.balloon.basket;
        basket.updateMatrixWorld();
        basket.localToWorld(at.set(BALLOON_COMPANION_SPOT.x, BALLOON_FLOOR_TOP, BALLOON_COMPANION_SPOT.z));
        basket.getWorldQuaternion(turn);
        return this.yaw;
      },
      exit: () => {
        // On the deck, a step to one side of where the first child is put down.
        const at = this.besideTheBasket(_tmp);
        const side = this.site.facing + Math.PI / 2;
        return { x: at.x + Math.sin(side) * FRIEND_ASIDE, y: at.y, z: at.z + Math.cos(side) * FRIEND_ASIDE, facing: this.site.facing };
      },
    });
    this.views.outsideOnly = true;
    return true;
  }

  /** Is the other child on the deck, with the place beside the one getting in still free? The balloon waits a little for her. */
  private get friendComing(): boolean {
    if (!this.who.shared || this.friend.busy || this.waitedForFriend > FRIEND_WAIT) return false;
    const all = this.who.all;
    for (let i = 0; i < all.length; i += 1) {
      const { player } = all[i]!;
      if (all[i] !== this.rider && !player.riding && Math.hypot(player.position.x - this.site.x, player.position.z - this.site.z) < DECK_RADIUS + 2) return true;
    }
    return false;
  }

  /** May `player` jump out now: whichever of the two in the basket she is. */
  mayJump(player: Player): boolean {
    if (this.friend.has(player)) return this.friend.mayJump(this.phase === 'flying' && this.highEnough);
    return this.canJumpOut && this.player === player;
  }

  private get highEnough(): boolean {
    const at = this.balloon.root.position;
    return altitudeAt(at.x, at.y, at.z) >= JUMP_FROM_HEIGHT;
  }

  /** "Use parachute" for the other child in the basket: her own jump, by her chip or her own jump button. */
  private friendZone(player: Player): InteractZone {
    const { x, y, z } = player.position;
    return {
      id: 'hotAirBalloon-jump',
      label: 'Balloon',
      x,
      y,
      z,
      pickRadius: 0.1,
      standX: x,
      standY: y,
      standZ: z,
      selectRank: 1,
      selectableWhileRiding: true,
      unringed: true,
      everyone: true,
      // Her hop button on the screen, wearing its parachute, is the one way out she is shown where she has one.
      actions: () => {
        const button = player === this.who.first?.player ? this.jumpButtonOnScreen : this.jumpButtons.has(player);
        return button ? [this.changeView] : [...pressAction('Use parachute', () => this.friendJumps(), 'parachute'), this.changeView];
      },
    };
  }

  /** "Change view", for whichever of the two presses it: two in the basket have the one picture between them. */
  private readonly changeView = { id: 'view', label: 'Change view', glyph: 'eye' as const, second: true as const, run: () => this.views.press(this.flying) };

  /** The other child jumps out of the basket under her own parachute. */
  friendJumps(): boolean {
    const player = this.friend.by?.player;
    if (!player || !this.mayJump(player)) return false;
    const basket = this.balloon.basket;
    basket.updateMatrixWorld();
    const feet = basket.localToWorld(new Vector3(BALLOON_COMPANION_SPOT.x, BALLOON_FLOOR_TOP, BALLOON_COMPANION_SPOT.z));
    return this.friend.jumpOut({ physics: this.physics, drawn: this.obstacles }, this.jumpStart(feet));
  }

  /** How a jump out of the basket starts, from `feet` on its floor. */
  private jumpStart(feet: Vector3): ParachuteStart {
    const { velocity } = this.flying;
    return {
      feet,
      facing: this.yaw,
      carried: velocity,
      basket: {
        velocity,
        toWorld: (point) => {
          this.balloon.basket.updateWorldMatrix(true, false);
          return this.balloon.basket.localToWorld(point);
        },
      },
      gap: (at) => this.gapTo(at),
    };
  }

  /** The booth's window: the same ride as the basket's own chip. */
  private boothZone(): InteractZone {
    const [x, z] = this.site.booth;
    const [standX, standZ] = boothStand(this.site.booth);
    return pressZone(
      { id: 'hotAirBalloon-booth', label: 'Balloon', x, y: terrainHeight(x, z), z, pickRadius: TICKET_BOOTH_STAND, standX, standZ, verb: 'Ride', highlight: highlightObject(this.booth.root), everyone: true },
      (who) => this.requestBoard({}, who),
      'balloon',
      'Ride Balloon',
      () => BALLOON_THING,
    );
  }

  /**
   * **"Use parachute"** and **"Change view"**, up in the basket, exactly while
   * she can jump — Jim, 25 Dec 2026: *"show a hint like 'e' to use parachute (or
   * buttons etc) when in the hot-air balloon"*, and 26 Dec, the views. Chips
   * like every other, so a finger, a mouse, the keys and a controller each have
   * both. The parachute's is only where the jump button is not on the screen
   * ({@link jumpButtonOnScreen}): never both.
   */
  private flyingZone(): InteractZone {
    const { x, y, z } = this.player!.position;
    return {
      id: 'hotAirBalloon-jump',
      label: 'Balloon',
      x,
      y,
      z,
      pickRadius: 0.1,
      standX: x,
      standY: y,
      standZ: z,
      selectRank: 1,
      selectableWhileRiding: true,
      unringed: true,
      // Only ever built for the child in the basket ({@link interactZones}).
      everyone: true,
      actions: () => {
        if (!this.canJumpOut) return [];
        // Her own jump button on the screen is the one way out she is shown: player one's is the page's, another child's her pane's.
        const button = this.firsts ? this.jumpButtonOnScreen : this.player !== null && this.jumpButtons.has(this.player);
        return button ? [this.changeView] : [...pressAction('Use parachute', () => this.jumpOut(), 'parachute'), this.changeView];
      },
    };
  }

  /**
   * **In she gets** — from the chip, the `/balloon` deep link or `check:exits`
   * (`World.boardStallRide`). From off the deck she is stood beside the basket
   * first, so she is seen getting in from it.
   */
  requestBoard(options: { readonly jumpWhenHigh?: boolean } = {}, by?: Actor): boolean {
    const her = this.who.or(by);
    // The other child is getting in: in beside her. Else first come, first served.
    if (this.rider) return her !== null && this.roomBeside(her) && this.sitBeside(her);
    const player = her?.player;
    if (!her || !player || player.riding || this.phase !== 'parked' || this.jump) return false;
    this.rider = her;
    this.jumpWhenHigh = options.jumpWhenHigh === true;
    this.empty = false;
    if (this.backOnTheDeckIn > 0) this.park();
    const stand = this.besideTheBasket(new Vector3());
    if (Math.hypot(player.position.x - this.site.x, player.position.z - this.site.z) > DECK_RADIUS + 2) {
      player.teleportTo(stand.x, stand.y, stand.z, this.site.facing + Math.PI);
    }
    this.plannedRoute();
    if (!this.rideView) {
      this.rideView = new RideCamera({ ...BALLOON_LENS });
      this.rideView.mountOn(this.eye, { x: 0, y: 0, z: 0 });
      if (this.viewSize) this.rideView.resize(this.viewSize.width, this.viewSize.height);
    }
    const from = player.position.clone();
    const to = this.herFeet(new Vector3());
    const walk = Math.min(STEP_TO_THE_BASKET_LONGEST, Math.hypot(stand.x - from.x, stand.z - from.z) / STEP_TO_THE_BASKET_SPEED);
    this.move = { t: 0, walk, from, edge: stand, to };
    this.boardingNow.climb = 0;
    this.boardingNow.intoEyes = 0;
    this.phase = 'in';
    this.waitedForFriend = 0;
    this.views.outsideOnly = false;
    player.beginRide(this.holder);
    lookWith(this.rideView, her, this.who.shared);
    // The balloon is the vehicle. Seen getting in by her own camera: the ride's has her picture once it flies (`fly`).
    this.boarding = aboard.board(her, { camera: null, vehicle: this.balloon.root, showsHer: true, end: () => this.endRide(), fit: this.fitViews });
    if (this.firsts) this.onRideChange?.(true, false);
    this.rideView.board();
    return true;
  }

  /** "Let me off": Escape, B or the ✕, read as one press by `Game`. */
  endRide(): void {
    if (this.hasHer) this.letHerOff();
  }

  /** The child it had is out of the basket: her screen is told. With `free`, it is the next child's to ride. */
  private freeOf(free: boolean): void {
    if (this.rider && this.boarding) aboard.leave(this.rider, this.boarding);
    this.boarding = null;
    if (free) this.rider = null;
  }

  update(context: FrameContext): void {
    this.advance(context);
    const { x, y, z } = this.balloon.root.position;
    const near = this.player && !this.empty && this.hasHer ? 1 : clamp01(1 - (this.player?.position.distanceTo(_tmp.set(x, y, z)) ?? Infinity) / HEARD_WITHIN);
    this.booth.update(context.elapsed);
    this.fire.update(context.dt, context.elapsed, this.burning, this.nightFactor, near);
  }

  /** How strong the burner's light is now (`BulbLight.flame`). */
  get flameLight(): number {
    return this.fire.light;
  }

  private advance(context: FrameContext): void {
    const { dt } = context;
    // The balloon first: she may still be on its rim.
    this.moveBalloon(context);
    if (this.jump) {
      // Steered by her own controls, up her own screen: the frame's are player one's.
      this.jump.update(this.firsts ? context : (this.rider?.frame ?? context));
      if (!this.jump.active) {
        // On her feet: the balloon is the next child's, once it is back on its deck.
        this.rider = null;
        // She is off already; the canopies come down behind her.
        this.falling = this.jump.fallen();
        for (const { chute } of this.falling) this.group.add(chute.root);
        this.jump.group.removeFromParent();
        this.jump = null;
      }
    }
    this.friend.update(context);
    if (this.falling.length > 0) this.dropChutes(dt);
    if (!this.pack) this.fetchParachute();
    if (this.backOnTheDeckIn > 0) {
      this.backOnTheDeckIn -= dt;
      if (this.backOnTheDeckIn <= 0) {
        this.backOnTheDeckIn = 0;
        this.park();
      }
    }
  }

  /** The balloon itself, a frame, and her getting in and out of it. */
  private moveBalloon(context: FrameContext): void {
    const { dt, elapsed } = context;
    switch (this.phase) {
      case 'parked':
        // Rocking a little, with a whoosh now and then to keep it warm — for whoever is near enough to see.
        if (this.player && this.player.position.distanceTo(this.deckTop) < ROCKS_WITHIN) this.drift(dt);
        return;
      case 'in':
        // Warmed until it will all but lift.
        this.flightNow.ready = this.boardingNow.climb >= 1;
        this.drift(dt);
        this.stepIn(dt);
        return;
      case 'flying':
        this.fly(dt, elapsed);
        if (this.wantsToJump(context)) this.jumpOut();
        // The other child's own jump button: the frame's is player one's.
        if (this.friend.riding) {
          const other = this.friend.by!;
          if ((other.index === 0 ? context.input : other.controls)?.justPressed('jump')) this.friendJumps();
        }
        return;
      case 'out':
        this.drift(dt);
        this.stepOut(dt);
        return;
    }
  }

  /** Her parachute, asked for as she comes near, and its pack made ready long before she can jump. */
  private fetchParachute(): void {
    const player = this.player;
    if (!player) return;
    const kit = PARACHUTE.loaded;
    if (kit) {
      this.pack = new kit.HerPack(player);
      return;
    }
    if (PARACHUTE.fetching) return;
    const { x, z } = player.position;
    // One that will not come is asked for again while she is here: until it does there is no jump to offer.
    if (this.hasHer || Math.hypot(x - this.site.x, z - this.site.z) < FETCH_WITHIN) PARACHUTE.load().catch(() => undefined);
  }

  /** The landed canopies, a frame on: each gone once it has broken up, and its wearer's pack with it. */
  private dropChutes(dt: number): void {
    let left = 0;
    for (const fallen of this.falling) {
      if (fallen.chute.fall(dt, fallen.wearer, this.physics)) this.falling[left++] = fallen;
      else this.clearChute(fallen);
    }
    this.falling.length = left;
  }

  private clearChute({ chute, wearer }: FallenChute): void {
    wearer.wearPack('off');
    if (chute === this.chute) chute.pack();
    else chute.dispose();
  }

  /** She has gone indoors, where the park is not drawn: the canopies are gone and her own bag is back. */
  passUnseen(): void {
    this.friend.passUnseen();
    this.fire.quiet();
    for (const fallen of this.falling) this.clearChute(fallen);
    this.falling.length = 0;
  }

  /** A frame of her getting in: the walk to the basket's side, the hop over the rim, then the view into her eyes. */
  private stepIn(dt: number): void {
    const move = this.move;
    const player = this.player;
    if (!player) return;
    if (!move) {
      // In, and standing: the view goes into her eyes, then up it goes.
      this.boardingNow.intoEyes = clamp01(this.boardingNow.intoEyes + dt / BALLOON_INTO_HER_EYES_SECONDS);
      this.standHerIn();
      this.rideView?.update(dt, 0);
      // A little longer on the deck while the other child is there and may get in beside her.
      if (this.boardingNow.intoEyes >= 1 && this.friendComing) this.waitedForFriend += dt;
      else if (this.boardingNow.intoEyes >= 1) {
        this.phase = 'flying';
        this.flightNow.castOff(this.plannedRoute());
        if (this.rideView) this.views.begin(this.rideView, this.plannedRoute());
      }
      return;
    }
    move.t += dt;
    const seatedAt = move.walk + HOP_SECONDS;
    this.boardingNow.climb = clamp01(move.t / seatedAt);
    if (move.t >= seatedAt) {
      this.move = null;
      this.standHerIn();
      return;
    }
    player.ridePosture = 'walking';
    if (move.t < move.walk) {
      const u = move.t / move.walk;
      const across = Math.hypot(move.edge.x - move.from.x, move.edge.z - move.from.z);
      player.setScriptedWalk(across / move.walk);
      // flat-ok: a straight lerp between two of her footfalls on the one deck
      player.setRidePose(lerp(move.from.x, move.edge.x, u), lerp(move.from.y, move.edge.y, u), lerp(move.from.z, move.edge.z, u), Math.atan2(move.edge.x - move.from.x, move.edge.z - move.from.z));
      return;
    }
    player.setScriptedWalk(0);
    this.herFeet(move.to);
    this.hop(move.edge, move.to, (move.t - move.walk) / HOP_SECONDS, this.yaw);
  }

  /** A frame of the flight, her in the basket and the view in her eyes. */
  private fly(dt: number, elapsed: number): void {
    const flight = this.flightNow;
    const wasBurning = this.burning;
    this.drift(dt);
    const { flying } = this;
    flying.blast = flight.burning && !wasBurning;
    flying.velocity.copy(flight.velocity);
    flying.height = flight.height;
    flying.secondsLeft = flight.secondsLeft;
    flying.along = flight.along;
    // For the child whose flight it is; or, when she is out of the basket, for the other riding on in it.
    if (this.rideView && (!this.empty || this.friend.riding)) {
      if (!this.empty) this.standHerIn();
      const look = this.rideView.update(dt, elapsed);
      this.views.outsideOnly = this.friend.riding;
      this.views.update(dt, flying, this.rideView, look);
      this.friend.watch(this.views.camera);
      if (this.boarding) {
        this.boarding.camera = this.viewCamera;
        this.boarding.showsHer = this.showsHer;
        // Both in the basket: the one picture is the ride's own view from outside, never one child's eyes.
        this.boarding.outside = this.friend.riding ? this.views.camera : undefined;
      }
      // Seen from outside there is only her: her name would lie over the burner.
      if (this.showsHer && !this.empty) this.player?.label.withhold();
    }
    if (flight.phase === 'moored') this.homeHer();
  }

  /** The balloon on by `dt`, wherever it is, and drawn there. */
  private drift(dt: number): void {
    this.flightNow.advance(dt);
    this.burning = this.flightNow.burning;
    this.vent = damp(this.vent, this.flightNow.venting ? 1 : 0, VENT_HALF_LIFE, dt);
    this.balloon.vent(this.vent);
    this.placeBalloon();
  }

  /** Jump pressed (or `/parachute`'s moment come), high enough up, with her in the basket. */
  private wantsToJump(context: FrameContext): boolean {
    if (!this.canJumpOut) return false;
    // Her own button: the frame's is player one's.
    if ((this.firsts ? context.input : this.rider?.controls)?.justPressed('jump')) return true;
    if (!this.jumpWhenHigh) return false;
    const at = this.balloon.root.position;
    const high = altitudeAt(at.x, at.y, at.z) >= AUTO_JUMP_HEIGHT;
    // High and well over the park; or, failing that, before the flight is two-thirds done.
    return (high && PARK_BOUNDARY.distanceToEdge(at.x, at.z) >= AUTO_JUMP_INSIDE) || this.flying.secondsLeft < BalloonFlight.secondsFor(this.plannedRoute()) * 0.34;
  }

  /**
   * **Out she jumps**: off the basket's floor and out over its front, carried
   * at the balloon's own pace, under a parachute a beat later
   * (`ParachuteJump`), her whole line with her. The balloon flies on round
   * empty and lands on its deck as it always does.
   */
  jumpOut(): boolean {
    const player = this.player;
    const kit = PARACHUTE.loaded;
    if (!player || !kit || !this.pack || !this.canJumpOut) return false;
    const feet = this.herFeet(new Vector3());
    this.passUnseen();
    // Her own line jumps with her: player one's is the one `attachParade` gave.
    const pets = this.firsts ? this.pets : (this.rider?.parade ?? null);
    const jump = new kit.ParachuteJump({ physics: this.physics, drawn: this.obstacles }, player, this.chute, this.pack, pets, this.jumpStart(feet));
    this.jump = jump;
    this.group.add(jump.group);
    this.handTheView();
    // Handed straight on: the parachute has her now, and her line with her.
    player.beginRide(jump.holder);
    // Out of the basket: her picture is her own camera's again, on her as she comes down. Still hers until she lands.
    this.freeOf(false);
    if (this.firsts) this.onJumpOut?.();
    return true;
  }

  /** How far a point is from the nearest of the basket and the envelope as they hang now, metres. */
  private gapTo(at: Vector3): number {
    const p = this.balloon.root.worldToLocal(_tmp.copy(at));
    // flat-ok: in the balloon's own frame
    const basket = Math.hypot(Math.max(0, Math.abs(p.x) - BALLOON_BASKET_HALF_WIDTH), Math.max(0, -p.y, p.y - BALLOON_THROAT_Y), Math.max(0, Math.abs(p.z) - BALLOON_BASKET_HALF_WIDTH));
    const middle = (BALLOON_THROAT_Y + BALLOON_HEIGHT) / 2;
    const envelope = Math.hypot(p.x, p.y - middle, p.z) - (BALLOON_HEIGHT - BALLOON_THROAT_Y) / 2; // flat-ok: as above
    return Math.max(0, Math.min(basket, envelope));
  }

  /** Down on the deck at the end of the flight: she stands on a moment while the view leaves her eyes, then hops out. */
  private homeHer(): void {
    const player = this.player;
    // The other child, still in the basket, is out on the deck: the flight is over for her too.
    this.friend.off();
    if (this.empty) {
      // Back from flying round on its own: down on the deck, ready for another.
      this.empty = false;
      this.phase = 'parked';
      return;
    }
    if (!player) {
      this.phase = 'parked';
      return;
    }
    const from = this.herFeet(new Vector3());
    const to = this.besideTheBasket(new Vector3());
    this.move = { t: 0, walk: 0, from, edge: from, to };
    this.phase = 'out';
    // Seen getting out by her own camera.
    this.freeOf(false);
    if (this.firsts) this.onRideChange?.(false, true);
  }

  /** A frame of her getting out: stood on, then the hop over the rim onto the deck. */
  private stepOut(dt: number): void {
    const move = this.move;
    if (!move || !this.player) {
      this.phase = 'parked';
      return;
    }
    move.t += dt;
    const u = (move.t - STAND_ON_SECONDS) / HOP_SECONDS;
    if (u <= 0) {
      this.standHerIn();
      this.herFeet(move.from);
      return;
    }
    this.player.ridePosture = 'walking';
    this.player.setScriptedWalk(0);
    this.hop(move.from, move.to, u, this.site.facing);
    if (u >= 1) this.putHerDown(move.to);
  }

  /** Let go: down on the deck beside the basket at once; the balloon back on the deck once the iris has shut. */
  private letHerOff(): void {
    if (this.phase === 'parked' || this.empty) return;
    if (this.phase === 'flying' && this.friend.riding) return this.leaveToFriend();
    // The balloon goes back to its deck: the other child in the basket is put down there too.
    this.friend.off();
    const out = this.phase === 'out';
    this.move = null;
    this.phase = 'parked';
    if (!out) this.backOnTheDeckIn = BACK_ON_THE_DECK_AFTER;
    const firsts = this.firsts;
    this.putHerDown(this.besideTheBasket(new Vector3()));
    if (!out && firsts) this.onRideChange?.(false, false);
  }

  /**
   * Let go in the air with the other child in the basket: she is down on the
   * deck and the flight goes on for the other, as it does after a jump.
   */
  private leaveToFriend(): void {
    const { player, firsts } = this;
    const at = this.besideTheBasket(new Vector3());
    player?.endRide({ x: at.x, y: at.y, z: at.z, facing: this.site.facing });
    this.freeOf(true);
    this.handTheView();
    if (firsts) this.onRideChange?.(false, false);
  }

  /** The child whose flight it was is out of the basket: it is empty, or the other's, who has the view and its keys now. */
  private handTheView(): void {
    this.empty = true;
    this.jumpWhenHigh = false;
    if (this.friend.by) lookWith(this.rideView, this.friend.by, this.who.shared);
  }

  /** Her feet on the deck, the ride over — the one place this ride puts her down. */
  private putHerDown(at: Vector3): void {
    this.move = null;
    this.phase = 'parked';
    if (this.player?.riding) this.player.endRide({ x: at.x, y: at.y, z: at.z, facing: this.site.facing });
    this.freeOf(true);
  }

  /** Her standing in the basket, facing the way it faces. */
  private standHerIn(): void {
    const player = this.player;
    if (!player) return;
    player.ridePosture = 'walking';
    player.setScriptedWalk(0);
    const basket = this.balloon.basket;
    basket.updateMatrixWorld();
    player.setRideFrame(this.herFeet(_tmp), basket.getWorldQuaternion(_turn), this.yaw);
  }

  /** Her hop over the rim, a share `u` of the way from `from` to `to`, turning to `facing` as she lands. */
  private hop(from: Vector3, to: Vector3, u: number, facing: number): void {
    const k = clamp01(u);
    const s = smoothstep(0, 1, k);
    const across = Math.atan2(to.x - from.x, to.z - from.z);
    this.player?.setRidePose(
      lerp(from.x, to.x, s),
      // flat-ok: a straight lerp between two points a metre or two apart, and her hop's lift over the rim
      lerp(from.y, to.y, s) + Math.sin(Math.PI * k) * HOP_LIFT,
      lerp(from.z, to.z, s),
      across + angleDelta(across, facing) * s,
    );
  }

  /** Where her feet go in the basket, world metres. */
  private herFeet(into: Vector3): Vector3 {
    const basket = this.balloon.basket;
    basket.updateMatrixWorld();
    return basket.localToWorld(into.set(BALLOON_HER_SPOT.x, BALLOON_FLOOR_TOP, BALLOON_HER_SPOT.z));
  }

  /** On the deck, in front of the basket: where she stands to get in and lands getting out. */
  private besideTheBasket(into: Vector3): Vector3 {
    const x = this.site.x + Math.sin(this.site.facing) * BESIDE_THE_BASKET;
    const z = this.site.z + Math.cos(this.site.facing) * BESIDE_THE_BASKET;
    return liftFromGround(x, z, DECK_HEIGHT, into);
  }

  /** The balloon back on its deck, facing the park. */
  private park(): void {
    this.flightNow.dispose();
    this.flightNow = this.onItsDeck();
    this.placeBalloon();
  }

  private onItsDeck(): BalloonFlight {
    return new BalloonFlight(this.physics.R, { x: this.site.x, z: this.site.z, height: DECK_HEIGHT }, this.site.facing, performance.now() / 1000);
  }

  /** The one place the balloon is put anywhere: where its flight has it, the envelope leant over the basket. */
  private placeBalloon(): void {
    const { at, turn, envelopeTurn } = this.flightNow;
    const { root } = this.balloon;
    root.position.copy(at);
    root.quaternion.copy(turn);
    this.balloon.envelope.quaternion.copy(envelopeTurn);
    // Its front, for whoever stands in it.
    upFor(at.x, at.y, at.z, _tmp);
    _level.setFromUnitVectors(_tmp, _Y).multiply(turn);
    const front = _tmp.set(0, 0, 1).applyQuaternion(_level);
    this.yaw = Math.atan2(front.x, front.z);
    // Her eyes lean only a little of the way the basket does.
    _stand.position.copy(at);
    faceOnGround(_stand, this.yaw);
    _level.copy(_stand.quaternion).slerp(turn, EYES_LEAN);
    this.eye.quaternion.copy(turn).invert().multiply(_level).multiply(_about);
    root.updateMatrixWorld(true);
  }

  dispose(): void {
    this.friend.dispose();
    for (const fallen of this.jump?.fallen() ?? []) this.clearChute(fallen);
    this.jump = null;
    this.passUnseen();
    this.chute.dispose();
    this.pack?.dispose();
    this.rideView?.dispose();
    this.rideView = null;
    for (const mover of this.movers) this.physics.removeMover(mover);
    this.fire.dispose();
    this.flightNow.dispose();
    this.balloon.dispose();
    this.group.traverse((object) => {
      if (object instanceof Mesh && object.parent === this.group) {
        object.geometry.dispose();
      }
    });
  }
}
