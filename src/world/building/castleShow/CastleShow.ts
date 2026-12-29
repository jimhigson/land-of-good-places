import { BoxGeometry, BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, Quaternion, Vector3, type Camera } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { KID_SKIN_TONES } from '../../../art/models/kid';
import { toonMaterial } from '../../../art/style/materials';
import { NOT_IN_SHADOW_MAP } from '../../../core/detail';
import { BUILDING_SLAB } from '../../../core/constants';
import { CART_ENVELOPE } from '../../coaster/cart';
import { CASTLE_WINDOWS, WINDOW_HEAD_Y, WINDOW_SILL_Y } from '../../coaster/castleWindows';
import type { CoasterRoute } from '../../coaster/route';
import { markBentOntoSphere } from '../../geo/warp';
import { CASTLE_INNER_X, CASTLE_INNER_Z, CASTLE_WALL_HEIGHT, WINDOW_HALF_WIDTH } from '../cruiserWindow';
import { ENTRANCE_MAX_X, ENTRANCE_MIN_X } from '../frontDoor';
import { castleQuaternionAt, castleToWorld, worldToCastle } from '../layout';
import { FLOOR_COLOURS, SHOW_CLOTHS, SHOW_COLOURS, SHOW_GLOWS } from './colours';
import { castlePass, type CastlePass } from './pass';
import { Knights, type KnightSpot } from './Knights';
import { painted, showPart, showThing } from './props';
import { RoomSight, type Opening } from './sight';

/** The raised floor's top, castle-local: just under the windows' sills. */
export const SHOW_FLOOR_Y = WINDOW_SILL_Y - 0.2;
const FLOOR_THICK = 0.25;
/** The two stages' top: high enough that a knight looks her in the eye. */
export const SHOW_STAGE_Y = SHOW_FLOOR_Y + 1.1;
/** From the track's middle line to the foot of either stage: clear of the window's stone surround. */
export const SHOW_STAGE_GAP = WINDOW_HALF_WIDTH + 0.35;
/** Nothing on show comes nearer the cars' own sweep than this, metres. */
export const SHOW_CLEARANCE = 0.9;
/** The nearest to the middle line anything taller than the track may stand. */
const KEEP_OFF = CART_ENVELOPE.halfWidth + SHOW_CLEARANCE;
const CARPET_HALF = 1.05;
const TILE = 1.5;
const PLINTH = 0.32;
/** How high a suit's hands are. */
const HANDS_Y = 1.12;

/** Things already in place, in the castle's own flat metres. */
type Placed = BufferGeometry[];

/**
 * **What is on show inside the castle, for whoever flies through it.**
 *
 * Jim, 28 December 2026: *"when the sky ride goes through the castle, the castle
 * interior from that perspective looks quite blank. Add suits of armour etc and
 * displays such as animated knights waving, on a raised floor. This will be
 * hidden almost all the time so only render it selectively"*.
 *
 * The floor and its two stages are laid along the route itself ({@link castlePass}),
 * and everything is bent onto the planet as the castle round it is.
 *
 * **Drawn only while it can be seen** ({@link RoomSight}, asked each frame of the
 * camera about to draw by {@link showFor}): otherwise its root is out of the
 * scene (`DrawnSpaces`), and nothing in it moves. It starts in the scene, so the
 * park's warm-up behind the opening screen readies its shaders and uploads its
 * shapes with everything else.
 */
export class CastleShow {
  readonly root = new Group();
  /** The castle has turned to glass, so she can be seen behind it (`buildingOccluder.ts`). */
  wallsAreGlass = false;
  private readonly sight: RoomSight | null;
  private knights: Knights | null = null;
  private elapsed = 0;

  constructor(route: CoasterRoute) {
    this.root.name = 'castle-show';
    const pass = castlePass(route);
    if (!pass) {
      this.sight = null;
      this.root.visible = false;
      return;
    }
    castleToWorld(ORIGIN, this.root.position);
    castleQuaternionAt(ORIGIN, this.root.quaternion);
    this.root.updateMatrixWorld(true);

    const placed: Placed = [];
    const alight: Placed = [];
    layFloor(pass, placed);
    standSuits(pass, placed);
    hangCeiling(pass, placed);
    dressWalls(placed, alight);
    standShow(pass, placed);
    const still = new Mesh(this.stood(placed), toonMaterial(0xffffff, { vertexColors: true, glow: GLOW }));
    still.name = 'castle-show:still';
    still.receiveShadow = true;
    const flames = new Mesh(this.stood(alight), toonMaterial(0xffffff, { vertexColors: true, glow: 1 }));
    flames.name = 'castle-show:flames';
    for (const mesh of [still, flames]) mesh.userData[NOT_IN_SHADOW_MAP] = true;
    this.root.add(still, flames);
    this.knights = new Knights(knightSpots(pass), GLOW, new Matrix4().copy(this.root.matrixWorld).invert());
    this.root.add(this.knights.group);

    this.sight = new RoomSight(openings(), corners(SHOW_FLOOR_Y - FLOOR_THICK, CASTLE_WALL_HEIGHT), isInside);
  }

  /** Puts it in the scene for this picture, or takes it out. Before the picture is drawn. */
  showFor(camera: Camera): void {
    if (!this.sight) return;
    const seen = !this.wallsAreGlass && this.sight.by(camera);
    // Posed for this very picture, so nobody is seen where they were left.
    if (seen) this.knights?.pose(this.elapsed, _p.setFromMatrixPosition(camera.matrixWorld));
    this.root.visible = seen;
  }

  update(elapsed: number): void {
    this.elapsed = elapsed;
  }

  /** Everything in `placed`, joined, bent as the castle is, in the root's own frame. */
  private stood(placed: Placed): BufferGeometry {
    const joined = mergeGeometries(placed);
    if (!joined) throw new Error('castleShow: its pieces do not join');
    const toRoot = new Matrix4().copy(this.root.matrixWorld).invert();
    const turn = new Quaternion();
    const back = this.root.quaternion.clone().invert();
    const position = joined.getAttribute('position');
    const normal = joined.getAttribute('normal');
    for (let i = 0; i < position.count; i += 1) {
      _p.fromBufferAttribute(position, i);
      castleQuaternionAt(_p, turn).premultiply(back);
      castleToWorld(_p, _p).applyMatrix4(toRoot);
      position.setXYZ(i, _p.x, _p.y, _p.z);
      _p.fromBufferAttribute(normal, i).applyQuaternion(turn);
      normal.setXYZ(i, _p.x, _p.y, _p.z);
    }
    joined.computeBoundingSphere();
    joined.computeBoundingBox();
    return markBentOntoSphere(joined);
  }
}

const ORIGIN = new Vector3();
const _p = new Vector3();

/** A little light of its own, as every room's walls have: the sun does not reach in here at night. */
const GLOW = 0.3;

/** The room, as its eight corners in the world. */
function corners(low: number, high: number): Vector3[] {
  const found: Vector3[] = [];
  for (const x of [-1, 1]) for (const y of [low, high]) for (const z of [-1, 1]) found.push(castleToWorld(new Vector3(x * CASTLE_INNER_X, y, z * CASTLE_INNER_Z), new Vector3()));
  return found;
}

const _inside = new Vector3();
function isInside(eye: Vector3): boolean {
  worldToCastle(eye, _inside);
  return Math.abs(_inside.x) <= CASTLE_INNER_X + 0.5 && Math.abs(_inside.z) <= CASTLE_INNER_Z + 0.5 && _inside.y >= 0 && _inside.y <= CASTLE_WALL_HEIGHT;
}

/** Every way to see in: the Skyride's windows, and the front door below. */
function openings(): Opening[] {
  const at = (x: number, y: number, z: number): Vector3 => castleToWorld(new Vector3(x, y, z), new Vector3());
  const found = CASTLE_WINDOWS.map(({ wall, minZ, maxZ }) => {
    const x = wall === 'east' ? CASTLE_INNER_X : -CASTLE_INNER_X;
    return { corners: [at(x, WINDOW_SILL_Y, minZ), at(x, WINDOW_HEAD_Y, minZ), at(x, WINDOW_HEAD_Y, maxZ), at(x, WINDOW_SILL_Y, maxZ)] };
  });
  const top = WINDOW_SILL_Y;
  found.push({ corners: [at(ENTRANCE_MIN_X, 0, CASTLE_INNER_Z), at(ENTRANCE_MIN_X, top, CASTLE_INNER_Z), at(ENTRANCE_MAX_X, top, CASTLE_INNER_Z), at(ENTRANCE_MAX_X, 0, CASTLE_INNER_Z)] });
  return found;
}

/** A thing from the kit, stood at a spot and turned to face `yaw` (0 is +Z). */
function stand(placed: Placed, geometry: BufferGeometry, x: number, y: number, z: number, yaw = 0): void {
  placed.push(geometry.applyMatrix4(_place.makeRotationY(yaw).setPosition(x, y, z)));
}
const _place = new Matrix4();

/** Four corners to a flat, painted tile, going round it as seen from its front. */
class Tiles {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly index: number[] = [];
  private readonly runs: BufferGeometry[] = [];

  add(a: Vector3, b: Vector3, c: Vector3, d: Vector3, colour: number): void {
    const n = new Vector3().crossVectors(new Vector3().subVectors(b, a), new Vector3().subVectors(c, a)).normalize();
    this.position.length = this.normal.length = this.index.length = 0;
    for (const p of [a, b, c, d]) {
      this.position.push(p.x, p.y, p.z);
      this.normal.push(n.x, n.y, n.z);
    }
    this.index.push(0, 1, 2, 0, 2, 3);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(this.normal), 3));
    geometry.setIndex([...this.index]);
    this.runs.push(painted(geometry, colour));
  }

  /** One flag on a string: a triangle under `a`..`b`, seen from both sides. */
  flag(a: Vector3, b: Vector3, drop: number, colour: number): void {
    const tip = new Vector3().addVectors(a, b).multiplyScalar(0.5);
    tip.y -= drop;
    this.add(a, b, tip, tip, colour);
    this.add(b, a, tip, tip, colour);
  }

  into(placed: Placed): void {
    placed.push(...this.runs);
  }
}

/**
 * The floor: tiled, wall to wall, with the red carpet under the track and a
 * stage up either side of it, each cut to the line the track takes.
 */
function layFloor(pass: CastlePass, placed: Placed): void {
  const tiles = new Tiles();
  const columns = Math.round((CASTLE_INNER_X * 2) / TILE);
  const xs = Array.from({ length: columns + 1 }, (_, i) => -CASTLE_INNER_X + (CASTLE_INNER_X * 2 * i) / columns);
  const at = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
  const back = -CASTLE_INNER_Z;
  const front = CASTLE_INNER_Z;
  for (let i = 0; i < columns; i += 1) {
    const x0 = xs[i]!;
    const x1 = xs[i + 1]!;
    const c0 = pass.zAt(x0);
    const c1 = pass.zAt(x1);
    /** A level strip of this column, from `a` to `b` off the middle line. */
    const strip = (y: number, a: number, b: number, colour: number): void =>
      tiles.add(at(x0, y, c0 + a), at(x0, y, c0 + b), at(x1, y, c1 + b), at(x1, y, c1 + a), colour);
    strip(SHOW_FLOOR_Y, -SHOW_STAGE_GAP, -CARPET_HALF - 0.12, FLOOR_COLOURS.step);
    strip(SHOW_FLOOR_Y, -CARPET_HALF - 0.12, -CARPET_HALF, FLOOR_COLOURS.carpetEdge);
    strip(SHOW_FLOOR_Y, -CARPET_HALF, CARPET_HALF, FLOOR_COLOURS.carpet);
    strip(SHOW_FLOOR_Y, CARPET_HALF, CARPET_HALF + 0.12, FLOOR_COLOURS.carpetEdge);
    strip(SHOW_FLOOR_Y, CARPET_HALF + 0.12, SHOW_STAGE_GAP, FLOOR_COLOURS.step);
    // Its underside, over the hall behind the front door.
    tiles.add(at(x0, SHOW_FLOOR_Y - FLOOR_THICK, back), at(x1, SHOW_FLOOR_Y - FLOOR_THICK, back), at(x1, SHOW_FLOOR_Y - FLOOR_THICK, front), at(x0, SHOW_FLOOR_Y - FLOOR_THICK, front), FLOOR_COLOURS.under);
    for (const side of [-1, 1] as const) {
      const edge0 = c0 + side * SHOW_STAGE_GAP;
      const edge1 = c1 + side * SHOW_STAGE_GAP;
      // The stage's front: a step of stone and a gold line along its top.
      const face = (low: number, high: number, colour: number): void => {
        const corners = [at(x0, low, edge0), at(x1, low, edge1), at(x1, high, edge1), at(x0, high, edge0)] as const;
        if (side < 0) tiles.add(...corners, colour);
        else tiles.add(corners[1], corners[0], corners[3], corners[2], colour);
      };
      face(SHOW_FLOOR_Y, SHOW_STAGE_Y - 0.16, FLOOR_COLOURS.step);
      face(SHOW_STAGE_Y - 0.16, SHOW_STAGE_Y, FLOOR_COLOURS.edge);
      // Its top, in squares as near the same size as the room allows.
      const wall = side < 0 ? back : front;
      const rows = Math.max(1, Math.round(Math.abs(wall - pass.zAt(0) - side * SHOW_STAGE_GAP) / TILE));
      for (let r = 0; r < rows; r += 1) {
        const z = (edge: number, k: number): number => edge + ((wall - edge) * k) / rows;
        const [near, far] = side < 0 ? [r + 1, r] : [r, r + 1];
        tiles.add(at(x0, SHOW_STAGE_Y, z(edge0, near)), at(x0, SHOW_STAGE_Y, z(edge0, far)), at(x1, SHOW_STAGE_Y, z(edge1, far)), at(x1, SHOW_STAGE_Y, z(edge1, near)), (i + r) % 2 === 0 ? FLOOR_COLOURS.light : FLOOR_COLOURS.dark);
      }
    }
  }
  tiles.into(placed);
}

/** How far off the middle line the front row stands: a plinth's half and its halberd clear of {@link KEEP_OFF}. */
const FRONT_ROW = Math.max(SHOW_STAGE_GAP + 0.72, KEEP_OFF + 0.95);

/** Facing the track from `side` of it, turned a little to meet whoever is coming. */
function facing(pass: CastlePass, side: 1 | -1): number {
  const meet = 0.45;
  return side < 0 ? -pass.along * meet : Math.PI + pass.along * meet;
}

/** Suits of armour up on plinths, down both sides. */
function standSuits(pass: CastlePass, placed: Placed): void {
  const spots: readonly (readonly [x: number, side: 1 | -1, holds: 'halberd' | 'sword'])[] = [
    [-8.2, -1, 'halberd'],
    [-7, 1, 'sword'],
    [-2.6, -1, 'sword'],
    [-1.4, 1, 'halberd'],
    [3, -1, 'halberd'],
    [4.2, 1, 'sword'],
  ];
  spots.forEach(([ahead, side, holds], i) => {
    const x = ahead * pass.along;
    const z = pass.zAt(x) + side * FRONT_ROW;
    const yaw = facing(pass, side);
    stand(placed, showThing('plinth'), x, SHOW_STAGE_Y, z, yaw);
    const top = SHOW_STAGE_Y + PLINTH;
    stand(placed, showThing('suit', SHOW_CLOTHS[i % SHOW_CLOTHS.length]), x, top, z, yaw);
    // In both its hands, leaning out so its face is seen.
    const lean = holds === 'halberd' ? -0.24 : 0;
    stand(placed, showThing(holds).translate(0, -HANDS_Y, 0).rotateZ(lean).translate(0, HANDS_Y + (lean ? 0.03 : 0), 0.42), x, top, z, yaw);
  });
}

/** Where the beams cross, along the way she goes: clear of the plumes under them. */
const BEAMS = [-9.6, -6.2, -3.4, -0.6, 2.2, 5.8, 9.6] as const;
const BEAM_LOW = CASTLE_WALL_HEIGHT - BUILDING_SLAB - 0.3;
/** Off the middle line to a banner's own middle. */
const BANNER_OFF = 3.35;

/** Beams under the roof, a banner either side of the track on each, and strings of flags between: all above the windows' heads where they cross the track. */
function hangCeiling(pass: CastlePass, placed: Placed): void {
  BEAMS.forEach((ahead, i) => {
    const x = ahead * pass.along;
    placed.push(painted(plain(new BoxGeometry(0.34, 0.3, CASTLE_INNER_Z * 2, 1, 1, 8)).translate(x, BEAM_LOW + 0.15, 0), SHOW_COLOURS.wood));
    for (const side of [-1, 1] as const) {
      stand(placed, showThing('banner', SHOW_CLOTHS[(i * 2 + (side > 0 ? 3 : 0)) % SHOW_CLOTHS.length]), x, BEAM_LOW - 0.03, pass.zAt(x) + side * BANNER_OFF, (-pass.along * Math.PI) / 2);
    }
  });
  const flags = new Tiles();
  for (const ahead of [-7.9, -2, 4, 7.7]) {
    const x = ahead * pass.along;
    const count = 13;
    const half = 3.4;
    const line = (k: number): Vector3 => {
      const u = (k / count) * 2 - 1;
      return new Vector3(x, WINDOW_HEAD_Y + FLAG + 0.12 + 0.3 * u * u, pass.zAt(x) + u * half);
    };
    for (let k = 0; k < count; k += 1) flags.flag(line(k), line(k + 1), FLAG, SHOW_CLOTHS[k % SHOW_CLOTHS.length]!);
  }
  flags.into(placed);
}
const FLAG = 0.34;

/** `geometry` with no picture on it, to join the kit's. */
function plain(geometry: BufferGeometry): BufferGeometry {
  geometry.deleteAttribute('uv');
  return geometry;
}

/** Shields, swords and torches round the walls. */
function dressWalls(placed: Placed, alight: Placed): void {
  const hang = (name: string, x: number, y: number, z: number, yaw: number, cloth?: number): void => {
    stand(placed, showPart(name, (colour) => !SHOW_GLOWS.has(colour), cloth), x, y, z, yaw);
    if (name === 'torch') stand(alight, showPart(name, (colour) => SHOW_GLOWS.has(colour)), x, y, z, yaw);
  };
  let n = 0;
  const cloth = (): number => SHOW_CLOTHS[n++ % SHOW_CLOTHS.length]!;
  for (const [z, yaw] of [
    [-CASTLE_INNER_Z, 0],
    [CASTLE_INNER_Z, Math.PI],
  ] as const) {
    for (const x of [-7.6, -2.5, 2.6, 7.7]) hang('torch', x, 6.5, z, yaw);
    for (const x of [-5, 5.2]) {
      hang('crossed', x, 6.9, z, yaw);
      hang('shield', x, 6.9, z + (yaw ? -0.09 : 0.09), yaw, cloth());
    }
    hang('shield', 0, 6.9, z, yaw, cloth());
  }
  // Either side of the windows she comes in and goes out by.
  for (const { wall, minZ, maxZ } of CASTLE_WINDOWS) {
    const out = wall === 'east' ? 1 : -1;
    const x = out * CASTLE_INNER_X;
    const yaw = (-out * Math.PI) / 2;
    for (const [edge, side] of [
      [minZ, -1],
      [maxZ, 1],
    ] as const) {
      hang('torch', x, 6.5, edge + side * 1.05, yaw);
      hang('crossed', x, 6.9, edge + side * 2.6, yaw);
      hang('shield', x - out * 0.09, 6.9, edge + side * 2.6, yaw, cloth());
    }
  }
}

/** Behind the front rows: the throne and who is on it, the treasure, racks of swords and a horse. */
function standShow(pass: CastlePass, placed: Placed): void {
  const on = (name: string, ahead: number, off: number, up = 0, turn = 0, cloth?: number): void => {
    const x = ahead * pass.along;
    const side = off < 0 ? -1 : 1;
    stand(placed, showThing(name, cloth), x, SHOW_STAGE_Y + up, pass.zAt(x) + off, facing(pass, side) + turn);
  };
  const royal = SHOW_COLOURS.ruby;
  on('dais', -1.4, 6.6, 0, 0, royal);
  on('throne', -1.4, 6.9, DAIS, 0, royal);
  on('mouse', -1.4, 6.8, DAIS + SEAT);
  on('chest', 2.2, 5.9, 0, 0.2);
  on('chest', 5.8, 5.5, 0, -0.2);
  on('horse', -5.8, -5.2, 0, 0.6);
  on('chest', 3.4, -5.3);
  for (const x of [-7.8, 7.8]) {
    stand(placed, showThing('rack'), x, SHOW_STAGE_Y, CASTLE_INNER_Z - 0.4, Math.PI);
    stand(placed, showThing('rack'), x, SHOW_STAGE_Y, -CASTLE_INNER_Z + 0.4, 0);
  }
}
/** The throne's step, and its cushion above that. */
const DAIS = 0.44;
const SEAT = 0.62;

/** The knights, between the suits. */
function knightSpots(pass: CastlePass): KnightSpot[] {
  const spots: readonly (readonly [x: number, side: 1 | -1])[] = [
    [-5.4, -1],
    [-4.2, 1],
    [0.2, -1],
    [1.4, 1],
    [7.4, -1],
    [8.4, 1],
  ];
  return spots.map(([ahead, side], i) => {
    const x = ahead * pass.along;
    return {
      x,
      y: SHOW_STAGE_Y,
      z: pass.zAt(x) + side * FRONT_ROW,
      yaw: facing(pass, side),
      cloth: SHOW_CLOTHS[(i + 1) % SHOW_CLOTHS.length]!,
      skin: KID_SKIN_TONES[(i * 2) % KID_SKIN_TONES.length]!.colour,
    };
  });
}
