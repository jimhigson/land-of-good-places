import { modelBytes } from '../../core/modelFile';
import { Group, Mesh } from 'three';
import spookyHouseUrl from '../assets/spookyHouse.glb?url';
import { readGlbParts, type GlbPart } from '../style/glb';
import { addOutline, disposeTree, groundLook, solid, toonMaterial } from '../style/materials';
import { raggedEdges, SLATE_EDGE } from '../style/raggedEdges';
import { visibleBounds } from '../style/measure';
import { PALETTE } from '../../core/palette';
import { createSpookyGhosts } from './spookyGhosts';

/**
 * **The Spooky House's outside** — a purple haunted house, modelled in Blender
 * to look like its drawing on the park map.
 *
 * Jim, 16 Dec 2026: *"the spooky house should look like it looks on the map,
 * currently it looks again like a stall, nothing like what it is - model in
 * blender please"*. The map's drawing of the day (`drawSpookyHouse`, since
 * removed: the map now pictures this model itself) was the reference: purple walls, a steep roof gabled to the front, warm
 * windows, a boarded door and little ghosts. `art/blend/spooky_house_build.py`
 * owns the shape; this file owns the colour, exactly as `gateArch.ts` does for
 * the entrance arch. The numbers the two share live in
 * `world/spookyHouse/dimensions.ts`.
 *
 * Only the outside changed. It is still the Spooky House stall
 * (`minigames/stalls.ts`): she stands at the door, presses, and the curtain
 * drops on the same mini-game as before.
 */

const parts: Map<string, GlbPart> = readGlbParts(modelBytes(spookyHouseUrl));

interface PartStyle {
  readonly colour: number;
  /** Inverted-hull outline thickness in local metres, or omitted for none. */
  readonly outline?: number;
  /** Lit from within: the windows. */
  readonly glow?: true;
  /** Where its shades meet, they do so slate by slate. */
  readonly slates?: true;
}

/**
 * One row per node in `spookyHouse.glb`. A node with no row, or a row with no
 * node, throws at load rather than rendering grey or silently going missing.
 */
const STYLES: Readonly<Record<string, PartStyle>> = {
  'spooky-plinth': { colour: PALETTE.stoneGreyDeep, outline: 0.025 },
  'spooky-walls': { colour: PALETTE.spookyPurple, outline: 0.03 },
  'spooky-trim': { colour: PALETTE.spookyPurpleDeep, outline: 0.015 },
  'spooky-windows': { colour: PALETTE.spookyWindow, glow: true },
  'spooky-door': { colour: PALETTE.woodDark, outline: 0.02 },
  'spooky-boards': { colour: PALETTE.wood, outline: 0.015 },
  'spooky-roof': { colour: PALETTE.spookyPurpleLight, outline: 0.03, slates: true },
  'spooky-roof-trim': { colour: PALETTE.spookyPurpleDeep, outline: 0.02 },
  'spooky-hood': { colour: PALETTE.spookyPurpleLight, outline: 0.02, slates: true },
  'spooky-chimney': { colour: PALETTE.stoneGreyDeep, outline: 0.025 },
  'spooky-ghost': { colour: 0xffffff, outline: 0.02 },
  'spooky-ghost-face': { colour: PALETTE.ink },
};

{
  const nodes = [...parts.keys()].sort();
  const rows = Object.keys(STYLES).sort();
  if (nodes.join() !== rows.join()) {
    throw new Error(`spookyHouse: spookyHouse.glb's nodes (${nodes.join(', ')}) and STYLES (${rows.join(', ')}) disagree — run \`pnpm run blend:spooky-house\``);
  }
}

/**
 * The `.glb`'s one ghost, body and face: not stood where it was authored but
 * flown round the house (`spookyGhosts.ts`), so not built by the loop below.
 */
const GHOST_BODY = 'spooky-ghost';
const GHOST_FACE = 'spooky-ghost-face';

/**
 * **What she bumps into**: each entry one solid, made from exactly these drawn
 * meshes (`minigames/stalls.ts` makes them, owned by `'booth'`). Everything
 * drawn is in one of them but the ghosts, which fly and are deliberately not
 * solid (`spookyGhosts.ts` says why). Never a box round a part that is not
 * one: a box round the walls would take in the whole rectangle up to the
 * attic's apex and stand her on air over the eaves. Nor a hull round parts on
 * different faces of the house: the window trim's hull ran flat between the
 * corner boards, 0.16 m proud of every wall (the corner boards are 0.32 m
 * square on the corners), so she stopped short of the drawn wall all the way
 * round, and the walls' bellied out from the plinth's 0.12 m lip
 * (`check:collider-fit`, #946). The walls, the trim, the roof and its trim are
 * their own triangles; the door, the hood and the chimney, each one lump, are
 * hulls, so a slope stays a slope — the door's arched top among them, which a
 * box stood 0.10 m over at its shoulders.
 */
export interface SpookyHouseSolid {
  readonly meshes: readonly Mesh[];
  readonly shape: 'box' | 'hull' | 'mesh';
  readonly what: string;
}

export interface SpookyHouseExterior {
  readonly root: Group;
  /** Top of the house, outline included — the house's own drawing, not the ghosts flying over it. */
  readonly height: number;
  readonly solids: readonly SpookyHouseSolid[];
  /** Flies the ghosts on by `dt` seconds of the park's clock (`FrameContext.dt`): zero holds them still. */
  update(dt: number): void;
  dispose(): void;
}

function houseMesh(name: string): Mesh {
  const style = STYLES[name];
  const part = parts.get(name);
  if (!style || !part) throw new Error(`spookyHouse: no node or no style for '${name}'`);
  const mesh = new Mesh(
    part.geometry,
    toonMaterial(style.colour, style.glow ? { emissive: style.colour, emissiveIntensity: 0.7 } : {}),
  );
  if (style.slates && groundLook === 'grass') raggedEdges(mesh.material, { on: 'slopes', kind: SLATE_EDGE });
  mesh.name = name;
  // Every node is authored in the house's own frame with its placement baked
  // in — `spooky_house_export.py` asserts no node carries a transform.
  solid(mesh);
  if (style.outline !== undefined) addOutline(mesh, style.outline);
  return mesh;
}

/**
 * Builds the house. **Origin** is the ground at the middle of the house and
 * the door faces **+Z**, the stall contract (ART_DIRECTION §7), so a booth's
 * `root.rotation.y` turns it to face the camera like any other.
 */
export function createSpookyHouseExterior(): SpookyHouseExterior {
  const root = new Group();
  root.name = 'stall:spookyHouse';
  const mesh = new Map<string, Mesh>();
  for (const name of Object.keys(STYLES)) {
    if (name === GHOST_BODY || name === GHOST_FACE) continue;
    const part = houseMesh(name);
    mesh.set(name, part);
    root.add(part);
  }
  const of = (...names: string[]): Mesh[] => names.map((name) => mesh.get(name) as Mesh);
  const height = visibleBounds(root).top;

  // The ghosts: flying, and deliberately not solid (`spookyGhosts.ts`).
  const ghostBody = parts.get(GHOST_BODY);
  const ghostFace = parts.get(GHOST_FACE);
  const bodyStyle = STYLES[GHOST_BODY];
  const faceStyle = STYLES[GHOST_FACE];
  if (!ghostBody || !ghostFace || !bodyStyle || !faceStyle) {
    throw new Error("spookyHouse: the ghost's body or face is missing");
  }
  const ghosts = createSpookyGhosts(ghostBody.geometry, ghostFace.geometry, {
    bodyColour: bodyStyle.colour,
    faceColour: faceStyle.colour,
  });
  for (const ghostMesh of ghosts.meshes) root.add(ghostMesh);

  return {
    root,
    height,
    solids: [
      { meshes: of('spooky-plinth', 'spooky-walls'), shape: 'mesh', what: 'spooky house walls' },
      { meshes: of('spooky-trim', 'spooky-windows'), shape: 'mesh', what: 'spooky house windows' },
      { meshes: of('spooky-door', 'spooky-boards'), shape: 'hull', what: 'spooky house door' },
      { meshes: of('spooky-roof'), shape: 'mesh', what: 'spooky house roof' },
      { meshes: of('spooky-roof-trim'), shape: 'mesh', what: 'spooky house roof' },
      { meshes: of('spooky-hood'), shape: 'hull', what: 'spooky house door hood' },
      { meshes: of('spooky-chimney'), shape: 'hull', what: 'spooky house chimney' },
    ],
    update: (dt) => ghosts.update(dt),
    dispose: () => {
      ghosts.dispose();
      disposeTree(root);
    },
  };
}
