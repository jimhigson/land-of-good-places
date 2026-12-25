import '../../src/core/installDeterministicMath';
import {
  CylinderGeometry,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  NeutralToneMapping,
  OrthographicCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  VSMShadowMap,
  WebGLRenderer,
  Color,
} from 'three';
import { PALETTE } from '../../src/art/style/bridge';
import { ART } from '../../src/art/style/artPalette';
import { isOutlineMesh, toonMaterial } from '../../src/art/style/materials';
import type { Expression } from '../../src/art/style/faces';
import { createPet, AXOLOTL_PET_BODY, KEEB_KERB_PET_BODY, PET_KINDS, type PetHandle, type PetKind } from '../../src/art/models/pets';
import { loadPetClothes, measurePetFit, petGarment, wearOutfit } from '../../src/art/models/petClothes';
import { createPetSnake, type SnakeColourway } from '../../src/art/models/snake';
import type { PetOutfit } from '../../src/state/types';

/**
 * **The pet line-up** — every pet stood in a row on a plinth, lit as the game
 * lights it, drawn **once** with the clock frozen, for before/after renders
 * that are pixel-comparable (`hat-samples.html`'s reasoning: two screenshots
 * at two animation phases compare nothing).
 *
 * Dev page only (`pnpm run dev`, then `/pet-samples.html`); it is not in the
 * production build. It calls nothing but `createPet()`, so the same page draws
 * the pets of any commit — which is how the remodel's "old next to new"
 * renders were made.
 *
 * URL parameters:
 *   ?pets=bunny,kitten     which pets, in order (default: every `PET_KINDS`);
 *                          `snake.mint` (any `SnakeColourway`) for a pet snake
 *   ?yaw=30&pitch=12       how far each pet is turned from facing the camera, and
 *                          the camera's drop, in degrees (default 28, 14);
 *                          `?view=iso` is the game's own 38° drop, `?view=front`
 *                          faces them square on
 *   ?expression=happy      every pet's face
 *   ?wear=petHat.top,petJacket.rain;petDress.party
 *                          what each pet has on, `;` between pets (cycled), `,`
 *                          between garments — `PET_GARMENTS` ids; a garment its
 *                          body does not suit is left off, as in the game
 *
 * `window.__petsReady` turns `true` once the frame is drawn.
 */

const params = new URLSearchParams(location.search);
const requested = (params.get('pets') ?? '').split(',').filter(Boolean);
type LineUpKind = PetKind | `snake.${SnakeColourway}`;
const kinds: LineUpKind[] = requested.length
  ? requested.filter((k): k is LineUpKind => (PET_KINDS as readonly string[]).includes(k) || k.startsWith('snake.'))
  : [...PET_KINDS];
const view = params.get('view');
const yaw = ((Number(params.get('yaw') ?? (view === 'front' ? 0 : 28)) || 0) * Math.PI) / 180;
const pitch = ((Number(params.get('pitch') ?? (view === 'iso' ? 38 : view === 'front' ? 4 : 14)) || 0) * Math.PI) / 180;
const expression = (params.get('expression') ?? 'neutral') as Expression;
const debug = (params.get('debug') ?? '').split(',');
const outfits: PetOutfit[] = (params.get('wear') ?? '')
  .split(';')
  .filter(Boolean)
  .map((list) => {
    const outfit: PetOutfit = {};
    for (const id of list.split(',')) {
      const garment = petGarment(id);
      if (garment) outfit[garment.slot] = garment.id;
    }
    return outfit;
  });

const canvas = document.getElementById('pets-canvas') as HTMLCanvasElement;
const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 3));
renderer.outputColorSpace = SRGBColorSpace;
renderer.toneMapping = NeutralToneMapping;
renderer.toneMappingExposure = 1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = VSMShadowMap;
renderer.setSize(window.innerWidth, window.innerHeight, false);

const scene = new Scene();
scene.background = new Color(ART.stageBackTop);

// The game's midday key, as `art/samples/main.ts` copies it from Engine.ts.
scene.add(new HemisphereLight(PALETTE.ambientDay, PALETTE.grass, 1.05));
const key = new DirectionalLight(PALETTE.sunDay, 2.35);
key.position.set(9, 15, 11);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.radius = 6;
key.shadow.bias = -0.0008;
Object.assign(key.shadow.camera, { left: -12, right: 12, top: 8, bottom: -6, near: 1, far: 60 });
key.shadow.camera.updateProjectionMatrix();
scene.add(key);
const fill = new DirectionalLight(PALETTE.skyDayBottom, 0.55);
fill.position.set(-11, 6, -7);
scene.add(fill);
const bounce = new DirectionalLight(ART.stageFloor, 0.35);
bounce.position.set(0, -6, 6);
scene.add(bounce);

const floor = new Mesh(new CylinderGeometry(30, 30, 0.5, 64), new MeshStandardMaterial({ color: ART.stageFloor, roughness: 0.98, metalness: 0 }));
floor.position.y = -0.25;
floor.receiveShadow = true;
scene.add(floor);

const SPACING = 2.1;
const PLINTHS = [ART.stagePlinthA, ART.stagePlinthB, ART.stagePlinthC, ART.stagePlinthD];

async function main(): Promise<void> {
  if (kinds.includes('keebKerb')) await KEEB_KERB_PET_BODY.load();
  if (kinds.includes('axolotl')) await AXOLOTL_PET_BODY.load();
  if (outfits.length > 0) await loadPetClothes();
  const pets: PetHandle[] = [];
  kinds.forEach((kind, index) => {
    const x = (index - (kinds.length - 1) / 2) * SPACING;
    const plinth = new Mesh(new CylinderGeometry(0.85, 0.92, 0.16, 40), toonMaterial(PLINTHS[index % PLINTHS.length] ?? ART.stagePlinthA));
    plinth.position.set(x, 0.08, 0);
    plinth.receiveShadow = true;
    scene.add(plinth);
    const snake = kind.startsWith('snake.') ? (kind.slice('snake.'.length) as SnakeColourway) : null;
    const pet: PetHandle = snake ? createPetSnake(snake) : createPet(kind as PetKind);
    // Measured as the parade measures it: built, unposed, at full size.
    const outfit = outfits[index % Math.max(1, outfits.length)];
    const fit = outfit ? measurePetFit(snake ? `pet.snake${snake[0]!.toUpperCase()}${snake.slice(1)}` : `pet.${kind}`, pet) : null;
    if (fit && outfit) wearOutfit(fit, outfit);
    pet.root.position.set(x, 0.16, 0);
    // Each pet turns, not the camera, so the row stays a row.
    pet.root.rotation.y = -yaw;
    pet.setExpression(expression);
    pet.update?.(0, 0);
    // `?debug=no-ink` / `no-shadow`: to tell an outline or shadow artefact
    // from a modelling one.
    pet.root.traverse((node) => {
      const mesh = node as Mesh;
      if (!mesh.isMesh) return;
      if (debug.includes('no-ink') && isOutlineMesh(mesh)) mesh.visible = false;
      if (debug.includes('no-shadow')) mesh.castShadow = false;
    });
    scene.add(pet.root);
    pets.push(pet);
  });

  const width = kinds.length * SPACING + 0.4;
  const height = 2.3;
  const aspect = window.innerWidth / window.innerHeight;
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  const halfW = Math.max(width / 2, (height / 2) * aspect);
  camera.left = -halfW;
  camera.right = halfW;
  camera.top = halfW / aspect;
  camera.bottom = -halfW / aspect;
  camera.updateProjectionMatrix();
  const focus = new Vector3(0, 0.9, 0);
  const distance = 40;
  camera.position.set(focus.x, focus.y + Math.sin(pitch) * distance, focus.z + Math.cos(pitch) * distance);
  camera.lookAt(focus);

  renderer.render(scene, camera);
  (window as unknown as { __petsReady: boolean }).__petsReady = true;
  (window as unknown as { __pets: PetHandle[] }).__pets = pets;
}

void main();
