import { BufferAttribute, Mesh, type BufferGeometry, type Group } from 'three';
import { createBreakfastBowl, type BreakfastKind } from '../../art/models/hotelAssets';
import { solid } from '../../art/style/materials';
import { foods } from '../../entities/food';

/** Spoonfuls in a bowl (`breakfast.*` in `art/models/foods.ts`). */
const SPOONFULS = 4;

/**
 * A bowl that empties as it is eaten: hearts and squares go a few at a time,
 * the top ones first, and yoghurt stands lower after each spoonful.
 */
export interface Breakfast {
  readonly root: Group;
  eaten(spoonfuls: number): void;
}

export function layBreakfast(kind: BreakfastKind): Breakfast {
  const { root } = createBreakfastBowl(kind);
  const inIt: Mesh[] = [];
  root.traverse((part) => {
    if (part instanceof Mesh && !part.name.endsWith('-bowl')) inIt.push(part);
  });
  if (kind !== 'yoghurt') {
    for (const mesh of inIt) mesh.geometry = topLast(mesh.geometry as BufferGeometry);
    return {
      root,
      eaten(spoonfuls) {
        for (const mesh of inIt) {
          const ends = mesh.geometry.userData.ends as readonly number[];
          const left = Math.ceil(ends.length * (1 - spoonfuls / SPOONFULS));
          mesh.visible = left > 0;
          mesh.geometry.setDrawRange(0, ends[left - 1] ?? 0);
        }
      },
    };
  }
  const kit = foods();
  const level = kit && solid(new Mesh(undefined, kit.paint));
  if (level) root.add(level);
  return {
    root,
    eaten(spoonfuls) {
      const shape = spoonfuls > 0 ? (kit?.yoghurt(spoonfuls) ?? null) : null;
      for (const mesh of inIt) mesh.visible = spoonfuls === 0;
      if (!level) return;
      level.visible = shape !== null;
      if (shape) level.geometry = shape;
    },
  };
}

/** Its separate pieces in order, the lowest first; where each one ends in the index is `userData.ends`. */
function topLast(from: BufferGeometry): BufferGeometry {
  const position = from.getAttribute('position');
  const index = Array.from({ length: from.index?.count ?? position.count }, (_, i) => from.index?.getX(i) ?? i);
  // Corners in one place are one corner, whatever their normals.
  const piece = new Map<string, string>();
  const find = (key: string): string => {
    let at = key;
    while (piece.get(at) !== at) at = piece.get(at)!;
    return at;
  };
  const keys = index.map((i) => [position.getX(i), position.getY(i), position.getZ(i)].map((v) => v.toFixed(4)).join());
  for (const key of keys) piece.set(key, key);
  for (let i = 0; i < keys.length; i += 3) for (const k of [1, 2]) piece.set(find(keys[i + k]!), find(keys[i]!));
  const pieces = new Map<string, { corners: number[]; top: number }>();
  index.forEach((corner, i) => {
    const key = find(keys[i]!);
    const one = pieces.get(key) ?? { corners: [], top: -Infinity };
    one.corners.push(corner);
    one.top = Math.max(one.top, position.getY(corner));
    pieces.set(key, one);
  });
  const sorted = [...pieces.values()].sort((a, b) => a.top - b.top);
  const geometry = from.clone();
  geometry.setIndex(new BufferAttribute(new Uint16Array(sorted.flatMap((one) => one.corners)), 1));
  let end = 0;
  geometry.userData.ends = sorted.map((one) => (end += one.corners.length));
  return geometry;
}
