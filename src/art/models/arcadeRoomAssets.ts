import { BoxGeometry, CylinderGeometry, Group, Mesh, SphereGeometry, type BufferGeometry, type Material } from 'three';
import { addOutline, decal, markShared, solid, toonMaterial } from '../style/materials';
import { starGeometry } from '../style/shapes';
import { ARCADE_CABINET_LIVERIES, ARCADE_CABINET_STYLES, ARCADE_ROOM_STYLES, type ArcadeNodeStyle } from './arcadeStyles';
import {
  ARCADE_CABINET_DEPTH,
  ARCADE_CABINET_HEIGHT,
  ARCADE_CABINET_PANEL_Y,
  ARCADE_CABINET_SCREEN_Y,
  ARCADE_CABINET_WIDTH,
  type ArcadeCabinetModel,
} from '../../world/arcade/dimensions';

/**
 * **The arcade's cabinets (#791)**, built from primitives to the contract
 * until the Artist's `arcadeRoom.glb` lands (`art/blend/ARCADE_CONTRACT.md`):
 * the same footprint (`ARCADE_CABINET_WIDTH` × `ARCADE_CABINET_DEPTH`), the
 * same height to the marquee, the control panel's front edge and the screen's
 * centre where the contract puts them, every node named and coloured by its
 * row in `arcadeStyles.ts` — so the swap changes the shapes and nothing else.
 *
 * Cabinet-local: origin on the floor at the footprint's centre, the screen
 * and controls facing +Z.
 */

/** One material per paint, shared by every cabinet that uses it — the kits' rule. */
const materials = new Map<string, Material>();
function paint(colour: number, glow: boolean): Material {
  const key = `${colour}:${glow}`;
  let material = materials.get(key);
  if (!material) {
    material = markShared(toonMaterial(colour, glow ? { emissive: colour, emissiveIntensity: 0.9 } : { emissive: colour, emissiveIntensity: 0.12 }));
    materials.set(key, material);
  }
  return material;
}

function styleOf(table: Readonly<Record<string, ArcadeNodeStyle>>, node: string): ArcadeNodeStyle {
  const style = table[node];
  if (!style) throw new Error(`arcadeRoomAssets: no style for node '${node}' in arcadeStyles.ts`);
  return style;
}

/** A room node's paint (`room-*`), for the room's shell. */
export function arcadeRoomPaint(node: string): Material {
  const style = styleOf(ARCADE_ROOM_STYLES, node);
  return paint(style.colour, style.glow === true);
}

/**
 * **One cabinet**, its parts named `cab-<model>-<role>`. `slotId` picks a
 * livery from `ARCADE_CABINET_LIVERIES` for a generic cabinet that has one,
 * so no two side by side are alike.
 */
export function createArcadeCabinet(model: ArcadeCabinetModel, slotId: string): Group {
  const root = new Group();
  root.name = `arcade-cabinet-${slotId}`;
  const livery = ARCADE_CABINET_LIVERIES[slotId];
  const node = (role: string): string => `cab-${model}-${role}`;
  const add = (role: string, geometry: BufferGeometry, x: number, y: number, z: number): Mesh => {
    const style = styleOf(ARCADE_CABINET_STYLES, node(role));
    const colour = livery && style.recolour ? livery[style.recolour] : style.colour;
    const mesh = new Mesh(geometry, paint(colour, style.glow === true));
    mesh.name = node(role);
    mesh.position.set(x, y, z);
    if (style.glow) decal(mesh);
    else solid(mesh);
    if (style.outline !== undefined) addOutline(mesh, style.outline);
    root.add(mesh);
    return mesh;
  };
  const box = (role: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Mesh =>
    add(role, new BoxGeometry(x1 - x0, y1 - y0, z1 - z0), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);

  const hx = ARCADE_CABINET_WIDTH / 2;
  const hz = ARCADE_CABINET_DEPTH / 2;
  const top = ARCADE_CABINET_HEIGHT;
  const panelY = ARCADE_CABINET_PANEL_Y;
  const screenY = ARCADE_CABINET_SCREEN_Y;
  const screenHalf = 0.36;

  // The body: a lower cabinet to the panel, the tall back behind the screen,
  // and the marquee's box on top — side panels in the trim colour.
  box('body', -hx + 0.06, hx - 0.06, 0, panelY - 0.12, -hz, hz - 0.45);
  box('body', -hx + 0.06, hx - 0.06, panelY - 0.12, top - 0.42, -hz, -0.05);
  box('trim', -hx, -hx + 0.06, 0, top, -hz, hz - 0.45);
  box('trim', hx - 0.06, hx, 0, top, -hz, hz - 0.45);
  // The control panel, overhanging to the footprint's front edge.
  box('panel', -hx + 0.06, hx - 0.06, panelY - 0.12, panelY, -0.05, hz);
  add('stick', new CylinderGeometry(0.025, 0.03, 0.14, 8), -0.32, panelY + 0.07, hz - 0.22);
  add('ball', new SphereGeometry(0.06, 12, 8), -0.32, panelY + 0.16, hz - 0.22);
  for (let i = 0; i < 3; i += 1) {
    add('buttons', new CylinderGeometry(0.05, 0.05, 0.04, 12), 0.02 + i * 0.16, panelY + 0.02, hz - 0.2 - (i % 2) * 0.08);
  }
  // The screen in its bezel, tipped back a touch, centred where the contract puts it.
  box('bezel', -hx + 0.1, hx - 0.1, screenY - screenHalf - 0.08, screenY + screenHalf + 0.08, -0.08, -0.02);
  box('screen', -hx + 0.16, hx - 0.16, screenY - screenHalf, screenY + screenHalf, -0.03, 0);
  // The marquee: a lit box across the top.
  box('body', -hx + 0.06, hx - 0.06, top - 0.42, top, -hz, 0.12);
  box('marquee', -hx + 0.1, hx - 0.1, top - 0.36, top - 0.06, 0.12, 0.15);
  // Side art: a stripe down each side.
  box('art', -hx - 0.01, -hx, 0.5, top - 0.6, -hz + 0.15, hz - 0.65);
  box('art', hx, hx + 0.01, 0.5, top - 0.6, -hz + 0.15, hz - 0.65);

  if (model === 'keeb') {
    // Keeb-Kerb's star topper and its bubbles up the sides.
    const topper = add('topper', starGeometry(0.32, 0.08), 0, top + 0.34, -0.2);
    topper.name = 'cab-keeb-topper';
    for (const [x, y] of [[-hx - 0.02, 0.9], [-hx - 0.02, 1.5], [hx + 0.02, 1.2], [hx + 0.02, 2.0]] as const) {
      add('bubbles', new SphereGeometry(0.09, 12, 8), x, y, 0);
    }
  }
  return root;
}
