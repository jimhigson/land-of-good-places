/**
 * **Makes her walk-in wardrobe** in Sculta (never Blender): its case, a door
 * and the hangers with a shirt on; then paints them and fills it with her
 * game's own clothes (`lib/wardrobeFill.mts`). `pnpm run sculpt:wardrobe`, or
 * with `--render out.png` for a picture of Sculta's parts as well.
 *
 * Runs `art/sculta/wardrobe.sculta` with the sizes of
 * `src/art/models/wardrobePlan.ts` and `layout.ts`'s `SUITE_WARDROBE` in front
 * of it, into `src/art/assets/wardrobe.glb`.
 */
import './headless-canvas.mjs';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Matrix4, Mesh, Scene, type BufferGeometry } from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import * as plan from '../src/art/models/wardrobePlan.ts';
import { readGlbParts } from '../src/art/style/glb.ts';
import { SUITE_WARDROBE as stands, SUITE_WARDROBE_DOOR_REACH } from '../src/world/hotel/layout.ts';
import { wardrobeCase, wardrobeDoors, wardrobeGoods } from './lib/wardrobeFill.mts';
import { holdToBudget } from './lib/modelBudgets.mts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCULTA = 'sculta-3d@0.4.7';
const glbPath = resolve(repo, 'src/art/assets/wardrobe.glb');
const { HUNG_SHIRT_WIDE: SHIRT_WIDE, ...rest } = plan;
const sizes: Record<string, number | readonly number[]> = {
  W: stands.width,
  D: stands.depth,
  H: stands.height,
  PANEL: stands.panel,
  DOOR: stands.door,
  DOOR_LONG: SUITE_WARDROBE_DOOR_REACH - plan.DOOR_GAP,
  SHIRT_WIDE,
  ...rest,
};
const written = (value: number | readonly number[]): string => (typeof value === 'number' ? String(value) : `[${value.join(', ')}]`);
const work = mkdtempSync(join(tmpdir(), 'wardrobe-'));
const scriptPath = join(work, 'wardrobe.sculta');
const madePath = join(work, 'made.glb');
writeFileSync(
  scriptPath,
  `${Object.entries(sizes).map(([name, value]) => `${name} = ${written(value)}`).join('\n')}\n\n${readFileSync(resolve(repo, 'art/sculta/wardrobe.sculta'), 'utf8')}`,
);
const renderAt = process.argv.indexOf('--render');
const render = renderAt < 0 ? [] : ['--render', resolve(process.argv[renderAt + 1]!), '--size', '1000'];
execFileSync('pnpm', ['dlx', SCULTA, 'eval', '--strict', '--scene', ...render, '--out', madePath, scriptPath], { cwd: repo, stdio: 'inherit' });

const made = readGlbParts(new Uint8Array(readFileSync(madePath)).buffer);
const sculpted = (name: string): BufferGeometry => {
  const part = made.get(name);
  if (!part) throw new Error(`Sculta made no '${name}'`);
  return part.geometry.clone().applyMatrix4(new Matrix4().compose(part.position, part.quaternion, part.scale));
};
const scene = new Scene();
let triangles = 0;
for (const { name, geometry } of [...wardrobeCase(sculpted), ...wardrobeGoods(), ...wardrobeDoors(sculpted)]) {
  const mesh = new Mesh(geometry);
  mesh.name = name;
  scene.add(mesh);
  const own = geometry.getIndex()!.count / 3;
  triangles += own;
  console.log(`  ${name}: ${own} triangles`);
}
console.log(`  in all: ${triangles} triangles`);

/** `GLTFExporter` reads its own `Blob` back through a `FileReader`, which Node has not got. */
class NodeFileReader {
  onloadend: (() => void) | null = null;
  result: ArrayBuffer | null = null;
  readAsArrayBuffer(blob: Blob): void {
    void blob.arrayBuffer().then((buffer) => {
      this.result = buffer;
      this.onloadend?.();
    });
  }
}
Object.assign(globalThis, { FileReader: NodeFileReader });
writeFileSync(glbPath, Buffer.from((await new GLTFExporter().parseAsync(scene, { binary: true })) as ArrayBuffer));
holdToBudget(glbPath);
