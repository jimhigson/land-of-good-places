import { BoxGeometry, BufferAttribute, type BufferGeometry, ExtrudeGeometry, Group, Mesh, type MeshToonMaterial, Shape, Vector3 } from 'three';
import { PALETTE } from '../../core/palette';
import { stationBadgeExtent, stationBadgeTexture, type StationBadgeLayout } from '../../core/textures';
import type { SolidShape } from '../../physics/solids';
import { addSmoothOutline, markShared, solid, toonMaterial } from '../style/materials';

/**
 * **A station's sign: the park railway's own roundel, up on its canopy.**
 *
 * Jim, 19 December 2026: *"make the train stations have a logo outside on a
 * large sign similar to the London underground roundal, within copyright
 * reasonable considerations."* A ring with a bar across it carrying the
 * station's name — the shape that says "station" at a glance — drawn as this
 * park's own badge rather than Transport for London's: what it is painted
 * with, and why each choice keeps clear of their mark, is on
 * `core/textures.ts`'s {@link stationBadgeTexture}.
 *
 * ## Why on the canopy
 *
 * Up on the roof it is seen from right across the park as she walks up, and it
 * stands where nothing walks: no stair, no platform edge, no waiting spot, no
 * seat, and nothing on the path that arrives at the platform's open end. Nor
 * does it need ground of its own — the scenery round a station is solved at
 * build time and checked in (`parks/`), so a sign planted beside the platform
 * would have had to be planned into all sixteen parks, or risk a tree through
 * it.
 *
 * ## One shape, measured once
 *
 * The badge is one solid piece: the union of a scalloped disc and a pill,
 * extruded, so the ring, its cream middle and the bar are paint on one
 * surface, never plates stacked a centimetre apart to fight. Its face texture
 * is mapped from where each vertex is, as the welcome sign's board is
 * (`welcomeSign.ts`), against {@link stationBadgeExtent} — the box the texture
 * is painted to — so the paint and the cut cannot disagree.
 */

/** The badge's shape, in metres. The one owner: the texture is painted to it and the badge cut to it. */
export const STATION_BADGE: StationBadgeLayout = {
  ringRadius: 1.05,
  scallop: 0.06,
  scallops: 16,
  innerRadius: 0.66,
  barHalfLength: 1.7,
  barHalfHeight: 0.31,
  // The welcome sign's letter size and a touch over (0.37 m there): the
  // station is further off as she comes up to it.
  letterEm: 0.42,
};

/** How thick the badge is. */
const BADGE_DEPTH = 0.14;

/** Air between the canopy's roof and the badge's lowest scallop: enough to see the posts it stands on. */
const BADGE_CLEARANCE = 0.3;

/**
 * **The badge's middle, over the sign's origin** (the roof's top): its lowest
 * point — the bottom scallop, at `ringRadius + scallop` below the middle — then
 * {@link BADGE_CLEARANCE} of air.
 */
export const STATION_SIGN_BADGE_HEIGHT = BADGE_CLEARANCE + STATION_BADGE.ringRadius + STATION_BADGE.scallop;

/** The two posts: square, and thinner than the badge so they end inside it, never through its face. */
const POST_SIDE = 0.1;
/** Each post's middle, either side of the badge's. */
const POST_SPREAD = 0.5;
/**
 * How far below the badge's middle each post's top is buried in it: well
 * inside the ring at {@link POST_SPREAD} across — its outer corner 0.89 m from
 * the middle, against the scallops' deepest dip at 0.99 m.
 */
const POST_TOP_BELOW_MIDDLE = 0.7;

/** How finely the outline is walked: one point a degree, a scallop in 22. */
const OUTLINE_POINTS = 360;

// ---------------------------------------------------------------------------
// The cut.
// ---------------------------------------------------------------------------

/** Distance from the middle to the scalloped ring's edge at `angle` — a scallop's crest at the top. */
function ringReach(angle: number): number {
  const { ringRadius, scallop, scallops } = STATION_BADGE;
  return ringRadius + scallop * Math.cos(scallops * (angle - Math.PI / 2));
}

/**
 * Distance from the middle to the pill's edge at `angle`: the pill is every
 * point within `barHalfHeight` of the segment between its two ends' centres.
 */
function barReach(angle: number): number {
  const { barHalfLength, barHalfHeight } = STATION_BADGE;
  const half = barHalfLength - barHalfHeight;
  const c = Math.abs(Math.cos(angle));
  const s = Math.abs(Math.sin(angle));
  // Through the flat top or bottom...
  const flat = s > 1e-9 ? barHalfHeight / s : Infinity;
  if (flat * c <= half) return flat;
  // ...or through a rounded end: |t·dir − (half, 0)| = barHalfHeight.
  return half * c + Math.sqrt(Math.max(0, barHalfHeight * barHalfHeight - half * half * s * s));
}

/**
 * **The badge's outline**: the ring and the bar together. Both are star-shaped
 * about the middle, so their union is too, and its edge at any angle is just
 * the further of the two.
 */
function badgeShape(): Shape {
  const shape = new Shape();
  for (let i = 0; i < OUTLINE_POINTS; i += 1) {
    const angle = (i / OUTLINE_POINTS) * Math.PI * 2;
    const reach = Math.max(ringReach(angle), barReach(angle));
    const x = Math.cos(angle) * reach;
    const y = Math.sin(angle) * reach;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

/**
 * The badge, extruded and centred on its own thickness, with its face mapped
 * from where each vertex is: the front (+Z) reads left to right as `x` grows,
 * the back is mirrored so it reads from behind, and the sides take the front's
 * mapping, which puts them on the paint at the edge (see
 * {@link stationBadgeTexture}).
 */
function badgeGeometry(): BufferGeometry {
  const geometry = new ExtrudeGeometry(badgeShape(), { depth: BADGE_DEPTH, bevelEnabled: false, curveSegments: 1 });
  geometry.translate(0, 0, -BADGE_DEPTH / 2);
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const position = flat.getAttribute('position');
  const uv = new Float32Array(position.count * 2);
  const { halfWidth, halfHeight } = stationBadgeExtent(STATION_BADGE);
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  for (let t = 0; t < position.count; t += 3) {
    a.fromBufferAttribute(position, t);
    b.fromBufferAttribute(position, t + 1);
    c.fromBufferAttribute(position, t + 2);
    const facesBack = b.clone().sub(a).cross(c.clone().sub(a)).z < -1e-9;
    for (let k = 0; k < 3; k += 1) {
      const x = position.getX(t + k);
      const along = (x + halfWidth) / (2 * halfWidth);
      uv[(t + k) * 2] = facesBack ? 1 - along : along;
      uv[(t + k) * 2 + 1] = (position.getY(t + k) + halfHeight) / (2 * halfHeight);
    }
  }
  flat.setAttribute('uv', new BufferAttribute(uv, 2));
  return markShared(flat);
}

const BADGE_GEOMETRY = badgeGeometry();

// ---------------------------------------------------------------------------
// Assembly.
// ---------------------------------------------------------------------------

/** One solid to build, and the shape to build round it. */
export interface StationSignSolid {
  readonly what: string;
  readonly shape: SolidShape;
  readonly drawn: Mesh;
}

export interface StationSign {
  /**
   * The badge on its two posts. Its origin is where the posts stand — the top
   * of whatever it stands on — and the badge faces +Z: turn it to the camera.
   */
  readonly root: Group;
  /** The badge and each post, each its own solid: one round both posts would be a wall across the air between them. */
  readonly solids: readonly StationSignSolid[];
}

/**
 * Builds the sign for the station called `name`, its ring in `accent`.
 *
 * `postSink` is how far the posts reach down past the origin, into what the
 * sign stands on, so they meet it at any lean rather than ending on it.
 */
export function createStationSign(name: string, accent: number, postSink: number): StationSign {
  const root = new Group();
  root.name = 'station-sign';

  const faceTexture = stationBadgeTexture(name, accent, STATION_BADGE);
  // A gentle self-lift through the paint, as the welcome sign's board has, so
  // it still reads walking up at dusk.
  const face: MeshToonMaterial = toonMaterial(0xffffff, { map: faceTexture, emissive: 0xffffff, emissiveIntensity: 0.18 });
  face.emissiveMap = faceTexture;
  const badge = solid(new Mesh(BADGE_GEOMETRY, face));
  badge.name = 'station-sign-badge';
  badge.position.set(0, STATION_SIGN_BADGE_HEIGHT, 0);
  addSmoothOutline(badge, 0.02);
  root.add(badge);

  const postHeight = postSink + STATION_SIGN_BADGE_HEIGHT - POST_TOP_BELOW_MIDDLE;
  const postGeometry = new BoxGeometry(POST_SIDE, postHeight, POST_SIDE);
  const postMaterial = toonMaterial(PALETTE.wood);
  const solids: StationSignSolid[] = [{ what: 'station sign', shape: 'hull', drawn: badge }];
  for (const side of [-1, 1] as const) {
    const post = new Mesh(postGeometry, postMaterial);
    post.name = 'station-sign-post';
    post.position.set(side * POST_SPREAD, postHeight / 2 - postSink, 0);
    post.castShadow = false;
    post.receiveShadow = true;
    root.add(post);
    solids.push({ what: 'station sign post', shape: 'box', drawn: post });
  }
  return { root, solids };
}
