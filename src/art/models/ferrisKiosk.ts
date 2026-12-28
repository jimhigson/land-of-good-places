import { modelBytes } from '../../core/modelFile';
import { Group, Mesh } from 'three';
import ferrisCarPartsUrl from '../assets/ferrisCarParts.glb?url';
import ferrisKioskUrl from '../assets/ferrisKiosk.glb?url';
import { readGlbParts, type GlbPart } from '../style/glb';
import { addOutline, disposeTree, solid, toonMaterial } from '../style/materials';
import { visibleBounds } from '../style/measure';
import {
  FERRIS_KIOSK_DEPTH,
  FERRIS_KIOSK_PLINTH,
  FERRIS_KIOSK_WALL_TOP,
  FERRIS_KIOSK_WIDTH,
} from '../../minigames/ferrisWheel/wheelPlan';
import { FERRIS_KIOSK_STYLES } from './ferrisKioskStyles';

/**
 * **The Space Ferris Wheel's ticket kiosk** — the Sculta model
 * (`art/sculta/ferris_kiosk.sculta`, `pnpm run sculpt:ferris-kiosk`) painted in
 * the wheel's own colours ({@link FERRIS_KIOSK_STYLES}).
 *
 * Origin at the middle of its foot, window facing `+Z`. The caller stands it
 * against the wheel's deck (`minigames/ferrisWheel/kioskProp.ts`).
 */
const parts: Map<string, GlbPart> = readGlbParts(modelBytes(ferrisKioskUrl));

const carParts: Map<string, GlbPart> = readGlbParts(modelBytes(ferrisCarPartsUrl));

/** A piece of what the wheel's cars have in common (their boosters and bench, `minigames/ferrisWheel/boosters.ts`), which is here because the wheel stands in the park with its kiosk. */
export function carPart(name: string): GlbPart {
  const found = carParts.get(name);
  if (!found) throw new Error(`ferrisKiosk: '${name}' is not a node in ferrisCarParts.glb`);
  return found;
}

function part(name: string): GlbPart {
  const found = parts.get(name);
  if (!found) {
    throw new Error(`ferrisKiosk: '${name}' is not a node in ferrisKiosk.glb. The file has: ${[...parts.keys()].sort().join(', ')}.`);
  }
  return found;
}

for (const name of parts.keys()) {
  if (!FERRIS_KIOSK_STYLES[name]) throw new Error(`ferrisKiosk: node '${name}' has no entry in FERRIS_KIOSK_STYLES`);
}

/**
 * **The shipped walls are the size `wheelPlan.ts` says**, checked at load: the
 * Sculta source is handed those sizes by the sculpt script, so this only fails
 * if the `.glb` was not rebuilt after they changed — which is the moment to be
 * told, not the moment a child finds the claim and the drawing a hand apart.
 */
function assertWallsMatchThePlan(): void {
  const walls = part('ferris_kiosk_walls').geometry;
  const plinth = part('ferris_kiosk_plinth').geometry;
  walls.computeBoundingBox();
  plinth.computeBoundingBox();
  const box = walls.boundingBox;
  if (!box || !plinth.boundingBox) throw new Error('ferrisKiosk: the walls or the plinth have no vertices');
  const measured = {
    width: box.max.x - box.min.x,
    depth: box.max.z - box.min.z,
    // The floor is the plinth's top; the walls start 2 cm down inside it.
    floor: plinth.boundingBox.max.y, // flat-ok: the .glb part's own object-local geometry box, before it is placed
    top: box.max.y, // flat-ok: the .glb part's own object-local geometry box, before it is placed
  };
  const planned = { width: FERRIS_KIOSK_WIDTH, depth: FERRIS_KIOSK_DEPTH, floor: FERRIS_KIOSK_PLINTH, top: FERRIS_KIOSK_WALL_TOP };
  for (const key of Object.keys(planned) as (keyof typeof planned)[]) {
    if (Math.abs(measured[key] - planned[key]) > 0.002) {
      throw new Error(
        `ferrisKiosk: the shipped walls' ${key} is ${measured[key].toFixed(3)} m, wheelPlan.ts says ${planned[key]} m — ` +
          'run `pnpm run sculpt:ferris-kiosk`',
      );
    }
  }
}
assertWallsMatchThePlan();

export interface FerrisKiosk {
  readonly root: Group;
  /** The kiosk's body as drawn — plinth, walls, corner posts, ledge, eave and roof — for its solid. */
  readonly body: readonly Mesh[];
  readonly height: number;
  dispose(): void;
}

/** Builds one kiosk: every node of the `.glb`, at the handle's origin. */
export function createFerrisKiosk(): FerrisKiosk {
  const root = new Group();
  root.name = 'prop.ferrisKiosk';
  const meshes = new Map<string, Mesh>();
  for (const [name, style] of Object.entries(FERRIS_KIOSK_STYLES)) {
    const source = part(name);
    const mesh = solid(new Mesh(source.geometry, toonMaterial(style.colour)));
    mesh.name = name;
    mesh.position.copy(source.position);
    mesh.quaternion.copy(source.quaternion);
    mesh.scale.copy(source.scale);
    if (style.outline !== undefined) addOutline(mesh, style.outline);
    root.add(mesh);
    meshes.set(name, mesh);
  }
  const body = ['ferris_kiosk_plinth', 'ferris_kiosk_walls', 'ferris_kiosk_posts', 'ferris_kiosk_ledge', 'ferris_kiosk_eave', 'ferris_kiosk_roof'].map(
    (name) => meshes.get(name) as Mesh,
  );
  return {
    root,
    body,
    height: visibleBounds(root).top,
    dispose: () => disposeTree(root),
  };
}
