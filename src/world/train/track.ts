import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { PALETTE } from '../../core/palette';
import { Rng } from '../../core/mathUtils';
import { ballastTexture, woodTexture } from '../../core/textures';
import { ART } from '../../art/style/artPalette';
import { markShared, toonMaterial } from '../../art/style/materials';
import { base64ToArrayBuffer, readGlbParts } from '../../art/style/glb';
import { RAILWAY_TRACK_GLB_BASE64 } from '../../art/assets/railwayTrackGlb';
import { rideFrame } from '../rail/sweptRail';
import { liftFromGround } from '../terrain';
import type { TrainRoute } from './route';
import {
  BALLAST_HALF_WIDTH,
  BALLAST_SHOULDER,
  BALLAST_TOE_SINK,
  RAIL_HEIGHT,
  RAILWAY_TRACK_PARTS,
  SLEEPER_LENGTH,
  SLEEPER_SPACING,
  SLEEPER_THICKNESS,
  SLEEPER_TOP,
  SLEEPER_WIDTH,
  TRACK_GAUGE,
  type RailwayTrackPart,
} from './trackDimensions';

// The owners are `trackDimensions.ts`; re-exported so every importer of the
// track keeps one obvious home for them.
export { BALLAST_HALF_WIDTH, RAIL_HEIGHT, TRACK_GAUGE } from './trackDimensions';

/**
 * The park railway's track: two rails on wooden sleepers, bedded in a raised
 * bed of grey stones.
 *
 * Jim, 17 Dec 2026: *"the train tracks don't actually look much like train
 * tracks - they need two metal rails, with wooden sleepers, sitting on a raised
 * bed made from grey stones"*, and *"use our new modelling software pls to make
 * assets here"*. So the pieces are modelled in Sculta
 * (`art/sculta/railway_track.sculta`, built by `scripts/build-railway-track.mts`)
 * and this only lays them along the loop:
 *
 * - **the bed** — a one-metre section with sloped sides, bent along the curve
 *   one bay after another into one mesh, which is also its solid;
 * - **the rails** — the rail's head and foot, bent the same way, both rails in
 *   one mesh: the running head polished steel, the rest iron;
 * - **the sleepers** — one `InstancedMesh`, one per bay;
 * - **the stones** — two shapes, scattered over the bed as two `InstancedMesh`es.
 *
 * Five draw calls for the whole loop, never a mesh per stone.
 *
 * **Everything is laid in the frame a carriage rides in** — the ground on the
 * centre line, the planet's up there, and the heading (`rideFrame`, exactly as
 * `ParkTrain.placeCars` stands each car) — so the rail heads are where the
 * wheels are drawn, on every hill and out at the boundary where the ground
 * leans. Only the bed's sloped sides reach for the ground under them, so they
 * meet it even where the ground falls away across the track.
 */

/** How many metres of the bed one tile of {@link ballastTexture} covers. */
const BALLAST_TILE = 0.9;

/** Stones per bay (between one sleeper and the next), over the bed's top and sides. */
const STONES_PER_BAY = 5;

export interface Track {
  readonly group: Group;
  /** The stone bed — the track's one walkable solid, built from this drawing (`ParkTrain`). */
  readonly bed: Mesh;
  dispose(): void;
}

/** The Sculta pieces, each baked into its own frame once and shared by every park. */
let pieces: Map<RailwayTrackPart, BufferGeometry> | null = null;
function piece(name: RailwayTrackPart): BufferGeometry {
  if (!pieces) {
    const parts = readGlbParts(base64ToArrayBuffer(RAILWAY_TRACK_GLB_BASE64));
    pieces = new Map();
    for (const partName of RAILWAY_TRACK_PARTS) {
      const part = parts.get(partName);
      if (!part) {
        throw new Error(
          `track: the railway track asset has no part named '${partName}'. Re-run ` +
            'scripts/build-railway-track.mts, which refuses to pack a model missing one.',
        );
      }
      const geometry = part.geometry.clone();
      geometry.applyMatrix4(new Matrix4().compose(part.position, part.quaternion, part.scale));
      pieces.set(partName, markShared(geometry));
    }
  }
  const geometry = pieces.get(name);
  if (!geometry) throw new Error(`track: no piece '${name}'.`);
  return geometry;
}

/**
 * Where along the loop the track's frame is: its ground point and its turn.
 * The bay boundaries are asked for again and again (every vertex at one end of
 * a bay), so those are kept; anything between is worked out when asked.
 */
class LoopFrames {
  readonly bays: number;
  readonly bay: number;
  private readonly route: TrainRoute;
  private readonly points: Vector3[] = [];
  private readonly turns: Quaternion[] = [];
  private readonly tangent = new Vector3();
  private readonly point = new Vector3();
  private readonly turn = new Quaternion();

  constructor(route: TrainRoute, bays: number) {
    this.route = route;
    this.bays = bays;
    this.bay = route.length / bays;
    for (let i = 0; i <= bays; i += 1) {
      this.compute(i * this.bay);
      this.points.push(this.point.clone());
      this.turns.push(this.turn.clone());
    }
  }

  /** The frame `along` (0..1) of the way through bay `i`. Valid until the next call. */
  at(i: number, along: number): { readonly point: Vector3; readonly turn: Quaternion } {
    if (along <= 1e-6) return { point: this.points[i] as Vector3, turn: this.turns[i] as Quaternion };
    if (along >= 1 - 1e-6) return { point: this.points[i + 1] as Vector3, turn: this.turns[i + 1] as Quaternion };
    this.compute((i + along) * this.bay);
    return { point: this.point, turn: this.turn };
  }

  private compute(distance: number): void {
    this.route.pointAt(distance, this.point);
    this.route.tangentAt(distance, this.tangent);
    rideFrame(this.point, Math.atan2(this.tangent.x, this.tangent.z), 0, this.turn);
  }
}

const _local = new Vector3();
const _column = new Vector3();

/** `(across, up)` in the track's frame, as a world point. */
function inFrame(frame: { readonly point: Vector3; readonly turn: Quaternion }, across: number, up: number, out: Vector3): Vector3 {
  return out.copy(_local.set(across, up, 0).applyQuaternion(frame.turn)).add(frame.point);
}

/** `depth` metres along the up under the ground in the column `across` of the frame's centre — a toe of the bed. */
function onGround(frame: { readonly point: Vector3; readonly turn: Quaternion }, across: number, depth: number, out: Vector3): Vector3 {
  inFrame(frame, across, 0, _column);
  return liftFromGround(_column.x, _column.z, -depth, out);
}

/**
 * The bed's top across the track, read off its piece rather than restated:
 * `(across, up)` at each corner of its section, left to right, toes left out.
 */
let bedCorners: [number, number][] | null = null;
function bedTop(): readonly [number, number][] {
  if (!bedCorners) {
    const position = piece('ballast').getAttribute('position');
    const corners = new Map<string, [number, number]>();
    for (let k = 0; k < position.count; k += 1) {
      const up = position.getY(k); // flat-ok: the bed's own section, in its own frame
      if (position.getZ(k) > 1e-6 || up <= 0) continue;
      corners.set(position.getX(k).toFixed(4), [position.getX(k), up]);
    }
    bedCorners = [...corners.values()].sort((a, b) => a[0] - b[0]);
  }
  return bedCorners;
}

const _top = new Vector3();
const _toe = new Vector3();

/** The point on the bed's surface `across` the centre line, in this frame — on its top, or down its side. */
function onBed(frame: { readonly point: Vector3; readonly turn: Quaternion }, across: number, out: Vector3): Vector3 {
  const corners = bedTop();
  const edge = across < 0 ? corners[0] : corners[corners.length - 1];
  if (!edge) return inFrame(frame, across, 0, out);
  if (Math.abs(across) >= Math.abs(edge[0])) {
    // Down the side: from the top's edge to the toe on the ground.
    const f = (Math.abs(across) - Math.abs(edge[0])) / (BALLAST_HALF_WIDTH - Math.abs(edge[0]));
    inFrame(frame, edge[0], edge[1], _top);
    onGround(frame, Math.sign(across) * BALLAST_HALF_WIDTH, BALLAST_TOE_SINK, _toe);
    return out.lerpVectors(_top, _toe, f);
  }
  for (let j = 0; j + 1 < corners.length; j += 1) {
    const [x0, y0] = corners[j] as [number, number];
    const [x1, y1] = corners[j + 1] as [number, number];
    if (across >= x0 && across <= x1) return inFrame(frame, across, y0 + ((y1 - y0) * (across - x0)) / (x1 - x0 || 1), out);
  }
  return inFrame(frame, across, edge[1], out);
}

interface Bent {
  readonly positions: number[];
  readonly normals: number[];
  readonly colours: number[];
  readonly uvs: number[];
}

/**
 * A bent piece (a section run one unit along +Z) laid down every bay of the
 * loop, `across` the centre line and `up` off the ground, into `out`.
 *
 * Its two end caps are left out: bay after bay, one bay's end is the next
 * one's start at the same frame, so the piece runs on round the whole loop as
 * one closed surface. With `toesOnGround`, a vertex at or under the piece's own
 * ground (the bed's toes) goes that far under the ground in its own column
 * rather than in the track's frame.
 */
function bendAlong(
  frames: LoopFrames,
  geometry: BufferGeometry,
  across: number,
  up: number,
  colour: Color,
  toesOnGround: boolean,
  out: Bent,
): void {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const index = geometry.getIndex();
  const corner = (t: number): number => (index ? index.getX(t) : t);
  const count = index ? index.count : position.count;

  const kept: number[] = [];
  for (let t = 0; t < count; t += 3) {
    const ends = [corner(t), corner(t + 1), corner(t + 2)].map((k) => position.getZ(k));
    if (ends.every((z) => z < 1e-6) || ends.every((z) => z > 1 - 1e-6)) continue;
    kept.push(corner(t), corner(t + 1), corner(t + 2));
  }

  const world = new Vector3();
  const turned = new Vector3();
  for (let i = 0; i < frames.bays; i += 1) {
    for (const k of kept) {
      const x = position.getX(k);
      const y = position.getY(k); // flat-ok: a piece's own section in its own frame, laid on the planet by `frames`
      const z = position.getZ(k);
      const frame = frames.at(i, z);
      if (toesOnGround && y <= 0) onGround(frame, across + x, -y, world);
      else inFrame(frame, across + x, up + y, world);
      out.positions.push(world.x, world.y, world.z);
      turned.fromBufferAttribute(normal, k).applyQuaternion(frame.turn);
      out.normals.push(turned.x, turned.y, turned.z);
      out.colours.push(colour.r, colour.g, colour.b);
      out.uvs.push((across + x) / BALLAST_TILE, ((i + z) * frames.bay) / BALLAST_TILE);
    }
  }
}

function geometryOf(bent: Bent, withColours: boolean, withUvs: boolean): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(bent.positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(bent.normals), 3));
  if (withColours) geometry.setAttribute('color', new BufferAttribute(new Float32Array(bent.colours), 3));
  if (withUvs) geometry.setAttribute('uv', new BufferAttribute(new Float32Array(bent.uvs), 2));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

const emptyBent = (): Bent => ({ positions: [], normals: [], colours: [], uvs: [] });

/**
 * The sleeper with UVs for the wood: Sculta writes none, so they are projected
 * off the box it is, the grain running along its length and one plank across.
 */
let sleeperGeometry: BufferGeometry | null = null;
function sleeperWithGrain(): BufferGeometry {
  if (sleeperGeometry) return sleeperGeometry;
  const geometry = piece('sleeper').clone();
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const uv = new Float32Array(position.count * 2);
  for (let k = 0; k < position.count; k += 1) {
    // Along the sleeper, across it, and down it, each 0..1.
    const length = position.getX(k) / SLEEPER_LENGTH + 0.5;
    const width = position.getZ(k) / SLEEPER_WIDTH + 0.5;
    const depth = -position.getY(k) / SLEEPER_THICKNESS; // flat-ok: the sleeper's own frame, for its UVs
    const nx = Math.abs(normal.getX(k));
    const nz = Math.abs(normal.getZ(k));
    // One plank of `woodTexture`'s five across the sleeper, its grain along it.
    if (nx > 0.7) {
      uv[k * 2] = width * 0.2;
      uv[k * 2 + 1] = depth * 0.2;
    } else {
      uv[k * 2] = (nz > 0.7 ? depth : width) * 0.2;
      uv[k * 2 + 1] = length;
    }
  }
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  sleeperGeometry = markShared(geometry);
  return sleeperGeometry;
}

export function buildTrack(route: TrainRoute): Track {
  const group = new Group();
  group.name = 'train-track';
  const disposables: { dispose(): void }[] = [];

  const bays = Math.max(8, Math.round(route.length / SLEEPER_SPACING));
  const frames = new LoopFrames(route, bays);
  const white = new Color(0xffffff);

  // --- the bed ---------------------------------------------------------------
  const bedBent = emptyBent();
  bendAlong(frames, piece('ballast'), 0, 0, white, true, bedBent);
  const bedGeometry = geometryOf(bedBent, false, true);
  // Its sides are laid on the ground and its top in the track's frame, so its
  // faces are not the piece's own any more: each is shaded flat as it now lies.
  bedGeometry.computeVertexNormals();
  const bedMaterial = new MeshStandardMaterial({ map: ballastTexture(), color: 0xffffff, roughness: 1, metalness: 0 });
  const bed = new Mesh(bedGeometry, bedMaterial);
  bed.name = 'track-ballast';
  bed.receiveShadow = true;
  group.add(bed);
  disposables.push(bedGeometry, bedMaterial);

  // --- the rails ---------------------------------------------------------------
  const railBent = emptyBent();
  const steel = new Color(ART.castleSteel);
  const iron = new Color(ART.castleIron);
  for (const side of [-1, 1] as const) {
    bendAlong(frames, piece('rail_head'), (side * TRACK_GAUGE) / 2, RAIL_HEIGHT, steel, false, railBent);
    bendAlong(frames, piece('rail_foot'), (side * TRACK_GAUGE) / 2, RAIL_HEIGHT, iron, false, railBent);
  }
  const railGeometry = geometryOf(railBent, true, false);
  const railMaterial = toonMaterial(0xffffff, { vertexColors: true });
  const rails = new Mesh(railGeometry, railMaterial);
  rails.name = 'track-rails';
  rails.castShadow = true;
  rails.receiveShadow = true;
  group.add(rails);
  disposables.push(railGeometry, railMaterial);

  // --- the sleepers ------------------------------------------------------------
  const sleeperMaterial = toonMaterial(0xffffff, { map: woodTexture(1, 1) });
  const sleepers = new InstancedMesh(sleeperWithGrain(), sleeperMaterial, bays);
  sleepers.name = 'track-sleepers';
  // Hundreds of sleepers casting shadows would make the cheapest thing on the
  // track the most expensive. The rails cast; these receive.
  sleepers.castShadow = false;
  sleepers.receiveShadow = true;

  const matrix = new Matrix4();
  const position = new Vector3();
  const one = new Vector3(1, 1, 1);
  const colour = new Color();
  const rng = new Rng(0x51ee7e);
  for (let i = 0; i < bays; i += 1) {
    const frame = frames.at(i, 0.5);
    inFrame(frame, 0, SLEEPER_TOP, position);
    sleepers.setMatrixAt(i, matrix.compose(position, frame.turn, one));
    // Creosote never weathers evenly.
    const shade = 0.82 + rng.unit() * 0.3;
    sleepers.setColorAt(i, colour.setRGB(shade, shade * 0.96, shade * 0.92));
  }
  sleepers.instanceMatrix.needsUpdate = true;
  if (sleepers.instanceColor) sleepers.instanceColor.needsUpdate = true;
  sleepers.computeBoundingSphere();
  group.add(sleepers);
  disposables.push(sleeperMaterial);

  // --- the stones --------------------------------------------------------------
  const stones = scatterStones(frames, new Rng(0xba11a5));
  const stoneMaterial = toonMaterial(0xffffff);
  for (const [name, placed] of stones) {
    const mesh = new InstancedMesh(piece(name), stoneMaterial, placed.length);
    mesh.name = `track-stones-${name.slice('stone_'.length)}`;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    placed.forEach((stone, k) => {
      mesh.setMatrixAt(k, stone.matrix);
      mesh.setColorAt(k, stone.colour);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  disposables.push(stoneMaterial);

  return {
    group,
    bed,
    dispose(): void {
      for (const item of disposables) item.dispose();
    },
  };
}

/** The stones' tones: the park's one grey and its steps, the middle ones most. */
const STONE_TONES = [PALETTE.stoneGreyLight, PALETTE.stoneGrey, PALETTE.stoneGreyMid, PALETTE.stoneGreyMid, PALETTE.stoneGreyDeep];

/** A stone's half-height in its piece, for how far it is bedded in. */
const STONE_HALF = 0.03;

/**
 * Stones over the bed: some heaped on its sides, some on its top beyond the
 * sleepers' ends, a few between the sleepers — never under a sleeper or a rail,
 * where one would poke through.
 */
function scatterStones(frames: LoopFrames, rng: Rng): Map<'stone_a' | 'stone_b', { matrix: Matrix4; colour: Color }[]> {
  const out = new Map<'stone_a' | 'stone_b', { matrix: Matrix4; colour: Color }[]>([
    ['stone_a', []],
    ['stone_b', []],
  ]);
  const at = new Vector3();
  const up = new Vector3();
  const spin = new Quaternion();
  const axis = new Vector3();
  const size = new Vector3();
  // The sleeper fills this much of the bay either side of its middle, a stone's
  // width more so nothing pokes through it.
  const sleeperHalf = (SLEEPER_WIDTH / 2 + 0.07) / frames.bay;
  const railFrom = TRACK_GAUGE / 2 - 0.1;
  const railTo = TRACK_GAUGE / 2 + 0.1;

  for (let i = 0; i < frames.bays; i += 1) {
    for (let n = 0; n < STONES_PER_BAY; n += 1) {
      const side = rng.chance(0.5) ? 1 : -1;
      const roll = rng.unit();
      let across: number;
      let along = rng.unit();
      if (roll < 0.55) {
        // On the bed's sloped side.
        across = side * rng.range(BALLAST_SHOULDER, BALLAST_HALF_WIDTH - 0.07);
      } else if (roll < 0.85) {
        // On its shoulder, past the sleepers' ends.
        across = side * rng.range(SLEEPER_LENGTH / 2 + 0.05, BALLAST_SHOULDER);
      } else {
        // Between two sleepers, clear of the rails.
        across = rng.chance(0.5) ? rng.range(-railFrom, railFrom) : side * rng.range(railTo, SLEEPER_LENGTH / 2 - 0.04);
        along = 0.5 + sleeperHalf + rng.unit() * (1 - 2 * sleeperHalf);
        if (along >= 1) along -= 1;
      }

      const frame = frames.at(i, along);
      up.set(0, 1, 0).applyQuaternion(frame.turn); // flat-ok: the frame's own up, turned onto the planet
      onBed(frame, across, at);
      const scale = rng.range(0.9, 1.7);
      size.set(scale * rng.range(0.85, 1.15), scale * rng.range(0.8, 1.1), scale * rng.range(0.85, 1.15));
      // Bedded about half in: the stones sit in the bed, not on it.
      at.addScaledVector(up, STONE_HALF * size.y * 0.15);
      axis.set(rng.range(-1, 1), rng.range(-0.3, 0.3), rng.range(-1, 1)).normalize();
      spin.setFromAxisAngle(axis, rng.range(0, 0.6)).premultiply(frame.turn);
      spin.multiply(new Quaternion().setFromAxisAngle(_yAxis, rng.range(0, Math.PI * 2)));
      const shade = rng.range(0.94, 1.06);
      const colour = new Color(rng.pick(STONE_TONES)).multiplyScalar(shade);
      const list = out.get(rng.chance(0.5) ? 'stone_a' : 'stone_b');
      list?.push({ matrix: new Matrix4().compose(at, spin, size), colour });
    }
  }
  return out;
}

// flat-ok: a stone's own spin axis, in its own frame, before the track's frame turns it
const _yAxis = new Vector3(0, 1, 0);
