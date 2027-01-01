import { BufferAttribute, BufferGeometry, Color, DoubleSide, type Group, Matrix4, Vector3 } from 'three';
import { createDropletField } from '../art/effects/waterSplash';
import { toonMaterial } from '../art/style/materials';
import { clamp01, damp, smoothstep, TAU } from '../core/mathUtils';
import { Spring } from '../core/Spring';
import type { Player } from '../entities/Player';
import type { Bush, BushesNear } from '../entities/parade/bushPlay';
import { BALL_PLANTED_AT, BUSH_GIVE } from './leaves';
import { playRustle } from './leafSound';
import type { Scenery } from './Scenery';
import { upFor } from './up';

/**
 * **Bushes she pushes through.** Jim, 26 December 2026: *"I think bushes
 * shouldn't be completely blocking - it should be possible to push through
 * them, with only a little collider at the very centre of each bush."*
 *
 * The solid is the stem (`Scenery`'s `bushStem`). This is the leaves:
 *
 * - **They give way.** Each ball of leaves somebody is in leans away from them
 *   and is pressed down, on a spring (`core/Spring.ts`), and springs back when
 *   they have gone. Somebody jumping in thumps it down harder.
 * - **They slow her a little** ({@link Player.leafDrag}), never to a crawl.
 * - **They rustle** as she moves through them, and a few fly up with each
 *   rustle, in that bush's own green: more at a run, a shower when she jumps in.
 *
 * Pressed down is also how she is seen: a big bush is taller than she is, and
 * the ball round her drops below her chin rather than fading.
 *
 * ## What it costs
 *
 * One look-up per person near her a frame, in a table of which balls are over
 * each {@link SQUARE_M} m square. Only a ball being touched, or still springing
 * back, does any work: three springs and 64 bytes to the card
 * (`TiledInstances.nudgeMatrixAt`). No extra draw for that, and the drawn line
 * follows, because it is the same instance. The leaves in the air are one draw
 * of two triangles each, while there are any.
 */

/** The side of a square of the table, metres. */
const SQUARE_M = 3;
/** How wide a body is to the leaves, metres: about her shoulders, not the wide capsule that keeps her off walls. */
const BODY_M = 0.35;
/** How tall, metres. */
const BODY_TALL_M = 1.9;
/** The most a ball leans, as a share of its radius, at its own top. */
const LEAN = 0.75;
/** The most a ball is pressed down, as a share of its height, by somebody standing in the middle of it. */
const PRESS = 0.48;
/** Pressed down, it spreads: this much of what it loses in height, sideways. */
const SPREAD = 0.55;
const STIFFNESS = 110;
/** Loose enough to wobble two or three times when she has gone. */
const DAMPING = 5.5;
/** How hard a jump into it thumps it down: share of its height a second, per metre a second of falling. */
const THUMP = 0.8;
/** Never pressed flatter, nor stretched taller, than this by the spring's bounce. */
const FLATTEST = 0.42;
const TALLEST = 1.2;
/** How much of her speed she loses in the thick of it: a quarter. */
const DRAG = 0.25;
/** Seconds for the drag to come and go. */
const DRAG_EASE = 0.08;
/** How far she goes in leaves between one rustle and the next, metres. */
const RUSTLE_EVERY_M = 0.8;
/** Leaves thrown up by a rustle at a walk, more at a run, and by a jump in. */
const FLY_WALK = 3;
const FLY_RUN = 5;
const FLY_JUMP = 20;
/** How far round her they come from, metres. */
const FLY_FROM_M = 0.75;
/** A pet jumping in (`bushPlay.ts`): as if falling at this, metres a second, throwing this many leaves, this loud beside her and silent this far off. */
const PET_THUMP = 5;
const FLY_PET = 6;
const PET_LOUD = 0.4;
const PET_HEARD_M = 16;
/** People further off than this from her push nothing: nobody would see it. */
const SEEN_WITHIN_M = 30;
/** The most balls moving at once. Past it, a ball just does not give until one has settled. */
const MOST_MOVING = 48;

/** A ball of leaves that is moving. */
interface Moving {
  ball: number;
  /** The way up, and two ways along the ground, at its foot. */
  readonly up: Vector3;
  readonly along: Vector3;
  readonly across: Vector3;
  readonly foot: Vector3;
  readonly placed: Matrix4;
  height: number;
  touched: boolean;
  readonly leanAlong: Spring;
  readonly leanAcross: Spring;
  readonly press: Spring;
}

const _place = new Matrix4();
const _give = new Matrix4();
const _up = new Vector3();
const _away = new Vector3();
const _from = new Vector3();
const _green = new Color();

/** One leaf: a pointed blade, 44 cm by 24 at its biggest, folded along its middle. */
function leafGeometry(): BufferGeometry {
  const leaf = new BufferGeometry();
  leaf.setAttribute('position', new BufferAttribute(new Float32Array([-0.22, 0, 0, 0, 0.05, 0.12, 0.22, 0, 0, 0, 0.05, -0.12]), 3));
  leaf.setIndex([0, 1, 2, 0, 2, 3]);
  leaf.computeVertexNormals();
  return leaf;
}

const NO_PLAYERS: readonly { readonly player: Player }[] = [];

/** One child's way through the leaves, from frame to frame: see `SoftBushes.rustle`. */
interface Rustle {
  readonly last: Vector3;
  /** Metres gone in leaves since her last rustle. */
  since: number;
  wasIn: boolean;
}

export class SoftBushes implements BushesNear {
  private readonly scenery: Scenery;
  private table: Map<number, number[]> | null = null;
  /** Per ball: its middle, its radius, and half its height. */
  private x = new Float32Array(0);
  private y = new Float32Array(0);
  private z = new Float32Array(0);
  private r = new Float32Array(0);
  private half = new Float32Array(0);
  private instance = new Uint32Array(0);
  private readonly moving = new Map<number, Moving>();
  private readonly spare: Moving[] = [];
  private bushes: Bush[] | null = null;
  private readonly stirred: { readonly feet: Vector3; hard: number }[] = [];
  private depth = 0;
  /** What is remembered of each child's way through the leaves, player one's first: each rustles for herself. */
  private readonly rustles: Rustle[] = [{ last: new Vector3(), since: 0, wasIn: false }];
  /** The ball she is deepest in, and the greens it throws. */
  private herBall = -1;
  private deepestBall = -1;
  private readonly greens = [0, 0];
  private readonly flying = createDropletField({
    name: 'effect.leaves',
    geometry: leafGeometry(),
    material: toonMaterial(0xffffff, { side: DoubleSide, glow: 0.35 }),
    gravity: 5,
    lives: [0.7, 0.6],
  });
  /** What is drawn: the leaves in the air. */
  readonly group: Group = this.flying.root;

  constructor(scenery: Scenery) {
    this.scenery = scenery;
  }

  /** How many balls of leaves are moving, for whoever measures. */
  get movingNow(): number {
    return this.moving.size;
  }

  /** How deep in leaves she is, 0 to 1. */
  get herDepth(): number {
    return this.depth;
  }

  near(x: number, z: number, reach: number, out: Bush[]): void {
    if (!this.bushes) {
      const all: Bush[] = (this.bushes = []);
      this.scenery.forEachBush((bx, bz, leaves) => all.push({ x: bx, z: bz, leaves }));
    }
    for (const bush of this.bushes) if (Math.hypot(bush.x - x, bush.z - z) < reach) out.push(bush);
  }

  stir(feet: Readonly<Vector3>, hard: number): void {
    this.stirred.push({ feet: _from.copy(feet).clone(), hard });
  }

  /**
   * One frame, after everybody has walked. `others`: the feet of anybody else
   * who may be in the leaves. `players`: every child in the park, player one
   * (who is `her`) first: the leaves give way to each of them and slow each
   * of them, wherever the others are, and each of them rustles and throws up
   * leaves of her own.
   */
  update(dt: number, her: Player | null, others: Iterable<Readonly<Vector3>>, players: readonly { readonly player: Player }[] = NO_PLAYERS): void {
    if (dt <= 0) return;
    this.table ??= this.lay();
    for (const one of this.moving.values()) {
      one.touched = false;
      one.leanAlong.target = 0;
      one.leanAcross.target = 0;
      one.press.target = 0;
    }
    if (her) {
      const at = her.position;
      const depth = her.riding ? 0 : this.push(at, her.isAirborne ? -her.verticalSpeed : 0);
      this.herBall = depth > 0 ? this.deepestBall : -1;
      this.depth = depth;
      her.leafDrag = damp(her.leafDrag, 1 - DRAG * depth, DRAG_EASE, dt);
      this.rustle(at, depth, her.isAirborne ? -her.verticalSpeed : 0, dt, this.rustles[0]!, this.herBall);
      for (const { feet, hard } of this.stirred) {
        if (this.push(feet, PET_THUMP * hard) === 0) continue;
        this.throwLeaves(feet, Math.ceil(FLY_PET * hard), false, this.deepestBall);
        // As loud as the nearest child playing hears it.
        let away = feet.distanceTo(at);
        for (let i = 1; i < players.length; i += 1) away = Math.min(away, feet.distanceTo(players[i]!.player.position));
        playRustle(PET_LOUD * hard * clamp01(1 - away / PET_HEARD_M));
      }
      this.stirred.length = 0;
      for (const other of others) {
        if (other !== at && Math.abs(other.x - at.x) < SEEN_WITHIN_M && Math.abs(other.z - at.z) < SEEN_WITHIN_M) this.push(other, 0);
      }
    }
    for (let i = 1; i < players.length; i += 1) {
      const { player } = players[i]!;
      const falling = player.isAirborne ? -player.verticalSpeed : 0;
      const depth = player.riding ? 0 : this.push(player.position, falling);
      player.leafDrag = damp(player.leafDrag, 1 - DRAG * depth, DRAG_EASE, dt);
      this.rustle(player.position, depth, falling, dt, (this.rustles[i] ??= { last: player.position.clone(), since: 0, wasIn: false }), depth > 0 ? this.deepestBall : -1);
    }
    if (this.moving.size > 0) this.spring(dt);
    this.flying.update(dt);
  }

  /** She is somewhere the park is not drawn: no leaves there. */
  notHere(her: Player | null, players: readonly { readonly player: Player }[] = NO_PLAYERS): void {
    this.stirred.length = 0;
    this.depth = 0;
    if (her) her.leafDrag = 1;
    for (let i = 1; i < players.length; i += 1) players[i]!.player.leafDrag = 1;
  }

  /** Somebody's feet are at `feet`, falling at `falling` metres a second: pushes every ball they are in, and says how deep in the deepest they are. */
  private push(feet: Readonly<Vector3>, falling: number): number {
    const here = this.table?.get(key(Math.floor(feet.x / SQUARE_M), Math.floor(feet.z / SQUARE_M)));
    if (!here) return 0;
    let deepest = 0;
    upFor(feet.x, feet.y, feet.z, _up);
    for (const ball of here) {
      _from.set(feet.x - this.x[ball]!, feet.y - this.y[ball]!, feet.z - this.z[ball]!);
      const above = _from.dot(_up);
      // The part of the ball level with some part of them nearest its middle.
      const level = above > 0 ? above : above + BODY_TALL_M < 0 ? above + BODY_TALL_M : 0;
      const share = level / this.half[ball]!;
      if (Math.abs(share) >= 1) continue;
      const reach = this.r[ball]! * Math.sqrt(1 - share * share) + BODY_M;
      _away.copy(_from).addScaledVector(_up, -above);
      const off = _away.length();
      if (off >= reach) continue;
      const deep = clamp01(1 - off / reach);
      if (deep > deepest) {
        deepest = deep;
        this.deepestBall = ball;
      }
      const one = this.moving.get(ball) ?? this.start(ball);
      if (!one) continue;
      // In its very middle there is no "away": it is only pressed down there.
      const lean = (-this.r[ball]! * LEAN * Math.min(1, deep * 2.5) * smoothstep(0, 0.4, off)) / Math.max(off, 1e-6);
      one.leanAlong.target += _away.dot(one.along) * lean;
      one.leanAcross.target += _away.dot(one.across) * lean;
      one.press.target = Math.max(one.press.target, PRESS * Math.min(1, deep * 1.6));
      if (!one.touched && falling > 2 && one.press.velocity < falling * THUMP) one.press.velocity = falling * THUMP;
      one.touched = true;
    }
    return deepest;
  }

  private start(ball: number): Moving | null {
    if (this.moving.size >= MOST_MOVING) return null;
    const one = this.spare.pop() ?? {
      ball,
      up: new Vector3(),
      along: new Vector3(),
      across: new Vector3(),
      foot: new Vector3(),
      placed: new Matrix4(),
      height: 1,
      touched: false,
      leanAlong: new Spring(),
      leanAcross: new Spring(),
      press: new Spring(),
    };
    one.ball = ball;
    this.scenery.bushMesh.getMatrixAt(this.instance[ball]!, one.placed);
    const x = this.x[ball]!, y = this.y[ball]!, z = this.z[ball]!;
    upFor(x, y, z, one.up);
    one.along.set(1, 0, 0).addScaledVector(one.up, -one.up.x).normalize();
    one.across.crossVectors(one.up, one.along);
    // It gives from the ground.
    const planted = Math.min(this.half[ball]!, this.r[ball]! * BALL_PLANTED_AT);
    one.foot.set(x, y, z).addScaledVector(one.up, -planted);
    one.height = planted + this.half[ball]!;
    for (const spring of [one.leanAlong, one.leanAcross, one.press]) {
      spring.value = 0;
      spring.velocity = 0;
      spring.target = 0;
    }
    this.moving.set(ball, one);
    return one;
  }

  private spring(dt: number): void {
    const bushes = this.scenery.bushMesh;
    for (const [ball, one] of this.moving) {
      one.leanAlong.update(dt, STIFFNESS, DAMPING);
      one.leanAcross.update(dt, STIFFNESS, DAMPING);
      one.press.update(dt, STIFFNESS, DAMPING);
      if (!one.touched && one.leanAlong.settled && one.leanAcross.settled && one.press.settled) {
        bushes.nudgeMatrixAt(this.instance[ball]!, one.placed);
        this.moving.delete(ball);
        this.spare.push(one);
        continue;
      }
      const tall = Math.min(TALLEST, Math.max(FLATTEST, 1 - one.press.value));
      const wide = 1 + (1 - tall) * SPREAD;
      let along = one.leanAlong.value;
      let across = one.leanAcross.value;
      const most = BUSH_GIVE * 0.6;
      const lean = Math.hypot(along, across);
      if (lean > most) {
        along *= most / lean;
        across *= most / lean;
      }
      const u = one.up, a = one.along, c = one.across, f = one.foot;
      // Out from the foot: `wide` along the ground, `tall` up it, and leaning
      // further the higher up it is.
      const lx = (a.x * along + c.x * across) / one.height + u.x * (tall - wide);
      const ly = (a.y * along + c.y * across) / one.height + u.y * (tall - wide);
      const lz = (a.z * along + c.z * across) / one.height + u.z * (tall - wide);
      _give.set(
        wide + lx * u.x, lx * u.y, lx * u.z, 0,
        ly * u.x, wide + ly * u.y, ly * u.z, 0,
        lz * u.x, lz * u.y, wide + lz * u.z, 0,
        0, 0, 0, 1,
      );
      _from.copy(f).applyMatrix4(_give);
      _give.elements[12] = f.x - _from.x;
      // flat-ok: one part of a 3-D offset, not a height
      _give.elements[13] = f.y - _from.y;
      _give.elements[14] = f.z - _from.z;
      bushes.nudgeMatrixAt(this.instance[ball]!, _place.multiplyMatrices(_give, one.placed));
    }
  }

  /** One child's way through the leaves this frame: `state` is what is remembered of hers, `ball` the one she is deepest in. */
  private rustle(at: Readonly<Vector3>, depth: number, falling: number, dt: number, state: Rustle, ball: number): void {
    const went = Math.min(at.distanceTo(state.last), 1);
    state.last.copy(at);
    const isIn = depth > 0.12;
    if (isIn) {
      state.since += went;
      const thump = !state.wasIn && falling > 2;
      if (!state.wasIn || state.since > RUSTLE_EVERY_M) {
        state.since = 0;
        // As loud as she is quick: a run through is twice a walk.
        if (went > 0.005 || thump) this.throwLeaves(at, thump ? FLY_JUMP : went / dt > 9 ? FLY_RUN : FLY_WALK, thump, ball);
        if (went > 0.005) playRustle(thump ? 1 : (0.35 + 0.65 * clamp01(went / dt / 14)) * (0.5 + 0.5 * depth));
      }
    }
    state.wasIn = isIn;
  }

  private throwLeaves(at: Readonly<Vector3>, count: number, jumped: boolean, ball = this.herBall): void {
    if (ball < 0) return;
    const { mesh, row } = this.scenery.bushMesh.locate(this.instance[ball]!);
    mesh.getColorAt(row, _green);
    // Paler than the leaves it came off, and deeper: its own green against itself is not seen.
    this.greens[0] = _green.offsetHSL(0, 0, 0.18).getHex();
    this.greens[1] = _green.offsetHSL(0, 0, -0.28).getHex();
    upFor(at.x, at.y, at.z, _up);
    _from.copy(at).addScaledVector(_up, 1.1);
    const first = Math.random() * TAU;
    for (let i = 0; i < count; i += 1) {
      const way = first + (i / count) * TAU;
      this.flying.burst(_from.x + Math.cos(way) * FLY_FROM_M, _from.y, _from.z + Math.sin(way) * FLY_FROM_M, 1, jumped ? 1.1 : 0.8, this.greens, _up);
    }
  }

  /** The table: laid on the first frame, when every bush that is to be felled for a ride's leg has been. */
  private lay(): Map<number, number[]> {
    const table = new Map<number, number[]>();
    const found: { r: number; i: number }[] = [];
    this.scenery.forEachBushBall((_x, _z, r, i) => found.push({ r, i }));
    this.x = new Float32Array(found.length);
    this.y = new Float32Array(found.length);
    this.z = new Float32Array(found.length);
    this.r = new Float32Array(found.length);
    this.half = new Float32Array(found.length);
    this.instance = new Uint32Array(found.length);
    found.forEach(({ r, i }, ball) => {
      const e = this.scenery.bushMesh.getMatrixAt(i, _place).elements;
      const x = e[12]!, z = e[14]!;
      this.x[ball] = x;
      this.y[ball] = e[13]!;
      this.z[ball] = z;
      this.r[ball] = r;
      this.half[ball] = Math.hypot(e[4]!, e[5]!, e[6]!);
      this.instance[ball] = i;
      const reach = r + BODY_M;
      for (let cx = Math.floor((x - reach) / SQUARE_M); cx <= Math.floor((x + reach) / SQUARE_M); cx += 1) {
        for (let cz = Math.floor((z - reach) / SQUARE_M); cz <= Math.floor((z + reach) / SQUARE_M); cz += 1) {
          const at = key(cx, cz);
          const there = table.get(at);
          if (there) there.push(ball);
          else table.set(at, [ball]);
        }
      }
    });
    return table;
  }
}

function key(cx: number, cz: number): number {
  return (cx + 4096) * 8192 + (cz + 4096);
}
