import { Box3, BoxGeometry, Group, Matrix4, Mesh, type Material, type MeshToonMaterial } from 'three';
import { toonMaterial } from '../style/materials';
import type { GlbPart } from '../style/glb';
import { arcadeBaked, arcadeGlbParts, arcadePaint, arcadePlaced, arcadeStyle } from './arcadeParts';
import { ARCADE_EXTERIOR_GLB } from '../../world/arcade/exteriorModel';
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
  if (parts) return parts;
  // The bytes are fetched with the game (`world/arcade/exteriorModel.ts`).
  const glb = ARCADE_EXTERIOR_GLB.loaded;
  if (!glb) {
    throw new Error(
      `arcadeAssets: ${ARCADE_EXTERIOR_GLB.name} has not loaded — main.ts's loadGame() fetches it with the game, ` +
        'and a Node check through scripts/lib/eagerInteriors.mts.',
    );
  }
  parts = arcadeGlbParts(glb.ARCADE_GLB_BASE64, ARCADE_EXTERIOR_STYLES, 'arcade.glb');
  return parts;
}

const styleOf = (name: string): ArcadeNodeStyle => arcadeStyle(ARCADE_EXTERIOR_STYLES, name);
/**
 * The inner doors are a slab whose two ends are buried in the vestibule's
 * jambs: the welded hull rounds its corners back out 1.7 mm off the jamb's
 * face, a seam `check:coplanar` found on the first park built with it.
 */
const PLAIN_HULL = new Set(['ext-door']);
const placed = (part: GlbPart, material?: Material): Mesh =>
  arcadePlaced(part, styleOf(part.name), material, PLAIN_HULL.has(part.name) ? 'plain' : 'smooth');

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
    const bodyMaterial = arcadePaint(styleOf('ext-body').colour, false);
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
  root.add(arcadeBaked(source, 'arcade-exterior'));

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
