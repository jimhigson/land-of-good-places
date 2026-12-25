import {
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  LatheGeometry,
  Mesh,
  MeshToonMaterial,
  Quaternion,
  Sphere,
  Vector2,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE } from '../style/bridge';
import { addOutline, decal, isOutlineMesh, solid, toonMaterial } from '../style/materials';
import type { AssetHandle } from '../style/asset';

/**
 * **A parachute: a striped canopy on its lines** — what she floats down under
 * when she jumps out of the hot air balloon, and a smaller one over each pet.
 *
 * Jim, 21 Dec 2026: *"being able to jump out with a parachute sounds fun,
 * let's allow hitting 'jump' to jump out. Pets get them too (smaller ones)"*.
 *
 * Primitives, as ART_DIRECTION.md prefers for a prop: the canopy is the hot
 * air balloon's own envelope technique (`hotAirBalloon.ts`) — lathed gores in
 * alternating colours, one mesh, outlined whole — on a shallow dome, and the
 * lines are thin rods. Nothing organic, so nothing for Blender.
 *
 * **The origin is where the lines meet**, at her hands: whoever wears it hangs
 * the root there and the canopy stands {@link ParachuteOptions.lineLength}
 * above it. {@link ParachuteHandle.setOpen} unfurls it from a bundle at her
 * hands (0) to full (1), a little past full for the pop as it fills, and back
 * down to nothing as it folds away.
 */

export interface ParachuteOptions {
  /** The canopy's radius at its rim, metres. */
  readonly radius: number;
  /** From where the lines meet up to the canopy's rim, metres. */
  readonly lineLength: number;
  /** The gores' colours, cycled round the canopy. */
  readonly colours: readonly number[];
  /** How many gores. A multiple of the colours' count keeps the stripes even all the way round. */
  readonly gores: number;
}

export interface ParachuteHandle extends AssetHandle {
  /** 0 packed away (not drawn), 1 full; up to {@link CHUTE_POP} for the pop as it fills. */
  setOpen(open: number): void;
  dispose(): void;
}

/** How far past full a canopy goes as it fills, for the pop. */
export const CHUTE_POP = 1.15;

/** Her own chute: bright gores, broad enough to read as a parachute from the follow camera. */
export const KID_CHUTE: ParachuteOptions = {
  radius: 1.75,
  lineLength: 2.3,
  colours: [PALETTE.slideRail, PALETTE.flowerYellow, PALETTE.buildingRoof, PALETTE.blossomWhite],
  gores: 8,
};

/** The canopy's depth from its rim to its crown, as a share of its radius: a shallow, friendly dome. */
const DOME = 0.55;
/** How far the skirt dips below the rim, as a share of the radius. */
const SKIRT = 0.06;
/** Where the lines meet, either side of the middle, as a share of the radius: her two hands. */
const HANDS_APART = 0.1;
/** A line's radius, as a share of the canopy's. */
const LINE_RADIUS = 0.009;
/** A canopy packed in her hands: this much of its full width, and this much of its full height. */
const PACKED_WIDTH = 0.08;
const PACKED_HEIGHT = 0.3;

/** The canopy's profile, (radius, height) from the skirt up to the crown. */
function canopyProfile(radius: number): Vector2[] {
  const points: Vector2[] = [new Vector2(radius * 0.97, -radius * SKIRT)];
  const steps = 10;
  for (let i = 0; i <= steps; i += 1) {
    const a = (i / steps) * (Math.PI / 2);
    points.push(new Vector2(Math.max(i === steps ? 0 : 0.01, radius * Math.cos(a)), radius * DOME * Math.sin(a)));
  }
  return points;
}

/** A line: a thin cylinder from `a` to `b`. */
function line(a: Vector3, b: Vector3, radius: number): BufferGeometry {
  const geometry = new CylinderGeometry(radius, radius, a.distanceTo(b), 4, 1);
  // flat-ok: model-local, a cylinder's own axis turned onto the line
  geometry.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3().subVectors(b, a).normalize()));
  const middle = new Vector3().addVectors(a, b).multiplyScalar(0.5);
  geometry.translate(middle.x, middle.y, middle.z);
  return geometry.toNonIndexed();
}

function merged(parts: readonly BufferGeometry[], groups = false): BufferGeometry {
  const geometry = mergeGeometries(parts.map((part) => (part.index ? part.toNonIndexed() : part)), groups);
  if (!geometry) throw new Error('parachute: parts that will not merge (their attributes differ)');
  return geometry;
}

export function createParachute(options: ParachuteOptions): ParachuteHandle {
  const { radius, lineLength, colours, gores } = options;
  const root = new Group();
  root.name = 'prop.parachute';
  // Everything scales about the hands, so the lines stay on them as it opens.
  const unfurl = new Group();
  unfurl.name = 'parachute:unfurl';
  root.add(unfurl);
  const materials: Material[] = [];

  // The canopy: the gores, each colour one group of one mesh, seen from
  // inside as well as out — she looks up into it from her eyes as it opens.
  const goreMaterials = colours.map((colour) => {
    const material = toonMaterial(colour);
    material.side = DoubleSide;
    return material;
  });
  materials.push(...goreMaterials);
  const byColour: BufferGeometry[][] = colours.map(() => []);
  const step = (2 * Math.PI) / gores;
  const profile = canopyProfile(radius);
  for (let i = 0; i < gores; i += 1) byColour[i % colours.length]!.push(new LatheGeometry(profile, 3, i * step, step));
  const canopy = new Mesh(merged(byColour.map((list) => merged(list)), true), goreMaterials);
  canopy.name = 'parachute:canopy';
  canopy.position.y = lineLength;
  addOutline(canopy, Math.max(0.012, radius * 0.014));
  unfurl.add(solid(canopy));

  // The lines: from each seam on the skirt down to the nearer of her hands.
  const lineMaterial = toonMaterial(PALETTE.blossomWhite);
  materials.push(lineMaterial);
  const lines: BufferGeometry[] = [];
  for (let i = 0; i < gores; i += 1) {
    const a = i * step;
    const rim = new Vector3(Math.sin(a) * radius * 0.96, lineLength - radius * SKIRT, Math.cos(a) * radius * 0.96);
    const hand = new Vector3(rim.x >= 0 ? radius * HANDS_APART : -radius * HANDS_APART, 0, 0);
    lines.push(line(hand, rim, Math.max(0.008, radius * LINE_RADIUS)));
  }
  const lineMesh = new Mesh(merged(lines), lineMaterial);
  lineMesh.name = 'parachute:lines';
  unfurl.add(decal(lineMesh));

  const geometries = new Set<BufferGeometry>();
  root.traverse((object) => {
    if (object instanceof Mesh) geometries.add(object.geometry as BufferGeometry);
  });
  root.visible = false;

  return {
    root,
    height: lineLength + radius * DOME,
    setOpen(open: number): void {
      const u = Math.min(CHUTE_POP, Math.max(0, open));
      root.visible = u > 0.001;
      if (!root.visible) return;
      const width = PACKED_WIDTH + (1 - PACKED_WIDTH) * u;
      const height = PACKED_HEIGHT + (1 - PACKED_HEIGHT) * Math.min(1, u);
      unfurl.scale.set(width, height, width);
    },
    dispose(): void {
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
    },
  };
}

const _sphere = /* @__PURE__ */ new Sphere();
const _scale = /* @__PURE__ */ new Vector3();
const _a = /* @__PURE__ */ new Color();
const _b = /* @__PURE__ */ new Color();

/**
 * **A pet's own colours, read off the pet as it is drawn** — the two that
 * cover most of it, weighting each toon-shaded part by its size, so a pet's
 * chute is "in the pet's colours" without a second table of them to keep in
 * step with the models (`pets.ts` keeps its recipes to itself, and the toys
 * and the keychain creatures have none). Outlines, see-through parts and the
 * near-black of eyes are left out. A pet with one colour gets it twice;
 * anything unreadable gets the cream the house palette softens towards.
 */
export function coloursOf(model: Object3D): readonly [number, number] {
  const weights = new Map<number, number>();
  model.updateWorldMatrix(true, true);
  model.traverse((object) => {
    if (!(object instanceof Mesh) || isOutlineMesh(object) || !object.visible) return;
    const geometry = object.geometry as BufferGeometry;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    _sphere.copy(geometry.boundingSphere!);
    object.matrixWorld.decompose(new Vector3(), new Quaternion(), _scale);
    const size = _sphere.radius * Math.max(_scale.x, _scale.y, _scale.z);
    const list = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of list) {
      if (!(material instanceof MeshToonMaterial) || material.transparent) continue;
      if (material.color.getHSL({ h: 0, s: 0, l: 0 }).l < 0.12) continue;
      const hex = material.color.getHex();
      weights.set(hex, (weights.get(hex) ?? 0) + size * size);
    }
  });
  const ranked = [...weights.entries()].sort((p, q) => q[1] - p[1]).map(([hex]) => hex);
  const first = ranked[0] ?? PALETTE.blossomWhite;
  // The second is the biggest that reads as different from the first.
  const second =
    ranked.slice(1).find((hex) => {
      _a.setHex(first);
      _b.setHex(hex);
      return Math.abs(_a.r - _b.r) + Math.abs(_a.g - _b.g) + Math.abs(_a.b - _b.b) > 0.18;
    }) ?? first;
  return [first, second];
}
