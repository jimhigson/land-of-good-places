import { BufferAttribute, Group, Matrix4, Mesh, Object3D, SRGBColorSpace, type BufferGeometry, type MeshToonMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { modelBytes } from '../../core/modelFile';
import { paintedTexture } from '../../core/paintedTexture';
import { visibleTop } from '../style/measure';
import type { AssetHandle } from '../style/asset';
import type { HatOn, HatWearer } from '../../entities/kidDressing';
import { readGlbParts } from '../style/glb';
import { markShared, solid, toonMaterial } from '../style/materials';
import { KID_ARM, KID_HEAD_HEIGHT, KID_HIP_HEIGHT, SKULL_RADIUS } from './kid';
import suitUrl from '../assets/penguinSuit.glb?url';

/**
 * **The penguin suit** (`art/sculta/penguin_suit.sculta`): a whole outfit, worn in
 * place of her clothes, and its hood, which the Penguin House's keepers wear as a
 * hat. A lazy file of its own (`PENGUIN_SUIT`, `world/penguinHouse/suit.ts`), sold as a hat is: the hood is where one would go, so she wears the one or the other.
 */
type Part = 'suit_body' | 'suit_sleeve_l' | 'suit_sleeve_r' | 'suit_leg' | 'suit_foot' | 'hat' | 'hat_beak';
let parts: ReturnType<typeof readGlbParts> | null = null;
function shape(name: Part): BufferGeometry {
  parts ??= readGlbParts(modelBytes(suitUrl));
  const part = parts.get(name);
  if (!part) throw new Error(`the penguin suit: the model has no part named '${name}'. Re-run pnpm run sculpt:penguin-house.`);
  return part.geometry.clone().applyMatrix4(new Matrix4().compose(part.position, part.quaternion, part.scale));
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

/** What of the hat's front its picture takes in: half as wide, and from its middle up, for a head one unit wide. */
const FRONT = { half: 0.7, y: 0.22 } as const;

/** The penguin's face, laid on the hat from in front; its back and flippers all one colour. */
function painted(): BufferGeometry {
  const lay = (name: 'hat' | 'hat_beak'): BufferGeometry => {
    const whole = shape(name).toNonIndexed();
    const at = whole.getAttribute('position');
    const normal = whole.getAttribute('normal');
    const uv = new Float32Array(at.count * 2);
    for (let k = 0; k < at.count; k += 3) {
      const sum = (read: (i: number) => number): number => read(k) + read(k + 1) + read(k + 2);
      const front = name === 'hat' && sum((i) => at.getZ(i)) > 0.45 && sum((i) => normal.getZ(i)) > 0.2;
      for (let i = k; i < k + 3; i += 1) {
        uv[i * 2] = name === 'hat_beak' ? 0.97 : front ? (at.getX(i) / FRONT.half + 1) / 2 : 0.01;
        uv[i * 2 + 1] = name === 'hat_beak' ? 0.03 : front ? (at.getY(i) - FRONT.y) / FRONT.half / 2 + 0.5 : 0.99;
      }
    }
    whole.setAttribute('uv', new BufferAttribute(uv, 2));
    return whole;
  };
  const whole = mergeGeometries([lay('hat'), lay('hat_beak')]);
  if (!whole) throw new Error('the penguin suit: the hat and its beak would not merge');
  return whole;
}

let hatLook: { readonly geometry: BufferGeometry; readonly material: MeshToonMaterial } | null = null;
function hatPicture(): MeshToonMaterial {
  return picture((ctx, oval) => {
    for (const s of [-1, 1]) oval(128 + s * 32, 128, 42, 48, '#fffdf7', s * -0.18);
    oval(128, 172, 62, 34, '#fffdf7');
    for (const s of [-1, 1]) {
      oval(128 + s * 52, 160, 15, 10, '#ffb7a0');
      oval(128 + s * 34, 124, 12, 16, '#1d2136');
      oval(128 + s * 34 + 4, 117, 4.5, 5.5, '#ffffff');
    }
    ctx.fillStyle = BEAK;
    ctx.fillRect(SIDE - 18, SIDE - 18, 18, 18);
  });
}

/** Where its band sits from a hat's place on the crown, metres of the child's. */
const BAND_Y = -0.1;

/** A penguin hat, as `KeeperOptions.hat` and a child's `hatAnchor` take one. */
export function createPenguinHat(): Group {
  hatLook ??= { geometry: markShared(painted()), material: hatPicture() };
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
  const under = clothesOf(her);
  for (const part of under) part.visible = false;
  const hood = her.hairHidesHat ? null : createPenguinHat();
  const hoodHeight = hood ? visibleTop(hood) : 0;
  const on: [Object3D, Object3D][] = [
    [her.body, named('penguinSuit.body', look().body, look().front)],
    [her.leftArm, newSleeve(0)],
    [her.rightArm, newSleeve(1)],
    [her.leftLeg, newLeg()],
    [her.rightLeg, newLeg()],
  ];
  if (hood) on.push([her.hatAnchor, hood]);
  for (const [place, part] of on) place.add(part);
  return {
    shape: hood,
    height: hood ? hoodHeight : null,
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
  const hood = createPenguinHat();
  hood.position.y = KID_HEAD_HEIGHT - 0.12;
  root.add(hood);
  return { root, height: visibleTop(root) };
}
