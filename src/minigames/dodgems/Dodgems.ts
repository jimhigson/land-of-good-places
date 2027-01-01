import {
  Vector3,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  RingGeometry,
  Scene,
} from 'three';
import type { SelfieSubject } from '../../selfie/rideSeat';
import { LabelManager } from '../../ui/LabelManager';
import { PALETTE } from '../../core/palette';
import { Rng, TAU, angleDelta, clamp, clamp01, damp, turnTowards } from '../../core/mathUtils';
import { cameraOffset } from '../../core/cameraRig';
import { screenBasis, screenToWorldX, screenToWorldZ } from '../../core/screenBasis';
import { clothesOf } from '../../entities/kidLook';
import { gameStore } from '../../state';
import { createArena, type Arena } from './arena';
import { createCar, type CarModel, type DriverKind } from './car';
import { createGiggles, type Giggles } from './giggles';
import { createDodgemsHud, type DodgemsHud } from './hud';
import { createSparks, type Sparks } from './sparks';
import type { HeldStick } from '../../core/input/heldStick';
import { createSteering } from './steering';
import { createWobblyTree, type AppleTarget, type WobblyTree } from './tree';
import { createPortraitStrip, type PortraitInfo, type PortraitStrip } from '../portraitStrip';
import { ART } from '../../art/style/artPalette';
import {
  ARENA_RADIUS,
  BUMP_THRESHOLD,
  CAR_BOUNCE,
  CAR_RADIUS,
  TREE_BOUNCE,
  TREE_RADIUS,
  WALL_BOUNCE,
} from './layout';
import { BACK_TO_THE_PARK, hintWords } from '../hintWords';
import type { MiniGame, MiniGameContext, MiniGameFrame } from '../types';
import { notToon } from '../../art/style/notToon';

/**
 * **The Dodgems** — bump the cars, bonk the tree.
 *
 * The rules that make it a Land of Good Places ride rather than a driving game:
 *
 * - **You cannot lose and you cannot crash badly.** Every collision is a bounce
 *   and a giggle. There is no damage, no spinning out, no being stuck.
 * - **The rivals are bumblers.** They potter towards cheerful targets — a spot
 *   on the floor, another car, quite often the tree — and they are capped a
 *   little slower than the player. None of them is ever *coming for you*.
 * - **The tree is the point.** It is worth its own counter on the HUD, the
 *   rivals go for it too so it goes off even when the player is doing something
 *   else, and hitting it fires all four gags at once.
 *
 * Driving is deliberately the simplest thing that is still fun: **press a
 * direction and the car goes that way**, immediately, and holding the button
 * with no direction carries on. There is no brake, no reverse and no
 * handbrake, because there is no situation in this rink where a six-year-old
 * needs one — and there is nothing to steer *round*, because the car does not
 * turn before it goes. See {@link Dodgems.driveCars} for the CONTROL RULE this
 * obeys and the two bugs it deleted.
 */

// ------------------------------------------------------------------- tuning

/** How long a ride lasts. Long enough to get good at it, short enough to want another. */
const RIDE_SECONDS = 78;

/** Seconds of 3-2-1 before the off. */
const COUNTDOWN = 3.2;

/** Seconds the finish card sits there before a press will dismiss it. */
const RESULT_LOCKOUT = 1.1;
/** Seconds after which the finish card dismisses itself. */
const RESULT_TIMEOUT = 11;

/** Push while the go button is held, m/s². */
const THRUST = 13;
/**
 * Thrust for the gentlest ask that still counts as one, as a fraction of full.
 *
 * The player's push is scaled by how far the stick or thumb is pushed, so a
 * gentle push really is a gentle drive — but not scaled all the way down to
 * nothing. A thumb a hair past the dead-zone, or a child resting a thumb while
 * leaning on the go button, would otherwise ask for ~2% thrust and the car
 * would sit there looking broken. From here to full is the analogue range: it
 * settles at about 2.2 m/s against 3.8 m/s flat out, so half speed for a
 * feather-touch, which is a difference a child can feel and steer by.
 *
 * Only ever reached by a genuinely analogue control. Keys and the d-pad are
 * all-or-nothing and hand in a full-length direction, so they get full thrust,
 * as does the go button pressed with no direction at all.
 */
const GENTLEST_PUSH = 0.4;
/** Everything on this floor slides to a stop eventually. */
const DRAG = 1.65;
/** Cruising speed under power. Rivals get less. */
const PLAYER_TOP_SPEED = 7.4;
const RIVAL_TOP_SPEED = 5.9;
/** Nothing may exceed this, however hard it is hit. */
const SPEED_LIMIT = 13;
/**
 * How fast a car swings its nose round to face the way it is **already**
 * travelling, rad/s. Snappy: this is not a lorry.
 *
 * All but cosmetic, and deliberately so — see the CONTROL RULE note on
 * {@link Dodgems.driveCars}. No *steering* is downstream of it: while a
 * direction is being asked for, the car drives that way whatever its nose is
 * doing, and this number only decides how quickly the model catches up.
 *
 * The one exception, and the reason this is "all but" rather than "purely":
 * the go-button-with-no-direction branch drives along `car.yaw`, so at zero
 * the nose would never catch up with anything and that branch would drive the
 * spawn heading for ever. It is also the divisor for `car.turn`, the lean
 * signal, which would be undefined at zero.
 */
const TURN_RATE = 5.2;

/**
 * Below this speed the nose stops chasing the velocity, m/s.
 *
 * A car nudging along at a hundredth of a metre a second has a direction of
 * travel that is mostly noise, and a model that snapped round to face it would
 * shiver. Mirrors `Player`'s own facing threshold for the same reason.
 */
const FACING_SPEED = 0.4;

/** Seconds a driver looks startled after a wallop. */
const SURPRISE_SECONDS = 0.7;
/**
 * Seconds before the same car can set the tree off again.
 *
 * Without this, a car held against the trunk re-bonks every frame: the counter
 * ran to five in a second and a half of the first playtest, and the four gags
 * restarted so often that none of them ever got to finish.
 */
const TREE_GAP = 0.9;
/** Same idea for the bump counter, so leaning on somebody is not a score. */
const BUMP_GAP = 0.22;
/** Seconds between giggle bubbles from the same car, so a pile-up is not a wall of text. */
const GIGGLE_GAP = 0.55;
/** Same idea for the portraits: a four-car pile-up should not strobe the edge
 *  of the screen. Longer than the bump counter's gap, which is only there to
 *  stop leaning on somebody scoring. */
const PORTRAIT_GAP = 0.5;

/** How long "GO!" stays up after the countdown ends. */
const GO_SECONDS = 0.8;
/** How long the "here is how to drive" line stays under the counters. */
const HINT_SECONDS = 4;

/**
 * Camera framing.
 *
 * Pseudo-top-down: high enough that a child can see the whole rink and plan a
 * run at the tree, tilted enough that the cars and the drivers' faces are still
 * three-dimensional objects rather than roofs. Fixed yaw — a rotating camera in
 * a game about steering is how a six-year-old ends up driving into the wall.
 */
const CAMERA_YAW = 0.42;
/**
 * 42° above the horizon — a shade steeper than the park's 38°, and a long way
 * off straight down. Authored at 56° first, which showed the player the roofs
 * of the cars and the tops of the drivers' heads; the faces are the whole point
 * of the drivers, so the camera came back down until they read.
 */
const CAMERA_PITCH = 0.74;
const CAMERA_DISTANCE = 70;

/**
 * The rink's ground-plane axes, solved once from the fixed camera yaw.
 *
 * Steering, and the camera's own panning, both read this — so "up the screen"
 * cannot come to mean one thing to the child's thumb and another to the view
 * that thumb is looking at. See `core/screenBasis.ts` for the CONTROL RULE.
 */
const BASIS = screenBasis(CAMERA_YAW);

/** World radius the framing tries to keep on screen. */
const FRAME_RADIUS = ARENA_RADIUS + 2.6;
/** Never zoom out past this, however narrow the phone is — see `resize`. */
const MAX_VIEW_HEIGHT = 42;
const MIN_VIEW_HEIGHT = 21;

/** The rivals. Cheerful, varied, and all of them fond of that tree. */
const RIVALS: readonly { name: string; car: number; driver: DriverKind }[] = [
  {
    name: 'RiPika',
    car: PALETTE.markerLemon,
    driver: { kind: 'ripika' },
  },
  {
    name: 'Pip',
    car: PALETTE.markerMint,
    driver: { kind: 'kid', hair: 0x6b4a8f, outfit: PALETTE.markerMint, hairStyle: 'short' },
  },
  {
    name: 'Nell',
    car: PALETTE.markerSky,
    driver: { kind: 'kid', hair: 0xd2694a, outfit: PALETTE.markerSky, hairStyle: 'bob' },
  },
  {
    name: 'Otto',
    car: PALETTE.markerLilac,
    driver: { kind: 'kid', hair: 0x4a3a52, outfit: PALETTE.markerLilac, hairStyle: 'short' },
  },
  {
    name: 'Bea',
    car: PALETTE.flowerRed,
    driver: { kind: 'kid', hair: 0xf0d27a, outfit: PALETTE.flowerRed, hairStyle: 'bunches' },
  },
];

type Phase = 'countdown' | 'riding' | 'celebrating';

interface Car {
  readonly model: CarModel;
  readonly isPlayer: boolean;
  readonly name: string;
  readonly topSpeed: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** Which way the model points. Follows the velocity; never steers it. */
  yaw: number;
  /** How hard the nose is swinging this frame, -1..1. Drives the lean only. */
  turn: number;
  squash: number;
  surprise: number;
  giggleCooldown: number;
  treeCooldown: number;
  bumpCooldown: number;
  /** Seconds before this driver's portrait may bounce again — see `pop`. */
  portraitCooldown: number;
  /** What the portrait is currently showing, so it is only written when it
   *  changes rather than six times a frame. */
  portraitHappy: boolean;
  /** Rival brain: where it is pottering off to, and for how long. */
  targetX: number;
  targetZ: number;
  targetTimer: number;
}

class Dodgems implements MiniGame {
  readonly id = 'dodgems';
  readonly title = 'Dodgems';
  readonly scene = new Scene();
  readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, CAMERA_DISTANCE * 3);

  private context: MiniGameContext | null = null;
  private arena: Arena | null = null;
  private tree: WobblyTree | null = null;
  private sparks: Sparks | null = null;
  private giggles: Giggles | null = null;
  private hud: DodgemsHud | null = null;
  private portraits: PortraitStrip | null = null;
  private steering: HeldStick | null = null;
  private readonly cars: Car[] = [];
  private readonly rng = new Rng(0xd0d63e);
  /** The ring painted on the floor under the player's car — "this one is you". */
  private youMarker: Mesh | null = null;

  private phase: Phase = 'countdown';
  private countdown = COUNTDOWN;
  private rideTime = 0;
  private resultTime = 0;
  private bumps = 0;
  private treeBonks = 0;
  private celebrationBurst = 0;
  /** Seconds of "GO!" left on the countdown's last frame. */
  private goLeft = 0;
  /** Seconds left showing the how-to-drive line. */
  private hintLeft = 0;
  private aspect = 1;
  private viewHeight = MIN_VIEW_HEIGHT;
  /** CSS pixels, kept only so the giggle bubbles can be sized on screen rather
   *  than in the world — see `worldUnitsPerPixel` below. */
  private viewportHeight = 1;
  private viewportWidth = 1;
  /** The rink's own label owner — "TWEET!?" and the giggles. See `ui/LabelManager.ts`. */
  private readonly labels = new LabelManager();
  private focusX = 0;
  private focusZ = 0;
  private taughtSteering = false;

  // ------------------------------------------------------------------ setup

  init(context: MiniGameContext): void {
    this.context = context;

    this.scene.add(new HemisphereLight(PALETTE.ambientDay, PALETTE.grass, 1.15));

    // The rig the art was approved under (ART_DIRECTION.md §6). No shadow pass:
    // this is a flat storybook rink and shadows would double its draw calls for
    // something the style does not ask for.
    const key = new DirectionalLight(PALETTE.sunDay, 2.2);
    key.position.set(18, 34, 26);
    this.scene.add(key, key.target);

    const fill = new DirectionalLight(PALETTE.skyDayBottom, 0.6);
    fill.position.set(-26, 16, -18);
    this.scene.add(fill);

    this.arena = createArena();
    this.scene.add(this.arena.root);

    this.tree = createWobblyTree();
    this.scene.add(this.tree.root);
    this.labels.add(this.tree.label);

    this.sparks = createSparks();
    this.scene.add(this.sparks.root);

    this.giggles = createGiggles();
    this.scene.add(this.giggles.root);
    for (const label of this.giggles.labels) this.labels.add(label);

    this.buildCars();

    // Six near-identical little cars in a circle, and one of them is yours: the
    // ring is how a child finds theirs again after a four-car pile-up. Painted
    // on the floor rather than floated above the car, because from this angle
    // anything above a car ends up over somebody else's.
    this.youMarker = new Mesh(
      new RingGeometry(1.15, 1.4, 32),
      notToon('marker', new MeshBasicMaterial({
        color: PALETTE.blossomWhite,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        toneMapped: false,
      })),
    );
    this.youMarker.rotation.x = -Math.PI / 2;
    this.youMarker.renderOrder = 1;
    this.scene.add(this.youMarker);

    this.steering = createSteering(context.hands);

    // A little head for every driver, docked at the edges of the screen — the
    // same shared strip the water fight uses, for the same reason: the family
    // asked for portraits instead of labels over the play area. Built in the
    // same order as `this.cars` (rivals, then the player), so an index into
    // one is always an index into the other.
    this.portraits = createPortraitStrip(context.overlay, this.cars.map(portraitFor));

    this.hud = createDodgemsHud(context.overlay);
    this.hud.setBumps(0);
    this.hud.setTreeBonks(0);
    this.hud.setTime(RIDE_SECONDS);

    this.applyCamera();
  }

  private buildCars(): void {
    const group = new Group();
    group.name = 'dodgems:cars';
    this.scene.add(group);

    // Everyone starts spread evenly round the outside, nose towards the middle
    // — which is where the tree is, which is the first thing anybody should hit.
    const total = RIVALS.length + 1;
    const startRadius = ARENA_RADIUS - 3.2;

    RIVALS.forEach((rival, index) => {
      const angle = ((index + 1) / total) * TAU;
      const model = createCar({ body: rival.car, driver: rival.driver });
      group.add(model.root);
      this.cars.push(this.makeCar(model, rival.name, false, angle, startRadius, RIVAL_TOP_SPEED));
    });

    // The player drives as themselves: the kid standing in the park, in a pink
    // car, so the one you are steering is recognisably *you*.
    const player = (this.context?.store ?? gameStore).get().player;
    const model = createCar({
      body: PALETTE.markerPink,
      driver: {
        kind: 'kid',
        hair: player.hairColour,
        outfit: player.outfitColour,
        outfitArms: player.outfitArmsColour,
        clothes: clothesOf(player),
        hairStyle: 'bunches',
      },
    });
    group.add(model.root);
    this.cars.push(this.makeCar(model, 'You', true, 0, startRadius, PLAYER_TOP_SPEED));

    for (const car of this.cars) {
      car.model.root.position.set(car.x, 0, car.z);
      car.model.root.rotation.y = car.yaw;
    }
  }

  private makeCar(
    model: CarModel,
    name: string,
    isPlayer: boolean,
    angle: number,
    radius: number,
    topSpeed: number,
  ): Car {
    return {
      model,
      isPlayer,
      name,
      topSpeed,
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
      vx: 0,
      vz: 0,
      // Facing round the rink, not at the tree. Six cars all pointed at the
      // middle turned the first two seconds of every ride into one pile-up in
      // the centre, which is funny once and then is simply where the ride is.
      // Yaw 0 looks down +Z, the park's convention.
      yaw: Math.atan2(-Math.sin(angle), Math.cos(angle)),
      turn: 0,
      squash: 0,
      surprise: 0,
      giggleCooldown: 0,
      treeCooldown: 0,
      bumpCooldown: 0,
      portraitCooldown: 0,
      // Starts disagreeing with the driver on purpose, so the first frame
      // writes the real face and the two can never boot out of step.
      portraitHappy: false,
      targetX: 0,
      targetZ: 0,
      targetTimer: 0,
    };
  }

  // ------------------------------------------------------------------ frame

  update(frame: MiniGameFrame): void {
    const { dt, elapsed, input } = frame;
    const steer = this.steering?.read() ?? { x: 0, y: 0, wants: false, touch: null };
    this.hud?.setStick(steer.touch);

    switch (this.phase) {
      case 'countdown':
        this.countdown -= dt;
        this.hud?.setCount(countdownText(this.countdown));
        if (this.countdown <= 0) {
          // "GO!" is the last frame of the 3-2-1 rather than a banner of its
          // own — it is already on screen from `countdownText`, and it is
          // cleared a beat into the ride by `goLeft` below.
          this.goLeft = GO_SECONDS;
          this.phase = 'riding';
        }
        // Everybody idles in place until the off — but the tree and the lights
        // are already alive, so the rink never looks like a paused screenshot.
        break;

      case 'riding': {
        this.rideTime += dt;
        if (this.goLeft > 0) {
          this.goLeft -= dt;
          if (this.goLeft <= 0) this.hud?.setCount(null);
        }
        if (this.hintLeft > 0) {
          this.hintLeft -= dt;
          if (this.hintLeft <= 0) this.hud?.setHint(null);
        }
        this.driveCars(dt, input.hold || steer.wants, steer.x, steer.y);
        this.teach(steer.wants);
        this.hud?.setTime(RIDE_SECONDS - this.rideTime);
        if (this.rideTime >= RIDE_SECONDS) this.celebrate();
        break;
      }

      case 'celebrating':
        this.resultTime += dt;
        // The rivals carry on bumping about behind the card. A rink that
        // freezes the moment the bell goes feels switched off.
        this.driveCars(dt, false, 0, 0);
        this.celebrationBurst -= dt;
        if (this.celebrationBurst <= 0) {
          this.celebrationBurst = 0.4;
          this.throwConfetti();
        }
        if (
          this.resultTime > RESULT_LOCKOUT &&
          (input.holdPressed || input.quit || this.resultTime > RESULT_TIMEOUT)
        ) {
          this.reportResult();
        }
        break;
    }

    this.resolveCollisions();
    this.animate(dt, elapsed);
    this.tree?.update(dt, elapsed, this.appleTargets(), this.worldUnitsPerPixel);
    this.sparks?.update(dt);
    this.giggles?.update(dt, this.worldUnitsPerPixel);
    this.arena?.update(elapsed);
    this.updateCamera(dt);
    // Last, against the camera just placed: which of the rink's words are drawn.
    this.labels.resolve({ camera: this.camera, width: this.viewportWidth, height: this.viewportHeight }, dt);
  }

  /**
   * One second of driving, for everybody.
   *
   * The player's car and a rival's car run through exactly the same physics —
   * only the choice of direction differs. That is deliberate: it means a rival
   * bumping the player and the player bumping a rival feel identical, and it
   * leaves one set of numbers to tune rather than two.
   *
   * **The CONTROL RULE, which this method exists to obey** (GAME_DESIGN.md;
   * the reasoning lives in `core/screenBasis.ts`). Press a direction and the
   * car goes *that way*, straight away. The car's own heading is never part of
   * deciding where the next push goes — the push is aimed by the thumb alone,
   * through the rink's fixed screen basis, and the model is turned afterwards
   * to face however the car ends up travelling.
   *
   * This replaced a scheme where the stick chose a **target heading**, the car
   * swung its nose towards it at {@link TURN_RATE} and thrust along the nose.
   * Two family-reported bugs fall out of that design rather than out of any
   * one line of it, and both are gone by construction here:
   *
   * - **"Left and right are inverted."** They were not, but a car that keeps
   *   its old momentum while its nose swings round *reads* as inverted: press
   *   left at speed and the car carried on rightwards for the best part of a
   *   second, pointing the wrong way while it did. Now the leftward push lands
   *   on the velocity the same frame the key goes down.
   * - **"The car cannot rotate all the way round."** Holding left aimed at a
   *   fixed compass direction, so the car turned until it faced screen-left
   *   and then stopped — an angle clamp, from a child's point of view. There
   *   is no target angle here to be clamped at.
   *
   * **How hard, as well as which way.** The player's push is scaled by how far
   * the stick or thumb is deflected, floored at {@link GENTLEST_PUSH} — a nudge
   * is a potter, full lock is flat out. Only the player: a rival's ask is
   * metres to wherever it is going, which says nothing about speed.
   */
  private driveCars(dt: number, playerGo: boolean, steerX: number, steerY: number): void {
    for (const car of this.cars) {
      // Where this car is asking to go, in world metres. The player's ask is
      // screen-space (that is what a thumb means: "up" is away from the
      // child); a rival's is simply the way to wherever it is pottering off to.
      let wantX = 0;
      let wantZ = 0;
      let going = false;

      if (car.isPlayer) {
        wantX = screenToWorldX(BASIS, steerX, steerY);
        wantZ = screenToWorldZ(BASIS, steerX, steerY);
        going = playerGo;
      } else {
        this.thinkRival(car, dt);
        wantX = car.targetX - car.x;
        wantZ = car.targetZ - car.z;
        going = true;
      }

      // Split the ask into a pure direction and, for the player only, how hard
      // it was asked for.
      //
      // The direction is all a rival's ask has to say: two metres from its
      // target and twenty metres from it are both simply "that way", so its
      // length is metres and gets normalised away.
      //
      // The player's length is not metres, it is how far the stick or thumb is
      // pushed (`steering.ts` clips it to a unit circle, so a diagonal is a
      // diagonal), and throwing that away would make every deflection past the
      // dead-zone full throttle. It is kept, floored at {@link GENTLEST_PUSH}
      // so the gentlest ask still drives, and used to scale the push below.
      let driveX = 0;
      let driveZ = 0;
      let throttle = 1;
      const wantLength = Math.hypot(wantX, wantZ);
      if (wantLength > 0.001) {
        driveX = wantX / wantLength;
        driveZ = wantZ / wantLength;
        if (car.isPlayer) {
          throttle = GENTLEST_PUSH + (1 - GENTLEST_PUSH) * Math.min(1, wantLength);
        }
      } else if (going) {
        // Go pressed with nothing else said — a child who only ever holds the
        // button, or a thumb parked dead centre. Carry on the way the car is
        // already pointing, which is the one-button game the framework
        // promises. Not tank controls: no input ever *changes* this heading,
        // it only ever follows the car's own travel.
        driveX = Math.sin(car.yaw);
        driveZ = Math.cos(car.yaw);
      }

      if (going && (driveX !== 0 || driveZ !== 0)) {
        // Ease the push off as the car approaches its cruising speed, so top
        // speed is a gentle ceiling rather than a wall. Measured **along the
        // asked-for direction**, not as raw speed: a car already flat out to
        // the right has no room left rightwards, but must still get a full
        // push when the child asks for left — measuring raw speed would leave
        // a fast car unable to change direction at all, which is the very
        // sluggishness this rework is here to delete.
        const along = car.vx * driveX + car.vz * driveZ;
        const room = clamp01(1 - along / car.topSpeed);
        car.vx += driveX * THRUST * throttle * room * dt;
        car.vz += driveZ * THRUST * throttle * room * dt;
      }

      car.vx -= car.vx * DRAG * dt;
      car.vz -= car.vz * DRAG * dt;

      const speed = Math.hypot(car.vx, car.vz);
      if (speed > SPEED_LIMIT) {
        car.vx = (car.vx / speed) * SPEED_LIMIT;
        car.vz = (car.vz / speed) * SPEED_LIMIT;
      }

      car.x += car.vx * dt;
      car.z += car.vz * dt;

      // --- the model catches up ------------------------------------------
      // Last, and pointedly so: the nose follows the *velocity*, which by this
      // point is already decided. Nothing above reads `car.yaw` except the
      // "go pressed, nothing asked" case, which is only ever this same
      // travel direction handed back. `atan2(x, z)` is the park's heading
      // convention — it increases anticlockwise about +Y, exactly as
      // three.js's own `rotation.y` does, so the model needs no fudge.
      const previousYaw = car.yaw;
      if (speed > FACING_SPEED) {
        car.yaw = turnTowards(car.yaw, Math.atan2(car.vx, car.vz), TURN_RATE * dt);
      }
      // How hard the car is swinging round, -1..1 (1 = the nose is slewing
      // flat out). The model leans on this — a car flicked sideways by a
      // bump rocks, a car changing its mind at speed heels over into it.
      car.turn = dt > 0 ? clamp(angleDelta(previousYaw, car.yaw) / (TURN_RATE * dt), -1, 1) : 0;

      car.squash = Math.max(0, car.squash - dt * 2.2);
      car.surprise = Math.max(0, car.surprise - dt);
      car.giggleCooldown = Math.max(0, car.giggleCooldown - dt);
      car.treeCooldown = Math.max(0, car.treeCooldown - dt);
      car.bumpCooldown = Math.max(0, car.bumpCooldown - dt);
      car.portraitCooldown = Math.max(0, car.portraitCooldown - dt);
    }
  }

  /**
   * A rival's entire brain.
   *
   * It picks somewhere to be and drives there, cheerfully and not very well.
   * A third of the time that somewhere is the tree, which matters more than it
   * sounds: it means the big gag goes off every few seconds without the player
   * having to be the one who does it, and a child who is still learning to
   * steer still gets the show.
   */
  private thinkRival(car: Car, dt: number): void {
    car.targetTimer -= dt;
    const reached = Math.hypot(car.targetX - car.x, car.targetZ - car.z) < 2;
    if (car.targetTimer > 0 && !reached) return;

    car.targetTimer = this.rng.range(2.4, 4.6);
    const roll = this.rng.unit();

    if (roll < 0.28) {
      // Off to bonk the tree. Aims a little past it so it arrives at speed.
      const angle = this.rng.range(0, TAU);
      car.targetX = Math.cos(angle) * 0.6;
      car.targetZ = Math.sin(angle) * 0.6;
      return;
    }

    if (roll < 0.66) {
      // Go and say hello to somebody. Never singles the player out — the point
      // is a rink full of friends, not a rink full of pursuers.
      const others = this.cars.filter((other) => other !== car);
      const friend = others[this.rng.int(0, others.length - 1)];
      if (friend) {
        car.targetX = friend.x;
        car.targetZ = friend.z;
        return;
      }
    }

    // Potter off to a random spot.
    const angle = this.rng.range(0, TAU);
    const radius = Math.sqrt(this.rng.unit()) * (ARENA_RADIUS - 2.5);
    car.targetX = Math.cos(angle) * radius;
    car.targetZ = Math.sin(angle) * radius;
  }

  // ------------------------------------------------------------- collisions

  private resolveCollisions(): void {
    const cars = this.cars;

    // --- car against car ------------------------------------------------
    for (let i = 0; i < cars.length; i += 1) {
      const a = cars[i];
      if (!a) continue;
      for (let j = i + 1; j < cars.length; j += 1) {
        const b = cars[j];
        if (!b) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const distance = Math.hypot(dx, dz);
        const overlap = CAR_RADIUS * 2 - distance;
        if (overlap <= 0) continue;

        // Two cars exactly on top of each other have no normal; give them one.
        const nx = distance > 0.0001 ? dx / distance : 1;
        const nz = distance > 0.0001 ? dz / distance : 0;

        // Separate first, half each — equal masses, and a dodgem that gets
        // shoved further because it happened to be second in the loop feels
        // broken even if nobody can say why.
        a.x -= nx * overlap * 0.5;
        a.z -= nz * overlap * 0.5;
        b.x += nx * overlap * 0.5;
        b.z += nz * overlap * 0.5;

        const approach = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
        if (approach > 0) continue; // already flying apart

        // Elastic, and then some: `CAR_BOUNCE` above 1 puts energy *in*, which
        // is wrong physics and exactly right dodgems.
        const impulse = -approach * CAR_BOUNCE * 0.5;
        a.vx -= nx * impulse;
        a.vz -= nz * impulse;
        b.vx += nx * impulse;
        b.vz += nz * impulse;

        const impact = Math.abs(approach);
        if (impact > BUMP_THRESHOLD) {
          this.bump(a, b, impact, a.x + nx * CAR_RADIUS, a.z + nz * CAR_RADIUS);
        }
      }
    }

    // --- the tree, and the wall ------------------------------------------
    for (const car of cars) {
      const distance = Math.hypot(car.x, car.z);

      // The tree: a solid post in the middle. Bouncier than the wall, because
      // pinging off it is half of what makes people go back for another go.
      const treeReach = TREE_RADIUS + CAR_RADIUS;
      if (distance < treeReach && distance > 0.0001) {
        const nx = car.x / distance;
        const nz = car.z / distance;
        car.x = nx * treeReach;
        car.z = nz * treeReach;
        const approach = car.vx * nx + car.vz * nz;
        if (approach < 0) {
          car.vx -= nx * approach * (1 + TREE_BOUNCE);
          car.vz -= nz * approach * (1 + TREE_BOUNCE);
          const impact = Math.abs(approach);
          if (impact > BUMP_THRESHOLD * 0.8) this.bonkTree(car, nx, nz, impact);
        }
      }

      // The barrier.
      const wallReach = ARENA_RADIUS - CAR_RADIUS;
      if (distance > wallReach && distance > 0.0001) {
        const nx = car.x / distance;
        const nz = car.z / distance;
        car.x = nx * wallReach;
        car.z = nz * wallReach;
        const approach = car.vx * nx + car.vz * nz;
        if (approach > 0) {
          car.vx -= nx * approach * (1 + WALL_BOUNCE);
          car.vz -= nz * approach * (1 + WALL_BOUNCE);
          const impact = Math.abs(approach);
          if (impact > BUMP_THRESHOLD) {
            this.sparks?.spark(car.x, 0.85, car.z, 8, 0.7);
            car.squash = Math.min(1, car.squash + impact * 0.1);
            this.giggle(car, 'wall');
          }
        }
      }
    }
  }

  /** Two cars met. Sparks, squash, surprise, a giggle, and one on the counter. */
  private bump(a: Car, b: Car, impact: number, contactX: number, contactZ: number): void {
    const power = clamp01(impact / 7);
    this.sparks?.spark(contactX, 0.8, contactZ, 8 + Math.round(power * 12), 0.6 + power);
    for (const car of [a, b]) {
      car.squash = Math.min(1, car.squash + 0.35 + power * 0.5);
      car.surprise = SURPRISE_SECONDS;
    }
    if ((a.isPlayer || b.isPlayer) && a.bumpCooldown <= 0 && b.bumpCooldown <= 0) {
      a.bumpCooldown = BUMP_GAP;
      b.bumpCooldown = BUMP_GAP;
      this.bumps += 1;
      this.hud?.setBumps(this.bumps);
    }
    this.popPortrait(a);
    this.popPortrait(b);
    this.giggle(a.isPlayer ? b : a, 'car');
  }

  /** Somebody drove into the tree. Everything happens at once — that is the joke. */
  private bonkTree(car: Car, nx: number, nz: number, impact: number): void {
    if (car.treeCooldown > 0) return;
    car.treeCooldown = TREE_GAP;
    const power = clamp01(impact / 6);

    // A rival that has just bonked goes off somewhere else, so the tree gets
    // fresh runs at it rather than one car grinding against the trunk.
    if (!car.isPlayer) {
      const angle = this.rng.range(0, TAU);
      const radius = this.rng.range(ARENA_RADIUS * 0.55, ARENA_RADIUS - 2.5);
      car.targetX = Math.cos(angle) * radius;
      car.targetZ = Math.sin(angle) * radius;
      car.targetTimer = this.rng.range(2.4, 4.6);
    }

    // The wallop travelled *inwards*, so the tree leans away from the car.
    this.tree?.bonk(-nx, -nz, power);
    this.sparks?.spark(car.x - nx * 0.6, 1.1, car.z - nz * 0.6, 14, 0.9);
    car.squash = Math.min(1, car.squash + 0.5 + power * 0.5);
    car.surprise = SURPRISE_SECONDS;

    if (car.isPlayer) {
      this.treeBonks += 1;
      this.hud?.setTreeBonks(this.treeBonks);
    }
    // Whoever hit it wears it: their portrait jumps. That is the whole of what
    // "TWEET!? 🐦" used to say, minus the bit that sat over the rink.
    this.popPortrait(car);
    this.giggle(car, 'tree');
  }

  /**
   * Bounces this driver's portrait — the edge-of-screen version of the label
   * that used to appear over the rink.
   *
   * Rate-limited per car, because the portraits are the one piece of feedback
   * that is on screen for everybody at once: six cars in a heap would
   * otherwise set the whole strip jittering.
   */
  private popPortrait(car: Car): void {
    if (car.portraitCooldown > 0) return;
    car.portraitCooldown = PORTRAIT_GAP;
    this.portraits?.pop(this.cars.indexOf(car));
  }

  private giggle(car: Car, _reason: 'car' | 'wall' | 'tree'): void {
    if (car.giggleCooldown > 0) return;
    car.giggleCooldown = GIGGLE_GAP;
    this.giggles?.pop(car.x, 2.4, car.z);
  }

  /** What the falling apples are allowed to know about the cars. */
  private appleTargets(): AppleTarget[] {
    return this.cars.map((car) => ({
      x: car.x,
      z: car.z,
      push: (dx: number, dz: number, power: number) => {
        car.vx += dx * power * 2.2;
        car.vz += dz * power * 2.2;
        car.squash = Math.min(1, car.squash + 0.25);
      },
      onApple: () => {
        // Deliberately unannounced — "no need to annotate apple bonks"
        // (family, 28 July 2026). The driver looks startled and giggles, which
        // is the joke; a label saying so was the noise.
        car.surprise = SURPRISE_SECONDS;
        this.giggle(car, 'tree');
      },
    }));
  }

  // ---------------------------------------------------------------- visuals

  private animate(dt: number, elapsed: number): void {
    for (const car of this.cars) {
      car.model.root.position.set(car.x, 0, car.z);
      car.model.root.rotation.y = car.yaw;
      const speed = Math.hypot(car.vx, car.vz);
      // The lean comes from how hard the nose swung this frame (computed in
      // `driveCars`). It used to be measured as the nose's drift away from the
      // velocity — which is always near zero now that the nose simply follows
      // the velocity, so the signal moved to the swing itself.
      //
      // **This is a visual re-tune, not just a refactor, and it is meant.**
      // The units changed with the signal: `car.turn` used to be radians of
      // drift (clamped ±1, but in practice a couple of tenths in ordinary
      // driving), and is now a fraction of the maximum slew rate, which sits
      // near ±1 through any decisive change of direction. `car.ts` still
      // multiplies by the same 0.34, so the cars heel over roughly three times
      // deeper than they did in the gentle cases. That is the look we want
      // from a game about throwing a bumper car about — but it is a real
      // change to how the ride reads, so it wants the family's eyes on it, and
      // it is one number in `car.ts` to back off if it is too much.
      car.model.animate(dt, elapsed, speed, car.turn, car.squash);
      const happy = car.surprise <= 0;
      car.model.setExpression(happy ? 'happy' : 'surprised');
      // The portrait wears the same face as the driver in the car — written
      // only when it changes, rather than six DOM writes a frame.
      if (happy !== car.portraitHappy) {
        car.portraitHappy = happy;
        this.portraits?.setExpression(this.cars.indexOf(car), happy ? 'happy' : 'surprised');
      }
    }

    const player = this.cars[this.cars.length - 1];
    if (this.youMarker && player) {
      this.youMarker.position.set(player.x, 0.03, player.z);
      this.youMarker.scale.setScalar(1 + Math.sin(elapsed * 4) * 0.04);
    }
  }

  private teach(steering: boolean): void {
    if (this.taughtSteering || this.phase !== 'riding') return;
    if (steering) {
      this.taughtSteering = true;
      return;
    }
    if (this.rideTime > 2.5) {
      this.taughtSteering = true;
      // Says what the controls now actually do: a direction is a place to go,
      // not a wheel to turn (the CONTROL RULE — see `driveCars`).
      this.hud?.setHint(
        hintWords(this.context, {
          touch: 'Slide your thumb where you want to go!',
          keyboard: 'Press an arrow to go that way!',
          gamepad: 'Push the stick where you want to go!',
          mouse: 'Hold and drag where you want to go!',
        }),
      );
      this.hintLeft = HINT_SECONDS;
    }
  }

  private celebrate(): void {
    this.phase = 'celebrating';
    this.resultTime = 0;
    this.celebrationBurst = 0;
    this.hud?.setCount(null);
    this.hud?.setHint(null);
    this.hud?.setTime(0);
    this.throwConfetti();

    this.hud?.showResult(
      resultTitle(this.treeBonks, this.bumps),
      `${this.bumps} bump${this.bumps === 1 ? '' : 's'} · ${this.treeBonks} tree bonk${this.treeBonks === 1 ? '' : 's'}`,
      hintWords(this.context, BACK_TO_THE_PARK),
    );
  }

  /** Confetti over everybody, always. Nobody loses at the dodgems. */
  private throwConfetti(): void {
    for (const car of this.cars) {
      this.sparks?.confetti(car.x, 3.2, car.z, car.isPlayer ? 22 : 10, car.isPlayer ? 1.25 : 0.9);
    }
  }

  private reportResult(): void {
    this.context?.finish({
      id: this.id,
      outcome: 'finished',
      seconds: this.rideTime,
      message: resultTitle(this.treeBonks, this.bumps),
    });
  }

  // ----------------------------------------------------------------- camera

  /**
   * Keeps the whole rink on screen where it fits, and follows the player where
   * it does not.
   *
   * A phone held upright cannot show a 30-metre circle without shrinking the
   * cars to specks, so past a point the camera stops zooming out and starts
   * panning instead — but only as far as the rink's own edge, so the barrier is
   * always the boundary of the picture and a child can never lose the arena.
   */
  private updateCamera(dt: number): void {
    const player = this.cars[this.cars.length - 1];
    if (!player) return;

    const halfWidth = (this.viewHeight * this.aspect) / 2;
    const halfHeight = this.viewHeight / 2;
    const sinPitch = Math.sin(CAMERA_PITCH);

    const { upX, upZ, rightX, rightZ } = BASIS;

    // How far the focus may wander before the rink's edge would leave the frame.
    const panRight = Math.max(0, FRAME_RADIUS - halfWidth);
    const panUp = Math.max(0, FRAME_RADIUS - halfHeight / Math.max(sinPitch, 0.2));

    const alongRight = clamp(player.x * rightX + player.z * rightZ, -panRight, panRight);
    const alongUp = clamp(player.x * upX + player.z * upZ, -panUp, panUp);

    const targetX = rightX * alongRight + upX * alongUp;
    const targetZ = rightZ * alongRight + upZ * alongUp;

    this.focusX = damp(this.focusX, targetX, 0.35, dt);
    this.focusZ = damp(this.focusZ, targetZ, 0.35, dt);
    this.applyCamera();
  }

  private applyCamera(): void {
    const eye = cameraOffset(CAMERA_YAW, CAMERA_PITCH, CAMERA_DISTANCE);
    this.camera.position.set(this.focusX + eye.x, eye.y, this.focusZ + eye.z);
    this.camera.lookAt(this.focusX, 0.8, this.focusZ);
    this.camera.updateMatrixWorld();
  }

  // ------------------------------------------------------------- lifecycle

  /**
   * World units spanned by one CSS pixel, exactly as `IsoCamera` defines it —
   * the number anything that must read at a fixed size *on screen* needs.
   */
  private get worldUnitsPerPixel(): number {
    return this.viewHeight / this.viewportHeight;
  }

  resize(width: number, height: number): void {
    this.aspect = width / Math.max(1, height);
    this.viewportHeight = Math.max(1, height);
    this.viewportWidth = Math.max(1, width);
    // Fit the rink both ways: on screen it is an ellipse, squashed vertically by
    // the camera's pitch, so the height it needs is far less than its width.
    // Take whichever of the two is the binding constraint, then stop at
    // MAX_VIEW_HEIGHT and let the camera pan once a phone gets too narrow for
    // zooming out to be worth it.
    const needHeight = FRAME_RADIUS * 2 * Math.sin(CAMERA_PITCH) + 3.5;
    const needWidth = (FRAME_RADIUS * 2) / Math.max(this.aspect, 0.1);
    this.viewHeight = clamp(Math.max(needHeight, needWidth), MIN_VIEW_HEIGHT, MAX_VIEW_HEIGHT);
    const halfHeight = this.viewHeight / 2;
    this.camera.top = halfHeight;
    this.camera.bottom = -halfHeight;
    this.camera.left = -halfHeight * this.aspect;
    this.camera.right = halfHeight * this.aspect;
    this.camera.updateProjectionMatrix();
    this.applyCamera();
  }

  /** Only while she drives: the cars go on without her for as long as it takes. */
  selfie(): ReturnType<NonNullable<MiniGame['selfie']>> {
    const driver = this.phase === 'riding' ? this.cars.find((car) => car.isPlayer)?.model.driver : undefined;
    const group = driver?.root.parent;
    if (!driver?.limbs || !group) return null;
    const { root, body, head, limbs } = driver;
    this.her ??= {
      group,
      get position() {
        return group.getWorldPosition(new Vector3());
      },
      // Nothing is ever in a driver's hand.
      model: { root, body, head, leftArm: limbs.leftArm, rightArm: limbs.rightArm, holdAnchor: new Group(), wheelchair: null, setExpression: (face) => driver.setExpression(face) },
      stringHand: 0,
      umbrella: 0,
    };
    return { subject: this.her, camera: this.camera };
  }

  private her: SelfieSubject | null = null;

  dispose(): void {
    for (const car of this.cars) car.model.dispose();
    this.cars.length = 0;
    this.youMarker?.geometry.dispose();
    (this.youMarker?.material as MeshBasicMaterial | undefined)?.dispose();
    this.youMarker = null;
    this.arena?.dispose();
    this.tree?.dispose();
    this.sparks?.dispose();
    this.giggles?.dispose();
    this.hud?.dispose();
    this.portraits?.dispose();
    this.steering?.dispose();
    this.scene.clear();
    this.context = null;
  }
}

/** The factory the stall registers. */
export function createDodgems(): MiniGame {
  return new Dodgems();
}

// ----------------------------------------------------------------- helpers

function countdownText(remaining: number): string {
  if (remaining > 2.2) return '3';
  if (remaining > 1.2) return '2';
  if (remaining > 0.2) return '1';
  return 'GO!';
}

/**
 * One driver's portrait, from the car they are already sitting in.
 *
 * The accent ring is the car's own colour, which is how a child tells the cars
 * apart on the rink in the first place — the portrait and the thing it stands
 * for are never a different colour from each other.
 *
 * RiPika has no hair, so rather than paint a mouse (which would cost the very
 * canvases the shared strip exists to save) he gets his own yellow for the
 * whole face and his cocoa ear-tip colour for the band, which reads as him at
 * portrait size and costs nothing.
 */
function portraitFor(car: Car): PortraitInfo {
  const driver = car.model.driverKind;
  if (driver.kind === 'ripika') {
    return {
      name: car.name,
      hair: ART.ripikaTip,
      skin: ART.ripikaYellow,
      accent: car.model.bodyColour,
      isPlayer: car.isPlayer,
    };
  }
  return {
    name: car.name,
    hair: driver.hair,
    accent: car.model.bodyColour,
    isPlayer: car.isPlayer,
  };
}

/** Always kind. There is no losing score at the dodgems. */
function resultTitle(treeBonks: number, bumps: number): string {
  if (treeBonks >= 6) return 'Tree-bonking champion!';
  if (treeBonks >= 3) return 'That poor bird!';
  if (treeBonks >= 1) return 'You bonked the tree!';
  if (bumps >= 12) return 'What a bumpy ride!';
  return 'What a lovely drive!';
}
