/** The page half of `check:snow-stays`: a thing with snow on it, drawn as it turns by a camera that turns with it. */
import { AmbientLight, BufferAttribute, Color, Euler, Group, InstancedMesh, Matrix4, type Object3D, OrthographicCamera, Quaternion, Scene, SphereGeometry, Vector3, WebGLRenderer } from 'three';
import { createRipikaStatue } from '../../src/art/models/ripikaStatue';
import { holdSnow, toonMaterial } from '../../src/art/style/materials';
import { laySnowOnTops, snowSettlesOnTopsOf } from '../../src/world/snowOnTops';
import { createLocomotive } from '../../src/world/train/trainModel';

const SIZE = 512;
const renderer = new WebGLRenderer({ canvas: Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE }), antialias: false });
renderer.setSize(SIZE, SIZE, false);
renderer.setClearColor(new Color(0x808080));

/** The big wheel's cars are drawn many at once: a ball, painted as they are, moved by its own number in the row. */
function oneOfMany(): { root: Object3D; pose: (by: Matrix4) => void } {
  const ball = new SphereGeometry(2, 40, 30);
  ball.setAttribute('color', new BufferAttribute(new Float32Array(ball.getAttribute('position').count * 4).fill(1), 4));
  const paint = toonMaterial(0x4060ff, { vertexColors: true, glow: 0 });
  holdSnow(paint, 0.8, true);
  const many = new InstancedMesh(ball, paint, 1);
  many.frustumCulled = false;
  return { root: many, pose: (by) => { many.setMatrixAt(0, by); many.instanceMatrix.needsUpdate = true; } };
}

function whole(thing: Object3D): { root: Object3D; pose: (by: Matrix4) => void } {
  const root = new Group();
  root.add(thing);
  snowSettlesOnTopsOf(root, new Set());
  return { root, pose: (by) => by.decompose(root.position, root.quaternion, root.scale) };
}

const things = {
  'the statue': { ...whole(createRipikaStatue().root), wide: 24, high: 11, poses: [[0, 0, 0], [0.7, 0, 0], [2.6, 0, 0], [4.4, 0, 0]] },
  'the engine': { ...whole(createLocomotive().root), wide: 5, high: 1.2, poses: [[0, 0, 0], [1.3, 0.25, 0], [2.9, 0.9, 0.3]] },
  "a wheel's car": { ...oneOfMany(), wide: 5, high: 0, poses: [[0, 0, 0], [0, 0.1, 0], [0, 0.8, 0.2]] },
} as const;

export interface Stays { readonly snowy: number; readonly differ: number }

const PLACES = [new Vector3(), new Vector3(13.3, 2, -7.1), new Vector3(-21, 5, 9.7), new Vector3(4.2, 0, 30.1)];

/** For each pose after the first: how many pixels are white in the first, and in how many the two are not alike. */
function stays(name: keyof typeof things, lying: number): Stays[] {
  const { root, pose, wide, high, poses } = things[name];
  const scene = new Scene();
  scene.add(root, new AmbientLight(0xffffff, 2));
  const camera = new OrthographicCamera(-wide / 2, wide / 2, wide / 2, -wide / 2, 0.1, 200);
  camera.matrixAutoUpdate = false;
  // flat-ok: a scene of its own, with one thing in it and no ground
  const from = new Matrix4().lookAt(new Vector3(30, 34, 30), new Vector3(), new Vector3(0, 1, 0)).setPosition(30, 34 + high, 30);
  const draw = (snow: number, by: Matrix4): Uint8Array => {
    laySnowOnTops(snow);
    pose(by);
    camera.matrix.multiplyMatrices(by, from);
    camera.updateMatrixWorld(true);
    renderer.render(scene, camera);
    const out = new Uint8Array(SIZE * SIZE * 4);
    const gl = renderer.getContext();
    gl.readPixels(0, 0, SIZE, SIZE, gl.RGBA, gl.UNSIGNED_BYTE, out);
    return out;
  };
  const whites = poses.map(([yaw, pitch, roll], i) => {
    // The statue turns where it stands; the rest go about.
    const by = new Matrix4().compose(name === 'the statue' ? PLACES[0]! : PLACES[i]!, new Quaternion().setFromEuler(new Euler(pitch, yaw, roll, 'YXZ')), new Vector3(1, 1, 1));
    const dry = draw(0, by);
    const snowy = draw(lying, by);
    return Array.from({ length: SIZE * SIZE }, (_, at) => Math.max(...[0, 1, 2].map((c) => Math.abs(dry[at * 4 + c]! - snowy[at * 4 + c]!))) > 12);
  });
  const first = whites[0]!;
  return whites.slice(1).map((white) => ({ snowy: first.filter(Boolean).length, differ: white.filter((one, at) => one !== first[at]).length }));
}
Object.assign(window, { snowStays: { stays, names: Object.keys(things) } });
