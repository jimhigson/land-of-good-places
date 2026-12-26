import {
  Box3, Color, DirectionalLight, HemisphereLight, Mesh, MeshToonMaterial, NeutralToneMapping, PerspectiveCamera, SRGBColorSpace, Scene, Vector3, VSMShadowMap, WebGLRenderer, type Object3D, type Texture,
} from 'three';
import { PALETTE } from '../../src/art/style/bridge';
import { ART } from '../../src/art/style/artPalette';
import { isOutlineMesh } from '../../src/art/style/materials';
import { FIELD_REACH, edgeField, faceInk, type Painter } from '../../src/art/style/faceInk';
import { createKid } from '../../src/art/models/kid';
import { createPet } from '../../src/art/models/pets';
import { createRipika } from '../../src/art/models/ripika';
import { ALL_CATALOGUE_ITEMS } from '../../src/world/building/shops/catalogue';
import { INK_BLACK, INK_WIDTH_GLSL, InkPass, type InkLook } from '../../src/core/inkPass';

/** **Faces with lines** (`/face-samples.html`): rows are ways, columns are views. Dev page only. */
const ITEMS: Record<string, () => Object3D> = {
  kid: () => createKid({ seasonalHat: false }).root,
  // The crowd's children wear their face as a patch in front of the head.
  crowd: () => createKid({ seasonalHat: false, facePatch: true, skin: 0xb9805a, iris: 0x4a7ab5 } as never).root,
  kidHappy: () => { const kid = createKid({ seasonalHat: false }); kid.setExpression('happy'); return kid.root; },
  kidOh: () => { const kid = createKid({ seasonalHat: false }); kid.setExpression('surprised'); return kid.root; },
  bunny: () => createPet('bunny').root,
  ripika: () => createRipika().root,
  star: () => ALL_CATALOGUE_ITEMS.find((one) => one.id === 'toy.star')!.model().root,
};
type Way = 'today' | 'F' | 'painted' | 'regions' | 'field';
const WAYS: Record<Way, string> = {
  today: 'Today', F: 'F smoothed, faces as they are', painted: 'F + lines painted into the face', regions: '(a) F finds the face’s shapes', field: '(b) face line at a set screen width',
};
const TINT: InkLook = { colour: 0x2a1030, keep: 0.42 };
const q = new URLSearchParams(location.search);
const TILE = 600;
const TALL = 1748;
const canvas = document.createElement('canvas');
const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.outputColorSpace = SRGBColorSpace;
renderer.toneMapping = NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = VSMShadowMap;
renderer.setSize(TILE, TILE, false);

/** The face shader's own line, at F's width on the screen. */
function lineFace(material: MeshToonMaterial, field: Texture, look: InkLook): void {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { field: { value: field }, faceInk: { value: new Color(look.colour).convertLinearToSRGB() }, faceKeep: { value: look.keep }, faceLens: { value: new Vector3(1 / Math.tan((12 * Math.PI) / 180), TALL / 2, 0) } });
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `uniform sampler2D field; uniform vec3 faceInk, faceLens; uniform float faceKeep;\n${INK_WIDTH_GLSL}\nvoid main() {`)
      .replace('#include <alphatest_fragment>', `float faceCover = 0.0; {
        const float texel = 1.0 / 128.0;
        float d = texture2D(field, vMapUv).r * ${FIELD_REACH.toFixed(1)};
        vec2 down = vec2(texture2D(field, vMapUv + vec2(texel, 0.0)).r - texture2D(field, vMapUv - vec2(texel, 0.0)).r, texture2D(field, vMapUv + vec2(0.0, texel)).r - texture2D(field, vMapUv - vec2(0.0, texel)).r);
        down = length(down) > 1e-4 ? normalize(down) : vec2(0.0, 1.0);
        // Texels a pixel covers across the line, seen from here.
        float step_ = max(length(vec2(dot(dFdx(vMapUv), down), dot(dFdy(vMapUv), down))) * 128.0, 1e-4);
        vec2 wide = inkWidth(vViewPosition.z, faceLens.x, faceLens.y);
        // Never more than a set share of the face, so a small face keeps its eyes: past that the line thins, then fades.
        float half_ = min(wide.x, 2.5 / step_);
        float seen = wide.y * min(half_ / 0.7, 1.0);
        half_ = max(half_, 0.7);
        faceCover = seen * (1.0 - smoothstep(half_ - 0.6, half_ + 0.6, d / step_)) * (1.0 - faceKeep);
        diffuseColor.a = max(diffuseColor.a, faceCover);
      }
      #include <alphatest_fragment>`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, faceInk, faceCover);\n#include <fog_fragment>');
  };
  material.customProgramCacheKey = () => 'faceLine';
}

let bytes = 0;
let paintMs = 0;
function draw(make: () => Object3D, way: Way, yaw: number, pitch: number, far: number, look: InkLook): void {
  faceInk.mode = way === 'painted' || way === 'field' ? way : 'none';
  const scene = new Scene();
  scene.background = new Color(0xa9d18e);
  scene.add(new HemisphereLight(PALETTE.ambientDay, PALETTE.grass, 1.05));
  const key = new DirectionalLight(PALETTE.sunDay, 2.35);
  key.position.set(9, 15, 11);
  const fill = new DirectionalLight(PALETTE.skyDayBottom, 0.55);
  fill.position.set(-11, 6, -7);
  scene.add(key, fill);
  const root = make();
  root.updateMatrixWorld(true);
  const box = new Box3();
  const faces = new Box3();
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    if (isOutlineMesh(node)) { if (way !== 'today') node.visible = false; return; }
    box.expandByObject(node);
    const map = (node.material as MeshToonMaterial).map;
    const face = map?.userData['face'] as { size: number; draw: Painter } | undefined;
    if (!face) return;
    faces.expandByObject(node);
    if (way !== 'regions' && way !== 'field') return;
    const t = performance.now();
    const field = edgeField(face.size, face.draw);
    paintMs = performance.now() - t;
    bytes = (field.image.data as Uint8Array).byteLength;
    if (way === 'regions') map!.userData['field'] = field;
    else lineFace(node.material as MeshToonMaterial, field, look);
  });
  scene.add(root);
  const close = q.has('head') && !faces.isEmpty() ? faces : box;
  const middle = close.getCenter(new Vector3());
  const radius = close.getSize(new Vector3()).length() / 2;
  const [y, p] = [(yaw * Math.PI) / 180, (pitch * Math.PI) / 180];
  const half = (12 * Math.PI) / 180;
  const distance = far ? ((box.max.y - box.min.y) * TILE) / far / 2 / Math.tan(half) : (radius * 0.8) / Math.sin(half);
  const camera = new PerspectiveCamera(24, 1, Math.max(0.02, distance - radius * 3), distance + radius * 3);
  camera.position.set(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)).multiplyScalar(distance).add(middle);
  camera.lookAt(middle);
  if (way === 'today') { renderer.render(scene, camera); return; }
  const pass = new InkPass(scene);
  pass.screenHeight = TALL;
  pass.options.regions = way === 'regions';
  pass.look = look;
  pass.during(camera, () => renderer.render(scene, camera));
  pass.dispose();
}

function sheet(): HTMLCanvasElement {
  const names = (q.get('item') ?? 'kid').split(',');
  const ways = (q.get('ways') ?? 'today,F,painted,regions,field').split(',') as Way[];
  // Each view is yaw:pitch:height in phone pixels (0 is close up).
  const views = (q.get('views') ?? '20:12:0,62:12:0,20:30:110').split(',').map((v) => v.split(':').map(Number) as [number, number, number]);
  const looks = (q.get('looks') ?? 'black').split(',').map((l) => ({ name: l, look: l === 'tint' ? TINT : INK_BLACK }));
  const columns = views.length * names.length;
  const rows = ways.flatMap((way) => (way === 'today' ? [{ way, name: '', look: INK_BLACK }] : looks.map((l) => ({ way, ...l }))));
  const bar = 46;
  const out = document.createElement('canvas');
  out.width = columns * (TILE + 8);
  out.height = rows.length * (TILE + bar);
  const paint = out.getContext('2d')!;
  paint.fillStyle = '#fff';
  paint.fillRect(0, 0, out.width, out.height);
  paint.imageSmoothingEnabled = false;
  rows.forEach(({ way, look, name }, r) => names.forEach((item, n) => views.forEach(([yaw, pitch, far], v) => {
    draw(ITEMS[item]!, way, yaw, pitch, far, look);
    const [x, top] = [(n * views.length + v) * (TILE + 8), r * (TILE + bar)];
    if (n + v === 0) { paint.fillStyle = '#222'; paint.font = '600 30px sans-serif'; paint.fillText(WAYS[way] + (looks.length > 1 && name ? `, ${name === 'tint' ? 'tinted' : 'black'}` : ''), 10, top + 34); }
    const crop = far ? Math.round(far * 1.4) : TILE;
    const o = (TILE - crop) / 2;
    paint.drawImage(canvas, o, o, crop, crop, x, top + bar, TILE, TILE);
    if (far) paint.drawImage(canvas, o, o, crop, crop, x, top + bar, crop, crop);
  })));
  return out;
}
const made = sheet();
document.body.append(made);
Object.assign(window, { __sheet: made, __field: { bytes, paintMs }, __ready: true });
