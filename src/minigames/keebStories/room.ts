import { BackSide, CircleGeometry, Color, DirectionalLight, Group, HemisphereLight, Mesh, Scene, SphereGeometry } from 'three';
import { hasWalk, type AssetHandle } from '../../art/style/asset';
import type { Expression } from '../../art/style/faces';
import { toonMaterial } from '../../art/style/materials';
import { PALETTE } from '../../core/palette';
import { chewNod } from '../../entities/parade/chew';
import { createHouseProps } from './props';
import { STOOL_TOP } from './sizes';

/**
 * **Keeb-Kerb's round room**, the set every story is played on: its walls,
 * floor and light, what hangs on the wall, and stools for her pets.
 */

export const ROOM_RADIUS = 5.6;
/** Room for this many of her pets, at the back where they are seen. */
export const PET_SPOTS = [
  [-1.25, -2.3],
  [0.1, -2.95],
  [-2.75, -1.75],
] as const;

export interface Room {
  readonly scene: Scene;
  readonly lamp: Group;
  /** Stands one of the things of `keebDinner.glb` or `keebStories.glb` in it. */
  put(name: string, x: number, y: number, z: number, yaw?: number): Group;
  /** One of the things, not yet anywhere. */
  make(name: string): Group;
  /** Let go of with the room. */
  own<T extends { dispose(): void }>(made: T): T;
  dispose(): void;
}

/** `level`: how high its floor is, metres, with all that hangs on its walls. A story puts its own things in where it wants them. */
export function createRoom(level = 0): Room {
  const scene = new Scene();
  scene.background = new Color(PALETTE.keebPlaster);
  const props = createHouseProps();
  const spare: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(made: T): T => {
    spare.push(made);
    return made;
  };
  scene.add(new HemisphereLight(PALETTE.ambientDay, PALETTE.wood, 1.25));
  const key = new DirectionalLight(PALETTE.sunDay, 1.9);
  key.position.set(-3, 7, 6);
  scene.add(key);
  const fire = new DirectionalLight(PALETTE.fairyWarm, 0.6);
  fire.position.set(6, 2, -3);
  scene.add(fire);
  const wall = new Mesh(own(new SphereGeometry(ROOM_RADIUS, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2)), own(toonMaterial(PALETTE.keebPlasterLight, { side: BackSide, glow: 0.4 })));
  // Taller than it is round, and the floor runs on towards us: a phone held
  // upright looks in from outside, and must not see past the edges.
  wall.scale.y = 1.7;
  const floor = new Mesh(own(new CircleGeometry(ROOM_RADIUS * 4, 40)), own(toonMaterial(PALETTE.woodLight)));
  wall.position.y = floor.position.y = level;
  floor.rotation.x = -Math.PI / 2; // flat-ok: the floor of a room that is its own scene
  scene.add(wall, floor);
  const put = (name: string, x: number, y: number, z: number, yaw = 0): Group => {
    const thing = props.make(name);
    thing.position.set(x, y, z);
    thing.rotation.y = yaw;
    scene.add(thing);
    return thing;
  };
  /** Against the wall, `bearing` round from the back, facing in. */
  const onWall = (name: string, bearing: number, y: number, from: number): Group => put(name, Math.sin(bearing) * from, level + y, -Math.cos(bearing) * from, -bearing);
  put('rug', 0, level, 0);
  onWall('oven', 0.62, 0, 4.3);
  onWall('window', -0.42, 1.25, 5.25);
  onWall('shelf', -1.12, 1.9, 4.95);
  onWall('shelf', 0.08, 2.35, 4.75);
  put('beam', 0, level + 4.5, -1.2);
  return {
    scene,
    lamp: put('lamp', 0.1, level + 4.5, -1.2),
    put,
    make: props.make,
    own,
    dispose() {
      for (const one of spare) one.dispose();
      props.dispose();
    },
  };
}

export interface GuestsPose {
  readonly face: Expression;
  /** Where they look, (x, z), for the first of them; the rest a little to its side. */
  readonly look: readonly [number, number];
  /** How much they hop for joy, 0 to 1. */
  readonly hop: number;
  /** How hard they are blown towards +X, 0 to 1. */
  readonly wind?: number;
  /** Metres they and their stools are off the floor. */
  readonly lift?: number;
  /** How much they are chewing, 0 to 1. */
  readonly chew?: number;
}

export interface Guests {
  pose(at: number, dt: number, how: GuestsPose): void;
  dispose(): void;
}

/** Her pets, each on a stool at the back, watching. */
export function seatGuests(room: Room, pets: readonly AssetHandle[]): Guests {
  const guests = pets.map((handle, i) => {
    const [x, z] = PET_SPOTS[i]!;
    handle.root.position.set(x, 0, z);
    const stool = room.put('stool', x, 0, z);
    room.scene.add(handle.root);
    return { handle, stool, x, z, face: null as Expression | null, nod: hasWalk(handle) ? handle.head.rotation.x : 0 };
  });
  return {
    pose(at, dt, { face, look, hop, wind = 0, lift = 0, chew = 0 }) {
      for (const [i, guest] of guests.entries()) {
        const { root } = guest.handle;
        guest.stool.position.y = lift;
        root.position.set(guest.x + wind * 0.12, STOOL_TOP + lift + Math.abs(Math.sin(at * 5 + i)) * 0.09 * hop, guest.z);
        root.rotation.set(0, Math.atan2(look[0] - guest.x, look[1] - guest.z), -wind * 0.16);
        if (hasWalk(guest.handle) && guest.face !== face) guest.handle.setExpression((guest.face = face));
        // Some put their heads where they want them in `update`, and some never touch them.
        const head = hasWalk(guest.handle) ? guest.handle.head : null;
        if (head) head.rotation.x = guest.nod;
        guest.handle.update?.(dt, at);
        if (head) head.rotation.x += chewNod(at + i) * chew;
      }
    },
    dispose() {
      for (const { handle } of guests) handle.dispose?.();
    },
  };
}
