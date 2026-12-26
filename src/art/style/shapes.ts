import { ExtrudeGeometry, LatheGeometry, Shape, Vector2, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Shared silhouettes. Anything that needs a real outline rather than a lump of
 * spheres lives here — and everything gets a bevel, because a hard extruded
 * edge is the fastest way to make a cute thing look like a cheap icon.
 */

/**
 * A plump heart, `size` metres across, centred on its own origin, facing +Z.
 * Used on Biscuit's jumper and by the heart particle burst. `sides` to each
 * half: 7 while it is a badge, more for one as big as a bag.
 */
export function heartGeometry(size = 0.2, depth = 0.035, sides = size > 0.3 ? 20 : 7): BufferGeometry {
  const shape = new Shape();
  shape.moveTo(0, -1);
  shape.bezierCurveTo(-1.25, 0.15, -0.72, 1.05, 0, 0.42);
  shape.bezierCurveTo(0.72, 1.05, 1.25, 0.15, 0, -1);

  const geometry = new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.9,
    bevelSize: 0.09,
    bevelSegments: size > 0.3 ? 3 : 2,
    curveSegments: sides,
  });
  geometry.scale(size * 0.5, size * 0.5, 1);
  geometry.center();
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * A five-point star, for stickers, sparkles and the Cute-o-dex.
 *
 * `pointRadius` and `rotation` both default to `0`, so every existing caller
 * (the crown's jewel, the balloon badge, sparkles, the rainbow-outline ring,
 * the shop star, the shoe star) is completely unaffected by either — sharp
 * points, one point down, exactly as before. Both were added for the star
 * glasses lens (`glasses.ts`), which is the only caller that passes non-zero
 * values for either; see that file for why.
 *
 * @param pointRadius How far back from each outer (spike) tip to round it
 *   off, in the same pre-`size`-scale units as `outer`/`inner` below (so
 *   `0.16` rounds a visible chunk of a ~0.68-unit-long spike edge without
 *   turning it into a blob). `0` (the default) leaves every tip a sharp
 *   corner, the original look. Only the outer, convex tips round — the inner
 *   concave notches between them are untouched, so the shape still reads
 *   unambiguously as a star, just a friendlier one, per ART_DIRECTION.md's
 *   general "soft, cel-shaded, nothing sharp" house style.
 * @param rotation Extra angle, in radians, added to every vertex — `0` (the
 *   default) keeps the original "one point straight down" layout. `Math.PI`
 *   flips it to the conventional "one point straight up" a five-point star
 *   is normally drawn at.
 */
export function starGeometry(
  size = 0.2,
  depth = 0.03,
  points = 5,
  pointRadius = 0,
  rotation = 0,
): BufferGeometry {
  const shape = new Shape();
  const outer = 1;
  const inner = 0.46;
  const vertexCount = points * 2;
  const vertices = Array.from({ length: vertexCount }, (_, i) => {
    const angle = (i / vertexCount) * Math.PI * 2 - Math.PI / 2 + rotation;
    const r = i % 2 === 0 ? outer : inner;
    return { x: Math.cos(angle) * r, y: Math.sin(angle) * r, isTip: i % 2 === 0 };
  });

  for (let i = 0; i < vertexCount; i += 1) {
    const point = vertices[i]!;
    if (pointRadius > 0 && point.isTip) {
      // Round this tip by stopping short of it on the way in and curving
      // back out to the next vertex, using the sharp corner itself as the
      // quadratic's control point — the standard "fillet a polygon corner"
      // trick. Only tips (the outer, convex vertices) take this path; the
      // concave notches between them are left as sharp `lineTo`s.
      const prev = vertices[(i - 1 + vertexCount) % vertexCount]!;
      const next = vertices[(i + 1) % vertexCount]!;
      const towardPrev = normalizeTo(point, prev, pointRadius);
      const towardNext = normalizeTo(point, next, pointRadius);
      if (i === 0) shape.moveTo(towardPrev.x, towardPrev.y);
      else shape.lineTo(towardPrev.x, towardPrev.y);
      shape.quadraticCurveTo(point.x, point.y, towardNext.x, towardNext.y);
    } else if (i === 0) {
      shape.moveTo(point.x, point.y);
    } else {
      shape.lineTo(point.x, point.y);
    }
  }
  shape.closePath();

  const geometry = new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.8,
    bevelSize: 0.12,
    bevelSegments: 2,
    // The rounded-tip curves need more subdivision than a plain straight-
    // edged star to look smooth rather than faceted; unrounded stars (every
    // existing caller) keep the original, cheaper 4.
    curveSegments: pointRadius > 0 ? 5 : 4,
  });
  geometry.scale(size * 0.5, size * 0.5, 1);
  geometry.center();
  geometry.computeVertexNormals();
  return geometry;
}

/** How far forward (+Z) a shape reaches, for what is stuck on its front. */
export function frontOf(geometry: BufferGeometry): number {
  geometry.computeBoundingBox();
  return geometry.boundingBox!.max.z;
}

/** A point `distance` from `from`, along the straight line toward `to`. */
function normalizeTo(
  from: { x: number; y: number },
  to: { x: number; y: number },
  distance: number,
): { x: number; y: number } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  return { x: from.x + (dx / length) * distance, y: from.y + (dy / length) * distance };
}

/**
 * A **closed** solid of revolution about +Y: a ring wall, a basin, a rink's
 * skirt — anything round that a child can see from the inside as well as the
 * outside.
 *
 * `profile` is the solid's cross-section in `(radius, y)`, listed
 * **anticlockwise** (radius to the right, y up: up the outside, in across the
 * top, down the inside, out along the bottom) and closed implicitly from the
 * last point back to the first. Each edge becomes its own band of faces, so
 * every corner of the profile stays a sharp crease rather than being smoothed
 * into its neighbours, and every face's front is on the outside of the solid.
 *
 * Why this exists: an open `CylinderGeometry` has only its outer face, and a
 * camera that looks *into* the thing over its near rim meets the far wall from
 * behind, where it is culled — the fountain basin and the dodgems rink both
 * showed the ground through their own far walls that way. A closed profile
 * cannot: the inner wall is a face of its own.
 *
 * `vAt(radius, y)` sets the texture's `v` at a profile point (`u` runs once
 * round, as on a cylinder, starting at +Z), so a coursed texture can run at the
 * same heights inside and out. `materialOf(edge)` puts edge `i` (from point `i`
 * to point `i + 1`) in a material group, for a solid whose floor and wall are
 * painted differently; without it the whole solid is group 0.
 *
 * `alongGround` is for a solid big enough to be warped onto the planet
 * (`world/geo/warp.ts`): each edge's band is built with enough rings that no
 * edge of it — round, across or diagonal — runs further than that along the
 * ground, so the warp has vertices to bend. Pass `SPHERE_WARP_MAX_SEGMENT`.
 */
export function revolvedSolid(
  profile: readonly (readonly [number, number])[],
  segments: number,
  options: {
    readonly vAt?: (radius: number, y: number) => number;
    readonly materialOf?: (edge: number) => number;
    readonly alongGround?: number;
  } = {},
): BufferGeometry {
  const byMaterial = new Map<number, BufferGeometry[]>();
  for (let i = 0; i < profile.length; i += 1) {
    const [r0, y0] = profile[i]!;
    const [r1, y1] = profile[(i + 1) % profile.length]!;
    // An edge lying on the axis sweeps no area at all.
    if (r0 === 0 && r1 === 0) continue;
    // Rings along the edge: the round step at the wider end takes its share of
    // the allowance, and the step across takes what is left.
    const round = (2 * Math.PI * Math.max(r0, r1)) / segments;
    const across = options.alongGround === undefined ? Infinity : Math.sqrt(Math.max(1e-6, options.alongGround ** 2 - round ** 2));
    const rings = Math.max(1, Math.ceil(Math.abs(r1 - r0) / across - 1e-9));
    const points: Vector2[] = [];
    for (let k = 0; k <= rings; k += 1) points.push(new Vector2(r0 + ((r1 - r0) * k) / rings, y0 + ((y1 - y0) * k) / rings));
    const band = new LatheGeometry(points, segments);
    if (options.vAt) {
      const uv = band.getAttribute('uv');
      const position = band.getAttribute('position');
      for (let k = 0; k < uv.count; k += 1) {
        const x = position.getX(k);
        const z = position.getZ(k);
        uv.setY(k, options.vAt(Math.hypot(x, z), position.getY(k)));
      }
    }
    const material = options.materialOf?.(i) ?? 0;
    const list = byMaterial.get(material) ?? [];
    list.push(band);
    byMaterial.set(material, list);
  }
  const materials = [...byMaterial.keys()].sort((a, b) => a - b);
  const merged = materials.map((m) => mergeGeometries(byMaterial.get(m)!, false));
  const solid = mergeGeometries(merged, true);
  // `mergeGeometries` numbers the groups 0, 1, 2… in input order; give each
  // one back the material it was asked for.
  solid.groups.forEach((group, index) => {
    group.materialIndex = materials[index]!;
  });
  return solid;
}
