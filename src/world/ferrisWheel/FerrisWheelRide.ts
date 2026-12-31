import { Group, Quaternion, Raycaster, Vector2, Vector3, type Object3D, type PerspectiveCamera, type Ray, type Texture, type WebGLRenderer } from 'three';
import { clamp01, smoothstep } from '../../core/mathUtils';
import { KID_HEIGHT } from '../../art/models/kidHeight';
import { RideCamera } from '../../core/RideCamera';
import { CAMERA_FACING_YAW, PLAYER_RADIUS, VIEWMODEL_LAYER } from '../../core/constants';
import type { FrameContext, GameSystem } from '../../core/types';
import type { Player, RideHolder } from '../../entities/Player';
import type { Physics } from '../../physics/Physics';
import { terrainHeight } from '../terrain';
import { placedEntry } from '../parkLayout';
import type { CloudBand } from './clouds';
import type { Dust } from './dust';
import { FERRIS_CAR_LOW_Y, HUB_Y } from '../../minigames/ferrisWheel/wheelProp';
import { FIRE_LEFT_BEHIND, HOOK_AT, LET_GO_AT, RIDE_END, SPACE_FROM, SPACE_TO, TURN_FROM, atTheFoot, climbing, flightHeight, seenFromOutside, thrust } from '../../minigames/ferrisWheel/flight';
import { closeBy, justBefore, passing, placeFriend } from '../../minigames/ferrisWheel/passes';
import { FERRIS_TALK, FERRIS_WHEEL_EXIT } from '../../minigames/ferrisWheel/exit';
import { fitOutsideView, frameFromOutside } from '../../minigames/ferrisWheel/outsideView';
import { type CarKind, CAR_COUNT, PLAYER_FEET_Y, PLAYER_SEAT_X, PLAYER_SEAT_Z, carKindAt } from '../../minigames/ferrisWheel/carPlan';
import { WHEEL_RADIUS } from '../../minigames/ferrisWheel/spaceWheel';
import { PLANET_RADIUS } from '../geo';
import { GONDOLA_EYE, createGondola, type Gondola } from '../../minigames/ferrisWheel/gondola';
import type { FriendId, SpaceFriend } from '../../minigames/ferrisWheel/friends';
import type { SpaceShow } from '../../minigames/ferrisWheel/space';
import type { Sparks } from '../../minigames/ferrisWheel/sparks';
import type { Sparks as Fire } from '../../art/effects/flyingSparks';
import { SPACE_ALIEN_GLB } from '../../art/models/spaceAlien';
import { FERRIS_SHOW } from '../interiors';

/**
 * Where `/ferris-wheel` stands her: metres from the wheel's middle, and how far
 * round from the camera's side of it. On an upright screen in front, the wheel
 * over her; on a wide one beside it and a little behind, or its top is cut off.
 */
const STAND_UPRIGHT = { off: 7.5, round: 0 } as const;
const STAND_WIDE = { off: 12, round: -2.05 } as const;
/** How far from the booth `/ferris` starts her, metres. */
const WALK_UP = 4.6;

/** Seconds into the park before the alien's model is fetched: the park has opened by then. */
const FETCH_ALIEN_AFTER = 10;

/** How far she may have moved since her press for the first boarding to still go ahead, in metres. */
const BOARD_STAY_RADIUS = 1;

/** True if she is where she pressed to board, and not on anything else. */
function stillAtTheKiosk(player: Player | null, pressedAt: Vector3): boolean {
  return player !== null && !player.riding && player.position.distanceTo(pressedAt) <= BOARD_STAY_RADIUS;
}

/**
 * **The Space Ferris Wheel, riding in the real park.**
 *
 * It used to be a curtain mini-game: its own `Scene`, its own lights, and a
 * forty-metre toy diorama of the park (`below.ts`, deleted with it) that
 * fell away beneath you while the real park sat frozen behind the curtain. That
 * was the right way to build it first, and it is the wrong way to keep it.
 * Jim's brief, 3 August 2026: **the wheel should use the normal park as its
 * setting.**
 *
 * So now nothing is faked. The gondola genuinely rises {@link CLIMB_METRES}
 * over the park, and what falls away below a child is the actual building, the
 * actual trees, the actual crowd she was walking through a minute ago. It is
 * the fourth client of the ride seam the train and both coasters already use —
 * `rideView` into `Game.cameraOverride`, boarded through `MiniGameHost.boardRide`
 * — rather than anything with a curtain in it.
 *
 * ### The two things that had to survive the move
 *
 * **The sky is the park's own sky.** `DayNight.setSpaceFactor` takes it past
 * night and into space (see that method, and Jim's "space is basically super
 * night"), so the stars that come out on the way up are the park's stars, the
 * park lights itself up underneath you as it darkens, and riding at four in the
 * afternoon gives you a fast-forwarded sunset on the way. The old ride painted
 * its own sky from a private table and could not do any of that.
 *
 * **The cloud band still does the swap** (`clouds.ts`). The park is a hundred
 * and ten metres across and the Earth is three hundred; those two pictures can
 * never share a frame. Cloud closes over, the Earth comes out, and by the time
 * there is clear air again the park is far below the Earth's own limb. It is
 * also what stops a child seeing the boundary wall with nothing beyond it.
 *
 * ### Where things are
 *
 * This hosts the car (`gondola.ts`), the space show, the four friends, the
 * sparks and the words; `flight.ts` says where the car is at every moment. The
 * two pitch clamps and the establishing tilt are the family's own numbers.
 * `check:ride-camera` traces this ride's look-around, because it is the
 * reference for every first-person view in the game.
 */

// -------------------------------------------------------------------- timing
//
// Round the wheel, off at the top, space, and home: `minigames/ferrisWheel/flight.ts` owns every moment of it.

/** Seconds the end card sits there before a press will dismiss it. */
const CARD_LOCKOUT = 0.9;
/** Seconds after which the card dismisses itself. */
const CARD_TIMEOUT = 8;

// --- the words ---

/** Between one caption and the next, seconds. */
const WORDS_APART = 2.7;
/** From naming somebody to saying how to wave at them. */
const WAVE_WORDS_AFTER = 3;
/** How far off the middle of the view a thing may be and still be named, radians: inside the posts of the front window, and this far from the edge of a narrow screen. */
const IN_FRONT = 0.4;
const FROM_THE_EDGE = 0.14;
/** And how big it has to be there, radians from its middle to its edge. */
const BIG_ENOUGH = 0.12;

// ------------------------------------------------------------------- the climb

/**
 * How far over the launch pad she goes, in metres: the wheel carries her the
 * first of it, and her car flies the rest.
 *
 * It is far enough that the park reads as a model of itself and nowhere near far
 * enough to be space — which is what the cloud band and the Earth are for.
 */
const CLIMB_METRES = 340;
/** And how far of it her car flies by itself. */
const FLIGHT_METRES = CLIMB_METRES - WHEEL_RADIUS * 2;

/** How much of her fire is seen from her seat: the near half of it is under the floor. */
const FIRE_FROM_HER_SEAT = 0.4;

/**
 * How deep into the cloud band the park is put away, 0..1 of the band.
 *
 * Well short of the top on purpose: the swap has to happen with cloud still
 * above her, or she watches the park wink out through a gap. Same number
 * governs the way down, so the park is already back before the band thins.
 */
const PARK_HIDDEN_FROM = 0.55;

/** Field of view. Wide: you are sitting inside a small box looking out of it. */
const FOV = 62;

/** How far down the view can tip: 80°, near enough straight down through the
 *  glass floor. Short of vertical so a child never loses which way is out. */
const PITCH_MIN = -1.396;
/** How far up: 70°, through the glass roof at the hub, the spokes and the Moon. */
const PITCH_MAX = 1.222;
/** Where the view sits before anybody touches it: a shade below level. */
const START_PITCH = -0.06;
/** Radians of extra tilt at the very start — the establishing shot. */
const ESTABLISHING_PITCH = 0.34;
const ESTABLISHING_SECONDS = 6;

interface Cue {
  readonly at: number;
  readonly say: string;
  readonly unless?: () => boolean;
  fired?: boolean;
}

/** Half a turn about the car's up. */
const ABOUT = new Quaternion(0, 1, 0, 0);

/** What the ride wants said on screen. `Game` owns the DOM; this owns the words. */
export type FerrisMoment =
  | { readonly kind: 'start' }
  | { readonly kind: 'shout'; readonly text: string; readonly seconds?: number }
  | { readonly kind: 'stick'; readonly stick: RideStick | null }
  | { readonly kind: 'card'; readonly title: string; readonly line: string; readonly hint: string }
  | { readonly kind: 'end' };

interface RideStick {
  readonly originX: number;
  readonly originY: number;
  readonly x: number;
  readonly y: number;
}

/**
 * The narrow bits of the park this ride is allowed to reach.
 *
 * Handed in as one object rather than a row of positional closures: there were
 * three, a fourth was wanted the moment a castle turned up floating in the
 * middle distance, and four anonymous `(visible: boolean) => void` parameters
 * in a row is a call site nobody can read.
 */
export interface FerrisWorldHooks {
  /** Raises the park's sky past night and into space. `DayNight.setSpaceFactor`. */
  readonly setSpaceFactor: (value: number) => void;
  /** Puts `into` the way to whichever of the sun and the moon the park is lit by. */
  readonly lightFrom: (into: Vector3) => void;
  /**
   * Shows or hides what turns of the park's own ferris wheel; its legs stay.
   *
   * Hidden for the length of the ride and put back on the way out: the ride
   * draws the same wheel in the same place, with her in one of its cars.
   */
  readonly setParkWheelVisible: (visible: boolean) => void;
  /** Stands `target` in the hub of the park's wheel, facing as its cars do. */
  readonly poseAtHub: (target: Object3D) => void;
  /** The car at the launch pad now: the one she gets into, and rides in. */
  readonly carAtThePad: () => number;
  /** Turns the park's wheel until the nearer car of this kind is at the launch pad. */
  readonly bringCar: (kind: CarKind) => void;
  /** True until it is there. */
  readonly bringingCar: () => boolean;
  /** Stands the park's wheel with that car at the launch pad again, for her to have got out of. */
  readonly standWheelAt: (car: number) => void;
  /** The camera as far out as it goes: the wheel is taller than an ordinary view. */
  readonly showWholeWheel: () => void;
  /**
   * Shows or hides the whole park — `World.setParkVisible`.
   *
   * Only ever false above the cloud band, and always put back on the way out.
   */
  readonly setParkVisible: (visible: boolean) => void;
  /**
   * Shows or hides the places that are not the park — `World.setElsewhereVisible`.
   *
   * False for the **whole** ride, not just above the cloud. The castle is
   * bigger on the inside and its interior lives 848 m out on a 45 degree
   * bearing; nothing ever saw it because fog closed long before it, and this
   * ride pushes fog out past everything so the park is visible from three
   * hundred metres up. Jim turned about 135 degrees and found a building
   * floating in the background.
   */
  readonly setElsewhereVisible: (visible: boolean) => void;
}

export class FerrisWheelRide implements GameSystem {
  readonly name = 'ferrisWheel';

  /** Everything this ride adds to the park. Added to the scene by `World`. */
  readonly group = new Group();

  rideView: RideCamera | null = null;
  /**
   * `Game`'s boarding wipe. `cut`, on the way on, is what must change only
   * once the iris is shut — `Game` runs it at the wipe's midpoint; with
   * nobody listening it is run at once.
   */
  onRideChange: ((riding: boolean, cut?: () => void) => void) | null = null;
  onMoment: ((moment: FerrisMoment) => void) | null = null;
  /** True on a touch device — only changes which words the cues use. */
  touch = false;

  private parade: { frontOfLine(): { readonly uid: string } | null } | null = null;
  private player: Player | null = null;
  private riding = false;
  private viewSize: { width: number; height: number } | null = null;

  private readonly show = new Group();
  private gondola: Gondola | null = null;
  /** True while the first boarding waits for the sky show's chunk. */
  private fetchingShow = false;
  /** Boardings so far — so a cut that comes after its visit has ended builds nothing (`requestBoard`). */
  private visits = 0;
  private clouds: CloudBand | null = null;
  private space: SpaceShow | null = null;
  private sparks: Sparks | null = null;
  private fire: Fire | null = null;
  /** She sees her car from outside just now; and the side it is seen from. */
  private outside = false;
  private side = 1;
  /** She is taking a selfie: her in her seat, and no view of the car from outside. */
  private selfie = false;
  /** Her car is drawn over the finished frame just now: {@link layCar}. */
  private carInFront = false;
  private calm = false;
  /** Her own view, kept while she is outside. */
  private readonly lookedAt = { yaw: 0, pitch: 0, near: 0 };
  private readonly stoodAt = new Vector3();
  private readonly turn = new Quaternion();
  private dust: Dust | null = null;
  private alien: SpaceFriend | null = null;
  private alienAsked = false;
  private ripika: SpaceFriend | null = null;
  private nebula: SpaceFriend | null = null;
  private turtles: SpaceFriend | null = null;

  private readonly raycaster = new Raycaster();
  private readonly pointer = new Vector2();
  private readonly scratch = new Vector3();
  private readonly eyeAt = new Vector3();
  private readonly sunwards = new Vector3();

  /** Ride clock in seconds. Not the frame's elapsed: the card stops it. */
  private clock = 0;
  private rate = 1;
  private cardTime = -1;
  private waves = 0;
  /** Which of the wheel's cars she is in, and one asked for by name. */
  private car = 0;
  private wanted: number | null = null;
  /** Where the next ride begins, if not at its beginning. */
  private beginAt: { readonly clock: number; readonly friend: string } | null = null;
  private cues: Cue[] = [];
  /** What is said of each friend, once it is in front of her. */
  private sightings: { readonly of: FriendId; readonly say: string; readonly wave: string; saidAt: number; waved: boolean }[] = [];
  /** When she was last told anything. */
  private wordsAt = 0;

  /** Where the car sits at the bottom, in world metres. */
  private readonly boardX: number;
  private readonly boardY: number;
  private readonly boardZ: number;

  private readonly physics: Physics;
  private readonly world: FerrisWorldHooks;

  constructor(
    physics: Physics,
    world: FerrisWorldHooks,
  ) {
    this.physics = physics;
    this.world = world;
    const wheel = placedEntry('ferrisWheel');
    this.boardX = wheel.x;
    this.boardZ = wheel.z;
    this.boardY = terrainHeight(wheel.x, wheel.z) + FERRIS_CAR_LOW_Y;

    this.group.name = 'ferrisWheel:ride';
    this.show.name = 'ferrisWheel:show';
    this.group.add(this.show);
    this.group.visible = false;
  }

  /**
   * Builds the ride, for this ride only.
   *
   * **Everything here used to be built in the constructor and kept for the
   * life of the session**, which was wrong twice over. The friends carry a
   * `greeted` flag that is never cleared, so from the second ride on every
   * "tap the alien!" cue was suppressed, waving raised no cheer and won no
   * sparks, and the end card always read "All the way to space and back."
   * however many friends a child waved at. And `createGondola` reads which
   * pets are owned out of the store as it builds, so a pet bought from the
   * shop between rides never got in the car.
   *
   * The curtain mini-game built all of this in `init` and threw it away in
   * `dispose`, once per visit, and that was right: a ride is a *visit*, and
   * a visit starts fresh. So it does that again. The cost is a build on
   * boarding, which happens behind the iris wipe where the old curtain hid the
   * same work — and the park gets the memory back when nobody is riding, which
   * on a phone is most of the time.
   */
  private build(companion: string | null): void {
    const kit = FERRIS_SHOW.loaded;
    if (!kit) throw new Error('FerrisWheelRide: built before the sky show was loaded');
    const { createCloudBand, createSpaceShow, createAlienSaucer, createSpaceRipika, createSweetieNebula, createSpaceTurtles, createSparks, createBoosterFire, createDust } = kit;
    this.calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.clouds = createCloudBand(this.boardX, this.boardZ);
    this.group.add(this.clouds.root);

    this.gondola = createGondola({
      companionUid: companion,
      car: this.car,
      hubFromPlanetCentre: PLANET_RADIUS + HUB_Y,
      climb: FLIGHT_METRES,
      calm: this.calm,
      fireOf: createBoosterFire,
    });
    this.world.poseAtHub(this.gondola.root);
    this.show.quaternion.copy(this.gondola.root.quaternion);
    this.group.add(this.gondola.root);

    // The show's own coordinates are all relative to the car — `fromAngle`
    // measures bearings from the child's own seat. So it lives in a group that
    // is *moved* to the gondola each frame but never *rotated* with it: the
    // sway is the car's, and a whole sky that swayed with it would be sick-
    // making rather than cosy.
    this.space = createSpaceShow();
    this.show.add(this.space.root);

    this.ripika = createSpaceRipika();
    this.nebula = createSweetieNebula(this.calm);
    this.turtles = createSpaceTurtles();
    this.show.add(this.ripika.root, this.nebula.root, this.turtles.root);
    const visit = this.visits;
    const comeAlien = (): void => {
      // It may land after she has got out, or on a later ride.
      if (this.alien || !this.space || visit !== this.visits) return;
      this.alien = createAlienSaucer();
      this.show.add(this.alien.root);
    };
    // Not here yet, it joins her on the way up; not to be had, she rides without it.
    if (SPACE_ALIEN_GLB.loaded) comeAlien();
    else SPACE_ALIEN_GLB.load().then(comeAlien).catch((error: unknown) => console.warn('Land of Good Places: no alien on this ride', error));

    this.sparks = createSparks();
    this.show.add(this.sparks.root);

    this.rideView = new RideCamera({
      fov: FOV,
      pitchMin: PITCH_MIN,
      pitchMax: PITCH_MAX,
      startPitch: START_PITCH,
    });
    // The camera rides in the car, so the sway is the ride. The eye position is
    // `gondola.ts`'s decision — it is where a child on the player's seat has
    // her eye, and the pets' chairs are built to keep their heads below it.
    this.rideView.mountOn(this.gondola.seat, GONDOLA_EYE);
    if (this.viewSize) this.rideView.resize(this.viewSize.width, this.viewSize.height);

    this.carInFront = false;

    // Her fire is outside the car, in the world: added after the car has its layer.
    this.dust = createDust(this.gondola.root);
    this.group.add(this.dust.root);
    this.fire = createBoosterFire(carKindAt(this.car));
    this.fire.mesh.visible = false;
    this.gondola.car.add(this.fire.mesh);
    this.outside = false;
    // The camera comes round on the side that has the park behind her car.
    this.scratch.set(-this.boardX, 0, -this.boardZ).applyQuaternion(this.turn.copy(this.gondola.root.quaternion).invert());
    this.side = this.scratch.x > 0 ? -1 : 1;
    this.gondola.watchFrom(this.side);
  }

  /**
   * On the viewmodel layer only while she is in among the clouds: that second
   * picture costs a phone as much again as the whole view, and nothing else on the
   * ride ever comes between her and her car.
   */
  private layCar(altitude: number): void {
    const inFront = !this.outside && !this.selfie && (this.clouds?.among(altitude) ?? false);
    if (inFront === this.carInFront) return;
    this.carInFront = inFront;
    this.setCarLayer(inFront ? VIEWMODEL_LAYER : 0);
  }

  /**
   * All of the ride, handed to the warm-up as she boards, in each of the lights it is
   * seen in: the park's, her car's own in the clouds, and those of space, where
   * the park and its lamps are away.
   */
  warm(add: (roots: readonly Object3D[], layer: number) => void): void {
    const { gondola, clouds } = this;
    if (!this.riding || !gondola || !clouds) return;
    add([this.group], 0);
    this.setCarLayer(VIEWMODEL_LAYER);
    try { add([gondola.carriage], VIEWMODEL_LAYER); } finally { this.setCarLayer(this.carInFront ? VIEWMODEL_LAYER : 0); }
    this.showPark(false);
    try { add([gondola.carriage, clouds.root, this.show], 0); } finally { this.showPark(true); }
  }

  /** Before the screen is touched, once it is known how far everything in the picture is: the dust she flies through (`dust.ts`). */
  beforeAir(renderer: WebGLRenderer, camera: PerspectiveCamera, depth: Texture): void {
    if (this.dust?.about) this.dust.before(renderer, camera, depth);
  }

  /** The park and the wheel in it, there or away. */
  private showPark(there: boolean): void {
    this.world.setParkVisible(there);
    this.gondola?.setWheelVisible(there);
  }

  private setCarLayer(layer: number): void {
    const { gondola } = this;
    gondola?.carriage.traverse((object) => {
      if (object !== this.rideView?.camera && object !== this.fire?.mesh) object.layers.set(layer);
    });
  }

  /**
   * **Out of the car to watch it fly, or back into her seat**: a cut. It is the
   * same camera, so whatever draws the ride goes on drawing it. She herself is
   * put in her seat to be seen in it, and which way she was looking is kept.
   */
  private cutView(outside: boolean): void {
    const { gondola, rideView, player } = this;
    if (!gondola || !rideView || !player) return;
    this.outside = outside;
    gondola.setSeenFromOutside(outside);
    if (outside) {
      this.lookedAt.yaw = rideView.heading;
      this.lookedAt.pitch = rideView.elevation;
      this.lookedAt.near = rideView.camera.near;
      this.stoodAt.copy(player.position);
      gondola.root.add(rideView.camera);
      if (this.viewSize) fitOutsideView(rideView.camera, this.viewSize.width, this.viewSize.height);
    } else {
      rideView.camera.near = this.lookedAt.near;
      rideView.mountOn(gondola.seat, GONDOLA_EYE);
      rideView.point(this.lookedAt.yaw, this.lookedAt.pitch);
      if (this.viewSize) rideView.resize(this.viewSize.width, this.viewSize.height);
      if (this.riding) player.setRidePose(this.stoodAt.x, this.stoodAt.y, this.stoodAt.z, player.facing);
    }
    player.group.visible = outside;
  }

  /** She sits in her car to be seen, from the inside, for as long as she takes a selfie. */
  set seatedForSelfie(seated: boolean) {
    const { player } = this;
    if (seated === this.selfie || !player) return;
    if (seated) {
      if (this.outside) this.cutView(false);
      this.stoodAt.copy(player.position);
    } else if (this.riding) player.setRidePose(this.stoodAt.x, this.stoodAt.y, this.stoodAt.z, player.facing);
    this.selfie = seated;
  }

  /** Everything her car's flight looks like from outside, and its fire. */
  private showFlight(): void {
    const { gondola, rideView, player, fire } = this;
    if (!gondola || !rideView || !player) return;
    if ((seenFromOutside(this.clock) && !this.selfie) !== this.outside) this.cutView(!this.outside);
    if (fire) {
      const burning = thrust(this.clock) * (this.outside ? 1 : FIRE_FROM_HER_SEAT) * (this.calm ? 0.6 : 1);
      fire.mesh.visible = burning > 0.01;
      fire.setTime(this.clock);
      // Thrown out ahead as she comes down: never blown back up past her windows.
      fire.burn(burning, this.scratch.set(0, -Math.max(0, climbing(this.clock)) * FLIGHT_METRES * FIRE_LEFT_BEHIND, 0));
    }
    if (this.outside) {
      // Said every frame: the glide into her eyes puts her away when it is done.
      player.group.visible = true;
      frameFromOutside(rideView.camera, gondola.carriage.position, this.clock, this.side, rideView.heading - this.lookedAt.yaw, this.calm);
    } else if (!this.selfie) return;
    gondola.car.updateWorldMatrix(true, false);
    gondola.car.getWorldQuaternion(this.turn);
    // She faces the car's front, `-Z`; every model faces `+Z`.
    this.turn.multiply(ABOUT);
    this.scratch.set(PLAYER_SEAT_X, PLAYER_FEET_Y, PLAYER_SEAT_Z).applyMatrix4(gondola.car.matrixWorld);
    player.setRideFrame(this.scratch, this.turn, player.facing);
    player.label.withhold();
  }

  /** Throws the ride away again. The park keeps nothing but the wheel. */
  private teardown(): void {
    this.rideView?.dispose();
    this.rideView = null;
    this.gondola?.dispose();
    this.gondola = null;
    this.clouds?.dispose();
    this.clouds = null;
    this.space?.dispose();
    this.space = null;
    this.dust?.dispose();
    this.dust = null;
    this.alien?.dispose();
    this.alien = null;
    this.ripika?.dispose();
    this.ripika = null;
    this.nebula?.dispose();
    this.nebula = null;
    this.turtles?.dispose();
    this.turtles = null;
    this.fire?.dispose();
    this.fire = null;
    this.outside = false;
    this.sparks?.dispose();
    this.sparks = null;
    this.group.clear();
    this.show.clear();
    this.group.add(this.show);
  }

  attachPlayer(player: Player): void {
    this.player = player;
  }

  /** How many of her companions sit in the car's chairs now — `check:exits` asks, of the car it built. */
  get companionsAboard(): number {
    return this.gondola?.passengerCount ?? 0;
  }

  /**
   * Her line, for the car to seat her companion from — the front of it
   * (`Parade.frontOfLine`), asked at the press, before `beginRide` puts the
   * line in her backpack; the car is built at the cut. Given by
   * `World.attachParade`.
   */
  attachParade(parade: { frontOfLine(): { readonly uid: string } | null }): void {
    this.parade = parade;
  }

  /** Whoever rides the wheel is held by this — and let go by the ride ending now. */
  private readonly holder: RideHolder = {
    holding: 'the ferris wheel',
    letGo: () => this.leave(),
    // The car seats her companion in its own middle chair, drawn in its own
    // pass over the finished frame; the rest of her line rides in her backpack.
    companion: 'drawn by the ride',
  };

  /** The window's size, kept for the camera, which is made as she boards. */
  resize(width: number, height: number): void {
    this.viewSize = { width, height };
    if (this.outside && this.rideView) fitOutsideView(this.rideView.camera, width, height);
    else this.rideView?.resize(width, height);
  }

  /** The next ride is in a car of this kind (`/ferris?car=rocket`). */
  askForCar(kind: string): boolean {
    this.wanted = null;
    for (let car = CAR_COUNT - 1; car >= 0; car -= 1) if (carKindAt(car) === kind) this.wanted = car;
    return this.wanted !== null;
  }

  /** `/ferris`: stands her a short run from the booth, so that she is seen running up to it. */
  requestWalkUp(): boolean {
    const player = this.player;
    if (!player || player.riding) return false;
    const { facing } = FERRIS_WHEEL_EXIT;
    for (let step = 0; step < 40; step += 1) {
      const out = WALK_UP - Math.floor(step / 8) * 0.5;
      const bearing = facing + Math.ceil((step % 8) / 2) * (step % 2 ? 0.15 : -0.15);
      const x = FERRIS_TALK.x + Math.sin(bearing) * out;
      const z = FERRIS_TALK.z + Math.cos(bearing) * out;
      if (!this.physics.groundClear(x, z, PLAYER_RADIUS, KID_HEIGHT)) continue;
      player.teleport(x, z, bearing + Math.PI);
      return true;
    }
    return false;
  }

  /** The next ride begins just before this friend in space comes up (`/ferris?see=alien`), in whichever car is at the pad if none was asked for. */
  askToSee(friend: string): boolean {
    const at = justBefore(friend);
    if (at === null) return false;
    this.beginAt = { clock: at, friend };
    this.wanted ??= this.world.carAtThePad();
    return true;
  }

  /** What she has missed by beginning part way is not said. */
  private skipAhead(): void {
    if (!this.beginAt) return;
    const { clock, friend } = this.beginAt;
    this.beginAt = null;
    this.clock = clock;
    for (const cue of this.cues) if (cue.at <= clock) cue.fired = true;
    for (const words of this.sightings) {
      if (words.of === friend) break;
      words.waved = true;
    }
  }

  /** `/ferris-wheel`: stands her on clear ground by the wheel, facing it, with all of it in view. */
  requestStand(): boolean {
    const player = this.player;
    if (!player || player.riding) return false;
    const stand = this.viewSize && this.viewSize.height > this.viewSize.width ? STAND_UPRIGHT : STAND_WIDE;
    for (let step = 0; step < 60; step += 1) {
      const bearing = CAMERA_FACING_YAW + stand.round + (step % 12) * 0.14;
      const out = stand.off + Math.floor(step / 12) * 0.6;
      const x = this.boardX + Math.sin(bearing) * out;
      const z = this.boardZ + Math.cos(bearing) * out;
      if (!this.physics.groundClear(x, z, PLAYER_RADIUS, KID_HEIGHT)) continue;
      player.teleport(x, z, bearing + Math.PI);
      this.world.showWholeWheel();
      return true;
    }
    return false;
  }

  /** Asks her which car (`Game` puts the pictures up). Absent: she gets into the one at the launch pad. */
  onChoose: ((last: CarKind | null, pick: (kind: CarKind) => void) => void) | null = null;
  /** The keeper has sent her in to her car, so she need not stay where she chose it; and she is still on her way. */
  held: () => boolean = () => false;
  walkingIn: () => boolean = () => false;
  /** Her car is coming, or it is about to have her. */
  get boarding(): boolean {
    return this.coming !== null || this.fetchingShow || this.riding;
  }
  /** The kind she chose last, lit the next time. */
  private last: CarKind | null = null;
  /** The car being brought round for her, and where she stood when she asked. */
  private coming: { readonly kind: CarKind; readonly from: Vector3 } | null = null;

  /** The press at the kiosk: which car would she like? A car asked for already (`/ferris?car=rocket`) skips it. */
  requestBoard(): boolean {
    if (this.riding || this.coming || this.fetchingShow || !this.player) return false;
    if (!this.onChoose || this.wanted !== null) return this.board();
    this.onChoose(this.last, (kind) => {
      if (this.riding || !this.player) return;
      this.last = kind;
      this.coming = { kind, from: this.player.position.clone() };
      this.world.bringCar(kind);
      // Fetched while the wheel turns: see `board`.
      if (!FERRIS_SHOW.loaded) FERRIS_SHOW.load().catch(() => undefined);
    });
    return true;
  }

  /** Gets her in once the car she chose is down, unless she has walked off. */
  private awaitCar(): void {
    const { coming } = this;
    if (!coming) return;
    if (!this.held() && !stillAtTheKiosk(this.player, coming.from)) this.coming = null;
    else if (!this.world.bringingCar() && !this.walkingIn()) {
      this.coming = null;
      this.board();
    }
  }

  private board(): boolean {
    if (this.riding || this.fetchingShow || !this.player) return false;
    // **The sky show is a lazy chunk** (`show.ts`): the first boarding fetches
    // it — a precached file, so a moment — and boards when it lands. The press
    // is claimed now, so the kiosk does not fall through to a curtain.
    if (!FERRIS_SHOW.loaded) {
      this.fetchingShow = true;
      // Where she pressed: the car is only boarded if she is still there when
      // the show lands. Walked away in the meantime (or on another ride),
      // she meant to, and is not pulled back onto the wheel.
      const pressedAt = this.player.position.clone();
      FERRIS_SHOW.load().then(
        () => {
          this.fetchingShow = false;
          if (stillAtTheKiosk(this.player, pressedAt)) this.board();
        },
        (error: unknown) => {
          this.fetchingShow = false;
          console.error('Land of Good Places: the ferris wheel\'s sky show failed to load', error);
        },
      );
      return true;
    }
    this.riding = true;
    this.clock = 0;
    this.rate = 1;
    this.cardTime = -1;
    this.waves = 0;
    // **Built and shown at the cut, behind the shut iris — not at the press.**
    // Fresh every visit (see `build`), and the build is the car, five friends
    // and a sky: 52 ms of geometry, measured on the shipped build, which ran
    // in the press's own frame — the last one she saw before the iris began
    // to close. Shown there too, the car, the clouds and the sky show were
    // drawn by every frame of the closing iris and linked sixteen programs
    // one at a time, a 105 ms frame she watched. At the cut nobody sees the
    // frame either costs, and the iris holds shut until the view it built is
    // warm (`core/viewWarmup.ts`). `Game` reads `rideView.camera` once this
    // has run, at the same midpoint. Until then `update` has no car to move,
    // and asks after every part of it.
    //
    // A visit she has already left by the time the iris shuts (a "let me out"
    // in the first quarter-second) builds nothing: `leave` has said `end` to
    // the HUD, and a car built now would outlive the teardown that already ran.
    const visit = ++this.visits;
    // Who sits beside her is asked **now**, at the press: `beginRide`
    // puts her whole line in her backpack, after which there is no front of
    // it to ask (`check:exits`).
    const companion = this.parade?.frontOfLine()?.uid ?? null;
    const cut = (): void => {
      if (!this.riding || visit !== this.visits) return;
      this.car = this.wanted ?? this.world.carAtThePad();
      this.wanted = null;
      this.build(companion);
      this.group.visible = true;
      this.world.setParkWheelVisible(false);
      // Another place entirely, and never meant to be seen from this one.
      this.world.setElsewhereVisible(false);
      this.rideView?.board();
      this.buildCues();
      this.onMoment?.({ kind: 'start' });
      if (this.beginAt) return this.skipAhead();
      this.onMoment?.({
        kind: 'shout',
        text:
          (this.gondola?.passengerCount ?? 0) > 0
            ? 'Everybody in! Up we go!'
            : 'All aboard! Up we go!',
        seconds: 2.6,
      });
    };

    this.player.beginRide(this.holder);
    if (this.onRideChange) this.onRideChange(true, cut);
    else cut();
    return true;
  }

  update(context: FrameContext): void {
    // The wheel's own scenery keeps turning whether anybody is on it or not;
    // that is `wheelProp`'s job and happens through `AnchorPlots`. Nothing here
    // costs a frame unless a child is actually aboard.
    this.awaitCar();
    if (!this.alienAsked && context.elapsed > FETCH_ALIEN_AFTER) {
      this.alienAsked = true;
      SPACE_ALIEN_GLB.load(true).catch(() => undefined);
    }
    if (!this.riding) return;

    const dt = context.dt;
    this.clock += dt * this.rate;

    // 0 all the while she is on the wheel, 1 in space.
    const height = flightHeight(this.clock);
    // The cloud band is a fixed band of world `y` (`clouds.ts`), and this is
    // measured from the launch pad as it always was, so that the park is put
    // away and the Earth comes out at the same height.
    const altitude = this.boardY + height * CLIMB_METRES;

    // On the wheel, then off it and straight up from its top, along the park's
    // up where the wheel stands. The show goes with the car, and never sways
    // with it: a sky that swung would be sick-making rather than cosy.
    const gondola = this.gondola;
    if (gondola) {
      gondola.update(dt, this.clock);
      gondola.root.updateWorldMatrix(true, false);
      this.show.position.copy(gondola.carriage.position).applyMatrix4(gondola.root.matrixWorld);
    }

    // The park's own sky, taken past night — see `DayNight.setSpaceFactor`.
    // Driven from the same curve as the climb, so the sky and the altitude can
    // never disagree about how high up she is.
    this.world.setSpaceFactor(height);

    // The Earth comes out **as the cloud closes over**, asked of the band
    // itself rather than worked out from a fraction of the climb. There used to
    // be a pair of constants here whose comment re-derived 96/340 by hand, so
    // moving CLOUD_BASE silently desynchronised the swap from the curtain
    // meant to hide it — the same shape as CLAUDE.md's hood-face rule, one
    // formula tracking another. Now there is only the one.
    const enveloped = this.clouds?.enveloped(altitude) ?? 0;
    this.space?.setDepth(enveloped);

    // ...and the park goes away behind the same curtain, on the same number.
    // Above the band the Earth is out — three hundred metres of planet against
    // a hundred and ten metres of park — and looking down through the glass
    // floor showed the real park sitting in front of the planet it is meant to
    // be part of. Both halves of the swap now happen inside the cloud, which is
    // the only reason the cloud is there.
    this.showPark(enveloped < PARK_HIDDEN_FROM);

    this.gondola?.setLampGlow(clamp01((height - 0.25) / 0.4));

    // Fades the band out above itself and hides it altogether once there is
    // nothing left to see: in space there is no weather, and left alone the
    // band sat under the gondola for the whole forty seconds up there like a
    // white floor beneath a child looking at the Earth.
    this.clouds?.setAltitude(altitude);
    if (this.rideView) this.clouds?.update(dt, this.clock, this.rideView.camera);
    this.layCar(altitude);
    this.world.lightFrom(this.sunwards);
    this.space?.update(dt, this.clock, this.sunwards);
    this.updateFriends(dt);
    this.sparks?.update(dt);
    this.aimCamera(dt);
    this.showFlight();
    this.dust?.update(dt, height * FLIGHT_METRES, climbing(this.clock) * FLIGHT_METRES, height, this.calm);

    this.fireCues();

    if (this.clock >= RIDE_END && this.cardTime < 0) this.showCard();

    if (context.input.pointerPress && this.pointAt(context.input.pointerPress)) context.input.takePointerPress();
    if (!this.riding) return;
    if (this.cardTime < 0 && context.input.justPressed('jump')) this.waveAhead();

    if (this.cardTime >= 0) {
      this.cardTime += dt;
      // `interact` is not read here — `world/InteractRouter.ts` holds the only
      // reader in the game and routes it back through {@link dismissCard} via
      // the `cardDismissable` claim. `jump` is still read directly: it means
      // the same thing wherever she is standing, so it cannot be aimed at the
      // wrong thing.
      const pressed = context.input.justPressed('jump');
      if (this.cardTime > CARD_LOCKOUT && (pressed || this.cardTime > CARD_TIMEOUT)) {
        this.leave();
      }
    }
  }

  /**
   * True while the end card is up and past its lockout — so a press means
   * "yes, take me back" and nothing else.
   *
   * Exclusive by construction: the card is a full-screen thing over a ride that
   * already owns the player, so there is no chip it could disagree with. Read by
   * `world/InteractRouter.ts`.
   */
  get cardDismissable(): boolean {
    return this.cardTime >= 0 && this.cardTime > CARD_LOCKOUT;
  }

  /** "Yes, take me back" — the end card's own press. */
  dismissCard(): void {
    if (!this.cardDismissable) return;
    this.leave();
  }

  /**
   * Puts her down beside the wheel and gives the park back.
   *
   * Only the *state* changes here. Everything a child can see — the gondola,
   * the clouds, the space show and the sky's space factor — is left exactly as
   * it is and torn down by {@link hideRide} instead, which `Game` calls at the
   * **midpoint of the iris wipe**, which is also where the camera swaps back.
   * Doing it here meant the closing half of that wipe was spent looking through
   * the gondola's own camera at three hundred metres with the gondola gone and
   * a daylight sky behind it.
   */
  private leave(): void {
    if (!this.riding) return;
    this.riding = false;
    this.cardTime = -1;

    // The wheel's planned exit — checked by `endRide`'s put-down rule.
    const { x, z, facing } = FERRIS_WHEEL_EXIT;
    this.player?.endRide({ x, y: terrainHeight(x, z), z, facing });
    this.onMoment?.({ kind: 'end' });

    if (this.onRideChange) this.onRideChange(false);
    // Nobody is driving a wipe (a headless trace, a torn-down game): there is
    // no midpoint to wait for, so do it now rather than leaking a sky stuck in
    // space and a hidden ferris wheel.
    else this.hideRide();
  }

  /**
   * Takes the ride off the screen. Called behind the closed iris.
   *
   * Putting the park's sky back is the part that must never be missed: a child
   * who quits half way up must not leave the whole park in space.
   */
  hideRide(): void {
    this.group.visible = false;
    this.world.standWheelAt(this.car);
    this.world.setParkWheelVisible(true);
    this.world.setElsewhereVisible(true);
    // Whatever height she left at — quitting from the top must not leave the
    // park she is being put back into invisible.
    this.world.setParkVisible(true);
    this.world.setSpaceFactor(0);
    this.teardown();
  }

  /**
   * The car is down at the foot of the wheel, where she got in — so getting
   * out can be seen from where she stands (`Game`'s way out of first person),
   * rather than wiped from up in the sky.
   */
  get carAtTheFoot(): boolean {
    return atTheFoot(this.clock);
  }

  /**
   * True while the car should be drawn again over the finished frame.
   *
   * **A cloud must never come between a child and the car she is sitting in.**
   * The camera is bolted inside the gondola, so the car is by definition the
   * nearest thing in the world — but a cloud puff is a twelve-metre sphere the
   * ride flies straight through, and while it is passing, parts of it are
   * genuinely nearer to the eye than parts of the car around it. The depth
   * buffer is right and the picture is wrong: cloud across the window frames,
   * cloud over the pets in their chairs.
   *
   * So the car is a **viewmodel**, the same way a held object is in a
   * first-person game: the world is drawn, the depth buffer is cleared, and the
   * car is drawn again on top of it. Nothing outside the car can ever cover it,
   * and inside its own second pass it still depth-sorts against itself, so the
   * seats, the pets and the far window are all in the right order.
   *
   * Only while she is in among the clouds ({@link layCar}).
   */
  get drawsCarInFront(): boolean {
    return this.riding && this.gondola !== null && this.carInFront;
  }

  get isRiding(): boolean {
    return this.riding;
  }

  /** Escape, B, Backspace, the ✕ (`Game.endableRide`). */
  endRide(): void {
    this.leave();
  }

  private buildCues(): void {
    const lookHint = this.touch ? 'drag to look around!' : 'use the arrows or a stick to look around!';
    const wave = (who: string): string => (this.touch ? `Tap ${who}` : `Press Space or A, or click ${who}`);
    this.cues = [
      { at: TURN_FROM + 6, say: `Try it — ${lookHint}` },
      { at: LET_GO_AT, say: 'And off we fly!' },
      { at: LET_GO_AT + 5, say: 'Look how small the park is!' },
      { at: LET_GO_AT + 8.5, say: 'Through the clouds!' },
      { at: SPACE_FROM - 1.5, say: 'Look — the whole Earth!' },
      { at: SPACE_TO + 1, say: 'Bye bye, space!' },
      { at: HOOK_AT, say: 'Back on the wheel!' },
      { at: RIDE_END - 5, say: 'Nearly home!' },
    ];
    this.sightings = [
      { of: 'ripika', say: "It's Space RiPika!", wave: `${wave('RiPika')} to wave!` },
      { of: 'alien', say: 'A flying saucer!', wave: `${wave('the alien')} to wave back!` },
      { of: 'nebula', say: 'A nebula made of sweets!', wave: `${wave('the nebula')} — it sparkles!` },
      { of: 'turtles', say: 'Space turtles, paddling by!', wave: `${wave('the turtles')} to wave!` },
    ].map((words) => ({ ...words, of: words.of as FriendId, saidAt: -1, waved: false }));
    this.wordsAt = -WORDS_APART;
  }

  /**
   * Whichever beat is most fully out, so the passengers have something to
   * watch. Scratch — copied straight into the gondola, never held.
   */
  private readonly attraction = new Vector3();

  private updateFriends(dt: number): void {
    // Whoever came last is what everybody in the car looks at: each is there
    // because its words have just said so.
    let watched = false;
    const upright = (this.rideView?.camera.aspect ?? 1) < 1;
    for (const friend of this.friends) {
      const here = passing(friend.id, this.clock);
      friend.setPresence(here ? 1 : 0);
      if (!here) continue;
      friend.root.rotation.y = placeFriend(friend.id, this.clock, upright, friend.root.position);
      friend.update(dt, this.clock);
      if (!closeBy(friend.id, this.clock)) continue;
      watched = true;
      this.attraction.copy(friend.root.position);
    }

    // Nothing out there worth turning round for: back to the window. The
    // show's coordinates are already car-space — `fromAngle` measures from the
    // child's own seat — so this needs no conversion.
    this.gondola?.watch(watched ? this.attraction : null);
  }

  /**
   * Where the camera looks — driven by the child, not by the show.
   *
   * Unchanged from the mini-game, deliberately: the show is spread all round
   * the gondola, so turning to find things is meant to be hers to do. All the
   * feel lives in `core/RideCamera`, and the two things only this ride knows
   * are its clock and the establishing tilt below.
   */
  private aimCamera(dt: number): void {
    // While the car is still at the bottom there is nothing out of the window
    // but grass, so the ride starts by looking *up* — at the spokes, the hub
    // and the cars swinging above. Gone within a few seconds either way.
    const establishing =
      this.clock < ESTABLISHING_SECONDS
        ? ESTABLISHING_PITCH * (1 - smoothstep(0, 1, this.clock / ESTABLISHING_SECONDS))
        : 0;
    const look = this.rideView?.update(dt, this.clock, establishing);
    this.onMoment?.({ kind: 'stick', stick: look?.touch ?? null });
  }

  private fireCues(): void {
    for (const cue of this.cues) {
      if (cue.fired || this.clock < cue.at) continue;
      cue.fired = true;
      if (cue.unless?.()) continue;
      this.shout(cue.say);
    }
    // A friend is named when she can see it, and not before: never words about
    // a thing that is not in front of her.
    if (this.clock < this.wordsAt + WORDS_APART || this.clock > SPACE_TO) return;
    for (const words of this.sightings) {
      const friend = this.friends.find(({ id }) => id === words.of);
      if (words.waved || !friend || (words.saidAt >= 0 && this.clock < words.saidAt + WAVE_WORDS_AFTER) || !this.inFront(friend)) continue;
      if (words.saidAt < 0) {
        words.saidAt = this.clock;
        this.shout(words.say);
        return;
      }
      words.waved = true;
      if (friend.greeted) continue;
      this.shout(words.wave);
      return;
    }
  }

  private shout(text: string, seconds?: number): void {
    this.wordsAt = this.clock;
    this.onMoment?.({ kind: 'shout', text, ...(seconds === undefined ? {} : { seconds }) });
  }

  /** It is well inside the window she looks through. */
  private inFront(friend: SpaceFriend): boolean {
    const camera = this.rideView?.camera;
    if (!camera || !friend.greetable) return false;
    camera.updateWorldMatrix(true, false);
    const middle = friend.hitTarget.getWorldPosition(this.scratch);
    if (friend.reach / middle.distanceTo(camera.getWorldPosition(this.eyeAt)) < BIG_ENOUGH) return false;
    const at = middle.project(camera);
    if (at.z > 1 || Math.abs(at.y) > 0.8) return false;
    const half = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect;
    return Math.atan(Math.abs(at.x) * half) < Math.min(IN_FRONT, Math.atan(half) - FROM_THE_EDGE);
  }

  /** Did it press anybody, or the card? */
  private pointAt(press: { readonly x: number; readonly y: number }): boolean {
    // The card says "Tap to go back to the park", so a tap has to do it — on a
    // phone there is no other press that can.
    if (this.cardTime >= 0) {
      if (this.cardTime > CARD_LOCKOUT) this.leave();
      return true;
    }
    if (!this.rideView) return false;
    const canvas = document.getElementById('game-canvas');
    if (!(canvas instanceof HTMLCanvasElement)) return false;
    const bounds = canvas.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return false;

    this.pointer.set(
      ((press.x - bounds.left) / bounds.width) * 2 - 1,
      -((press.y - bounds.top) / bounds.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.rideView.camera);

    for (const friend of this.friends) {
      if (!friend.greetable) continue;
      if (this.raycaster.intersectObject(friend.hitTarget, false).length === 0) continue;
      this.greet(friend, this.raycaster.ray);
      return true;
    }
    return false;
  }

  /** Space, or A: a wave to whichever friend is nearest the middle of what she sees. */
  private waveAhead(): void {
    const camera = this.rideView?.camera;
    if (!camera) return;
    let nearest: SpaceFriend | null = null;
    let from = 1;
    for (const friend of this.friends) {
      if (!friend.greetable) continue;
      const at = friend.hitTarget.getWorldPosition(this.scratch).project(camera);
      const away = Math.max(Math.abs(at.x), Math.abs(at.y));
      if (at.z > 1 || away >= from) continue;
      nearest = friend;
      from = away;
    }
    if (nearest) this.greet(nearest);
  }

  private get friends(): readonly SpaceFriend[] {
    // In the order they come by.
    return [this.ripika, this.alien, this.nebula, this.turtles].filter(
      (friend): friend is SpaceFriend => friend !== null,
    );
  }

  /** Somebody waved. Everybody is delighted about it. */
  private greet(friend: SpaceFriend, along?: Ray): void {
    const first = !friend.greeted;
    friend.wave(along);
    this.gondola?.rejoice();
    // The nebula has a sparkle of its own.
    if (friend.id !== 'nebula') this.sparks?.burst(friend.sparkPoint(this.scratch), first ? 30 : 16, friend.id === 'ripika' ? 0.7 : 1.4);
    if (first) {
      this.waves += 1;
      this.shout(GREETING[friend.id], 2.2);
    }
  }

  private showCard(): void {
    this.cardTime = 0;
    this.rate = 0;
    this.onMoment?.({
      kind: 'card',
      title: 'What a ride!',
      line: wavesLine(this.waves),
      hint: this.touch ? 'Tap to go back to the park' : 'Press Space to go back to the park',
    });
  }

  dispose(): void {
    this.teardown();
  }
}

// ------------------------------------------------------------------ helpers
//
// Straight from the mini-game.

const GREETING: Record<FriendId, string> = {
  alien: 'The alien waves back!',
  ripika: 'RiPika waves back!',
  nebula: 'The nebula sparkles back at you!',
  turtles: 'The space turtles wave their flippers!',
};

function wavesLine(waves: number): string {
  switch (waves) {
    case 0:
      return 'All the way to space and back.';
    case 1:
      return 'You waved at a friend in space!';
    case 2:
    case 3:
      return 'You made friends all round the sky!';
    default:
      return 'You waved at EVERYONE in space!';
  }
}
