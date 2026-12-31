import { BufferAttribute, Group, Matrix4, Mesh, Object3D, SRGBColorSpace, type BufferGeometry, type MeshToonMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { modelBytes } from '../../core/modelFile';
import { paintedTexture } from '../../core/paintedTexture';
import { visibleTop } from '../style/measure';
import type { AssetHandle } from '../style/asset';
import type { HatOn, HatWearer } from '../../entities/kidDressing';
import { expandQuantizedPart, readGlbParts } from '../style/glb';
import { markShared, solid, toonMaterial } from '../style/materials';
import { KID_ARM, KID_HEAD_HEIGHT, KID_HIP_HEIGHT, SKULL_RADIUS } from './kid';
import suitUrl from '../assets/penguinSuit.glb?url';

/**
 * **The penguin suit** (`art/sculta/penguin_suit.sculta`): a whole outfit, worn in
 * place of her clothes, its hood over all her hair; and the hat of the Penguin House's keepers. A lazy file of its own (`PENGUIN_SUIT`, `world/penguinHouse/suit.ts`), sold as a hat is: the hood is where one would go, so she wears the one or the other.
 */
type Part = 'suit_body' | 'suit_sleeve_l' | 'suit_sleeve_r' | 'suit_leg' | 'suit_foot' | 'hood' | 'hood_beak' | 'hat' | 'hat_beak';
let parts: ReturnType<typeof readGlbParts> | null = null;
function shape(name: Part): BufferGeometry {
  parts ??= readGlbParts(modelBytes(suitUrl));
  const part = parts.get(name);
  if (!part) throw new Error(`the penguin suit: the model has no part named '${name}'. Re-run pnpm run sculpt:penguin-stall.`);
  const { geometry, position } = expandQuantizedPart(part);
  return geometry.clone().applyMatrix4(new Matrix4().makeTranslation(position));
}

const COAT = '#3d4a78';
const COLOUR = { coat: 0x3d4a78, beak: 0xf59a3c } as const;
const BEAK = '#f59a3c';
const SIDE = 256;
type Oval = (x: number, y: number, rx: number, ry: number, colour: string, turn?: number) => void;
/** A square of the coat's colour with `paint` on it. */
function picture(paint: (ctx: CanvasRenderingContext2D, oval: Oval) => void): MeshToonMaterial {
  const texture = paintedTexture(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIDE;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    ctx.fillStyle = COAT;
    ctx.fillRect(0, 0, SIDE, SIDE);
    paint(ctx, (x, y, rx, ry, colour, turn = 0) => {
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
      ctx.fill();
    });
    return canvas;
  });
  texture.colorSpace = SRGBColorSpace;
  return markShared(toonMaterial(0xffffff, { map: markShared(texture) }));
}

/** What of its front its picture takes in: half as wide, and its middle's height; and how far forward the front begins. The hat's for a head one unit wide, the hood's in metres. */
const FRONT = { hat: { half: 0.7, y: 0.22, from: 0.15 }, hood: { half: 0.75, y: 0.4, from: -0.02 } } as const;

/** The penguin's face, laid on it from in front; its back all one colour. */
function painted(cap: 'hat' | 'hood'): BufferGeometry {
  const { half, y, from } = FRONT[cap];
  const lay = (name: typeof cap | `${typeof cap}_beak`): BufferGeometry => {
    const whole = shape(name).toNonIndexed();
    const at = whole.getAttribute('position');
    const normal = whole.getAttribute('normal');
    const uv = new Float32Array(at.count * 2);
    for (let k = 0; k < at.count; k += 3) {
      const sum = (read: (i: number) => number): number => read(k) + read(k + 1) + read(k + 2);
      const front = name === cap && sum((i) => at.getZ(i)) > 3 * from && sum((i) => normal.getZ(i)) > 0.05;
      for (let i = k; i < k + 3; i += 1) {
        uv[i * 2] = name !== cap ? 0.97 : front ? (at.getX(i) / half + 1) / 2 : 0.01;
        uv[i * 2 + 1] = name !== cap ? 0.97 : front ? (at.getY(i) - y) / half / 2 + 0.5 : 0.99;
      }
    }
    whole.setAttribute('uv', new BufferAttribute(uv, 2));
    return whole;
  };
  const whole = mergeGeometries([lay(cap), lay(`${cap}_beak`)]);
  if (!whole) throw new Error(`the penguin suit: its ${cap} and beak would not merge`);
  return whole;
}

/** The corner, clear of the painted front, that every beak takes its colour from. */
const beakCorner = (ctx: CanvasRenderingContext2D): void => {
  ctx.fillStyle = BEAK;
  ctx.fillRect(SIDE - 18, 0, 18, 18);
};

interface CapLook {
  readonly geometry: BufferGeometry;
  readonly material: MeshToonMaterial;
}
let hoodLook: CapLook | null = null;
/** White all round her face, and over it the penguin's own eyes. */
function hoodPicture(): MeshToonMaterial {
  return picture((ctx, oval) => {
    oval(128, 217, 104, 92, '#fffdf7');
    for (const s of [-1, 1]) {
      oval(128 + s * 36, 112, 37, 38, '#fffdf7', s * -0.18);
      oval(128 + s * 38, 104, 11, 15, '#1d2136');
      oval(128 + s * 38 + 4, 97, 4, 5, '#ffffff');
    }
    beakCorner(ctx);
  });
}

/** The suit's hood, its origin the middle of her skull. */
function createHood(): Mesh {
  hoodLook ??= { geometry: markShared(painted('hood')), material: hoodPicture() };
  return named('penguinSuit.hood', hoodLook.geometry, hoodLook.material);
}

let hatLook: CapLook | null = null;
function hatPicture(): MeshToonMaterial {
  return picture((ctx, oval) => {
    for (const s of [-1, 1]) oval(128 + s * 32, 128, 42, 48, '#fffdf7', s * -0.18);
    oval(128, 172, 62, 34, '#fffdf7');
    for (const s of [-1, 1]) {
      oval(128 + s * 52, 160, 15, 10, '#ffb7a0');
      oval(128 + s * 34, 124, 12, 16, '#1d2136');
      oval(128 + s * 34 + 4, 117, 4.5, 5.5, '#ffffff');
    }
    beakCorner(ctx);
  });
}

/** Where its band sits from a hat's place on the crown, metres of the child's. */
const BAND_Y = -0.1;

/** A penguin hat, as `KeeperOptions.hat` and a child's `hatAnchor` take one. */
export function createPenguinHat(): Group {
  hatLook ??= { geometry: markShared(painted('hat')), material: hatPicture() };
  const root = new Group();
  root.name = 'penguinHat';
  const mesh = solid(new Mesh(hatLook.geometry, hatLook.material));
  mesh.scale.setScalar(2 * SKULL_RADIUS);
  mesh.position.y = BAND_Y;
  root.add(mesh);
  return root;
}

// ------------------------------------------------------------------ the suit

/** What of the body's front its picture takes in: half as wide, and from its middle up, metres. */
const BELLY = { half: 0.46, y: 0.6 } as const;

interface SuitLook {
  readonly body: BufferGeometry;
  readonly front: MeshToonMaterial;
  readonly cloth: MeshToonMaterial;
  readonly web: MeshToonMaterial;
  readonly sleeves: readonly [BufferGeometry, BufferGeometry];
  readonly leg: BufferGeometry;
  readonly foot: BufferGeometry;
}
let suitLook: SuitLook | null = null;
function look(): SuitLook {
  if (suitLook) return suitLook;
  const body = shape('suit_body').toNonIndexed();
  const at = body.getAttribute('position');
  const normal = body.getAttribute('normal');
  const uv = new Float32Array(at.count * 2);
  for (let k = 0; k < at.count; k += 3) {
    // The white front, laid on from in front; all round it one colour.
    const front = normal.getZ(k) + normal.getZ(k + 1) + normal.getZ(k + 2) > 0.3;
    for (let i = k; i < k + 3; i += 1) {
      uv[i * 2] = front ? (at.getX(i) / BELLY.half + 1) / 2 : 0.01;
      uv[i * 2 + 1] = front ? (at.getY(i) - BELLY.y) / BELLY.half / 2 + 0.5 : 0.99;
    }
  }
  body.setAttribute('uv', new BufferAttribute(uv, 2));
  suitLook = {
    body: markShared(body),
    front: picture((_ctx, oval) => oval(128, 150, 74, 100, '#fffdf7')),
    cloth: markShared(toonMaterial(COLOUR.coat)),
    web: markShared(toonMaterial(COLOUR.beak)),
    sleeves: [markShared(shape('suit_sleeve_l')), markShared(shape('suit_sleeve_r'))],
    leg: markShared(shape('suit_leg')),
    foot: markShared(shape('suit_foot')),
  };
  return suitLook;
}

const named = (name: string, geometry: BufferGeometry, material: MeshToonMaterial): Mesh => {
  const mesh = solid(new Mesh(geometry, material));
  mesh.name = name;
  return mesh;
};
const newSleeve = (side: 0 | 1): Object3D => named('penguinSuit.sleeve', look().sleeves[side], look().cloth);
const newLeg = (): Object3D => {
  const leg = new Group();
  leg.name = 'penguinSuit.leg';
  leg.add(named('penguinSuit.shin', look().leg, look().cloth), named('penguinSuit.foot', look().foot, look().web));
  return leg;
};

/** What she has on under it, which it goes on in place of: the clothes on her body, her sleeves, her legs and her shoes. Her hands stay. */
function clothesOf(her: HatWearer): Object3D[] {
  const cloth = her.body.children.filter((part) => /^(torso|collar|hem|skirt)/.test(part.name));
  const sleeves = [her.leftArm, her.rightArm].flatMap((arm) => arm.children.filter((part) => part.name.startsWith('arm-upper')));
  return [...cloth, ...sleeves, ...her.leftLeg.children, ...her.rightLeg.children].filter((part) => part.visible);
}

/** Puts one on her. */
export function wearPenguinSuit(her: HatWearer): HatOn {
  const crown = her.hatAnchor.parent;
  if (!crown) throw new Error('the penguin suit: her hat has no head to be on');
  // Her hair goes inside the hood whichever way she wears it, and with it her ears and the flower in her hair.
  const inHood = [...her.hairParts.map(({ mesh }) => mesh), ...crown.children.filter(({ name }) => /^(ear-|hairAnchor)/.test(name))].filter((part) => part.visible);
  const under = [...clothesOf(her), ...inHood];
  for (const part of under) part.visible = false;
  const hood = createHood();
  const height = visibleTop(hood) - her.hatAnchor.position.y;
  const on: [Object3D, Object3D][] = [
    [her.body, named('penguinSuit.body', look().body, look().front)],
    [her.leftArm, newSleeve(0)],
    [her.rightArm, newSleeve(1)],
    [her.leftLeg, newLeg()],
    [her.rightLeg, newLeg()],
    [crown, hood],
  ];
  for (const [place, part] of on) place.add(part);
  return {
    shape: hood,
    height,
    // Never so small that there is nothing between her head and her feet.
    setSize: (amount) => {
      for (const [, part] of on) part.scale.setScalar(0.8 + 0.2 * amount);
    },
    takeOff: () => {
      for (const [, part] of on) part.removeFromParent();
      for (const part of under) part.visible = true;
    },
  };
}

/** One with nobody in it, stood up by itself: as the stall shows it, and the Cute-o-dex. */
export function createPenguinSuit(): AssetHandle {
  const root = new Group();
  root.name = 'penguinSuit';
  root.add(named('penguinSuit.body', look().body, look().front));
  for (const side of [0, 1] as const) {
    const out = side === 0 ? -1 : 1;
    const sleeve = newSleeve(side);
    sleeve.position.set(out * KID_ARM.out * 0.86, KID_ARM.up, 0);
    sleeve.rotation.z = out * 0.35;
    const leg = newLeg();
    leg.position.set(out * 0.155, KID_HIP_HEIGHT, 0);
    root.add(sleeve, leg);
  }
  const hood = createHood();
  hood.position.y = KID_HEAD_HEIGHT;
  root.add(hood);
  return { root, height: visibleTop(root) };
}
