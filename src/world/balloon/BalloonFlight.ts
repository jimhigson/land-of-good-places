import type RAPIER_NS from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { BALLOON_BASKET_HALF_WIDTH, BALLOON_ENVELOPE_RADIUS, BALLOON_RIM_TOP, BALLOON_THROAT_Y } from '../../art/models/hotAirBalloon';
import { angleDelta, clamp, clamp01, smoothstep } from '../../core/mathUtils';
import type { RigidBody } from '../../physics/Physics';
import type { Rapier } from '../../physics/rapier';
import { altitudeAt, groundRadiusAt, liftFromGround, planetRadiusAt } from '../terrain';
import { upFor } from '../up';
import { gustAt, windAt, type Wind } from '../wind';
import { bendAhead, SETS_OFF_AT, type BalloonRoute, type Waypoint } from './route';

/**
 * **The balloon, flying** — Jim, 26 Dec 2026: *"I think it should have waypoints
 * to aim for on a route, but use real physics to move around them, controlled by
 * a very basic AI that just turns thrust on and off in some realistic way - the
 * burner etc should reflect the current state of the balloon."*
 *
 * Two bodies in the physics engine: the envelope, and the basket hung from its
 * throat, which swings. Nothing here ever says where either is; there are only
 * pushes:
 *
 * - **weight**, on both;
 * - **lift**, at the middle of the envelope, by how warm the air in it is. The
 *   burner warms it, a moment late; it cools by itself, and faster with the
 *   vent open;
 * - **the air**, at the middle of the envelope too, dragging it along with the
 *   wind and holding it back as it climbs or sinks.
 *
 * **The pilot** has a burner and a vent, each on or off. It asks one question:
 * with the burner off, will the balloon be under the height it wants a few
 * seconds from now? Then it burns, for as long as that is so; well over, and
 * it opens the vent. **The wind** blows towards the next waypoint, never
 * suddenly; that is how it gets round, since a balloon has no engine. On top of
 * it come the park's own gusts (`world/wind.ts`), which catch the envelope high
 * up: it leans and is carried a little, and the basket hangs back, swings and
 * settles. Near the ground there is less of them.
 *
 * **On its deck** the basket is held fast and the envelope, kept warm by a
 * blast now and then, rocks a little over it.
 *
 * It is the engine the park runs in, but a small world of its own: the park's
 * is stepped by the frame, whatever that takes, and this must fly the same on
 * every machine and never miss its deck. So it goes in steps of
 * {@link STEP_SECONDS}, and is drawn part-way between two. What the park sees of
 * it are the solids that follow what is drawn (`BalloonRide`).
 */

/** The step, seconds. */
export const STEP_SECONDS = 1 / 60;
/** The most steps one frame may take: past this it is a tab coming back, and it flies on from there. */
const MOST_STEPS = 60;

const G = 9.81;
/** Kilograms: the basket and all who are in it; and the envelope with the air that must be moved along with it. */
const BASKET_MASS = 260;
const ENVELOPE_MASS = 240;
const MASS = BASKET_MASS + ENVELOPE_MASS;
/** The middle of the envelope over its throat, metres: where lift and wind take hold. */
const MIDDLE = BALLOON_ENVELOPE_RADIUS * 1.25;

/** Lift is this share of the weight at the start: a little short of leaving the deck. */
const WARM_AT_THE_START = 0.99;
/** The share of the weight a second of the burner adds to the lift, and the seconds the heat takes to get up there. */
const HEATS = 0.029;
const HEAT_RISES = 0.45;
/** It cools towards this share, at this rate a second; and the vent lets out this much more a second. */
const COLD = 0.7;
const COOLS = 0.016;
const VENTS = 0.03;

/** The air against it going up or down (newtons at a metre a second, squared), and along (at a metre a second). */
const DRAG_UP = 55;
const DRAG_ALONG = 300;
/** The air's hold on each body's turning: what stills the swing. */
const STILLS_ENVELOPE = 4200;
const STILLS_BASKET = 1500;

/** The wind that carries it, metres a second, and how quickly it may change. */
export const CRUISE_SPEED = 6;
const WIND_CHANGES = 3.2;
const WIND_MOST = 9;
/** A gust's push, newtons at a metre a second. */
const DRAG_GUST = 190;
/** Gusts take hold this far over the envelope's middle, metres; on the deck there is this much of the wind, and all of it from this high up. */
const GUSTS_OVER_THE_MIDDLE = 4;
const GUSTS_ON_THE_DECK = 0.13;
const GUSTS_WHOLE_FROM = 26;
/** It is blown towards a place this far on along the way through the waypoints, metres: far enough to come round without swinging, near enough to keep to the way. */
const AIMS_AHEAD = 13;
/** The wind drops for a bend: at a right angle within that and as far again, by this share. */
const DROPS_FOR_A_BEND = 0.45;
/** Coming home it goes no faster than this share of the way there is to go, a second: the wind drops as the deck comes near. */
const HOMING = 0.27;
/** …and it gathers pace, and loses it coming home, no faster than this, metres a second squared: or the basket is flung about. */
const GATHERS = 0.75;
/** No wind until it is this far off the deck, metres. */
const CALM_UNDER = 1.5;

/** How far ahead the pilot looks, seconds. */
const LOOKS_AHEAD = 4;
/** …and how far on he reckons how fast it will be going, left as it is, seconds. */
const RECKONS_AHEAD = 2;
/** He flies this far over the way, metres, and puts right in about this many seconds what it is off that. */
const OVER_THE_WAY = 1.5;
const PUTS_RIGHT = 5;
/** Once lit, the burner is on until it will climb this much faster than is wanted, metres a second; and this much faster, he opens the vent. */
const LETS_IT_RISE = 0.3;
const TOO_FAST = 0.6;
/** It climbs no faster than this, metres a second. */
const CLIMBS_AT_MOST = 2.7;
/** …and is asked to come down no faster than this. */
const SINKS_AT_MOST = 1.6;
/** A blast and the rest after it, seconds: at least; and landing, when it only slows the fall. */
const BLAST_LEAST = 1.5;
const BLAST_MOST = 3;
const REST_LEAST = 7;
/** …but this short a rest where it must climb: it will be climbing this much too slowly, metres a second. */
const CLIMBING_REST = 1.2;
const CLIMBING = 0.4;
const LANDING_BLAST = 0.3;
const LANDING_REST = 0.5;
/** The vent is open, or shut, for this long at least, seconds. */
const VENT_LEAST = 0.6;

/** On its deck, the air in it is kept between these, warmed by a blast now and then. */
const KEPT_WARM = [0.93, 0.955] as const;
const WARMING_LEAST = 0.7;
/** Seconds it takes to be drawn square onto the deck's middle, from the hand's breadth off it that it came down. */
export const SQUARES_UP_SECONDS = 0.8;

/** `moored`: standing on its deck, the basket held fast. */
export type FlightPhase = 'moored' | 'rising' | 'round' | 'landing';

const _up = /* @__PURE__ */ new Vector3();
const _p = /* @__PURE__ */ new Vector3();
const _v = /* @__PURE__ */ new Vector3();
const _to = /* @__PURE__ */ new Vector3();
const _q = /* @__PURE__ */ new Quaternion();
const _f = /* @__PURE__ */ new Vector3();
const _w = /* @__PURE__ */ new Vector3();
// flat-ok: a body's own +Y, turned by its own rotation, or turned onto up.
const _Y = /* @__PURE__ */ new Vector3(0, 1, 0);

/** Where a body is, before and after the step now under way. */
class Pose {
  readonly at = new Vector3();
  readonly turn = new Quaternion();
  private readonly wasAt = new Vector3();
  private readonly wasTurn = new Quaternion();
  private readonly body: RigidBody;

  constructor(body: RigidBody) {
    this.body = body;
    this.read();
    this.read();
  }

  read(): void {
    this.wasAt.copy(this.at);
    this.wasTurn.copy(this.turn);
    const p = this.body.translation();
    const r = this.body.rotation();
    this.at.set(p.x, p.y, p.z);
    this.turn.set(r.x, r.y, r.z, r.w);
  }

  drawn(share: number, at: Vector3, turn: Quaternion): void {
    at.lerpVectors(this.wasAt, this.at, share);
    turn.slerpQuaternions(this.wasTurn, this.turn, share);
  }
}

export class BalloonFlight {
  phase: FlightPhase = 'moored';
  /** Moored, and somebody is in: the air is warmed until it will all but lift. */
  ready = false;
  /** Is the gas on; is the vent at the top open. */
  burning = false;
  venting = false;
  /** Lift, as a share of the weight: over 1 and it goes up. */
  warmth: number = KEPT_WARM[1];
  /** Seconds since it was let go of its deck. */
  clock = 0;
  /** As it is drawn: the basket's bottom and its turn, and the envelope's turn about its throat, against the basket's. */
  readonly at = new Vector3();
  readonly turn = new Quaternion();
  readonly envelopeTurn = new Quaternion();
  /** Metres a second. */
  readonly velocity = new Vector3();
  /** Metres over the ground. */
  height = 0;

  /** The height the pilot wants a few seconds on, metres over the ground. */
  wanted = 0;
  /** How it came down last: how fast as the basket met the deck, metres a second, how far off the middle, metres, and turned how far from how it stands, radians. */
  readonly cameDown = { speed: 0, off: 0, turned: 0 };

  private readonly world: RAPIER_NS.World;
  private readonly basket: RigidBody;
  private readonly envelope: RigidBody;
  private readonly basketPose: Pose;
  private readonly envelopePose: Pose;
  private readonly R: Rapier;
  private readonly deck: Waypoint;
  private route: BalloonRoute | null = null;
  private readonly facing: number;
  /** The moment it is, for the wind, seconds. */
  private time: number;
  private readonly deckTop: Vector3;
  /** Heat on its way up from the burner. */
  private rising = 0;
  /** The ground under it: the way is laid out along the ground, and up spreads out from the planet's middle. */
  private readonly foot = new Vector3();
  private readonly wind = new Vector3();
  /** How fast it goes along the ground, as of this step. */
  private readonly pace = new Vector3();
  /** The waypoint aimed for. */
  private aim = 1;
  private owed = 0;
  /** Seconds since the burner was last turned on or off. */
  private since = 10;
  private sinceVent = 10;
  private still = 0;
  /** How fast it is to be going along by now, metres a second. */
  private gathered = 0;
  /** How it stands on its deck, and how far on it is in being drawn square onto it, 0 to 1, from where. */
  private readonly stands: Quaternion;
  private squared = 1;
  private readonly fromAt = new Vector3();
  private readonly fromTurn = new Quaternion();
  private readonly gust: Wind = { x: 0, z: 0 };

  /** On its `deck`, facing `facing`. `time`: seconds; the gusts are as they are then. */
  constructor(R: Rapier, deck: Waypoint, facing: number, time = 0) {
    this.R = R;
    this.deck = deck;
    this.facing = facing;
    this.time = time;
    const world = new R.World({ x: 0, y: 0, z: 0 });
    world.timestep = STEP_SECONDS;
    this.world = world;
    this.deckTop = liftFromGround(deck.x, deck.z, deck.height);
    const top = this.deckTop;
    upFor(top.x, top.y, top.z, _up);
    _q.setFromUnitVectors(_Y, _up).multiply(new Quaternion().setFromAxisAngle(_Y, facing));
    this.stands = _q.clone();
    const turn = { x: _q.x, y: _q.y, z: _q.z, w: _q.w };
    const boards = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(top.x, top.y, top.z).setRotation(turn));
    world.createCollider(R.ColliderDesc.cuboid(4, 0.5, 4).setTranslation(0, -0.5, 0).setFriction(1), boards);
    const body = (up: number, mass: number, middle: number, across: number, about: number): RigidBody => {
      _p.copy(top).addScaledVector(_up, up);
      return world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setTranslation(_p.x, _p.y, _p.z)
          .setRotation(turn)
          .setCanSleep(false)
          .setAdditionalMassProperties(mass, { x: 0, y: middle, z: 0 }, { x: across, y: about, z: across }, { x: 0, y: 0, z: 0, w: 1 }),
      );
    };
    this.basket = body(0, BASKET_MASS, 0.9, 330, 300);
    this.envelope = body(BALLOON_THROAT_Y, ENVELOPE_MASS, MIDDLE, 2600, 2200);
    const halfTall = BALLOON_RIM_TOP / 2;
    world.createCollider(
      R.ColliderDesc.cuboid(BALLOON_BASKET_HALF_WIDTH, halfTall, BALLOON_BASKET_HALF_WIDTH).setTranslation(0, halfTall, 0).setDensity(0).setFriction(1),
      this.basket,
    );
    // Hung from the throat: free to swing every way, but they turn round together.
    const { LinX, LinY, LinZ, AngX } = R.JointAxesMask;
    const hung = R.JointData.generic({ x: 0, y: BALLOON_THROAT_Y, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, LinX | LinY | LinZ | AngX);
    world.createImpulseJoint(hung, this.basket, this.envelope, true);
    // The engine learns where a body's weight is on its first step: a push at a point before that turns it about the planet's middle.
    world.step();
    this.basket.setBodyType(R.RigidBodyType.KinematicPositionBased, true);
    this.basketPose = new Pose(this.basket);
    this.envelopePose = new Pose(this.envelope);
    this.pose();
  }

  /** Let go of its deck, to fly round `route` and home. */
  castOff(route: BalloonRoute): void {
    if (this.phase !== 'moored') return;
    this.route = route;
    this.phase = 'rising';
    this.clock = 0;
    this.aim = 1;
    this.still = 0;
    this.cameDown.speed = 0;
    this.wind.set(0, 0, 0);
    this.basket.setBodyType(this.R.RigidBodyType.Dynamic, true);
  }

  /** On by `dt`, however long that is, in the flight's own steps. */
  advance(dt: number): void {
    this.owed = Math.min(this.owed + dt, MOST_STEPS * STEP_SECONDS);
    while (this.owed >= STEP_SECONDS - 1e-9) {
      this.owed -= STEP_SECONDS;
      this.step();
    }
    this.pose();
  }

  /** Seconds until it is down, about. */
  get secondsLeft(): number {
    if (this.phase === 'moored' || !this.route) return 0;
    if (this.phase === 'landing') return this.height / 1.8;
    const { waypoints, length } = this.route;
    const legs = waypoints.length - 1;
    return ((legs - this.aim + 0.5) / legs) * (length / CRUISE_SPEED) + SETS_OFF_AT / 1.2 + (this.phase === 'rising' ? 8 : 0);
  }

  /** How long a flight takes, about, seconds. */
  static secondsFor(route: BalloonRoute): number {
    return route.length / CRUISE_SPEED + 47;
  }

  private pose(): void {
    const share = clamp01(this.owed / STEP_SECONDS);
    this.envelopePose.drawn(share, _p, _q);
    this.basketPose.drawn(share, this.at, this.turn);
    this.envelopeTurn.copy(this.turn).invert().multiply(_q);
    const v = this.basket.linvel();
    this.velocity.set(v.x, v.y, v.z);
  }

  private step(): void {
    this.clock += STEP_SECONDS;
    this.time += STEP_SECONDS;
    const at = this.basketPose.at;
    upFor(at.x, at.y, at.z, _up);
    const v = this.basket.linvel();
    _v.set(v.x, v.y, v.z);
    this.height = altitudeAt(at.x, at.y, at.z);
    this.foot.copy(at).addScaledVector(_up, -this.height);
    const climb = _v.dot(_up);
    _v.addScaledVector(_up, -climb);
    this.carried = _v.lengthSq() / planetRadiusAt(at.x, at.y, at.z);
    this.pace.copy(_v);
    if (this.phase === 'moored') {
      this.keepWarm();
      this.squareUp();
    } else if (this.route) {
      this.fly(climb, this.route);
      this.blow(this.pace, this.route);
    }

    // The air in the envelope: the burner's heat gets there a moment late.
    this.rising += ((this.burning ? HEATS : 0) - this.rising) * (STEP_SECONDS / HEAT_RISES);
    this.warmth += (this.rising - COOLS * (this.warmth - COLD) - (this.venting ? VENTS : 0)) * STEP_SECONDS;

    this.push();
    this.world.step();
    this.basketPose.read();
    this.envelopePose.read();
    this.settle(climb);
  }

  /** Every push on it, this step. `_up` is its up. */
  private push(): void {
    const { basket, envelope } = this;
    basket.resetForces(false);
    envelope.resetForces(false);
    basket.resetTorques(false);
    envelope.resetTorques(false);
    basket.addForce(_f.copy(_up).multiplyScalar(-BASKET_MASS * G), true);
    envelope.addForce(_f.copy(_up).multiplyScalar(-ENVELOPE_MASS * G), true);
    // At the envelope's middle: lift, and the air going by.
    const { at, turn } = this.envelopePose;
    _p.copy(_Y).applyQuaternion(turn).multiplyScalar(MIDDLE).add(at);
    const moves = envelope.velocityAtPoint(_p);
    _w.set(moves.x, moves.y, moves.z);
    const climb = _w.dot(_up);
    _w.addScaledVector(_up, -climb).sub(this.wind).negate();
    _f.copy(_up).multiplyScalar(MASS * G * this.warmth - DRAG_UP * climb * Math.abs(climb)).addScaledVector(_w, DRAG_ALONG);
    envelope.addForceAtPoint(_f, _p, true);
    // The gusts, higher up it, and little of them near the ground; standing on its deck, the breeze too.
    const moored = this.phase === 'moored';
    (moored ? windAt : gustAt)(this.foot.x, this.foot.z, this.time, this.gust);
    const share = GUSTS_ON_THE_DECK + (1 - GUSTS_ON_THE_DECK) * (moored ? 0 : smoothstep(2, GUSTS_WHOLE_FROM, this.height));
    _f.set(this.gust.x, 0, this.gust.z);
    _f.addScaledVector(_up, -_f.dot(_up)).multiplyScalar(DRAG_GUST * share);
    _p.addScaledVector(_w.copy(_Y).applyQuaternion(turn), GUSTS_OVER_THE_MIDDLE);
    envelope.addForceAtPoint(_f, _p, true);
    const spin = envelope.angvel();
    // The air turns it gently to face the way it goes; and home on the deck, the way it stood.
    _f.set(0, 0, 1).applyQuaternion(turn);
    const pace = this.pace.length();
    const wanted = this.phase === 'round' && this.route && this.aim < this.route.waypoints.length - 1 && pace > 1.5 ? Math.atan2(this.pace.x, this.pace.z) : this.facing;
    const round = clamp(angleDelta(Math.atan2(_f.x, _f.z), wanted), -0.6, 0.6);
    const about = spin.x * _up.x + spin.y * _up.y + spin.z * _up.z;
    _f.set(-spin.x, -spin.y, -spin.z).multiplyScalar(STILLS_ENVELOPE).addScaledVector(_up, round * 2400 + about * (STILLS_ENVELOPE - 3000));
    envelope.addTorque(_f, true);
    const sways = basket.angvel();
    basket.addTorque(_f.set(-sways.x, -sways.y, -sways.z).multiplyScalar(STILLS_BASKET), true);
  }

  // ------------------------------------------------------------------ the pilot

  /** On its deck: a blast now and then, so that it stands; and once somebody is in, until it will all but lift. */
  private keepWarm(): void {
    this.since += STEP_SECONDS;
    this.venting = false;
    const burn = this.ready ? this.warmth < WARM_AT_THE_START : this.warmth < (this.burning ? KEPT_WARM[1] : KEPT_WARM[0]);
    if (burn === this.burning || this.since < WARMING_LEAST) return;
    this.burning = burn;
    this.since = 0;
  }

  /** Down: drawn square onto the deck's middle. */
  private squareUp(): void {
    if (this.squared >= 1) return;
    this.squared = Math.min(1, this.squared + STEP_SECONDS / SQUARES_UP_SECONDS);
    const s = smoothstep(0, 1, this.squared);
    this.basket.setNextKinematicTranslation(_w.lerpVectors(this.fromAt, this.deckTop, s));
    this.basket.setNextKinematicRotation(_q.slerpQuaternions(this.fromTurn, this.stands, s));
  }

  /** Burner on or off, vent open or shut. */
  private fly(climb: number, route: BalloonRoute): void {
    this.since += STEP_SECONDS;
    const landing = this.phase === 'landing';
    let burn: boolean;
    let vent: boolean;
    let climbing = false;
    if (landing) {
      this.wanted = this.deck.height;
      // Slower and slower as the deck comes up.
      const soon = this.coast(climb, 1.6);
      const deckIsUnder = Math.max(0, this.height - this.deck.height);
      burn = soon.climb < -clamp(0.35 + 0.15 * deckIsUnder, 0.45, 2.7);
      vent = this.coast(climb, 2.5).climb > -clamp(0.2 + 0.14 * deckIsUnder, 0.3, 2.2);
    } else {
      this.wanted = this.heightAhead(LOOKS_AHEAD, route);
      // As fast up or down as the way itself goes from here, a hill under it and all, and what puts right how far off the way it is.
      const here = this.heightAhead(0, route);
      const goes = (this.wanted + this.uphill(LOOKS_AHEAD) - here) / LOOKS_AHEAD;
      const wants = clamp(goes + (here + OVER_THE_WAY - this.height) / PUTS_RIGHT, -SINKS_AT_MOST, CLIMBS_AT_MOST);
      const will = this.coast(climb, RECKONS_AHEAD).climb;
      climbing = will < wants - CLIMBING;
      burn = will < wants + (this.burning ? LETS_IT_RISE : 0);
      vent = will > wants + TOO_FAST;
    }
    this.sinceVent += STEP_SECONDS;
    if (this.burning || burn) this.venting = false;
    else if (vent !== this.venting && this.sinceVent > VENT_LEAST) {
      this.venting = vent;
      this.sinceVent = 0;
    }
    const least = this.burning ? (landing ? LANDING_BLAST : BLAST_LEAST) : landing ? LANDING_REST : climbing ? CLIMBING_REST : REST_LEAST;
    if (this.burning && this.since > BLAST_MOST) burn = false;
    if (burn === this.burning || this.since < least) return;
    this.burning = burn;
    this.since = 0;
  }

  /** Going along, the planet falls away under it: as good as this much lift, metres a second squared. */
  private carried = 0;
  private readonly coasted = { climb: 0, rise: 0 };

  /** How it will be going, and how far up it will have gone, `seconds` from now with the burner off. */
  private coast(climb: number, seconds: number): { readonly climb: number; readonly rise: number } {
    const dt = 0.2;
    let { rising, warmth } = this;
    let rise = 0;
    for (let t = 0; t < seconds; t += dt) {
      rising -= rising * (dt / HEAT_RISES);
      warmth += (rising - COOLS * (warmth - COLD)) * dt;
      climb += ((warmth - 1) * G + this.carried - (DRAG_UP * climb * Math.abs(climb)) / MASS) * dt;
      rise += climb * dt;
    }
    this.coasted.climb = climb;
    this.coasted.rise = rise;
    return this.coasted;
  }

  /** How far up a hill the ground is where it will be in `seconds`, from the ground under it now, metres. */
  private uphill(seconds: number): number {
    const { x, z } = this.foot;
    return groundRadiusAt(x + this.pace.x * seconds, z + this.pace.z * seconds) - groundRadiusAt(x, z);
  }

  /** The height it wants where it will be in `seconds`: along the line between two waypoints. */
  private heightAhead(seconds: number, { waypoints }: BalloonRoute): number {
    if (this.phase === 'rising') return waypoints[0]!.height + 3;
    const at = this.foot;
    const x = at.x + this.pace.x * seconds;
    const z = at.z + this.pace.z * seconds;
    let leg = this.aim;
    // Past the waypoint aimed for by then: the leg after.
    let k = this.alongLeg(leg, x, z);
    while (k > 1 && leg < waypoints.length - 1) k = this.alongLeg((leg += 1), x, z);
    const a = waypoints[leg - 1]!.height;
    const b = waypoints[leg]!.height;
    return a + (b - a) * clamp01(k);
  }

  private alongLeg(leg: number, x: number, z: number): number {
    const { waypoints } = this.route!;
    const a = waypoints[leg - 1]!;
    const b = waypoints[leg]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    return ((x - a.x) * dx + (z - a.z) * dz) / Math.max(1e-6, dx * dx + dz * dz);
  }

  // ------------------------------------------------------------------- the wind

  /** The wind, a step on. `pace` is how fast it is going along the ground now. */
  private blow(pace: Vector3, route: BalloonRoute): void {
    const { waypoints, deck, length } = route;
    const { foot } = this;
    const { at } = this.basketPose;
    const last = waypoints.length - 1;
    if (this.phase === 'rising' && this.height > waypoints[0]!.height - 1) this.phase = 'round';
    if (this.phase === 'round') {
      while (this.aim < last && this.alongLeg(this.aim, foot.x, foot.z) > 1) this.aim += 1;
      let goal = waypoints[this.aim]!;
      let from = waypoints[this.aim - 1]!;
      let leg = this.aim;
      // The place to be blown towards: on along this leg, and round into the next.
      let on = clamp01(this.alongLeg(leg, foot.x, foot.z)) * Math.hypot(goal.x - from.x, goal.z - from.z) + AIMS_AHEAD;
      let long = Math.hypot(goal.x - from.x, goal.z - from.z);
      while (on > long && leg < last) {
        on -= long;
        from = goal;
        goal = waypoints[(leg += 1)]!;
        long = Math.hypot(goal.x - from.x, goal.z - from.z);
      }
      const k = Math.min(1, on / Math.max(1e-6, long));
      liftFromGround(from.x + (goal.x - from.x) * k, from.z + (goal.z - from.z) * k, this.height, _to).sub(at);
    } else liftFromGround(deck.x, deck.z, this.height, _to).sub(at);
    _to.addScaledVector(_up, -_to.dot(_up));
    const away = _to.length();
    const bend = this.phase === 'round' ? bendAhead(route, this.along, 2 * AIMS_AHEAD) : 0;
    const homeward = this.phase !== 'round' || (this.aim === last && away < 10);
    // What is left of the way, so that it slows in good time.
    const left = this.phase === 'round' ? Math.max(away, length - this.along) : away;
    if (homeward && this.phase === 'round' && away < 3 && pace.length() < 1.6) this.phase = 'landing';
    // Behind its time, and the wind freshens.
    const late = this.clock - 8 - ((this.aim - 0.5) / last) * (length / CRUISE_SPEED);
    const speed = CRUISE_SPEED * clamp(1 + (late - 6) * 0.03, 1, 1.35) * (1 - DROPS_FOR_A_BEND * clamp01(bend / (Math.PI / 2)));
    this.gathered = this.phase === 'round' ? Math.min(speed, this.gathered + GATHERS * STEP_SECONDS) : 0.5;
    const wants = Math.min(homeward ? speed : this.gathered, left * HOMING, Math.sqrt(1.2 * GATHERS * left));
    _to.multiplyScalar(wants / Math.max(1e-6, away));
    // It blows a little harder than it is to go, or the balloon never catches it up; harder still coming home.
    _w.subVectors(_to, pace).multiplyScalar(homeward ? 1.2 : 0.8).add(_to);
    if (this.phase === 'rising' && this.height < deck.height + CALM_UNDER) _w.set(0, 0, 0);
    if (_w.length() > WIND_MOST) _w.setLength(WIND_MOST);
    const change = _w.sub(this.wind);
    const most = WIND_CHANGES * STEP_SECONDS;
    if (change.length() > most) change.setLength(most);
    this.wind.add(change);
    this.wind.addScaledVector(_up, -this.wind.dot(_up));
  }

  /** On the deck and still: it is down. */
  private settle(climb: number): void {
    if (this.phase !== 'landing') return;
    const over = altitudeAt(this.basketPose.at.x, this.basketPose.at.y, this.basketPose.at.z) - this.deck.height;
    if (over < 0.04 && this.cameDown.speed === 0) this.cameDown.speed = Math.max(0.001, -climb);
    this.still = over < 0.05 && Math.abs(climb) < 0.12 ? this.still + STEP_SECONDS : 0;
    if (this.still < 0.35) return;
    const { at, turn } = this.basketPose;
    _f.set(0, 0, 1).applyQuaternion(turn);
    this.cameDown.off = at.distanceTo(this.deckTop);
    this.cameDown.turned = Math.abs(angleDelta(this.facing, Math.atan2(_f.x, _f.z)));
    this.phase = 'moored';
    this.ready = false;
    this.burning = false;
    this.venting = false;
    this.fromAt.copy(at);
    this.fromTurn.copy(turn);
    this.squared = 0;
    this.basket.setBodyType(this.R.RigidBodyType.KinematicPositionBased, true);
  }

  /** How far along its way it is, metres. */
  get along(): number {
    if (!this.route) return 0;
    const { waypoints } = this.route;
    let metres = 0;
    for (let i = 1; i <= this.aim; i += 1) {
      const a = waypoints[i - 1]!;
      const b = waypoints[i]!;
      metres += Math.hypot(b.x - a.x, b.z - a.z) * (i < this.aim ? 1 : clamp01(this.alongLeg(i, this.foot.x, this.foot.z)));
    }
    return metres;
  }

  /** How high the way itself is here, metres over the ground: it may sag no more than `SAG` under that. */
  get wayHeight(): number {
    if (this.phase !== 'round' || !this.route) return 0;
    const a = this.route.waypoints[this.aim - 1]!.height;
    const b = this.route.waypoints[this.aim]!.height;
    return a + (b - a) * clamp01(this.alongLeg(this.aim, this.foot.x, this.foot.z));
  }

  /** How far the ground under it is off the straight way between two waypoints, metres. */
  get drift(): number {
    if (this.phase !== 'round' || !this.route) return 0;
    const { waypoints } = this.route;
    let off = Infinity;
    for (let leg = Math.max(1, this.aim - 1); leg <= Math.min(waypoints.length - 1, this.aim + 1); leg += 1) {
      const a = waypoints[leg - 1]!;
      const b = waypoints[leg]!;
      const k = clamp01(this.alongLeg(leg, this.foot.x, this.foot.z));
      off = Math.min(off, Math.hypot(a.x + (b.x - a.x) * k - this.foot.x, a.z + (b.z - a.z) * k - this.foot.z));
    }
    return off;
  }

  /** No wind at all, for an instrument to see that it is missed. */
  becalm(): void {
    this.wind.set(0, 0, 0);
  }

  dispose(): void {
    this.world.free();
  }
}
