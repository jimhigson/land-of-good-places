import { BufferAttribute, Color, Matrix4, Mesh, SRGBColorSpace, type BufferGeometry, type CanvasTexture } from 'three';
import { withoutInk } from '../../core/inkLook';
import { modelBytes } from '../../core/modelFile';
import { paintedTexture } from '../../core/paintedTexture';
import { PENGUIN_ROOM_RADIUS, POOL } from '../../world/penguinHouse/layout';
import { readGlbParts } from '../style/glb';
import { groundMaterial, toonMaterial } from '../style/materials';
import roomUrl from '../assets/penguinHouseRoom.glb?url';

/**
 * **The Penguin House's inside** (`art/sculta/penguin_house_slide.sculta` and
 * `penguin_house_snow.sculta`), in the picture's frame. Ice goes from white on
 * top to blue in its walls, and the igloo is laid in blocks of a few whites.
 */
export type RoomPart = 'hill' | 'floor' | 'fence' | 'water' | 'dome' | 'door_frame';
export type PenguinRoomParts = Readonly<Record<RoomPart, Mesh>>;

const ICE_TOP = new Color(0xd3f1fd);
const ICE = new Color(0x9fdcf5);
const ICE_DEEP = new Color(0x5fb0de);
const SNOW = new Color(0xfdfeff);
const SNOW_LOW = new Color(0xc4e2f4);
const BLOCKS = [new Color(0xdcecf8), new Color(0xd0e4f4), new Color(0xe4f1fa)];

const SIDE = 64;
/** A picture of one kind of colouring, looked up by two numbers from 0 to 1. A shade that runs on over a surface is a picture and not paint on its corners: two paints are two parts to the ink, and have a line between. */
function shades(colour: (out: Color, u: number, v: number) => void): CanvasTexture {
  const texture = paintedTexture(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIDE;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    const mixed = new Color();
    for (let y = 0; y < SIDE; y += 1) {
      for (let x = 0; x < SIDE; x += 1) {
        colour(mixed, x / (SIDE - 1), 1 - y / (SIDE - 1));
        ctx.fillStyle = `#${mixed.getHexString()}`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    return canvas;
  });
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** Where each corner looks its shade up. */
function shaded(geometry: BufferGeometry, look: (y: number, up: number) => readonly [number, number]): BufferGeometry {
  const at = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const uv = new Float32Array(at.count * 2);
  const inside = (n: number): number => Math.min(0.99, Math.max(0.01, n));
  for (let i = 0; i < at.count; i += 1) {
    const [u, v] = look(at.getY(i), normal.getY(i));
    uv[i * 2] = inside(u);
    uv[i * 2 + 1] = inside(v);
  }
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  return geometry;
}

/** Ice, by how high it is, and how far it faces up. */
const ICE_HIGH = 6;
const ice = (geometry: BufferGeometry): BufferGeometry => shaded(geometry, (y, up) => [y / ICE_HIGH, up * 0.5 + 0.5]);
/** Snow, by how deep in the pool it is. */
const snow = (geometry: BufferGeometry): BufferGeometry => shaded(geometry, (y) => [-y / POOL.depth, 0.5]);

/** The igloo's blocks: two flats wide, a row high, each row half a block on from the last. */
const ROWS = 11;
const FLATS = 48;
function blocks(shape: BufferGeometry): BufferGeometry {
  const dome = shape.index ? shape.toNonIndexed() : shape;
  const at = dome.getAttribute('position');
  const colours = new Float32Array(at.count * 3);
  for (let k = 0; k < at.count; k += 3) {
    const [x, y, z] = [0, 1, 2].map((axis) => (at.getComponent(k, axis) + at.getComponent(k + 1, axis) + at.getComponent(k + 2, axis)) / 3) as [number, number, number];
    const row = Math.max(0, Math.floor((Math.atan2(y / 16, Math.hypot(x, z) / PENGUIN_ROOM_RADIUS) / (Math.PI / 2)) * ROWS));
    const flat = Math.floor((Math.atan2(x, z) / (Math.PI * 2) + 0.5) * FLATS);
    const column = Math.floor((flat + row) / 2) % (FLATS / 2);
    for (let i = k; i < k + 3; i += 1) BLOCKS[(row * 5 + column * 7) % BLOCKS.length]!.toArray(colours, i * 3);
  }
  dome.setAttribute('color', new BufferAttribute(colours, 3));
  return dome;
}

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
  const icy = groundMaterial(0xffffff, {
    map: shades((out, u, v) => {
      out.copy(ICE_DEEP).lerp(ICE, Math.min(1, 0.25 + u * ICE_HIGH * 0.17));
      if (v > 0.6) out.lerp(ICE_TOP, Math.min(1, (v - 0.6) * 3));
    }),
  });
  const snowy = groundMaterial(0xffffff, { map: shades((out, u) => out.copy(SNOW).lerp(SNOW_LOW, u)) });
  return {
    hill: mesh('hill', ice(shape('hill')), icy),
    fence: mesh('fence', ice(shape('fence')), icy),
    door_frame: mesh('door_frame', ice(shape('door_frame')), icy),
    floor: mesh('floor', snow(shape('floor')), snowy),
    dome: mesh('dome', blocks(shape('dome')), groundMaterial(0xffffff, { vertexColors: true })),
    water: mesh('water', shape('water'), withoutInk(toonMaterial(0x3fb2e6, { transparent: true, opacity: 0.62 }), 'water')),
  };
}
