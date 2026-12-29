import { modelBytes } from '../../core/modelFile';
import { Group, Matrix4, Mesh } from 'three';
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
import { joined, painted } from '../../minigames/ferrisWheel/paintedShape';
import { FERRIS_KIOSK_STYLES } from './ferrisKioskStyles';

/**
 * **The Space Ferris Wheel's gate**: its ticket booth, a rocket on its fins, and
 * the small rocket and the beam that make the way in. The Sculta model
 * (`art/sculta/ferris_kiosk.sculta`, `pnpm run sculpt:ferris-kiosk`) painted in
 * the wheel's own colours ({@link FERRIS_KIOSK_STYLES}), one mesh for each solid
 * it needs. Origin at the middle of the booth's foot, window facing `+Z`, the
 * way in along `+X`. The caller stands it at the end of the wheel's pier
 * (`minigames/ferrisWheel/kioskProp.ts`).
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

/** Which nodes are drawn, and are solid, as one. */
const BOOTH = ['ferris_kiosk_plinth', 'ferris_kiosk_walls', 'ferris_kiosk_posts', 'ferris_kiosk_eave', 'ferris_kiosk_roof'] as const;
const FINS = ['ferris_kiosk_fins'] as const;
const PLANET = ['ferris_kiosk_mast', 'ferris_kiosk_finial', 'ferris_kiosk_ring'] as const;
const LINING = ['ferris_kiosk_lining'] as const;
const POST = ['ferris_gate_pad', 'ferris_gate_post', 'ferris_gate_bands', 'ferris_gate_nose'] as const;
const BEAM = ['ferris_gate_beam'] as const;

export interface FerrisKiosk {
  readonly root: Group;
  /** The way in, along `+X`: the caller turns it to the other side where the wheel is seen from there. */
  readonly way: Group;
  /** What is solid, and the shape of each: the booth from its plinth to its nose, its fins, the small rocket, the beam. */
  readonly solids: readonly { readonly mesh: Mesh; readonly as: 'hull' | 'mesh' }[];
  readonly height: number;
  dispose(): void;
}

/** Builds the gate: every node of the `.glb`, joined by what it is part of. */
export function createFerrisKiosk(): FerrisKiosk {
  const root = new Group();
  root.name = 'prop.ferrisKiosk';
  const way = new Group();
  way.name = 'ferris-gate-way';
  root.add(way);
  const paint = toonMaterial(0xffffff, { vertexColors: true });
  const piece = (name: string, nodes: readonly string[], outline: number): Mesh => {
    const shapes = nodes.map((node) => {
      const source = part(node);
      const shape = source.geometry.index ? source.geometry.toNonIndexed() : source.geometry.clone();
      return painted(shape, FERRIS_KIOSK_STYLES[node]!.colour, new Matrix4().compose(source.position, source.quaternion, source.scale));
    });
    const mesh = solid(new Mesh(joined(shapes), paint));
    mesh.name = name;
    if (outline > 0) addOutline(mesh, outline);
    return mesh;
  };
  const booth = piece('ferris-kiosk-booth', BOOTH, 0.02);
  const fins = piece('ferris-kiosk-fins', FINS, 0.02);
  const post = piece('ferris-gate-post', POST, 0.02);
  const beam = piece('ferris-gate-beam', BEAM, 0.02);
  // By itself: in one hull with the walls it held up a slope from its edge to the eave, which she could stand on.
  const ledge = piece('ferris-kiosk-ledge', ['ferris_kiosk_ledge'], 0.02);
  root.add(booth, ledge, fins, piece('ferris-kiosk-lining', LINING, 0), piece('ferris-kiosk-planet', PLANET, 0.015));
  way.add(post, beam);
  return {
    root,
    way,
    solids: [
      { mesh: booth, as: 'hull' },
      { mesh: ledge, as: 'hull' },
      { mesh: fins, as: 'mesh' },
      { mesh: post, as: 'hull' },
      { mesh: beam, as: 'hull' },
    ],
    height: visibleBounds(root).top,
    dispose: () => disposeTree(root),
  };
}
