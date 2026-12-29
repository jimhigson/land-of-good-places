import { CylinderGeometry, Group, LatheGeometry, Matrix4, Mesh, type BufferGeometry, type MeshToonMaterial, Vector2 } from 'three';
import { createKeebKerbFigure } from '../../minigames/keebKerb/figure';
import { KEEB_KERB_LOOK } from '../../minigames/keebKerb/look';
import { simplifyWithin } from '../../core/instancedLod';
import { modelBytes } from '../../core/modelFile';
import toyBalloonsUrl from '../assets/toyBalloons.glb?url';
import { type AssetHandle } from '../style/asset';
import { ART } from '../style/artPalette';
import { bakedBodyMaterial, bakeModel } from '../style/bake';
import { createFacePatch, type Expression } from '../style/faces';
import { readGlbParts } from '../style/glb';
import { visibleTop } from '../style/measure';
import { decal, markShared, solid, toonMaterial } from '../style/materials';
import { BALLOON_PARTS, BALLOON_SCALE, BALLOON_SHAPE } from './balloonShape';

/**
 * The balloons from the balloon shop: three animal-shaped, and Keeb-Kerb, blown up into a
 * teardrop, tied off in a knot. Modelled in Sculta
 * (`art/sculta/toy_balloons.sculta`, built by `scripts/build-toy-balloons.mts`)
 * and painted here: each animal is one mesh with its colours on its corners,
 * shared by every balloon of its kind, and its painted face laid over the skin.
 *
 * The origin is the **bottom of the string**, where a hand or a counter has it.
 * A balloon whose string is a real one (`entities/balloonBunch.ts`: in her
 * hand, on the shop's counter) is built with `includeString: false`, and its
 * origin is then the tie of its knot, where that string starts. The straight
 * string is for a picture, where nothing moves it.
 */
export type BalloonKind = 'dalmatian' | 'corgi' | 'chicken' | 'keebKerb';

export const BALLOON_KINDS: readonly BalloonKind[] = ['dalmatian', 'corgi', 'chicken', 'keebKerb'];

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

const parts = readGlbParts(modelBytes(toyBalloonsUrl));
for (const part of parts.values()) markShared(part.geometry);

export type Animal = keyof typeof BALLOON_PARTS;
const skins = new Map<Animal, BufferGeometry>();
let paint: MeshToonMaterial | null = null;

/** What {@link skinOf} is painted with: the colours are in the shape. */
export const balloonPaint = (): MeshToonMaterial => (paint ??= markShared(bakedBodyMaterial()));

/** The whole of one animal but its face: one shape, its colours on its corners. */
export function skinOf(animal: Animal): BufferGeometry {
  let skin = skins.get(animal);
  if (!skin) {
    const whole = new Group();
    for (const [name, colour] of Object.entries(BALLOON_PARTS[animal])) {
      const part = parts.get(name);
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

/** Where each one's eyes are, and how big: the rest of the face is the same for all three. Keeb-Kerb's is Keeb-Kerb's own. */
const FACES: Readonly<Record<Exclude<BalloonKind, 'keebKerb'>, { animal: Animal; tilt: number; eyeY: number; eyeW: number; eyeH: number; blushR: number }>> = {
  dalmatian: { animal: 'pup', tilt: 0.02, eyeY: 0.44, eyeW: 0.108, eyeH: 0.134, blushR: 0.092 },
  corgi: { animal: 'corgi', tilt: 0.05, eyeY: 0.47, eyeW: 0.106, eyeH: 0.13, blushR: 0.094 },
  chicken: { animal: 'chicken', tilt: 0, eyeY: 0.42, eyeW: 0.1, eyeH: 0.124, blushR: 0.092 },
};

export function createBalloon(kind: BalloonKind, { includeString = true }: BalloonOptions = {}): BalloonHandle {
  const root = new Group();
  root.name = `balloon.${kind}`;
  if (includeString) root.add(makeString());
  const foot = includeString ? STRING_LENGTH : 0;

  const balloon = new Group();
  balloon.position.y = foot;
  balloon.scale.setScalar(BALLOON_SCALE);
  root.add(balloon);
  const skin = solid(new Mesh(skinOf(kind === 'keebKerb' ? kind : FACES[kind].animal), balloonPaint()));
  skin.name = `balloon.${kind}.skin`;
  balloon.add(skin);

  if (kind === 'keebKerb') return { root, balloon, height: visibleTop(root), setExpression: () => {} };

  const { animal, tilt, ...eyes } = FACES[kind];
  const { radius, tall, middle } = BALLOON_SHAPE;
  const face = createFacePatch({ radius, spreadX: 1.6, spreadY: 1.5, tilt, size: 256, eyeGap: 0.44, mouth: 'none', blush: ART.blush, ...eyes });
  // The skin's own shape, in the patch's corners: nothing is left to scale as it moves.
  face.mesh.geometry.applyMatrix4(new Matrix4().makeScale(1, tall, 1).setPosition(0, middle, 0));
  balloon.add(face.mesh);

  return {
    root,
    balloon,
    height: foot + BALLOON_SHAPE.top[animal] * BALLOON_SCALE,
    setExpression: (name) => face.setExpression(name),
  };
}
