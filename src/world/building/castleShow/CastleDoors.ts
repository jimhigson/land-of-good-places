import { Group, InstancedMesh, Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { GlassFade } from '../../../art/style/glassFade';
import { toonMaterial } from '../../../art/style/materials';
import { NOT_IN_SHADOW_MAP } from '../../../core/detail';
import { BUILDING_SLAB, PLAYER_MAX_SPEED, PLAYER_RADIUS, PLAYER_SPRINT_MULTIPLIER } from '../../../core/constants';
import { KID_HEIGHT } from '../../../art/models/kidHeight';
import type { Physics } from '../../../physics/Physics';
import { CART_BODY_LENGTH } from '../../coaster/cart';
import { CASTLE_WINDOWS, SURROUND_PROUD, WINDOW_HEAD_Y, WINDOW_SILL_Y, type WallOpening } from '../../coaster/castleWindows';
import type { CoasterRoute } from '../../coaster/route';
import { CASTLE_INNER_X, CASTLE_INNER_Z, CASTLE_OUTER_X, CASTLE_OUTER_Z, CASTLE_WALL_HEIGHT, TOWER_KEEPOUT_RADIUS } from '../cruiserWindow';
import { castleQuaternionAt, castleToWorld, worldToCastle } from '../layout';
import { showThing } from './props';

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
/** Never opened further than this, nor so far that a leaf touches a corner tower. */
const WIDEST = (168 * Math.PI) / 180;

/** Half a doorway's door: a hinge, and where the leaf is when shut, both in the root's frame. */
interface Leaf {
  readonly hinge: Vector3;
  readonly up: Vector3;
  /** How far it turns to stand wide open, radians, with its sign. */
  readonly wide: number;
  readonly shut: Matrix4;
  readonly stretch: Matrix4;
  /** What the engine follows: the leaf's own frame, with no stretch in it. */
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
 * They swing outwards, right back to the wall: clear of the cars and of
 * whoever is flying in. Scripted, not pushed by the engine: a leaf that blew
 * about on its hinge could be in a train's way.
 */
export class CastleDoors {
  readonly root = new Group();
  private readonly doorways: readonly Doorway[];
  private readonly leaves: InstancedMesh | null = null;
  private readonly glass: GlassFade;
  private readonly route: CoasterRoute;
  private readonly cars: () => readonly number[];

  /** `cars`: how far along `route` the middle of every car of every train is. */
  constructor(route: CoasterRoute, cars: () => readonly number[], physics: Physics) {
    this.route = route;
    this.cars = cars;
    this.root.name = 'castle-doors';
    this.glass = new GlassFade(this.root);
    castleToWorld(new Vector3(), this.root.position);
    castleQuaternionAt(new Vector3(), this.root.quaternion);
    this.root.updateMatrixWorld(true);
    if (CASTLE_WINDOWS.length === 0) {
      this.doorways = [];
      return;
    }
    const geometry = showThing('door');
    geometry.computeBoundingBox();
    const model = geometry.boundingBox!;
    this.doorways = CASTLE_WINDOWS.map((opening) => {
      const leaves = ([1, -1] as const).map((side) => this.hang(opening, side, model.min.x, model.max.y, model.max.z)); // flat-ok: the leaf model's own box, before it is hung
      return { opening, leaves, sweep: Math.hypot((opening.maxZ - opening.minZ) / 2 + 0.1, model.max.z * 2), open: 0, hers: false };
    });
    const all = this.doorways.flatMap(({ leaves }) => leaves);
    const mesh = new InstancedMesh(geometry, toonMaterial(0xffffff, { vertexColors: true, glow: 0.15 }), all.length);
    mesh.name = 'castle-doors:leaves';
    mesh.receiveShadow = true;
    mesh.userData[NOT_IN_SHADOW_MAP] = true;
    this.leaves = mesh;
    this.root.add(mesh, ...all.map(({ frame }) => frame));
    this.pose();
    // One ball round all of them however they stand, for three's own culling.
    mesh.computeBoundingSphere();
    mesh.boundingSphere!.radius += 4;
    // Solid just as drawn, shut or open or on the way.
    physics.ownedBy('castle doors', () => {
      all.forEach(({ frame, stretch }, instance) => {
        const size = new Vector3().subVectors(model.max, model.min).applyMatrix4(stretch);
        const middle = new Vector3().addVectors(model.max, model.min).multiplyScalar(0.5).applyMatrix4(stretch);
        physics.addMover(frame, [physics.R.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2).setTranslation(middle.x, middle.y, middle.z)], 'castle door', [{ object: mesh, instance }]);
      });
    });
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
    if (this.leaves) this.pose();
    try {
      return ask();
    } finally {
      this.doorways.forEach((doorway, i) => (doorway.open = was[i]!));
      if (this.leaves) this.pose();
    }
  }

  /** Once a frame, after the trains have moved. `her`: her feet. */
  update(dt: number, her: Vector3, pack: Flier | null): void {
    const cars = this.cars();
    let moved = false;
    for (const doorway of this.doorways) {
      const before = doorway.open;
      const forHer = this.forHer(doorway, her, pack);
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
  private forHer({ opening, sweep }: Doorway, her: Vector3, pack: Flier | null): boolean {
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
    const wide = reach.length() - GAP;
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
      wide: turn * Math.sign(new Vector3().crossVectors(up, along).dot(outwards)),
      shut: new Matrix4().makeBasis(along, up, front).setPosition(centre),
      stretch: new Matrix4().makeScale(wide / (-2 * modelHinge), tall / modelTop, 1),
      frame: new Object3D(),
    };
  }

  /** Stands every leaf where its doorway's `open` has it. */
  private pose(): void {
    let i = 0;
    for (const { leaves, open } of this.doorways) {
      const eased = open * open * (3 - 2 * open);
      for (const { hinge, up, wide, shut, stretch, frame } of leaves) {
        _matrix.makeRotationFromQuaternion(_turn.setFromAxisAngle(up, wide * eased));
        _matrix.setPosition(_p.copy(hinge).applyQuaternion(_turn).negate().add(hinge)).multiply(shut);
        _matrix.decompose(frame.position, frame.quaternion, frame.scale);
        frame.updateMatrixWorld(true);
        this.leaves!.setMatrixAt(i, _matrix.multiply(stretch));
        i += 1;
      }
    }
    this.leaves!.instanceMatrix.needsUpdate = true;
  }
}

/** Whether her feet, castle-local, are in the hall the doors shut off: over its floor, under its roof. */
export function inHall(feet: Vector3): boolean {
  return Math.abs(feet.x) <= CASTLE_INNER_X && Math.abs(feet.z) <= CASTLE_INNER_Z && feet.y > HALL_FROM_Y && feet.y < CASTLE_WALL_HEIGHT - BUILDING_SLAB;
}
/** Under the lowest she can stand in there, and over anywhere she can on the ground floor below: see the trench in `CastleShow.ts`. */
const HALL_FROM_Y = WINDOW_SILL_Y - 1.2;

const _her = new Vector3();
const _p = new Vector3();
const _turn = new Quaternion();
const _matrix = new Matrix4();
const _toRoot = new Matrix4();
