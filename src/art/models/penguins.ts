import { Group, Mesh, type BufferGeometry, type CanvasTexture, BufferAttribute, Color, Matrix4, SRGBColorSpace, type MeshToonMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { modelBytes } from '../../core/modelFile';
import { paintedTexture } from '../../core/paintedTexture';
import { readGlbParts } from '../style/glb';
import { toonMaterial } from '../style/materials';
import penguinsUrl from '../assets/penguins.glb?url';

/**
 * **The penguins** (`art/sculta/penguins.sculta`): one model a metre tall, and
 * the six who are made of it. Each has a skin of its own, painted: the head's
 * and the body's front halves in one picture, laid flat on from in front, and
 * the dark of their backs at its edge.
 */
export type PenguinId = 'pip' | 'waddles' | 'zoom' | 'dot' | 'captain' | 'bubbles';

export interface PenguinLook {
  readonly id: PenguinId;
  readonly name: string;
  /** How tall, metres; and how much wider than the model. */
  readonly tall: number;
  readonly wide: number;
  readonly coat: string;
  readonly front: string;
  readonly cheeks: string;
  readonly beak: number;
  readonly feet: number;
  readonly top: 'fluff' | 'crest' | null;
  readonly brows: string | null;
}

export const PENGUINS: readonly PenguinLook[] = [
  { id: 'pip', name: 'Pip', tall: 0.66, wide: 1.06, coat: '#9fb0c6', front: '#f4f7fb', cheeks: '#f6c3cf', beak: 0x5b6379, feet: 0x6d7690, top: 'fluff', brows: null },
  { id: 'waddles', name: 'Waddles', tall: 1.05, wide: 1.24, coat: '#4d6096', front: '#fffaf0', cheeks: '#ffc27a', beak: 0xf59a3c, feet: 0xf59a3c, top: null, brows: null },
  { id: 'zoom', name: 'Zoom', tall: 0.95, wide: 0.88, coat: '#7461b0', front: '#ffffff', cheeks: '#f3b5de', beak: 0xf0703e, feet: 0xf0703e, top: 'crest', brows: null },
  { id: 'dot', name: 'Dot', tall: 0.74, wide: 1.02, coat: '#7d8fc9', front: '#fffdfa', cheeks: '#ff9db4', beak: 0xf7ae5c, feet: 0xf7ae5c, top: null, brows: null },
  { id: 'captain', name: 'Captain', tall: 1.26, wide: 0.96, coat: '#353f66', front: '#ffffff', cheeks: '#ffd45e', beak: 0xe88b2e, feet: 0x474f6b, top: null, brows: '#ffcf45' },
  { id: 'bubbles', name: 'Bubbles', tall: 0.88, wide: 1.14, coat: '#3a8fc4', front: '#f3fcff', cheeks: '#8fe0ea', beak: 0xffb23f, feet: 0xffb23f, top: 'fluff', brows: null },
];

/** The faces a penguin makes, in the order of its head's skins. */
export const PENGUIN_FACES = ['awake', 'shut', 'glad'] as const;
export type PenguinFace = (typeof PENGUIN_FACES)[number];

/** Where its parts turn, on the model a metre tall. */
export const NECK_Y = 0.66;
/** How tall it stands in all, its feathers too, for one of `tall`. */
export const penguinHeight = ({ tall, top }: PenguinLook): number => tall * (NECK_Y + (top === 'fluff' ? 0.57 : top === 'crest' ? 0.5 : 0.4));
/** The top of the head, on the model a metre tall. */
const CROWN = NECK_Y + 0.4;
const SHOULDER = { x: 0.215, y: 0.57 } as const;
const HIP = { x: 0.12, z: 0.1 } as const;
/** How far round it is, and so how high it lies on its belly. */
export const PENGUIN_GIRTH = 0.3;

type PartName = 'body' | 'head' | 'beak_top' | 'beak_low' | 'flipper_l' | 'flipper_r' | 'foot' | 'tail' | 'fluff' | 'crest' | 'fish' | 'fish_eyes' | 'bucket' | 'handle';
let shapes: Map<string, BufferGeometry> | null = null;

function shape(name: PartName): BufferGeometry {
  if (!shapes) {
    shapes = new Map();
    for (const [key, part] of readGlbParts(modelBytes(penguinsUrl))) shapes.set(key, part.geometry.clone().applyMatrix4(new Matrix4().compose(part.position, part.quaternion, part.scale)));
  }
  const found = shapes.get(name);
  if (!found) throw new Error(`penguins: the model has no part named '${name}'. Re-run pnpm run sculpt:penguin-house.`);
  return found;
}

/** Half the picture's width, metres, and where its middle is, for each painted part. */
const FRONT = { head: { half: 0.29, y: 0.155, left: 0 }, body: { half: 0.39, y: 0.39, left: 0.5 } } as const;

/** Its front laid flat on its half of the picture; its back all one colour, off the picture's dark corner. */
function painted(name: 'head' | 'body'): BufferGeometry {
  const whole = shape(name).toNonIndexed();
  const at = whole.getAttribute('position');
  const uv = new Float32Array(at.count * 2);
  const { half, y, left } = FRONT[name];
  for (let k = 0; k < at.count; k += 3) {
    const front = at.getZ(k) + at.getZ(k + 1) + at.getZ(k + 2) > 0;
    for (let i = k; i < k + 3; i += 1) {
      uv[i * 2] = left + (front ? (at.getX(i) / half + 1) / 4 : 0.004);
      uv[i * 2 + 1] = front ? (at.getY(i) - y) / half / 2 + 0.5 : 0.996;
    }
  }
  whole.setAttribute('uv', new BufferAttribute(uv, 2));
  return whole;
}

const SIDE = 256;

function skin(look: PenguinLook, face: PenguinFace): CanvasTexture {
  const texture = paintedTexture(() => {
    const canvas = document.createElement('canvas');
    canvas.width = SIDE * 2;
    canvas.height = SIDE;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    ctx.fillStyle = look.coat;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const oval = (x: number, y: number, rx: number, ry: number, colour: string, turn = 0): void => {
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
      ctx.fill();
    };
    // The face: two round patches and a chin, one white shape between them.
    const [cx, eye] = [128, 118];
    for (const s of [-1, 1]) oval(cx + s * 38, eye + 6, 50, 56, look.front, s * -0.18);
    oval(cx, eye + 62, 72, 48, look.front);
    for (const s of [-1, 1]) {
      oval(cx + s * 64, eye + 44, 19, 13, look.cheeks);
      if (look.brows) oval(cx + s * 46, eye - 46, 27, 8, look.brows, s * -0.42);
      const ex = cx + s * 40;
      if (face === 'awake') {
        oval(ex, eye, 15, 20, '#1d2136');
        oval(ex + 5, eye - 8, 5.5, 6.5, '#ffffff');
        oval(ex - 5, eye + 8, 3, 3.5, '#ffffff');
        continue;
      }
      ctx.strokeStyle = '#1d2136';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (face === 'glad') ctx.arc(ex, eye + 9, 16, Math.PI * 1.12, Math.PI * 1.88);
      else ctx.arc(ex, eye - 7, 15, Math.PI * 0.14, Math.PI * 0.86);
      ctx.stroke();
    }
    // The white front, down to its feet.
    oval(SIDE + 128, 152, 76, 94, look.front);
    if (look.brows) oval(SIDE + 128, 66, 46, 22, look.cheeks);
    return canvas;
  });
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** Every material a penguin's part may have: its skins on the head and the body, a plain white to be tinted on the rest. */
export function penguinMaterials(): (source: Mesh) => readonly MeshToonMaterial[] {
  const skins = PENGUINS.map((look) => PENGUIN_FACES.map((face) => toonMaterial(0xffffff, { map: skin(look, face) })));
  const plain = [toonMaterial(0xffffff)];
  return ({ name }) => (name === 'penguin.head' ? skins.flat() : name === 'penguin.body' ? skins.map((faces) => faces[0]!) : plain);
}

/** The parts by the names a pose finds them by. */
export type PenguinNode = 'tilt' | 'head' | 'beak' | 'flipperLeft' | 'flipperRight' | 'footLeft' | 'footRight' | 'tail';
export const penguinNode = (name: PenguinNode): string => `penguin.${name}.turns`;

/** One penguin as a hierarchy for `InstancedCrowd`: feet on the origin, facing +Z, a metre tall, wearing every top there is. */
export function penguinPrototype(): Group {
  const root = new Group();
  const turning = (name: PenguinNode, parent: Group, x = 0, y = 0, z = 0): Group => {
    const node = new Group();
    node.name = penguinNode(name);
    node.position.set(x, y, z);
    parent.add(node);
    return node;
  };
  const material = toonMaterial(0xffffff);
  const add = (name: string, geometry: BufferGeometry, parent: Group, x = 0, y = 0, z = 0): void => {
    const mesh = new Mesh(geometry, material);
    mesh.name = `penguin.${name}`;
    mesh.position.set(x, y, z);
    parent.add(mesh);
  };
  const tilt = turning('tilt', root);
  add('body', painted('body'), tilt);
  const head = turning('head', tilt, 0, NECK_Y, 0);
  add('head', painted('head'), head);
  add('beak_top', shape('beak_top'), head, 0, 0.115, 0.235);
  add('beak_low', shape('beak_low'), turning('beak', head, 0, 0.115, 0.23));
  add('fluff', shape('fluff'), head, 0, 0.385, 0);
  add('crest', shape('crest'), head, 0, 0.375, -0.02);
  add('flipper', shape('flipper_l'), turning('flipperLeft', tilt, SHOULDER.x, SHOULDER.y, 0));
  add('flipper', shape('flipper_r'), turning('flipperRight', tilt, -SHOULDER.x, SHOULDER.y, 0));
  add('foot', shape('foot'), turning('footLeft', tilt, HIP.x, 0, HIP.z));
  add('foot', shape('foot'), turning('footRight', tilt, -HIP.x, 0, HIP.z));
  add('tail', shape('tail'), turning('tail', tilt, 0, 0.14, -0.25));
  return root;
}

/** The fish, painted on its corners: orange, pale below, with dark eyes. */
export function fishShape(): BufferGeometry {
  const painted = (name: PartName, colour: (up: number) => Color): BufferGeometry => {
    const flat = shape(name).toNonIndexed();
    const normal = flat.getAttribute('normal');
    const colours = new Float32Array(normal.count * 3);
    // A face is one colour: its corners' together.
    for (let k = 0; k < normal.count; k += 3) {
      const paint = colour((normal.getY(k) + normal.getY(k + 1) + normal.getY(k + 2)) / 3);
      for (let i = k; i < k + 3; i += 1) paint.toArray(colours, i * 3);
    }
    flat.setAttribute('color', new BufferAttribute(colours, 3));
    for (const key of Object.keys(flat.attributes)) if (!['position', 'normal', 'color'].includes(key)) flat.deleteAttribute(key);
    return flat;
  };
  const [back, belly, eye] = [new Color(0xff8f4f), new Color(0xffe3b0), new Color(0x1d2136)];
  const whole = mergeGeometries([painted('fish', (up) => (up < -0.35 ? belly : back)), painted('fish_eyes', () => eye)]);
  if (!whole) throw new Error('penguins: the fish and its eyes would not merge');
  return whole;
}
export const bucketShapes = (): { readonly bucket: BufferGeometry; readonly handle: BufferGeometry } => ({ bucket: shape('bucket'), handle: shape('handle') });

/** One penguin's head by itself, for its picture. */
export function penguinHead(look: PenguinLook): Group {
  const root = new Group();
  const plain = (name: PartName, colour: number | string, y: number, z: number): void => {
    const mesh = new Mesh(shape(name), toonMaterial(new Color(colour).getHex()));
    mesh.position.set(0, y, z);
    root.add(mesh);
  };
  root.add(new Mesh(painted('head'), toonMaterial(0xffffff, { map: skin(look, 'awake') })));
  plain('beak_top', look.beak, 0.115, 0.235);
  if (look.top) plain(look.top, look.coat, look.top === 'fluff' ? 0.385 : 0.375, look.top === 'fluff' ? 0 : -0.02);
  return root;
}

/** The one on the roof of the Penguin House: nobody's name, a yellow brow, and a flipper up to say hello. */
const ROOF: PenguinLook = { id: 'captain', name: '', tall: 1, wide: 1.1, coat: '#3f4f8c', front: '#fffdf6', cheeks: '#ffb3c4', beak: 0xf59a3c, feet: 0xf59a3c, top: 'crest', brows: null };

/** A penguin that keeps still, so high, its feet on the origin, facing +Z: one mesh with its skin on, and one for the rest of it. */
export function stillPenguin(high: number): Group {
  const add = (geometry: BufferGeometry, x: number, y: number, z: number, turn = 0): BufferGeometry => geometry.applyMatrix4(new Matrix4().makeRotationZ(turn).setPosition(x, y, z)); // flat-ok: the model's own frame
  const coloured = (name: PartName, colour: number | string, x: number, y: number, z: number, turn = 0): BufferGeometry => {
    const whole = shape(name).index ? shape(name).toNonIndexed() : shape(name).clone();
    for (const key of Object.keys(whole.attributes)) if (key !== 'position' && key !== 'normal') whole.deleteAttribute(key);
    const [paint, all] = [new Color(colour), new Float32Array(whole.getAttribute('position').count * 3)];
    for (let i = 0; i < all.length; i += 3) paint.toArray(all, i);
    whole.setAttribute('color', new BufferAttribute(all, 3));
    return add(whole, x, y, z, turn);
  };
  const root = new Group();
  const put = (name: string, pieces: BufferGeometry[], material: MeshToonMaterial): void => {
    const whole = mergeGeometries(pieces);
    if (!whole) throw new Error('penguins: the one on the roof would not merge');
    const size = high / CROWN;
    const mesh = new Mesh(whole.scale(size * ROOF.wide, size, size * ROOF.wide), material);
    mesh.name = `roof-penguin-${name}`;
    mesh.castShadow = true;
    root.add(mesh);
  };
  put('skin', [add(painted('body'), 0, 0, 0), add(painted('head'), 0, NECK_Y, 0)], toonMaterial(0xffffff, { map: skin(ROOF, 'awake') }));
  put('rest', [
    coloured('beak_top', ROOF.beak, 0, NECK_Y + 0.115, 0.235),
    coloured('beak_low', ROOF.beak, 0, NECK_Y + 0.115, 0.23),
    coloured('crest', ROOF.coat, 0, NECK_Y + 0.375, -0.02),
    coloured('flipper_l', ROOF.coat, SHOULDER.x, SHOULDER.y, 0, 2.35),
    coloured('flipper_r', ROOF.coat, -SHOULDER.x, SHOULDER.y, 0, -0.3),
    coloured('foot', ROOF.feet, HIP.x, 0, HIP.z),
    coloured('foot', ROOF.feet, -HIP.x, 0, HIP.z),
    coloured('tail', ROOF.coat, 0, 0.14, -0.25),
  ], toonMaterial(0xffffff, { vertexColors: true }));
  return root;
}
