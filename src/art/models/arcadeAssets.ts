import { Box3, BoxGeometry, Group, Matrix4, Mesh, type Material, type MeshToonMaterial } from 'three';
import { addOutline, decal, markShared, solid, toonMaterial } from '../style/materials';
import { base64ToArrayBuffer, readGlbParts, type GlbPart } from '../style/glb';
import { bakeModel, bakedBodyMaterial, bakedOutlineMaterial } from '../style/bake';
import { ARCADE_GLB_BASE64 } from '../assets/arcadeGlb';
import { ARCADE_EXTERIOR_STYLES, type ArcadeNodeStyle } from './arcadeStyles';
import { ARCADE_BACK_Z, ARCADE_DOOR_HALF, ARCADE_FRONT_Z, ARCADE_HALF_X } from '../../world/arcade/dimensions';
import { ARCADE_DOOR_LEAVES_Z } from '../../world/arcade/layout';

/**
 * **The arcade's exterior (#791)** — the Artist's giant walk-in arcade
 * cabinet (`arcade.glb`, `art/blend/ARCADE_CONTRACT.md`), coloured node by
 * node from `arcadeStyles.ts` and baked for draw calls the way the library's
 * furniture is (`art/style/bake.ts`): every painted part into one
 * vertex-coloured toon mesh, every outline into one back-face mesh, each glow
 * colour into its own.
 *
 * Kept out of the bake, each for its own reason:
 *
 * - **`ext-door-frame`**, its own mesh: it is the door's front, the thing the
 *   paving runs to (`test/procgen/invariants.ts` measures the doorstep off
 *   it by name).
 * - **`ext-bulbs-a` and `ext-bulbs-b`**, each with a material of its own, so
 *   the two sets can chase out of phase ({@link ArcadeExterior.chase}); each
 *   carries a `userData` handle, which is what tells the park's static
 *   batching to leave it whole (`world/staticBatch.ts`).
 *
 * The colliders never read this file: they are `world/arcade/shell.ts`'s,
 * from the contract's statement of what is solid.
 *
 * Building-local: origin on the ground at the plot's centre, +Z out through
 * the door. The authored body runs 0.3 m below y 0; where the planet falls
 * away further under a corner, a skirt carries it on down.
 */
export interface ArcadeExterior {
  readonly root: Group;
  /** The two chaser-bulb sets' meshes — animated, so never batched. */
  readonly animated: readonly Mesh[];
  /** Sets the chase's phase: `t` in seconds. */
  chase(t: number): void;
}

/** How deep the authored body runs below its base (`ARCADE_CONTRACT.md`). */
const AUTHORED_SINK = 0.3;
/** How bright a lit bulb glows, and a dim one — the chase's two states. */
const BULB_LIT = 1;
const BULB_DIM = 0.22;
/** Chase steps a second. */
const CHASE_RATE = 2.5;

let parts: Map<string, GlbPart> | null = null;
function exteriorParts(): Map<string, GlbPart> {
  if (!parts) {
    parts = readGlbParts(base64ToArrayBuffer(ARCADE_GLB_BASE64));
    for (const name of parts.keys()) {
      if (!ARCADE_EXTERIOR_STYLES[name]) throw new Error(`arcadeAssets: arcade.glb's node '${name}' has no row in arcadeStyles.ts`);
    }
    for (const name of Object.keys(ARCADE_EXTERIOR_STYLES)) {
      if (!parts.has(name)) throw new Error(`arcadeAssets: arcadeStyles.ts names '${name}', which arcade.glb does not have`);
    }
    for (const part of parts.values()) markShared(part.geometry);
  }
  return parts;
}

/** One material per paint, shared — the kits' rule. */
const materials = new Map<string, Material>();
function paint(style: ArcadeNodeStyle): Material {
  const key = `${style.colour}:${style.glow === true}`;
  let material = materials.get(key);
  if (!material) {
    material = markShared(toonMaterial(style.colour, style.glow ? { emissive: style.colour, emissiveIntensity: 0.9 } : {}));
    materials.set(key, material);
  }
  return material;
}

function styleOf(name: string): ArcadeNodeStyle {
  const style = ARCADE_EXTERIOR_STYLES[name];
  if (!style) throw new Error(`arcadeAssets: no style for node '${name}'`);
  return style;
}

/** A node's mesh, its own transform carried across, painted and outlined by its row. */
function placed(part: GlbPart, material: Material = paint(styleOf(part.name))): Mesh {
  const style = styleOf(part.name);
  const mesh = new Mesh(part.geometry, material);
  mesh.name = part.name;
  mesh.position.copy(part.position);
  mesh.quaternion.copy(part.quaternion);
  mesh.scale.copy(part.scale);
  if (style.glow) decal(mesh);
  else solid(mesh);
  if (style.outline !== undefined) addOutline(mesh, style.outline);
  return mesh;
}

/** Glow materials for the baked glows, shared by colour and strength. */
const glowMaterials = new Map<string, Material>();
function glowMaterial(colour: number, intensity: number): Material {
  const key = `${colour}:${intensity}`;
  let material = glowMaterials.get(key);
  if (!material) {
    material = markShared(toonMaterial(colour, { emissive: colour, emissiveIntensity: intensity }));
    glowMaterials.set(key, material);
  }
  return material;
}

const UNBAKED = new Set(['ext-door-frame', 'ext-bulbs-a', 'ext-bulbs-b']);

/**
 * The exterior, its body carried `skirt` metres below its base where the
 * ground falls away (`world/arcade/shell.ts`'s `arcadeSkirtDepth`).
 */
export function createArcadeExterior(skirt = AUTHORED_SINK): ArcadeExterior {
  const all = exteriorParts();
  const root = new Group();
  root.name = 'arcade-exterior';

  // Everything but the unbaked three, built and then baked.
  const source = new Group();
  for (const part of all.values()) if (!UNBAKED.has(part.name)) source.add(placed(part));
  // The skirt: the body's own colour, carried down under the body less the vestibule.
  if (skirt > AUTHORED_SINK + 1e-3) {
    const bodyMaterial = paint(styleOf('ext-body'));
    const top = -AUTHORED_SINK + 0.05;
    const box = (x0: number, x1: number, z0: number, z1: number): void => {
      const mesh = new Mesh(new BoxGeometry(x1 - x0, top + skirt, z1 - z0), bodyMaterial);
      mesh.position.set((x0 + x1) / 2, (top - skirt) / 2, (z0 + z1) / 2);
      source.add(mesh);
    };
    box(-ARCADE_HALF_X, ARCADE_HALF_X, ARCADE_BACK_Z, ARCADE_DOOR_LEAVES_Z);
    box(-ARCADE_HALF_X, -ARCADE_DOOR_HALF, ARCADE_DOOR_LEAVES_Z, ARCADE_FRONT_Z);
    box(ARCADE_DOOR_HALF, ARCADE_HALF_X, ARCADE_DOOR_LEAVES_Z, ARCADE_FRONT_Z);
  }
  const baked = bakeModel(source);
  const body = solid(new Mesh(baked.body, bakedBodyMaterial()));
  body.name = 'arcade-exterior-body';
  root.add(body);
  if (baked.outline) {
    const outline = new Mesh(baked.outline, bakedOutlineMaterial());
    outline.name = 'arcade-exterior-outline';
    root.add(outline);
  }
  for (const [index, glow] of baked.glows.entries()) {
    const mesh = decal(new Mesh(glow.geometry, glowMaterial(glow.colour, glow.intensity)));
    mesh.name = `arcade-exterior-glow-${index}`;
    root.add(mesh);
  }

  // The door frame, whole and by name.
  const frame = all.get('ext-door-frame');
  if (!frame) throw new Error("arcadeAssets: arcade.glb has no 'ext-door-frame'");
  root.add(placed(frame));

  // The chaser bulbs: a material each, so the two sets can be lit in turn.
  const bulb = (name: string): { mesh: Mesh; material: MeshToonMaterial } => {
    const part = all.get(name);
    if (!part) throw new Error(`arcadeAssets: arcade.glb has no '${name}'`);
    const colour = styleOf(name).colour;
    const material = toonMaterial(colour, { emissive: colour, emissiveIntensity: BULB_LIT });
    const mesh = placed(part, material);
    // The handle that tells static batching somebody drives this (`staticBatch.ts`).
    mesh.userData['chase'] = material;
    root.add(mesh);
    return { mesh, material };
  };
  const a = bulb('ext-bulbs-a');
  const b = bulb('ext-bulbs-b');

  return {
    root,
    animated: [a.mesh, b.mesh],
    chase(t: number): void {
      const even = Math.floor(t * CHASE_RATE) % 2 === 0;
      a.material.emissiveIntensity = even ? BULB_LIT : BULB_DIM;
      b.material.emissiveIntensity = even ? BULB_DIM : BULB_LIT;
    },
  };
}

/**
 * **A node's drawn extent**, building-local — measured off the shipped
 * geometry, so whatever needs a drawn height (the upper storeys' banded
 * colliders, `world/arcade/shell.ts`) asks the one owner of the shape rather
 * than restating it.
 */
export function arcadeExteriorExtent(node: string): Box3 {
  const part = exteriorParts().get(node);
  if (!part) throw new Error(`arcadeAssets: arcade.glb has no '${node}'`);
  part.geometry.computeBoundingBox();
  const box = part.geometry.boundingBox;
  if (!box) throw new Error(`arcadeAssets: '${node}' has no extent`);
  return box.clone().applyMatrix4(new Matrix4().compose(part.position, part.quaternion, part.scale));
}
