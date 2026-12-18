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
  Triangle,
  Vector3,
} from 'three';
import { COPLANAR_SEAM_BAND } from '../../core/constants';
import { PALETTE } from '../../core/palette';
import { Rng } from '../../core/mathUtils';
import { ballastTexture, woodTexture } from '../../core/textures';
import { ART } from '../../art/style/artPalette';
import { markShared, toonMaterial } from '../../art/style/materials';
import { base64ToArrayBuffer, readGlbParts } from '../../art/style/glb';
import { RAILWAY_TRACK_GLB_BASE64 } from '../../art/assets/railwayTrackGlb';
import { DEFAULT_TILE_SIZE_M } from '../../core/tiledInstances';
import { rideFrame } from '../rail/sweptRail';
import { markBentOntoSphere } from '../geo/warp';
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
 * - **the sleepers** — an `InstancedMesh`, one per bay;
 * - **the stones** — one shape, turned, squashed and tinted, scattered over
 *   the bed as an `InstancedMesh`.
 *
 * **One of each per section of track** ({@link SECTION_LENGTH}), never a mesh
 * per stone: four draw calls a section. One of each for the whole loop had a
 * bound the size of the park, so the whole loop was drawn whenever she could
 * see any of it — 191,130 triangles a frame off the screen from the Rail Race
 * (`check:cull-audit`). Cut into sections, the camera skips the ones it cannot
 * see.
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

/**
 * About how long one section of track is: the ground tile the park's scattered
 * instances are cut into (`tiledInstances.ts`), so a section is culled as a
 * bush tile is.
 */
const SECTION_LENGTH = DEFAULT_TILE_SIZE_M;

export interface Track {
  readonly group: Group;
  /** The stone bed, a mesh a section — the track's one walkable solid, built from these drawings (`ParkTrain`). */
  readonly beds: readonly Mesh[];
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
      // The kit ships without normals (`build-railway-track.mts`): worked out
      // here, smooth where Sculta shared a corner (the rail's rounded head),
      // flat where it did not.
      geometry.computeVertexNormals();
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
 * A bent piece (a section run one unit along +Z) laid down every bay from
 * `from` up to `to`, `across` the centre line and `up` off the ground, into
 * `out`.
 *
 * Its two end caps are left out: bay after bay, one bay's end is the next
 * one's start at the same frame, so the piece runs on round the whole loop as
 * one closed surface. With `toesOnGround`, a vertex at or under the piece's own
 * ground (the bed's toes) goes that far under the ground in its own column
 * rather than in the track's frame.
 */
function bendAlong(
  frames: LoopFrames,
  from: number,
  to: number,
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
  for (let i = from; i < to; i += 1) {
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
  const sections = Math.max(1, Math.round(route.length / SECTION_LENGTH));
  const white = new Color(0xffffff);
  const steel = new Color(ART.castleSteel);
  const iron = new Color(ART.castleIron);

  // One material of each, shared by every section.
  const bedMaterial = new MeshStandardMaterial({ map: ballastTexture(), color: 0xffffff, roughness: 1, metalness: 0 });
  const railMaterial = toonMaterial(0xffffff, { vertexColors: true });
  const sleeperMaterial = toonMaterial(0xffffff, { map: woodTexture(1, 1) });
  const stoneMaterial = toonMaterial(0xffffff);
  disposables.push(bedMaterial, railMaterial, sleeperMaterial, stoneMaterial);

  const sleeperRng = new Rng(0x51ee7e);
  // The stone piece, measured in its own frame: its half-height and its faces.
  const stonePiece = piece('stone');
  stonePiece.computeBoundingBox();
  const stoneHalf = stonePiece.boundingBox!.max.y; // flat-ok: the piece's own box, in its own frame before any stone is placed
  const stones = scatterStones(frames, new Rng(0xba11a5), stoneHalf, facesOf(stonePiece), bedTrianglesByBay(frames, piece('ballast'), white));
  const beds: Mesh[] = [];
  const matrix = new Matrix4();
  const position = new Vector3();
  const one = new Vector3(1, 1, 1);
  const colour = new Color();

  for (let s = 0; s < sections; s += 1) {
    const from = Math.floor((s * bays) / sections);
    const to = Math.floor(((s + 1) * bays) / sections);
    const section = new Group();
    section.name = `track-section-${s}`;
    group.add(section);

    // --- the bed -------------------------------------------------------------
    const bedBent = emptyBent();
    bendAlong(frames, from, to, piece('ballast'), 0, 0, white, true, bedBent);
    const bedGeometry = geometryOf(bedBent, false, true);
    // Its sides are laid on the ground and its top in the track's frame, so its
    // faces are not the piece's own any more: each is shaded flat as it now lies.
    bedGeometry.computeVertexNormals();
    // **Bent onto the planet**, as the castle is: its collider is this drawing,
    // and check:collider-fit's world-vertical slices cannot read a strip that
    // leans with the ground — out at 94 m (seed 0, (-55.9, 74.4)), 25 degrees
    // over, it read the rail heads 0.095 m over the bed along her up as 0.105 m
    // straight down, and called it the bed's top off its drawing. That check
    // names it among the kinds it leaves out, on every run.
    markBentOntoSphere(bedGeometry);
    const bed = new Mesh(bedGeometry, bedMaterial);
    bed.name = 'track-ballast';
    bed.receiveShadow = true;
    section.add(bed);
    beds.push(bed);
    disposables.push(bedGeometry);

    // --- the rails -----------------------------------------------------------
    const railBent = emptyBent();
    for (const side of [-1, 1] as const) {
      bendAlong(frames, from, to, piece('rail_head'), (side * TRACK_GAUGE) / 2, RAIL_HEIGHT, steel, false, railBent);
      bendAlong(frames, from, to, piece('rail_foot'), (side * TRACK_GAUGE) / 2, RAIL_HEIGHT, iron, false, railBent);
    }
    const railGeometry = geometryOf(railBent, true, false);
    const rails = new Mesh(railGeometry, railMaterial);
    rails.name = 'track-rails';
    rails.castShadow = true;
    rails.receiveShadow = true;
    section.add(rails);
    disposables.push(railGeometry);

    // --- the sleepers --------------------------------------------------------
    const sleepers = new InstancedMesh(sleeperWithGrain(), sleeperMaterial, to - from);
    sleepers.name = 'track-sleepers';
    // Hundreds of sleepers casting shadows would make the cheapest thing on the
    // track the most expensive. The rails cast; these receive.
    sleepers.castShadow = false;
    sleepers.receiveShadow = true;
    for (let i = from; i < to; i += 1) {
      const frame = frames.at(i, 0.5);
      inFrame(frame, 0, SLEEPER_TOP, position);
      sleepers.setMatrixAt(i - from, matrix.compose(position, frame.turn, one));
      // Creosote never weathers evenly.
      const shade = 0.82 + sleeperRng.unit() * 0.3;
      sleepers.setColorAt(i - from, colour.setRGB(shade, shade * 0.96, shade * 0.92));
    }
    sleepers.instanceMatrix.needsUpdate = true;
    if (sleepers.instanceColor) sleepers.instanceColor.needsUpdate = true;
    sleepers.computeBoundingSphere();
    section.add(sleepers);

    // --- the stones ----------------------------------------------------------
    const placed = stones.filter((stone) => stone.bay >= from && stone.bay < to);
    const stoneMesh = new InstancedMesh(piece('stone'), stoneMaterial, placed.length);
    stoneMesh.name = 'track-stones';
    stoneMesh.castShadow = false;
    stoneMesh.receiveShadow = true;
    placed.forEach((stone, k) => {
      stoneMesh.setMatrixAt(k, stone.matrix);
      stoneMesh.setColorAt(k, stone.colour);
    });
    stoneMesh.instanceMatrix.needsUpdate = true;
    if (stoneMesh.instanceColor) stoneMesh.instanceColor.needsUpdate = true;
    stoneMesh.computeBoundingSphere();
    section.add(stoneMesh);
  }

  return {
    group,
    beds,
    dispose(): void {
      for (const item of disposables) item.dispose();
    },
  };
}

/** How big a stone is against its piece, smallest and largest. */
const STONE_SCALE_MIN = 0.9;
const STONE_SCALE_MAX = 1.5;
/**
 * How far a stone's middle is let into the bed, in its own half-heights. Let in
 * this far and no bigger than {@link STONE_SCALE_MAX}, none stands more than
 * 0.09 m over the bed's collider (seeds 0, 5, 8, 9 and 13, ~1,200-1,600 stones each;
 * bedded less and up to 1.7, 0.114 m, which check:collider-fit read as the
 * bed's top 0.105 m under its drawing): she walks on the bed, and its stones
 * are in it rather than on it.
 */
const STONE_SINK = 0.5;

/** The stones' tones: the park's one grey and its steps, the middle ones most. */
const STONE_TONES = [PALETTE.stoneGreyLight, PALETTE.stoneGrey, PALETTE.stoneGreyMid, PALETTE.stoneGreyMid, PALETTE.stoneGreyDeep];

/**
 * Stones over the bed: some heaped on its sides, some on its top beyond the
 * sleepers' ends, a few between the sleepers — never under a sleeper or a rail,
 * where one would poke through.
 */
function scatterStones(frames: LoopFrames, rng: Rng, stoneHalf: number, faces: readonly StoneFace[], bed: readonly (readonly BedTriangle[])[]): { bay: number; matrix: Matrix4; colour: Color }[] {
  const out: { bay: number; matrix: Matrix4; colour: Color }[] = [];
  const at = new Vector3();
  const surface = new Vector3();
  const up = new Vector3();
  const turn = new Quaternion();
  const spin = new Quaternion();
  const twist = new Quaternion();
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
      turn.copy(frame.turn);
      up.set(0, 1, 0).applyQuaternion(turn); // flat-ok: the frame's own up, turned onto the planet
      onBed(frame, across, surface);
      // The bed's own triangles in this bay and the two beside it, for the seam below.
      const near = [bed[(i + frames.bays - 1) % frames.bays]!, bed[i]!, bed[(i + 1) % frames.bays]!];
      // **Never a face along the bed's**: bedded in, a stone's face can come to
      // lie a few millimetres off the bed's and shimmer (check:coplanar, seeds 8
      // and 13: 5.8 mm). Such a stone is turned and sized again, and left out
      // if no try clears — never kept.
      for (let attempt = 0; attempt < STONE_TRIES; attempt += 1) {
        const scale = rng.range(STONE_SCALE_MIN, STONE_SCALE_MAX);
        size.set(scale * rng.range(0.85, 1.15), scale * rng.range(0.8, 1.1), scale * rng.range(0.85, 1.15));
        // Bedded in, their middles under the bed's top: the stones sit in the bed, not on it.
        at.copy(surface).addScaledVector(up, -stoneHalf * size.y * STONE_SINK);
        axis.set(rng.range(-1, 1), rng.range(-0.3, 0.3), rng.range(-1, 1)).normalize();
        spin.setFromAxisAngle(axis, rng.range(0, 0.6)).premultiply(turn);
        spin.multiply(twist.setFromAxisAngle(_yAxis, rng.range(0, Math.PI * 2)));
        if (near.some((triangles) => seamsTheBed(faces, at, spin, size, triangles))) continue;
        const shade = rng.range(0.94, 1.06);
        const colour = new Color(rng.pick(STONE_TONES)).multiplyScalar(shade);
        out.push({ bay: i, matrix: new Matrix4().compose(at, spin, size), colour });
        break;
      }
    }
  }
  return out;
}

// flat-ok: a stone's own spin axis, in its own frame, before the track's frame turns it
const _yAxis = new Vector3(0, 1, 0);

/** How many turns and sizes a stone is given to clear the bed's faces before it is left out. */
const STONE_TRIES = 8;
/**
 * A stone face this nearly parallel to one of the bed's own triangles, within
 * {@link SEAM_GAP} of its plane and over it, is a seam: twice the half-degree
 * and twice the band (`COPLANAR_SEAM_BAND`) `check:coplanar` asks, so a stone
 * that clears here clears there.
 */
const SEAM_COS = Math.cos(Math.PI / 180);
const SEAM_GAP = 2 * COPLANAR_SEAM_BAND;
/** How far past a bed triangle's edge a stone face still counts as over it: about a stone face's reach. */
const FACE_REACH = 0.1;

/** One face of the stone piece, in its own frame: its normal and its middle. */
interface StoneFace {
  readonly normal: Vector3;
  readonly middle: Vector3;
}

/** The stone piece's faces. */
function facesOf(geometry: BufferGeometry): StoneFace[] {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const count = index ? index.count : position.count;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const faces: StoneFace[] = [];
  for (let k = 0; k + 2 < count; k += 3) {
    a.fromBufferAttribute(position, index ? index.getX(k) : k);
    b.fromBufferAttribute(position, index ? index.getX(k + 1) : k + 1);
    c.fromBufferAttribute(position, index ? index.getX(k + 2) : k + 2);
    const normal = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a)).normalize();
    faces.push({ normal, middle: new Vector3().add(a).add(b).add(c).divideScalar(3) });
  }
  return faces;
}

/** One of the bed's triangles, as the bed lays it, and its normal. */
interface BedTriangle {
  readonly triangle: Triangle;
  readonly normal: Vector3;
}

/**
 * The bed's own triangles, bay by bay: laid by {@link bendAlong} exactly as the
 * bed's sections are — its top, its sides, its toes on the ground, its
 * underside — so a stone is held against what is drawn, not an estimate of it.
 */
function bedTrianglesByBay(frames: LoopFrames, bedPiece: BufferGeometry, colour: Color): BedTriangle[][] {
  const soup = emptyBent();
  bendAlong(frames, 0, frames.bays, bedPiece, 0, 0, colour, true, soup);
  const perBay = soup.positions.length / 9 / frames.bays;
  const out: BedTriangle[][] = [];
  for (let i = 0; i < frames.bays; i += 1) {
    const bay: BedTriangle[] = [];
    for (let t = i * perBay; t < (i + 1) * perBay; t += 1) {
      const p = soup.positions;
      const triangle = new Triangle(
        new Vector3(p[t * 9], p[t * 9 + 1], p[t * 9 + 2]),
        new Vector3(p[t * 9 + 3], p[t * 9 + 4], p[t * 9 + 5]),
        new Vector3(p[t * 9 + 6], p[t * 9 + 7], p[t * 9 + 8]),
      );
      if (triangle.getArea() > 1e-9) bay.push({ triangle, normal: triangle.getNormal(new Vector3()) });
    }
    out.push(bay);
  }
  return out;
}

const _faceNormal = new Vector3();
const _faceMiddle = new Vector3();
const _gap = new Vector3();
const _onBed = new Vector3();

/** Whether any face of the stone, so placed, lies along one of `bed`'s triangles. */
function seamsTheBed(faces: readonly StoneFace[], at: Vector3, spin: Quaternion, size: Vector3, bed: readonly BedTriangle[]): boolean {
  for (const face of faces) {
    // A normal goes through a scale inverted.
    _faceNormal.set(face.normal.x / size.x, face.normal.y / size.y, face.normal.z / size.z).applyQuaternion(spin).normalize();
    _faceMiddle.copy(face.middle).multiply(size).applyQuaternion(spin).add(at);
    for (const { triangle, normal } of bed) {
      if (Math.abs(_faceNormal.dot(normal)) < SEAM_COS) continue;
      if (Math.abs(_gap.subVectors(_faceMiddle, triangle.a).dot(normal)) >= SEAM_GAP) continue;
      if (triangle.closestPointToPoint(_faceMiddle, _onBed).distanceTo(_faceMiddle) < SEAM_GAP + FACE_REACH) return true;
    }
  }
  return false;
}
