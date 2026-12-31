/**
 * **Sculpts the Penguin House's inside, and its penguins**, in Sculta (never Blender): `pnpm run sculpt:penguin-house`.
 *
 * `art/sculta/penguin_house_slide.sculta` and `penguin_house_snow.sculta`, with
 * their sizes from `src/world/penguinHouse/layout.ts`, to
 * `src/art/assets/penguinHouseRoom.glb`. What nobody can ever see is taken off as
 * it is packed: the undersides, and the outside of the igloo's blocks. And
 * `art/sculta/penguins.sculta` to `penguins.glb`.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BufferGeometry, Vector3, type BufferAttribute, type InterleavedBufferAttribute } from 'three';
import { simplifyWithin } from '../src/core/instancedLod.ts';
import { CAMERA_PITCH_DEGREES } from '../src/core/constants.ts';
import * as L from '../src/world/penguinHouse/layout.ts';
import { holdToBudget } from './lib/modelBudgets.mts';
import { rewriteGlb } from './lib/rewriteGlb.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCULTA = 'sculta-3d@0.4.7';

// How high she sits, from its one owner, read as text: that file wants the whole child.
const hip = Number(/export const KID_HIP_HEIGHT = ([\d.]+)/.exec(readFileSync(resolve(repo, 'src/art/models/kid.ts'), 'utf8'))?.[1]);
if (!hip) throw new Error('no KID_HIP_HEIGHT in kid.ts');

// Sculta is Z-up: the picture's depth is its Y, away from the camera.
const degrees = (radians: number): number => (radians * 180) / Math.PI;
const sizes: Record<string, number> = {
  SLIDE_X: L.SLIDE.x, SLIDE_Y: -L.SLIDE.z, SLIDE_TOP: L.SLIDE.top, SLIDE_R: L.SLIDE.radius, PER_TURN: L.SLIDE.perTurn, DROP: L.SLIDE.dropPerTurn,
  BANK_LOW: L.BANK.low, BANK_HIGH: L.BANK.high, BANK_BY: L.BANK.by, BANK_OUT: L.BANK.out, BANK_LIP: L.BANK.lip,
  END_X: L.SLIDE.endX, END_H: L.SLIDE.endHeight,
  STEPS_N: L.STEPS.count, TREAD: L.STEPS.tread, STEPS_X: L.STEPS.topX, STEPS_Y: -L.STEPS.z, STEPS_HALF: L.STEPS.half,
  EGG_OVER: L.POOL_EGG_OVER, POOL_DEEP: L.POOL.depth, POOL_WATER: L.POOL.water, POOL_X: L.POOL.x, POOL_Y: -L.POOL.z, POOL_HALF_X: L.POOL.halfX, POOL_HALF_Y: L.POOL.halfZ,
  FENCE_Y: L.FENCE_MIDDLE_Z, FENCE_R: L.FENCE_RADIUS, FENCE_H: L.FENCE_HEIGHT, FENCE_HALF: L.FENCE_HALF,
  SHEET_DEEP: L.SHEET_DEPTH, POOL_WET_X: L.POOL_WATER.halfX, POOL_WET_Y: L.POOL_WATER.halfZ, GROUND_R: L.GROUND_RADIUS, THICK: L.WALL_THICK, IGLOO_TOP: L.IGLOO_TOP,
  CHAIR_HALF: L.CHAIR.half, CHAIR_DEEP: L.CHAIR.deep, CHAIR_BACK: L.CHAIR.back, HIP: hip,
  MACHINE_AXLE: L.SNOW_MACHINE.axle, MACHINE_UP: (L.SNOW_MACHINE.up * 180) / Math.PI, MACHINE_MUZZLE: L.SNOW_MACHINE.muzzle,
  ROOM_R: L.PENGUIN_ROOM_RADIUS, DOOR_HALF: L.PENGUIN_ROOM_DOOR_HALF, DOOR_H: L.PENGUIN_ROOM_DOOR_HEIGHT, DOOR_TURN: (L.DOOR_TURN * 180) / Math.PI,
};
// The trough's section, from its outer side to its inner one.
const half = L.TROUGH.map(([across, up]) => `(${across}, ${up})`);
const trough = [...half].reverse().concat('(0, 0)', L.TROUGH.map(([across, up]) => `(${-across}, ${up})`));
const header = `${Object.entries(sizes).map(([name, value]) => `${name} = ${value}`).join('\n')}\nTROUGH = [${trough.join(', ')}]`;
const list = (name: string, rows: readonly (readonly number[])[]): string => `${name} = [${rows.map((row) => `(${row.map((n) => n.toFixed(4)).join(', ')})`).join(', ')}]`;
const laid = (inside: boolean) => L.iglooBlocks().filter((b) => b.inside === inside).map((b) => [b.low, b.high, b.half, degrees(b.up), L.iglooRadius(b.up), b.back, b.askew, degrees(b.round)]);
const lists = [
  list('BLOCKS', laid(false)),
  list('MIDDLE_BLOCKS', laid(true)),
  list('ICICLES', L.ICICLES.map(({ round, up, long }) => {
    const { x, y, z } = L.onIgloo(round, up);
    return [x, -z, y, long];
  })),
  list('SHEET', [...L.SHEET].map(({ x, z }) => [x, -z])),
  `ISLANDS = [${L.ISLANDS.map((island) => `[${island.map(({ x, z }) => `(${x.toFixed(4)}, ${(-z).toFixed(4)})`).join(', ')}]`).join(', ')}]`,
].join('\n');
const read = (name: string): string => readFileSync(resolve(repo, `art/sculta/${name}.sculta`), 'utf8');
const scratch = mkdtempSync(join(tmpdir(), 'penguin-house-'));
process.on('exit', () => rmSync(scratch, { recursive: true, force: true }));
const source = join(scratch, 'room.sculta');
writeFileSync(source, `# Sizes from src/world/penguinHouse/layout.ts\n${header}\n${lists}\n\n${read('penguin_house_slide')}\n${read('penguin_house_snow')}`);
const glbPath = resolve(repo, 'src/art/assets/penguinHouseRoom.glb');
const sculta = (args: readonly string[]): void => {
  execFileSync('pnpm', ['dlx', SCULTA, ...args], { cwd: repo, stdio: 'inherit' });
};
sculta(['eval', '--scene', '--out', glbPath, source]);
// A review render, in something like the game's colours and with the igloo off: `… room.png iso`.
if (process.argv[2]) {
  const paint = { hill: '0.62, 0.86, 0.98', floor: '0.96, 0.98, 1', fence: '0.66, 0.88, 0.98', water: '0.2, 0.6, 0.86' };
  writeFileSync(source, `${readFileSync(source, 'utf8')}\n${Object.entries(paint).map(([part, colour]) => `${part} = ${part} | color(${colour})`).join('\n')}\ndel("dome")\ndel("blocks")\n`);
  sculta(['render', '--scene', '--view', process.argv[3] ?? 'iso', '--size', '1100', '--out', resolve(process.argv[2]), source]);
}

/** Further out than this from the igloo's face is the wall's far side, metres. */
const FAR_SIDE = 0.4;
/** Which way the camera is from everything, in the picture's frame. */
const CAMERA = new Vector3(0, Math.sin((CAMERA_PITCH_DEGREES * Math.PI) / 180), Math.cos((CAMERA_PITCH_DEGREES * Math.PI) / 180));

/** The biggest piece of what is left that hangs together: the rest are scraps of the wall's far side. */
function inOnePiece(at: BufferAttribute | InterleavedBufferAttribute, faces: readonly number[]): number[] {
  const place = (i: number): string => [at.getX(i), at.getY(i), at.getZ(i)].map((n) => n.toFixed(3)).join();
  const joined = new Map<string, string>();
  const root = (one: string): string => {
    let up = one;
    while (joined.has(up)) up = joined.get(up)!;
    return up;
  };
  for (let k = 0; k < faces.length; k += 3) {
    for (const i of [1, 2]) {
      const [a, b] = [root(place(faces[k]!)), root(place(faces[k + i]!))];
      if (a !== b) joined.set(a, b);
    }
  }
  const pieces = new Map<string, number[]>();
  for (let k = 0; k < faces.length; k += 3) {
    const piece = root(place(faces[k]!));
    if (!pieces.has(piece)) pieces.set(piece, []);
    pieces.get(piece)!.push(faces[k]!, faces[k + 1]!, faces[k + 2]!);
  }
  return [...pieces.values()].sort((a, b) => b.length - a.length)[0]!;
}

/** Is this on the far side of the wall, at the back, and not on its last course, whose thickness shows? */
function farSide(at: Vector3): boolean {
  const [x, y, z] = [at.x / L.PENGUIN_ROOM_RADIUS, at.y / L.IGLOO_TOP, at.z / L.PENGUIN_ROOM_RADIUS]; // flat-ok: a model's own frame
  if (Math.hypot(x, y, z) < 1 + FAR_SIDE / L.PENGUIN_ROOM_RADIUS || z > -0.02) return false;
  const round = Math.atan2(-at.x, -at.z);
  const all = Math.min(...[-0.12, 0, 0.12].map((k) => L.coursesAt(round + k)));
  return Math.atan2(at.y, Math.hypot(at.x, at.z)) < L.COURSE.first + L.COURSE.each * (all - 2); // flat-ok: as above
}

/** The faces somebody can see. A face is told by its own plane, not by its corners' smoothed normals. */
function seen(name: string, part: BufferGeometry): BufferGeometry {
  const at = part.getAttribute('position');
  const corner = (k: number): number => (part.index ? part.index.getX(k) : k);
  const kept: number[] = [];
  const [a, b, c, n, middle] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  for (let k = 0; k < (part.index?.count ?? at.count); k += 3) {
    a.fromBufferAttribute(at, corner(k));
    b.fromBufferAttribute(at, corner(k + 1));
    c.fromBufferAttribute(at, corner(k + 2));
    middle.copy(a).add(b).add(c).divideScalar(3);
    const low = Math.max(a.y, b.y, c.y);
    n.copy(b).sub(a).cross(c.sub(a)).normalize();
    // The wall's far side, where it stands between the camera and nothing: by its place, not each face's own way, so a joint there goes whole or not at all.
    const corners = [a, b, c.fromBufferAttribute(at, corner(k + 2))];
    // A face that looks up goes with any corner of it there, one that looks down only with all: what is left has no top without its underside, so what is in the wall can still be told.
    const far = name === 'blocks' && (n.y > 0 ? corners.some(farSide) : corners.every(farSide)); // flat-ok: a model's own frame
    const shown = name === 'dome' ? n.dot(middle.normalize()) < 0.12 : name === 'blocks' ? !far : name === 'water' ? n.y > 0.2 : name === 'floor' ? n.y > 0.2 || (low > -0.65 && n.dot(CAMERA) > -0.1) : low > 0.002 || n.y > -0.9; // flat-ok: a model's own frame
    if (shown) kept.push(corner(k), corner(k + 1), corner(k + 2));
  }
  if (name === 'blocks') kept.splice(0, kept.length, ...inOnePiece(at, kept));
  const out = new BufferGeometry();
  for (const [key, attribute] of Object.entries(part.attributes)) out.setAttribute(key, attribute);
  out.setIndex(kept);
  // Where blocks run into each other the cut leaves slivers.
  return name === 'blocks' || name === 'floor' ? (simplifyWithin(out, name === 'blocks' ? 0.001 : 0.012) ?? out) : out;
}
const { out } = rewriteGlb(readFileSync(glbPath), seen, (name, { full, simple }) => console.log(`  ${name}: ${(full.index?.count ?? 0) / 3} -> ${(simple.index?.count ?? 0) / 3} triangles`));
writeFileSync(glbPath, out);
execFileSync('python3', ['-B', '-c', 'import sys; from glb_quantize import quantize_glb; quantize_glb(sys.argv[1])', glbPath], { cwd: resolve(repo, 'art/blend'), stdio: 'inherit' });
holdToBudget(glbPath);

const penguins = resolve(repo, 'src/art/assets/penguins.glb');
sculta(['eval', '--scene', '--out', penguins, resolve(repo, 'art/sculta/penguins.sculta')]);
holdToBudget(penguins);

const clothes = resolve(repo, 'src/art/assets/keeperClothes.glb');
sculta(['eval', '--scene', '--out', clothes, resolve(repo, 'art/sculta/keeper_clothes.sculta')]);
holdToBudget(clothes);

const suit = resolve(repo, 'src/art/assets/penguinSuit.glb');
sculta(['eval', '--scene', '--out', suit, resolve(repo, 'art/sculta/penguin_suit.sculta')]);
holdToBudget(suit);
