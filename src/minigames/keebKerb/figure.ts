import {
  type BufferGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  type Material,
  Mesh,
  type MeshBasicMaterial,
  type MeshToonMaterial,
  type Object3D,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import type { Ability } from './abilities';
import { addOutline, inkTint, toonMaterial } from '../../art/style/materials';
import { EarChain, type EarBody, type EarDrive, type EarTuning, sinkInto } from './earChain';
import { KEEB_KERB_LOOK as LOOK, quarterAt, type Quartered } from './look';

/**
 * **Keeb-Kerb's 3D figure — the one builder** (issue #791).
 *
 * The game (`hero.ts`), the exclusive keychain and the Keeb-Kerb pet (#799)
 * all draw Keeb-Kerb with this, so there is one figure, not three that
 * drift apart. Every colour and proportion comes from `look.ts`.
 *
 * **Boot-safe.** It imports only three.js, `look.ts`, `earChain.ts` and the
 * park's shared `art/style` (materials), never the game, so the keychain and
 * the pet (both built at boot) can use it without pulling in the game's chunk.
 * It must stay out of `check:boot-chunk`'s `LAZY_MODULES`.
 *
 * Three levels of reuse:
 * - {@link keebKerbBallGeometry} and {@link keebKerbBallMaterial}: just the
 *   ball, for anyone who builds the rest themselves.
 * - {@link createKeebKerbFigure}: the whole figure (ball, face, eyes, ears,
 *   sprout, boots) at a given size and detail, with a pose.
 *
 * The figure stands with its boots on y = 0, faces +Z, and is `size` metres
 * wide across the ball.
 */

/** `'full'` for the game and anything seen close up; `'low'` for a keychain, a far-away pet, a crowd. */
export type KeebKerbDetail = 'full' | 'low';

export interface KeebKerbFigureOptions {
  /** Width of the ball, metres. Default 1. Change it later with `setSize`. */
  readonly size?: number;
  /** Default `'full'`. */
  readonly detail?: KeebKerbDetail;
  /** Ink outlines round the silhouette (ball, ears, boots). Default true. */
  readonly outlines?: boolean;
  /**
   * The game's hero: the ball softened into a bean (`LOOK.hero`), a bigger
   * face, and everything it needs to act: brows, happy eyes, ouch eyes,
   * mouths, a tongue, springy ears and blinking of its own. Default false:
   * the keychain charm and the pet, exactly as approved.
   */
  readonly expressive?: boolean;
  /** Default true. False: a head with nothing under it, for the balloon of her. */
  readonly boots?: boolean;
  /**
   * Ragdoll ears (`earChain.ts`): each ear a chain of segments that swings,
   * flops and bounces with the body's real motion and never goes into it.
   * The numbers are `TUNING`'s, passed in, because this file is boot-safe and
   * `tuning.ts` is the game's. Omitted: the ears are one stiff piece pointing
   * where the pose aims them, as on the keychain charm.
   */
  readonly earPhysics?: EarTuning;
}

/**
 * The faces an expressive figure can pull. Ignored by the charm. Five are a
 * look's resting face, its personality (`personas.ts`): `cheerful` (a broad
 * smile), `dreamy` (half-shut eyes, a soft smile, a little
 * blush), `cross` (narrowed eyes under steep V brows, a pout, puffed cheeks:
 * cross, never scary), `shy` (closed smiling eyes, a small smile, a big
 * blush) and `gleeful` (wide eyes over a huge grin with the tongue out). `puffy`
 * blows the cheeks out round a little O, and `fierce` is brows down over a
 * wide toothy grin.
 */
export type KeebKerbExpression =
  | 'calm'
  | 'cheerful'
  | 'happy'
  | 'determined'
  | 'surprised'
  | 'full'
  | 'ouch'
  | 'puffy'
  | 'fierce'
  | 'cross'
  | 'dreamy'
  | 'shy'
  | 'gleeful';

/** Everything optional: an empty pose is Keeb-Kerb standing still, facing you. */
export interface KeebKerbPose {
  /** -1..1: how far it turns towards its left or right; 1 is a three-quarter view. */
  readonly facing?: number;
  /** Seconds, for the idle breathing and the sprout's sway. */
  readonly time?: number;
  /** 0..1 through a walk stride: swings the ears and steps the boots. */
  readonly walk?: number;
  /**
   * 0..1, default 1: how big the walk's ear swing and boot step are. Ease it
   * down with speed as it stops; at 0, any `walk` phase is exactly the rest pose.
   */
  readonly stride?: number;
  /** Metres per second, up positive: the ears trail behind the motion. */
  readonly vy?: number;
  readonly onGround?: boolean;
  /** 0..1: how puffed up it is, to float. */
  readonly puff?: number;
  /** 0..1: breathing in. It opens the mouth too, and pulls the face after it. */
  readonly inhale?: number;
  /** 0..1: how wide the mouth is open, whatever for (`mouth.ts`). The Artist's figure only. */
  readonly mouthOpen?: number;
  /** 0..1: cheeks full of a swallowed friend. */
  readonly full?: number;
  /** 0..1: a happy squash, after a landing or for a dance. */
  readonly squash?: number;
  /** 0..1: eyes closing, 1 shut. A pet asleep in its bed holds 1. */
  readonly blink?: number;
  /**
   * Radians, positive forward: the ball, face, ears and sprout tip about the
   * ball's middle while the boots stay planted. About -0.1 looking up at
   * someone, +0.45 dipping into a bowl, up to +0.78 at a feast.
   */
  readonly nod?: number;
  /** 0..1: a wider smile, for a happy face. */
  readonly grin?: number;
  /**
   * 0..1, default 0: the ears' rest spread folds away. At 1 they hang straight
   * down its sides (rotation 0), the narrowest it gets, for a pet asleep in a
   * bed or squeezed into a ride's chair. The trailing flop, the puff and the
   * walk swing still add on top.
   */
  readonly earDroop?: number;
  /** An expressive figure's face. Default `'calm'`. */
  readonly expression?: KeebKerbExpression;
  /**
   * Seconds since the last pose, for an expressive figure's springy ears and
   * its own blinking. Omitted or 0, the ears go straight to where they point
   * and it never blinks by itself.
   */
  readonly dt?: number;
  /**
   * An expressive figure only: radians each ear (left, right) is lifted out
   * and up beyond its rest spread. About 1.1 holds them out like wings; past
   * 2 they stand up off the head.
   */
  readonly earRaise?: readonly [number, number];
  /**
   * Ragdoll ears only, default 1: multiplies how hard they spring back to
   * their rest bend. A power's ears lean on it: stiff for Spark, springy for
   * Boing.
   */
  readonly earStiffness?: number;
  /** Ragdoll ears only, default 1: multiplies their drag. Under 1 they wobble for longer. */
  readonly earDrag?: number;
  /** The Artist's figure, Boing's springs: 0.55 squashed to 1 at rest. Default 1. */
  readonly coil?: number;
}

/**
 * The colours a copy power repaints an expressive figure in (`outfits.ts`).
 * The face, the eyes and the shape never change, so it is still her.
 */
export interface KeebKerbPalette {
  /** The ball's four quarters. */
  readonly quarters: Quartered;
  /** The ears' outsides, which also tint the body's ink outline… */
  readonly ear: number;
  /** …and their insides. */
  readonly earInner: number;
  /** The boots' toes, which tint their outline, and their cuffs. */
  readonly boot: number;
  readonly cuff: number;
}

/**
 * **What an expressive figure lends a copy power** to transform the whole of
 * her (`outfits.ts`): the places to hang things, the parts to hide, and the
 * colours to change. Null on the charm, which never transforms.
 */
export interface KeebKerbRig {
  /**
   * True on the Artist's figure (`glbFigure.ts`), which carries every look's
   * own parts: a power then wears them ({@link KeebKerbRig.wearLook}) rather
   * than building its own, and its stance leaves her rest pose to the file.
   */
  readonly authored?: boolean;
  /** The Artist's figure only: shows a look's own parts and takes its rest pose. */
  wearLook?(ability: Ability | null): void;
  /** In body widths, standing on y = 0, neither turning nor squashing: for things round her. */
  readonly frame: Object3D;
  /** Squashes and puffs with her, from the feet, body widths: for things on her. */
  readonly body: Object3D;
  /** The height of the ball's middle in `body`, body widths. */
  readonly middle: number;
  /** The ball's height, body widths. */
  readonly height: number;
  /**
   * The ear pivots, left then right, on the shoulders. An ear hangs along -y
   * from its pivot, {@link KeebKerbRig.earLength} long; a thing added to one
   * swings, springs and is lifted with that ear: an ear can hold it.
   */
  readonly ears: readonly Object3D[];
  readonly earLength: number;
  /**
   * Where a thing `distance` down ear `index` (body widths from its pivot,
   * along -y) belongs: with ragdoll ears, the segment it is on and the place
   * on it, so it bends with the ear; otherwise the pivot itself.
   */
  earAt(index: number, distance: number): { readonly joint: Object3D; readonly y: number };
  /** The boots, left then right, stepping with the walk, toes on y = 0. */
  readonly boots: readonly Object3D[];
  /** The sprout on the top of the head: grow it, or hide it. */
  readonly sprout: Object3D;
  /** Shows or hides the plain ears (and their insides and ink), for a power that swaps them. */
  plainEars(visible: boolean): void;
  /** Repaints the quarters, ears and boots; null is the approved colours. */
  paint(palette: KeebKerbPalette | null): void;
  /** The ink round the ball and the ears; null is the palette's own. For a crackle. */
  ink(colour: number | null): void;
}

export interface KeebKerbFigure {
  readonly root: Group;
  /**
   * An expressive figure only (null on the charm): an empty group on the top
   * of the head, moving with every squash and nod, for the game to hang a
   * copy ability's trinket on.
   */
  readonly crown: Object3D | null;
  /** An expressive figure only (null on the charm): see {@link KeebKerbRig}. */
  readonly rig: KeebKerbRig | null;
  /** Ball width in metres. */
  setSize(width: number): void;
  pose(pose: KeebKerbPose): void;
  /** Frees every geometry, material and outline the figure made. */
  dispose(): void;
}

/** How far the ball turns at `facing` = 1, radians: a three-quarter view. */
const TURN = 0.62;
/** The ears' outward tilt at rest, radians, before `earDroop` folds it away. */
const EAR_SPREAD = 0.5;
/** Ragdoll ears: how many segments each is cut into. */
const EAR_SEGMENTS = 3;
/** Seconds for a ragdoll-eared figure to swivel most of the way to a new facing (about three of these to finish). */
const TURN_EASE = 0.04;
/** Radians a brow tips down at its inner end: determined; and steeper, cross. */
const FACE_BROW = 0.38;
const FACE_CROSS_BROW = 0.62;
/** How far cross eyes narrow, 0..1 shut: still open, still shining. */
const FACE_CROSS_LID = 0.36;
/** How much broader a cheerful smile is than a calm one. */
const FACE_CHEERFUL_SMILE = 1.4;
/** How much bigger a shy face's blush is, as a cheek puff. */
const FACE_SHY_BLUSH = 0.45;
/** An ear segment's own axis, hanging from its joint. */
const EAR_HANGS = new Vector3(0, -1, 0); // flat-ok: object-local, an ear segment's own axis in its joint's frame
/** An expressive figure's blink: how long one takes, and the gap between them. */
const BLINK_TIME = 0.16;
const BLINK_GAP_MIN = 2.2;
const BLINK_GAP_SPREAD = 2.4;

/**
 * How every Keeb-Kerb figure moves, whoever drew it: this one and the
 * Artist's (`glbFigure.ts`) read these, so the two never drift apart.
 */
export const KEEB_KERB_MOTION = {
  /** Radians turned at `facing` 1: a three-quarter view. */
  turn: TURN,
  /** Seconds a ragdoll-eared figure takes to swivel most of the way to a new facing. */
  turnEase: TURN_EASE,
  /** Radians the ears spread at rest, before `earDroop` folds them. */
  earSpread: EAR_SPREAD,
  /** A blink's length, and the gap between blinks: at least the first, plus up to the second. */
  blinkTime: BLINK_TIME,
  blinkGapMin: BLINK_GAP_MIN,
  blinkGapSpread: BLINK_GAP_SPREAD,
} as const;

/**
 * A ball half a body width in radius, in his four quarters: a sphere whose
 * edges run down its middle and round it, so every face lies in one quarter
 * and the cuts are straight. Each face owns its three vertices, so its
 * colour cannot bleed into the next; the normals are the sphere's own.
 */
function quarteredSphere(detail: KeebKerbDetail): BufferGeometry {
  const around = detail === 'full' ? 24 : 16;
  const indexed = new SphereGeometry(0.5, around, around / 2);
  const sphere = indexed.toNonIndexed();
  indexed.dispose();
  const paint = LOOK.quarters.map((hex) => new Color(hex));
  const colours = new Float32Array(sphere.getAttribute('position').count * 3);
  for (const [i, quarter] of faceQuarters(sphere).entries()) paint[quarter]!.toArray(colours, i * 3);
  sphere.setAttribute('color', new Float32BufferAttribute(colours, 3));
  return sphere;
}

/** Each vertex's quarter: its face's, for a ball round the origin whose faces own their vertices. */
function faceQuarters(ball: BufferGeometry): Uint8Array {
  const at = ball.getAttribute('position');
  const out = new Uint8Array(at.count);
  for (let i = 0; i < at.count; i += 3) {
    out.fill(quarterAt(at.getX(i) + at.getX(i + 1) + at.getX(i + 2), at.getY(i) + at.getY(i + 1) + at.getY(i + 2)), i, i + 3);
  }
  return out;
}

/**
 * The game hero's body: the quartered sphere softened into a bean, wider at
 * the bottom and sat down on its boots (`LOOK.hero`), bottom at y = 0.
 * `front(y)` is how far forward its surface is at height `y` above its
 * bottom, for placing the face. Normals are worked out from the bend itself,
 * so it still shades smooth.
 */
function beanBody(detail: KeebKerbDetail): {
  geometry: BufferGeometry;
  height: number;
  front: (y: number) => number;
  /** Its outline, bottom pole to top: heights above its bottom and radii. */
  heights: readonly number[];
  radii: readonly number[];
} {
  const bean = LOOK.hero;
  const smooth = (t: number): number => {
    const x = (t + 1) / 2;
    return x * x * (3 - 2 * x);
  };
  const bend = (x: number, y: number, z: number, out: Vector3): Vector3 => {
    const t = Math.max(-1, Math.min(1, y / 0.5));
    const wide = 1 - bean.bodyFlare * t;
    const tall = (bean.bottomFlatten + (1 - bean.bottomFlatten) * smooth(t)) * bean.bodyHeight;
    return out.set(x * wide, y * tall, z * wide);
  };
  const bottom = -0.5 * bean.bottomFlatten * bean.bodyHeight;
  const height = 0.5 * bean.bodyHeight * (1 + bean.bottomFlatten);
  const geometry = quarteredSphere(detail);
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const p = new Vector3();
  const q = new Vector3();
  const n = new Vector3();
  const across = new Vector3();
  const along = new Vector3();
  const a = new Vector3();
  const b = new Vector3();
  const reference = new Vector3();
  const nudge = 1e-3;
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    n.copy(p).normalize();
    bend(p.x, p.y, p.z, q);
    reference.set(Math.abs(n.y) < 0.9 ? 0 : 1, Math.abs(n.y) < 0.9 ? 1 : 0, 0);
    across.crossVectors(reference, n).normalize();
    along.crossVectors(n, across);
    a.copy(n).addScaledVector(across, nudge).setLength(0.5);
    bend(a.x, a.y, a.z, a).sub(q);
    b.copy(n).addScaledVector(along, nudge).setLength(0.5);
    bend(b.x, b.y, b.z, b).sub(q);
    a.cross(b).normalize();
    if (a.dot(q) < 0) a.negate();
    position.setXYZ(i, q.x, q.y - bottom, q.z);
    normal.setXYZ(i, a.x, a.y, a.z);
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  // The front profile, down the middle, for the face.
  const heights: number[] = [];
  const fronts: number[] = [];
  for (let k = 0; k <= 64; k++) {
    const t = -1 + (2 * k) / 64;
    bend(0, 0.5 * t, 0.5 * Math.sqrt(Math.max(0, 1 - t * t)), q);
    heights.push(q.y - bottom);
    fronts.push(q.z);
  }
  const front = (y: number): number => {
    if (y <= heights[0]!) return fronts[0]!;
    for (let k = 1; k < heights.length; k++) {
      if (y <= heights[k]!) {
        const f = (y - heights[k - 1]!) / (heights[k]! - heights[k - 1]!);
        return fronts[k - 1]! + (fronts[k]! - fronts[k - 1]!) * f;
      }
    }
    return fronts[fronts.length - 1]!;
  };
  return { geometry, height, front, heights, radii: fronts };
}

/**
 * **The ball in its four quarters**: 1 body width wide and `bodyHeight` tall,
 * bottom at y = 0, its face side towards +Z. Non-indexed, with a per-face
 * `color` attribute and no texture; the normals are the sphere's own, so it
 * shades round. The caller owns the geometry and disposes it.
 */
export function keebKerbBallGeometry(detail: KeebKerbDetail = 'full'): BufferGeometry {
  const height = LOOK.shape.bodyHeight;
  const ball = quarteredSphere(detail);
  // Squash to bodyHeight (normals follow, renormalised) and stand it on y = 0.
  ball.scale(1, height, 1);
  ball.translate(0, height / 2, 0);
  return ball;
}

/**
 * **The ball's material**: the park's toon material, white, with
 * `vertexColors` on, so the colours come from {@link keebKerbBallGeometry}.
 * A new material on every call (the caller owns and disposes it), but every
 * one of them compiles to the same GL program, so the hero, the pet and the
 * keychain share one.
 */
export function keebKerbBallMaterial(): Material {
  const material = toonMaterial(0xffffff);
  material.vertexColors = true;
  return material;
}

export function createKeebKerbFigure(options: KeebKerbFigureOptions): KeebKerbFigure {
  const shape = LOOK.shape;
  const full = options.detail !== 'low';
  const expressive = options.expressive ?? false;
  const bean = expressive ? beanBody(options.detail ?? 'full') : null;
  const height = bean ? bean.height : shape.bodyHeight;
  /** The face's proportions: the charm's, or the hero's bigger ones. */
  const faceShape = expressive ? LOOK.hero : shape;
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const outlines: Mesh[] = [];
  const geometry = <T extends BufferGeometry>(made: T): T => {
    geometries.push(made);
    return made;
  };
  const material = (colour: number): MeshToonMaterial => {
    const made = toonMaterial(colour);
    materials.push(made);
    return made;
  };
  const inked = options.outlines ?? true;
  const outline = (mesh: Mesh, thickness: number, colour: number): Mesh | null => {
    if (!inked) return null;
    const line = addOutline(mesh, thickness, inkTint(colour));
    outlines.push(line);
    return line;
  };
  /** The ink round the ball and the ears, and round the boots: a copy power recolours them. */
  const bodyInk: Mesh[] = [];
  const bootInk: Mesh[] = [];
  const keepInk = (line: Mesh | null, into: Mesh[]): void => {
    if (line) into.push(line);
  };

  const ballMaterial = keebKerbBallMaterial();
  materials.push(ballMaterial);
  const earMaterial = material(LOOK.bodyShade);
  const earInnerMaterial = material(LOOK.earInner);
  const faceMaterial = material(LOOK.face);
  const cheekMaterial = material(LOOK.cheek);
  const eyeMaterial = material(LOOK.eye);
  const shineMaterial = material(LOOK.eyeShine);
  const mouthMaterial = material(LOOK.mouth);
  const bootMaterial = material(LOOK.boot);
  const cuffMaterial = material(LOOK.bootCuff);
  const stemMaterial = material(LOOK.sproutStem);
  const leafMaterial = material(LOOK.sproutLeaf);

  const root = new Group();
  root.name = 'keebKerb';
  /** Scales body widths to metres. */
  const sized = new Group();
  root.add(sized);
  /** Turns towards the way it is going. */
  const turn = new Group();
  sized.add(turn);
  /** Squashes and puffs, from the feet. */
  const body = new Group();
  turn.add(body);
  /** Nods the whole ball, and everything on it, about the ball's middle. */
  const tilt = new Group();
  body.add(tilt);
  /** Everything on the ball, placed in the body's own coordinates. */
  const head = new Group();
  tilt.add(head);

  // The ball, sitting on its boots.
  const lift = shape.bootHeight * 0.55;
  const centreY = lift + height / 2;
  tilt.position.y = centreY;
  head.position.y = -centreY;
  const ball = new Mesh(geometry(bean ? bean.geometry : keebKerbBallGeometry(options.detail)), ballMaterial);
  ball.name = 'keebKerb:ball';
  ball.position.y = lift;
  head.add(ball);
  keepInk(outline(ball, 0.035, LOOK.bodyShade), bodyInk);

  const sphere = geometry(full ? new SphereGeometry(0.5, 18, 12) : new SphereGeometry(0.5, 10, 7));
  /** How far forward the ball's surface is at height `y`, on its front. */
  const front = (y: number): number => {
    if (bean) return bean.front(y - lift);
    const t = (y - centreY) / (height / 2);
    return 0.5 * Math.sqrt(Math.max(0, 1 - t * t));
  };

  // The cream face patch, bulging just proud of the ball.
  const faceY = lift + height * faceShape.faceY;
  const faceDepth = 0.2;
  const faceZ = front(faceY) - faceDepth * 0.35;
  const facePatch = new Mesh(sphere, faceMaterial);
  facePatch.scale.set(faceShape.faceWidth, faceShape.faceHeight, faceDepth);
  facePatch.position.set(0, faceY, faceZ);
  head.add(facePatch);
  /** How far forward the face patch's own surface is at height `y`, down its middle. */
  const onFace = (y: number): number => {
    const t = (y - faceY) / (faceShape.faceHeight / 2);
    return faceZ + (faceDepth / 2) * Math.sqrt(Math.max(0, 1 - t * t));
  };

  // Eyes: round buttons, each with a shine.
  const eyes: Mesh[] = [];
  const shines: Mesh[] = [];
  const eyeY = faceY + faceShape.faceHeight * 0.14;
  for (const side of [-1, 1]) {
    const eye = new Mesh(sphere, eyeMaterial);
    eye.scale.set(faceShape.eyeWidth, faceShape.eyeHeight, 0.06);
    eye.position.set(side * faceShape.eyeApart, eyeY, onFace(eyeY) - 0.02);
    eye.rotation.y = side * 0.22;
    head.add(eye);
    eyes.push(eye);
    const shine = new Mesh(sphere, shineMaterial);
    shine.scale.set(0.045, 0.045, 0.02);
    shine.position.set(side * faceShape.eyeApart - 0.022, eyeY + 0.03, onFace(eyeY) + 0.008);
    head.add(shine);
    shines.push(shine);
  }

  // Cheeks, low on the face patch.
  const cheeks: Mesh[] = [];
  const cheekY = faceY - faceShape.faceHeight * 0.1;
  for (const side of [-1, 1]) {
    const cheek = new Mesh(sphere, cheekMaterial);
    cheek.scale.set(0.1, 0.06, 0.03);
    cheek.position.set(side * (faceShape.eyeApart + 0.07), cheekY, onFace(cheekY) - 0.035);
    cheek.rotation.y = side * 0.4;
    head.add(cheek);
    cheeks.push(cheek);
  }

  // Mouth: a small smile, opening wide to inhale.
  const mouthY = faceY - faceShape.faceHeight * 0.18;
  const mouth = new Mesh(sphere, mouthMaterial);
  mouth.position.set(0, mouthY, onFace(mouthY) - 0.01);
  head.add(mouth);

  // Long floppy ears, hanging from the top of the head down its sides.
  const ragdoll = options.earPhysics ?? null;
  const earGeometry = ragdoll
    ? null
    : geometry(new CapsuleGeometry(shape.earWidth / 2, shape.earLength - shape.earWidth, full ? 6 : 3, full ? 12 : 8));
  const earInnerGeometry = ragdoll
    ? null
    : geometry(new CapsuleGeometry(shape.earWidth * 0.3, (shape.earLength - shape.earWidth) * 0.8, full ? 4 : 2, full ? 10 : 6));
  const ears: Group[] = [];
  const plainEarParts: Mesh[] = [];
  // Ragdoll ears: the same capsule and inner strip, cut across into
  // EAR_SEGMENTS pieces hinged end to end. Laid out straight, the pieces are
  // exactly the one-piece ear. The spine runs from `earTop` below the pivot;
  // the root segment reaches from the pivot to the first cut.
  const earSpine = (shape.earLength - shape.earWidth) / EAR_SEGMENTS;
  const earTop = shape.earWidth * 0.2;
  const earLengths = Array.from({ length: EAR_SEGMENTS }, (_, k) => (k === 0 ? earTop + earSpine : earSpine));
  /** Ragdoll ears: each ear's joints, its pivot first, and the chain that moves them. */
  const earJoints: Group[][] = [];
  const earChains: EarChain[] = [];
  /** The body the ears stay out of, in the head's coordinates. */
  const earBody: EarBody | null = !ragdoll
    ? null
    : bean
      ? { heights: bean.heights.map((y) => y + lift), radii: bean.radii }
      : {
          heights: Array.from({ length: 65 }, (_, k) => lift + (height * k) / 64),
          radii: Array.from({ length: 65 }, (_, k) => 0.5 * Math.sqrt(Math.max(0, 1 - (-1 + (2 * k) / 64) ** 2))),
        };
  /**
   * How far an ear's middle may sink into her: as far as the approved
   * one-piece ear rests in her side (straight, at its rest spread), and no
   * further. Negative: a sink, not a gap.
   */
  const earMargin = (pivot: Vector3): number => {
    if (!earBody) return 0;
    let sink = 0;
    const along = new Vector3();
    const reach = earLengths.reduce((sum, length) => sum + length, 0);
    for (let k = 0; k <= 40; k++) {
      const s = (reach * k) / 40;
      along.set(pivot.x + Math.sign(pivot.x) * Math.sin(EAR_SPREAD) * s, pivot.y - Math.cos(EAR_SPREAD) * s, pivot.z);
      sink = Math.max(sink, sinkInto(along, earBody));
    }
    return -sink;
  };
  const segmentGeometry = ragdoll ? geometry(new CapsuleGeometry(shape.earWidth / 2, earSpine, full ? 6 : 3, full ? 12 : 8)) : null;
  const innerGeometries = new Map<number, CapsuleGeometry>();
  const innerGeometry = (length: number): CapsuleGeometry => {
    const key = Math.round(length * 1e6);
    let made = innerGeometries.get(key);
    if (!made) {
      made = geometry(new CapsuleGeometry(shape.earWidth * 0.3, length, full ? 4 : 2, full ? 10 : 6));
      innerGeometries.set(key, made);
    }
    return made;
  };
  for (const side of [-1, 1]) {
    const pivot = new Group();
    pivot.name = side < 0 ? 'keebKerb:ear-left' : 'keebKerb:ear-right';
    // Set out on the shoulders of the ball, so they hang outside its round
    // silhouette instead of disappearing behind it.
    if (expressive) {
      const earY = lift + height * LOOK.hero.earY;
      pivot.position.set(side * front(earY) * 0.88, earY, 0.05);
    } else {
      pivot.position.set(side * 0.36, lift + height * 0.84, 0.05);
    }
    if (ragdoll && segmentGeometry && earBody) {
      // The inner strip's ends, below the pivot, as on the one-piece ear.
      const innerMiddle = -shape.earLength / 2 + shape.earWidth * 0.3;
      const innerHalf = (shape.earLength - shape.earWidth) * 0.4;
      const joints: Group[] = [pivot];
      let parent = pivot;
      for (let k = 0; k < EAR_SEGMENTS; k++) {
        /** This joint's height below the pivot, with the ear straight. */
        const jointY = k === 0 ? 0 : -(earTop + k * earSpine);
        if (k > 0) {
          const joint = new Group();
          joint.position.y = -earLengths[k - 1]!;
          parent.add(joint);
          joints.push(joint);
          parent = joint;
        }
        const spineTop = -earTop - k * earSpine;
        const piece = new Mesh(segmentGeometry, earMaterial);
        piece.position.y = spineTop - earSpine / 2 - jointY;
        piece.scale.z = 0.55;
        parent.add(piece);
        keepInk(outline(piece, 0.03, LOOK.bodyShade), bodyInk);
        plainEarParts.push(piece);
        const high = Math.min(innerMiddle + innerHalf, spineTop);
        const low = Math.max(innerMiddle - innerHalf, spineTop - earSpine);
        if (high - low > 1e-6) {
          const inner = new Mesh(innerGeometry(high - low), earInnerMaterial);
          inner.position.set(0, (high + low) / 2 - jointY, shape.earWidth * 0.18);
          inner.scale.z = 0.4;
          parent.add(inner);
          plainEarParts.push(inner);
        }
      }
      earJoints.push(joints);
      earChains.push(new EarChain(earLengths, earBody, earMargin(pivot.position), side));
    } else if (earGeometry && earInnerGeometry) {
      const ear = new Mesh(earGeometry, earMaterial);
      ear.position.y = -shape.earLength / 2 + shape.earWidth * 0.3;
      ear.scale.z = 0.55;
      pivot.add(ear);
      keepInk(outline(ear, 0.03, LOOK.bodyShade), bodyInk);
      const inner = new Mesh(earInnerGeometry, earInnerMaterial);
      inner.position.set(0, ear.position.y, shape.earWidth * 0.18);
      inner.scale.z = 0.4;
      pivot.add(inner);
      plainEarParts.push(ear, inner);
    }
    head.add(pivot);
    ears.push(pivot);
  }
  /** Whether the plain ears are showing; a power's stiff ears hang off the root, so its whole length must clear the body. */
  let plainShown = true;

  // The sprout: a stem and two leaves.
  const sprout = new Group();
  sprout.position.set(0, lift + height - 0.02, 0);
  const stem = new Mesh(geometry(new CylinderGeometry(0.025, 0.035, shape.sproutHeight, full ? 8 : 5)), stemMaterial);
  stem.position.y = shape.sproutHeight / 2;
  sprout.add(stem);
  for (const side of [-1, 1]) {
    const leaf = new Mesh(sphere, leafMaterial);
    leaf.scale.set(shape.sproutLeaf, shape.sproutLeaf * 0.42, shape.sproutLeaf * 0.5);
    leaf.position.set(side * shape.sproutLeaf * 0.45, shape.sproutHeight, 0);
    leaf.rotation.z = side * 0.45;
    sprout.add(leaf);
  }
  head.add(sprout);

  let crown: Group | null = null;
  if (expressive) {
    crown = new Group();
    crown.name = 'keebKerb:crown';
    crown.position.set(0, lift + height - 0.02, 0);
    head.add(crown);
  }

  // Boots, outside the squash so they stay on the ground: a rounded mint toe
  // with a cream cuff round the ankle.
  const cuffGeometry = geometry(
    new CylinderGeometry(shape.bootWidth * 0.42, shape.bootWidth * 0.46, shape.bootHeight * 0.45, full ? 12 : 7),
  );
  const boots: Group[] = [];
  for (const side of [-1, 1]) {
    const boot = new Group();
    boot.position.set(side * 0.19, 0, 0.04);
    const toe = new Mesh(sphere, bootMaterial);
    toe.scale.set(shape.bootWidth, shape.bootHeight * 2, shape.bootLength);
    toe.position.set(0, shape.bootHeight * 0.5, shape.bootLength * 0.12);
    boot.add(toe);
    keepInk(outline(toe, 0.03, LOOK.boot), bootInk);
    const cuff = new Mesh(cuffGeometry, cuffMaterial);
    cuff.position.set(0, shape.bootHeight * 1.05, -shape.bootLength * 0.08);
    boot.add(cuff);
    if (options.boots !== false) turn.add(boot);
    boots.push(boot);
  }

  // ---- what a copy power can change: the game's hero only
  let rig: KeebKerbRig | null = null;
  if (expressive && crown) {
    // Which quarter each vertex of the ball is in, so a power can repaint them
    // in its own colours: read off the approved paint, as the bean is bent.
    const colours = ball.geometry.getAttribute('color');
    const paints = LOOK.quarters.map((hex) => new Color(hex));
    const off = (i: number, paint: Color): number => Math.abs(colours.getX(i) - paint.r) + Math.abs(colours.getY(i) - paint.g) + Math.abs(colours.getZ(i) - paint.b);
    const quarterOf = Uint8Array.from({ length: colours.count }, (_, i) => paints.findIndex((paint) => off(i, paint) < 1e-3));
    const approved: KeebKerbPalette = {
      quarters: LOOK.quarters,
      ear: LOOK.bodyShade,
      earInner: LOOK.earInner,
      boot: LOOK.boot,
      cuff: LOOK.bootCuff,
    };
    let painted = approved;
    const setInk = (lines: readonly Mesh[], colour: number): void => {
      for (const line of lines) (line.material as MeshBasicMaterial).color.setHex(colour);
    };
    rig = {
      frame: sized,
      body,
      middle: centreY,
      height,
      ears,
      earLength: shape.earLength,
      boots,
      sprout,
      earAt(index: number, distance: number): { readonly joint: Object3D; readonly y: number } {
        const joints = earJoints[index];
        if (!joints) return { joint: ears[index]!, y: -distance };
        let start = 0;
        for (let k = 0; k < joints.length; k++) {
          const length = earLengths[k]!;
          if (distance <= start + length || k === joints.length - 1) return { joint: joints[k]!, y: -(distance - start) };
          start += length;
        }
        return { joint: ears[index]!, y: -distance };
      },
      plainEars(visible: boolean): void {
        plainShown = visible;
        for (const part of plainEarParts) part.visible = visible;
      },
      paint(palette: KeebKerbPalette | null): void {
        painted = palette ?? approved;
        for (const [k, paint] of paints.entries()) paint.setHex(painted.quarters[k]!);
        for (let i = 0; i < colours.count; i++) {
          const paint = paints[quarterOf[i]!]!;
          colours.setXYZ(i, paint.r, paint.g, paint.b);
        }
        colours.needsUpdate = true;
        earMaterial.color.setHex(painted.ear);
        earInnerMaterial.color.setHex(painted.earInner);
        bootMaterial.color.setHex(painted.boot);
        cuffMaterial.color.setHex(painted.cuff);
        setInk(bodyInk, inkTint(painted.ear));
        setInk(bootInk, inkTint(painted.boot));
      },
      ink(colour: number | null): void {
        setInk(bodyInk, colour ?? inkTint(painted.ear));
      },
    };
  }

  // ---- the expressive face: the game's hero only
  const acting = expressive
    ? (() => {
        const tongueMaterial = material(LOOK.tongue);
        const eyeArc = geometry(new TorusGeometry(0.065, 0.02, 6, 14, Math.PI));
        const smileArc = geometry(new TorusGeometry(0.07, 0.017, 6, 16, Math.PI));
        const stroke = geometry(new CapsuleGeometry(0.018, 0.085, 3, 6));
        const extraShines: Mesh[] = [];
        const brows: Group[] = [];
        const happyEyes: Mesh[] = [];
        const ouchEyes: Group[] = [];
        for (const side of [-1, 1]) {
          const x = side * faceShape.eyeApart;
          // A second, smaller shine low on the other side: a wet, lively eye.
          const small = new Mesh(sphere, shineMaterial);
          small.scale.set(0.024, 0.024, 0.012);
          small.position.set(x + 0.035, eyeY - 0.045, onFace(eyeY) + 0.006);
          head.add(small);
          extraShines.push(small);
          // A brow, tipped down at the inner end: determined.
          const browY = eyeY + faceShape.eyeHeight * 0.72;
          const brow = new Group();
          brow.position.set(x, browY, onFace(browY) + 0.004);
          brow.rotation.z = side * FACE_BROW;
          const browStroke = new Mesh(stroke, eyeMaterial);
          browStroke.rotation.z = Math.PI / 2;
          brow.add(browStroke);
          head.add(brow);
          brows.push(brow);
          // Happy eyes: closed, curved up.
          const happy = new Mesh(eyeArc, eyeMaterial);
          happy.position.set(x, eyeY - 0.02, onFace(eyeY) + 0.004);
          happy.rotation.y = side * 0.22;
          head.add(happy);
          happyEyes.push(happy);
          // Ouch eyes: squeezed shut, > <.
          const ouch = new Group();
          ouch.position.set(x, eyeY, onFace(eyeY) + 0.004);
          ouch.scale.x = -side;
          for (const up of [1, -1]) {
            const line = new Mesh(stroke, eyeMaterial);
            line.position.set(0, up * 0.026, 0);
            line.rotation.z = Math.PI / 2 - up * 0.55;
            ouch.add(line);
          }
          head.add(ouch);
          ouchEyes.push(ouch);
        }
        const smile = new Mesh(smileArc, mouthMaterial);
        smile.position.set(0, mouthY + 0.035, onFace(mouthY) + 0.004);
        smile.rotation.z = Math.PI;
        head.add(smile);
        const flat = new Mesh(stroke, mouthMaterial);
        flat.position.set(0, mouthY, onFace(mouthY) + 0.004);
        flat.rotation.z = Math.PI / 2;
        flat.scale.set(0.8, 0.7, 0.8);
        head.add(flat);
        const tongue = new Mesh(sphere, tongueMaterial);
        tongue.scale.set(0.07, 0.04, 0.03);
        tongue.position.set(0, mouthY - 0.022, onFace(mouthY) + 0.012);
        head.add(tongue);
        return {
          extraShines,
          brows,
          happyEyes,
          ouchEyes,
          smile,
          flat,
          tongue,
          blinkIn: BLINK_GAP_MIN,
          blinkLeft: 0,
          seed: 0x2f6b9a1d,
        };
      })()
    : null;

  /** Radians it is turned now: with ragdoll ears it swivels to `facing` rather than snapping. */
  let turned = 0;
  // Scratch for posing the ragdoll ears.
  const earRest = new Vector3();
  const earDown = new Vector3();
  const earWind = new Vector3();
  const earLocal = new Vector3();
  const earTurned = new Quaternion();
  const earUnturn = new Quaternion();
  const earDirections = Array.from({ length: EAR_SEGMENTS }, () => new Vector3());

  const figure: KeebKerbFigure = {
    root,
    crown,
    rig,

    setSize(width: number): void {
      sized.scale.setScalar(width);
    },

    pose(pose: KeebKerbPose): void {
      const time = pose.time ?? 0;
      const walk = pose.walk ?? 0;
      const onGround = pose.onGround ?? true;
      const stride = onGround ? Math.max(0, Math.min(1, pose.stride ?? 1)) : 0;
      const puff = pose.puff ?? 0;
      const open = pose.inhale ?? 0;
      const fullness = pose.full ?? 0;
      const dt = Math.min(Math.max(pose.dt ?? 0, 0), 1 / 20);
      // With ragdoll ears, a turn is a quick swivel rather than a snap: the
      // ears swing out from a real turn, and a snap is a jump no frame rate
      // agrees on (a whole turn in one step at 120 fps, spread over four at 30).
      const facingTurn = (pose.facing ?? 0) * TURN;
      turned = ragdoll && dt > 0 ? turned + (facingTurn - turned) * (1 - Math.exp(-dt / TURN_EASE)) : facingTurn;
      turn.rotation.y = turned;

      const puffed = 1 + (shape.puffScale - 1) * puff;
      const breathe = onGround ? Math.sin(time * 3) * 0.02 : 0;
      const squash = (pose.squash ?? 0) * 0.16;
      body.scale.set(
        puffed * (1 + squash + fullness * 0.14),
        puffed * (1 - squash + breathe - fullness * 0.05),
        puffed * (1 + squash * 0.5 + fullness * 0.1),
      );
      // Puffed up, it rises off its boots a little: a balloon on a string.
      body.position.y = puff * 0.12;

      // Ears trail behind the motion (down when rising, up when falling) and
      // spread wide when puffed. Without arms, they do the waving.
      const flop = Math.max(-1, Math.min(1, -(pose.vy ?? 0) / 10));
      const spread = EAR_SPREAD * (1 - Math.max(0, Math.min(1, pose.earDroop ?? 0)));
      if (ragdoll) {
        // Ragdoll: the pose only says where each ear rests; the chain does
        // the trailing, from where the head really went. Posed without a dt,
        // they go straight to rest, trailing as the one-piece ears do.
        head.updateWorldMatrix(true, false);
        const scale = Math.cbrt(Math.abs(sized.matrixWorld.determinant()));
        // Down is down where she stands: her holder's own up, which the game
        // keeps on the local ground (the park is a planet), not the world's.
        if (root.parent) earDown.setFromMatrixColumn(root.parent.matrixWorld, 1).normalize().negate();
        else earDown.set(0, -1, 0); // flat-ok: a figure in no scene at all has only the world's own down
        for (const [index, chain] of earChains.entries()) {
          const side = index === 0 ? -1 : 1;
          const swing = stride === 0 ? 0 : Math.sin(walk * Math.PI * 2 + index) * 0.12 * stride;
          const raise = pose.earRaise?.[index] ?? 0;
          const aim = side * (spread + (dt > 0 ? 0 : flop * 0.5) + puff * 0.45 + raise) + swing;
          earRest.set(Math.sin(aim), -Math.cos(aim), 0);
          earWind.set(-side * 0.4, 0.2, 1).normalize().multiplyScalar(open * ragdoll.earInhaleWind);
          const drive: EarDrive = {
            frame: head.matrixWorld,
            anchor: ears[index]!.position,
            rest: earRest,
            scale,
            down: earDown,
            stiffness: pose.earStiffness ?? 1,
            drag: pose.earDrag ?? 1,
            wind: earWind,
            reach: plainShown ? earLengths[0]! : shape.earLength,
          };
          if (dt > 0) chain.advance(dt, drive, ragdoll);
          else chain.settle(drive);
          chain.directions(drive, earDirections);
          // Each joint turned from hanging straight down to its segment's
          // direction, in its parent's own turned frame.
          earTurned.identity();
          for (const [k, joint] of earJoints[index]!.entries()) {
            earLocal.copy(earDirections[k]!).applyQuaternion(earUnturn.copy(earTurned).invert());
            joint.quaternion.setFromUnitVectors(EAR_HANGS, earLocal.normalize());
            earTurned.multiply(joint.quaternion);
          }
        }
      } else {
        for (const [index, ear] of ears.entries()) {
          const side = index === 0 ? -1 : 1;
          const swing = stride === 0 ? 0 : Math.sin(walk * Math.PI * 2 + index) * 0.12 * stride;
          const raise = acting ? (pose.earRaise?.[index] ?? 0) : 0;
          const aim = side * (spread + flop * 0.5 + puff * 0.45 + raise) + swing;
          ear.rotation.z = aim;
        }
      }

      // Mouth: a smile, or a big round O to inhale.
      const grin = pose.grin ?? 0;
      mouth.scale.set(0.08 + open * 0.15 + grin * 0.09, 0.035 + open * 0.18 + grin * 0.015, 0.04 + open * 0.04);
      for (const cheek of cheeks) cheek.scale.set(0.1 + fullness * 0.05, 0.06 + fullness * 0.03, 0.03);
      // Eyes squint to inhale and close to blink; the shine goes with the lid.
      const lid = 1 - Math.max(0, Math.min(1, pose.blink ?? 0)) * 0.9;
      for (const eye of eyes) eye.scale.y = shape.eyeHeight * (open > 0.5 ? 0.55 : 1) * lid;
      for (const shine of shines) shine.visible = lid > 0.55;
      tilt.rotation.x = pose.nod ?? 0;

      if (acting) {
        const expression = pose.expression ?? 'calm';
        // Blinking of its own, every few seconds.
        let blinking = 0;
        if (dt > 0) {
          acting.blinkIn -= dt;
          if (acting.blinkIn <= 0) {
            acting.seed = (Math.imul(acting.seed, 1664525) + 1013904223) >>> 0;
            acting.blinkIn = BLINK_GAP_MIN + (acting.seed / 0x100000000) * BLINK_GAP_SPREAD;
            acting.blinkLeft = BLINK_TIME;
          }
          if (acting.blinkLeft > 0) {
            acting.blinkLeft = Math.max(0, acting.blinkLeft - dt);
            blinking = Math.sin((1 - acting.blinkLeft / BLINK_TIME) * Math.PI);
          }
        }
        // Dreamy eyes rest half shut, still showing their shine; cross ones
        // narrow, glaring under the brows.
        const lidRest = expression === 'dreamy' ? 0.42 : expression === 'cross' ? FACE_CROSS_LID : 0;
        const shut = Math.max(0, Math.min(1, Math.max(pose.blink ?? 0, blinking, lidRest)));
        const surprised = expression === 'surprised' || open > 0.3;
        const eyesOpen = expression !== 'happy' && expression !== 'ouch' && expression !== 'shy';
        const eyeSize = surprised ? 1.14 : expression === 'gleeful' ? 1.1 : expression === 'full' ? 0.9 : 1;
        for (const eye of eyes) {
          eye.visible = eyesOpen;
          eye.scale.set(faceShape.eyeWidth * eyeSize, faceShape.eyeHeight * eyeSize * (1 - shut * 0.9), 0.06);
        }
        const shiny = eyesOpen && shut < 0.45;
        for (const shine of shines) shine.visible = shiny;
        for (const shine of acting.extraShines) shine.visible = shiny;
        const browed = expression === 'determined' || expression === 'fierce' || expression === 'cross';
        for (const [index, brow] of acting.brows.entries()) {
          brow.visible = browed && eyesOpen;
          brow.rotation.z = (index === 0 ? -1 : 1) * (expression === 'cross' ? FACE_CROSS_BROW : FACE_BROW);
        }
        for (const eye of acting.happyEyes) eye.visible = expression === 'happy' || expression === 'shy';
        for (const eye of acting.ouchEyes) eye.visible = expression === 'ouch';

        // Mouths: an O to inhale, to gasp or to say ouch; a big grin with a
        // tongue when happy; a smile, a smaller smile when determined, and a
        // tight line with puffed cheeks when full.
        const gasp = open > 0.05 || expression === 'surprised';
        const grinning = !gasp && (expression === 'happy' || expression === 'gleeful' || expression === 'fierce');
        const ouch = !gasp && expression === 'ouch';
        const blowing = !gasp && expression === 'puffy';
        mouth.visible = gasp || grinning || ouch || blowing;
        if (expression === 'fierce' && grinning) mouth.scale.set(0.16, 0.055, 0.04);
        else if (expression === 'gleeful' && grinning) mouth.scale.set(0.21 + grin * 0.03, 0.085, 0.04);
        else if (grinning) mouth.scale.set(0.13 + grin * 0.04, 0.08, 0.04);
        else if (ouch) mouth.scale.set(0.06, 0.05, 0.04);
        else if (blowing) mouth.scale.set(0.05, 0.05, 0.04);
        else if (gasp) mouth.scale.set(0.08 + open * 0.15, 0.06 + open * 0.16, 0.04 + open * 0.04);
        acting.tongue.visible = grinning && expression !== 'fierce';
        acting.smile.visible =
          !mouth.visible && (expression === 'calm' || expression === 'cheerful' || expression === 'determined' || expression === 'dreamy' || expression === 'shy');
        acting.smile.scale.setScalar(
          expression === 'determined' ? 0.72 : expression === 'shy' ? 0.6 + grin * 0.2 : expression === 'cheerful' ? FACE_CHEERFUL_SMILE + grin * 0.3 : 1 + grin * 0.3,
        );
        // A tight line when full; a short pout when cross.
        acting.flat.visible = !mouth.visible && (expression === 'full' || expression === 'cross');
        if (expression === 'cross') acting.flat.scale.set(0.5, 0.6, 0.8);
        else acting.flat.scale.set(0.8, 0.7, 0.8);
        const puffedCheeks = Math.max(
          fullness,
          expression === 'full' ? 1 : expression === 'puffy' || expression === 'cross' ? 0.75 : expression === 'shy' ? FACE_SHY_BLUSH : expression === 'dreamy' ? 0.2 : 0,
        );
        for (const cheek of cheeks) {
          cheek.scale.set(0.1 + puffedCheeks * 0.06, 0.06 + puffedCheeks * 0.035, 0.03 + puffedCheeks * 0.02);
        }
      }

      // Boots: a little step each.
      for (const [index, boot] of boots.entries()) {
        boot.position.y = stride === 0 ? 0 : Math.max(0, Math.sin(walk * Math.PI * 2 + index * Math.PI)) * 0.1 * stride;
      }
      sprout.rotation.z = Math.sin(time * 2.4) * 0.12 - (pose.facing ?? 0) * 0.1;
    },

    dispose(): void {
      for (const made of geometries) made.dispose();
      for (const made of materials) made.dispose();
      for (const line of outlines) {
        line.geometry.dispose();
        (line.material as Material).dispose();
      }
    },
  };
  figure.setSize(options.size ?? 1);
  figure.pose({});
  return figure;
}
