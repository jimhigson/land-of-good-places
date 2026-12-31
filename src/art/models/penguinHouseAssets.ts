import { BufferAttribute, Color, Group, InstancedMesh, Matrix4, Mesh, SRGBColorSpace, Vector3, type BufferGeometry, type CanvasTexture, type MeshToonMaterial } from 'three';
import { withoutInk } from '../../core/inkLook';
import { Rng } from '../../core/mathUtils';
import { modelBytes } from '../../core/modelFile';
import { paintedTexture } from '../../core/paintedTexture';
import { GROUND_RADIUS, iglooBlocks, iglooRadius, POOL, SNOW_MACHINE, WALL_THICK } from '../../world/penguinHouse/layout';
import { expandQuantizedPart, readGlbParts } from '../style/glb';
import { groundMaterial, toonMaterial } from '../style/materials';
import roomUrl from '../assets/penguinHouseRoom.glb?url';

/**
 * **The Penguin House's inside** (`art/sculta/penguin_house_slide.sculta` and
 * `penguin_house_snow.sculta`), in the picture's frame. Ice goes from white on
 * top to blue in its walls, the floor is frosted ice, and the wall is laid in blocks
 * of a few whites. Nobody draws `dome`: it is a solid (`room.ts`).
 */
export type RoomPart = 'hill' | 'floor' | 'fence' | 'water' | 'blocks' | 'dome' | 'door_frame';
export type MachinePart = 'machine_feet' | 'machine_stand' | 'machine_drum' | 'machine_lip' | 'machine_fan' | 'machine_eyes' | 'machine_pupils';
export type PenguinRoomParts = Readonly<Record<RoomPart, Mesh>>;

const ICE_TOP = new Color(0xd3f1fd);
const ICE = new Color(0x9fdcf5);
const ICE_DEEP = new Color(0x5fb0de);
const BLOCKS = [new Color(0xf4faff), new Color(0xe6f3fd), new Color(0xfbfdff)];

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
const BLOCK_PAINTS = 3;
/** A corner this near two blocks at once is down in the joint between them, metres. */
const IN_JOINT = 0.03;
/** The wall's blocks: each its own white, and blue down in the joints. */
function blocks(shape: BufferGeometry): BufferGeometry {
  const wall = shape.index ? shape.toNonIndexed() : shape;
  const at = wall.getAttribute('position');
  const normal = wall.getAttribute('normal');
  const laid = iglooBlocks().map((block) => {
    const place = new Matrix4().makeRotationY(block.round).multiply(new Matrix4().makeRotationX(block.up));
    const middle = new Vector3(0, 0, -iglooRadius(block.up) - block.back - WALL_THICK / 2).applyMatrix4(place);
    return { ...block, into: place.invert(), middle, reach: Math.hypot(block.low, block.half, WALL_THICK / 2) + 0.2 };
  });
  /** How far out of a block's own place a corner is, along it and up it; under 0 is in it. */
  const outOf = (block: (typeof laid)[number], p: Vector3): number => {
    const q = here.copy(p).applyMatrix4(block.into);
    const wide = block.low + ((block.high - block.low) * (q.y + block.half)) / (2 * block.half); // flat-ok: in the block's own frame
    return Math.max(Math.abs(q.x) - wide, Math.abs(q.y) - block.half); // flat-ok: as above
  };
  const here = new Vector3();
  const uv = new Float32Array(at.count * 2);
  const corners = [new Vector3(), new Vector3(), new Vector3()];
  const middle = new Vector3();
  for (let k = 0; k < at.count; k += 3) {
    middle.set(0, 0, 0);
    corners.forEach((corner, i) => middle.add(corner.fromBufferAttribute(at, k + i)));
    middle.divideScalar(3);
    const near = laid.filter((block) => block.middle.distanceTo(middle) < block.reach + 0.6);
    let [own, least] = [0, Infinity];
    for (const block of near) {
      const out = outOf(block, middle);
      if (out < least) [least, own] = [out, laid.indexOf(block)];
    }
    const paint = ((own * 7) % 5) % BLOCK_PAINTS;
    corners.forEach((corner, i) => {
      const touched = near.reduce((many, block) => many + (outOf(block, corner) < IN_JOINT ? 1 : 0), 0);
      // Its top is the whitest of it.
      uv[(k + i) * 2] = touched > 1 ? 0.95 : 0.3 - 0.28 * Math.max(0, normal.getY(k + i)); // flat-ok: the hall is its own flat space
      uv[(k + i) * 2 + 1] = (paint + 0.5) / BLOCK_PAINTS;
    });
  }
  wall.setAttribute('uv', new BufferAttribute(uv, 2));
  return wall;
}

/** The floor's ice, painted once over from above: frosted, with the marks of feet and bellies long gone, and the pool deep in its middle. */
const FROST = { across: 1024, metres: GROUND_RADIUS * 2 } as const;
function frosted(geometry: BufferGeometry): BufferGeometry {
  const at = geometry.getAttribute('position');
  const uv = new Float32Array(at.count * 2);
  for (let i = 0; i < at.count; i += 1) {
    uv[i * 2] = at.getX(i) / FROST.metres + 0.5;
    uv[i * 2 + 1] = 0.5 - at.getZ(i) / FROST.metres;
  }
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  return geometry;
}
function frostPicture(): CanvasTexture {
  const texture = paintedTexture(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = FROST.across;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    const scale = FROST.across / FROST.metres;
    ctx.fillStyle = '#e6f2fa';
    ctx.fillRect(0, 0, FROST.across, FROST.across);
    const rng = new Rng(0xf205);
    // Clouds in the ice, white and blue.
    for (let i = 0; i < 260; i += 1) {
      const [x, y, r] = [rng.unit() * FROST.across, rng.unit() * FROST.across, 14 + rng.unit() * 46];
      ctx.fillStyle = i % 3 === 0 ? 'rgba(176, 214, 238, 0.16)' : 'rgba(250, 253, 255, 0.2)';
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * (0.4 + rng.unit() * 0.5), rng.unit() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    // Long scratches, as skates and bellies leave.
    ctx.lineCap = 'round';
    for (let i = 0; i < 150; i += 1) {
      const [x, y, turn, long] = [rng.unit() * FROST.across, rng.unit() * FROST.across, rng.unit() * Math.PI * 2, 20 + rng.unit() * 90];
      ctx.strokeStyle = i % 2 ? 'rgba(255, 255, 255, 0.55)' : 'rgba(150, 196, 226, 0.35)';
      ctx.lineWidth = 0.8 + rng.unit() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + Math.cos(turn) * long * 0.5 + rng.unit() * 14, y + Math.sin(turn) * long * 0.5, x + Math.cos(turn) * long, y + Math.sin(turn) * long);
      ctx.stroke();
    }
    // The pool: bluer to its middle.
    const place = ({ x, z }: { readonly x: number; readonly z: number }): [number, number] => [(x + GROUND_RADIUS) * scale, (z + GROUND_RADIUS) * scale];
    for (let k = 0; k < 16; k += 1) {
      const share = 1 - k / 16;
      ctx.fillStyle = `#${new Color(0xdcedf8).lerp(new Color(0x7fbbe2), k / 15).getHexString()}`;
      ctx.beginPath();
      ctx.ellipse(...place(POOL), POOL.halfX * share * scale, POOL.halfZ * share * scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    return canvas;
  });
  texture.colorSpace = SRGBColorSpace;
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

/** The snow machines, as many as `places`, each on its middle and blowing to its own +Z. `turnFans` turns each fan so far, up its drum. */
export function snowMachines(places: readonly { readonly x: number; readonly z: number; readonly turn: number }[]): { readonly root: Group; readonly solids: readonly InstancedMesh[]; turnFans(by: readonly number[]): void } {
  const root = new Group();
  root.name = 'penguin-house-snow-machine';
  const paint: Readonly<Record<MachinePart, number>> = {
    machine_feet: 0xf59a3c, machine_stand: 0x353f66, machine_drum: 0x4d6096, machine_lip: 0xfffaf0, machine_fan: 0xffc84f, machine_eyes: 0xffffff, machine_pupils: 0x1d2136,
  };
  const stands = places.map(({ x, z, turn }) => new Matrix4().makeRotationY(turn).setPosition(x, 0, z));
  const made = (Object.keys(paint) as MachinePart[]).map((name) => {
    const mesh = new InstancedMesh(shape(name), toonMaterial(paint[name]), places.length);
    mesh.name = `penguin-house-${name}`;
    mesh.frustumCulled = false;
    stands.forEach((stand, i) => mesh.setMatrixAt(i, stand));
    root.add(mesh);
    return mesh;
  });
  const fans = made.find(({ name }) => name.endsWith('machine_fan'))!;
  const { up, axle, muzzle } = SNOW_MACHINE;
  const along = muzzle - 0.32;
  // flat-ok: the hall is its own flat space
  const upTheDrum = new Matrix4().makeRotationX(Math.PI / 2 - up).setPosition(0, axle + Math.sin(up) * along, Math.cos(up) * along);
  const [spun, at] = [new Matrix4(), new Matrix4()];
  const turnFans = (by: readonly number[]): void => {
    stands.forEach((stand, i) => fans.setMatrixAt(i, at.copy(stand).multiply(upTheDrum).multiply(spun.makeRotationY(by[i] ?? 0))));
    fans.instanceMatrix.needsUpdate = true;
  };
  turnFans([]);
  return { root, solids: made.filter((mesh) => mesh !== fans), turnFans };
}

export function penguinRoomParts(): PenguinRoomParts {
  const mesh = (name: RoomPart, geometry: BufferGeometry, material: Mesh['material']): Mesh => {
    const made = new Mesh(geometry, material);
    made.name = `penguin-house-${name}`;
    return made;
  };
  return {
    hill: mesh('hill', ice(shape('hill')), iceMaterial()),
    fence: mesh('fence', ice(shape('fence')), iceMaterial()),
    door_frame: mesh('door_frame', ice(shape('door_frame')), iceMaterial()),
    floor: mesh('floor', frosted(shape('floor')), groundMaterial(0xffffff, { map: frostPicture() })),
    blocks: mesh('blocks', blocks(shape('blocks')), toonMaterial(0xffffff, { map: shades((out, u, v) => out.copy(BLOCKS[Math.min(BLOCK_PAINTS - 1, Math.floor(v * BLOCK_PAINTS))]!).lerp(JOINT_BLUE, Math.min(1, u * 1.1))) })),
    dome: mesh('dome', shape('dome'), toonMaterial(0xffffff)),
    water: mesh('water', shape('water'), withoutInk(toonMaterial(0x3fb2e6, { transparent: true, opacity: 0.62 }), 'water')),
  };
}
