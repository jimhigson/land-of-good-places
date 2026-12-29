/**
 * **Builds the Flower Crown in Sculta, checks it, and packs it.**
 *
 * ```
 * node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/build-flower-crown.mts
 * node … scripts/build-flower-crown.mts --render crown.png   # and a Sculta render, in its tag colours
 * ```
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BufferGeometry } from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { readGlbParts } from '../src/art/style/glb.ts';
import { holdToBudget } from './lib/modelBudgets.mts';

/** The one Sculta this project uses. */
const SCULTA = 'sculta-3d@0.4.7';
/** What `check:triangle-budget` allows it on the shop shelf, 362 pixels across. */
const MOST_TRIANGLES = 1250;

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const glbPath = resolve(repo, 'src/art/assets/flowerCrown.glb');
const renderAt = process.argv.indexOf('--render');
const renderPath = renderAt >= 0 ? process.argv[renderAt + 1] : undefined;

const args = ['dlx', SCULTA, 'eval', '--strict', '--scene', '--out', glbPath];
if (renderPath) args.push('--render', resolve(renderPath), '--view', 'quad', '--size', '900');
args.push(resolve(repo, 'art/sculta/flower_crown.sculta'));
const sculta = spawnSync('pnpm', args, { cwd: repo, encoding: 'utf8' });
process.stdout.write(sculta.stdout);
process.stderr.write(sculta.stderr);
if (sculta.status !== 0) {
  console.error(`\n✗ ${SCULTA} exited ${sculta.status}: the crown was not built.`);
  process.exit(1);
}

const parts = readGlbParts(new Uint8Array(readFileSync(glbPath)).buffer);
const crown = parts.get('crown')?.geometry;
const failures: string[] = [];

/** `crown` as a .glb of places, paint and which corners make each triangle; the game works out its normals. */
function packed(crown: BufferGeometry): Uint8Array {
  const bare = crown.clone();
  bare.deleteAttribute('normal');
  const lean = mergeVertices(bare, 1e-4);
  const [position, paint, index] = [lean.getAttribute('position'), lean.getAttribute('color'), lean.getIndex()!];
  const { count } = position;
  lean.computeBoundingBox();
  const { min, max } = lean.boundingBox!;
  const bin = Buffer.alloc((count * 16 + index.count * 2 + 3) & ~3);
  for (let i = 0; i < count; i += 1) {
    [position.getX(i), position.getY(i), position.getZ(i)].forEach((v, k) => bin.writeFloatLE(v, i * 12 + k * 4));
    [paint.getX(i), paint.getY(i), paint.getZ(i), 1].forEach((v, k) => bin.writeUInt8(Math.round(v * 255), count * 12 + i * 4 + k));
  }
  for (let i = 0; i < index.count; i += 1) bin.writeUInt16LE(index.getX(i), count * 16 + i * 2);
  const text = JSON.stringify({
    asset: { version: '2.0', generator: 'scripts/build-flower-crown.mts' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'crown', mesh: 0 }],
    meshes: [{ name: 'crown', primitives: [{ attributes: { POSITION: 0, COLOR_0: 1 }, indices: 2, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count, type: 'VEC3', min: min.toArray(), max: max.toArray() },
      { bufferView: 1, componentType: 5121, normalized: true, count, type: 'VEC4' },
      { bufferView: 2, componentType: 5123, count: index.count, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: count * 12 },
      { buffer: 0, byteOffset: count * 12, byteLength: count * 4 },
      { buffer: 0, byteOffset: count * 16, byteLength: index.count * 2 },
    ],
    buffers: [{ byteLength: bin.length }],
  });
  const json = Buffer.from(text.padEnd((text.length + 3) & ~3));
  const head = Buffer.alloc(20);
  [0x46546c67, 2, 28 + json.length + bin.length, json.length, 0x4e4f534a].forEach((v, i) => head.writeUInt32LE(v, i * 4));
  const between = Buffer.alloc(8);
  [bin.length, 0x004e4942].forEach((v, i) => between.writeUInt32LE(v, i * 4));
  return Buffer.concat([head, json, between, bin]);
}
if (!crown || parts.size !== 1) failures.push(`the .glb holds [${[...parts.keys()].join(', ')}], the game asks for one part, crown`);
else {
  const triangles = (crown.getIndex()?.count ?? crown.getAttribute('position').count) / 3;
  console.log(`  the crown as built: ${triangles} triangles, ${crown.getAttribute('position').count} corners`);
  if (triangles > MOST_TRIANGLES) failures.push(`${triangles} triangles; it may have ${MOST_TRIANGLES}`);
  if (!crown.getAttribute('color')) failures.push('it has no paint, so the game cannot tell a petal from a leaf');
}
if (failures.length > 0) {
  console.error(`\n✗ build-flower-crown: not packed:\n  - ${failures.join('\n  - ')}`);
  process.exit(1);
}

writeFileSync(glbPath, packed(crown!));
holdToBudget(glbPath);
