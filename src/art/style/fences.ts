import { type BufferGeometry, type MeshToonMaterial } from 'three';
import { pinkStoneTexture, woodTexture } from '../../core/textures';
import { PALETTE } from '../../core/palette';
import { toonMaterial, type ToonOptions } from './materials';
import { blocked, boarded, BOARDS_Y, planked, STONE_REPEATS } from './planks';

/**
 * **The park's fences and walls told by light and shade, as its platforms are** (Jim, 31 December 2026: *"experiment with
 * the fences in the park using the same shading instead of a flat texture"*). An experiment: `?fences=drawn` has the drawn
 * textures back, to set beside it.
 */
const drawn = typeof location !== 'undefined' && new URLSearchParams(location.search).get('fences') === 'drawn';

/** A tall wooden wall's upright boards, on a geometry whose `uv` is right for the drawn texture. */
export function fenceBoards(): MeshToonMaterial {
  return drawn ? toonMaterial(0xffffff, { map: woodTexture(1, 1) }) : planked(toonMaterial(PALETTE.wood));
}
export function layFenceBoards(geometry: BufferGeometry): void {
  if (!drawn) boarded(geometry, BOARDS_Y);
}

/** A round post: one board's grain, up it. Its two halves are alike, so there is no seam. */
export function fencePosts(): MeshToonMaterial {
  return drawn ? toonMaterial(PALETTE.woodDark) : planked(toonMaterial(PALETTE.woodDark));
}
export function layFencePost(geometry: BufferGeometry, tall: number): void {
  if (drawn) return;
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, 0.2 + uv.getY(i) * Math.min(tall, 2.2), 0.03 + 0.17 * Math.abs(uv.getX(i) * 2 - 1));
}

/** The pink stone of the boundary and of the low walls. */
export function wallStone(options: ToonOptions = {}): MeshToonMaterial {
  return drawn ? toonMaterial(0xffffff, { map: pinkStoneTexture(1, 1), ...options }) : blocked(toonMaterial(PALETTE.stonePink, options));
}
/** For a stone box whose `uv` counts drawn tiles `wide` by `tall` metres: counts the blocks' own. */
export function layWallStone(geometry: BufferGeometry, wide: number, tall: number): void {
  if (drawn) return;
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, (uv.getX(i) * wide) / STONE_REPEATS.wide, (uv.getY(i) * tall) / STONE_REPEATS.tall);
}
