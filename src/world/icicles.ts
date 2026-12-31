import { DoubleSide, DynamicDrawUsage, InstancedMesh, type Material, Matrix4, Mesh, type Object3D, Quaternion, Raycaster, Vector3 } from 'three';
import { TALLEST_CHILD_HEIGHT } from '../art/models/kid';
import { KID_HEIGHT } from '../art/models/kidHeight';
import { readGlbParts } from '../art/style/glb';
import { toonMaterial } from '../art/style/materials';
import { CAMERA_FACING_YAW } from '../core/constants';
import type { FrameContext } from '../core/types';
import { PALETTE } from '../core/palette';
import type { Physics } from '../physics/Physics';
import { ICICLES_GLB } from './iciclesPart';
import { upFor } from './up';

/**
 * **Icicles along the eaves while snow lies** (Jim, 31 Dec 2026): the library's
 * porch, the railway stations, the arcade, and the raised platforms of the rides.
 *
 * Each place is one line of {@link EAVES}: the drawn part they hang from, whose
 * name is in `EAVES_OF` (`snowOnTops.ts`) too. The edge itself is measured on that part as it stands, so one that is moved or
 * made wider takes its icicles with it.
 *
 * - **Only the edges that face the camera**, whose bearing out of doors never
 *   changes ({@link CAMERA_FACING_YAW}): it looks down, so what hangs from a far
 *   edge is behind its roof.
 * - **Never within a child's reach**: every tip is over the head of whoever could
 *   stand on whatever is below it, so there is nothing to bump into and they have
 *   no collider. They stay inside the edge they hang from, clear of
 *   what goes by it.
 * - One draw for all of them, of those near her, and none with no snow. They grow
 *   by their matrices alone.
 */
/** Over whatever anybody could stand on, to the lowest tip: the tallest there is, in the tallest hat. */
export const HEADROOM = TALLEST_CHILD_HEIGHT + 0.1;
/** The same under a platform, which is itself lower than that hat: a child's height, and half a hat. */
export const UNDER_A_PLATFORM = KID_HEIGHT + 0.3;

interface Eaves {
  /** The part's name. */
  readonly on: RegExp;
  /** The longest one, metres. */
  readonly longest: number;
  /** How far in from the part's own edge to begin to look for something to hang from. */
  readonly within?: number;
  /** How far up the part to begin to look. */
  readonly over?: number;
  /** Half of what is left bare at the middle: a name, a door. */
  readonly bare?: number;
  /** {@link HEADROOM}, or less. */
  readonly head?: number;
}
export const EAVES: readonly Eaves[] = [
  // The library's porch: under the cornice, but for its name, and between the columns.
  { on: /^shell-entablature$/, longest: 1.6, bare: 3.4 },
  { on: /^shell-entablature$/, longest: 1.6, within: 0.32, bare: 1.3 },
  { on: /^station-canopy$/, longest: 1.6 },
  // The arcade's awning, but for its door, and the edge of its roof, short and at its ends, so that they hang before none of its lights.
  { on: /^arcade-exterior-body$/, longest: 1.6, over: 4.6, bare: 1.7 },
  { on: /^arcade-exterior-body$/, longest: 1, over: 8.3, within: 1.4, bare: 3.8, head: UNDER_A_PLATFORM },
  // The platforms she climbs to.
  { on: /deck$|stairs |station-(landing|platform|bridge)|steps-platform/, longest: 1.2, head: UNDER_A_PLATFORM },
];

/** No use under this. */
const SHORTEST = 0.2;
/** In from the edge, so that they end inside it. */
const INSET = 0.27;
/** Farther from her than this they are not drawn. */
const NEAR = 60;
/** They begin when so much snow lies, and so come and go a little after it. */
const BEGIN = 0.1;
const DROPS = 10;
/** How long a frame may spend on looking where they go, once, after the start. */
const PLACING_MS = 1;

interface Hung {
  readonly at: Vector3;
  readonly turn: Quaternion;
  readonly wide: number;
  readonly deep: number;
  readonly long: number;
  /** To what is under it. */
  readonly room: number;
  /** What it hangs from, by name. */
  readonly part: string;
  /** What that is painted with: turned to glass, to show her behind it, it has none. */
  readonly paint: Material;
}

/** The same numbers every time. */
function dice(at: number): () => number {
  return () => {
    at = (at + 0x6d2b79f5) | 0;
    let t = Math.imul(at ^ (at >>> 15), 1 | at);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 1, or less as it goes out of sight: far off, or on what is turning to glass. */
function shown({ at, paint }: Hung, her: Vector3): number {
  return at.distanceToSquared(her) > NEAR * NEAR ? 0 : Math.max(0, paint.opacity * 2 - 1);
}

const toCamera = new Vector3(Math.sin(CAMERA_FACING_YAW), 0, Math.cos(CAMERA_FACING_YAW));
const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);

/** Where they hang in the whole park: `long` when full grown. One at a time, since the looking takes a tenth of a second in all. */
export function* placeIcicles(parts: readonly Mesh[], physics: Physics): Generator<Hung | null, void> {
  const ray = new Raycaster();
  const solid = toonMaterial(PALETTE.glassTint, { side: DoubleSide });
  const random = dice(31);
  function* hang(mesh: Mesh, eaves: Eaves): Generator<Hung | null, void> {
    const { geometry, matrixWorld } = mesh;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    const target = new Mesh(geometry, solid);
    target.matrixWorld.copy(matrixWorld);
    const up = new Vector3().setFromMatrixColumn(matrixWorld, 1).normalize();
    const under = (x: number, z: number): Vector3 | null => {
      ray.set(new Vector3(x, eaves.over ?? min.y - 1, z).applyMatrix4(matrixWorld), up);
      return ray.intersectObject(target)[0]?.point ?? null;
    };
    for (const [axis, side] of [[Z, 1], [Z, -1], [X, 1], [X, -1]] as const) {
      const out = axis.clone().multiplyScalar(side).transformDirection(matrixWorld);
      if (out.dot(toCamera) < 0.35) continue;
      const alongX = axis === Z;
      const [from, to] = alongX ? [min.x, max.x] : [min.z, max.z];
      const edge = alongX ? (side > 0 ? max.z : min.z) : side > 0 ? max.x : min.x;
      const middle = (from + to) / 2;
      /** The outermost place to hang from at `t` along. */
      const eave = (t: number): Vector3 | null => {
        for (let into = eaves.within ?? 0.02; into < (eaves.within ?? 0) + 0.7; into += 0.08) {
          const here = edge - side * into;
          const first = alongX ? under(t, here) : under(here, t);
          if (!first) continue;
          const inner = here - side * INSET;
          const second = alongX ? under(t, inner) : under(inner, t);
          return second && Math.abs(second.clone().sub(first).dot(up)) < 0.1 ? second : first;
        }
        return null;
      };
      const across = (alongX ? X : Z).clone().transformDirection(matrixWorld);
      // A short eave, a station's, would hardly show any with gaps in it.
      const short = to - from < 5;
      let t = from + 0.1 + (short ? 0 : random() * 0.4);
      let left = 2 + Math.floor(random() * 3);
      while (t + 0.7 < to) {
        yield null;
        const most = short ? (to - from - 0.2) / 2 : 1.6 + random() * 1.2;
        const long = eaves.longest * (short ? 0.6 + 0.4 * random() : 0.4 + 0.6 * random());
        const flip = random() < 0.5 ? 1 : -1;
        const deep = 1.6 + random() * 0.4;
        // As wide as there is an edge and room for. If there is none here, there may be a little further on.
        let place: Vector3 | null = null;
        let wide = most;
        let room = 0;
        let full = 0;
        for (const share of [1, 0.75, 0.5]) {
          wide = most * share;
          const at = t + wide / 2;
          if (at + wide / 2 > to || Math.abs(at - middle) < (eaves.bare ?? 0) + wide / 2) continue;
          const here = eave(at);
          if (!here || [eave(at - wide * 0.45), eave(at + wide * 0.45)].some((end) => !end || Math.abs(end.clone().sub(here).dot(up)) > 0.08)) continue;
          // The least room under any of it.
          const sky = upFor(here.x, here.y, here.z);
          room = 30;
          for (const [a, b] of [[0, 0], [-0.4, 0], [0.4, 0], [0, 0.15]] as const) {
            const start = here.clone().addScaledVector(across, a * wide).addScaledVector(out, b * deep).addScaledVector(sky, -0.12);
            room = Math.min(room, (physics.stillBelow(start.x, start.y, start.z, -sky.x, -sky.y, -sky.z, 30) ?? 0) + 0.12);
          }
          full = Math.min(long, room - (eaves.head ?? HEADROOM));
          if (full < SHORTEST) continue;
          place = here;
          break;
        }
        t += 0.25;
        if (!place) continue;
        const sky = upFor(place.x, place.y, place.z);
        const forward = across.clone().cross(sky).normalize().multiplyScalar(flip);
        const turn = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(sky.clone().cross(forward).normalize(), sky, forward));
        t += wide * 0.95 - 0.25;
        left -= 1;
        if (left < 1 && !short) {
          // On to the next few.
          t += 0.3 + random() * 1.2;
          left = 2 + Math.floor(random() * 3);
        }
        yield { at: place, turn, wide, deep, long: full, room, part: mesh.name, paint: ([] as Material[]).concat(mesh.material)[0]! };
      }
    }
  }
  for (const mesh of parts) for (const eaves of EAVES) if (eaves.on.test(mesh.name)) yield* hang(mesh, eaves);
  solid.dispose();
}

interface Park {
  readonly parkRoots: readonly Object3D[];
  readonly physics: Physics;
}

class Icicles {
  mesh: InstancedMesh | null = null;
  readonly park: Park;
  private readonly hung: Hung[] = [];
  private readonly placing: Generator<Hung | null, void>;
  private readonly drops: { of: Hung; fallen: number; speed: number }[] = [];
  private grown = 0;
  private drawn = -1;
  private near = -1;
  private nextDrop = 0;

  constructor(park: Park, from: readonly Mesh[]) {
    this.park = park;
    this.placing = placeIcicles(from, park.physics);
  }

  /** A little each frame, and the last of it makes the one mesh. */
  private hang(): InstancedMesh | null {
    // Started indoors, the park is not in the scene yet: they are hung when she comes out.
    const scene = this.park.parkRoots[0]!.parent;
    if (!scene) return null;
    const until = performance.now() + PLACING_MS;
    do {
      const { done, value } = this.placing.next();
      if (value) this.hung.push(value);
      if (!done) continue;
      const part = readGlbParts(ICICLES_GLB.loaded!.bytes()).get('icicles');
      if (!part) throw new Error("icicles.glb has no 'icicles'");
      const mesh = new InstancedMesh(part.geometry, toonMaterial(PALETTE.glassTint, { emissive: PALETTE.glassTint, emissiveIntensity: 0.3 }), this.hung.length + DROPS);
      mesh.name = 'icicles';
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.visible = false;
      scene.add(mesh);
      return mesh;
    } while (performance.now() < until);
    return null;
  }

  update({ dt, playerPosition }: FrameContext, lying: number): void {
    const mesh = (this.mesh ??= this.hang());
    if (!mesh) return;
    const { drops } = this;
    const grown = Math.max(0, (lying - BEGIN) / (1 - BEGIN));
    const melting = lying > 0 && grown < this.grown;
    this.grown = grown;
    if (grown === 0 && !mesh.visible) return;
    let near = 0;
    for (let i = 0; i < this.hung.length; i += 1) near += (i + 1) * shown(this.hung[i]!, playerPosition);
    this.nextDrop -= dt;
    if (melting && this.nextDrop < 0 && drops.length < DROPS) {
      this.nextDrop = 0.15 + Math.random() * 0.3;
      const of = this.hung[Math.floor(Math.random() * this.hung.length)];
      if (of && of.at.distanceTo(playerPosition) < NEAR / 2) drops.push({ of, fallen: of.long * grown ** 0.8, speed: 0 });
    }
    if (drops.length === 0 && near === this.near && Math.abs(grown - this.drawn) < 0.004) return;
    this.near = near;
    this.drawn = grown;
    let count = 0;
    for (const one of this.hung) {
      const { at, turn, wide, deep, long } = one;
      const now = long * grown ** 0.8 * shown(one, playerPosition);
      if (now < 0.02) continue;
      const share = now / long;
      mesh.setMatrixAt(count, matrix.compose(at, turn, size.set(wide * (0.5 + 0.5 * share), now, deep * (0.4 + 0.6 * share))));
      count += 1;
    }
    for (let i = drops.length - 1; i >= 0; i -= 1) {
      const drop = drops[i]!;
      drop.speed += 9.8 * dt;
      drop.fallen += drop.speed * dt;
      if (drop.fallen > drop.of.room) {
        drops.splice(i, 1);
        continue;
      }
      const { at, turn } = drop.of;
      mesh.setMatrixAt(count, matrix.compose(place.copy(at).addScaledVector(sky.set(0, 1, 0).applyQuaternion(turn), -drop.fallen), turn, size.set(0.07, 0.1, 0.35)));
      count += 1;
    }
    mesh.count = count;
    mesh.visible = count > 0;
    mesh.instanceMatrix.needsUpdate = true;
  }
}
const matrix = new Matrix4();
const place = new Vector3();
const sky = new Vector3();
const size = new Vector3();

let icicles: Icicles | null = null;

/** Every frame, with how much snow lies (0 while the park is put away). Their places are looked for at once, snow or none, so that nothing is left to do when it falls. */
/** `eaves`: what they hang from (`snowOnTops.ts`), handed over, so that this comes as one file of its own. */
export function growIcicles(park: Park, context: FrameContext, lying: number, eaves: Mesh[]): InstancedMesh | null {
  if (icicles?.park !== park) icicles = new Icicles(park, eaves.splice(0));
  icicles.update(context, lying);
  return icicles.mesh;
}
