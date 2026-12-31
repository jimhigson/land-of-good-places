import { BufferAttribute, BufferGeometry, Color, Mesh, type MeshToonMaterial } from 'three';
import { toonMaterial } from '../art/style/materials';
import { PATH_SURFACE_LIFT } from '../core/constants';
import { smoothstep } from '../core/mathUtils';
import { PALETTE } from '../core/palette';
import { NOT_IN_SHADOW_MAP } from '../core/detail';
import type { KerbPoint, KerbRun } from './kerbLine';
import { KERB_STONE, KERB_TOP, KERB_WIDTH } from './kerbSize';
import { linedPath } from './pathSurface';
import { terrainHeight } from './terrain';

/**
 * **The kerb along the paths' edges**, laid on the lines `kerbLine.ts` finds.
 * Jim, 31 Dec 2026: *"let's make these modelled in-world and solid, and raised
 * for real, not just drawn as raised"*. Three things from the one line:
 *
 * - {@link kerbStrip}: the whole park's kerb as one long plain bar.
 *   It is all there is of it far away, and what fills the joints between the stones close to;
 * - the modelled stones round her (`kerbNear.ts`), bent along the same line, a
 *   little prouder than the bar on every side;
 * - {@link kerbUnderfoot}: what feet meet, one long low hump.
 */

/** A kerb comes down to the paving over this much of its end, metres, so nothing is caught on it. */
const EASES_OVER = 0.7;
/** …and is this high there: just over the paving's edge. */
const END_TOP = 0.065;
/** How far the bar is inside the stones laid over it, metres. */
const INSIDE = 0.022;
/** …and how far under their tops. */
const UNDER_TOPS = 0.034;

/** One stone: the part of a run it covers. */
export interface KerbStone {
  readonly run: KerbRun;
  readonly from: number;
  readonly to: number;
  /** Which it is of the run's, counted from its start. */
  readonly number: number;
}

/** A run cut into stones, with a joint at every corner. */
export function stonesOf(run: KerbRun): KerbStone[] {
  const stones: KerbStone[] = [];
  let from = 0;
  for (const to of [...run.points.filter((p) => p.corner).map((p) => p.along), run.long]) {
    const count = Math.round((to - from) / KERB_STONE);
    if (count < 1) continue;
    for (let i = 0; i < count; i += 1) stones.push({ run, from: from + ((to - from) * i) / count, to: from + ((to - from) * (i + 1)) / count, number: stones.length });
    from = to;
  }
  return stones;
}

/** How high the kerb stands over the lawn, `along` a run. */
export function kerbHeight({ long, closed }: KerbRun, along: number): number {
  return closed ? KERB_TOP : END_TOP + (KERB_TOP - END_TOP) * smoothstep(0, EASES_OVER, Math.min(along, long - along));
}

/** The place `along` a run, between two of its points. */
export function kerbAt({ points }: KerbRun, along: number): Pick<KerbPoint, 'x' | 'z' | 'outX' | 'outZ'> {
  let [low, high] = [0, points.length - 1];
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (points[middle]!.along <= along) low = middle;
    else high = middle;
  }
  const [a, b] = [points[low]!, points[high]!];
  const t = Math.max(0, Math.min(1, (along - a.along) / (b.along - a.along || 1)));
  const mix = (from: number, to: number): number => from + (to - from) * t;
  return { x: mix(a.x, b.x), z: mix(a.z, b.z), outX: mix(a.outX, b.outX), outZ: mix(a.outZ, b.outZ) };
}

/** So much of the way from the path's border to its sand. */
const shade = (sand: number, of: number = PALETTE.pathSand): Color => new Color(PALETTE.pathEdge).lerp(new Color(of), sand);
/** The shades the stones are laid in, by turns, all between the path's own two. */
const SANDY = [0, 0.55, 0.2, 0.8] as const;
export const STONE_SHADES: readonly Color[] = SANDY.map((sand) => shade(sand));
/** The sides of a joint. */
export const JOINT_SHADE = shade(1, PALETTE.pathSandDark);
/** The bar's: the stones' mean, so the kerb far away and near are one colour. */
const BAR_SHADE = shade(SANDY.reduce<number>((sum, sand) => sum + sand, 0) / SANDY.length);

let material: MeshToonMaterial | null = null;
/** What the bar and the stones are both made of. No picture on it: a joint is a real gap, and nothing thin is painted to flicker far away. */
export function kerbStoneMaterial(): MeshToonMaterial {
  if (!material) {
    material = linedPath(toonMaterial(0xffffff), 'kerb');
    material.vertexColors = true;
  }
  return material;
}

/** Corners across the kerb: how far out, as a share of its width, and how far up. */
type Section = readonly (readonly [out: number, up: number])[];

/** How high the bar's ledge under the paving's edge is, metres: over a centimetre from it, and from the flat border where the two pass. */
const LEDGE = 0.042;

/** The ground may be this far off a straight between two of the bar's corners, metres. */
const OFF_GROUND = 0.008;

/** `stations` along a run, and more between them wherever the ground turns. */
function onTheGround(run: KerbRun, stations: readonly number[]): number[] {
  const lawn = (along: number): [number, number] => {
    const { x, z, outX, outZ } = kerbAt(run, along);
    return [terrainHeight(x, z), terrainHeight(x + outX, z + outZ)];
  };
  const out: number[] = [];
  const between = (a: number, atA: [number, number], b: number, atB: [number, number]): void => {
    if (b - a > 0.3) {
      let worst = { off: OFF_GROUND, at: 0, lawn: atA };
      for (const t of [0.5, 0.25, 0.75]) {
        const along = a + (b - a) * t;
        const here = lawn(along);
        const off = Math.max(...[0, 1].map((side) => Math.abs(here[side]! - atA[side]! - (atB[side]! - atA[side]!) * t)));
        if (off > worst.off) worst = { off, at: along, lawn: here };
      }
      if (worst.at > 0) {
        between(a, atA, worst.at, worst.lawn);
        between(worst.at, worst.lawn, b, atB);
        return;
      }
    }
    out.push(b);
  };
  let before = lawn(stations[0]!);
  out.push(stations[0]!);
  for (let i = 1; i < stations.length; i += 1) {
    const here = lawn(stations[i]!);
    between(stations[i - 1]!, before, stations[i]!, here);
    before = here;
  }
  return out;
}

/** `section` swept along every run, each of its sides a flat face with corners of its own if `faced`. */
function swept(runs: readonly KerbRun[], sectionAt: (run: KerbRun, along: number) => Section, faced: boolean): BufferGeometry {
  const positions: number[] = [];
  const index: number[] = [];
  for (const run of runs) {
    // The points, and where the height eases: straight between any two.
    const eases = run.closed ? [] : [0.2, 0.4, EASES_OVER].flatMap((s) => [s, run.long - s]);
    const stations = onTheGround(run, [...new Set([...run.points.map((p) => p.along), ...eases.filter((s) => s > 0.02 && s < run.long - 0.02)])].sort((a, b) => a - b));
    let before = -1;
    let corners = 0;
    for (const along of stations) {
      const { x, z, outX, outZ } = kerbAt(run, along);
      const section = sectionAt(run, along);
      const here = positions.length / 3;
      const row = faced ? section.flatMap((corner, i) => (i === 0 || i === section.length - 1 ? [corner] : [corner, corner])) : section;
      corners = row.length;
      for (const [out, up] of row) {
        const [px, pz] = [x + outX * out, z + outZ * out];
        positions.push(px, terrainHeight(px, pz) + up, pz);
      }
      if (before >= 0) {
        for (let i = 0; i + 1 < corners; i += faced ? 2 : 1) {
          const [a, b, c, d] = [before + i, before + i + 1, here + i, here + i + 1];
          index.push(a, c, b, b, c, d);
        }
      }
      // Its two ends.
      if (faced && !run.closed && (before < 0 || along === stations.at(-1))) {
        const end = positions.length / 3;
        for (const i of [0, 1, 3, 5]) {
          positions.push(...positions.slice((here + i) * 3, (here + i) * 3 + 3));
          }
        index.push(...(before < 0 ? [end, end + 1, end + 2, end, end + 2, end + 3] : [end, end + 2, end + 1, end, end + 3, end + 2]));
      }
      before = here;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(index);
  return geometry;
}

/** The whole park's kerb as a bar. */
export function kerbStrip(runs: readonly KerbRun[]): Mesh<BufferGeometry, MeshToonMaterial> {
  const inside = INSIDE / KERB_WIDTH;
  const geometry = swept(runs, (run, along) => {
    const top = kerbHeight(run, along) - UNDER_TOPS;
    // A ledge in under the paving, wider at a corner, so no lawn shows between the two.
    const foot = run.points.some((p) => p.corner && Math.abs(p.along - along) < 1e-6) ? 0.07 : 0.03;
    return [[-foot / KERB_WIDTH, LEDGE], [0.006 / KERB_WIDTH, LEDGE], [2 * inside, top], [1 - 2 * inside, top], [1 - inside, -0.06]];
  }, true);
  geometry.computeVertexNormals();
  const colour = new Float32Array(geometry.getAttribute('position').count * 3);
  for (let i = 0; i < colour.length; i += 3) BAR_SHADE.toArray(colour, i);
  geometry.setAttribute('color', new BufferAttribute(colour, 3));
  const mesh = new Mesh(geometry, kerbStoneMaterial());
  mesh.name = 'kerb-strip';
  mesh.receiveShadow = true;
  mesh.userData[NOT_IN_SHADOW_MAP] = true;
  return mesh;
}

/**
 * **The hump feet meet**: how far from the paving's edge, metres, out over the
 * lawn, and how high there, as a share of the stones' height. Rounded, so a
 * walk goes up and over it without a hitch, and no steeper than anybody walks
 * without slowing.
 */
const HUMP: readonly (readonly [out: number, share: number])[] = [[0.02, 0.77], [0.1, 0.93], [0.18, 0.93], [0.28, 0.73], [0.41, 0.32]];
/** Where it starts, in over the paving, and ends, out on the lawn, metres. */
const HUMP_FROM = -0.18;
const HUMP_PAVING = -0.08;
const HUMP_TO = 0.55;

/** What feet meet along the kerb: up over it from the paving's edge and down to the lawn, with no step in it. */
export function kerbUnderfoot(runs: readonly KerbRun[]): BufferGeometry {
  return swept(runs, (run, along) => {
    const top = kerbHeight(run, along);
    const paving = PATH_SURFACE_LIFT - 0.005;
    const at = (out: number, up: number): readonly [number, number] => [out / KERB_WIDTH, up];
    return [at(HUMP_FROM, paving), at(HUMP_PAVING, paving + (top - paving) * 0.2), ...HUMP.map(([out, share]) => at(out, share * top)), at(HUMP_TO, -0.005)];
  }, false);
}
