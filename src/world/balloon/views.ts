import { PerspectiveCamera, Vector3, type Object3D } from 'three';
import { BALLOON_ENVELOPE_RADIUS, BALLOON_HEIGHT, BALLOON_THROAT_Y } from '../../art/models/hotAirBalloon';
import type { LookReading } from '../../core/input/rideLook';
import { angleDelta } from '../../core/mathUtils';
import type { RideCamera } from '../../core/RideCamera';
import type { Physics } from '../../physics/Physics';
import { groundRadiusAt, liftFromGround, planetRadiusAt } from '../terrain';
import { CRUISE_SPEED } from './BalloonFlight';
import { bendOver, placeAlong, type BalloonRoute } from './route';
import { upFor } from '../up';

/**
 * **The balloon ride's four views, and when each has the screen** — Jim,
 * 26 Dec 2026: *"as well as the first person view while riding the balloon, it
 * should also switch to views similar to those used on the roller coaster and
 * also a wide shot showing the balloon flying over the park"*, and *"also a
 * fourth - above the balloon, looking straight down, but not tracking it, ie
 * the balloon comes into the middle, passes the middle of the screen and
 * continues."*
 *
 * - **`eyes`** — hers (`eye.ts`), and where the view goes the moment she looks
 *   round, for as long as she does.
 * - **`close`** — just off the basket's front and going along with it: her
 *   face, the basket and the burner. Cut to as a blast begins.
 * - **`wide`** — far off on the side away from the park's middle, going along
 *   slowly: the whole balloon, small, with the park under it; and every other
 *   time nearer, near enough to make her out in the basket.
 * - **`above`** — still in the air over a point the balloon is coming to,
 *   looking straight down. It neither turns nor moves; the balloon crosses the
 *   middle along the screen's longer side.
 *
 * Cut hard from one to the next, as the big rides are (`thrillRide/shots.ts`).
 * A view from outside is only gone to where a ball swept through the physics
 * world finds nothing between it and the balloon, and is left if something
 * comes between them.
 */
export type BalloonView = 'eyes' | 'close' | 'wide' | 'above';

/** What she sees by herself, over and over — and `above` at the straightest places on the way ({@link BalloonViews.straights}). */
const ROTA: readonly BalloonView[] = ['eyes', 'close', 'wide'];
/** What a press goes through. */
const BY_PRESS: readonly BalloonView[] = ['eyes', 'close', 'wide', 'above'];

/** Seconds in her eyes before the first change, for the climb. */
const FIRST = 11;
/** The least a view lasts, and when it stops waiting for the next one's good moment. */
const LEAST = 8;
const MOST = 12;
/** Her eyes stay this long after she stops looking round, seconds. */
const AFTER_LOOKING = 5;
/** Something in the way for this long and the view is left, seconds. */
const BLOCKED = 0.3;
/** Her eyes are given back this many seconds before the landing. */
const EYES_TO_LAND = 9;

/** Turned this far from where she was lately looking, radians, she is looking round: by hand, and by tilting (no arm is still). */
const LOOKED = 0.035;
const TILTED = 0.21;

/** How far off the balloon the close view is and how high, metres, in the balloon's own frame, and what it looks at. */
const CLOSE_OFF = 7.4;
const CLOSE_UP = 3.7;
const CLOSE_AIM_UP = 2.6;
const CLOSE_AIM_UP_TALL = 1.5;
/** What it holds in the frame: this tall, and this wide. */
const CLOSE_TALL = 5.6;
const CLOSE_ACROSS = 3.7;
/** Round from the basket's front, radians: where it starts, and how fast it comes round. */
const CLOSE_ROUND = 0.42;
const CLOSE_DRIFT = 0.028;

/** The balloon's middle over its bottom, basket and all, metres. */
const MIDDLE_UP = BALLOON_HEIGHT * 0.52;
/** The wide view: it goes along at this share of the balloon's own pace. */
const WIDE_PACE = 0.55;
/**
 * …and, one after the other: how far off, how far over the balloon's middle, how
 * tall a frame it holds there, and how far under the middle it looks, so that
 * there is park and not sky, metres.
 */
const WIDE_SHOTS = [
  { off: 78, over: 14, tall: 46, under: 9, pace: WIDE_PACE },
  { off: 36, over: 12, tall: 30, under: 5, pace: 0.8 },
] as const;
/** Seconds ahead at which its line to the balloon is tried before it is gone to. */
const AHEAD = [0, 2, 4, 6, 8, 10] as const;
/** Bearings tried for it from straight away from the park's middle, radians. */
const WIDE_ROUND = [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9] as const;
/** The balloon is this high over the ground before the wide view shows it, metres. */
const WIDE_FROM_HEIGHT = 20;

/** The view from above: seconds the balloon takes to its middle, and how far over the balloon's middle it is, metres. */
export const ABOVE_SECONDS_TO_THE_MIDDLE = 4.5;
const ABOVE_OVER = 48;
/** It is left once the balloon is this far past the middle, as a share of the way to the edge. */
const ABOVE_LEFT_AT = 0.85;
/** For it the balloon must fly this fast at least, metres a second, and rise and fall no faster than this. */
const ABOVE_LEAST_PACE = 3.5;
const ABOVE_MOST_CLIMB = 1.6;
/** The stretch it shows, metres; at most how many times on a flight by itself; how far apart; and the most the way may bend over it, by itself and at a press, metres. */
const ABOVE_LONG = 2 * ABOVE_SECONDS_TO_THE_MIDDLE * CRUISE_SPEED;
const ABOVE_TIMES = 2;
const ABOVE_APART = 150;
const ABOVE_BEND = 5;
const ABOVE_BEND_AT_A_PRESS = 9;
/** …and the view before it has had this long, seconds. */
const ABOVE_AFTER = 4;

const ENVELOPE_UP = BALLOON_THROAT_Y + BALLOON_ENVELOPE_RADIUS * 1.25;
/** How far short of the balloon's own cloth a sweep stops, metres: it leans. */
const LEANS = 4;
/** …and, from the close view, how far short of the middle of the frame over the basket: at 2.4 the frame, leaning as it rose over a hill, was in its own way. */
const FRAME_LEANS = 3.2;
/** The ball swept for what is in the way, metres. */
const SWEPT = 0.4;

/** How the balloon is flying this frame. */
export interface Flying {
  /** Its drawn root: at the basket's bottom, +Y its own up, +Z its front. */
  readonly root: Object3D;
  /** Metres a second, in the world. */
  readonly velocity: Vector3;
  /** Metres over the ground. */
  readonly height: number;
  /** Did a blast begin this frame. */
  readonly blast: boolean;
  /** Seconds until it is down, about. */
  readonly secondsLeft: number;
  /** Metres along its way. */
  readonly along: number;
}

export class BalloonViews {
  /** Every view but her own eyes. */
  readonly camera = new PerspectiveCamera(45, 1, 0.1, 3200);
  /** The view has changed: `Game` cuts to it. */
  onCut: (() => void) | null = null;
  view: BalloonView = 'eyes';
  private onlyEyes = false;
  /**
   * **Never her own eyes**: two children are in the basket, and the one
   * picture of both is from outside. Wherever the view would have gone into
   * her eyes it goes beside the basket ('close') instead.
   */
  outsideOnly = false;
  private readonly physics: Physics;
  private rota = 0;
  /** Seconds in this view, and when it is due to change. */
  private shown = 0;
  private least = FIRST;
  private blocked = 0;
  private width = 1;
  private height = 1;
  private close = 1;
  /** Which of {@link WIDE_SHOTS} was last. */
  private wide = 1;
  private route: BalloonRoute | null = null;
  /** The straightest stretches of the way, where the view from above belongs: metres along to where each begins. */
  straights: readonly number[] = [];
  /** The view from above: the point the balloon crosses, and the way it goes there. */
  private readonly crossing = new Vector3();
  private readonly along = new Vector3();
  /** The close view's own place beside the balloon, how fast that goes along, and the front it goes round from. */
  private readonly beside = new Vector3();
  private readonly carried = new Vector3();
  private readonly front = new Vector3();
  private readonly looking = new LookWatch();
  private readonly up = new Vector3();
  private readonly middle = new Vector3();
  private readonly at = new Vector3();
  private readonly aim = new Vector3();
  private readonly tmp = new Vector3();

  constructor(physics: Physics) {
    this.physics = physics;
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    if (this.view === 'above') this.layAbove();
  }

  /** She is in, and it lifts: from her eyes. */
  begin(eyes: RideCamera, route: BalloonRoute): void {
    if (this.route !== route) {
      this.route = route;
      this.straights = straightest(route);
    }
    this.view = 'eyes';
    this.onlyEyes = false;
    this.rota = 0;
    this.shown = 0;
    this.least = FIRST;
    this.close = 1;
    this.wide = 1;
    this.looking.begin(eyes);
  }

  /** Only her own eyes, now and until told otherwise: a selfie is being taken through them. */
  set eyesOnly(only: boolean) {
    // With two in the basket there are no eyes to go to: the view from outside goes on for the other child.
    this.onlyEyes = only && !this.outsideOnly;
    if (only) this.toEyes();
    this.shown = 0;
    this.least = AFTER_LOOKING;
  }

  /** The next view now, at a press: the first after this one that has something to show. */
  press(flying: Flying): void {
    if (this.onlyEyes) return;
    const now = BY_PRESS.indexOf(this.view);
    for (let i = 1; i < BY_PRESS.length; i += 1) {
      const next = BY_PRESS[(now + i) % BY_PRESS.length]!;
      if (this.goTo(next, flying)) break;
    }
    this.least = LEAST;
  }

  /** A frame, after the balloon has moved and her eyes have been turned. */
  update(dt: number, flying: Flying, eyes: RideCamera, look: LookReading | null): void {
    if (dt <= 0 || this.onlyEyes) return;
    if (this.outsideOnly && this.view === 'eyes') this.besideInstead();
    this.shown += dt;
    if (this.looking.update(dt, eyes, look)) {
      this.toEyes();
      this.shown = 0;
      this.least = AFTER_LOOKING;
      return;
    }
    if (flying.secondsLeft < EYES_TO_LAND && this.view !== 'eyes') {
      if (this.shown > 1) this.toEyes();
    } else if (this.view !== 'above' && this.shown > (this.least === FIRST ? FIRST : ABOVE_AFTER) && this.atAStraight(flying) && this.goTo('above', flying)) {
      return;
    } else if (this.isOver(flying)) this.next(flying);
    if (this.view === 'eyes') return;
    this.pose(dt, flying);
    this.blocked = this.sees(flying) ? 0 : this.blocked + dt;
    if (this.blocked > BLOCKED) this.toEyes();
  }

  /** Is it just coming onto one of the straightest stretches? */
  private atAStraight(flying: Flying): boolean {
    return this.straights.some((from) => flying.along >= from && flying.along < from + 12);
  }

  /** Has this view had its time? The one from above is over when the balloon has gone by, and not before. */
  private isOver(flying: Flying): boolean {
    if (this.view === 'above') {
      const past = this.tmp.subVectors(flying.root.position, this.crossing).dot(this.along);
      return past > ABOVE_LEFT_AT * this.halfLong || this.shown > 3 * ABOVE_SECONDS_TO_THE_MIDDLE;
    }
    return this.shown >= this.least;
  }

  /** On to the next in the rota that can be shown: at its good moment, or once this view has run long enough. */
  private next(flying: Flying): void {
    // Nothing new to look at as it comes down.
    if (flying.secondsLeft < EYES_TO_LAND + LEAST) {
      this.toEyes();
      return;
    }
    const waits = this.view !== 'above' && this.shown < MOST;
    for (let i = 1; i < ROTA.length; i += 1) {
      const next = ROTA[(this.rota + i) % ROTA.length]!;
      if (next === this.view) continue;
      if (next === 'close' && waits && !flying.blast) return;
      if (!this.goTo(next, flying)) continue;
      this.rota = (this.rota + i) % ROTA.length;
      this.least = LEAST;
      return;
    }
  }

  private toEyes(): void {
    if (this.outsideOnly) return this.besideInstead();
    if (this.view === 'eyes') return;
    this.view = 'eyes';
    this.shown = 0;
    this.least = LEAST;
    this.onCut?.();
  }

  /** With two in the basket: beside it, where her eyes would have had the view. */
  private besideInstead(): void {
    this.least = LEAST;
    if (this.view === 'close') return;
    this.view = 'close';
    this.shown = 0;
    this.blocked = 0;
    this.onCut?.();
  }

  /** Cuts to `view`, if there is anything to see from it now. */
  private goTo(view: BalloonView, flying: Flying): boolean {
    if (view === 'eyes') {
      this.toEyes();
      return true;
    }
    if (!(view === 'close' ? this.findClose(flying) : view === 'wide' ? this.findWide(flying) : this.findAbove(flying))) return false;
    this.view = view;
    this.shown = 0;
    this.blocked = 0;
    this.pose(0, flying);
    this.onCut?.();
    return true;
  }

  private findClose(flying: Flying): boolean {
    for (const side of [-this.close, this.close]) {
      this.close = side;
      this.shown = 0;
      this.poseClose(flying, 0);
      if (this.sees(flying, 'close')) return true;
    }
    return false;
  }

  private findWide(flying: Flying): boolean {
    if (flying.height < WIDE_FROM_HEIGHT) return false;
    this.middleOf(flying);
    // Away from the park's middle, so that the park is behind the balloon; over the middle itself, from behind it.
    // flat-ok: a bearing across the park's plan, laid along the ground here on the next line but one
    const out = this.middle.clone().setY(0);
    if (out.length() < 12) out.copy(flying.velocity).negate();
    out.addScaledVector(this.up, -out.dot(this.up)).normalize();
    this.wide = 1 - this.wide;
    for (const which of [this.wide, 1 - this.wide]) {
      const shot = WIDE_SHOTS[which]!;
      for (const round of WIDE_ROUND) {
        const from = this.aim.copy(out).applyAxisAngle(this.up, round).multiplyScalar(shot.off).add(this.middle).addScaledVector(this.up, shot.over);
        // Now, and all the way it will have gone by the time the view is over.
        const clear = AHEAD.every((seconds) => {
          const gone = this.goneIn(seconds, flying);
          return this.clearTo(from.clone().addScaledVector(gone, shot.pace), this.middle.clone().add(gone));
        });
        if (!clear) continue;
        this.wide = which;
        this.camera.position.copy(from);
        return true;
      }
    }
    return false;
  }

  /** How far, and which way, the balloon will have gone in `seconds`, along its way. */
  private goneIn(seconds: number, flying: Flying): Vector3 {
    const { route } = this;
    if (!route) return flying.velocity.clone().multiplyScalar(seconds);
    const now = placeAlong(route, flying.along);
    const then = placeAlong(route, flying.along + seconds * CRUISE_SPEED);
    return liftFromGround(then.x, then.z, flying.height).sub(liftFromGround(now.x, now.z, flying.height, this.tmp));
  }

  private findAbove(flying: Flying): boolean {
    const { velocity } = flying;
    const { route } = this;
    this.middleOf(flying);
    const climb = velocity.dot(this.up);
    const pace = Math.sqrt(Math.max(0, velocity.lengthSq() - climb * climb));
    if (!route || pace < ABOVE_LEAST_PACE || Math.abs(climb) > ABOVE_MOST_CLIMB || flying.height < WIDE_FROM_HEIGHT) return false;
    if (flying.secondsLeft < 2 * ABOVE_SECONDS_TO_THE_MIDDLE + EYES_TO_LAND) return false;
    if (bendOver(route, flying.along, ABOVE_LONG) > ABOVE_BEND_AT_A_PRESS) return false;
    // Over the way as it is laid out, as high as the balloon is now: from here to as far past the middle again.
    const half = ABOVE_LONG / 2;
    const on = (metres: number, into: Vector3): Vector3 => {
      const { x, z } = placeAlong(route, flying.along + metres);
      return liftFromGround(x, z, flying.height, into);
    };
    const from = on(0, new Vector3());
    const to = on(ABOVE_LONG, new Vector3());
    // Through the middle of the stretch, half the bend to each side of it.
    const crossing = this.crossing.copy(on(half, this.at)).addScaledVector(from.clone().add(to).multiplyScalar(0.5).sub(this.at), 0.5);
    liftFromGround(crossing.x * footOf(crossing), crossing.z * footOf(crossing), flying.height, crossing);
    const there = upFor(crossing.x, crossing.y, crossing.z, this.up);
    const along = this.along.subVectors(to, from);
    along.addScaledVector(there, -along.dot(there)).normalize();
    this.halfLong = this.tmp.subVectors(crossing, flying.root.position).dot(along);
    if (this.halfLong < 15) return false;
    this.layAbove();
    const crown = this.at.copy(crossing).addScaledVector(there, BALLOON_HEIGHT + LEANS);
    for (const share of [-0.9, 0, 0.9]) {
      const to = this.tmp.copy(crown).addScaledVector(along, share * this.halfLong);
      if (!this.clear(this.camera.position, to)) return false;
    }
    return true;
  }

  private halfLong = 1;

  /** The view from above, put where it stays: its longer side along the way the balloon goes, whichever way the screen is held. */
  private layAbove(): void {
    const { camera } = this;
    const up = upFor(this.crossing.x, this.crossing.y, this.crossing.z, this.tmp);
    camera.position.copy(this.crossing).addScaledVector(up, MIDDLE_UP + ABOVE_OVER);
    const aspect = this.width / Math.max(1, this.height);
    if (aspect < 1) camera.up.copy(this.along);
    else camera.up.crossVectors(up, this.along);
    camera.lookAt(this.crossing);
    this.lens(2 * this.halfLong, 2 * this.halfLong, ABOVE_OVER, true);
  }

  /** The balloon's up and its middle. */
  private middleOf(flying: Flying): void {
    const { position } = flying.root;
    upFor(position.x, position.y, position.z, this.up);
    this.middle.copy(position).addScaledVector(this.up, MIDDLE_UP);
  }

  private pose(dt: number, flying: Flying): void {
    if (this.view === 'close') this.poseClose(flying, dt);
    else if (this.view === 'wide') this.poseWide(dt, flying);
    // The one from above stays where it was put.
  }

  /** Alongside, level, and a little behind every swing: so that the swings are seen. */
  private poseClose(flying: Flying, dt: number): void {
    const { camera } = this;
    const { root } = flying;
    root.updateWorldMatrix(true, false);
    // Under where the basket hangs from, which swings least.
    // flat-ok: the balloon's own frame, leant as it leans
    root.localToWorld(this.at.set(0, BALLOON_THROAT_Y, 0));
    upFor(this.at.x, this.at.y, this.at.z, this.up);
    this.at.addScaledVector(this.up, -BALLOON_THROAT_Y);
    const front = this.tmp.set(0, 0, 1).applyQuaternion(root.quaternion);
    if (dt > 0) {
      this.carried.lerp(flying.velocity, 1 - Math.pow(0.5, dt / 0.9));
      this.beside.addScaledVector(this.carried, dt).lerp(this.at, 1 - Math.pow(0.5, dt / 0.6));
      this.front.lerp(front, 1 - Math.pow(0.5, dt / 0.8));
    } else {
      this.carried.copy(flying.velocity);
      this.beside.copy(this.at);
      this.front.copy(front);
    }
    this.front.addScaledVector(this.up, -this.front.dot(this.up)).normalize();
    const round = this.close * (CLOSE_ROUND + CLOSE_DRIFT * this.shown);
    const off = this.tmp.copy(this.front).applyAxisAngle(this.up, round);
    camera.position.copy(this.beside).addScaledVector(off, CLOSE_OFF).addScaledVector(this.up, CLOSE_UP);
    // Held upright a screen has room to spare under her: lower, so that the buttons go there and not over the burner.
    this.aim.copy(this.beside).addScaledVector(this.up, this.width < this.height ? CLOSE_AIM_UP_TALL : CLOSE_AIM_UP);
    camera.up.copy(this.up);
    camera.lookAt(this.aim);
    this.lens(CLOSE_TALL, CLOSE_ACROSS, CLOSE_OFF, false);
  }

  private poseWide(dt: number, flying: Flying): void {
    const { camera } = this;
    this.middleOf(flying);
    const shot = WIDE_SHOTS[this.wide]!;
    camera.position.addScaledVector(flying.velocity, dt * shot.pace);
    upFor(camera.position.x, camera.position.y, camera.position.z, camera.up);
    camera.lookAt(this.aim.copy(this.middle).addScaledVector(this.up, -shot.under));
    this.lens(shot.tall, shot.tall * 0.6, camera.position.distanceTo(this.middle), false);
  }

  /** A lens that holds so many metres up and across at `away`; `long`: `tall` is for the screen's longer side, whichever that is. */
  private lens(tall: number, across: number, away: number, long: boolean): void {
    const { camera } = this;
    const aspect = this.width / Math.max(1, this.height);
    const frame = long ? (aspect < 1 ? tall : tall / aspect) : Math.max(tall, across / aspect);
    camera.aspect = aspect;
    camera.fov = (2 * Math.atan(frame / 2 / away) * 180) / Math.PI;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  /** Is there nothing between this view and the balloon now? */
  private sees(flying: Flying, view: BalloonView = this.view): boolean {
    this.middleOf(flying);
    if (view === 'close') {
      // To just short of the basket: past that it is the balloon's own.
      const to = this.at.copy(flying.root.position).addScaledVector(this.up, CLOSE_UP);
      to.addScaledVector(this.tmp.subVectors(this.camera.position, to).normalize(), FRAME_LEANS);
      return this.clear(this.camera.position, to);
    }
    if (view === 'above') return this.clear(this.camera.position, this.at.copy(flying.root.position).addScaledVector(this.up, BALLOON_HEIGHT + LEANS));
    return this.clearTo(this.camera.position, this.middle);
  }

  /** …and to the envelope of a balloon whose middle is at `middle`, short of its own cloth. */
  private clearTo(from: Vector3, middle: Vector3): boolean {
    const to = this.at.copy(middle).addScaledVector(this.up, ENVELOPE_UP - MIDDLE_UP);
    return this.clear(from, to.addScaledVector(this.tmp.subVectors(from, to).normalize(), BALLOON_ENVELOPE_RADIUS + LEANS));
  }

  private clear(from: Vector3, to: Vector3): boolean {
    return this.physics.sweepClear(SWEPT, from.x, from.y, from.z, to.x, to.y, to.z, { people: false });
  }
}

/** From a point in the air to the ground under it, as a share of the way out from the planet's axis. */
function footOf(point: Vector3): number {
  return groundRadiusAt(point.x, point.z) / planetRadiusAt(point.x, point.y, point.z);
}

/** Where the way bends least over {@link ABOVE_LONG}: straightest first, well apart, and none that bends too much. */
function straightest(route: BalloonRoute): number[] {
  const places: { from: number; bend: number }[] = [];
  // Not before it is up and she has had her own eyes, nor as it comes home.
  for (let from = 12 * CRUISE_SPEED; from < route.length - ABOVE_LONG - 60; from += 3) places.push({ from, bend: bendOver(route, from, ABOVE_LONG) });
  places.sort((a, b) => a.bend - b.bend);
  const kept: { from: number; bend: number }[] = [];
  for (const place of places) {
    if (kept.length >= ABOVE_TIMES || place.bend > ABOVE_BEND) break;
    if (kept.every((other) => Math.abs(other.from - place.from) > ABOVE_APART)) kept.push(place);
  }
  return kept.map(({ from }) => from);
}

/** **Is she looking round?** By a finger, a mouse, a stick or the keys at once; by tilting the phone, once she has turned it further than a hand wanders. */
class LookWatch {
  private yaw = 0;
  private pitch = 0;

  begin(eyes: RideCamera): void {
    this.yaw = eyes.heading;
    this.pitch = eyes.elevation;
  }

  update(dt: number, eyes: RideCamera, look: LookReading | null): boolean {
    const tilts = eyes.tilts;
    const turned = Math.hypot(angleDelta(this.yaw, eyes.heading), eyes.elevation - this.pitch);
    // Lately, not where she began: a view left turned is not still being turned.
    const back = 1 - Math.pow(0.5, dt / (tilts ? 1.5 : 0.25));
    this.yaw += angleDelta(this.yaw, eyes.heading) * back;
    this.pitch += (eyes.elevation - this.pitch) * back;
    return turned > (tilts ? TILTED : LOOKED) || look?.dragging === true || (look !== null && Math.hypot(look.x, look.y) > 0.15);
  }
}
