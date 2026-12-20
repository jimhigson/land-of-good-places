import {
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  Quaternion,
  Vector2,
  Vector3,
  type Material,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE } from '../style/bridge';
import { addOutline, decal, solid, toonMaterial } from '../style/materials';
import type { AssetHandle } from '../style/asset';

/**
 * **The hot air balloon** — Jim, 19 Dec 2026: *"the balloon should have a
 * loosely woven basket that can be seen through"*.
 *
 * Chunky primitives (ART_DIRECTION §7): a square wicker basket whose staves
 * and weavers leave real gaps between them, so from inside it a child looks
 * down through the weave at the park going by; four ropes up to a striped
 * envelope; a burner with a flame that whooshes.
 *
 * Every number the ride and the colliders need is exported from here, the one
 * owner: the ride stands her on {@link BALLOON_FLOOR_TOP}, the launch deck is
 * sized round {@link BALLOON_BASKET_HALF_WIDTH}, and the flight keeps
 * {@link BALLOON_ENVELOPE_RADIUS} clear of everything it passes.
 *
 * Origin at the bottom of the basket, centred; forward +Z.
 */

/** Half the basket's outside width, metres (it is square). */
export const BALLOON_BASKET_HALF_WIDTH = 1.15;
/** The floor's top, metres above the basket's bottom: where her feet go. */
export const BALLOON_FLOOR_TOP = 0.14;
/** The padded rim's top, metres above the basket's bottom. */
export const BALLOON_RIM_TOP = 1.3;
/** The envelope's widest radius, metres. */
export const BALLOON_ENVELOPE_RADIUS = 4.6;
/** The envelope's throat (its open bottom), metres above the basket's bottom. */
export const BALLOON_THROAT_Y = BALLOON_RIM_TOP + 2.7;
/** The envelope's height from throat to crown, metres. */
const ENVELOPE_HEIGHT = BALLOON_ENVELOPE_RADIUS * 2.15;
/** The whole balloon's height, basket bottom to crown, metres. */
export const BALLOON_HEIGHT = BALLOON_THROAT_Y + ENVELOPE_HEIGHT;

/** Where she stands in the basket, in its own frame: a little to the left of the middle. */
export const BALLOON_HER_SPOT = { x: -0.42, z: 0.1 } as const;
/** Where her companion stands beside her, in the basket's own frame. */
export const BALLOON_COMPANION_SPOT = { x: 0.52, z: 0.05 } as const;

/** How thick the wicker's parts are, metres: chunky, a toy's, never thin. */
const STAVE_RADIUS = 0.04;
const WEAVER_HEIGHT = 0.08;
const WEAVER_DEPTH = 0.06;
/** Staves along each side, between the corner posts. Leaves ~0.2 m windows. */
const STAVES_PER_SIDE = 9;
/** The weavers' heights, metres above the basket's bottom. The gaps between are what she sees through. */
const WEAVER_YS = [0.3, 0.55, 0.8, 1.05] as const;
/** In and out of the weave, metres: alternate staves stand this far inside or outside the weavers. */
const WEAVE_OFFSET = 0.05;
const POST_HALF = 0.09;
const RIM_THICKNESS = 0.16;
const GORES = 12;
const ROPE_RADIUS = 0.035;

export interface HotAirBalloonHandle extends AssetHandle {
  /** The basket and everything in it — what she stands in, and what is solid at her height. */
  readonly basket: Group;
  /** The striped envelope, solid on its own. */
  readonly envelope: Mesh;
  /** Turns the burner's flame on or off; `elapsed` makes it flicker. */
  setBurning(on: boolean, elapsed: number): void;
  dispose(): void;
}

/** The envelope's profile, (radius, height) from the throat up — a cosy teardrop. */
function envelopeProfile(): Vector2[] {
  const points: Vector2[] = [];
  const R = BALLOON_ENVELOPE_RADIUS;
  const H = ENVELOPE_HEIGHT;
  const widest = 0.6;
  const steps = 18;
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    let r: number;
    if (u <= widest) {
      const k = u / widest;
      r = R * (0.2 + 0.8 * Math.sin((Math.PI / 2) * k) ** 0.9);
    } else {
      const k = (u - widest) / (1 - widest);
      r = R * Math.sqrt(Math.max(0, 1 - k * k));
    }
    points.push(new Vector2(Math.max(r, i === steps ? 0 : 0.01), u * H));
  }
  return points;
}

/** A stave or a rope: a cylinder from `a` to `b`. */
function rod(a: Vector3, b: Vector3, radius: number, segments = 6): BufferGeometry {
  const length = a.distanceTo(b);
  const geometry = new CylinderGeometry(radius, radius, length, segments, 1);
  // flat-ok: model-local, a cylinder's own axis turned onto the rod
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3().subVectors(b, a).normalize());
  geometry.applyQuaternion(turn);
  const middle = new Vector3().addVectors(a, b).multiplyScalar(0.5);
  geometry.translate(middle.x, middle.y, middle.z);
  return geometry;
}

/**
 * The parts as one geometry, `groups` keeping each part's own material slot.
 * Every part is taken unindexed first: the rounded boxes are, the cylinders
 * and lathes are not, and `mergeGeometries` gives back null for a mix.
 */
function merged(parts: readonly BufferGeometry[], groups = false): BufferGeometry {
  const geometry = mergeGeometries(parts.map((part) => (part.index ? part.toNonIndexed() : part)), groups);
  if (!geometry) throw new Error('hotAirBalloon: parts that will not merge (their attributes differ)');
  return geometry;
}

/** The four sides' parts, built along +X at z = +half and turned round. */
function eachSide(build: (turn: number) => BufferGeometry[]): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  for (let side = 0; side < 4; side += 1) out.push(...build((side * Math.PI) / 2));
  return out;
}

function turned(geometry: BufferGeometry, angle: number): BufferGeometry {
  geometry.rotateY(angle);
  return geometry;
}

export function createHotAirBalloon(): HotAirBalloonHandle {
  const root = new Group();
  root.name = 'prop.hotAirBalloon';
  const basket = new Group();
  basket.name = 'hotAirBalloon:basket';
  root.add(basket);

  const half = BALLOON_BASKET_HALF_WIDTH;
  const inner = half - POST_HALF;
  const rimBottom = BALLOON_RIM_TOP - RIM_THICKNESS;

  const wickerLight = toonMaterial(PALETTE.woodLight);
  const wicker = toonMaterial(PALETTE.wood);
  const frame = toonMaterial(PALETTE.woodDark);
  const materials: Material[] = [wickerLight, wicker, frame];

  // The weave: upright staves, alternately in and out, and horizontal weavers
  // with clear air between them — the gaps are the point.
  const staves = eachSide((angle) => {
    const parts: BufferGeometry[] = [];
    for (let i = 0; i < STAVES_PER_SIDE; i += 1) {
      const x = -inner + ((i + 1) * (2 * inner)) / (STAVES_PER_SIDE + 1);
      const z = half - WEAVE_OFFSET + (i % 2 === 0 ? WEAVE_OFFSET : -WEAVE_OFFSET) * 0.6;
      parts.push(turned(rod(new Vector3(x, BALLOON_FLOOR_TOP, z), new Vector3(x, rimBottom, z), STAVE_RADIUS), angle));
    }
    return parts;
  });
  const weavers = eachSide((angle) =>
    WEAVER_YS.map((y) => {
      const band = new RoundedBoxGeometry(2 * inner, WEAVER_HEIGHT, WEAVER_DEPTH, 2, 0.025);
      band.translate(0, y, half - WEAVE_OFFSET);
      return turned(band, angle);
    }),
  );
  const weave = new Mesh(merged([merged(staves), merged(weavers)], true), [wickerLight, wicker]);
  weave.name = 'hotAirBalloon:weave';
  basket.add(solid(weave));

  // The frame: floor, corner posts and the padded rim round the top.
  const frameParts: BufferGeometry[] = [];
  const floor = new RoundedBoxGeometry(2 * half, BALLOON_FLOOR_TOP, 2 * half, 2, 0.04);
  floor.translate(0, BALLOON_FLOOR_TOP / 2, 0);
  frameParts.push(floor);
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    const post = new RoundedBoxGeometry(2 * POST_HALF, rimBottom - BALLOON_FLOOR_TOP + 0.02, 2 * POST_HALF, 2, 0.03);
    post.translate(sx * (half - POST_HALF), (BALLOON_FLOOR_TOP + rimBottom) / 2, sz * (half - POST_HALF));
    frameParts.push(post);
  }
  for (let side = 0; side < 4; side += 1) {
    // Two sides run the whole width and the other two butt between them, so
    // no two pieces of the rim share a face at the corners.
    const length = side % 2 === 0 ? 2 * half : 2 * (half - RIM_THICKNESS);
    const rim = new RoundedBoxGeometry(length, RIM_THICKNESS, RIM_THICKNESS, 3, 0.06);
    rim.translate(0, BALLOON_RIM_TOP - RIM_THICKNESS / 2, half - RIM_THICKNESS / 2);
    frameParts.push(turned(rim, (side * Math.PI) / 2));
  }
  const frameMesh = new Mesh(merged(frameParts), frame);
  frameMesh.name = 'hotAirBalloon:frame';
  addOutline(frameMesh, 0.02);
  basket.add(solid(frameMesh));

  // Four ropes from the rim's corners up to the envelope's throat.
  const throatRadius = envelopeProfile()[0]!.x;
  const ropeParts: BufferGeometry[] = [];
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    const corner = new Vector3(sx * (half - POST_HALF), BALLOON_RIM_TOP - 0.02, sz * (half - POST_HALF));
    const top = new Vector3(sx, 0, sz).normalize().multiplyScalar(throatRadius * 0.92).setY(BALLOON_THROAT_Y + 0.05);
    ropeParts.push(rod(corner, top, ROPE_RADIUS));
  }
  const rope = toonMaterial(PALETTE.signBoard);
  materials.push(rope);
  const ropes = new Mesh(merged(ropeParts), rope);
  ropes.name = 'hotAirBalloon:ropes';
  root.add(decal(ropes));

  // The burner, hung under the throat, and its flame.
  const burnerMaterial = toonMaterial(PALETTE.stoneGreyMid);
  materials.push(burnerMaterial);
  const burner = new Mesh(new CylinderGeometry(0.32, 0.26, 0.3, 12), burnerMaterial);
  burner.position.y = BALLOON_THROAT_Y - 0.55;
  burner.name = 'hotAirBalloon:burner';
  addOutline(burner, 0.016);
  root.add(solid(burner));
  const flameMaterial = toonMaterial(PALETTE.flowerYellow, { emissive: PALETTE.slideChute, emissiveIntensity: 1.4 });
  materials.push(flameMaterial);
  const flame = new Mesh(new ConeGeometry(0.2, 0.9, 10), flameMaterial);
  flame.position.y = BALLOON_THROAT_Y - 0.4 + 0.45;
  flame.name = 'hotAirBalloon:flame';
  flame.visible = false;
  root.add(decal(flame));

  // The envelope: twelve gores in three colours, one mesh, outlined whole.
  const profile = envelopeProfile();
  const colours = [PALETTE.slideRail, PALETTE.flowerYellow, PALETTE.buildingRoof] as const;
  const goreMaterials = colours.map((colour) => toonMaterial(colour));
  materials.push(...goreMaterials);
  const byColour: BufferGeometry[][] = colours.map(() => []);
  const step = (2 * Math.PI) / GORES;
  for (let i = 0; i < GORES; i += 1) {
    byColour[i % colours.length]!.push(new LatheGeometry(profile, 4, i * step, step));
  }
  const envelopeGeometry = merged(
    byColour.map((list) => merged(list)),
    true,
  );
  const envelope = new Mesh(envelopeGeometry, goreMaterials);
  envelope.position.y = BALLOON_THROAT_Y;
  envelope.name = 'hotAirBalloon:envelope';
  addOutline(envelope, 0.03);
  root.add(solid(envelope));

  const geometries = new Set<BufferGeometry>();
  root.traverse((object) => {
    if (object instanceof Mesh) geometries.add(object.geometry as BufferGeometry);
  });

  return {
    root,
    height: BALLOON_HEIGHT,
    basket,
    envelope,
    setBurning(on: boolean, elapsed: number): void {
      flame.visible = on;
      if (!on) return;
      const flicker = 1 + 0.18 * Math.sin(elapsed * 31) + 0.1 * Math.sin(elapsed * 17.3);
      flame.scale.set(1 / Math.sqrt(flicker), flicker, 1 / Math.sqrt(flicker));
    },
    dispose(): void {
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
    },
  };
}
