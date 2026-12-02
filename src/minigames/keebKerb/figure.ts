import {
  type BufferGeometry,
  CapsuleGeometry,
  CylinderGeometry,
  Group,
  type Material,
  Mesh,
  SphereGeometry,
} from 'three';
import { checkerSphereGeometry } from '../../art/style/checkerSphere';
import { addOutline, inkTint, toonMaterial } from '../../art/style/materials';
import { KEEB_KERB_LOOK as LOOK } from './look';

/**
 * **Keeb-Kerb's 3D figure — the one builder** (issue #791).
 *
 * The game (`hero.ts`), the exclusive keychain and the Keeb-Kerb pet (#799)
 * all draw Keeb-Kerb with this, so there is one figure, not three that
 * drift apart. Every colour and proportion comes from `look.ts`.
 *
 * **Boot-safe.** It imports only three.js, `look.ts` and the park's shared
 * `art/style` (materials, checkerSphere), never the game, so the keychain and
 * the pet (both built at boot) can use it without pulling in the game's chunk.
 * It must stay out of `check:boot-chunk`'s `LAZY_MODULES`.
 *
 * Three levels of reuse:
 * - {@link keebKerbBallGeometry} and {@link keebKerbBallMaterial}: just the
 *   checked ball, for anyone who builds the rest themselves.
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
}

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
  /** 0..1: how wide the mouth is open, to inhale. */
  readonly inhale?: number;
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
}

export interface KeebKerbFigure {
  readonly root: Group;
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

/**
 * **The checked ball**: 1 body width wide and `bodyHeight` tall, bottom at
 * y = 0, its face side towards +Z. Non-indexed, with a per-face `color`
 * attribute: each triangle is checkA or checkB by the square of the
 * checkerboard it falls in. Normals are the sphere's own, so it shades round.
 *
 * The checks are `art/style/checkerSphere.ts`'s (the one owner of the
 * pattern): whole multiples of segments per check, so every triangle lies
 * wholly inside one square and the edges are crisp, with no texture. The
 * parity rule is `(floor(u * checksAround) + floor(v * checksAround / 2)) % 2`,
 * from the sphere's own uv (`u` around, `v` top to bottom): 0 is checkA.
 *
 * The caller owns the geometry and disposes it.
 */
export function keebKerbBallGeometry(detail: KeebKerbDetail = 'full'): BufferGeometry {
  const height = LOOK.shape.bodyHeight;
  const ball = checkerSphereGeometry(0.5, LOOK.shape.checksAround, [LOOK.checkA, LOOK.checkB], detail === 'full' ? 3 : 2);
  // Squash to bodyHeight (normals follow, renormalised) and stand it on y = 0.
  ball.scale(1, height, 1);
  ball.translate(0, height / 2, 0);
  return ball;
}

/**
 * **The checked ball's material**: the park's toon material, white, with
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
  const height = shape.bodyHeight;
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const outlines: Mesh[] = [];
  const geometry = <T extends BufferGeometry>(made: T): T => {
    geometries.push(made);
    return made;
  };
  const material = (colour: number): Material => {
    const made = toonMaterial(colour);
    materials.push(made);
    return made;
  };
  const inked = options.outlines ?? true;
  const outline = (mesh: Mesh, thickness: number, colour: number): void => {
    if (inked) outlines.push(addOutline(mesh, thickness, inkTint(colour)));
  };

  const checkMaterial = keebKerbBallMaterial();
  materials.push(checkMaterial);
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
  const ball = new Mesh(geometry(keebKerbBallGeometry(options.detail)), checkMaterial);
  ball.position.y = lift;
  head.add(ball);
  outline(ball, 0.035, LOOK.bodyShade);

  const sphere = geometry(full ? new SphereGeometry(0.5, 18, 12) : new SphereGeometry(0.5, 10, 7));
  /** How far forward the ball's surface is at height `y`, on its front. */
  const front = (y: number): number => {
    const t = (y - centreY) / (height / 2);
    return 0.5 * Math.sqrt(Math.max(0, 1 - t * t));
  };

  // The cream face patch, bulging just proud of the checks.
  const faceY = lift + height * shape.faceY;
  const faceDepth = 0.2;
  const faceZ = front(faceY) - faceDepth * 0.35;
  const facePatch = new Mesh(sphere, faceMaterial);
  facePatch.scale.set(shape.faceWidth, shape.faceHeight, faceDepth);
  facePatch.position.set(0, faceY, faceZ);
  head.add(facePatch);
  /** How far forward the face patch's own surface is at height `y`, down its middle. */
  const onFace = (y: number): number => {
    const t = (y - faceY) / (shape.faceHeight / 2);
    return faceZ + (faceDepth / 2) * Math.sqrt(Math.max(0, 1 - t * t));
  };

  // Eyes: round buttons, each with a shine.
  const eyes: Mesh[] = [];
  const shines: Mesh[] = [];
  const eyeY = faceY + shape.faceHeight * 0.14;
  for (const side of [-1, 1]) {
    const eye = new Mesh(sphere, eyeMaterial);
    eye.scale.set(shape.eyeWidth, shape.eyeHeight, 0.06);
    eye.position.set(side * shape.eyeApart, eyeY, onFace(eyeY) - 0.02);
    eye.rotation.y = side * 0.22;
    head.add(eye);
    eyes.push(eye);
    const shine = new Mesh(sphere, shineMaterial);
    shine.scale.set(0.045, 0.045, 0.02);
    shine.position.set(side * shape.eyeApart - 0.022, eyeY + 0.03, onFace(eyeY) + 0.008);
    head.add(shine);
    shines.push(shine);
  }

  // Cheeks, low on the face patch.
  const cheeks: Mesh[] = [];
  const cheekY = faceY - shape.faceHeight * 0.1;
  for (const side of [-1, 1]) {
    const cheek = new Mesh(sphere, cheekMaterial);
    cheek.scale.set(0.1, 0.06, 0.03);
    cheek.position.set(side * (shape.eyeApart + 0.07), cheekY, onFace(cheekY) - 0.035);
    cheek.rotation.y = side * 0.4;
    head.add(cheek);
    cheeks.push(cheek);
  }

  // Mouth: a small smile, opening wide to inhale.
  const mouthY = faceY - shape.faceHeight * 0.18;
  const mouth = new Mesh(sphere, mouthMaterial);
  mouth.position.set(0, mouthY, onFace(mouthY) - 0.01);
  head.add(mouth);

  // Long floppy ears, hanging from the top of the head down its sides.
  const earGeometry = geometry(
    new CapsuleGeometry(shape.earWidth / 2, shape.earLength - shape.earWidth, full ? 6 : 3, full ? 12 : 8),
  );
  const earInnerGeometry = geometry(
    new CapsuleGeometry(shape.earWidth * 0.3, (shape.earLength - shape.earWidth) * 0.8, full ? 4 : 2, full ? 10 : 6),
  );
  const ears: Group[] = [];
  for (const side of [-1, 1]) {
    const pivot = new Group();
    // Set out on the shoulders of the ball, so they hang outside its round
    // silhouette instead of disappearing behind it.
    pivot.position.set(side * 0.36, lift + height * 0.84, 0.05);
    const ear = new Mesh(earGeometry, earMaterial);
    ear.position.y = -shape.earLength / 2 + shape.earWidth * 0.3;
    ear.scale.z = 0.55;
    pivot.add(ear);
    outline(ear, 0.03, LOOK.bodyShade);
    const inner = new Mesh(earInnerGeometry, earInnerMaterial);
    inner.position.set(0, ear.position.y, shape.earWidth * 0.18);
    inner.scale.z = 0.4;
    pivot.add(inner);
    head.add(pivot);
    ears.push(pivot);
  }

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
    outline(toe, 0.03, LOOK.boot);
    const cuff = new Mesh(cuffGeometry, cuffMaterial);
    cuff.position.set(0, shape.bootHeight * 1.05, -shape.bootLength * 0.08);
    boot.add(cuff);
    turn.add(boot);
    boots.push(boot);
  }

  const figure: KeebKerbFigure = {
    root,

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
      turn.rotation.y = (pose.facing ?? 0) * TURN;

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
      for (const [index, ear] of ears.entries()) {
        const side = index === 0 ? -1 : 1;
        const swing = stride === 0 ? 0 : Math.sin(walk * Math.PI * 2 + index) * 0.12 * stride;
        ear.rotation.z = side * (spread + flop * 0.5 + puff * 0.45) + swing;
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
