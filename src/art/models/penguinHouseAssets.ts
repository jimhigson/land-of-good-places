import { BufferAttribute, Color, Matrix4, Mesh, type BufferGeometry } from 'three';
import { modelBytes } from '../../core/modelFile';
import { readGlbParts } from '../style/glb';
import { groundMaterial, toonMaterial } from '../style/materials';
import roomUrl from '../assets/penguinHouseRoom.glb?url';

/**
 * **The Penguin House's inside** (`art/sculta/penguin_house_slide.sculta` and
 * `penguin_house_snow.sculta`), in the picture's frame. Its colours are paint on
 * its own corners: ice goes from white on top to blue in its walls, and the
 * igloo is laid in blocks of a few whites.
 */
export type RoomPart = 'hill' | 'floor' | 'fence' | 'water' | 'dome' | 'door_frame';
export type PenguinRoomParts = Readonly<Record<RoomPart, Mesh>>;

const ICE_TOP = new Color(0xeafaff);
const ICE = new Color(0x9fdcf5);
const ICE_DEEP = new Color(0x5fb0de);
const SNOW = new Color(0xfdfeff);
const SNOW_LOW = new Color(0xc4e2f4);
const BLOCKS = [new Color(0xdcecf8), new Color(0xd0e4f4), new Color(0xe4f1fa)];

type Paint = (out: Color, x: number, y: number, z: number, up: number, face: number) => void;

function paint(geometry: BufferGeometry, colour: Paint): BufferGeometry {
  const at = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const colours = new Float32Array(at.count * 3);
  const mixed = new Color();
  for (let i = 0; i < at.count; i += 1) {
    colour(mixed, at.getX(i), at.getY(i), at.getZ(i), normal.getY(i), Math.floor(i / 3));
    mixed.toArray(colours, i * 3);
  }
  geometry.setAttribute('color', new BufferAttribute(colours, 3));
  return geometry;
}

const ice: Paint = (out, _x, y, _z, up) => {
  out.copy(ICE_DEEP).lerp(ICE, Math.min(1, 0.25 + y * 0.17));
  if (up > 0.2) out.lerp(ICE_TOP, Math.min(1, (up - 0.2) * 1.5));
};
const snow: Paint = (out, _x, y) => {
  out.copy(SNOW).lerp(SNOW_LOW, Math.min(1, Math.max(0, -y * 1.9)));
};

export function penguinRoomParts(): PenguinRoomParts {
  const parts = readGlbParts(modelBytes(roomUrl));
  const shape = (name: RoomPart): BufferGeometry => {
    const part = parts.get(name);
    if (!part) throw new Error(`penguin house: the model has no part named '${name}'. Re-run pnpm run sculpt:penguin-house.`);
    return part.geometry.clone().applyMatrix4(new Matrix4().compose(part.position, part.quaternion, part.scale));
  };
  const mesh = (name: RoomPart, geometry: BufferGeometry, material: Mesh['material']): Mesh => {
    const made = new Mesh(geometry, material);
    made.name = `penguin-house-${name}`;
    return made;
  };
  const icy = groundMaterial(0xffffff, { vertexColors: true });
  // Two triangles to a block, one colour to a block.
  const blocks: Paint = (out, x, y, z) => {
    const row = Math.floor(y / 1.9);
    const column = Math.floor((Math.atan2(x, z) / (Math.PI * 2)) * 24 + (row % 2) / 2);
    out.copy(BLOCKS[(((row * 5 + column * 7) % 3) + 3) % 3]!);
  };
  const dome = shape('dome').toNonIndexed();
  const at = dome.getAttribute('position');
  // Each face by its middle, so a block is one colour to its edges.
  const middles = new Float32Array(at.count * 3);
  for (let k = 0; k < at.count; k += 3) {
    const m = [0, 1, 2].map((axis) => (at.getComponent(k, axis) + at.getComponent(k + 1, axis) + at.getComponent(k + 2, axis)) / 3);
    for (let i = k; i < k + 3; i += 1) middles.set(m, i * 3);
  }
  const colours = new Float32Array(at.count * 3);
  const mixed = new Color();
  for (let i = 0; i < at.count; i += 1) {
    blocks(mixed, middles[i * 3]!, middles[i * 3 + 1]!, middles[i * 3 + 2]!, 0, 0);
    mixed.toArray(colours, i * 3);
  }
  dome.setAttribute('color', new BufferAttribute(colours, 3));
  return {
    hill: mesh('hill', paint(shape('hill'), ice), icy),
    fence: mesh('fence', paint(shape('fence'), ice), icy),
    floor: mesh('floor', paint(shape('floor'), snow), icy),
    dome: mesh('dome', dome, icy),
    door_frame: mesh('door_frame', paint(shape('door_frame'), ice), icy),
    water: mesh('water', shape('water'), toonMaterial(0x3fb2e6, { transparent: true, opacity: 0.62 })),
  };
}
