import { CylinderGeometry, Group, LatheGeometry, Matrix4, Mesh, type BufferGeometry, type MeshToonMaterial, Vector2, Vector3 } from 'three';
import { createKeebKerbFigure } from '../../minigames/keebKerb/figure';
import { KEEB_KERB_LOOK } from '../../minigames/keebKerb/look';
import { simplifyWithin } from '../../core/instancedLod';
import { modelPart, type ModelFile } from '../../core/modelFile';
import toyBalloonsUrl from '../assets/toyBalloons.glb?later&url';
import { type AssetHandle } from '../style/asset';
import { ART } from '../style/artPalette';
import { bakedBodyMaterial, bakeModel } from '../style/bake';
import { createFacePatch, type Expression, type MouthStyle } from '../style/faces';
import { readGlbParts } from '../style/glb';
import { visibleTop } from '../style/measure';
import { decal, markShared, solid, toonMaterial } from '../style/materials';
import { ANIMAL_BALLOON, BALLOON_PARTS, BALLOON_SCALE, BALLOON_SHAPE, SNAKE_BALLOON, SNAKE_HEAD } from './balloonShape';

/**
 * The balloons the shops sell: three animal-shaped, and Keeb-Kerb, blown up into a
 * teardrop, and a fat snake; each tied off in a knot. Modelled in Sculta
 * (`art/sculta/toy_balloons.sculta`, built by `scripts/build-toy-balloons.mts`)
 * and painted here: each animal is one mesh with its colours on its corners,
 * shared by every balloon of its kind, and its painted face laid over the skin.
 *
 * The origin is the **bottom of the string**, where a hand or a counter has it.
 * A balloon whose string is a real one (`entities/balloonBunch.ts`: in her
 * hand, on the shop's counter) is built with `includeString: false`, and its
 * origin is then the tie of its knot, where that string starts: found on the
 * skin itself ({@link tieOf}). The straight
 * string is for a picture, where nothing moves it.
 */
export type BalloonKind = 'dalmatian' | 'corgi' | 'chicken' | 'keebKerb' | 'snake';

export const BALLOON_KINDS: readonly BalloonKind[] = ['dalmatian', 'corgi', 'chicken', 'keebKerb', 'snake'];

/** One of a kind as the physics has it (`entities/balloonBunch.ts`). */
export const bulkOf = (kind: BalloonKind): { readonly radius: number; readonly neck: number } => (kind === 'snake' ? SNAKE_BALLOON : ANIMAL_BALLOON);

/**
 * Recovers the balloon kind from its catalogue id (`balloon.dalmatian` →
 * `dalmatian`), or `null` if `id` names something else entirely. Lets
 * `HeldBalloon.ts` go from an inventory entry straight to a fresh model
 * without a round trip through the shop catalogue, which only ever hands out
 * a zero-argument `model()` factory — no way to ask it for the string-free
 * variant a held balloon needs.
 */
export function balloonKindFromItemId(id: string): BalloonKind | null {
  if (!id.startsWith('balloon.')) return null;
  const kind = id.slice('balloon.'.length);
  return (BALLOON_KINDS as readonly string[]).includes(kind) ? (kind as BalloonKind) : null;
}

export interface BalloonOptions {
  /** False to skip the rigid shelf string — see the class doc comment above. */
  includeString?: boolean;
}

export interface BalloonHandle extends AssetHandle {
  readonly balloon: Group;
  setExpression(name: Expression): void;
}

/**
 * Rest length of the string, in metres — the shelf's own rigid one, and the
 * distance `HeldBalloon.ts`'s dynamic one aims to keep between the hand and
 * the knot.
 */
export const STRING_LENGTH = 0.95;

/**
 * The model, fetched beside the game (`world/laterParts.ts`) and not in the
 * boot set, which has no room for it. A picture of a balloon wanted before then
 * waits for it (`ShopItem.body`, `ui/thingIcon.ts`).
 */
export const TOY_BALLOONS_GLB = modelPart('the toy balloons', toyBalloonsUrl);
/** The toy balloons' model, here: from {@link TOY_BALLOONS_GLB}, and nowhere else. */
export type ToyBalloons = ModelFile<'the toy balloons'>;
let parts: ReturnType<typeof readGlbParts> | null = null;
function balloonParts(toys: ToyBalloons): ReturnType<typeof readGlbParts> {
  if (parts) return parts;
  parts = readGlbParts(toys.bytes());
  for (const part of parts.values()) markShared(part.geometry);
  return parts;
}

export type Animal = keyof typeof BALLOON_PARTS;
const skins = new Map<Animal, BufferGeometry>();
let paint: MeshToonMaterial | null = null;

/** What {@link skinOf} is painted with: the colours are in the shape. */
export const balloonPaint = (): MeshToonMaterial => (paint ??= markShared(bakedBodyMaterial()));

/** The whole of one animal but its face: one shape, its colours on its corners. */
export function skinOf(toys: ToyBalloons, animal: Animal): BufferGeometry {
  let skin = skins.get(animal);
  if (!skin) {
    const whole = new Group();
    for (const [name, colour] of Object.entries(BALLOON_PARTS[animal])) {
      const part = balloonParts(toys).get(name);
      if (!part) throw new Error(`balloons: toyBalloons.glb has no part '${name}'. Re-run scripts/build-toy-balloons.mts.`);
      whole.add(new Mesh(part.geometry, toonMaterial(colour)));
    }
    if (animal === 'keebKerb') whole.add(keebKerbHead());
    const { body } = bakeModel(whole);
    skin = markShared((animal === 'keebKerb' && simplifyWithin(outsideHead(body), KEEB_KERB_THINNED)) || body);
    skins.set(animal, skin);
  }
  return skin;
}

/** How far from a skin's origin its knot is looked for, metres as modelled, and the least a ring of it is round: the middle of the lip is a point. */
const KNOT_WITHIN = 0.07;
const RING_LEAST = 0.006;
const ties = new Map<Animal, Vector3>();

/**
 * **Where the string is tied on**: the middle of the narrowest ring of its
 * knot, read off the skin it is drawn with, metres as modelled.
 */
export function tieOf(toys: ToyBalloons, animal: Animal): Vector3 {
  const known = ties.get(animal);
  if (known) return known;
  const at = skinOf(toys, animal).getAttribute('position');
  const rings: { y: number; points: Vector3[] }[] = [];
  for (let i = 0; i < at.count; i += 1) {
    const point = new Vector3().fromBufferAttribute(at, i);
    if (point.length() > KNOT_WITHIN) continue;
    const ring = rings.find((one) => Math.abs(one.y - point.y) < 0.004); // flat-ok: the balloon's own frame
    if (ring) ring.points.push(point);
    else rings.push({ y: point.y, points: [point] }); // flat-ok: the same
  }
  let tie: Vector3 | null = null;
  let narrowest = Infinity;
  for (const { points } of rings) {
    const middle = points.reduce((sum, point) => sum.add(point), new Vector3()).multiplyScalar(1 / points.length);
    const round = points.reduce((most, point) => Math.max(most, point.distanceTo(middle)), 0);
    if (round < RING_LEAST || round >= narrowest) continue;
    narrowest = round;
    tie = middle;
  }
  if (!tie) throw new Error(`balloons: '${animal}' has no knot to tie a string to`);
  ties.set(animal, tie);
  return tie;
}

/** No more than this off Keeb-Kerb's own shape, metres: its figure is made for a closer look than a balloon gets. */
const KEEB_KERB_THINNED = 0.005;

/** `body` without what is wholly inside the ball: the backs of the eyes, the cheeks and the ears' tops. */
function outsideHead(body: BufferGeometry): BufferGeometry {
  const { radius, middle } = BALLOON_SHAPE;
  const tall = radius * KEEB_KERB_LOOK.shape.bodyHeight;
  const at = body.getAttribute('position');
  const seen: number[] = [];
  for (let i = 0; i < at.count; i += 3) {
    const hidden = [i, i + 1, i + 2].every((k) => Math.hypot(at.getX(k) / radius, (at.getY(k) - middle) / tall, at.getZ(k) / radius) < 0.97);
    if (!hidden) seen.push(i, i + 1, i + 2);
  }
  const out = body.clone();
  out.setIndex(seen);
  return out.toNonIndexed();
}

/**
 * Keeb-Kerb's own head, face and all (`minigames/keebKerb/figure.ts`), blown up
 * over a neck: whatever it looks like, its balloon looks like too.
 */
function keebKerbHead(): Group {
  const { radius, middle } = BALLOON_SHAPE;
  const { shape, bodyShade } = KEEB_KERB_LOOK;
  const size = radius * 2;
  const figure = createKeebKerbFigure({ size, detail: 'low', outlines: false, boots: false });
  figure.pose({});
  figure.root.position.y = middle - (shape.bootHeight * 0.55 + shape.bodyHeight / 2) * size;
  const head = new Group();
  const neck = [[0.026, 0.05], [0.07, 0.09], [0.125, 0.135], [0.19, 0.215]].map(([out, up]) => new Vector2(out, up));
  head.add(figure.root, new Mesh(new LatheGeometry(neck, 12), toonMaterial(bodyShade)));
  return head;
}

/** The straight string, for where nothing moves it. */
export function makeString(): Mesh {
  const string = decal(new Mesh(new CylinderGeometry(0.009, 0.009, STRING_LENGTH, 5), toonMaterial(ART.balloonString)));
  string.position.y = STRING_LENGTH / 2;
  return string;
}

/** Which skin each is, and where its eyes are and how big, on what: a teardrop, or the snake's ball of a head. Keeb-Kerb's face is Keeb-Kerb's own. */
interface Face {
  readonly tilt: number;
  readonly eyeY: number;
  readonly eyeW: number;
  readonly eyeH: number;
  readonly blushR: number;
  readonly eyeGap?: number;
  readonly mouth?: MouthStyle;
  readonly mouthW?: number;
  readonly mouthDrop?: number;
}
const KINDS: Readonly<Record<BalloonKind, { readonly animal: Animal; readonly face: Face | null }>> = {
  dalmatian: { animal: 'pup', face: { tilt: 0.02, eyeY: 0.44, eyeW: 0.108, eyeH: 0.134, blushR: 0.092 } },
  corgi: { animal: 'corgi', face: { tilt: 0.05, eyeY: 0.47, eyeW: 0.106, eyeH: 0.13, blushR: 0.094 } },
  chicken: { animal: 'chicken', face: { tilt: 0, eyeY: 0.42, eyeW: 0.1, eyeH: 0.124, blushR: 0.092 } },
  snake: { animal: 'snake', face: { tilt: 0, eyeY: 0.42, eyeW: 0.115, eyeH: 0.145, blushR: 0.095, eyeGap: 0.46, mouth: 'smile', mouthW: 0.15, mouthDrop: 0.3 } },
  keebKerb: { animal: 'keebKerb', face: null },
};

/** Which skin a kind is drawn with. */
export const animalOf = (kind: BalloonKind): Animal => KINDS[kind].animal;

/** Lays a face made for a ball of `radius` round the origin over the skin it belongs to: nothing is left to scale as it moves. */
function ontoSkin(animal: Animal): Matrix4 {
  const { tall, middle } = BALLOON_SHAPE;
  if (animal !== 'snake') return new Matrix4().makeScale(1, tall, 1).setPosition(0, middle, 0);
  const { x, y, z, looksUp } = SNAKE_HEAD;
  return new Matrix4().makeRotationX(-looksUp).setPosition(x, y, z);
}

export function createBalloon(toys: ToyBalloons, kind: BalloonKind, { includeString = true }: BalloonOptions = {}): BalloonHandle {
  const root = new Group();
  root.name = `balloon.${kind}`;
  if (includeString) root.add(makeString());
  const foot = includeString ? STRING_LENGTH : 0;

  const { animal, face: painted } = KINDS[kind];
  const balloon = new Group();
  balloon.scale.setScalar(BALLOON_SCALE);
  // The tie of its knot at the top of the string, wherever the model has it.
  balloon.position.copy(tieOf(toys, animal)).multiplyScalar(-BALLOON_SCALE);
  balloon.position.y += foot; // flat-ok: the balloon's own frame
  root.add(balloon);
  const skin = solid(new Mesh(skinOf(toys, animal), balloonPaint()));
  skin.name = `balloon.${kind}.skin`;
  balloon.add(skin);

  if (!painted) return { root, balloon, height: visibleTop(root), setExpression: () => {} };

  const radius = animal === 'snake' ? SNAKE_HEAD.radius : BALLOON_SHAPE.radius;
  const face = createFacePatch({ radius, spreadX: 1.6, spreadY: 1.5, size: 256, eyeGap: 0.44, mouth: 'none', blush: ART.blush, ...painted });
  face.mesh.geometry.applyMatrix4(ontoSkin(animal));
  balloon.add(face.mesh);

  return {
    root,
    balloon,
    height: balloon.position.y + BALLOON_SHAPE.top[animal] * BALLOON_SCALE,
    setExpression: (name) => face.setExpression(name),
  };
}
