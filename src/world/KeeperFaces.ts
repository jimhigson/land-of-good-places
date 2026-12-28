import { turnBetween } from './shotPose';
import { Vector3, type Object3D } from 'three';
import { clamp } from '../core/mathUtils';
import { isDrawn } from '../core/drawn';

/**
 * **Where everyone behind a counter looks** — the one owner of it (Jim, 27 Dec
 * 2026: *"make all stall keepers turn to face the closest child to them at all
 * times"*; 28 Dec: *"stall keepers should not face the player when they are
 * behind their stall - only when in front"*). In front is past the counter and
 * not too far to a side, by the way the keeper stands. Each keeper is a {@link KeeperFace}, kept by whoever built them;
 * {@link KeeperFaces} steps them all, once a frame, after everybody has moved.
 */

/** Nobody nearer than this: they face the front, metres. */
export const KEEPER_SEES = 15;
/** Another child must be this much nearer to be looked at instead, metres. */
export const KEEPER_STAYS = 0.5;
/** In front is no further round than this from straight ahead, radians: a child at the far end of a counter is. */
export const IN_FRONT = 1.2;
/** Whoever they look at stays in front until this much further round, or this much nearer than the counter, metres: nobody's head flicks to and fro. */
export const FRONT_STAYS = { round: 0.15, nearer: 0.3 } as const;
/** So they never look further round than this, radians. */
export const FURTHEST_ROUND = IN_FRONT + FRONT_STAYS.round;
/** A child this much over or under them is on another floor, metres. */
const SAME_FLOOR = 2.2;
/** How often each of them looks round for who is nearest, seconds. */
const LOOK_ROUND = 0.25;
/** As far as a neck goes, radians. */
export const NECK = 1.2;
/** As far as a body turns where nobody has said it has more room, radians. */
const BODY_TURN: Turn = [-0.35, 0.35];
/** The head leads and the body comes after it: how quickly, 1/seconds. */
const HEAD_QUICK = 6;
const BODY_QUICK = 3.5;
/** …and a hand that is held out. */
const GIVE_QUICK = 12;

/** How far round a body may go to its right and to its left (−X and +X), radians from the front. */
export type Turn = readonly [number, number];
/** With room all round them. */
export const RIGHT_ROUND: Turn = [-Math.PI, Math.PI];

/** Somebody to look at. */
export interface Child {
  readonly position: Readonly<Vector3>;
}

/** Everybody there is to look at, as it stands each frame. */
export interface Children {
  /** Her, once she is here. */
  readonly player: () => Child | null;
  readonly others: readonly Child[];
  /** Not here, though they have a place in {@link others}. */
  readonly isAway: (child: Child) => boolean;
}

export interface KeeperFaceOptions {
  /** Their feet, facing +Z over the counter. */
  readonly root: Object3D;
  readonly body: Object3D;
  /** Inside {@link body}. */
  readonly head: Object3D;
  /** From their feet to the front of their counter, metres: only past it is anyone in front of them. */
  readonly front: number;
  /** How far their body may turn before it touches what is round them: `check:keepers-face` tries it. */
  readonly turn?: Turn;
  /** How far the player is from them at their counter, metres: that near, she is the one they serve. */
  readonly counter?: number;
  /** She is buying from them now. */
  readonly serving?: () => boolean;
  /** Their welcome to her: how long it has been going, seconds, or null. */
  readonly helloAge?: () => number | null;
  /** They are handing her something: `offer` holds a hand out, 0 to 1. */
  readonly handing?: () => boolean;
  readonly offer?: (on: number) => void;
  /** Their eyes and mouth, a frame on. */
  readonly face?: (dt: number, saying: string | null) => void;
  /** The words they have up now, or null. */
  readonly saying?: () => string | null;
  /** Which way her picture is taken from, from straight ahead: whom a welcome is said to, and who sees their face as they serve. */
  readonly towardsCamera?: () => number;
}

/** An angle on its way to another: it starts and stops gently, and is where it is by the clock, not by the frame. */
class Swing {
  at = 0;
  private speed = 0;

  to(target: number, quick: number, dt: number): void {
    const off = this.at - target;
    const push = (this.speed + quick * off) * dt;
    const left = Math.exp(-quick * dt);
    this.at = target + (off + push) * left;
    this.speed = (this.speed - quick * push) * left;
  }
}

/** In her picture at their counter they turn from the camera to her no further than this: past it she would be looking at the back of a head. Radians. */
const FACE_SEEN = 0.6;

let made = 0;

export class KeeperFace {
  /** Who they are looking at, or null. */
  looking: Child | null = null;

  private readonly head = new Swing();
  private readonly body = new Swing();
  private readonly nod = new Swing();
  private readonly gives = new Swing();
  /** Spread about, so they do not all look round on the same frame. */
  private wait = (made++ * 0.07) % LOOK_ROUND;
  /** How far off a child was, by {@link distanceTo}, and which way. */
  private ahead = 0;
  private aside = 0;

  readonly of: KeeperFaceOptions;

  constructor(of: KeeperFaceOptions) {
    this.of = of;
  }

  update(dt: number, children: Children): void {
    const drawn = isDrawn(this.of.root);
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = Math.max(0, this.wait + LOOK_ROUND);
      if (drawn) this.lookRound(children);
    }
    if (!drawn || dt <= 0) return;
    const serving = this.of.serving?.() ?? false;
    if (serving) this.looking = children.player();

    const hello = this.of.helloAge?.() ?? null;
    let target = this.bearing();
    const camera = hello !== null || serving ? this.of.towardsCamera?.() : undefined;
    if (camera !== undefined) target = camera + (hello === null ? clamp(turnBetween(camera, target), -FACE_SEEN, FACE_SEEN) : 0);
    const [from, to] = this.of.turn ?? BODY_TURN;
    const way = clamp(target, Math.max(from - NECK, -FURTHEST_ROUND), Math.min(to + NECK, FURTHEST_ROUND));
    this.head.to(way, HEAD_QUICK, dt);
    this.body.to(clamp(way, from, to), BODY_QUICK, dt);
    this.nod.to(hello === null ? 0 : Math.max(0, Math.sin(hello * 6)) * 0.22, 14, dt);
    const { offer, handing } = this.of;
    if (offer && handing) {
      const to = handing() ? 1 : 0;
      if (Math.abs(this.gives.at - to) > 1e-3) {
        this.gives.to(to, GIVE_QUICK, dt);
        offer(clamp(this.gives.at, 0, 1));
      }
    }
    this.of.face?.(dt, this.of.saying?.() ?? null);
    this.of.body.rotation.y = this.body.at;
    this.of.head.rotation.y = clamp(this.head.at - this.body.at, -NECK, NECK);
    this.of.head.rotation.x = this.nod.at;
  }

  /** Whoever is nearest of those in front, but the one they have until another is clearly nearer. */
  private lookRound(children: Children): void {
    const { others } = children;
    const player = children.player();
    let best: Child | null = null;
    let nearest = KEEPER_SEES;
    if (player) {
      const away = this.awayInFront(player);
      if (away < (this.of.counter ?? 0)) {
        this.looking = player;
        return;
      }
      if (away < nearest) {
        nearest = away;
        best = player;
      }
    }
    let kept = Infinity;
    if (this.looking === player && player) kept = this.awayInFront(player);
    for (const child of others) {
      if (children.isAway(child)) continue;
      const away = this.awayInFront(child);
      if (child === this.looking) kept = away;
      if (away >= nearest) continue;
      nearest = away;
      best = child;
    }
    if (this.looking && kept < Math.min(KEEPER_SEES, nearest) + KEEPER_STAYS) return;
    this.looking = best;
  }

  /** {@link distanceTo} a child in front of the stall, or infinitely far if they are beside it or behind. */
  private awayInFront(child: Child): number {
    const away = this.distanceTo(child);
    const kept = child === this.looking;
    if (this.ahead < this.of.front - (kept ? FRONT_STAYS.nearer : 0)) return Infinity;
    return Math.abs(Math.atan2(this.aside, this.ahead)) > IN_FRONT + (kept ? FRONT_STAYS.round : 0) ? Infinity : away;
  }

  /** Over the ground, metres, or infinitely far if on another floor. */
  private distanceTo({ position }: Child): number {
    const m = this.of.root.matrixWorld.elements;
    const x = position.x - m[12]!;
    const y = position.y - m[13]!;
    const z = position.z - m[14]!;
    const size = Math.hypot(m[4]!, m[5]!, m[6]!);
    const up = (x * m[4]! + y * m[5]! + z * m[6]!) / size;
    this.aside = (x * m[0]! + y * m[1]! + z * m[2]!) / size;
    this.ahead = (x * m[8]! + y * m[9]! + z * m[10]!) / size;
    return Math.abs(up) > SAME_FLOOR ? Infinity : Math.hypot(this.aside, this.ahead);
  }

  /** Which way whoever they look at is, from straight ahead: 0 when there is nobody. */
  private bearing(): number {
    if (!this.looking) return 0;
    this.distanceTo(this.looking);
    return Math.atan2(this.aside, this.ahead);
  }
}

/** Whoever keeps some keepers. A room not built yet has none. */
export interface KeepsKeepers {
  readonly keeperFaces: readonly KeeperFace[];
}

export class KeeperFaces {
  private readonly kept: readonly KeepsKeepers[];
  private readonly children: Children;

  constructor(kept: readonly KeepsKeepers[], children: Children) {
    this.kept = kept;
    this.children = children;
  }

  get all(): readonly KeeperFace[] {
    return this.kept.flatMap(({ keeperFaces }) => keeperFaces);
  }

  update(dt: number): void {
    for (const { keeperFaces } of this.kept) for (const face of keeperFaces) face.update(dt, this.children);
  }
}
