import {
  CapsuleGeometry,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  type Material,
  SphereGeometry,
  Vector2,
  type BufferGeometry,
} from 'three';
import { addOutline, inkTint, toonMaterial } from '../../art/style/materials';
import { KEEB_KERB_LOOK as LOOK } from './look';

/**
 * **Keeb-Kerb, built from primitives** — every colour and proportion read from
 * `look.ts`, which the keychain reads too.
 *
 * The model is one body width wide; the game scales it to the collision box.
 * It faces +Z (the camera) and turns towards whichever way it is walking, a
 * three-quarter view, so the face is always on screen.
 */

export interface HeroPose {
  /** -1 or 1. */
  readonly facing: number;
  /** Seconds, for the idle bob and the walk cycle. */
  readonly time: number;
  /** 0..1, how far into a walk stride (speed-scaled by the caller). */
  readonly walk: number;
  /** Metres per second, up positive. Flops the ears. */
  readonly vy: number;
  readonly onGround: boolean;
  /** 0..1, eased by the caller: how puffed up she is. */
  readonly puff: number;
  /** 0..1, eased: how wide the mouth is open to inhale. */
  readonly inhale: number;
  /** 0..1, eased: cheeks full of a swallowed friend. */
  readonly full: number;
  /** True for a frame on and off while she blinks after a bump. */
  readonly hidden: boolean;
  /** 0..1, a happy squash after landing or for the goal dance. */
  readonly squash: number;
}

export interface HeroModel {
  readonly root: Group;
  /** Body widths to metres: set once by the game. */
  setSize(width: number): void;
  pose(pose: HeroPose): void;
  dispose(): void;
}

/** The gumdrop's outline: wider at the bottom, a dome on top, a flat-ish foot. */
function bodyProfile(): Vector2[] {
  const height = LOOK.shape.bodyHeight;
  const flare = LOOK.shape.bodyFlare;
  const centre = height * 0.42;
  const below = height * 0.42;
  const above = height * 0.58;
  const points: Vector2[] = [];
  const steps = 22;
  for (let i = 0; i <= steps; i++) {
    const angle = -Math.PI / 2 + (Math.PI * i) / steps;
    const s = Math.sin(angle);
    const c = Math.max(0, Math.cos(angle));
    // A squarer curve under the middle, so it stands on a flat bottom.
    const squareness = s < 0 ? 2 / 3.2 : 1;
    const y = s < 0 ? centre - below * Math.pow(-s, squareness) : centre + above * s;
    const radius = 0.5 * Math.pow(c, squareness) * (1 + flare * (0.5 - y / height));
    points.push(new Vector2(Math.max(0, radius), y));
  }
  return points;
}

/** The body's radius at height `y` (body widths): where the face sits on its front. */
function radiusAt(profile: readonly Vector2[], y: number): number {
  for (let i = 1; i < profile.length; i++) {
    const a = profile[i - 1]!;
    const b = profile[i]!;
    if ((a.y <= y && b.y >= y) || (a.y >= y && b.y <= y)) {
      const t = (y - a.y) / (b.y - a.y || 1);
      return a.x + (b.x - a.x) * t;
    }
  }
  return 0.3;
}

export function createHero(): HeroModel {
  const shape = LOOK.shape;
  const height = shape.bodyHeight;
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const geometry = <T extends BufferGeometry>(made: T): T => {
    geometries.push(made);
    return made;
  };
  const material = (colour: number) => {
    const made = toonMaterial(colour);
    materials.push(made);
    return made;
  };

  const bodyMaterial = material(LOOK.body);
  const shadeMaterial = material(LOOK.bodyShade);
  const bellyMaterial = material(LOOK.belly);
  const cheekMaterial = material(LOOK.cheek);
  const eyeMaterial = material(LOOK.eye);
  const shineMaterial = material(LOOK.eyeShine);
  const mouthMaterial = material(LOOK.mouth);
  const limbMaterial = material(LOOK.limb);
  const earInnerMaterial = material(LOOK.earInner);
  const stemMaterial = material(LOOK.sproutStem);
  const leafMaterial = material(LOOK.sproutLeaf);

  const root = new Group();
  root.name = 'keebKerb:hero';
  /** Scales body widths to metres. */
  const sized = new Group();
  root.add(sized);
  /** Turns to face the way she walks. */
  const turn = new Group();
  sized.add(turn);
  /** Squashes and puffs, from the feet. */
  const body = new Group();
  turn.add(body);

  const profile = bodyProfile();
  const bodyMesh = new Mesh(geometry(new LatheGeometry(profile, 28)), bodyMaterial);
  body.add(bodyMesh);
  const outlines: Mesh[] = [addOutline(bodyMesh, 0.035, inkTint(LOOK.body))];

  const sphere = geometry(new SphereGeometry(0.5, 18, 12));
  const front = (y: number): number => radiusAt(profile, y);

  // Belly patch.
  const belly = new Mesh(sphere, bellyMaterial);
  belly.scale.set(0.58, 0.46, 0.16);
  belly.position.set(0, height * 0.3, front(height * 0.3) - 0.06);
  body.add(belly);

  // Eyes: tall ovals, each with a shine.
  const eyes: Mesh[] = [];
  for (const side of [-1, 1]) {
    const eyeY = height * 0.6;
    const eye = new Mesh(sphere, eyeMaterial);
    eye.scale.set(shape.eyeWidth, shape.eyeHeight, 0.08);
    eye.position.set(side * 0.15, eyeY, front(eyeY) - 0.03);
    eye.rotation.y = side * 0.28;
    body.add(eye);
    eyes.push(eye);
    const shine = new Mesh(sphere, shineMaterial);
    shine.scale.set(0.05, 0.065, 0.03);
    shine.position.set(side * 0.15 - 0.025, eyeY + 0.06, front(eyeY) + 0.01);
    body.add(shine);
  }

  // Cheeks.
  const cheeks: Mesh[] = [];
  for (const side of [-1, 1]) {
    const cheekY = height * 0.45;
    const cheek = new Mesh(sphere, cheekMaterial);
    cheek.scale.set(0.15, 0.085, 0.05);
    cheek.position.set(side * 0.3, cheekY, front(cheekY) * 0.86);
    cheek.rotation.y = side * 0.62;
    body.add(cheek);
    cheeks.push(cheek);
  }

  // Mouth: a small smile, opening wide to inhale.
  const mouthY = height * 0.44;
  const mouth = new Mesh(sphere, mouthMaterial);
  mouth.position.set(0, mouthY, front(mouthY) - 0.01);
  body.add(mouth);

  // Floppy ears, hanging from the top of the head and swinging out.
  const earGeometry = geometry(new CapsuleGeometry(shape.earWidth / 2, shape.earLength - shape.earWidth, 6, 12));
  const earInnerGeometry = geometry(
    new CapsuleGeometry(shape.earWidth * 0.3, (shape.earLength - shape.earWidth) * 0.8, 4, 10),
  );
  const ears: Group[] = [];
  for (const side of [-1, 1]) {
    const pivot = new Group();
    pivot.position.set(side * 0.24, height * 0.88, -0.02);
    const ear = new Mesh(earGeometry, shadeMaterial);
    ear.position.y = -shape.earLength / 2 + shape.earWidth * 0.3;
    ear.scale.z = 0.55;
    pivot.add(ear);
    outlines.push(addOutline(ear, 0.03, inkTint(LOOK.bodyShade)));
    const inner = new Mesh(earInnerGeometry, earInnerMaterial);
    inner.position.set(0, ear.position.y, shape.earWidth * 0.18);
    inner.scale.z = 0.4;
    pivot.add(inner);
    body.add(pivot);
    ears.push(pivot);
  }

  // The sprout: a stem and two leaves.
  const sprout = new Group();
  sprout.position.set(0, height - 0.02, 0);
  const stem = new Mesh(geometry(new CylinderGeometry(0.025, 0.035, shape.sproutHeight, 8)), stemMaterial);
  stem.position.y = shape.sproutHeight / 2;
  sprout.add(stem);
  for (const side of [-1, 1]) {
    const leaf = new Mesh(sphere, leafMaterial);
    leaf.scale.set(shape.sproutLeaf, shape.sproutLeaf * 0.42, shape.sproutLeaf * 0.5);
    leaf.position.set(side * shape.sproutLeaf * 0.45, shape.sproutHeight, 0);
    leaf.rotation.z = side * 0.45;
    sprout.add(leaf);
  }
  body.add(sprout);

  // Stubby arms.
  const arms: Mesh[] = [];
  for (const side of [-1, 1]) {
    const arm = new Mesh(sphere, limbMaterial);
    arm.scale.set(0.2, 0.17, 0.2);
    arm.position.set(side * 0.5, height * 0.36, 0.04);
    body.add(arm);
    arms.push(arm);
  }

  // Boots, outside the squash so they stay on the ground.
  const boots: Mesh[] = [];
  for (const side of [-1, 1]) {
    const boot = new Mesh(sphere, limbMaterial);
    boot.scale.set(0.3, 0.17, 0.36);
    boot.position.set(side * 0.2, 0.06, 0.06);
    turn.add(boot);
    boots.push(boot);
    outlines.push(addOutline(boot, 0.03, inkTint(LOOK.limb)));
  }

  let size = 1;

  return {
    root,

    setSize(width: number): void {
      size = width;
      sized.scale.setScalar(width);
    },

    pose(pose: HeroPose): void {
      root.visible = !pose.hidden;
      void size;
      // Three-quarter view, turned towards the way she is going.
      turn.rotation.y = pose.facing * 0.62;

      const puff = pose.puff;
      const puffed = 1 + (shape.puffScale - 1) * puff;
      const breathe = pose.onGround ? Math.sin(pose.time * 3) * 0.02 : 0;
      const squash = pose.squash * 0.16;
      const full = pose.full;
      body.scale.set(
        puffed * (1 + squash + full * 0.14),
        puffed * (1 - squash + breathe - full * 0.05),
        puffed * (1 + squash * 0.5 + full * 0.1),
      );
      // Puffed up, she rises off her boots a little, a balloon on a string.
      body.position.y = puff * 0.12;

      // Ears: trail behind the motion — down when rising, up when falling,
      // out wide when puffed.
      const flop = Math.max(-1, Math.min(1, -pose.vy / 10));
      for (const [index, ear] of ears.entries()) {
        const side = index === 0 ? -1 : 1;
        const swing = pose.onGround ? Math.sin(pose.walk * Math.PI * 2 + index) * 0.12 : 0;
        ear.rotation.z = side * (0.45 + flop * 0.55 + puff * 0.5) + swing;
      }

      // Mouth: a smile, or a big round O to inhale.
      const open = pose.inhale;
      mouth.scale.set(0.09 + open * 0.16, 0.04 + open * 0.2, 0.04 + open * 0.04);
      for (const cheek of cheeks) cheek.scale.set(0.15 + full * 0.06, 0.085 + full * 0.04, 0.05);
      for (const eye of eyes) eye.scale.y = shape.eyeHeight * (open > 0.5 ? 0.55 : 1);

      // Arms out wide when puffed, a little swing when walking.
      for (const [index, arm] of arms.entries()) {
        const side = index === 0 ? -1 : 1;
        const swing = pose.onGround ? Math.sin(pose.walk * Math.PI * 2 + index * Math.PI) * 0.06 : 0;
        arm.position.y = height * (0.36 + puff * 0.12) + swing;
        arm.position.x = side * (0.5 + puff * 0.08);
      }
      // Boots: a little step each.
      for (const [index, boot] of boots.entries()) {
        const step = pose.onGround ? Math.max(0, Math.sin(pose.walk * Math.PI * 2 + index * Math.PI)) * 0.1 : 0;
        boot.position.y = 0.06 + step;
      }
      sprout.rotation.z = Math.sin(pose.time * 2.4) * 0.12 - pose.facing * 0.1;
      void outlines;
    },

    dispose(): void {
      for (const made of geometries) made.dispose();
      for (const made of materials) made.dispose();
      for (const outline of outlines) {
        outline.geometry.dispose();
        (outline.material as Material).dispose();
      }
    },
  };
}
