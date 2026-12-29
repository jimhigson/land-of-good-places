import type { ParkFile } from './parkFile';
import type { RouteDefinition } from '../paths';
import type { Vector3 } from 'three';
import { GROUND_SPHERE_RADIUS } from '../parkSize';
import { terrainHeight } from '../terrain';
import type { ParkLayout } from '../parkLayout';

/**
 * **TEMPORARY: a park solved before the ground had hills, lifted onto them.**
 *
 * `parks/5.json` was solved on the ball with ripples of half a metre, and keeps
 * a few heights as plain world `y`: the Sky Cruiser's rails, the slide's chute
 * and its legs. Each is moved by as much as the ground under it was, so it
 * stands as far over the ground as it did — and over the castle, its station
 * and the ball pit by as much as *they* were moved, all of a piece. **Goes with
 * the next solve of the park**, whose heights are on the hills already.
 */
function oldGround(x: number, z: number): number {
  const waves =
    (Math.sin(x * 0.055) * Math.cos(z * 0.048) * 0.62 +
      Math.sin(x * 0.108 + 1.7) * Math.sin(z * 0.094 - 0.6) * 0.3 +
      Math.cos((x + z) * 0.031) * 0.34) *
    0.55;
  const rise = Math.sqrt(Math.max(0, GROUND_SPHERE_RADIUS * GROUND_SPHERE_RADIUS - x * x - z * z));
  return waves * (rise / GROUND_SPHERE_RADIUS) + rise - GROUND_SPHERE_RADIUS;
}

let whole: { x: number; z: number; reach: number; by: number }[] = [];

export function bindWholeLifts(layout: ParkLayout): void {
  whole = ['building', 'cruiserStation', 'ballPit'].map((id) => {
    const { x, z, boundingRadius } = layout.entries.get(id)!;
    return { x, z, reach: boundingRadius, by: terrainHeight(x, z) - oldGround(x, z) };
  });
}

/** How far up the ground under `(x, z)` went. */
export function liftAt(x: number, z: number): number {
  let left = 1;
  let weights = 0;
  let sum = 0;
  for (const w of whole) {
    const d = Math.max(0, Math.hypot(x - w.x, z - w.z) - w.reach);
    if (d <= 0) return w.by;
    const t = Math.max(0, 1 - d / 14);
    const near = t * t * (3 - 2 * t);
    left *= 1 - near;
    weights += near / d;
    sum += (near / d) * w.by;
  }
  const own = terrainHeight(x, z) - oldGround(x, z);
  return weights > 0 ? own * left + (sum / weights) * (1 - left) : own;
}

export function lifted(points: Vector3[]): Vector3[] {
  for (const p of points) p.y += liftAt(p.x, p.z);
  return points;
}

/** The posts under the cruiser and the slide, stood on the ground as it now is and as tall as reaches what they hold up. */
export function liftedPosts(key: string, decided: unknown): unknown {
  if (key === 'pylons') {
    return (decided as { x: number; z: number; ground: number; height: number }[]).map((p) => {
      const ground = terrainHeight(p.x, p.z);
      return { ...p, ground, height: p.ground + p.height + liftAt(p.x, p.z) - ground };
    });
  }
  if (key === 'slideLegs') {
    return (decided as { x: number; z: number; ground: number; top: number }[]).map((p) => ({ ...p, ground: terrainHeight(p.x, p.z), top: p.top + liftAt(p.x, p.z) }));
  }
  return decided;
}

/**
 * The short cuts this park was given before there were hills, to be graded as
 * its paths are. A park solved on its hills lays none where it is steep
 * (`procgen/world/desirePaths.ts`), and needs none of this.
 */
export function streetsLaidOnTheFlat(file: ParkFile): readonly RouteDefinition[] {
  const built = file.features.built as unknown as { desirePaths?: { edges?: readonly { route: RouteDefinition }[] } };
  return (built.desirePaths?.edges ?? []).map((edge) => edge.route);
}
