/** The page half of `check:tower-windows`: the hotel's own windows laid out in a grid, drawn as they are at a time, and what colour each is. */
import { AmbientLight, OrthographicCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { createHotelTower } from '../../src/art/models/hotelAssets';
import { lightsTowerWindows, towerWindowsAt } from '../../src/world/hotel/towerWindows';

/** A pane's square of the picture, dots. */
const DOTS = 8;
const windows = createHotelTower().windows;
const at = windows.geometry.getAttribute('position');
const panes = at.count / 4;
const wide = Math.ceil(Math.sqrt(panes));
if (!new URLSearchParams(location.search).has('plain')) lightsTowerWindows(windows);
/** Whether each pane's four corners are its own: the shader numbers them so. */
const own = Array.from({ length: panes }, (_, i) => [1, 2, 3].every((k) => Math.hypot(at.getX(i * 4) - at.getX(i * 4 + k), at.getY(i * 4) - at.getY(i * 4 + k), at.getZ(i * 4) - at.getZ(i * 4 + k)) < 1.2)).every(Boolean);
for (let i = 0; i < panes; i += 1) {
  const corners = [0, 1, 2, 3].map((k) => new Vector3().fromBufferAttribute(at, i * 4 + k));
  const middle = corners.reduce((sum, one) => sum.add(one), new Vector3()).divideScalar(4);
  // Along the pane: from one of its two lowest corners to the other.
  const [low, other] = [...corners].sort((one, two) => one.y - two.y); // flat-ok: a pane's own corners, in the mesh's own frame
  const along = other!.clone().sub(low!);
  corners.forEach((one, k) => {
    const from = one.clone().sub(middle);
    at.setXYZ(i * 4 + k, (i % wide) + (from.dot(along) > 0 ? 1 : 0), Math.floor(i / wide) + (from.y > 0 ? 1 : 0), 0);
  });
}
windows.geometry.computeBoundingSphere();
windows.geometry.getAttribute('normal').array.fill(0);
for (let i = 0; i < at.count; i += 1) windows.geometry.getAttribute('normal').setZ(i, 1);
windows.material.side = 2;

const size = wide * DOTS;
const renderer = new WebGLRenderer({ canvas: Object.assign(document.createElement('canvas'), { width: size, height: size }), antialias: false });
renderer.setSize(size, size, false);
renderer.setClearColor(0x808080);
const light = new AmbientLight(0xffffff, 1);
const scene = new Scene();
scene.add(windows, light);
const camera = new OrthographicCamera(0, wide, wide, 0, 0.1, 10);
camera.position.z = 5;

/** Each pane's red, green and blue, 0 to 255, with `daylight` on it. */
function look(dayCount: number, timeOfDay: number, nightFactor: number, daylight: number): number[][] {
  towerWindowsAt({ dayCount, timeOfDay, nightFactor });
  light.intensity = daylight;
  renderer.render(scene, camera);
  const out = new Uint8Array(size * size * 4);
  const gl = renderer.getContext();
  gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, out);
  return Array.from({ length: panes }, (_, i) => {
    const dot = ((Math.floor(i / wide) + 0.5) * DOTS * size + ((i % wide) + 0.5) * DOTS) * 4;
    return [out[dot]!, out[dot + 1]!, out[dot + 2]!];
  });
}
Object.assign(window, { towerWindows: { look, own } });
