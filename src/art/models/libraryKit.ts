import { modelBytes } from '../../core/modelFile';
import { Matrix4, Vector3 } from 'three';
import { geometryTriangles, measureTriangleSets, type MeasuredTop } from '../../world/measuredTop';
import libraryBuildingUrl from '../assets/libraryBuilding.glb?url';
import { readGlbParts, type GlbPart } from '../style/glb';
import { eachGlbVertex, glbBounds, glbFirstHit, glbTreads, type KitBounds } from '../style/glbMeasure';
import { LIBRARY_SHELL_NODES } from './libraryKitSplit';

/**
 * **The Library kit's bare geometry, read once, and every figure the park
 * needs measured off it** (#716, the second half of #715's contract).
 *
 * `library.glb` is the 3D Artist's (`art/blend/library_build.py`, asserted
 * `CONTRACT`); this file reads it and nothing else — no colour, no outline,
 * no material (those are `libraryAssets.ts`'s, the castle's split). It is kept
 * apart from the dressing so the park's plan-time code (the manifest's plot,
 * the path router, `layout.ts`) can ask how big the building is without
 * dragging the toon materials in: the plot is solved from **the drawn shell's
 * own vertices**, so there is no typed copy of an 18 x 14 m plinth anywhere to
 * drift from the bytes. When the Artist moves a column, the colliders, the
 * plot and the router all move with it, and the parks re-solve, because this
 * file and the glb are in the park source closure.
 *
 * Node names are hyphenated (`GLTFLoader` strips full stops): game key
 * `library.shell` is nodes `shell-plinth`, `shell-steps`, ….
 */

/**
 * **Every node read so far** — the boot piece (`libraryBuilding.glb`: the building,
 * and the bookcase and cushion the boot measures) from the start, and the
 * reading room's piece once its lazy chunk has arrived and registered it
 * ({@link registerLibraryRoomParts}, from `libraryRoomKit.ts`).
 * `libraryKitSplit.ts` owns which node is in which piece.
 */
const parts: Map<string, GlbPart> = readGlbParts(modelBytes(libraryBuildingUrl));
let roomRegistered = false;

/**
 * The reading room's nodes, read from its own piece (`libraryRoomKit.ts`, in
 * the room's lazy chunk) — from then on every function here measures them as
 * it measures the building's. Once only.
 */
export function registerLibraryRoomParts(room: ReadonlyMap<string, GlbPart>): void {
  if (roomRegistered) throw new Error('libraryKit: the reading room\'s nodes were registered twice');
  for (const [name, part] of room) {
    if (parts.has(name)) throw new Error(`libraryKit: '${name}' is in both pieces of library.glb`);
    parts.set(name, part);
  }
  roomRegistered = true;
}

/** One node of `library.glb`, or a throw naming every node read so far. */
export function libraryPart(name: string): GlbPart {
  const part = parts.get(name);
  if (!part) {
    throw new Error(
      `libraryKit: '${name}' is not a node read from library.glb. Read so far: ${[...parts.keys()].sort().join(', ')}.` +
        (roomRegistered ? '' : ' The reading room\'s piece is not loaded: import it through libraryRoomKit.ts (a lazy chunk, `world/interiors.ts`).'),
    );
  }
  return part;
}

/** Every node name read so far (the boot piece's, and the room's once it is registered). */
export function libraryPartNames(): readonly string[] {
  return [...parts.keys()];
}

// ---------------------------------------------------------------------------
// Measuring bare geometry — `art/style/glbMeasure.ts`, over this kit's parts
// ---------------------------------------------------------------------------

/** An axis-aligned extent, in the asset's own frame (game axes: +Y up, the front on +Z). */
export type { KitBounds };

/** Every vertex of a node, in its asset's frame (the node's own translation applied). */
function eachVertex(name: string, visit: (x: number, y: number, z: number) => void): void {
  eachGlbVertex(libraryPart(name), visit);
}

/**
 * **The named nodes' top, and how much of it she could stand on**, within the
 * part of the plan `keep` admits — `measureTop`'s slice of the kit's own
 * triangles (`world/measuredTop.ts`): a rolled arm measures the crown of its
 * tube, a cushion's top its board. In the asset's frame.
 */
export function kitTop(names: readonly string[], keep?: (x: number, z: number) => boolean): MeasuredTop {
  return measureTriangleSets(
    names.map((name) => {
      const part = libraryPart(name);
      return geometryTriangles(part.geometry, new Matrix4().compose(part.position, part.quaternion, part.scale));
    }),
    keep,
  );
}

/** The extent of the named nodes' vertices — never a bounding box of a bounding box. */
export function kitBounds(names: readonly string[], keep?: (x: number, y: number, z: number) => boolean): KitBounds {
  return glbBounds(names.map(libraryPart), keep);
}

/**
 * The flat, up-facing treads of a node: every horizontal triangle's height and
 * the z it runs over, merged by height (to the millimetre). Lowest first.
 */
export function kitTreads(name: string): { readonly y: number; readonly minZ: number; readonly maxZ: number }[] {
  return glbTreads(libraryPart(name));
}

/** The first hit of a ray against the named nodes, or `null` — for clear openings, measured the Artist's way. */
function firstHit(names: readonly string[], origin: Vector3, direction: Vector3): number | null {
  return glbFirstHit(names.map(libraryPart), origin, direction);
}

/**
 * **The drawn top of the named nodes over a building-local `(x, z)`**, its
 * local height, or `null` where none of them is over the point — a ray down
 * the building's own up, which in its own metres is plain `−Y`.
 */
export function libraryTopOver(names: readonly string[], x: number, z: number): number | null {
  const from = 100;
  const distance = firstHit(names, new Vector3(x, from, z), new Vector3(0, -1, 0)); // flat-ok: building-local metres, where the kit's own up is +Y
  return distance === null ? null : from - distance;
}

// ---------------------------------------------------------------------------
// The exterior's plan
// ---------------------------------------------------------------------------

/** The shell's nodes, every one of them — `libraryKitSplit.ts`'s, which owns the split. */
export { LIBRARY_SHELL_NODES };

/**
 * **The drawn exterior's plan**, building-local (origin on the ground at the
 * plot's centre, +Z out through the front door), measured off the shell's
 * bare vertices. What the plot, the router, the colliders, the walkable stone
 * and the checks are all built from.
 */
export interface LibraryExteriorPlan {
  /** The plinth's half-width across the facade, and its back. */
  readonly plinthHalfX: number;
  readonly plinthBackZ: number;
  /** The plinth's walkable top. */
  readonly plinthTop: number;
  /** The front of the bottom step — where the path arrives. */
  readonly stepFrontZ: number;
  /** The bottom step's tread: its walkable top and where it ends (the next riser). */
  readonly stepTop: number;
  readonly stepBackZ: number;
  /**
   * The cella's extent, every drawn piece of its masonry included (the side
   * and front window sills stand proud of the wall faces, at a child's chest):
   * what its collider ring holds.
   */
  readonly cellaHalfX: number;
  readonly cellaBackZ: number;
  readonly cellaFrontZ: number;
  /** The doorway's clear half-width, measured by a ray across the recess. */
  readonly doorHalf: number;
  /** The front of the door leaves at the back of the recess (knobs included): where a sprinter stops. */
  readonly recessBackZ: number;
  /** The facade's face beside the doorway: the mouth of the recess. */
  readonly facadeZ: number;
  /** Each column: its centre, and the widest it is anywhere a child can reach (its round foot). */
  readonly columns: readonly { readonly x: number; readonly z: number; readonly radius: number }[];
  /** The furthest any drawn vertex stands from the centre, in plan — bare geometry, no outline. */
  readonly reach: number;
  /** The tallest drawn point. */
  readonly height: number;
}

function measureExterior(): LibraryExteriorPlan {
  const plinth = kitBounds(['shell-plinth']);
  const steps = kitBounds(['shell-steps']);
  const treadsOfSteps = kitTreads('shell-steps');
  const bottom = treadsOfSteps[0];
  const top = treadsOfSteps[treadsOfSteps.length - 1];
  if (!bottom || !top || treadsOfSteps.length < 2) throw new Error(`libraryKit: shell-steps has ${treadsOfSteps.length} treads, wanted at least two`);
  if (Math.abs(top.y - plinth.maxY) > 0.005) {
    throw new Error(`libraryKit: the top step (${top.y.toFixed(3)}) does not meet the plinth's top (${plinth.maxY.toFixed(3)})`);
  }
  const cella = kitBounds(['shell-walls', 'shell-windows', 'shell-door']);
  const door = kitBounds(['shell-door']);
  const plinthTop = plinth.maxY;

  // The doorway's clear width: a ray each way across the recess at a child's
  // chest, just in front of the door leaves — the Artist's own "measured by ray".
  const chest = plinthTop + 1;
  const acrossZ = door.maxZ + 0.05;
  const right = firstHit(['shell-walls'], new Vector3(0, chest, acrossZ), new Vector3(1, 0, 0));
  const left = firstHit(['shell-walls'], new Vector3(0, chest, acrossZ), new Vector3(-1, 0, 0));
  if (right === null || left === null) throw new Error('libraryKit: a ray across the doorway hit no jamb');
  const doorHalf = Math.min(right, left);
  // The facade beside the doorway, a hand's breadth outside the jamb.
  const toFacade = firstHit(['shell-walls'], new Vector3(doorHalf + 0.2, chest, cella.maxZ + 5), new Vector3(0, 0, -1));
  if (toFacade === null) throw new Error('libraryKit: a ray at the facade beside the door hit nothing');
  const facadeZ = cella.maxZ + 5 - toFacade;

  // The columns: one node of six turned shafts, told apart by the gaps between
  // them across the facade; each one's widest below its own middle (the round
  // foot, not the square abacus a child's head never reaches).
  const columnPoints: { x: number; y: number; z: number }[] = [];
  eachVertex('shell-columns', (x, y, z) => columnPoints.push({ x, y, z }));
  columnPoints.sort((p, q) => p.x - q.x);
  const clusters: { x: number; y: number; z: number }[][] = [];
  for (const point of columnPoints) {
    const last = clusters[clusters.length - 1];
    const previous = last?.[last.length - 1];
    if (last && previous && point.x - previous.x < 0.25) last.push(point);
    else clusters.push([point]);
  }
  const columns = clusters.map((cluster) => {
    const lowY = Math.min(...cluster.map((p) => p.y));
    const highY = Math.max(...cluster.map((p) => p.y));
    const middle = (lowY + highY) / 2;
    const foot = cluster.filter((p) => p.y <= lowY + 1e-3);
    const x = (Math.min(...foot.map((p) => p.x)) + Math.max(...foot.map((p) => p.x))) / 2;
    const z = (Math.min(...foot.map((p) => p.z)) + Math.max(...foot.map((p) => p.z))) / 2;
    let radius = 0;
    for (const p of cluster) if (p.y <= middle) radius = Math.max(radius, Math.hypot(p.x - x, p.z - z));
    return { x, z, radius };
  });

  let reach = 0;
  let height = 0;
  for (const name of LIBRARY_SHELL_NODES) {
    eachVertex(name, (x, y, z) => {
      reach = Math.max(reach, Math.hypot(x, z));
      height = Math.max(height, y);
    });
  }

  return {
    plinthHalfX: Math.max(-plinth.minX, plinth.maxX, -steps.minX, steps.maxX),
    plinthBackZ: plinth.minZ,
    plinthTop,
    stepFrontZ: steps.maxZ,
    stepTop: bottom.y,
    stepBackZ: bottom.minZ,
    cellaHalfX: Math.max(-cella.minX, cella.maxX),
    cellaBackZ: cella.minZ,
    cellaFrontZ: cella.maxZ,
    doorHalf,
    recessBackZ: door.maxZ,
    facadeZ,
    columns,
    reach,
    height,
  };
}

/** The exterior's plan, measured once at load. */
export const LIBRARY_EXTERIOR_PLAN: LibraryExteriorPlan = measureExterior();

// ---------------------------------------------------------------------------
// The bookcase's footprint
// ---------------------------------------------------------------------------

/**
 * The bookcase unit's footprint, off `shelf-carcass`: how long, deep and tall.
 * `boardInset`: how far the boards' front edge stands behind the case's front.
 * `layout.ts` reads it to stand a child clear of a case's front; the dressed
 * case's books are `libraryAssets.ts`'s.
 */
export const LIBRARY_SHELF_FOOTPRINT: { readonly length: number; readonly depth: number; readonly height: number; readonly boardInset: number } = (() => {
  const carcass = kitBounds(['shelf-carcass', 'shelf-shelves']);
  const boards = kitBounds(['shelf-shelves']);
  return { length: carcass.maxX - carcass.minX, depth: carcass.maxZ - carcass.minZ, height: carcass.maxY - carcass.minY, boardInset: carcass.maxZ - boards.maxZ };
})();
