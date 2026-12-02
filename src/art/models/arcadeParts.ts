import { Group, Mesh, type Material, type Object3D } from 'three';
import { addOutline, addSmoothOutline, decal, markShared, solid, toonMaterial } from '../style/materials';
import { base64ToArrayBuffer, readGlbParts, type GlbPart } from '../style/glb';
import { bakeModel, bakedBodyMaterial, bakedOutlineMaterial } from '../style/bake';
import type { ArcadeNodeStyle } from './arcadeStyles';

/**
 * **What the arcade's two loaders share (#791)**: reading a `.glb` against
 * its rows in `arcadeStyles.ts`, painting and outlining a node by its row, and
 * baking a group of them into a body, an outline and a glow mesh per colour —
 * `art/style/bake.ts`'s bake, the library furniture's.
 *
 * The exterior (`arcadeAssets.ts`) loads with the park; the room and its
 * cabinets (`arcadeRoomAssets.ts`) are a lazy chunk. Both read this, so it
 * owns nothing heavier than the bake.
 */

/**
 * The parts of a `.glb`, checked against its style table both ways: a node
 * with no row has no colour, and a row with no node is a stale table — either
 * is a broken asset, and says so at load rather than drawing ink.
 */
export function arcadeGlbParts(base64: string, styles: Readonly<Record<string, ArcadeNodeStyle>>, file: string): Map<string, GlbPart> {
  const parts = readGlbParts(base64ToArrayBuffer(base64));
  for (const name of parts.keys()) {
    if (!styles[name]) throw new Error(`arcade: ${file}'s node '${name}' has no row in arcadeStyles.ts`);
  }
  for (const name of Object.keys(styles)) {
    if (!parts.has(name)) throw new Error(`arcade: arcadeStyles.ts names '${name}', which ${file} does not have`);
  }
  for (const part of parts.values()) markShared(part.geometry);
  return parts;
}

export function arcadeStyle(styles: Readonly<Record<string, ArcadeNodeStyle>>, name: string): ArcadeNodeStyle {
  const style = styles[name];
  if (!style) throw new Error(`arcade: no style for node '${name}' in arcadeStyles.ts`);
  return style;
}

/** How strongly a glow part glows. */
export const ARCADE_GLOW = 0.9;

/** One material per paint, shared — the kits' rule. */
const materials = new Map<string, Material>();
export function arcadePaint(colour: number, glow: boolean, intensity = ARCADE_GLOW): Material {
  const key = `${colour}:${glow}:${intensity}`;
  let material = materials.get(key);
  if (!material) {
    material = markShared(toonMaterial(colour, glow ? { emissive: colour, emissiveIntensity: intensity } : {}));
    materials.set(key, material);
  }
  return material;
}

/**
 * A node's mesh, its own transform carried across, painted (in `colour`, or
 * its row's) and outlined by its row. The outline is the welded kind by
 * default — the Artist's parts have hard edges, and a plain hull splits at
 * every one — and the plain kind (`hull: 'plain'`) for a slab whose edges are
 * buried in a neighbour, where the welded hull's rounded corners come back
 * out within a couple of millimetres of the neighbour's face and fight it
 * (`check:coplanar`; the arcade's inner doors against the vestibule's jambs).
 */
export function arcadePlaced(
  part: GlbPart,
  style: ArcadeNodeStyle,
  material: Material = arcadePaint(style.colour, style.glow === true),
  hull: 'smooth' | 'plain' = 'smooth',
): Mesh {
  const mesh = new Mesh(part.geometry, material);
  mesh.name = part.name;
  mesh.position.copy(part.position);
  mesh.quaternion.copy(part.quaternion);
  mesh.scale.copy(part.scale);
  if (style.glow) decal(mesh);
  else solid(mesh);
  if (style.outline !== undefined) {
    if (hull === 'plain') addOutline(mesh, style.outline);
    else addSmoothOutline(mesh, style.outline);
  }
  return mesh;
}

/**
 * **`source`, baked**: its painted parts into one vertex-coloured toon mesh,
 * its outlines into one back-face mesh, each glow colour into one more. The
 * meshes come back under a new group named `name`.
 */
export function arcadeBaked(source: Object3D, name: string): Group {
  const baked = bakeModel(source);
  const group = new Group();
  group.name = name;
  const body = solid(new Mesh(baked.body, bakedBodyMaterial()));
  body.name = `${name}-body`;
  group.add(body);
  if (baked.outline) {
    const outline = new Mesh(baked.outline, bakedOutlineMaterial());
    outline.name = `${name}-outline`;
    group.add(outline);
  }
  for (const [index, glow] of baked.glows.entries()) {
    const mesh = decal(new Mesh(glow.geometry, arcadePaint(glow.colour, true, glow.intensity)));
    mesh.name = `${name}-glow-${index}`;
    group.add(mesh);
  }
  return group;
}
