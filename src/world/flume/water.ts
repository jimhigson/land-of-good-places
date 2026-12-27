import { BufferAttribute, BufferGeometry, CanvasTexture, Mesh, Object3D, Quaternion, RepeatWrapping, SRGBColorSpace, Vector3, type MeshToonMaterial } from 'three';
import { PALETTE, hexToCss } from '../../core/palette';
import { Rng } from '../../core/mathUtils';
import { ownTextures } from '../../art/style/materials';
import { waterMaterial } from '../../art/style/water';
import type { RidePlace } from '../thrillRide/frame';
import { sphereTurnAt } from '../geo/warp';
import { LivePool } from '../parkWater/LivePool';
import type { WaterBody } from '../parkWater/ParkWater';
import type { CoursePose } from '../thrillRide/types';
import { FLUME_LENGTH, FLUME_MARKS, FLUME_POOL_TURN, FLUME_TOP, FLUME_WATER, flumePartAt } from './circuit';
import { FLUME_CHANNEL_FROM, FLUME_CHANNEL_TO } from './channel';
import { FLUME_WAY } from './course';
import { FLUME_CHANNEL_HALF, FLUME_FLOOR } from './dimensions';
import { FLUME_PLOT_CENTRE } from './plot';
import { inPool, POOL_EDGE } from './pool';
import { poolSurface } from './poolSurface';
import { RunningWater } from './running';

/**
 * **The flume's water**: painted, not see-through, so it costs what any solid
 * thing does. One ribbon down the channel whose picture runs along it at one
 * steady rate, stretched where the water is quick: seconds, not metres, are
 * its length, so it dawdles along the top and pours down the drop. The pool's
 * is a second picture, wandering slowly.
 *
 * Over the paint both reflect what is about them: the pool as the fountain's
 * does (`parkWater/LivePool.ts`), the channel its own way (`running.ts`).
 */
/** Seconds of flow one length of the picture lasts, and metres of the pool one tile covers. */
const TILE_SECONDS = 1.6;
const POOL_TILE = 5;
/** The picture's left half is quiet water and its right half white. */
const QUIET = [0.02, 0.48] as const;
const WHITE = [0.52, 0.98] as const;

export interface FlumeWater {
  /** What moves in the pool, while it is seen: the logs'. */
  stirred: ((dt: number) => void) | null;
  readonly pool: LivePool;
  readonly running: RunningWater;
  readonly bodies: readonly WaterBody[];
  update(elapsed: number): void;
}

export function buildWater(place: RidePlace): FlumeWater {
  const stream = streamTexture();
  const ripples = rippleTexture();
  const material = waterMaterial(0xffffff, { map: stream, banded: true });
  const poolMaterial = waterMaterial(0xffffff, { map: ripples, banded: true });
  ownTextures(material, [stream]);
  ownTextures(poolMaterial, [ripples]);

  const channel = new Mesh(ribbon(), material);
  channel.name = 'logFlume:water';
  const surface = poolSurface(FLUME_WATER);
  const uv = surface.getAttribute('uv');
  const position = surface.getAttribute('position');
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, position.getX(i) / POOL_TILE, position.getZ(i) / POOL_TILE);
  const pool = new Mesh(surface, poolMaterial);
  pool.name = 'logFlume:pool water';
  for (const mesh of [channel, pool]) {
    mesh.receiveShadow = true;
    place.flat.add(mesh);
  }
  const live = livePool(place, pool, poolMaterial, (dt) => water.stirred?.(dt));
  const running = new RunningWater(channel, material, TILE_SECONDS);
  const water: FlumeWater = {
    stirred: null,
    pool: live,
    running,
    bodies: [live, running],
    update(elapsed) {
      stream.offset.y = -((elapsed / TILE_SECONDS) % 1);
      ripples.offset.set(Math.sin(elapsed * 0.13) * 0.16 + ((elapsed * 0.05) % 1), Math.sin(elapsed * 0.17) * 0.12);
    },
  };
  return water;
}

/** The pool's middle, in the ride's design. */
const POOL_X = [Math.min(...POOL_EDGE.map(([x]) => x)), Math.max(...POOL_EDGE.map(([x]) => x))] as const;
const POOL_Z = [Math.min(...POOL_EDGE.map(([, z]) => z)), Math.max(...POOL_EDGE.map(([, z]) => z))] as const;
const MIDDLE = { x: (POOL_X[0] + POOL_X[1]) / 2, y: FLUME_WATER, z: (POOL_Z[0] + POOL_Z[1]) / 2 } as const;
/** One square of its ripples, metres, and how fast they run: a log's are longer than a child's. */
const SQUARE = 0.2;
const RIPPLES = 2.6;
/** How quick the water goes round it, metres a second. */
const ROUND = 0.9;

function livePool(place: RidePlace, water: Mesh, material: MeshToonMaterial, stirred: (dt: number) => void): LivePool {
  const frame = new Object3D();
  frame.name = 'logFlume:pool frame';
  place.bent(MIDDLE, frame.position);
  sphereTurnAt({ x: MIDDLE.x - FLUME_PLOT_CENTRE.x, z: MIDDLE.z - FLUME_PLOT_CENTRE.z }, frame.quaternion);
  place.root.add(frame);
  // In by the drop's lane, round the far end, and out by the station's.
  const turnsAt = (FLUME_POOL_TURN - MIDDLE.x).toFixed(2);
  return new LivePool({
    name: 'flume',
    water,
    material,
    frame,
    level: 0,
    shape: {
      halfX: (POOL_X[1] - POOL_X[0]) / 2,
      halfZ: (POOL_Z[1] - POOL_Z[0]) / 2,
      square: SQUARE,
      has: (x, z) => inPool(x + MIDDLE.x, z + MIDDLE.z),
      outline: POOL_EDGE.map(([x, z]) => [x - MIDDLE.x, z - MIDDLE.z] as const),
    },
    at: `uv * ${POOL_TILE.toFixed(1)} - vec2(${MIDDLE.x.toFixed(3)}, ${MIDDLE.z.toFixed(3)})`,
    speed: RIPPLES,
    lamplit: 0.4,
    relief: 3.2,
    flow: `vec2(p.y, max(${turnsAt} - p.x, 0.0)) * ${ROUND.toFixed(1)} / max(length(vec2(p.y, max(${turnsAt} - p.x, 0.0))), 1.5)`,
    stirred: (_, dt) => stirred(dt),
    also: (object) => object.name === 'logFlume:channel' || object.name.startsWith('logFlume-station'),
  });
}

function ribbon(): BufferGeometry {
  const pose: CoursePose = { position: new Vector3(), turn: new Quaternion() };
  const side = new Vector3();
  const at: number[] = [];
  const uvs: number[] = [];
  /** Which way it runs there, and how far round: what `running.ts` goes by. */
  const runs: number[] = [];
  const along = new Vector3();
  const index: number[] = [];
  const step = 0.4;
  const count = Math.ceil((FLUME_CHANNEL_TO - FLUME_CHANNEL_FROM) / step);
  let flow = 0;
  let rows = 0;
  let joined = false;
  for (let i = 0; i <= count; i += 1) {
    const s = FLUME_CHANNEL_FROM + ((FLUME_CHANNEL_TO - FLUME_CHANNEL_FROM) * i) / count;
    flow += (FLUME_CHANNEL_TO - FLUME_CHANNEL_FROM) / count / Math.max(1.2, FLUME_WAY.speedAt(s));
    FLUME_WAY.poseAt(s, pose);
    let { y } = pose.position;
    if (flumePartAt((s + FLUME_LENGTH) % FLUME_LENGTH) === 'lift') {
      // The belt climbs out of one level and tips into the other: the water stays level where it reaches.
      const middle = (FLUME_MARKS.liftFoot + FLUME_MARKS.liftTop) / 2;
      const level = s < middle ? FLUME_WATER : FLUME_TOP;
      if (Math.abs(y - level) > 0.1 && (s < middle ? y + FLUME_FLOOR > level : y + FLUME_FLOOR + 0.5 < level)) {
        joined = false;
        continue;
      }
      y = level;
    }
    const white = s > FLUME_MARKS.lip - 0.5 ? WHITE : QUIET;
    side.set(1, 0, 0).applyQuaternion(pose.turn);
    along.set(0, 0, 1).applyQuaternion(pose.turn);
    const edge = FLUME_CHANNEL_HALF + 0.01;
    // The row where quiet water turns white is drawn twice, once in each.
    const turnsWhite = white === WHITE && s - (FLUME_CHANNEL_TO - FLUME_CHANNEL_FROM) / count <= FLUME_MARKS.lip - 0.5;
    for (const [from, to] of turnsWhite ? [QUIET, WHITE] : [white]) {
      at.push(pose.position.x - side.x * edge, y, pose.position.z - side.z * edge, pose.position.x + side.x * edge, y, pose.position.z + side.z * edge);
      uvs.push(from, flow / TILE_SECONDS, to, flow / TILE_SECONDS);
      runs.push(along.x, along.y, along.z, s, along.x, along.y, along.z, s);
      const k = rows * 2;
      if (joined && !(turnsWhite && from === WHITE[0])) index.push(k - 2, k, k - 1, k - 1, k, k + 1);
      joined = true;
      rows += 1;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setAttribute('runs', new BufferAttribute(new Float32Array(runs), 4));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function canvas(size: number): { readonly made: HTMLCanvasElement; readonly ctx: CanvasRenderingContext2D } {
  const made = document.createElement('canvas');
  made.width = size;
  made.height = size;
  const ctx = made.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable — cannot paint the flume’s water.');
  return { made, ctx };
}

function texture(made: HTMLCanvasElement): CanvasTexture {
  const out = new CanvasTexture(made);
  out.colorSpace = SRGBColorSpace;
  out.wrapS = RepeatWrapping;
  out.wrapT = RepeatWrapping;
  out.anisotropy = 4;
  return out;
}

/** Streaks along the flow, quiet on the left and foaming on the right, meeting themselves top and bottom. */
function streamTexture(): CanvasTexture {
  const size = 256;
  const { made, ctx } = canvas(size);
  const rng = new Rng(0x71f0);
  const half = size / 2;
  ctx.fillStyle = hexToCss(PALETTE.waterTop);
  ctx.fillRect(0, 0, size, size);
  const streak = (x: number, y: number, long: number, wide: number, colour: number, alpha: number): void => {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = hexToCss(colour);
    for (const wrap of [-size, 0, size]) {
      ctx.beginPath();
      ctx.ellipse(x, y + wrap, wide, long, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  for (let i = 0; i < 11; i += 1) streak(rng.range(14, half - 14), rng.range(0, size), rng.range(22, 55), rng.range(3, 7), PALETTE.waterDeep, 0.55);
  for (let i = 0; i < 9; i += 1) streak(rng.range(12, half - 12), rng.range(0, size), rng.range(14, 40), rng.range(2, 4), PALETTE.waterFoam, 0.85);
  for (let i = 0; i < 10; i += 1) streak(half + rng.range(14, half - 14), rng.range(0, size), rng.range(30, 80), rng.range(4, 9), PALETTE.waterDeep, 0.4);
  for (let i = 0; i < 26; i += 1) streak(half + rng.range(8, half - 8), rng.range(0, size), rng.range(24, 80), rng.range(3, 8), PALETTE.waterFoam, 0.9);
  // Foam where the water rubs along each wall.
  for (const x of [3, half - 3, half + 5, size - 5]) for (let i = 0; i < 9; i += 1) streak(x, (i * size) / 9, 17, 4, PALETTE.waterFoam, 0.75);
  ctx.globalAlpha = 1;
  return texture(made);
}

/** Broad, lazy ripples that tile both ways. */
function rippleTexture(): CanvasTexture {
  const size = 256;
  const { made, ctx } = canvas(size);
  const rng = new Rng(0x9001);
  ctx.fillStyle = hexToCss(PALETTE.waterTop);
  ctx.fillRect(0, 0, size, size);
  ctx.lineCap = 'round';
  for (let i = 0; i < 26; i += 1) {
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    const wide = rng.range(12, 34);
    ctx.strokeStyle = hexToCss(i % 3 === 0 ? PALETTE.waterFoam : PALETTE.waterDeep);
    ctx.globalAlpha = i % 3 === 0 ? 0.9 : 0.5;
    ctx.lineWidth = rng.range(3, 6);
    for (const wx of [-size, 0, size]) {
      for (const wy of [-size, 0, size]) {
        ctx.beginPath();
        ctx.moveTo(x + wx - wide, y + wy);
        ctx.quadraticCurveTo(x + wx, y + wy - wide * 0.45, x + wx + wide, y + wy);
        ctx.stroke();
      }
    }
  }
  ctx.globalAlpha = 1;
  return texture(made);
}
