import { BufferAttribute, Color, Group, Matrix4, Mesh, SRGBColorSpace, type BufferGeometry, type MeshToonMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { modelBytes } from '../../core/modelFile';
import { paintedTexture } from '../../core/paintedTexture';
import { readGlbParts } from '../style/glb';
import { solid, toonMaterial } from '../style/materials';
import { SKULL_RADIUS } from './kid';
import type { KeeperCoat } from './keeper';
import clothesUrl from '../assets/keeperClothes.glb?url';

/**
 * **A penguin hat and a warm coat** (`art/sculta/keeper_clothes.sculta`), for the
 * Penguin House's two keepers. The hat is a hat like any other, on the crown of
 * anybody's head: nobody sells it.
 */
type Part = 'hat' | 'hat_beak' | 'coat' | 'coat_fur' | 'sleeve' | 'sleeve_fur';
let parts: ReturnType<typeof readGlbParts> | null = null;
function shape(name: Part): BufferGeometry {
  parts ??= readGlbParts(modelBytes(clothesUrl));
  const part = parts.get(name);
  if (!part) throw new Error(`keeper clothes: the model has no part named '${name}'. Re-run pnpm run sculpt:penguin-house.`);
  return part.geometry.clone().applyMatrix4(new Matrix4().compose(part.position, part.quaternion, part.scale));
}

const COAT = '#3d4a78';
const BEAK = '#f59a3c';
const SIDE = 256;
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
  if (!whole) throw new Error('keeper clothes: the hat and its beak would not merge');
  return whole;
}

let hatLook: { readonly geometry: BufferGeometry; readonly material: MeshToonMaterial } | null = null;
function hatPicture(): MeshToonMaterial {
  const texture = paintedTexture(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIDE;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    ctx.fillStyle = COAT;
    ctx.fillRect(0, 0, SIDE, SIDE);
    const oval = (x: number, y: number, rx: number, ry: number, colour: string, turn = 0): void => {
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
      ctx.fill();
    };
    for (const s of [-1, 1]) oval(128 + s * 32, 128, 42, 48, '#fffdf7', s * -0.18);
    oval(128, 172, 62, 34, '#fffdf7');
    for (const s of [-1, 1]) {
      oval(128 + s * 52, 160, 15, 10, '#ffb7a0');
      oval(128 + s * 34, 124, 12, 16, '#1d2136');
      oval(128 + s * 34 + 4, 117, 4.5, 5.5, '#ffffff');
    }
    ctx.fillStyle = BEAK;
    ctx.fillRect(SIDE - 18, SIDE - 18, 18, 18);
    return canvas;
  });
  texture.colorSpace = SRGBColorSpace;
  return toonMaterial(0xffffff, { map: texture });
}

/** Where its band sits from a hat's place on the crown, metres of the child's. */
const BAND_Y = -0.1;

/** A penguin hat, as `KeeperOptions.hat` and a child's `hatAnchor` take one. */
export function createPenguinHat(): Group {
  hatLook ??= { geometry: painted(), material: hatPicture() };
  const root = new Group();
  root.name = 'penguinHat';
  const mesh = solid(new Mesh(hatLook.geometry, hatLook.material));
  mesh.scale.setScalar(2 * SKULL_RADIUS);
  mesh.position.y = BAND_Y;
  root.add(mesh);
  return root;
}

/** A thick coat of this colour, with cream fur. */
export function warmCoat(colour: number): KeeperCoat {
  const pair = (cloth: Part, fur: Part): Group => {
    const both = new Group();
    both.add(new Mesh(shape(cloth), toonMaterial(colour)), new Mesh(shape(fur), toonMaterial(0xfff3df)));
    return both;
  };
  return { key: new Color(colour).getHexString(), body: () => pair('coat', 'coat_fur'), sleeve: () => pair('sleeve', 'sleeve_fur') };
}
