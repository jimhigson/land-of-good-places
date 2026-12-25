import {
  BoxGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  type Material,
  Mesh,
  type MeshToonMaterial,
  Shape,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { addOutline, inkTint, toonMaterial } from '../../art/style/materials';
import type { LevelTheme } from './levels';
import { ABILITY, type Ability } from './abilities';
import { createTrinket, type Trinket, type TrinketKit } from './trinkets';
import type { ModelThing } from '../../ui/thingIcon';

/**
 * Everything in a level that moves or changes: the gentle enemies, the berries,
 * the star blocks, the flags, the goal and the spat star. Built from shared
 * geometry, so a level's worth costs geometry once.
 *
 * The enemies are ours too: a **Mumble** is a round little dumpling in a leaf
 * cap that potters back and forth, and a **Flutter** is one with wings. They
 * are never cross — they bump you gently and that is all. The ones that carry
 * a copy ability are dressed in its colour and wear its trinket instead of a
 * leaf cap (`trinkets.ts`): Bubbo, Zippit, Leafling and Boinker.
 */

/** Owns every geometry and material made here, for one `dispose`. */
export class PropKit {
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: Material[] = [];

  readonly sphere = this.geometry(new SphereGeometry(0.5, 16, 12));
  readonly smallSphere = this.geometry(new SphereGeometry(0.5, 10, 8));
  readonly blockGeometry = this.geometry(new RoundedBoxGeometry(0.96, 0.96, 1.1, 3, 0.12));
  readonly starGeometry = this.geometry(starGeometry(0.5, 0.22, 0.18));
  readonly poleGeometry = this.geometry(new CylinderGeometry(0.05, 0.06, 2.4, 8));
  readonly flagGeometry = this.geometry(new BoxGeometry(0.9, 0.55, 0.06));

  readonly star = this.toon(0xffd84d);
  readonly starFace = this.toon(0xffffff);
  readonly blockSide = this.toon(0xffb84d);
  readonly pole = this.toon(0xffffff);
  readonly flagWaiting = this.toon(0xc9c3d9);
  readonly flagReached = this.toon(0xff7fb6);

  geometry<T extends BufferGeometry>(made: T): T {
    this.geometries.push(made);
    return made;
  }

  toon(colour: number, emissive?: number): MeshToonMaterial {
    const made = emissive === undefined ? toonMaterial(colour) : toonMaterial(colour, { emissive, emissiveIntensity: 0.6 });
    this.materials.push(made);
    return made;
  }

  own(material: Material): void {
    this.materials.push(material);
  }

  dispose(): void {
    for (const made of this.geometries) made.dispose();
    for (const made of this.materials) made.dispose();
  }
}

/** A five-pointed star, extruded, centred on the origin, facing +Z. */
export function starGeometry(outer: number, inner: number, depth: number): ExtrudeGeometry {
  const shape = new Shape();
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = Math.PI / 2 + (i * Math.PI) / 5;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  geometry.translate(0, 0, -depth / 2);
  return geometry;
}

// ------------------------------------------------------------------ enemies

export interface EnemyModel {
  readonly root: Group;
  /** The body, which squashes and turns. */
  readonly body: Group;
  readonly wings: readonly Mesh[];
  readonly flyer: boolean;
  /** The copy ability's trinket on its head, or null for a plain one. */
  readonly trinket: Trinket | null;
}

/** A Mumble (walker) or a Flutter (flyer), in the level's colours. */
export function createEnemy(
  kit: PropKit,
  theme: LevelTheme,
  flyer: boolean,
  materials: EnemyMaterials,
  ability: Ability | null = null,
  trinkets: TrinketKit | null = null,
): EnemyModel {
  const root = new Group();
  const body = new Group();
  root.add(body);

  const colour = ability ? ABILITY[ability].colour : theme.enemy;
  const dumpling = new Mesh(kit.sphere, ability ? kit.toon(colour) : materials.body);
  dumpling.scale.set(0.88, 0.74, 0.8);
  dumpling.position.y = 0.38;
  body.add(dumpling);
  const outline = addOutline(dumpling, 0.04, inkTint(colour));
  kit.own(outline.material as Material);
  kit.geometry(outline.geometry);

  let trinket: Trinket | null = null;
  if (ability && trinkets) {
    // What it has on its head is what she gets.
    trinket = createTrinket(trinkets, ability);
    trinket.root.position.set(0.04, 0.7, 0);
    trinket.root.scale.setScalar(1.15);
    trinket.root.rotation.z = -0.2;
    body.add(trinket.root);
  } else {
    // A leaf cap, tipped jauntily.
    const cap = new Mesh(kit.sphere, materials.accent);
    cap.scale.set(0.5, 0.16, 0.42);
    cap.position.set(0.06, 0.76, 0);
    cap.rotation.z = -0.3;
    body.add(cap);
  }

  // The face sits on the dumpling's surface (an ellipsoid 0.44 × 0.37 × 0.40
  // about y = 0.38, whose front is 0.366 out at the eyes and 0.311 at the
  // cheeks): set any deeper and it is swallowed by the body, as it once was.
  for (const side of [-1, 1]) {
    const eye = new Mesh(kit.smallSphere, materials.eye);
    eye.scale.set(0.09, 0.15, 0.06);
    eye.position.set(side * 0.15, 0.46, 0.36);
    body.add(eye);
    const cheek = new Mesh(kit.smallSphere, materials.cheek);
    cheek.scale.set(0.12, 0.06, 0.04);
    cheek.position.set(side * 0.27, 0.33, 0.305);
    cheek.rotation.y = side * 0.5;
    body.add(cheek);
  }

  const wings: Mesh[] = [];
  if (flyer) {
    for (const side of [-1, 1]) {
      const wing = new Mesh(kit.sphere, materials.wing);
      wing.scale.set(0.42, 0.24, 0.1);
      wing.position.set(side * 0.46, 0.55, -0.05);
      body.add(wing);
      wings.push(wing);
    }
  } else {
    for (const side of [-1, 1]) {
      const foot = new Mesh(kit.smallSphere, materials.accent);
      foot.scale.set(0.22, 0.12, 0.24);
      foot.position.set(side * 0.2, 0.05, 0.06);
      root.add(foot);
    }
  }
  return { root, body, wings, flyer, trinket };
}

export interface EnemyMaterials {
  readonly body: Material;
  readonly accent: Material;
  readonly eye: Material;
  readonly cheek: Material;
  readonly wing: Material;
}

export function enemyMaterials(kit: PropKit, theme: LevelTheme): EnemyMaterials {
  return {
    body: kit.toon(theme.enemy),
    accent: kit.toon(theme.enemyAccent),
    eye: kit.toon(0x3b2a4a),
    cheek: kit.toon(0xff9bb3),
    wing: kit.toon(0xffffff),
  };
}

// ------------------------------------------------------------------ things

/**
 * **The berry pill's picture is a berry** (`ui/thingIcon.ts`): the very
 * {@link createBerry} the levels hang up, in its daytime pink.
 */
export const BERRY_THING: ModelThing = {
  kind: 'model',
  id: 'keebKerb:berry',
  build: () => {
    const kit = new PropKit();
    return { root: createBerry(kit, kit.toon(0xff6fae), kit.toon(0x6cc35a)), dispose: () => kit.dispose() };
  },
  view: { yaw: 0.3, pitch: 0.2 },
};

/** A berry: a round fruit with a leaf. Glows a little at night. */
export function createBerry(kit: PropKit, fruit: Material, leaf: Material): Group {
  const root = new Group();
  const ball = new Mesh(kit.sphere, fruit);
  ball.scale.setScalar(0.42);
  root.add(ball);
  const top = new Mesh(kit.smallSphere, leaf);
  top.scale.set(0.2, 0.08, 0.14);
  top.position.set(0.05, 0.22, 0);
  top.rotation.z = 0.4;
  root.add(top);
  return root;
}

/** A star block: a golden box with a white star on its face. */
export function createStarBlock(kit: PropKit): Group {
  const root = new Group();
  const box = new Mesh(kit.blockGeometry, kit.blockSide);
  root.add(box);
  const face = new Mesh(kit.starGeometry, kit.starFace);
  face.scale.setScalar(0.7);
  face.position.z = 0.56;
  root.add(face);
  return root;
}

export interface FlagModel {
  readonly root: Group;
  readonly flag: Mesh;
}

/** A checkpoint: a pole and a flag that runs up it, pink, when she touches it. */
export function createFlag(kit: PropKit): FlagModel {
  const root = new Group();
  const pole = new Mesh(kit.poleGeometry, kit.pole);
  pole.position.y = 1.2;
  root.add(pole);
  const knob = new Mesh(kit.smallSphere, kit.star);
  knob.scale.setScalar(0.22);
  knob.position.y = 2.45;
  root.add(knob);
  const flag = new Mesh(kit.flagGeometry, kit.flagWaiting);
  flag.position.set(0.47, 0.6, 0);
  root.add(flag);
  return { root, flag };
}

/** The goal: a rainbow archway with a big star turning on top. */
export function createGoal(kit: PropKit, rainbow: readonly Material[]): { root: Group; star: Mesh } {
  const root = new Group();
  const band = 0.22;
  for (const [index, material] of rainbow.entries()) {
    const radius = 2.1 - index * band;
    const arch = new Mesh(kit.geometry(new TorusGeometry(radius, band / 2, 8, 28, Math.PI)), material);
    root.add(arch);
  }
  const star = new Mesh(kit.starGeometry, kit.star);
  star.scale.setScalar(1.4);
  star.position.y = 2.9;
  root.add(star);
  return { root, star };
}

/** The rainbow's colours, outermost first. */
export const RAINBOW = [0xff8fa3, 0xffb86b, 0xffe066, 0x8fe39a, 0x87c9ff, 0xc9a9ff] as const;
