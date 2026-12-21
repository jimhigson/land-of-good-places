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
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BALLOON_BASKET_GLB_Z85 } from '../assets/balloonBasketGlb';
import { PALETTE } from '../style/bridge';
import { expandQuantizedPart, readGlbEmpties, readGlbParts, z85ToArrayBuffer, type GlbPart } from '../style/glb';
import { addOutline, decal, isShared, markShared, solid, toonMaterial } from '../style/materials';
import type { AssetHandle } from '../style/asset';
import {
  BALLOON_ENVELOPE_HEIGHT,
  BALLOON_ENVELOPE_RADIUS,
  BALLOON_HEIGHT,
  BALLOON_THROAT_Y,
} from './hotAirBalloonDimensions';

export {
  BALLOON_BASKET_HALF_WIDTH,
  BALLOON_COMPANION_SPOT,
  BALLOON_ENVELOPE_RADIUS,
  BALLOON_FLOOR_TOP,
  BALLOON_HEIGHT,
  BALLOON_HER_SPOT,
  BALLOON_RIM_TOP,
  BALLOON_THROAT_Y,
  BALLOON_WEAVE_HALF_WIDTH,
} from './hotAirBalloonDimensions';

/**
 * **The hot air balloon** — Jim, 19 Dec 2026: *"the balloon should have a
 * loosely woven basket that can be seen through"*.
 *
 * **The basket is modelled in Blender** (`balloonBasket.glb`, built by
 * `art/blend/balloon_basket_build.py`). Jim, 21 Dec 2026: *"the basket seems
 * to be made from geometric primitives"*. It is the shape he asked for the
 * same day — *"make the sides more open, and only the woven latice on the
 * floor"* — so it is open on all four sides. It has:
 *
 * - a woven wicker floor, with strips going over and under each other and
 *   real holes between them, so she sees the park go by under her feet;
 * - a rolled cane rim round the floor, and four corner posts of twisted cane;
 * - a padded leather rail round the top to lean on;
 * - rope ties at the corners, where the four lines come down from the
 *   envelope.
 *
 * The rest is drawn here: the lines, a striped envelope, and a burner with a
 * flame that whooshes.
 *
 * Open, but never a way out: the basket's collider is the hull of all of it
 * (`BalloonRide`). That is the same box the posts and the rail stand at,
 * ±{@link BALLOON_BASKET_HALF_WIDTH} across and up to {@link BALLOON_RIM_TOP},
 * and the Blender build asserts the model fills exactly that box. So nobody
 * walks in through a side from the deck, and she rides it carried, not
 * walking.
 *
 * Every number the ride and the colliders need is in
 * `hotAirBalloonDimensions.ts`, the one owner, and is re-exported from here.
 * The Blender scripts read the same file.
 *
 * Origin at the bottom of the basket, centred; forward +Z.
 */

const GORES = 12;
const ROPE_RADIUS = 0.035;

/** The basket's file, read once: each node's shape, its normals derived here, shared by every balloon. */
const file = z85ToArrayBuffer(BALLOON_BASKET_GLB_Z85);
const parts: Map<string, GlbPart> = new Map(
  [...readGlbParts(file)].map(([name, part]) => {
    const expanded = expandQuantizedPart(part);
    if (!expanded.geometry.getAttribute('normal')) expanded.geometry.computeVertexNormals();
    markShared(expanded.geometry);
    return [name, expanded];
  }),
);

/**
 * Where the envelope's line comes down to the +X +Z corner: the knot on top of
 * that corner's rope tie, as the model places it. The other three corners are
 * its mirror images.
 */
const ropeAnchor: Vector3 = ((): Vector3 => {
  const anchor = readGlbEmpties(file).get('bb-rope-anchor');
  if (!anchor) throw new Error("hotAirBalloon: balloonBasket.glb has no 'bb-rope-anchor'");
  return anchor.position;
})();

interface PartStyle {
  readonly colour: number;
  /** Outline width; omitted, none. */
  readonly outline?: number;
}

/**
 * One row per node, both ways round (`balloon_basket_export.py` asserts it at
 * export, and the loops below at load). Wicker in one colour, the rail in
 * leather, and the ties in the lines' rope.
 */
const STYLES: Readonly<Record<string, PartStyle>> = {
  // No outline on the weave: an ink line round every strip narrows every hole
  // (12% of the view down, portrait, in `test/balloonEye.test.ts`), and the
  // strips are inside the basket's silhouette, which ART_DIRECTION §2 leaves unlined.
  'bb-weave': { colour: PALETTE.woodLight },
  'bb-frame': { colour: PALETTE.woodLight, outline: 0.018 },
  'bb-rail': { colour: PALETTE.bark, outline: 0.018 },
  'bb-ties': { colour: PALETTE.signBoard, outline: 0.01 },
};
for (const name of parts.keys()) {
  if (!STYLES[name]) throw new Error(`hotAirBalloon: '${name}' is in balloonBasket.glb but has no style here`);
}
for (const name of Object.keys(STYLES)) {
  if (!parts.has(name)) throw new Error(`hotAirBalloon: '${name}' has a style here but is not in balloonBasket.glb`);
}

/** The basket: everything solid at her height, inside the hull. */
const BASKET_NODES = ['bb-weave', 'bb-frame', 'bb-rail'] as const;
/** The rope ties hang with the lines, outside the basket's hull: the knots stand proud of the rail. */
const RIGGING_NODES = ['bb-ties'] as const;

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
  const H = BALLOON_ENVELOPE_HEIGHT;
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

export function createHotAirBalloon(): HotAirBalloonHandle {
  const root = new Group();
  root.name = 'prop.hotAirBalloon';
  const basket = new Group();
  basket.name = 'hotAirBalloon:basket';
  root.add(basket);

  // One material per colour: the wicker's two nodes share one, and the rope
  // ties share the lines'.
  const materials: Material[] = [];
  const paints = new Map<number, Material>();
  const paint = (colour: number): Material => {
    let material = paints.get(colour);
    if (!material) {
      material = toonMaterial(colour);
      paints.set(colour, material);
      materials.push(material);
    }
    return material;
  };
  const placed = (name: string): Mesh => {
    const part = parts.get(name)!;
    const style = STYLES[name]!;
    const mesh = new Mesh(part.geometry, paint(style.colour));
    mesh.name = `hotAirBalloon:${name}`;
    mesh.position.copy(part.position);
    if (style.outline !== undefined) addOutline(mesh, style.outline);
    return mesh;
  };

  // The basket: the woven floor, its rim and the posts, and the padded rail —
  // and nothing else at the sides but open air.
  for (const name of BASKET_NODES) basket.add(solid(placed(name)));

  // The four lines, from the knots on the corners' rope ties up to the envelope's throat.
  const throatRadius = envelopeProfile()[0]!.x;
  const ropeParts: BufferGeometry[] = [];
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    const corner = new Vector3(sx * ropeAnchor.x, ropeAnchor.y, sz * ropeAnchor.z);
    const top = new Vector3(sx, 0, sz).normalize().multiplyScalar(throatRadius * 0.92).setY(BALLOON_THROAT_Y + 0.05);
    ropeParts.push(rod(corner, top, ROPE_RADIUS));
  }
  const rope = paint(STYLES['bb-ties']!.colour);
  const ropes = new Mesh(merged(ropeParts), rope);
  ropes.name = 'hotAirBalloon:ropes';
  root.add(decal(ropes));
  for (const name of RIGGING_NODES) root.add(decal(placed(name)));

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
      for (const geometry of geometries) if (!isShared(geometry)) geometry.dispose();
      for (const material of materials) material.dispose();
    },
  };
}
