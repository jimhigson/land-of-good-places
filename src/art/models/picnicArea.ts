import { Group, Mesh, type MeshToonMaterial } from 'three';
import type * as PicnicAreaGlbModule from '../assets/picnicAreaGlb';
import { chunkPart } from '../../world/lazyChunks';
import { base64ToArrayBuffer, readGlbParts, type GlbPart } from '../style/glb';
import { addSmoothOutline, markShared, solid, toonMaterial } from '../style/materials';
import { PICNIC_AREA_STYLES } from './picnicAreaStyles';

/**
 * **The fireworks picnic area's furniture** (issue #1043) — the Sculta model
 * (`art/sculta/picnic_area.sculta`, `pnpm run sculpt:picnic-area`) painted
 * from {@link PICNIC_AREA_STYLES}.
 *
 * Each piece is every node of the `.glb` whose name starts with it, at the
 * piece's own origin on the ground. `world/fireworks/PicnicArea.ts` stands
 * them and makes them solid.
 *
 * Its bytes are a chunk of their own, fetched with the game by `main.ts`'s
 * `loadGame()` (`check:boot-chunk`'s budget), as the wheelchair's are.
 */
export const PICNIC_AREA_GLB = chunkPart<typeof PicnicAreaGlbModule>(
  'the picnic area',
  'src/art/assets/picnicAreaGlb.ts',
  () => import('../assets/picnicAreaGlb'),
);

export type PicnicPiece = 'table' | 'food' | 'lantern' | 'sign' | 'rockets' | 'rug' | 'basket';

let readParts: Map<string, GlbPart> | null = null;

function picnicParts(): Map<string, GlbPart> {
  if (readParts) return readParts;
  const glb = PICNIC_AREA_GLB.loaded;
  if (!glb) {
    throw new Error(
      `picnicArea: ${PICNIC_AREA_GLB.name} has not loaded. main.ts's loadGame() fetches it with the game, and a Node ` +
        'check through scripts/lib/eagerInteriors.mts.',
    );
  }
  const parts = readGlbParts(base64ToArrayBuffer(glb.PICNIC_AREA_GLB_BASE64));
  for (const [name, part] of parts) {
    if (!PICNIC_AREA_STYLES[name]) throw new Error(`picnicArea: node '${name}' has no entry in PICNIC_AREA_STYLES`);
    markShared(part.geometry);
  }
  for (const name of Object.keys(PICNIC_AREA_STYLES)) {
    if (!parts.has(name)) throw new Error(`picnicArea: '${name}' is styled but is not a node in picnicArea.glb`);
  }
  readParts = parts;
  return parts;
}

/** One piece of furniture, its nodes named meshes under a group at its foot. */
export function createPicnicPiece(piece: PicnicPiece): Group {
  const root = new Group();
  root.name = `prop.picnic.${piece}`;
  for (const [name, part] of picnicParts()) {
    if (!name.startsWith(`${piece}_`)) continue;
    const style = PICNIC_AREA_STYLES[name]!;
    const material: MeshToonMaterial = toonMaterial(style.colour, style.glows ? { emissive: style.colour, emissiveIntensity: 0.55 } : {});
    const mesh = solid(new Mesh(part.geometry, material));
    mesh.name = name;
    // Sculta's normals are split at hard edges; her rainbow outline wants them joined.
    // Said on the shape, never on the mesh: a mesh carrying `userData` is taken for
    // one somebody moves (`staticFreeze.ts`), and the whole picnic was left out of
    // the static merge for it, 65 draws a frame at the gate.
    part.geometry.userData['smoothShell'] = true;
    mesh.position.copy(part.position);
    mesh.quaternion.copy(part.quaternion);
    mesh.scale.copy(part.scale);
    if (style.outline !== undefined) addSmoothOutline(mesh, style.outline);
    root.add(mesh);
  }
  return root;
}
