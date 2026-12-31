import { Box3, BufferGeometry, CapsuleGeometry, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh, Mesh, type MeshToonMaterial, Object3D, Raycaster, Sphere, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import { farLevels, isCloseUp, levelShape } from '../../core/detail';
import { simplifyWithin } from '../../core/instancedLod';
import { isChristmas } from '../../core/season';
import { visibleBounds } from '../style/measure';
import { bakedBodyMaterial, bakeModel } from '../style/bake';
import { markShared, showSoon, solid, toonMaterial } from '../style/materials';
import { SPEECH_SHAPES, type Expression } from '../style/faces';
import { createBlinkClock, createTalk } from '../style/faceLife';
import type { CreatureHandle } from '../style/asset';
import { createKid, HAT_ANCHOR_UP, hangArm, KID_ARM, KID_HAND_DROP, KID_HAND_RADIUS, reachWith, SKULL_RADIUS } from './kid';
import type { KeeperLook } from './keeperLooks';

/** A thick coat, over them instead of the shirt and the apron (`keeperClothes.ts`). */
export interface KeeperCoat {
  /** Tells one coat from another. */
  readonly key: string;
  /** In metres, their feet at the origin. */
  readonly body: () => Object3D;
  /** In metres, hanging down from the shoulder. */
  readonly sleeve: () => Object3D;
}

/**
 * **Whoever runs a shop: a grown-up made of a child** (`kid.ts`), whose head,
 * face, hair, arms, legs and clothes they have, a bit taller and with a smaller
 * head for their size, in an apron of their stall's colour. Who each of them is
 * is `keeperLooks.ts`'s.
 *
 * Drawn in four: the body, the head, the face on it and both arms at once.
 * In metres, their feet at the origin, facing +Z.
 */
export interface KeeperOptions {
  readonly coat?: KeeperCoat;
  /** How much of their own colour they show in the shade: there is a lamp in their stall. */
  readonly lamp?: number;
  readonly look: KeeperLook;
  /** A hat of the hat shop's to wear, on the crown as she wears it. */
  readonly hat?: Object3D;
  /** Their left hand is held up, with something in it. */
  readonly leftHandUp?: boolean;
  /** They have something to say: the shapes their mouth makes are uploaded with them, not as they speak. */
  readonly speaks?: boolean;
}

export interface KeeperHandle extends CreatureHandle {
  /** The middle of the hand that is held up, in the body's own frame. */
  readonly handUp: Readonly<Vector3> | null;
  /** Holds the other hand out to her, 0 to 1 of the way. */
  offer(on: number): void;
  /** Waves to her with the hand at −X: `on`, how far up it is, 0 to 1; `swing`, to and fro, −1 to 1. */
  wave(on: number, swing: number): void;
  /** What a picture of them has to show, over their feet: from the shoulders to the top of the hat, and half the width of it. */
  readonly seen: { readonly from: number; readonly to: number; readonly half: number };
  /** Their eyes and mouth, a frame on: `saying`, the words they have up. */
  face(dt: number, saying: string | null): void;
}

/** A child's clothes as long as a grown-up's: how much wider and longer, and how far up. */
const TRUNK = { wide: 1.1, tall: 1.62, up: 0.18 } as const;
const HEAD_SIZE = 0.72;
/** The middle of their head, metres. */
export const KEEPER_HEAD_HEIGHT = 1.78;
/** The foot of what a picture of them has to show: their shoulders, metres. */
const SHOULDERS = 1.35;
const HIP = { out: 0.17, up: 0.72 } as const;
/** How much longer a leg is than a child's, metres, and down to the ankle. */
const LONGER_LEG = HIP.up - 0.36;
const LEG = HIP.up - 0.12;
const SHOULDER = { out: KID_ARM.out * TRUNK.wide - 0.02, up: 1.35 } as const;
/** Shoulder to hand, metres, and how much bigger than a child's the hand is. */
const ARM_LONG = 0.56;
const HAND = 1.05;
const ARM = ARM_LONG / KID_HAND_DROP;

/** Where a hand is, for the one at +X: at rest before them, held up with something in it, and held out over the counter to her. */
const AT_REST: Readonly<Vector3> = new Vector3(0.26, 1.16, 0.46);
/** In a coat their hands are further out, and further apart, as round a bucket. */
const AT_REST_COATED: Readonly<Vector3> = new Vector3(0.33, 1.08, 0.5);
const HELD_UP: Readonly<Vector3> = new Vector3(0.8, 1.6, 0.26);
const HELD_OUT: Readonly<Vector3> = new Vector3(0.2, 1.32, 0.9);
/** Waving: up beside their head, and how far it goes to and fro. */
const WAVING: Readonly<Vector3> = new Vector3(0.6, 1.78, 0.42);
const WAVES = 0.14;

/** How far any part of their shape may stand from a child's, metres of the child's: hers is for a head that fills the screen. */
const THINNED = 0.01;

const shapes = new Map<string, BufferGeometry>();
function shapeOf(key: string, build: () => Object3D): BufferGeometry {
  let shape = shapes.get(key);
  if (!shape) {
    const whole = build();
    whole.traverse((node) => {
      if (node instanceof Mesh) node.geometry = simplifyWithin(node.geometry, THINNED) ?? node.geometry;
    });
    shapes.set(key, (shape = markShared(farLevels(bakeModel(whole).body))));
  }
  return shape;
}

/** What a child's `part` is, with the corners a thing half hidden needs: a ring round them, a ball, or a limb. */
function plainer(part: Object3D, as: 'ring' | 'ball' | 'limb'): Object3D {
  const mesh = part as Mesh;
  mesh.geometry.computeBoundingBox();
  const { x, y, z } = mesh.geometry.boundingBox!.getSize(new Vector3()).divideScalar(2);
  const middle = mesh.geometry.boundingBox!.getCenter(new Vector3());
  // A ring lies in its own shape's X and Y, and the part turns it down round them.
  const shape =
    as === 'ball' ? new SphereGeometry(1, 10, 6).scale(x, y, z)
    : as === 'limb' ? new CapsuleGeometry(x, 2 * (y - x), 2, 9)
    : new TorusGeometry(x - z, z, 4, 12).scale(1, y / x, 1);
  mesh.geometry = shape.translate(middle.x, middle.y, middle.z);
  return mesh;
}

/** `part` without what of it is out of sight inside something else: where it is over `to`, or under `from`, up it. */
function between(part: Object3D, from: number, to: number): Object3D {
  const mesh = part as Mesh;
  const shape = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  const at = shape.getAttribute('position');
  const seen: number[] = [];
  for (let i = 0; i < at.count; i += 3) {
    const up = [0, 1, 2].map((k) => at.getY(i + k) * mesh.scale.y + mesh.position.y);
    if (up.some((y) => y > from) && up.some((y) => y < to)) seen.push(i, i + 1, i + 2);
  }
  shape.setIndex(seen);
  mesh.geometry = shape;
  return mesh;
}

/** An arm like a child's, as long as theirs; both are drawn at once, {@link ARM} times the size. */
function buildArm({ shirt, skin }: KeeperLook, coat?: KeeperCoat): Object3D {
  const arm = new Group();
  const hung = new Group();
  hangArm(hung, 1, toonMaterial(shirt), toonMaterial(skin));
  const [sleeve, hand] = [plainer(hung.children[0]!, 'limb'), plainer(hung.children[1]!, 'ball')];
  const long = ARM_LONG / KID_HAND_DROP;
  const lengthen = new Group();
  lengthen.scale.set(HAND, long, HAND);
  lengthen.add(sleeve);
  const wrist = new Group();
  wrist.position.y = -ARM_LONG + KID_HAND_DROP * HAND;
  wrist.scale.setScalar(HAND);
  wrist.add(hand);
  arm.add(coat ? coat.sleeve() : lengthen, wrist);
  const drawn = new Group();
  arm.scale.setScalar(1 / ARM);
  drawn.add(arm);
  return drawn;
}

/** An apron over what they have on: a bib that widens to a skirt. Each point of it is felt for on the clothes beneath. */
let apronShape: BufferGeometry | null = null;
function apronOver(clothes: readonly Object3D[]): BufferGeometry {
  if (apronShape) return apronShape;
  const ray = new Raycaster();
  const from = new Vector3();
  const inward = new Vector3();
  /** Up them, in a child's metres, and how far round to each side. */
  const rows = [[0.3, 1.25], [0.4, 1.3], [0.5, 1.25], [0.565, 1.15], [0.6, 0.62], [0.68, 0.56], [0.74, 0.5]] as const;
  const across = 8;
  const points: number[] = [];
  const faces: number[] = [];
  let last = 0.36;
  rows.forEach(([y, half], row) => {
    for (let i = 0; i <= across; i += 1) {
      const round = -half + (i / across) * 2 * half;
      inward.set(-Math.sin(round), 0, -Math.cos(round));
      from.copy(inward).multiplyScalar(-1).setY(y);
      ray.set(from, inward);
      const hit = ray.intersectObjects(clothes as Object3D[], false)[0];
      const out = (last = hit ? 1 - hit.distance : last) + 0.032;
      points.push(-inward.x * out, y, -inward.z * out);
      if (row && i) {
        const at = row * (across + 1) + i;
        const under = at - across - 1;
        faces.push(under - 1, under, at, under - 1, at, at - 1);
      }
    }
  });
  const shape = new BufferGeometry();
  shape.setAttribute('position', new Float32BufferAttribute(points, 3));
  shape.setIndex(faces);
  shape.computeVertexNormals();
  return (apronShape = shape);
}

/** A painter's beret, on the crown of a child's head. */
function beret(colour: number): Object3D {
  const cloth = toonMaterial(colour);
  const hat = new Group();
  const top = new Mesh(new SphereGeometry(0.5, 14, 6, 0, Math.PI * 2, 0, Math.PI * 0.6), cloth);
  top.scale.set(1.3, 0.66, 1.3);
  const nub = new Mesh(new SphereGeometry(0.06, 8, 5), cloth);
  nub.position.y = 0.35;
  hat.add(top, nub);
  hat.position.set(0.08, HAT_ANCHOR_UP - 0.1, 0.02);
  hat.rotation.z = -0.2;
  return hat;
}

/** A shopkeeper. Where they look is `world/KeeperFaces.ts`'s. */
export function createKeeper(options: KeeperOptions): KeeperHandle {
  const { look } = options;

  const root = new Group();
  root.name = 'shopkeeper';
  const stand = new Group();
  stand.name = 'shopkeeper:stand';
  root.add(stand);
  const body = new Group();
  // They turn to whoever is near (`world/KeeperFaces.ts`): the park's static
  // passes leave a node with `userData`, and all under it, alone.
  body.userData.turns = true;
  stand.add(body);

  const kid = createKid({
    skin: look.skin,
    hair: look.hair,
    hairStyle: look.hairStyle,
    eyeColour: look.eyes,
    outfit: look.shirt,
    shoe: look.shoe,
    backpack: false,
    facePatch: true,
    ...(options.hat && { seasonalHat: false as const }),
  });
  const part = (name: string): Object3D => kid.root.getObjectByName(name)!;
  const face = part('facePatch') as Mesh;
  const crown = part('crown');

  const head = new Group();
  head.position.y = KEEPER_HEAD_HEIGHT;
  head.userData.turns = true;
  body.add(head);
  const worn = new Group();
  worn.scale.setScalar(HEAD_SIZE);
  worn.rotation.copy(crown.rotation);
  head.add(worn);
  worn.add(face);

  const key = `${JSON.stringify(look)}:${options.hat ? 'hat' : ''}:${options.coat?.key ?? ''}`;
  const rest = options.coat ? AT_REST_COATED : AT_REST;
  const headMesh = solid(new Mesh(shapeOf(`head:${key}`, () => {
    const whole = new Group();
    const all = new Group();
    all.scale.setScalar(HEAD_SIZE);
    // With the crown go the parts of the hair that hang from it.
    all.add(crown);
    // Nobody is as near to them as her own picture is to her.
    crown.traverse((node) => {
      if (node instanceof Mesh && isCloseUp(node.geometry)) node.geometry = levelShape(node.geometry, 1);
    });
    // The top of it is under their hair.
    between(crown.getObjectByName('skull')!, -Infinity, SKULL_RADIUS * 0.55);
    if (look.beret !== undefined && !isChristmas()) crown.add(beret(look.beret));
    whole.add(all);
    return whole;
  }), bakedBodyMaterial(options.lamp)));
  headMesh.name = 'shopkeeper:head';
  head.add(headMesh);

  const bodyMesh = solid(new Mesh(shapeOf(`body:${key}`, () => {
    const whole = new Group();
    if (options.coat) whole.add(options.coat.body());
    else {
      const trunk = new Group();
      const clothes = [between(part('torso'), 0.36, 0.84), part('collar'), plainer(part('hem'), 'ring')];
      trunk.add(...clothes);
      trunk.updateMatrixWorld(true);
      const cloth = toonMaterial(look.apron);
      const apron = new Mesh(apronOver(clothes), cloth);
      const tie = new Mesh(new TorusGeometry(0.352, 0.034, 3, 12), cloth);
      tie.rotation.x = Math.PI / 2; // flat-ok: round their own waist
      tie.scale.set(1.06, 0.95, 1);
      tie.position.y = 0.555;
      trunk.add(apron, tie);
      trunk.scale.set(TRUNK.wide, TRUNK.tall, TRUNK.wide);
      trunk.position.y = TRUNK.up;
      whole.add(trunk);
    }
    const trousers = toonMaterial(look.trousers);
    const hips = new Mesh(new SphereGeometry(1, 10, 4), trousers);
    hips.scale.set(0.355, 0.21, 0.31);
    hips.position.y = HIP.up - 0.05;
    whole.add(hips);
    for (const [side, tag] of [[-1, 'l'], [1, 'r']] as const) {
      const hip = new Group();
      hip.position.set(side * HIP.out, HIP.up, 0);
      // Both ends of a trouser leg are out of sight: in the hips, and in the shoe.
      const leg = new Mesh(new CylinderGeometry(0.15, 0.14, LEG, 8, 1, true), trousers);
      leg.position.y = -LEG / 2;
      const ankle = new Group();
      ankle.position.y = -LONGER_LEG;
      ankle.add(plainer(part(`foot-${tag}`), 'ball'));
      hip.add(leg, ankle);
      whole.add(hip);
    }
    return whole;
  }), bakedBodyMaterial(options.lamp)));
  bodyMesh.name = 'shopkeeper:body';
  body.add(bodyMesh);

  // At the shoulder, and never drawn: what the two in the one mesh are placed by.
  const shoulders = [-1, 1].map((side) => {
    const shoulder = new Object3D();
    shoulder.position.set(side * SHOULDER.out, SHOULDER.up, 0);
    shoulder.scale.setScalar(ARM);
    return shoulder;
  });
  const armMesh = solid(new InstancedMesh(shapeOf(`arm:${look.shirt}:${look.skin}:${options.coat?.key ?? ''}`, () => buildArm(look, options.coat)), bakedBodyMaterial(options.lamp), 2));
  armMesh.name = 'shopkeeper:arms';
  body.add(armMesh);
  const goal = new Vector3();
  const waving = new Vector3();
  /** The one at `side`, `on` of the way from `from` to `to`. */
  const pose = (side: -1 | 1, from: Readonly<Vector3>, to: Readonly<Vector3>, on: number, hand?: Vector3): void => {
    const index = side < 0 ? 0 : 1;
    const shoulder = shoulders[index]!;
    goal.lerpVectors(from, to, on);
    goal.x *= side;
    reachWith(shoulder, goal, 1, hand);
    shoulder.updateMatrix();
    armMesh.setMatrixAt(index, shoulder.matrix);
    armMesh.instanceMatrix.needsUpdate = true;
  };
  pose(-1, rest, rest, 0);
  const handUp = options.leftHandUp ? new Vector3() : null;
  if (handUp) pose(1, HELD_UP, HELD_UP, 0, handUp);
  else pose(1, rest, rest, 0);
  // Round all that they do, so they are not left out of the picture half way.
  armMesh.boundingSphere = new Sphere(new Vector3(0, SHOULDER.up, 0), SHOULDER.out + ARM_LONG + KID_HAND_RADIUS * HAND);

  if (options.hat) {
    const fitted = new Group();
    fitted.position.y = HAT_ANCHOR_UP;
    fitted.add(options.hat);
    worn.add(fitted);
  }

  const { bottom, top } = visibleBounds(body);
  stand.position.y = -bottom;
  const { min, max } = new Box3().setFromObject(head);

  if (options.speaks) {
    const skin = face.material as MeshToonMaterial;
    showSoon(skin, (['blink', ...SPEECH_SHAPES] as const).flatMap((shape) => {
      kid.setExpression(shape);
      return skin.map ?? [];
    }));
    kid.setExpression('neutral');
  }
  const clock = createBlinkClock();
  const talk = createTalk();
  let resting: Expression = 'neutral';
  let showing: Expression = 'neutral';
  const show = (next: Expression): void => {
    if (next !== showing) kid.setExpression((showing = next));
  };

  return {
    root,
    body,
    head,
    handUp,
    offer: (on) => pose(handUp ? -1 : 1, rest, HELD_OUT, on),
    wave: (on, swing) => pose(-1, rest, waving.copy(WAVING).setX(WAVING.x + swing * WAVES), on),
    face: (dt, saying) => show(clock.expressionFor(dt, talk.expressionFor(dt, saying, resting))),
    limbs: null,
    seen: { from: SHOULDERS, to: top - bottom + 0.02, half: Math.max(max.x, -min.x) + 0.02 },
    height: top - bottom,
    setExpression: (name: Expression) => show((resting = name)),
    // Shopkeepers never walk, but the contract says every creature can, and a
    // gentle bob on the spot is exactly what `applyWalk` produces at low speed.
    setWalkPhase: (phase: number, speed: number) => {
      body.position.y = Math.abs(Math.sin(phase * Math.PI * 2)) * 0.03 * speed;
    },
  };
}
