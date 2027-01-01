import { BufferAttribute, BufferGeometry, Group, Mesh, Vector3 } from 'three';
import kerbStonesUrl from '../art/assets/kerbStones.glb?later&url';
import { readGlbParts } from '../art/style/glb';
import { modelPart } from '../core/modelFile';
import { LEVEL_SLACK, NOT_IN_SHADOW_MAP } from '../core/detail';
import { CULLS_ITSELF } from './cullSquares';
import type { KerbRun } from './kerbLine';
import { KERB_BASE, KERB_GAP, KERB_STONE, KERB_TOP, KERB_WIDTH } from './kerbSize';
import { JOINT_SHADE, kerbAt, kerbHeight, kerbStoneMaterial, STONE_SHADES, stonesOf, type KerbStone } from './kerbStones';
import { terrainHeight, terrainNormal } from './terrain';

/** The stones as modelled (`art/sculta/kerb_stones.sculta`): the park opens without them, and has the bar (`kerbStones.ts`) until they come. */
export const KERB_STONES_GLB = modelPart("the paths' kerb stones", kerbStonesUrl);

/** The stones are laid in squares this wide, metres. */
const SQUARE = 12;
/** Squares nearer her than this have their stones, metres: past what the picture shows at its ordinary size… */
const NEAR = 28;
/** …and further than this, they are let go of. */
const FAR = 36;
/** A stone shorter than this on the page, in its pixels, is as good as a picture of one: the smooth bar is drawn alone (`kerbStones.ts`). */
const STONE_PX = 27;

interface Shape {
  readonly at: Float32Array;
  readonly normal: Float32Array;
  readonly index: readonly number[];
}

/** **The modelled stones round her**: a square of them at a time, made as she comes near. */
export class KerbNear {
  readonly group = new Group();
  private readonly squares = new Map<string, { readonly x: number; readonly z: number; readonly stones: KerbStone[]; mesh: Mesh | null }>();
  private shapes: readonly Shape[] | null = null;

  constructor(runs: readonly KerbRun[]) {
    this.group.name = 'kerb-stones';
    this.group.userData[CULLS_ITSELF] = 'kerb stones: a square at a time, made round her';
    for (const run of runs) {
      for (const stone of stonesOf(run)) {
        const { x, z } = kerbAt(run, (stone.from + stone.to) / 2);
        const [i, j] = [Math.floor(x / SQUARE), Math.floor(z / SQUARE)];
        const key = `${i},${j}`;
        let square = this.squares.get(key);
        if (!square) this.squares.set(key, (square = { x: (i + 0.5) * SQUARE, z: (j + 0.5) * SQUARE, stones: [], mesh: null }));
        square.stones.push(stone);
      }
    }
  }

  /** The squares round `at`, where a metre covers `metre` of the page's pixels; no more than one is made a frame. */
  update(at: Vector3, metre: number): void {
    this.group.visible = KERB_STONE * metre >= (this.group.visible ? STONE_PX / LEVEL_SLACK : STONE_PX);
    if (!this.group.visible) return;
    const file = KERB_STONES_GLB.loaded;
    if (!file) return;
    this.shapes ??= shapesOf(file.bytes());
    let next: { square: { mesh: Mesh | null; stones: KerbStone[] }; far: number } | null = null;
    for (const square of this.squares.values()) {
      const far = Math.max(Math.abs(square.x - at.x), Math.abs(square.z - at.z)) - SQUARE / 2;
      if (square.mesh && far > FAR) {
        square.mesh.removeFromParent();
        square.mesh.geometry.dispose();
        square.mesh = null;
      } else if (!square.mesh && far < NEAR && far < (next?.far ?? Infinity)) next = { square, far };
    }
    if (next) this.group.add((next.square.mesh = laidStones(next.square.stones, this.shapes)));
  }
}

function shapesOf(bytes: ArrayBuffer): Shape[] {
  return [...readGlbParts(bytes).values()].map(({ geometry, position }) => {
    geometry.translate(position.x, position.y, position.z);
    const at = geometry.getAttribute('position').array as Float32Array;
    const all = geometry.index!.array;
    const index: number[] = [];
    // Nobody sees its underside.
    for (let t = 0; t < all.length; t += 3) {
      const corners = [all[t]!, all[t + 1]!, all[t + 2]!];
      // The other way about: laid, out is on the other hand from along than as modelled.
      if (corners.some((i) => at[i * 3 + 1]! > 1e-3 - KERB_BASE)) index.push(...corners.reverse());
    }
    return { at, normal: geometry.getAttribute('normal').array as Float32Array, index };
  });
}

/** One mesh of `stones`, each bent to the length of kerb it covers. */
function laidStones(stones: readonly KerbStone[], shapes: readonly Shape[]): Mesh {
  const shapeOf = ({ number, run }: KerbStone): Shape => shapes[(number * 7 + run.points.length + (number >> 2)) % shapes.length]!;
  const count = stones.reduce((sum, stone) => sum + shapeOf(stone).at.length / 3, 0);
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const colour = new Float32Array(count * 3);
  const index: number[] = [];
  const up = new Vector3();
  let first = 0;
  for (const stone of stones) {
    const { run, from, to } = stone;
    const shape = shapeOf(stone);
    const shade = STONE_SHADES[stone.number % STONE_SHADES.length]!;
    const [start, end] = [from + KERB_GAP / 2, to - KERB_GAP / 2];
    const ends = [kerbAt(run, start), kerbAt(run, (start + end) / 2), kerbAt(run, end)] as const;
    // The lawn at its two sides, at each end.
    const lawn = [ends[0], ends[2]].map((at) => [terrainHeight(at.x, at.z), terrainHeight(at.x + at.outX, at.z + at.outZ)] as const);
    terrainNormal(ends[1].x, ends[1].z, up);
    const vertices = shape.at.length / 3;
    // Its corners stand in a few rows across the kerb.
    const rows = new Map<number, { at: ReturnType<typeof kerbAt>; tall: number }>();
    for (let i = 0; i < vertices; i += 1) {
      const t = shape.at[i * 3]! / KERB_STONE;
      const out = shape.at[i * 3 + 2]! / KERB_WIDTH;
      const h = shape.at[i * 3 + 1]!;
      let across = rows.get(t);
      if (!across) {
        const along = start + (end - start) * t;
        rows.set(t, (across = { at: kerbAt(run, along), tall: kerbHeight(run, along) / KERB_TOP }));
      }
      const { at, tall } = across;
      const row = (first + i) * 3;
      const low = lawn[0]![0] + (lawn[1]![0] - lawn[0]![0]) * t;
      const side = lawn[0]![1] + (lawn[1]![1] - lawn[0]![1]) * t;
      position[row] = at.x + at.outX * out;
      position[row + 1] = low + (side - low) * out + (h > 0 ? h * tall : h);
      position[row + 2] = at.z + at.outZ * out;
      // Turned with the kerb: along it, up, and out.
      const long = Math.hypot(at.outX, at.outZ) || 1;
      const [ox, oz] = [at.outX / long, at.outZ / long];
      const [n0, n1, n2] = [shape.normal[i * 3]!, shape.normal[i * 3 + 1]!, shape.normal[i * 3 + 2]!];
      (Math.abs(n0) > 0.7 ? JOINT_SHADE : shade).toArray(colour, row);
      up.toArray(normal, row);
      normal[row] = normal[row]! * n1 - oz * n0 + ox * n2;
      normal[row + 1] = normal[row + 1]! * n1;
      normal[row + 2] = normal[row + 2]! * n1 + ox * n0 + oz * n2;
    }
    for (const i of shape.index) index.push(first + i);
    first += vertices;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  geometry.setAttribute('color', new BufferAttribute(colour, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  const mesh = new Mesh(geometry, kerbStoneMaterial());
  mesh.name = 'kerb-stones-square';
  mesh.receiveShadow = true;
  mesh.userData[NOT_IN_SHADOW_MAP] = true;
  return mesh;
}
