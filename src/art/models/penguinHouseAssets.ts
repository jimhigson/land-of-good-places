import { BufferAttribute, Color, Group, InstancedMesh, Matrix4, Mesh, RepeatWrapping, SRGBColorSpace, Vector3, type BufferGeometry, type CanvasTexture, type MeshToonMaterial } from 'three';
import { withoutInk } from '../../core/inkLook';
import { modelBytes } from '../../core/modelFile';
import { paintedTexture } from '../../core/paintedTexture';
import { IGLOO_TOP, iglooBlocks, iglooRadius, isLaid, onIgloo, POOL, SNOW_MACHINE } from '../../world/penguinHouse/layout';
import { expandQuantizedPart, readGlbParts } from '../style/glb';
import { groundMaterial, toonMaterial } from '../style/materials';
import roomUrl from '../assets/penguinHouseRoom.glb?url';

/**
 * **The Penguin House's inside** (`art/sculta/penguin_house_slide.sculta` and
 * `penguin_house_snow.sculta`), in the picture's frame. Ice goes from white on
 * top to blue in its walls, and the igloo is laid in blocks of a few whites.
 */
export type RoomPart = 'hill' | 'floor' | 'fence' | 'water' | 'blocks' | 'dome' | 'door_frame';
export type MachinePart = 'machine_feet' | 'machine_stand' | 'machine_drum' | 'machine_lip' | 'machine_fan' | 'machine_eyes' | 'machine_pupils';
export type PenguinRoomParts = Readonly<Record<RoomPart, Mesh>>;

const ICE_TOP = new Color(0xd3f1fd);
const ICE = new Color(0x9fdcf5);
const ICE_DEEP = new Color(0x5fb0de);
const SNOW = new Color(0xfdfeff);
const SNOW_LOW = new Color(0xc4e2f4);
const BLOCKS = [new Color(0xdcecf8), new Color(0xd0e4f4), new Color(0xe4f1fa)];

const JOINT_BLUE = new Color(0x7fb2dc);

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
const ice = (geometry: BufferGeometry, high = ICE_HIGH): BufferGeometry => shaded(geometry, (y, up) => [y / high, up * 0.5 + 0.5]);
/** A chair is as clear at its top as the hill halfway up. */
const CHAIR_ICE = 1.1;
/** Snow, by how deep in the pool it is. */
const snow = (geometry: BufferGeometry): BufferGeometry => shaded(geometry, (y) => [-y / POOL.depth, 0.5]);

/** How deep the joints between the igloo's blocks are painted, metres. */
const JOINT = 0.17;
/** A block's own white, and darker the deeper in a joint. */
const BLOCK_PAINTS = 3;
function blocks(shape: BufferGeometry): BufferGeometry {
  const dome = shape.index ? shape.toNonIndexed() : shape;
  const at = dome.getAttribute('position');
  const middles = iglooBlocks().filter(isLaid).map(({ round, up }) => {
    const { x, y, z } = onIgloo(round, up);
    return new Vector3(x, y, z).normalize();
  });
  const uv = new Float32Array(at.count * 2);
  const middle = new Vector3();
  const corner = new Vector3();
  for (let k = 0; k < at.count; k += 3) {
    middle.set(0, 0, 0);
    for (let i = k; i < k + 3; i += 1) middle.add(corner.fromBufferAttribute(at, i));
    middle.normalize();
    let [nearest, most] = [0, -1];
    middles.forEach((one, i) => {
      const like = one.dot(middle);
      if (like > most) [most, nearest] = [like, i];
    });
    const paint = ((nearest * 7) % 5) % BLOCK_PAINTS;
    for (let i = k; i < k + 3; i += 1) {
      const out = corner.fromBufferAttribute(at, i).length();
      const face = iglooRadius(Math.asin(corner.y / out));
      uv[i * 2] = Math.min(0.99, Math.max(0.01, (out - face) / JOINT));
      uv[i * 2 + 1] = (paint + 0.5) / BLOCK_PAINTS;
    }
  }
  dome.setAttribute('uv', new BufferAttribute(uv, 2));
  return dome;
}

/** The blocks over her head, painted: round one way, up the other, each a soft cushion between its joints. */
const PAINTED = { wide: 2048, tall: 320, from: -0.02 } as const;
function paintedDome(geometry: BufferGeometry): BufferGeometry {
  // Each face on its own, for the seam where round starts again.
  const dome = geometry.index ? geometry.toNonIndexed() : geometry;
  const at = dome.getAttribute('position');
  const uv = new Float32Array(at.count * 2);
  for (let k = 0; k < at.count; k += 3) {
    let first = 0;
    for (let i = k; i < k + 3; i += 1) {
      const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
      const top = Math.hypot(x, z) < 0.01;
      let round = Math.atan2(-x, -z) / (Math.PI * 2);
      if (i === k) first = round;
      else if (top) round = first;
      else round += Math.round(first - round);
      uv[i * 2] = round;
      uv[i * 2 + 1] = (Math.atan2(y, Math.hypot(x, z)) - PAINTED.from) / (Math.PI / 2 - PAINTED.from);
    }
  }
  dome.setAttribute('uv', new BufferAttribute(uv, 2));
  return dome;
}
function domePicture(): CanvasTexture {
  const texture = paintedTexture(() => {
    const canvas = document.createElement('canvas');
    canvas.width = PAINTED.wide;
    canvas.height = PAINTED.tall;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    ctx.fillStyle = `#${JOINT_BLUE.getHexString()}`;
    ctx.fillRect(0, 0, PAINTED.wide, PAINTED.tall);
    const tall = (metres: number): number => (metres / IGLOO_TOP / (Math.PI / 2 - PAINTED.from)) * PAINTED.tall;
    const shade = new Color();
    iglooBlocks().forEach((block, i) => {
      const y = PAINTED.tall * (1 - (block.up - PAINTED.from) / (Math.PI / 2 - PAINTED.from));
      const metre = PAINTED.wide / (Math.PI * 2 * iglooRadius(block.up) * Math.cos(block.up));
      const x = ((block.round / (Math.PI * 2) + 1) % 1) * PAINTED.wide;
      // From its worn edge in: each step a little whiter, and lit from over it.
      for (let k = 0; k < 5; k += 1) {
        const edge = 0.05 + k * 0.05;
        shade.copy(JOINT_BLUE).lerp(BLOCKS[((i * 7) % 5) % BLOCK_PAINTS]!, 0.35 + k * 0.1625);
        ctx.fillStyle = `#${shade.getHexString()}`;
        for (const turn of [-1, 0, 1]) {
          const middle = x + turn * PAINTED.wide;
          const [low, high, half] = [(block.low - edge) * metre, (block.high - edge) * metre, tall(block.half - edge)];
          ctx.beginPath();
          ctx.moveTo(middle - low, y + half);
          ctx.lineTo(middle + low, y + half);
          ctx.lineTo(middle + high, y - half);
          ctx.lineTo(middle - high, y - half);
          ctx.fill();
        }
      }
    });
    return canvas;
  });
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  return texture;
}

let read: ReturnType<typeof readGlbParts> | null = null;
function shape(name: RoomPart | MachinePart | 'chair'): BufferGeometry {
  read ??= readGlbParts(modelBytes(roomUrl));
  const part = read.get(name);
  if (!part) throw new Error(`penguin house: the model has no part named '${name}'. Re-run pnpm run sculpt:penguin-house.`);
  const whole = expandQuantizedPart(part);
  return whole.geometry.clone().applyMatrix4(new Matrix4().compose(whole.position, whole.quaternion, whole.scale));
}

let icy: MeshToonMaterial | null = null;
/** The slide's ice, which everything of ice in the house is made of. */
const iceMaterial = (): MeshToonMaterial =>
  (icy ??= groundMaterial(0xffffff, {
    map: shades((out, u, v) => {
      out.copy(ICE_DEEP).lerp(ICE, Math.min(1, 0.25 + u * ICE_HIGH * 0.17));
      if (v > 0.6) out.lerp(ICE_TOP, Math.min(1, (v - 0.6) * 3));
    }),
  }));

/** The ice chairs, one mesh drawn once each: `places` are in the picture's frame. */
export function iceChairs(places: readonly { readonly x: number; readonly z: number; readonly turn: number }[]): InstancedMesh {
  const chairs = new InstancedMesh(ice(shape('chair'), CHAIR_ICE), iceMaterial(), places.length);
  chairs.name = 'penguin-house-ice-chairs';
  // flat-ok: the hall is its own flat space
  places.forEach(({ x, z, turn }, i) => chairs.setMatrixAt(i, new Matrix4().makeRotationY(turn).setPosition(x, 0, z)));
  chairs.computeBoundingSphere();
  chairs.castShadow = chairs.receiveShadow = false;
  return chairs;
}

/** The snow machine, standing on its middle and blowing to +Z. `fan` turns about its own Y, up the drum. */
export function snowMachine(): { readonly root: Group; readonly fan: Mesh; readonly solids: readonly Mesh[] } {
  const root = new Group();
  root.name = 'penguin-house-snow-machine';
  const paint: Readonly<Record<MachinePart, number>> = {
    machine_feet: 0xf59a3c, machine_stand: 0x353f66, machine_drum: 0x4d6096, machine_lip: 0xfffaf0, machine_fan: 0xffc84f, machine_eyes: 0xffffff, machine_pupils: 0x1d2136,
  };
  const made = (Object.keys(paint) as MachinePart[]).map((name) => {
    const mesh = new Mesh(shape(name), toonMaterial(paint[name]));
    mesh.name = `penguin-house-${name}`;
    root.add(mesh);
    return mesh;
  });
  const fan = made.find(({ name }) => name.endsWith('machine_fan'))!;
  const { up, axle, muzzle } = SNOW_MACHINE;
  const along = muzzle - 0.32;
  fan.position.set(0, axle + Math.sin(up) * along, Math.cos(up) * along); // flat-ok: the hall is its own flat space
  fan.rotation.x = Math.PI / 2 - up; // flat-ok: as above
  return { root, fan, solids: made.filter((mesh) => mesh !== fan) };
}

/** The igloo's inside is behind everything, as the ground is under it: it has no line of its own, or every joint would be one. */
const snowWall = (material: MeshToonMaterial): MeshToonMaterial => withoutInk(material, 'ground');

export function penguinRoomParts(): PenguinRoomParts {
  const mesh = (name: RoomPart, geometry: BufferGeometry, material: Mesh['material']): Mesh => {
    const made = new Mesh(geometry, material);
    made.name = `penguin-house-${name}`;
    return made;
  };
  const snowy = groundMaterial(0xffffff, { map: shades((out, u) => out.copy(SNOW).lerp(SNOW_LOW, u)) });
  return {
    hill: mesh('hill', ice(shape('hill')), iceMaterial()),
    fence: mesh('fence', ice(shape('fence')), iceMaterial()),
    door_frame: mesh('door_frame', ice(shape('door_frame')), iceMaterial()),
    floor: mesh('floor', snow(shape('floor')), snowy),
    blocks: mesh('blocks', blocks(shape('blocks')), snowWall(toonMaterial(0xffffff, { map: shades((out, u, v) => out.copy(BLOCKS[Math.min(BLOCK_PAINTS - 1, Math.floor(v * BLOCK_PAINTS))]!).lerp(JOINT_BLUE, Math.min(1, u * 1.1))) }))),
    dome: mesh('dome', paintedDome(shape('dome')), snowWall(toonMaterial(0xffffff, { map: domePicture() }))),
    water: mesh('water', shape('water'), withoutInk(toonMaterial(0x3fb2e6, { transparent: true, opacity: 0.62 }), 'water')),
  };
}
