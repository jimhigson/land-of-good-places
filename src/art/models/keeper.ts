import { Box3, BufferGeometry, Float32BufferAttribute, Group, InstancedMesh, Mesh, Object3D, Raycaster, Sphere, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import { farLevels, isCloseUp, levelShape } from '../../core/detail';
import { isChristmas } from '../../core/season';
import { visibleBounds } from '../style/measure';
import { bakedBodyMaterial, bakeModel } from '../style/bake';
import { markShared, solid, toonMaterial } from '../style/materials';
import type { Expression } from '../style/faces';
import { createBlinkClock } from '../style/faceLife';
import type { CreatureHandle } from '../style/asset';
import { createKid, HAT_ANCHOR_UP, hangArm, KID_ARM, KID_HAND_DROP, KID_HAND_RADIUS, reachWith } from './kid';
import type { KeeperLook } from './keeperLooks';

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
  readonly look: KeeperLook;
  /** A hat of the hat shop's to wear, on the crown as she wears it. */
  readonly hat?: Object3D;
  /** Their left hand is held up, with something in it. */
  readonly leftHandUp?: boolean;
}

export interface KeeperHandle extends CreatureHandle {
  /** The middle of the hand that is held up, in the body's own frame. */
  readonly handUp: Readonly<Vector3> | null;
  /** Holds the other hand out to her, 0 to 1 of the way. */
  offer(on: number): void;
  /** What a picture of them has to show, over their feet: from the shoulders to the top of the hat, and half the width of it. */
  readonly seen: { readonly from: number; readonly to: number; readonly half: number };
  /** Their eyes, a frame on. */
  blink(dt: number): void;
}

/** A child's clothes as long as a grown-up's: how much wider and longer, and how far up. */
const TRUNK = { wide: 1.1, tall: 1.62, up: 0.18 } as const;
const HEAD_SIZE = 0.72;
/** The middle of their head, metres. */
export const KEEPER_HEAD_HEIGHT = 1.78;
/** The foot of what a picture of them has to show: their shoulders, metres. */
const SHOULDERS = 1.35;
const HIP = { out: 0.17, up: 0.72 } as const;
/** How much longer a leg is than a child's, metres. */
const LONGER_LEG = HIP.up - 0.36;
const SHOULDER = { out: KID_ARM.out * TRUNK.wide - 0.02, up: 1.35 } as const;
/** Shoulder to hand, metres, and how much bigger than a child's the hand is. */
const ARM_LONG = 0.56;
const HAND = 1.05;
const ARM = ARM_LONG / KID_HAND_DROP;
/** As far as any part of them reaches from the line they turn on, metres. */
export const KEEPER_REACH = 0.85;

/** Where a hand is, for the one at +X: at rest before them, held up with something in it, and held out over the counter to her. */
const AT_REST: Readonly<Vector3> = new Vector3(0.26, 1.16, 0.46);
const HELD_UP: Readonly<Vector3> = new Vector3(0.8, 1.6, 0.26);
const HELD_OUT: Readonly<Vector3> = new Vector3(0.2, 1.32, 0.9);

const shapes = new Map<string, BufferGeometry>();
function shapeOf(key: string, build: () => Object3D): BufferGeometry {
  let shape = shapes.get(key);
  if (!shape) shapes.set(key, (shape = markShared(farLevels(bakeModel(build()).body))));
  return shape;
}

/** An arm like a child's, as long as theirs; both are drawn at once, {@link ARM} times the size. */
function buildArm({ shirt, skin }: KeeperLook): Object3D {
  const arm = new Group();
  const hung = new Group();
  hangArm(hung, 1, toonMaterial(shirt), toonMaterial(skin));
  const [sleeve, hand] = hung.children as [Object3D, Object3D];
  const long = ARM_LONG / KID_HAND_DROP;
  const lengthen = new Group();
  lengthen.scale.set(HAND, long, HAND);
  lengthen.add(sleeve);
  const wrist = new Group();
  wrist.position.y = -ARM_LONG + KID_HAND_DROP * HAND;
  wrist.scale.setScalar(HAND);
  wrist.add(hand);
  arm.add(lengthen, wrist);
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
      const out = (last = hit ? 1 - hit.distance : last) + 0.022;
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
  const face = part('facePatch');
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

  const key = `${JSON.stringify(look)}:${options.hat ? 'hat' : ''}`;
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
    if (look.beret !== undefined && !isChristmas()) crown.add(beret(look.beret));
    whole.add(all);
    return whole;
  }), bakedBodyMaterial()));
  headMesh.name = 'shopkeeper:head';
  head.add(headMesh);

  const bodyMesh = solid(new Mesh(shapeOf(`body:${key}`, () => {
    const whole = new Group();
    const trunk = new Group();
    const clothes = ['torso', 'collar', 'hem'].map(part);
    trunk.add(...clothes);
    trunk.updateMatrixWorld(true);
    const cloth = toonMaterial(look.apron);
    const apron = new Mesh(apronOver(clothes), cloth);
    const tie = new Mesh(new TorusGeometry(0.335, 0.026, 5, 20), cloth);
    tie.rotation.x = Math.PI / 2;
    tie.scale.set(1.06, 0.95, 1);
    tie.position.y = 0.555;
    trunk.add(apron, tie);
    trunk.scale.set(TRUNK.wide, TRUNK.tall, TRUNK.wide);
    trunk.position.y = TRUNK.up;
    whole.add(trunk);
    const trousers = toonMaterial(look.trousers);
    const hips = new Mesh(new SphereGeometry(1, 14, 7), trousers);
    hips.scale.set(0.355, 0.21, 0.31);
    hips.position.y = HIP.up - 0.05;
    whole.add(hips);
    for (const [side, tag] of [[-1, 'l'], [1, 'r']] as const) {
      const hip = new Group();
      hip.position.set(side * HIP.out, HIP.up, 0);
      const long = new Group();
      long.scale.set(1.25, 1 + LONGER_LEG / 0.28, 1.25);
      const leg = part(`leg-upper-${tag}`) as Mesh;
      leg.material = trousers;
      long.add(leg);
      const ankle = new Group();
      ankle.position.y = -LONGER_LEG;
      ankle.add(part(`foot-${tag}`));
      hip.add(long, ankle);
      whole.add(hip);
    }
    return whole;
  }), bakedBodyMaterial()));
  bodyMesh.name = 'shopkeeper:body';
  body.add(bodyMesh);

  // At the shoulder, and never drawn: what the two in the one mesh are placed by.
  const shoulders = [-1, 1].map((side) => {
    const shoulder = new Object3D();
    shoulder.position.set(side * SHOULDER.out, SHOULDER.up, 0);
    shoulder.scale.setScalar(ARM);
    return shoulder;
  });
  const armMesh = solid(new InstancedMesh(shapeOf(`arm:${look.shirt}:${look.skin}`, () => buildArm(look)), bakedBodyMaterial(), 2));
  armMesh.name = 'shopkeeper:arms';
  body.add(armMesh);
  const goal = new Vector3();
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
  pose(-1, AT_REST, AT_REST, 0);
  const handUp = options.leftHandUp ? new Vector3() : null;
  if (handUp) pose(1, HELD_UP, HELD_UP, 0, handUp);
  else pose(1, AT_REST, AT_REST, 0);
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

  const clock = createBlinkClock();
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
    offer: (on) => pose(handUp ? -1 : 1, AT_REST, HELD_OUT, on),
    blink: (dt) => show(clock.expressionFor(dt, resting)),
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
