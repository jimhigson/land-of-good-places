/** SPIKE: what does seed 5's collision world hold? Counts by shape and flag. */
import '../headless-canvas.mjs';
import { buildHeadlessPark } from '../park-harness.mts';
import { spaceAt } from '../../src/world/spaces.ts';

const park = buildHeadlessPark();
const collision = park.world.collision;
const counts = new Map<string, number>();
const bump = (k: string): void => void counts.set(k, (counts.get(k) ?? 0) + 1);
let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
collision.forEachRawSolid((raw) => {
  const s = raw.solid;
  bump(`shape:${raw.shape}`);
  bump(`space:${spaceAt(raw.shape === 'circle' ? (s as any).x : raw.shape === 'wall' ? (s as any).x1 : (s as any).cx, raw.shape === 'circle' ? (s as any).z : raw.shape === 'wall' ? (s as any).z1 : (s as any).cz)}`);
  if (s.moving) bump('moving');
  if (s.shearX !== 0 || s.shearZ !== 0) bump('sheared');
  if (!s.topIsAbsolute) bump('relativeTop');
  if (!Number.isFinite(s.topHeight)) bump('infiniteTop');
  if (Number.isFinite(s.baseHeight)) bump('banded');
  if (!Number.isNaN(s.topHalf)) bump('narrowTop');
  if (s.topSlope) bump('topSlope');
  if (!Number.isNaN(s.slopeX)) bump('planeTop');
  if (s.autoHoppable) bump('autoHoppable');
  if (raw.shape === 'circle') { const c = s as any; if (spaceAt(c.x, c.z) === 'garden') { minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x); minZ = Math.min(minZ, c.z); maxZ = Math.max(maxZ, c.z); } }
});
console.log([...counts.entries()].sort().map(([k, v]) => `${k}=${v}`).join('\n'));
console.log('garden circle extent', { minX, maxX, minZ, maxZ });
console.log('build ms', park.buildMs.toFixed(0));
