import { BufferAttribute, BufferGeometry, Quaternion, Vector3 } from 'three';

/**
 * **Which way the hair lies**, written on the corners of whatever wears it, so that locks (`raggedEdges.ts`) go down a
 * fringe, along a ponytail and back over a cat's head, and stay there however it moves. Four numbers to a corner, `tress`:
 * two across the hair, for the way round it that corner is; how far down it, in locks; and which {@link CUTS cut} it has and
 * how many locks go round. What has none of them is plain.
 */
export const CUTS = {
  /** What has no `tress` reads as this, and the next: no locks. */
  none: [0, 0, 0, 0],
  plain: [0, 0, 0, 0],
  /** Long hair, a bob, a ponytail: smooth strands, near enough one length. */
  straight: [6, 0.5, 1.1, 0.25],
  /** Cropped hair: short uneven tufts. */
  short: [2.6, 0.25, 0.8, 0.4],
  /** Messy hair, and the softest pets: thick, and every way. */
  fluffy: [2.2, 0.15, 1, 0.6],
  /** A cat's, a mouse's: close and even. */
  sleek: [1.6, 0.4, 0.5, 0.15],
} as const;
export type Cut = Exclude<keyof typeof CUTS, 'none' | 'plain'>;
const CUT_NAMES = Object.keys(CUTS) as (keyof typeof CUTS)[];
/** So that both fit in one number. */
const MOST_AROUND = 128;
/** The fourth number of a `tress`. Always an even number round, so the middle one of them is not cut in two. */
export const tressOf = (cut: Cut, around: number): number => CUT_NAMES.indexOf(cut) * MOST_AROUND + Math.min(MOST_AROUND - 2, 2 * Math.round(around / 2));
/** How many locks `wide` go round something of radius `radius`. */
export const locksRound = (radius: number, wide: number): number => Math.max(6, 2 * Math.round((Math.PI * radius) / wide));

export interface Lie {
  readonly cut: Cut;
  /** How wide a lock is, metres of this geometry. */
  readonly wide: number;
  /** The middle of it, and the way the hair goes from there. */
  readonly from: readonly [number, number, number];
  readonly to: readonly [number, number, number];
  /** How far it is round at the widest. */
  readonly radius: number;
  /** It goes along a tail or up a spike. Omitted, it starts all together at the back of `to`, goes over the round of it and then along. */
  readonly along?: true;
  /** How far down the hair this piece starts, metres: the next of several. */
  readonly start?: number;
  /** Two of them, the other at -x. */
  readonly pair?: true;
}

const DOWN = new Vector3(0, -1, 0);

/** The `tress` of every corner of `geometry`, as its hair `lies`. */
function tresses(geometry: BufferGeometry, { cut, wide, from, to, radius, along, start = 0, pair }: Lie): BufferAttribute {
  const at = geometry.getAttribute('position');
  const turn = new Quaternion(), place = new Vector3(), way = new Vector3();
  const around = locksRound(radius, wide), lock = (Math.PI * 2 * radius) / around, which = tressOf(cut, around);
  const out = new Float32Array(at.count * 4);
  for (let i = 0; i < at.count; i += 1) {
    place.fromBufferAttribute(at, i);
    const side = pair && place.x < 0 ? -1 : 1;
    turn.setFromUnitVectors(way.set(to[0] * side, to[1], to[2]).normalize(), DOWN);
    place.sub(way.set(from[0] * side, from[1], from[2])).applyQuaternion(turn);
    const down = along ? -place.y : place.y > 0 ? Math.atan2(Math.hypot(place.x, place.z), place.y) * radius : (Math.PI / 2) * radius - place.y;
    out.set([place.x, (start + down) / lock, place.z, which], i * 4);
  }
  return new BufferAttribute(out, 4);
}

/** Says how the hair on `geometry` lies. */
export function comb<T extends BufferGeometry>(geometry: T, lie: Lie): T {
  geometry.setAttribute('tress', tresses(geometry, lie));
  return geometry;
}

/** Whether its corners say how its hair lies. */
export const isCombed = (geometry: BufferGeometry): boolean => geometry.getAttribute('tress') !== undefined;

/** The same shape and the very same corners, with hair that `lies` its own way: for a shape that several creatures share. */
export function combedLike(shape: BufferGeometry, lie: Lie): BufferGeometry {
  const out = new BufferGeometry();
  out.name = shape.name;
  for (const [name, attribute] of Object.entries(shape.attributes)) out.setAttribute(name, attribute);
  out.setIndex(shape.index);
  out.userData = shape.userData;
  out.boundingBox = shape.boundingBox;
  out.boundingSphere = shape.boundingSphere;
  return comb(out, lie);
}

const number = (value: number): string => value.toFixed(3);
/** GLSL for `raggedEdges`. `coatCut`: how many round, and the cut's own. */
export const COAT_VERTEX = /* glsl */ `attribute vec4 tress;
flat varying vec4 coatCut;
flat varying float coatBend;
const vec4 CUTS[${CUT_NAMES.length}] = vec4[${CUT_NAMES.length}](${CUT_NAMES.map((name) => `vec4(${CUTS[name].map(number).join(', ')})`).join(', ')});`;
export const COAT_PLACE = /* glsl */ `#include <begin_vertex>
edgeAt = tress.xyz;
{
  int cut = int(tress.w + 0.5);
  vec4 how = CUTS[cut / ${MOST_AROUND}];
  coatCut = vec4(float(cut / ${MOST_AROUND} > 1 ? cut % ${MOST_AROUND} : 0), how.xyz);
  coatBend = how.w;
}`;
export const COAT_FRAGMENT = 'flat varying vec4 coatCut;\nflat varying float coatBend;';
/** Round it by angle. Its slopes are those of the place, as the angle itself jumps where the last lock meets the first. */
export const COAT_WAYS = /* glsl */ `float far = max(dot(edgeAt.xz, edgeAt.xz), 1e-8);
          edgePlace = vec2(atan(edgeAt.x, edgeAt.z) * coatCut.x / 6.28318531, edgeAt.y);
          vec3 toRight = dFdx(edgeAt), toUp = dFdy(edgeAt);
          vec2 round_ = vec2(edgeAt.z, -edgeAt.x) * coatCut.x / 6.28318531 / far;
          vec2 right = vec2(dot(toRight.xz, round_), toRight.y), up = vec2(dot(toUp.xz, round_), toUp.y);
          // The cut edge of a fringe goes straight in, not round: one lock as long as it likes, which is a row of bars.
          float fair = 1.0 - smoothstep(2.5, 4.0, length(vec2(right.y, up.y)) / max(length(vec2(right.x, up.x)), 1e-6));`;
