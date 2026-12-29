import { Group, Mesh } from 'three';
import { farLevels } from '../../core/detail';
import { modelBytes } from '../../core/modelFile';
import { KEEB_HOUSE_DOOR_HALF, KEEB_HOUSE_DOOR_Z } from '../../world/keebHouse/dimensions';
import keebHouseUrl from '../assets/keebHouse.glb?url';
import { readGlbParts, type GlbPart } from '../style/glb';
import { disposeTree, solid, toonMaterial } from '../style/materials';
import { visibleBounds } from '../style/measure';
import { KEEB_HOUSE_COLOURS, type KeebHousePart } from './keebHouseStyles';

/**
 * **The outside of Keeb-Kerb's house** (Jim, 26 Dec 2026): a low plaster dome
 * with a thick round arch over its door, an arched window, and a stubby chimney.
 *
 * `art/sculta/keeb_house.sculta` owns the shape, `keebHouseStyles.ts` the
 * colours, `world/keebHouse/dimensions.ts` the numbers they share.
 */

const parts: ReadonlyMap<string, GlbPart> = new Map(
  [...readGlbParts(modelBytes(keebHouseUrl))].map(([name, part]) => [name, { ...part, geometry: farLevels(part.geometry) }]),
);

const NAMES = Object.keys(KEEB_HOUSE_COLOURS) as KeebHousePart[];
if ([...parts.keys()].sort().join() !== [...NAMES].sort().join()) {
  throw new Error(`keebHouse: keebHouse.glb's parts (${[...parts.keys()].join(', ')}) and KEEB_HOUSE_COLOURS (${NAMES.join(', ')}) disagree — run \`pnpm run sculpt:keeb-house\``);
}

/** Lit from inside, by day and by night: the window, and the hall seen when the door is open. */
const LIT: ReadonlySet<KeebHousePart> = new Set(['glass', 'hall']);
/** The door and what is on it: hung on their hinge, never merged with the walls. */
const HUNG: ReadonlySet<KeebHousePart> = new Set(['door', 'star']);

export interface KeebHouseSolid {
  readonly meshes: readonly Mesh[];
  readonly shape: 'hull' | 'mesh';
  readonly what: string;
}

export interface KeebHouseExterior {
  readonly root: Group;
  /** What lights up when she may go in: all of it but the grass at its foot. */
  readonly house: Group;
  readonly height: number;
  readonly solids: readonly KeebHouseSolid[];
  /** 0 shut, 1 swung right back into the hall. */
  openDoor(share: number): void;
  dispose(): void;
}

/** Radians the door swings, inwards. */
const DOOR_SWING = 1.75;

/** Origin on the ground in the middle of the house; the door faces +Z. */
export function createKeebHouseExterior(): KeebHouseExterior {
  const root = new Group();
  root.name = 'stall:keebHouse';
  const house = new Group();
  house.name = 'keebHouse:house';
  root.add(house);
  const door = new Group();
  door.name = 'keebHouse:door';
  // Moves, so it is neither frozen nor merged (`world/staticFreeze.ts`).
  door.userData['swings'] = true;
  door.position.set(-KEEB_HOUSE_DOOR_HALF, 0, KEEB_HOUSE_DOOR_Z);
  house.add(door);

  const meshes = new Map<KeebHousePart, Mesh>();
  for (const name of NAMES) {
    const colour = KEEB_HOUSE_COLOURS[name];
    const mesh = new Mesh(parts.get(name)!.geometry, toonMaterial(colour, LIT.has(name) ? { emissive: colour, emissiveIntensity: 0.7 } : {}));
    mesh.name = `keebHouse:${name}`;
    mesh.position.copy(parts.get(name)!.position);
    solid(mesh);
    if (HUNG.has(name)) {
      mesh.userData['swings'] = true;
      door.add(mesh);
    } else (name === 'grass' ? root : house).add(mesh);
    meshes.set(name, mesh);
  }
  const of = (...names: KeebHousePart[]): Mesh[] => names.map((name) => meshes.get(name)!);

  return {
    root,
    house,
    height: visibleBounds(root).top,
    solids: [
      { meshes: of('ring', 'dome', 'arch', 'hall'), shape: 'mesh', what: "Keeb-Kerb's house" },
      { meshes: of('door'), shape: 'hull', what: "Keeb-Kerb's door" },
      { meshes: of('chimney'), shape: 'hull', what: "Keeb-Kerb's chimney" },
      { meshes: of('cap_topLeft', 'cap_topRight', 'cap_bottomRight', 'cap_bottomLeft'), shape: 'hull', what: "Keeb-Kerb's chimney" },
      { meshes: of('frame', 'glass'), shape: 'mesh', what: "Keeb-Kerb's window" },
    ],
    openDoor(share: number): void {
      door.rotation.y = share * DOOR_SWING;
    },
    dispose: () => disposeTree(root),
  };
}
