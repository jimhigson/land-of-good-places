/**
 * **Everybody gets off through the door** — the instrument `check:cat-bus` holds
 * against the arrival, frame by frame (Jim, 31 Dec 2026: *"check the children come
 * out the door and not through the walls of the bus when they disembark"*).
 *
 * The bus is cut level every {@link LAYER} into outlines, off the triangles that are
 * drawn and with the door open. A body is cut the same way, off a real child. Then a
 * body at a place on the bus is in the wall by as much as an outline reaches into it.
 * Nothing here knows the way the children are sent, or where the doorway is.
 *
 * What it leaves out: the floor and the step under their feet, the seat a child is
 * still in, and hats. A sun hat's brim is wider than the doorway.
 */
import { Mesh, Object3D, Vector3 } from 'three';
import { createKid } from '../../src/art/models/kid.ts';

/** How thick a layer the bus and the bodies are cut into, in metres. */
const LAYER = 0.05;
/** How far over her feet a body is measured from: the floor and the step are under this. */
const OVER_FEET = 0.2;
const CORNERS = 24;

/** Half widths of a body at one height: to her sides, ahead of her and behind her. */
interface Cut {
  side: number;
  ahead: number;
  behind: number;
}
/** A body's cuts, from her feet up, {@link LAYER} apart. */
export type Body = readonly Cut[];

function drawnMeshes(root: Object3D): Mesh[] {
  const found: Mesh[] = [];
  root.updateMatrixWorld(true);
  root.traverseVisible((node) => {
    if (node instanceof Mesh && node.geometry.getAttribute('position')) found.push(node);
  });
  return found;
}

export function bodyOf(root: Object3D): Body {
  const cuts: Cut[] = [];
  const at = new Vector3();
  for (const mesh of drawnMeshes(root)) {
    const position = mesh.geometry.getAttribute('position');
    for (let index = 0; index < position.count; index += 1) {
      at.fromBufferAttribute(position, index).applyMatrix4(mesh.matrixWorld);
      const cut = (cuts[Math.max(0, Math.floor(at.y / LAYER))] ??= { side: 0, ahead: 0, behind: 0 });
      cut.side = Math.max(cut.side, Math.abs(at.x));
      cut.ahead = Math.max(cut.ahead, at.z);
      cut.behind = Math.max(cut.behind, -at.z);
    }
  }
  return cuts;
}

/** A child on her feet with the widest hair there is, and one in her wheelchair. */
export function childBodies(): { readonly walking: Body; readonly wheelchair: Body } {
  return {
    walking: bodyOf(createKid({ hairStyle: 'bunches' }).root),
    wheelchair: bodyOf(createKid({ hairStyle: 'bunches', wheelchair: true }).root),
  };
}

/** One line of the bus's outline at one height, and which part drew it. */
interface Line {
  readonly part: string;
  readonly ax: number;
  readonly az: number;
  readonly bx: number;
  readonly bz: number;
}

/** Somebody on the bus this frame, in the bus's own frame: `turn` is the way she faces. */
export interface Place {
  readonly who: string;
  readonly body: Body;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly turn: number;
}

export interface Touch {
  readonly deep: number;
  readonly what: string;
}

/** The bus cut into outlines: `chassis` is what the seats are fixed to. */
export class CutBus {
  private readonly layers = new Map<number, Line[]>();

  constructor(chassis: Object3D, partOf: (mesh: Mesh, face: number) => string) {
    chassis.updateWorldMatrix(true, true);
    const back = chassis.matrixWorld.clone().invert();
    const corner = [new Vector3(), new Vector3(), new Vector3()] as const;
    for (const mesh of drawnMeshes(chassis)) {
      const { index } = mesh.geometry;
      const position = mesh.geometry.getAttribute('position');
      const count = index ? index.count : position.count;
      for (let first = 0; first < count; first += 3) {
        corner.forEach((at, k) =>
          at.fromBufferAttribute(position, index ? index.getX(first + k) : first + k).applyMatrix4(mesh.matrixWorld).applyMatrix4(back),
        );
        const low = Math.ceil(Math.min(...corner.map((at) => at.y)) / LAYER);
        const high = Math.floor(Math.max(...corner.map((at) => at.y)) / LAYER);
        if (low > high) continue;
        const part = partOf(mesh, first / 3);
        for (let layer = low; layer <= high; layer += 1) {
          const y = layer * LAYER;
          const cross: number[] = [];
          for (let k = 0; k < 3; k += 1) {
            const a = corner[k]!;
            const b = corner[(k + 1) % 3]!;
            if (a.y < y === b.y < y) continue;
            const t = (y - a.y) / (b.y - a.y); // flat-ok: in the bus's own frame
            cross.push(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t);
          }
          if (cross.length !== 4) continue;
          const line = { part, ax: cross[0]!, az: cross[1]!, bx: cross[2]!, bz: cross[3]! };
          const lines = this.layers.get(layer);
          if (lines) lines.push(line);
          else this.layers.set(layer, [line]);
        }
      }
    }
  }

  /** The furthest any drawn part of `kind` reaches into her here. */
  reaches(place: Place, kind: (part: string) => boolean): Touch {
    let deep = 0;
    let what = '';
    const sin = Math.sin(place.turn);
    const cos = Math.cos(place.turn);
    for (let up = Math.round(OVER_FEET / LAYER); up < place.body.length; up += 1) {
      const cut = place.body[up];
      const lines = this.layers.get(Math.round(place.y / LAYER) + up);
      if (!cut || !lines) continue;
      const width = Math.max(cut.side, cut.ahead, cut.behind);
      for (const line of lines) {
        if (Math.min(line.ax, line.bx) > place.x + width || Math.max(line.ax, line.bx) < place.x - width) continue;
        if (Math.min(line.az, line.bz) > place.z + width || Math.max(line.az, line.bz) < place.z - width) continue;
        if (!kind(line.part)) continue;
        // The outline in her own frame: x to her side, z ahead of her.
        const local = (x: number, z: number): [number, number] => {
          const dx = x - place.x;
          const dz = z - place.z;
          return [dx * cos - dz * sin, dx * sin + dz * cos];
        };
        const [ax, az] = local(line.ax, line.az);
        const [bx, bz] = local(line.bx, line.bz);
        const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / LAYER));
        for (let step = 0; step <= steps; step += 1) {
          const inside = howFarIn(cut, ax + ((bx - ax) * step) / steps, az + ((bz - az) * step) / steps);
          if (inside > deep) {
            deep = inside;
            what = `${line.part}, ${(up * LAYER).toFixed(2)} m up her, with her at x ${place.x.toFixed(2)}, y ${place.y.toFixed(2)}, z ${place.z.toFixed(2)}`;
          }
        }
      }
    }
    return { deep, what };
  }
}

/** How far inside a body's cut a point is, in metres: nought outside it. */
function howFarIn(cut: Cut, side: number, ahead: number): number {
  const along = ahead >= 0 ? cut.ahead : cut.behind;
  if (cut.side <= 0 || along <= 0) return 0;
  const out = Math.hypot(side / cut.side, ahead / along);
  return out >= 1 ? 0 : (1 - out) * Math.min(cut.side, along);
}

/** How far one of them is inside the other. */
export function overlap(a: Place, b: Place): Touch {
  let deep = 0;
  let what = '';
  if (Math.hypot(a.x - b.x, a.z - b.z) > 2) return { deep, what };
  for (let up = 0; up < a.body.length; up += 1) {
    const cut = a.body[up];
    const other = b.body[Math.round((a.y - b.y) / LAYER) + up]; // flat-ok: in the bus's own frame
    if (!cut || !other) continue;
    for (let corner = 0; corner < CORNERS; corner += 1) {
      const angle = (corner / CORNERS) * Math.PI * 2;
      const side = Math.cos(angle) * cut.side;
      const ahead = Math.sin(angle) * (Math.sin(angle) >= 0 ? cut.ahead : cut.behind);
      const x = a.x + side * Math.cos(a.turn) + ahead * Math.sin(a.turn) - b.x;
      const z = a.z - side * Math.sin(a.turn) + ahead * Math.cos(a.turn) - b.z;
      const inside = howFarIn(other, x * Math.cos(b.turn) - z * Math.sin(b.turn), x * Math.sin(b.turn) + z * Math.cos(b.turn));
      // Two rims that meet halfway are each in by half of it.
      if (inside > deep) {
        deep = inside;
        what = `${b.who}, ${(up * LAYER).toFixed(2)} m up, with ${a.who} at x ${a.x.toFixed(2)}, z ${a.z.toFixed(2)} and ${b.who} at x ${b.x.toFixed(2)}, z ${b.z.toFixed(2)}`;
      }
    }
  }
  return { deep, what };
}

/** How far from where she sat a child is before the seats are held against her. */
const OUT_OF_HER_SEAT = 0.8;

/** Watches a whole getting off, and keeps the worst of each kind of touch. */
export class GettingOff {
  /** The worst each body was into a wall, the glass or the door; into a seat; into another body. */
  readonly worst = { wall: { deep: 0, what: '' }, seat: { deep: 0, what: '' }, body: { deep: 0, what: '' } };
  /** How many bodies were measured while on their way off, on how many frames. */
  looks = 0;
  readonly seen = new Set<string>();

  private bus: CutBus | null = null;
  private readonly began = new Map<string, Vector3>();
  private readonly at = new Vector3();
  private readonly ahead = new Vector3();
  private readonly partOf: (mesh: Mesh, face: number) => string;

  constructor(partOf: (mesh: Mesh, face: number) => string) {
    this.partOf = partOf;
  }

  /** One frame, with the door wide open. `facing` is about the world's up, as everybody's is. */
  look(chassis: Object3D, people: readonly { who: string; body: Body; at: Vector3; facing: number }[]): void {
    this.bus ??= new CutBus(chassis, this.partOf);
    chassis.updateWorldMatrix(true, false);
    const places = people.map(({ who, body, at, facing }): Place => {
      const here = chassis.worldToLocal(this.at.copy(at)).clone();
      this.ahead.set(Math.sin(facing), 0, Math.cos(facing)).add(at);
      const front = chassis.worldToLocal(this.ahead).sub(here);
      if (!this.began.has(who)) this.began.set(who, here);
      return { who, body, x: here.x, y: here.y, z: here.z, turn: Math.atan2(front.x, front.z) };
    });
    places.forEach((place, index) => {
      if (Math.abs(place.x) > 6 || Math.abs(place.z) > 9) return;
      const gone = this.began.get(place.who)!.distanceTo(this.at.set(place.x, place.y, place.z));
      if (gone > 0.02) {
        this.looks += 1;
        this.seen.add(place.who);
        this.keep('wall', place, this.bus!.reaches(place, (part) => !SEATS.has(part) && !UNDERFOOT.has(part)));
        if (gone > OUT_OF_HER_SEAT) this.keep('seat', place, this.bus!.reaches(place, (part) => SEATS.has(part)));
      }
      for (const other of places.slice(index + 1)) this.keep('body', place, overlap(place, other));
    });
  }

  private keep(kind: 'wall' | 'seat' | 'body', place: Place, touch: Touch): void {
    if (touch.deep <= this.worst[kind].deep) return;
    this.worst[kind] = { deep: touch.deep, what: `${place.who} into ${touch.what}` };
  }
}

const SEATS = new Set(['seat', 'cat-bus-cushion', 'cat-bus-backrest']);
const UNDERFOOT = new Set(['floor', 'cat-bus-floor-pan', 'cat-bus-step', 'cat-bus-step-tread']);
