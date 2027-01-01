/**
 * **The park's dressing, put back round new paths**: trees, bushes, lamp posts,
 * fairy light poles and garden walls. What stands clear keeps its place; what is
 * in the way moves to the nearest good place, or goes; lamps follow the paths;
 * trees fill where paths were.
 */
import type { World } from '../../src/world/World.ts';
import { PLAYER_RADIUS } from '../../src/core/constants.ts';
import { BUSH_COLLIDER, WALL_HALF_WIDTH } from '../../src/world/Scenery.ts';
import { LAMP_RADIUS, LAMP_TOP } from '../../src/world/LampPosts.ts';
import { TREE_REACH, type TreeKind } from '../../src/world/treeModel.ts';
import { distanceToPath } from '../../src/world/pathGraph.ts';
import { terrainHeight } from '../../src/world/terrain.ts';
import type { PathEdge } from '../../src/world/paths.ts';
import { lampFits, lampSlots, slotCandidates } from '../../procgen/world/lampBuilder.ts';
import { POLE_PAVING_CLEARANCE } from '../../procgen/world/fairyPoleBuilder.ts';
import { WALL_PAVING_CLEARANCE, nearADoormat, plantableRefusal, runIsClear } from '../../procgen/world/sceneryBuilders.ts';
import { far, nearestOn, type Place, type Spot } from './pathRefine.mts';

export interface Dressing {
  readonly kind: 'tree' | 'bush' | 'lamp' | 'fairy light' | 'wooden wall' | 'stone wall';
  readonly x: number;
  readonly z: number;
  /** A wall's two ends. */
  readonly line?: readonly Spot[];
  readonly state: 'kept' | 'moved' | 'added' | 'gone';
  readonly from?: Spot;
}
interface Saved {
  readonly trees: readonly (readonly [number, number, TreeKind])[];
  readonly bushes: readonly (readonly [number, number])[];
  readonly lamps: readonly { readonly x: number; readonly z: number }[];
  readonly poles: readonly { readonly x: number; readonly z: number }[];
  readonly walls: readonly { readonly from: Spot; readonly to: Spot; readonly height: number; readonly kind: 'wood' | 'stone'; readonly piece: number }[];
}
export function savedDressing(features: { world: Record<string, unknown> }): Saved {
  const w = features.world as Record<string, readonly unknown[]>;
  const spots = (list: readonly unknown[]): { x: number; z: number }[] => list.flatMap((p) => (p && typeof p === 'object' && 'x' in p ? [p as { x: number; z: number }] : []));
  return {
    trees: (w.trees as unknown as readonly [number, number, TreeKind][]).filter(Array.isArray),
    bushes: (w.bushes as unknown as readonly [number, number][]).filter(Array.isArray),
    lamps: spots(w.lamps!),
    poles: (w.fairyPoles as unknown as readonly { slots: readonly unknown[] }[]).flatMap((s) => spots(s.slots)),
    walls: (w.walls as unknown as Saved['walls']).filter(Boolean),
  };
}

const KIND = { tree: /^tree$/, bush: /^bush$/, lamp: /^lamp post$/, 'fairy light': /^fairy light pole$/, 'wooden wall': /^wooden/, 'stone wall': /^stone garden wall/ } as const;
/** How far each may be moved. */
const MOVES = { tree: 12, bush: 8, 'fairy light': 4, wall: 14 } as const;
const TRUNK = 0.45;
const POLE = 0.12;

/** Everything as it stands today: for the map of today's park. */
export const asItStands = (saved: Saved): Dressing[] => [
  ...saved.trees.map(([x, z]): Dressing => ({ kind: 'tree', x, z, state: 'kept' })),
  ...saved.bushes.map(([x, z]): Dressing => ({ kind: 'bush', x, z, state: 'kept' })),
  ...saved.lamps.map(({ x, z }): Dressing => ({ kind: 'lamp', x, z, state: 'kept' })),
  ...saved.poles.map(({ x, z }): Dressing => ({ kind: 'fairy light', x, z, state: 'kept' })),
  ...saved.walls.map((w): Dressing => ({ kind: w.kind === 'wood' ? 'wooden wall' : 'stone wall', x: (w.from[0] + w.to[0]) / 2, z: (w.from[1] + w.to[1]) / 2, line: [w.from, w.to], state: 'kept' })),
];

/** The least each kind keeps off the paving in the park of today (asked before the new paths are laid). */
export function offPaving(saved: Saved): { tree: number; bush: number } {
  const least = (list: readonly (readonly [number, number, ...unknown[]])[]): number => Math.max(PLAYER_RADIUS, list.map(([x, z]) => distanceToPath(x, z)).sort((a, b) => a - b)[Math.floor(list.length * 0.02)] ?? 0);
  return { tree: least(saved.trees), bush: least(saved.bushes) };
}

/** Puts it all back round the paths now laid, solids and all. */
export function dress(world: World, saved: Saved, off: { tree: number; bush: number }, edges: readonly PathEdge[], lifted: readonly (readonly Spot[])[], places: readonly Place[]): Dressing[] {
  const { physics } = world;
  const out: Dressing[] = [];
  const takeAway = (kind: Dressing['kind'], spots: readonly Spot[]): void => {
    const all = new Map<number, Parameters<typeof physics.remove>[0]>();
    for (const [x, z] of spots) for (const c of physics.groundBlockers(x, z, 0.45, 2.5) ?? []) if (KIND[kind].test(physics.infoOf(c)?.what ?? '')) all.set(c.handle, c);
    for (const c of all.values()) physics.remove(c);
  };
  const stand = (what: string, [x, z]: Spot, radius: number, height: number): void => {
    physics.addStatic(physics.R.ColliderDesc.cylinder(height / 2 + 0.3, radius).setTranslation(x, terrainHeight(x, z) + height / 2 - 0.3, z), what);
    physics.flush();
  };
  const atAPlace = (x: number, z: number, reach: number): boolean => nearADoormat(x, z) || places.some((p) => far([p.x, p.z], [x, z]) < 2.5 + reach);
  function* round([x, z]: Spot, most: number): Generator<Spot> {
    for (let r = 0.5; r <= most; r += 0.5) { const n = Math.ceil(r * 5); for (let i = 0; i < n; i += 1) yield [x + Math.cos((i * 2 * Math.PI) / n) * r, z + Math.sin((i * 2 * Math.PI) / n) * r]; }
  }
  const nearest = (from: Spot, most: number, good: (p: Spot) => boolean): Spot | null => { for (const p of round(from, most)) if (good(p)) return p; return null; };

  // Garden walls first, the biggest: a piece moves as one.
  const pieces = new Map<number, Saved['walls'][number][]>();
  for (const w of saved.walls) pieces.set(w.piece, [...(pieces.get(w.piece) ?? []), w]);
  const samples = (a: Spot, b: Spot): Spot[] => { const n = Math.max(4, Math.ceil(far(a, b) / 0.4)); return Array.from({ length: n + 1 }, (_, i): Spot => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]); };
  const standing: { tree: { at: Spot; reach: number }[]; bush: Spot[] } = { tree: [], bush: [] };
  for (const piece of pieces.values()) {
    const kind = piece[0]!.kind === 'wood' ? ('wooden wall' as const) : ('stone wall' as const);
    const half = WALL_HALF_WIDTH[piece[0]!.kind];
    const put = (d: Spot, state: Dressing['state']): void => {
      for (const w of piece) {
        const line: Spot[] = [[w.from[0] + d[0], w.from[1] + d[1]], [w.to[0] + d[0], w.to[1] + d[1]]];
        const mid = (l: readonly Spot[]): Spot => [(l[0]![0] + l[1]![0]) / 2, (l[0]![1] + l[1]![1]) / 2];
        const [x, z] = mid(line);
        out.push({ kind, x, z, line, state, ...(state === 'moved' ? { from: mid([w.from, w.to]) } : {}) });
      }
    };
    if (piece.every((w) => samples(w.from, w.to).every(([x, z]) => distanceToPath(x, z) >= WALL_PAVING_CLEARANCE))) { put([0, 0], 'kept'); continue; }
    takeAway(kind, piece.flatMap((w) => samples(w.from, w.to)));
    const d = nearest([0, 0], MOVES.wall, ([dx, dz]) => piece.every((w) => {
      const [a, b]: [Spot, Spot] = [[w.from[0] + dx, w.from[1] + dz], [w.to[0] + dx, w.to[1] + dz]];
      return runIsClear(a[0], a[1], b[0], b[1]) && samples(a, b).every(([x, z]) => !atAPlace(x, z, half) && physics.groundClear(x, z, half + PLAYER_RADIUS * 2, w.height));
    }));
    if (!d) { put([0, 0], 'gone'); continue; }
    put(d, 'moved');
    for (const w of piece) for (const [x, z] of samples(w.from, w.to)) stand(kind === 'wooden wall' ? 'wooden garden wall' : 'stone garden wall', [x + d[0], z + d[1]], half, w.height);
  }
  // Trees, and bushes.
  const treeGood = (p: Spot, reach: number): boolean => plantableRefusal(p[0], p[1], Math.min(reach, 2.6)) === null && !atAPlace(p[0], p[1], 0) && standing.tree.every((t) => far(t.at, p) > t.reach + reach) && physics.groundClear(p[0], p[1], TRUNK + PLAYER_RADIUS * 2, 4);
  const moving: { at: Spot; kind: TreeKind }[] = [];
  for (const [x, z, kind] of saved.trees) {
    if (distanceToPath(x, z) >= off.tree) { standing.tree.push({ at: [x, z], reach: TREE_REACH[kind] }); out.push({ kind: 'tree', x, z, state: 'kept' }); } else { moving.push({ at: [x, z], kind }); takeAway('tree', [[x, z]]); }
  }
  for (const { at, kind } of moving) {
    const reach = TREE_REACH[kind];
    const to = nearest(at, MOVES.tree, (p) => treeGood(p, reach));
    if (!to) { out.push({ kind: 'tree', x: at[0], z: at[1], state: 'gone' }); continue; }
    standing.tree.push({ at: to, reach });
    stand('tree', to, TRUNK, 3);
    out.push({ kind: 'tree', x: to[0], z: to[1], state: 'moved', from: at });
  }
  for (const line of lifted) for (let i = 4; i < line.length; i += 8) {
    const p = line[i]!;
    if (!treeGood(p, 3)) continue;
    standing.tree.push({ at: p, reach: 3 });
    stand('tree', p, TRUNK, 3);
    out.push({ kind: 'tree', x: p[0], z: p[1], state: 'added' });
  }
  const shifting: Spot[] = [];
  for (const [x, z] of saved.bushes) {
    const clear = distanceToPath(x, z) >= off.bush && !standing.tree.some((t) => t.reach === 3 && far(t.at, [x, z]) < 1.5);
    if (clear) { standing.bush.push([x, z]); out.push({ kind: 'bush', x, z, state: 'kept' }); } else { shifting.push([x, z]); takeAway('bush', [[x, z]]); }
  }
  for (const at of shifting) {
    const to = nearest(at, MOVES.bush, (p) => plantableRefusal(p[0], p[1], off.bush) === null && !atAPlace(p[0], p[1], 0) && standing.bush.every((b) => far(b, p) > BUSH_COLLIDER * 2) && standing.tree.every((t) => far(t.at, p) > t.reach + BUSH_COLLIDER) && physics.groundClear(p[0], p[1], BUSH_COLLIDER, 1.3));
    if (!to) { out.push({ kind: 'bush', x: at[0], z: at[1], state: 'gone' }); continue; }
    standing.bush.push(to);
    stand('bush', to, 0.15, 1);
    out.push({ kind: 'bush', x: to[0], z: to[1], state: 'moved', from: at });
  }
  // Fairy lights.
  for (const { x, z } of saved.poles) {
    if (distanceToPath(x, z) >= POLE_PAVING_CLEARANCE - 0.05) { out.push({ kind: 'fairy light', x, z, state: 'kept' }); continue; }
    takeAway('fairy light', [[x, z]]);
    const to = nearest([x, z], MOVES['fairy light'], ([a, b]) => distanceToPath(a, b) >= POLE_PAVING_CLEARANCE && !atAPlace(a, b, 0) && physics.groundClear(a, b, POLE + 0.8, 3));
    if (to) stand('fairy light pole', to, POLE, 3);
    out.push(to ? { kind: 'fairy light', x: to[0], z: to[1], state: 'moved', from: [x, z] } : { kind: 'fairy light', x, z, state: 'gone' });
  }
  // Lamps, last as in the game: one that lights a path stays; the others go to the empty spots along the new ones.
  const slots = lampSlots(edges.filter((e) => e.paved).map((e) => e.route));
  const spots = slots.map((s) => [...slotCandidates(s)]);
  const filled = new Set<number>();
  const lamps: Spot[] = [];
  const spare: Spot[] = [];
  for (const { x, z } of saved.lamps) {
    const d = distanceToPath(x, z);
    if (d >= LAMP_RADIUS && d < 4.5) {
      lamps.push([x, z]);
      out.push({ kind: 'lamp', x, z, state: 'kept' });
      spots.forEach((s, i) => { if (nearestOn([s], [x, z]).off < 5) filled.add(i); });
    } else { spare.push([x, z]); takeAway('lamp', [[x, z]]); }
  }
  spots.forEach((s, i) => {
    if (filled.has(i)) return;
    const at = s.find(([x, z]) => lampFits(x, z, lamps, physics));
    if (!at) return;
    lamps.push(at);
    stand('lamp post', at, LAMP_RADIUS, LAMP_TOP);
    const k = spare.map((p, n) => ({ n, off: far(p, at) })).sort((a, b) => a.off - b.off)[0];
    if (k) out.push({ kind: 'lamp', x: at[0], z: at[1], state: 'moved', from: spare.splice(k.n, 1)[0]! });
    else out.push({ kind: 'lamp', x: at[0], z: at[1], state: 'added' });
  });
  for (const [x, z] of spare) out.push({ kind: 'lamp', x, z, state: 'gone' });
  return out;
}
