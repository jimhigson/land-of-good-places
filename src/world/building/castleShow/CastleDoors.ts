import { BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, Object3D, Quaternion, Vector3 } from 'three';
import { GlassFade } from '../../../art/style/glassFade';
import { toonMaterial } from '../../../art/style/materials';
import { farLevels, NOT_IN_SHADOW_MAP } from '../../../core/detail';
import { BUILDING_SLAB, PLAYER_MAX_SPEED, PLAYER_RADIUS, PLAYER_SPRINT_MULTIPLIER } from '../../../core/constants';
import { KID_HEIGHT } from '../../../art/models/kidHeight';
import type { Physics } from '../../../physics/Physics';
import { CART_BODY_LENGTH } from '../../coaster/cart';
import { CASTLE_WINDOWS, SURROUND_PROUD, WINDOW_HEAD_Y, WINDOW_SILL_Y, type WallOpening } from '../../coaster/castleWindows';
import { RAIL_RADIUS } from '../../coaster/cruiserDimensions';
import type { CoasterRoute } from '../../coaster/route';
import { drawnOnSphere } from '../../rail/sweptRail';
import { CASTLE_INNER_X, CASTLE_INNER_Z, CASTLE_OUTER_X, CASTLE_OUTER_Z, CASTLE_WALL_HEIGHT, TOWER_KEEPOUT_RADIUS } from '../cruiserWindow';
import { castleQuaternionAt, castleToWorld, worldToCastle } from '../layout';
import { keepRigidOnSphere } from '../../geo/warp';
import { SHOW_COLOURS } from './colours';
import { painted, wholeThing } from './props';
import { slotted, trackAtHinge } from './trackSlot';

/** A train's nose this far short of a doorway starts its doors; at {@link OPEN_BY} they stand wide, metres along the track. */
const STARTS_AT = 10.5;
const OPEN_BY = 3.5;
/** Its last car's tail this far past, and they begin to close; at {@link SHUT_BY} they may be shut. */
const HOLDS_TO = 3;
const SHUT_BY = 9;
/** For her they swing right open in this long, seconds, and shut in this long behind her or a train. */
export const OPENS_IN = 0.9;
const SHUTS_IN = 1.8;
/** As fast as she ever flies, metres a second. */
const HER_FASTEST = PLAYER_MAX_SPEED * PLAYER_SPRINT_MULTIPLIER;
/** Air round a leaf that fills its half of the doorway, metres. */
const GAP = 0.008;
/** How far a leaf may lean over the middle at its foot, metres, and still clear the other: the model's own air between their fronts. */
const LEAN_TO_SPARE = 0.0095;
/** Air between a leaf and the track that goes through it, metres. */
const TRACK_GAP = 0.01;
/** Across the track from its middle, metres: just inside the rails, and just outside the wheels that run beside them (`cruiser_car`); and how far under the rails' middles those hang, with air to spare. */
const WHEELS = { from: 0.46, to: 0.755, drop: 0.045 } as const;
/** How far the beam under the track goes on down behind the leaves, so that there is no seeing in under it. */
const BEAM_LAP = 0.12;
/** How far behind the front of the doors the beam's tongue ends: level with their planks, metres. */
const TONGUE_FROM = 0.07;
/** Never opened further than this, nor so far that a leaf touches a corner tower. */
const WIDEST = (168 * Math.PI) / 180;

/** Half a doorway's door: a hinge, and where the leaf is when shut, both in the root's frame. */
interface Leaf {
  readonly hinge: Vector3;
  readonly up: Vector3;
  /** Hinge to meeting edge, and foot to head, metres. */
  readonly tall: number;
  readonly long: number;
  /** Square out from the wall, about. */
  readonly outwards: Vector3;
  /** How far it turns to stand wide open, radians, with its sign. */
  readonly wide: number;
  readonly shut: Matrix4;
  readonly stretch: Matrix4;
  /** The leaf's own frame, that it is drawn on and the engine follows, with no stretch in it. */
  readonly frame: Object3D;
}

/** Her, as far as her jetpack goes (`Player`); null for nobody. */
export interface Flier {
  /** It is holding her up. */
  readonly isFlying: boolean;
  /** She has it on, and room to use it. */
  readonly canFlyHere: boolean;
  /** She is on a ride: a train opens its own way. */
  readonly riding: boolean;
}

/** What is cut out of a leaf for the track, in shares of its height and of its length from the hinge. */
interface Slot {
  readonly low: number;
  /** As high as it goes from `ties` on, for the ties' ends; and from `rails` on. */
  readonly tieTop: number;
  readonly high: number;
  readonly ties: number;
  readonly rails: number;
}

interface Doorway {
  readonly opening: WallOpening;
  readonly leaves: readonly Leaf[];
  /** How far out from the wall, and to either side, the leaves reach as they swing. */
  readonly sweep: number;
  /** 0 shut, 1 wide. */
  open: number;
  /** Opened for her, and not shut since. */
  hers: boolean;
}

/**
 * **The castle's doors for the Skyride**: a pair of leaves in each hole its
 * track makes in the walls (`castleWindows.ts`), wherever the park put them.
 *
 * Jim, 30 December 2026: *"make there be doors where the sky ride goes through
 * the castle, which only open as the ride approaches, and only draw the inside
 * when the doors are open"*. And they open for her, flying in on a jetpack.
 *
 * - **For a train, by where it is and nothing else** ({@link forTrains}): never
 *   less open than that, so no slow frame, pause or skipped clock can put a
 *   train through a leaf.
 * - **For her, in time for the fastest she flies** ({@link forHer}), and they
 *   stay open while she is anywhere a leaf could touch her. From inside they
 *   open as she comes near on foot, too, so there is always a way out.
 *
 * **The track goes through them.** The hole starts well under the rails, so each leaf has a
 * slot in it, cut for the track as it is there (`trackSlot.ts`), and swings with the rails
 * and ties passing through that. A beam across the hole, behind them, carries the rails and
 * fills the slot when they are shut.
 *
 * They swing outwards, right back to the wall: clear of the cars and of
 * whoever is flying in. Scripted, not pushed by the engine: a leaf that blew
 * about on its hinge could be in a train's way.
 */
export class CastleDoors {
  readonly root = new Group();
  private readonly doorways: readonly Doorway[];
  /** What carries the track across each hole: part of the track, and drawn with it ({@link CastleShow}). */
  readonly beams: readonly Mesh[];
  private readonly glass: GlassFade;
  private readonly route: CoasterRoute;
  private readonly cars: () => readonly number[];

  /** `cars`: how far along `route` the middle of every car of every train is. */
  constructor(route: CoasterRoute, cars: () => readonly number[], physics: Physics) {
    this.route = route;
    this.cars = cars;
    this.root.name = 'castle-doors';
    this.glass = new GlassFade(this.root, { keepsOutline: true });
    castleToWorld(new Vector3(), this.root.position);
    castleQuaternionAt(new Vector3(), this.root.quaternion);
    this.root.updateMatrixWorld(true);
    if (CASTLE_WINDOWS.length === 0) {
      this.doorways = [];
      this.beams = [];
      return;
    }
    const whole = wholeThing('door');
    whole.computeBoundingBox();
    const model = whole.boundingBox!;
    this.doorways = CASTLE_WINDOWS.map((opening) => {
      const leaves = ([1, -1] as const).map((side) => this.hang(opening, side, model.min.x, model.max.y, model.max.z)); // flat-ok: the leaf model's own box, before it is hung
      return { opening, leaves, sweep: Math.hypot((opening.maxZ - opening.minZ) / 2 + 0.1, model.max.z * 2), open: 0, hers: false };
    });
    const paint = toonMaterial(0xffffff, { vertexColors: true, glow: 0.15 });
    const drawn = (geometry: BufferGeometry, name: string, on: Object3D): Mesh => {
      const mesh = new Mesh(geometry, paint);
      mesh.name = name;
      mesh.receiveShadow = true;
      mesh.userData[NOT_IN_SHADOW_MAP] = true;
      on.add(mesh);
      return mesh;
    };
    const thick = model.max.z * 2;
    // flat-ok: the leaf's own frame, as sculpted
    const tall = model.max.y;
    const x = (share: number): number => model.min.x * (1 - 2 * share);
    const beams: Mesh[] = [];
    this.beams = beams;
    // Hung and shut before they are made solid: a solid is put where its leaf is then, and follows it only from the first step on.
    for (const { leaves } of this.doorways) for (const { frame } of leaves) this.root.add(keepRigidOnSphere(frame));
    this.pose();
    physics.ownedBy('castle doors', () => {
      for (const doorway of this.doorways) {
        const slots = doorway.leaves.map((leaf) => {
          const about = this.slotFor(doorway.opening, leaf, thick);
          // As far back as it goes at that height: its handles and hinges are elsewhere.
          return about && this.slotFor(doorway.opening, leaf, model.max.z + halfThick(whole, about.low * tall, about.high * tall));
        });
        doorway.leaves.forEach(({ frame, stretch }, i) => {
          const slot = slots[i];
          const geometry = slot
            ? // Over the ends of the ties only as high as they are; from the rail on, as high as that.
              slotted(slotted(whole, x(slot.ties), slot.low * tall, slot.tieTop * tall), x(slot.rails), slot.tieTop * tall - 0.01, slot.high * tall)
            : whole.clone();
          const mesh = drawn(farLevels(geometry.applyMatrix4(stretch)), 'castle-doors:leaf', frame);
          // Solid just as drawn, shut or open or on the way.
          const { min, max } = model;
          const block = (x0: number, x1: number, y0: number, y1: number) => {
            const size = new Vector3(x1 - x0, y1 - y0, thick).applyMatrix4(stretch);
            const middle = new Vector3((x0 + x1) / 2, (y0 + y1) / 2, 0).applyMatrix4(stretch);
            return physics.R.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2).setTranslation(middle.x, middle.y, middle.z);
          };
          const blocks = slot
            ? [
                block(min.x, max.x, 0, slot.low * tall),
                block(min.x, max.x, slot.high * tall, tall),
                block(min.x, x(slot.ties), slot.low * tall, slot.high * tall),
                block(x(slot.ties), x(slot.rails), slot.tieTop * tall, slot.high * tall),
              ]
            : [block(min.x, max.x, 0, tall)];
          physics.addMover(frame, blocks, 'castle door', [{ object: mesh }]);
        });
        if (!slots[0]) continue;
        // Solid to nobody, like the track it is part of: she goes out by this hole on foot, and it is at the height of her middle.
        const foot = doorway.leaves[0]!.hinge;
        const corners = carrier(doorway, slots[0], thick, route, this.root.matrixWorld).flatMap((corner) => corner.clone().sub(foot).toArray());
        const shape = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(corners), 3));
        shape.computeVertexNormals();
        const beam = drawn(painted(shape, SHOW_COLOURS.wood), 'castle-doors:beam', this.root);
        beam.position.copy(foot);
        beams.push(beam);
      }
    });
  }

  /** What the track wants cut out of a leaf; null where no track comes through it. */
  private slotFor(opening: WallOpening, { hinge, up, outwards, long, tall }: Leaf, thick: number): Slot | null {
    const toRoot = new Matrix4().copy(this.root.matrixWorld).invert();
    const track = trackAtHinge(this.route, opening.trackAt, toRoot, hinge, up, outwards, Math.hypot(long + 0.1, thick), thick);
    if (!track) return null;
    // It turns about its front corner, so its back comes round nearer the hinge than its front.
    const share = (near: number): number => (Math.sqrt(Math.max(0, near ** 2 - thick ** 2)) - TRACK_GAP - GAP) / long;
    return {
      low: (track.ties.low - TRACK_GAP - GAP) / tall,
      tieTop: (track.ties.high + TRACK_GAP - GAP) / tall,
      high: (track.rails.high + TRACK_GAP - GAP) / tall,
      ties: share(track.ties.near),
      rails: share(track.rails.near),
    };
  }

  /** Whether every door is right shut: there is no gap to see in by. */
  get shut(): boolean {
    return this.doorways.every(({ open }) => open === 0);
  }

  /** Whether any stand open that opened for her: she is coming in by them, or has just left. */
  get openForHer(): boolean {
    return this.doorways.some(({ hers }) => hers);
  }

  /** How far each doorway's doors stand open, 0 to 1, in {@link CASTLE_WINDOWS}' order. */
  openness(doorway: number): number {
    return this.doorways[doorway]?.open ?? 0;
  }

  /** As the castle's walls turn to glass, so do its doors (`buildingOccluder.ts`). */
  setFade(alpha: number): void {
    this.glass.set(alpha);
  }

  /** `ask` with every door standing wide, as a train finds them: for what sweeps the whole track at once. */
  whileWide<T>(ask: () => T): T {
    const was = this.doorways.map(({ open }) => open);
    for (const doorway of this.doorways) doorway.open = 1;
    this.pose();
    try {
      return ask();
    } finally {
      this.doorways.forEach((doorway, i) => (doorway.open = was[i]!));
      this.pose();
    }
  }

  /**
   * Once a frame, after the trains have moved. `her`: her feet. `others`:
   * every other child on foot in the park, each of whom they open for as
   * they do for her, so nobody is shut in the hall because the doors were
   * only watching somebody else.
   */
  update(dt: number, her: Vector3, pack: Flier | null, others: readonly Readonly<Vector3>[] = NOBODY): void {
    const cars = this.cars();
    let moved = false;
    for (const doorway of this.doorways) {
      const before = doorway.open;
      let forHer = this.forHer(doorway, her, pack);
      for (let i = 0; i < others.length && !forHer; i += 1) forHer = this.forHer(doorway, others[i]!, null);
      const swung = forHer ? before + dt / OPENS_IN : before - dt / SHUTS_IN;
      doorway.open = Math.min(1, Math.max(0, swung, this.forTrains(doorway, cars)));
      doorway.hers = doorway.open > 0 && (forHer || doorway.hers);
      if (doorway.open !== before) moved = true;
    }
    if (moved) this.pose();
  }

  /** How far open they have to be for the trains where they are. */
  private forTrains({ opening }: Doorway, cars: readonly number[]): number {
    let open = 0;
    for (const car of cars) {
      let ahead = this.route.wrap(opening.trackAt - car);
      if (ahead > this.route.length / 2) ahead -= this.route.length;
      const short = ahead - CART_BODY_LENGTH / 2;
      const past = -ahead - CART_BODY_LENGTH / 2;
      open = Math.max(open, short > 0 ? (STARTS_AT - short) / (STARTS_AT - OPEN_BY) : (SHUT_BY - past) / (SHUT_BY - HOLDS_TO));
    }
    return Math.min(1, open);
  }

  /** Whether they should open, or stay open, for her. */
  private forHer({ opening, sweep }: Doorway, her: Readonly<Vector3>, pack: Flier | null): boolean {
    if (pack?.riding) return false;
    worldToCastle(her, _her);
    const out = (opening.wall === 'east' ? 1 : -1) * _her.x;
    const flight = HER_FASTEST * OPENS_IN + PLAYER_RADIUS;
    // In the hall: near this end of it, on foot or not, wherever in its width.
    if (inHall(_her)) return out > CASTLE_INNER_X - flight;
    const beside = Math.max(0, opening.minZ - _her.z, _her.z - opening.maxZ);
    const over = Math.max(0, WINDOW_SILL_Y - _her.y - KID_HEIGHT, _her.y - WINDOW_HEAD_Y);
    const off = Math.max(0, out - CASTLE_OUTER_X, CASTLE_INNER_X - out);
    // On foot or falling: only where a leaf could touch her. Not from the ground below, even at the top of a
    // jump, unless she has her pack on: from there she could be at them sooner than they open.
    if ((over < 0.2 || (pack?.canFlyHere === true && out > CASTLE_OUTER_X)) && Math.hypot(beside, off) < sweep + PLAYER_RADIUS + 0.4) return true;
    return pack?.isFlying === true && Math.hypot(beside, over, off) < sweep + flight;
  }

  private hang(opening: WallOpening, side: 1 | -1, modelHinge: number, modelTop: number, modelFront: number): Leaf {
    const out = opening.wall === 'east' ? 1 : -1;
    const toRoot = _toRoot.copy(this.root.matrixWorld).invert();
    // The stones' own front, and a little: it turns about its front corner, and so never into them.
    const face = CASTLE_OUTER_X + SURROUND_PROUD + 0.02;
    const at = (x: number, y: number, z: number): Vector3 => castleToWorld(new Vector3(out * x, y, z), new Vector3()).applyMatrix4(toRoot);
    const edge = side > 0 ? opening.minZ : opening.maxZ;
    const middle = (opening.minZ + opening.maxZ) / 2;
    const foot = at(face, WINDOW_SILL_Y, edge);
    const head = at(face, WINDOW_HEAD_Y, edge);
    const up = head.clone().sub(foot).normalize();
    const reach = at(face, (WINDOW_SILL_Y + WINDOW_HEAD_Y) / 2, middle).sub(foot.clone().add(head).multiplyScalar(0.5));
    const along = reach.clone().addScaledVector(up, -reach.dot(up)).normalize();
    const front = new Vector3().crossVectors(along, up);
    const outwards = at(face + 1, WINDOW_SILL_Y, edge).sub(foot);
    // The two leaves lean together at the foot, by the ball's curve: they are cut to clear one another there.
    const atFoot = at(face, WINDOW_SILL_Y, middle).sub(foot).dot(along);
    const wide = reach.length() - GAP - Math.max(0, reach.length() - atFoot - LEAN_TO_SPARE);
    const tall = foot.distanceTo(head) - 2 * GAP;
    const centre = foot
      .clone()
      .addScaledVector(up, GAP)
      .addScaledVector(along, GAP + wide / 2)
      .addScaledVector(front, -Math.sign(front.dot(outwards)) * modelFront);
    // Right back against the wall, but for a corner tower in the way.
    const room = CASTLE_OUTER_Z + side * edge - TOWER_KEEPOUT_RADIUS + 0.2;
    const turn = room < wide ? Math.min(WIDEST, Math.acos(-Math.max(0, room) / wide)) : WIDEST;
    return {
      hinge: foot,
      up,
      long: wide,
      tall,
      outwards: outwards.clone().normalize(),
      wide: turn * Math.sign(new Vector3().crossVectors(up, along).dot(outwards)),
      shut: new Matrix4().makeBasis(along, up, front).setPosition(centre),
      stretch: new Matrix4().makeScale(wide / (-2 * modelHinge), tall / modelTop, 1),
      frame: new Object3D(),
    };
  }

  /** Stands every leaf where its doorway's `open` has it. */
  private pose(): void {
    for (const { leaves, open } of this.doorways) {
      const eased = open * open * (3 - 2 * open);
      for (const { hinge, up, wide, shut, frame } of leaves) {
        _matrix.makeRotationFromQuaternion(_turn.setFromAxisAngle(up, wide * eased));
        _matrix.setPosition(_p.copy(hinge).applyQuaternion(_turn).negate().add(hinge)).multiply(shut);
        _matrix.decompose(frame.position, frame.quaternion, frame.scale);
        frame.updateMatrixWorld(true);
      }
    }
  }
}

/** How far to either side of its middle `shape` goes anywhere between the heights `low` and `high`. */
function halfThick(shape: BufferGeometry, low: number, high: number): number {
  const at = shape.getAttribute('position');
  const corners = shape.index?.count ?? at.count;
  let half = 0;
  for (let i = 0; i < corners; i += 3) {
    const three = [0, 1, 2].map((k) => shape.index?.getX(i + k) ?? i + k);
    const heights = three.map((k) => at.getY(k));
    if (Math.min(...heights) < high && Math.max(...heights) > low) half = Math.max(half, ...three.map((k) => Math.abs(at.getZ(k))));
  }
  return half;
}

/**
 * The beam that carries the track across a doorway, behind its leaves from side to side: as
 * high as the rails but where the wheels run, and as low as hides the slot. Three corners to a
 * triangle, in the frame of `root`.
 */
function carrier({ opening, leaves }: Doorway, slot: Slot, thick: number, route: CoasterRoute, root: Matrix4): Vector3[] {
  const [one, other] = leaves as [Leaf, Leaf];
  const { hinge, up, tall } = one;
  const across = other.hinge.clone().sub(hinge);
  const wide = across.length();
  across.divideScalar(wide);
  const inwards = new Vector3().crossVectors(across, up).normalize();
  if (inwards.dot(one.outwards) > 0) inwards.negate();
  const at = (deep: number, high: number, along: number): Vector3 => hinge.clone().addScaledVector(inwards, deep).addScaledVector(up, high).addScaledVector(across, along);
  const rails = GAP + slot.high * tall - TRACK_GAP - RAIL_RADIUS;
  const top = rails + RAIL_RADIUS - 0.01;
  const low = GAP + slot.low * tall - BEAM_LAP;
  const front = thick + TRACK_GAP;
  const back = CASTLE_OUTER_X + SURROUND_PROUD - CASTLE_INNER_X;
  // Where the track's middle crosses, and how much further it is across it there than square on.
  const toRoot = new Matrix4().copy(root).invert();
  const drawn = drawnOnSphere(route);
  const [near, far] = [-0.3, 0.3].map((off) => {
    const point = drawn.pointAt(route.wrap(opening.trackAt + off), new Vector3()).applyMatrix4(toRoot).sub(hinge);
    return { deep: point.dot(inwards), along: point.dot(across) };
  }) as [{ deep: number; along: number }, { deep: number; along: number }];
  const slant = (far.along - near.along) / (far.deep - near.deep);
  const edge = (deep: number, off: number): number => near.along + (deep - near.deep) * slant + off * Math.hypot(1, slant);
  const { from, drop } = WHEELS;
  // A car's middle runs inside a bend, and its wheels with it.
  const ends = [-1, 0, 1].map((way) => drawn.pointAt(route.wrap(opening.trackAt + (way * CART_BODY_LENGTH) / 2), new Vector3())) as [Vector3, Vector3, Vector3];
  const to = WHEELS.to + ends[0].add(ends[2]).multiplyScalar(0.5).distanceTo(ends[1]);
  const corners: Vector3[] = [];
  const side = (a: Vector3, b: Vector3, c: Vector3, d: Vector3, way: Vector3): void => {
    const turned = new Vector3().subVectors(c, a).cross(new Vector3().subVectors(d, b)).dot(way) < 0;
    corners.push(...(turned ? [a, c, b, a, d, c] : [a, b, c, a, c, d]));
  };
  const down = up.clone().negate();
  const outwards = inwards.clone().negate();
  const dip = rails - drop;
  /** Each length of it, by where it ends at `deep`, and how high it is. */
  const lengths = (deep: number): number[] => [0, edge(deep, -to), edge(deep, -from), edge(deep, from), edge(deep, to), wide];
  const [ahead, behind] = [lengths(front), lengths(back)];
  [top, dip, top, dip, top].forEach((high, i) => {
    const [a, b, c, d] = [ahead[i]!, ahead[i + 1]!, behind[i + 1]!, behind[i]!];
    side(at(front, high, a), at(front, high, b), at(back, high, c), at(back, high, d), up);
    side(at(front, low, a), at(front, high, a), at(front, high, b), at(front, low, b), outwards);
    side(at(back, low, d), at(back, high, d), at(back, high, c), at(back, low, c), inwards);
    side(at(front, low, a), at(front, low, b), at(back, low, c), at(back, low, d), down);
    // The step up to the next length, or down to it.
    if (i < 4) side(at(front, dip, b), at(front, top, b), at(back, top, c), at(back, dip, c), high === top ? across : across.clone().negate());
  });
  // Between the rails, a tongue out into the slot: from the ride, looking down, there is no seeing over the beam and out.
  const under = GAP + slot.low * tall + 0.025;
  const [l0, r0, l1, r1] = [edge(TONGUE_FROM, -from), edge(TONGUE_FROM, from), edge(front, -from), edge(front, from)];
  side(at(TONGUE_FROM, top, l0), at(TONGUE_FROM, top, r0), at(front, top, r1), at(front, top, l1), up);
  side(at(TONGUE_FROM, under, l0), at(TONGUE_FROM, under, r0), at(front, under, r1), at(front, under, l1), down);
  side(at(TONGUE_FROM, under, l0), at(TONGUE_FROM, top, l0), at(TONGUE_FROM, top, r0), at(TONGUE_FROM, under, r0), outwards);
  side(at(TONGUE_FROM, under, l0), at(TONGUE_FROM, top, l0), at(front, top, l1), at(front, under, l1), across.clone().negate());
  side(at(TONGUE_FROM, under, r0), at(TONGUE_FROM, top, r0), at(front, top, r1), at(front, under, r1), across);
  return corners;
}

/** Whether her feet, castle-local, are in the hall the doors shut off: over its floor, under its roof. */
export function inHall(feet: Vector3): boolean {
  return Math.abs(feet.x) <= CASTLE_INNER_X && Math.abs(feet.z) <= CASTLE_INNER_Z && feet.y > HALL_FROM_Y && feet.y < CASTLE_WALL_HEIGHT - BUILDING_SLAB;
}
/** Under the lowest she can stand in there, and over anywhere she can on the ground floor below: see the trench in `CastleShow.ts`. */
const HALL_FROM_Y = WINDOW_SILL_Y - 1.2;

const _her = new Vector3();
/** No other child: one player. */
const NOBODY: readonly Readonly<Vector3>[] = [];
const _p = new Vector3();
const _turn = new Quaternion();
const _matrix = new Matrix4();
const _toRoot = new Matrix4();
