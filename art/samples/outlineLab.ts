import {
  Box3, Color, DepthTexture, DirectionalLight, DoubleSide, FrontSide, HemisphereLight, Mesh, MeshBasicMaterial, MeshNormalMaterial,
  NearestFilter, NeutralToneMapping, NoToneMapping, Object3D, OrthographicCamera, PerspectiveCamera, PlaneGeometry, SRGBColorSpace, Scene, ShaderMaterial, Vector2, Vector3,
  VSMShadowMap, WebGLRenderTarget, WebGLRenderer, type Material,
} from 'three';
import { PALETTE } from '../../src/art/style/bridge';
import { addOutlineOf, addSmoothOutline, inkTint, isOutlineMesh } from '../../src/art/style/materials';
import { InkMaterial, inkScale, inkShape, joinLines } from '../../src/art/style/inkLine';
import { createKid } from '../../src/art/models/kid';
import { createPet } from '../../src/art/models/pets';
import { createHat } from '../../src/art/models/hats';
import { createCandyFloss, createIceCream, createStarToy, createStickerSheet } from '../../src/art/models/shopItems';
import { createWoodWall, createLollipopTree } from '../../src/art/models/props';
import { createHotelBed, createBreakfastChair, createBreakfastTable, createReceptionDesk, createGameBoy } from '../../src/art/models/hotelAssets';
import { loadHotelInsideKit } from '../../src/art/models/hotelInsideKit';
import { createStallProp } from '../../src/minigames/stallProp';
import { createFerrisKioskProp } from '../../src/minigames/ferrisWheel/kioskProp';
import { createCart } from '../../src/world/railRace/cart';
import { createKeychain } from '../../src/art/models/keychains';
import { createJetpack } from '../../src/art/models/jetpack';
import { createCastleThrone, createCastleFeastTable, createCastleChest } from '../../src/art/models/castleAssets';
import { createLibraryArmchair } from '../../src/art/models/libraryRoomAssets';
import { createRipika } from '../../src/art/models/ripika';
import { createWheelchair } from '../../src/art/models/wheelchair';
import { createSnakeBalloon } from '../../src/art/models/snakeToys';
import { createCar } from '../../src/minigames/dodgems/car';
import { SHOP_ITEMS, modelReady } from '../../src/world/building/shops/catalogue';
import { STALLS } from '../../src/minigames/stalls';

const any = (x: unknown): any => x;
const item = (id: string) => (): Object3D => any(SHOP_ITEMS.find((i) => i.id === id)!).model().root;
const ITEMS: Record<string, () => Object3D> = {
  kid: () => createKid({ seasonalHat: false }).root,
  bunny: () => createPet('bunny').root,
  kitten: () => createPet('kitten').root,
  ripika: () => createRipika().root,
  crown: () => any(createHat)('crown').root,
  floss: () => any(createCandyFloss)('pink').root,
  icecream: () => createIceCream([0xf6a5c0, 0xfff1c9]).root,
  star: () => createStarToy(0xffd257).root,
  sticker: () => createStickerSheet(0xfdf3e4, 0xf27fa8).root,
  tree: () => createLollipopTree().root,
  wall: () => createWoodWall().root,
  bed: () => createHotelBed().root,
  chair: () => createBreakfastChair().root,
  table: () => createBreakfastTable().root,
  desk: () => createReceptionDesk().root,
  gameboy: () => createGameBoy().root,
  stall: () => createStallProp(any({ id: 'x', name: 'Stall', accent: 0xf27fa8, stripe: 0xffffff, icon: 'star' })).root,
  kiosk: () => createFerrisKioskProp().root,
  cart: () => createCart(0x7cc6f2).root,
  jetpack: () => createJetpack().root,
  throne: () => createCastleThrone().root,
  feast: () => createCastleFeastTable().root,
  chest: () => createCastleChest().root,
  armchair: () => createLibraryArmchair(0x7fb58a).root,
  wheelchair: () => createWheelchair().root,
  dodgem: () => any(createCar)({ body: 0xf27fa8, driver: 'bunny' }).root,
};
void createKeychain; void createSnakeBalloon; void modelReady; void STALLS;

const q = new URLSearchParams(location.search);
const names = (q.get('items') ?? Object.keys(ITEMS).join(',')).split(',');
const techs = (q.get('techs') ?? 'now,weld,screen,crease,full,join,post').split(',');
const SIZE = Number(q.get('size') ?? 460);
const far = Number(q.get('far') ?? 0); // px tall at play distance; 0 = close-up
const yaw = (Number(q.get('yaw') ?? 32) * Math.PI) / 180;
const pitch = (Number(q.get('pitch') ?? 24) * Math.PI) / 180;

inkScale.value = far ? 1748 / SIZE : Number(q.get('ink') ?? 2);
const canvas = document.createElement('canvas');
const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.outputColorSpace = SRGBColorSpace;
renderer.toneMapping = NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = VSMShadowMap;
renderer.setSize(SIZE, SIZE, false);

function lit(): Scene {
  const scene = new Scene();
  scene.background = new Color(0xa9d18e);
  scene.add(new HemisphereLight(PALETTE.ambientDay, PALETTE.grass, 1.05));
  const key = new DirectionalLight(PALETTE.sunDay, 2.35);
  key.position.set(9, 15, 11);
  scene.add(key);
  const fill = new DirectionalLight(PALETTE.skyDayBottom, 0.55);
  fill.position.set(-11, 6, -7);
  scene.add(fill);
  return scene;
}

/** Thickness an existing hull was built with: its first vertex off its part's. */
function widthOf(part: Mesh, hull: Mesh): number {
  const a = new Vector3().fromBufferAttribute(any(part.geometry.attributes.position), 0);
  const b = new Vector3().fromBufferAttribute(any(hull.geometry.attributes.position), 0);
  const d = a.distanceTo(b);
  return d > 0 && d < 0.08 ? d : 0.016;
}

const stats: Record<string, unknown> = {};
function restyle(root: Object3D, tech: string): void {
  const pairs: [Mesh, Mesh][] = [];
  let parts = 0;
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    if (isOutlineMesh(o)) { if (o.parent instanceof Mesh) pairs.push([o.parent, o]); }
    else if (![o.material].flat().some((m: Material) => m.transparent)) parts += 1;
  });
  if (tech === 'full' || tech === 'join') {
    root.updateMatrixWorld(true);
    const all: Mesh[] = [];
    let widest = 0.012;
    for (const [part, hull] of pairs) { widest = Math.max(widest, widthOf(part, hull)); hull.visible = false; }
    root.traverse((o) => { if (o instanceof Mesh && o.visible && !isOutlineMesh(o) && ![o.material].flat().some((m: Material) => m.transparent || m.type !== 'MeshToonMaterial')) all.push(o); });
    const t0 = performance.now();
    let segments = 0;
    all.forEach((part, i) => {
      const joins = tech === 'join' ? all.slice(i + 1).flatMap((other) => joinLines(part, other, part)) : [];
      segments += joins.length;
      const own = pairs.find(([p]) => p === part);
      const scale = Math.cbrt(Math.abs(part.matrixWorld.determinant()));
      const shape = inkShape(part.geometry, own ? widthOf(...own) : widest / scale, { creases: true, joins });
      if (!shape) return;
      const colour = own ? any(own[1].material).color.getHex() : inkTint(any([part.material].flat()[0]).color.getHex());
      const mesh = new Mesh(shape, new InkMaterial(colour));
      part.add(mesh);
    });
    stats[`${root.name}:${tech}`] = { parts, outlined: all.length, segments, ms: performance.now() - t0 };
    return;
  }
  for (const [part, hull] of pairs) {
    if (tech === 'now') continue;
    if (tech === 'post' || tech === 'none') { hull.visible = false; continue; }
    const colour = any(hull.material).color.getHex();
    const width = widthOf(part, hull);
    if (tech === 'weld') { const s = addSmoothOutline(part, width, colour); s.visible = true; hull.visible = false; continue; }
    const shape = inkShape(hull.geometry.index?.count === part.geometry.index?.count ? part.geometry : part.geometry, width, { creases: tech !== 'screen' });
    if (!shape) continue;
    hull.geometry = shape;
    hull.material = new InkMaterial(colour);
  }
  stats[`${root.name}:${tech}`] = { parts, outlined: pairs.length };
}
void addOutlineOf;

const target = new WebGLRenderTarget(SIZE, SIZE, { minFilter: NearestFilter, magFilter: NearestFilter });
target.depthTexture = new DepthTexture(SIZE, SIZE);
const idTarget = new WebGLRenderTarget(SIZE, SIZE, { minFilter: NearestFilter, magFilter: NearestFilter });
const postMaterial = new ShaderMaterial({
  transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
  uniforms: { n: { value: target.texture }, d: { value: target.depthTexture }, id: { value: idTarget.texture }, px: { value: new Vector2(1 / SIZE, 1 / SIZE) }, nf: { value: new Vector2() } },
  vertexShader: 'varying vec2 at; void main(){ at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `varying vec2 at; uniform sampler2D n, d, id; uniform vec2 px, nf;
  float z(vec2 p){ float v = texture2D(d, p).x; return nf.x * nf.y / (nf.y - v * (nf.y - nf.x)); }
  void main(){ float edge = 0.0; float r = 1.3;
    vec3 n0 = texture2D(n, at).xyz; float z0 = z(at);  vec3 i0 = texture2D(id, at).xyz;
    for (int i = 0; i < 4; i++) { vec2 o = (i == 0 ? vec2(1,0) : i == 1 ? vec2(0,1) : i == 2 ? vec2(-1,0) : vec2(0,-1)) * px * r;
      float dn = distance(n0, texture2D(n, at + o).xyz);
      edge = max(edge, smoothstep(0.35, 0.5, dn));
      edge = max(edge, smoothstep(0.02, 0.03, abs(z(at + o) - z0) / z0));
      edge = max(edge, step(0.02, distance(i0, texture2D(id, at + o).xyz))); }
    gl_FragColor = vec4(0.17, 0.09, 0.2, edge * 0.85); }`,
});
const quad = new Mesh(new PlaneGeometry(2, 2), postMaterial);
const quadScene = new Scene(); quadScene.add(quad);
const quadCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

function post(scene: Scene, camera: PerspectiveCamera, root: Object3D): void {
  const kept: [Mesh, Material | Material[], boolean][] = [];
  let count = 0;
  const swap = (make: (m: Mesh) => Material): void => root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    kept.push([o, o.material, o.visible]);
    const list = [o.material].flat() as Material[];
    if (list.some((m) => m.transparent) || isOutlineMesh(o)) o.visible = false; // eslint-disable-line
    else o.material = make(o);
  });
  const back = scene.background; scene.background = null;
  const restore = (): void => { for (const [m, was, seen] of kept.splice(0)) { m.material = was; m.visible = seen; } };
  renderer.toneMapping = NoToneMapping;
  swap((m) => new MeshNormalMaterial({ side: any(m.material).side ?? FrontSide }));
  renderer.setRenderTarget(target); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, camera); restore();
  swap(() => { count += 1; return new MeshBasicMaterial({ color: new Color((count * 37 % 255) / 255, (count * 91 % 255) / 255, 0.5), side: DoubleSide }); });
  renderer.setRenderTarget(idTarget); renderer.clear(); renderer.render(scene, camera); restore();
  renderer.setRenderTarget(null); renderer.toneMapping = NeutralToneMapping;
  scene.background = back;
  any(postMaterial.uniforms.nf).value.set(camera.near, camera.far);
  renderer.autoClear = false; renderer.render(quadScene, quadCamera); renderer.autoClear = true;
}

function cell(name: string, tech: string): void {
  const scene = lit();
  const root = ITEMS[name]!();
  restyle(root, tech);
  scene.add(root);
  root.updateMatrixWorld(true);
  const box = new Box3();
  root.traverse((o) => { if (o instanceof Mesh && !isOutlineMesh(o) && o.visible) box.expandByObject(o, false); });
  const middle = box.getCenter(new Vector3());
  const radius = box.getSize(new Vector3()).length() / 2;
  const fov = 24;
  const camera = new PerspectiveCamera(fov, 1, 0.05, 200);
  const fit = far ? (radius * SIZE) / (far * 0.5) : radius * 1.05;
  const distance = fit / Math.sin((fov * Math.PI) / 360);
  camera.near = Math.max(0.05, distance - radius * 2); camera.far = distance + radius * 2; camera.updateProjectionMatrix();
  camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(distance).add(middle);
  camera.lookAt(middle);
  renderer.render(scene, camera);
  if (tech === 'post') post(scene, camera, root);
}

const LABELS: Record<string, string> = {
  now: 'Now', weld: 'A: joined-up shell', screen: 'B: A + steady width on screen', crease: 'C: B + sharp inside edges', full: 'D: C on every part', join: 'E: D + where parts meet', post: 'F: whole-screen pass',
};
function main(): void {
  loadHotelInsideKit();
  const crop = far ? Math.round(far * 0.62) : SIZE;
  const scale = far ? Math.max(1, Math.floor(SIZE / crop)) : 1;
  const W = crop * scale;
  const top = 34;
  const sheet = document.createElement('canvas');
  sheet.width = techs.length * W; sheet.height = top + names.length * W;
  const pen = sheet.getContext('2d')!;
  pen.fillStyle = '#fff'; pen.fillRect(0, 0, sheet.width, sheet.height);
  pen.fillStyle = '#222'; pen.font = `600 ${Math.min(22, W / 16)}px sans-serif`;
  techs.forEach((t, x) => pen.fillText(LABELS[t] ?? t, x * W + 8, 24));
  pen.imageSmoothingEnabled = false;
  names.forEach((name, y) => techs.forEach((tech, x) => {
    try {
      cell(name, tech);
      const o = (SIZE - crop) / 2;
      pen.drawImage(canvas, o, o, crop, crop, x * W, top + y * W, W, W);
    } catch (e) { console.error(name, tech, (e as Error).stack); }
  }));
  document.body.append(sheet);
  any(window).__sheet = sheet; any(window).__stats = stats; any(window).__ready = true;
}
void item;
void Promise.all([
  import('../../src/minigames/ferrisWheel/kioskModel').then((m) => any(m)), import('../../src/world/interiors').then((m) => ({ a: m.CASTLE_INTERIOR, b: m.LIBRARY_ROOM, c: m.HOTEL_INTERIOR })),
  import('../../src/art/models/ferrisKiosk').then((m) => any(m)),
]).then(async (mods) => { for (const m of mods) for (const v of Object.values(m)) if (typeof any(v)?.load === 'function') await any(v).load(); }).then(() => setTimeout(main, Number(q.get('wait') ?? 1500)));
