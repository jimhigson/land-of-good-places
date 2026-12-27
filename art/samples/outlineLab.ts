import {
  Box3, Color, DirectionalLight, HemisphereLight, Mesh, NeutralToneMapping, PerspectiveCamera, SRGBColorSpace, Scene, Vector3, VSMShadowMap, WebGLRenderer, type Object3D,
} from 'three';
import { PALETTE } from '../../src/art/style/bridge';
import { isOutlineMesh } from '../../src/art/style/materials';
import { createKid } from '../../src/art/models/kid';
import { createPet } from '../../src/art/models/pets';
import { createHat } from '../../src/art/models/hats';
import { createCandyFloss, createIceCream } from '../../src/art/models/shopItems';
import { loadHotelInsideKit } from '../../src/art/models/hotelInsideKit';
import { createBreakfastChair, createGameBoy, createHotelBed, createReceptionDesk } from '../../src/art/models/hotelAssets';
import { createTicketBooth } from '../../src/art/models/ticketBooth';
import { TICKET_BOOTHS } from '../../src/world/ticketBooth/booths';
import { createCart } from '../../src/world/railRace/cart';
import { createCastleChest } from '../../src/art/models/castleAssets';
import { ALL_CATALOGUE_ITEMS } from '../../src/world/building/shops/catalogue';
import { inkHullMaterial, setHullLine, wearInkHull } from '../../src/ui/inkHull';
import { HULL_LINE } from '../../src/ui/dexCubby';
import { inkScale } from './ink/inkLine';
import { EdgeFinder, TECHNIQUES, restyle, type Technique } from './ink/techniques';

/**
 * **The outline comparison** (`/outline-samples.html`): one model a sheet, one
 * tile a technique, at the sizes a phone shows. Dev page only.
 *
 *   ?item=star       a name in `ITEMS`, or any catalogue id (`toy.star`)
 *   &yaw=&pitch=     where the camera stands, in degrees
 *   &far=70          the model's height in phone pixels, for play distance (left out: close up)
 *   &techs=today,E   which techniques; `book` is the Cute-o-dex's own line
 *   &columns=2       tiles across
 */
const shop = (id: string) => (): Object3D => ALL_CATALOGUE_ITEMS.find((one) => one.id === id)!.model().root;
const ITEMS: Record<string, () => Object3D> = {
  star: shop('toy.star'),
  tinyStar: shop('egg.prize.star'),
  starKeychain: shop('keychain.star'),
  crown: () => createHat('crown').root,
  kid: () => createKid({ seasonalHat: false }).root,
  bunny: () => createPet('bunny').root,
  floss: () => createCandyFloss('pink').root,
  icecream: () => createIceCream([0xf6a5c0, 0xfff1c9]).root,
  bed: () => createHotelBed().root,
  chair: () => createBreakfastChair().root,
  desk: () => createReceptionDesk().root,
  gameboy: () => createGameBoy().root,
  stall: () => createTicketBooth(TICKET_BOOTHS.dodgems).root,
  cart: () => createCart(0x7cc6f2).root,
  chest: () => createCastleChest().root,
};

/** The phone's screen, in its own pixels: every line is the width it would be there. */
const PHONE_HEIGHT = 1748;
const TILE = 600;
const q = new URLSearchParams(location.search);
const number = (name: string, or: number): number => Number(q.get(name) ?? or);
const techs = (q.get('techs') ?? 'today,A,B,C,D,E,F,F2').split(',') as Technique[];

const canvas = document.createElement('canvas');
const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.outputColorSpace = SRGBColorSpace;
renderer.toneMapping = NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = VSMShadowMap;
renderer.setSize(TILE, TILE, false);
inkScale.value = PHONE_HEIGHT / TILE;
const finders = new Map<Technique, EdgeFinder>();

function draw(make: () => Object3D, technique: Technique, yaw: number, pitch: number, far: number): void {
  const scene = new Scene();
  scene.background = new Color(q.get('back') === 'book' ? 0xbfe3ff : 0xa9d18e);
  scene.add(new HemisphereLight(PALETTE.ambientDay, PALETTE.grass, 1.05));
  const key = new DirectionalLight(PALETTE.sunDay, 2.35);
  key.position.set(9, 15, 11);
  const fill = new DirectionalLight(PALETTE.skyDayBottom, 0.55);
  fill.position.set(-11, 6, -7);
  scene.add(key, fill);
  const root = make();
  root.updateMatrixWorld(true);
  const box = new Box3();
  root.traverse((node) => {
    if (node instanceof Mesh && !isOutlineMesh(node)) box.expandByObject(node);
  });
  restyle(root, technique);
  scene.add(root);
  const middle = box.getCenter(new Vector3());
  const radius = box.getSize(new Vector3()).length() / 2;
  const [y, p] = [(yaw * Math.PI) / 180, (pitch * Math.PI) / 180];
  const half = (12 * Math.PI) / 180;
  const distance = far ? ((box.max.y - box.min.y) * TILE) / far / 2 / Math.tan(half) : (radius * 1.04) / Math.sin(half);
  const camera = new PerspectiveCamera(24, 1, Math.max(0.02, distance - radius * 3), distance + radius * 3);
  camera.position.set(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)).multiplyScalar(distance).add(middle);
  camera.lookAt(middle);
  if (technique === 'book') {
    const ink = inkHullMaterial();
    setHullLine(ink, HULL_LINE, 1.15);
    wearInkHull(root, ink);
  }
  renderer.render(scene, camera);
  if (technique === 'F' || technique === 'F2') {
    let finder = finders.get(technique);
    if (!finder) finders.set(technique, (finder = new EdgeFinder(TILE, TILE, technique === 'F' ? 1 : 2)));
    finder.draw(renderer, scene, camera);
  }
}

function sheet(): HTMLCanvasElement {
  const columns = number('columns', 2);
  const name = q.get('item') ?? 'star';
  const make = ITEMS[name] ?? shop(name);
  const far = number('far', 0);
  const yaws = (q.get('yaw') ?? '0').split(',').map(Number);
  // `&byAngle=1`: a technique a row, an angle a column.
  const views = q.has('byAngle')
    ? techs.flatMap((technique) => yaws.map((yaw) => ({ yaw, technique })))
    : yaws.flatMap((yaw) => techs.map((technique) => ({ yaw, technique })));
  const bar = 58;
  const rows = Math.ceil(views.length / columns);
  const out = document.createElement('canvas');
  out.width = columns * TILE + (columns - 1) * 8;
  out.height = rows * (TILE + bar);
  const pen = out.getContext('2d')!;
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, out.width, out.height);
  pen.imageSmoothingEnabled = false;
  views.forEach(({ yaw, technique }, i) => {
    draw(make, technique, yaw, number('pitch', 12), far);
    const [x, top] = [(i % columns) * (TILE + 8), Math.floor(i / columns) * (TILE + bar)];
    pen.fillStyle = '#222';
    pen.font = '600 30px sans-serif';
    pen.fillText(TECHNIQUES[technique] + (yaws.length > 1 ? `, ${yaw}°` : ''), x + 10, top + 40);
    // At play distance: the pixels enlarged, with the true size in the corner.
    const crop = far ? Math.round(far * 1.5) : TILE;
    const o = (TILE - crop) / 2;
    pen.drawImage(canvas, o, o, crop, crop, x, top + bar, TILE, TILE);
    if (far) pen.drawImage(canvas, o, o, crop, crop, x, top + bar, crop, crop);
  });
  return out;
}

loadHotelInsideKit();
const made = sheet();
document.body.append(made);
Object.assign(window, { __sheet: made, __draw: draw, __items: ITEMS, __ready: true });
