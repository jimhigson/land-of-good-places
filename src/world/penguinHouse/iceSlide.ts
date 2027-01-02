import { Quaternion, Vector3 } from 'three';
import type { CompanionSeat, Player, RideHolder } from '../../entities/Player';
import type { Physics } from '../../physics/Physics';
import { discoverSecret } from '../../state/secrets';
import { liftClear, SlideFrame } from '../building/SlideRide';
import { SLIDE_TUNING, SlideBody, type SlideWater, type SlideWay } from '../slide/SlideBody';
import { PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z, POOL, SLIDE, SLIDE_ICE, poolDepth, slidePath, toPicture, toRoom, troughFloor } from './layout';

/**
 * **She slides down the penguins' slide** (Jim, 30 December 2026: *"The player
 * should be able to jump into the enclosure and use the ice slide, which is
 * another secret"*).
 *
 * Nobody boards it and nothing says so. It is ice: wherever her feet come onto
 * the trough they go from under her, and she is the body that goes down the
 * ginormous slide (`slide/SlideBody.ts`): the planet pulls her, the ice holds
 * her, and the pool stops her. Then she gets up.
 */
export const PENGUIN_SLIDE_SECRET = 'secret.penguinSlide';

/** Past the end of the ice, over the pool, metres. */
const PAST = 5;
/** Her feet are on the ice from this far down it, metres: before that is the way across to it. */
const FROM = 0.45;
/** ...within this of its middle, and this high over it. */
const WIDE = 0.86;
const OVER = 0.32;
/** How far down the slope her feet go as they shoot out from under her, metres. */
const FEET_OUT = 0.5;
const FASTEST_IN = 5;
const TUMBLE = 0.28;
/** Gone on from above this, it was the slide from its top. */
const TOP_TURN = 0.3;
const ICE = { ...SLIDE_TUNING, ...SLIDE_ICE };
const POOL_DRAG = 0.4;
const STOPPING = 1.1;
const STOPPED_FOR = 0.3;
const HELD_FOR = 2;
const OFF_IT = 2.5;
/** Her companion comes down so far behind her, metres. */
const BEHIND = 1.5;

/** The bottom of the trough and on across the pool, in the world. */
export class IceWay implements SlideWay {
  readonly length: number;
  /** As far as the ice goes, metres. */
  readonly ice: number;
  /** So far down it, the end of the first {@link TOP_TURN} of a turn. */
  readonly top: number;
  private readonly at: Vector3[] = [];
  private readonly tangents: Vector3[] = [];
  private readonly far: number[] = [0];

  constructor() {
    const points = slidePath();
    const end = points[points.length - 1]!;
    for (let x = 0.5; x <= PAST; x += 0.5) points.push({ x: end.x - x, y: Math.max(-POOL.water - 0.1, end.y - x * 0.5), z: end.z });
    for (const p of points) {
      const there = toRoom(p.x, p.z);
      this.at.push(new Vector3(PENGUIN_ORIGIN_X + there.x, PENGUIN_FLOOR_Y + p.y, PENGUIN_ORIGIN_Z + there.z));
    }
    for (let i = 0; i < this.at.length; i += 1) {
      if (i > 0) this.far.push(this.far[i - 1]! + this.at[i]!.distanceTo(this.at[i - 1]!));
      this.tangents.push(new Vector3().subVectors(this.at[Math.min(i + 1, this.at.length - 1)]!, this.at[Math.max(0, i - 1)]!).normalize());
    }
    this.length = this.far[this.far.length - 1]!;
    this.ice = this.far[slidePath().length - 1]!;
    this.top = this.far[Math.round((TOP_TURN / SLIDE.turns) * (points.findIndex((p) => p === end) - 6))]!;
  }

  private between(list: readonly Vector3[], t: number, target: Vector3): Vector3 {
    const s = Math.min(1, Math.max(0, t)) * this.length;
    let i = 1;
    while (i < this.far.length - 1 && this.far[i]! < s) i += 1;
    const from = this.far[i - 1]!;
    return target.lerpVectors(list[i - 1]!, list[i]!, (s - from) / (this.far[i]! - from));
  }

  pointAt(t: number, target: Vector3): Vector3 {
    return this.between(this.at, t, target);
  }

  tangentAt(t: number, target: Vector3): Vector3 {
    return this.between(this.tangents, t, target).normalize();
  }

  frameAt(t: number, target: SlideFrame): SlideFrame {
    this.pointAt(t, target.position);
    this.tangentAt(t, target.tangent);
    // flat-ok: the hall is its own flat space, off the sphere: its up is +Y
    target.up.set(0, 1, 0);
    target.right.crossVectors(target.tangent, target.up).normalize();
    target.up.crossVectors(target.right, target.tangent).normalize();
    return target;
  }

  /** How far down it a place is, metres, if it is in the trough and no more than `over` above its ice; else null. */
  along(p: Vector3, over: number): number | null {
    let best: number | null = null;
    let least = WIDE;
    for (let i = 1; i < this.at.length; i += 1) {
      const [a, b] = [this.at[i - 1]!, this.at[i]!];
      const long = this.far[i]! - this.far[i - 1]!;
      const [dx, dz] = [b.x - a.x, b.z - a.z];
      const k = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
      const off = Math.hypot(p.x - a.x - dx * k, p.z - a.z - dz * k);
      const high = p.y - (a.y + (b.y - a.y) * k) - troughFloor(off); // flat-ok: the hall is its own flat space, off the sphere
      if (off < least && high < over && high > -0.4) [least, best] = [off, this.far[i - 1]! + long * k];
    }
    return best;
  }
}

export class IceSlide implements SlideWater {
  drag: number = ICE.air;
  readonly way = new IceWay();
  private readonly physics: Physics;
  private readonly onSplash: (x: number, z: number) => void;
  private body: SlideBody | null = null;
  private player: Player | null = null;
  private store: Parameters<typeof discoverSecret>[1] | undefined;
  private since = 0;
  private slow = 0;
  private wet = false;
  private fromTop = false;
  private readonly frame = new SlideFrame();
  private readonly at = new Vector3();
  private readonly turn = new Quaternion();
  private readonly fromAt = new Vector3();
  private readonly fromTurn = new Quaternion();
  private readonly spot = new Vector3();

  constructor(physics: Physics, onSplash: (x: number, z: number) => void) {
    this.physics = physics;
    this.onSplash = onSplash;
  }

  private readonly holder: RideHolder = {
    holding: 'the ice slide',
    letGo: () => this.finish(),
    companion: { beside: (seat) => this.behindHer(seat) },
  };

  get sliding(): boolean {
    return this.body?.sliding ?? false;
  }

  /** Where her middle is, in the world, while she is on it. */
  lyingAt(target: Vector3): void {
    if (this.body?.sliding) this.body.position(target);
  }

  /** How far she is from the middle of the ice, metres. */
  get offLine(): number {
    return this.body?.sliding ? this.body.offLine : 0;
  }

  /** How far down it she is, metres, and how fast she goes; null when she is not on it. */
  get going(): { readonly along: number; readonly speed: number } | null {
    return this.body?.sliding && !this.wet ? { along: this.body.t * this.way.length, speed: this.body.speed } : null;
  }

  /** `store`: her own, where the secret of the top goes; player one's where none is given. */
  update(dt: number, player: Player, store?: Parameters<typeof discoverSecret>[1]): void {
    if (dt <= 0) return;
    this.player = player;
    this.store = store;
    if (!this.body?.sliding) {
      if (!player.onOwnFeet) return;
      const s = this.way.along(player.position, OVER);
      if (s === null || s < FROM || s > this.way.ice - 0.3) return;
      this.fall(player, s);
    }
    this.slide(player, this.body!, dt);
  }

  /** Her feet go from under her. */
  private fall(player: Player, s: number): void {
    const { way } = this;
    const body = (this.body ??= new SlideBody(this.physics, way, ICE));
    const t = (s + FEET_OUT) / way.length;
    way.frameAt(t, this.frame);
    const speed = Math.min(FASTEST_IN, Math.max(0.6, player.velocity.dot(this.frame.tangent)));
    this.fromAt.copy(player.group.position);
    this.fromTurn.copy(player.group.quaternion);
    this.fromTop = s < way.top;
    player.beginRide(this.holder);
    // As the ginormous slide does, for whoever reads her heading off her turn.
    player.group.rotation.order = 'YXZ';
    player.ridePosture = 'reclined';
    player.rideFace = 'surprised';
    const under = player.restingUnderside(troughFloor, 0.1);
    this.at.copy(this.frame.position).addScaledVector(this.frame.up, liftClear(way, troughFloor, this.frame, t, under, 0.05));
    player.setRideFrame(this.at, this.frame.orientation(this.turn), this.heading());
    player.group.updateMatrixWorld(true);
    const { model, group } = player;
    body.board(t, speed, { group, root: model.root, head: model.head, leftLeg: model.leftLeg, rightLeg: model.rightLeg });
    this.fromAt.sub(this.at);
    this.since = 0;
    this.slow = 0;
    this.wet = false;
  }

  private slide(player: Player, body: SlideBody, dt: number): void {
    this.since += dt;
    body.follow();
    this.way.frameAt(body.t, this.frame);
    body.position(this.spot);
    const at = toPicture(this.spot.x - PENGUIN_ORIGIN_X, this.spot.z - PENGUIN_ORIGIN_Z);
    if (!this.wet && poolDepth(at.x, at.z) > POOL.water && this.spot.y < PENGUIN_FLOOR_Y - POOL.water + 0.4) { // flat-ok: the hall's own flat space, off the sphere
      this.wet = true;
      player.rideFace = 'happy';
      this.onSplash(at.x, at.z);
      if (this.fromTop) discoverSecret(PENGUIN_SLIDE_SECRET, this.store);
    }
    this.slow = body.speed < STOPPING ? this.slow + dt : 0;
    if (this.slow > (this.wet ? STOPPED_FOR : HELD_FOR) || body.out || body.offLine > OFF_IT) {
      this.finish();
      return;
    }
    this.drag = this.wet ? POOL_DRAG : ICE.air;
    body.drive(dt, this);
    body.pose(this.at, this.turn);
    // Over she goes: from how she stood, into how she lies.
    const k = 1 - Math.min(1, this.since / TUMBLE);
    if (k > 0) {
      this.at.addScaledVector(this.fromAt, k * k);
      this.turn.slerp(this.fromTurn, k * k);
    }
    player.setRideFrame(this.at, this.turn, this.heading());
  }

  depthAt(p: Vector3, up: Vector3): number {
    // flat-ok: the hall is its own flat space, off the sphere: its up is +Y
    up.set(0, 1, 0);
    const at = toPicture(p.x - PENGUIN_ORIGIN_X, p.z - PENGUIN_ORIGIN_Z);
    return poolDepth(at.x, at.z) > 0 ? PENGUIN_FLOOR_Y - POOL.water - p.y : -1;
  }

  /** The one who rides with her comes down close behind. */
  private behindHer(seat: CompanionSeat): boolean {
    if (!this.body?.sliding) return false;
    const t = Math.max(0, this.body.t - BEHIND / this.way.length);
    this.way.frameAt(t, this.frameBehind);
    const { position, up } = this.frameBehind;
    [seat.x, seat.y, seat.z] = [position.x + up.x * 0.05, position.y + up.y * 0.05, position.z + up.z * 0.05];
    this.frameBehind.orientation(seat.turn);
    return true;
  }
  private readonly frameBehind = new SlideFrame();

  private heading(): number {
    return Math.atan2(this.frame.tangent.x, this.frame.tangent.z);
  }

  /** She gets up where she stopped; or in the pool, if she was let go on the way. */
  private finish(): void {
    const { player, body } = this;
    if (!player || !body?.sliding) return;
    const lying = this.wet ? player.lyingPose() : null;
    body.position(this.spot);
    const here = toPicture(this.spot.x - PENGUIN_ORIGIN_X, this.spot.z - PENGUIN_ORIGIN_Z);
    const at = this.wet ? here : { x: POOL.x + 1.5, z: POOL.z };
    const there = toRoom(at.x, at.z);
    body.leave();
    player.group.rotation.order = 'XYZ';
    player.endRide({ x: PENGUIN_ORIGIN_X + there.x, y: PENGUIN_FLOOR_Y - poolDepth(at.x, at.z), z: PENGUIN_ORIGIN_Z + there.z, facing: this.heading() });
    if (lying) player.getUpFrom(lying);
  }
}
