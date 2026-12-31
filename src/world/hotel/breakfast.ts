import { BufferAttribute, BufferGeometry, Mesh, type Group } from 'three';
import { createBreakfastBowl, type BreakfastKind, type HotelKit } from '../../art/models/hotelAssets';
import { simplifyWithin } from '../../core/instancedLod';
import { solid } from '../../art/style/materials';
import { foods } from '../../entities/food';

/** There is a bowl at every place, so each is thinned by a pixel or two, in metres. */
const THINNED = 0.005;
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

export function layBreakfast(shared: HotelKit, kind: BreakfastKind): Breakfast {
  const { root } = createBreakfastBowl(shared, kind);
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

/** A heart is a tube bent round, {@link ROUND} places along it and {@link SIDES} corners at each: these are the ones kept. */
const ROUND = 12;
const SIDES = 5;
const KEPT_ROUND = [0, 1, 2, 3, 6, 9, 10, 11] as const;
const KEPT_SIDES = [0, 2, 3] as const;

/** The hearts, drawn with fewer sides; null for anything else. */
function fewerSided(from: BufferGeometry): BufferGeometry | null {
  const position = from.getAttribute('position');
  const places = [...new Map(Array.from({ length: position.count }, (_, i) => {
    const at = [position.getX(i), position.getY(i), position.getZ(i)] as const;
    return [at.map((v) => v.toFixed(4)).join(), at] as const;
  })).values()];
  if (places.length % (ROUND * SIDES) !== 0) return null;
  const corners: number[] = [];
  for (let heart = 0; heart < places.length; heart += ROUND * SIDES) {
    const at = (round: number, side: number): readonly number[] =>
      places[heart + KEPT_ROUND[round % KEPT_ROUND.length]! * SIDES + KEPT_SIDES[side % KEPT_SIDES.length]!]!;
    KEPT_ROUND.forEach((_, r) => KEPT_SIDES.forEach((__, s) => {
      const [a, b, c, d] = [at(r, s), at(r + 1, s), at(r + 1, s + 1), at(r, s + 1)];
      corners.push(...a, ...b, ...c, ...a, ...c, ...d);
    }));
  }
  return new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(corners), 3));
}

/** Its separate pieces in order, the lowest first; where each one ends in the index is `userData.ends`. */
function topLast(whole: BufferGeometry): BufferGeometry {
  const bare = whole.clone().deleteAttribute('normal');
  const from = fewerSided(bare) ?? simplifyWithin(bare, THINNED, false) ?? bare;
  from.computeVertexNormals();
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
