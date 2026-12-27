import { CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type Object3D } from 'three';
import { isChristmas } from '../../core/season';
import { PALETTE } from '../style/bridge';
import { ART } from '../style/artPalette';
import { visibleBounds } from '../style/measure';
import { addOutline, solid, toonMaterial } from '../style/materials';
import { sharedFacePatch } from '../style/sharedFace';
import type { Expression } from '../style/faces';
import { blob, type CreatureHandle } from '../style/asset';
import { HAT_ANCHOR_UP, SKULL_RADIUS } from './kid';
import { createSantaHat } from './santaHat';

/**
 * The friendly blob who runs a shop.
 *
 * Not a `createKid()`: seven kids behind seven counters would be roughly 240
 * draw calls and thirty-five face canvases for characters who never leave a
 * two-metre alcove and are visible from the waist up. This is the same house
 * style — squashed spheres, painted face, ink outlines, head wider than the
 * body — in eight meshes, with one face texture set shared by all seven.
 *
 * Origin at the feet, facing +Z, so it stands behind a counter with
 * `keeper.root.position.set(x, 0, z)` and nothing else.
 */
export interface KeeperOptions {
  /** Apron / body colour. Give each shop its own accent. */
  readonly colour: number;
  /** Hair-tuft colour. */
  readonly hair?: number;
  readonly skin?: number;
  /** A hat of the hat shop's to wear in place of the cap, fitted as it fits her: its origin on the crown. */
  readonly hat?: Object3D;
  /** Their left hand is held up, with something in it. */
  readonly leftHandUp?: boolean;
}

export interface KeeperHandle extends CreatureHandle {
  /** Both hands, so a shop can wave one. Instanced, hence one group. */
  readonly hands: Group;
}

/** The middle of a left hand held up, in the body's own frame: clear of the head, so what is in it is too. */
export const KEEPER_HAND_UP = new Vector3(0.5, 0.98, 0.14);

const HAND_GEOMETRY = new CylinderGeometry(0.085, 0.085, 0.16, 10);

/** A shopkeeper. Where they look is `world/KeeperFaces.ts`'s. */
export function createKeeper(options: KeeperOptions): KeeperHandle {
  const { colour, hair = PALETTE.hair, skin = PALETTE.skin } = options;

  const root = new Group();
  root.name = 'shopkeeper';
  // A keeper is a legless bust: nothing is modelled below the bottom of the
  // apron, which the torso puts 99 mm up. That is not origin-at-the-feet, and
  // the moment one stands anywhere but behind a counter it hovers. `stand`
  // carries the correction, measured at the end of this function — it cannot go
  // on `body`, whose `position.y` is the shopkeeper's bob, nor on `root`, which
  // the contract leaves to the caller.
  const stand = new Group();
  stand.name = 'shopkeeper:stand';
  root.add(stand);
  const body = new Group();
  // They turn to whoever is near (`world/KeeperFaces.ts`): the park's static
  // passes leave a node with `userData`, and all under it, alone.
  body.userData.turns = true;
  stand.add(body);

  const skinMat = toonMaterial(skin);

  // Tall enough to be seen. A kiosk counter top is at 1.02 m, so a keeper any
  // shorter than this is a hat floating behind a plank.
  const torso = blob(0.35, toonMaterial(colour), [1, 1.15, 0.92]);
  torso.position.y = 0.52;
  body.add(torso);
  addOutline(torso, 0.016);

  const hands = new Group();
  body.add(hands);
  const handMesh = new InstancedMesh(HAND_GEOMETRY, skinMat, 2);
  handMesh.castShadow = false;
  handMesh.receiveShadow = true;
  const matrix = new Matrix4();
  const rotation = new Quaternion();
  const axis = new Vector3(0, 0, 1);
  const scale = new Vector3(1, 1, 1);
  const position = new Vector3();
  [-1, 1].forEach((side, index) => {
    rotation.setFromAxisAngle(axis, side * 0.5);
    position.set(side * 0.37, 0.62, 0.1);
    if (side > 0 && options.leftHandUp) {
      position.copy(KEEPER_HAND_UP);
      rotation.identity();
    }
    matrix.compose(position, rotation, scale);
    handMesh.setMatrixAt(index, matrix);
  });
  handMesh.instanceMatrix.needsUpdate = true;
  hands.add(handMesh);

  const head = new Group();
  head.position.y = 1.06;
  head.userData.turns = true;
  body.add(head);

  const skullR = 0.32;
  const skull = blob(skullR, skinMat, [1, 0.95, 0.97]);
  head.add(skull);
  addOutline(skull, 0.016);

  // One asymmetric tuft, so the head is not a perfect circle in silhouette.
  const tuft = blob(0.13, toonMaterial(hair), [1.5, 0.72, 1]);
  tuft.position.set(0.05, 0.29, -0.03);
  tuft.rotation.z = -0.3;
  head.add(tuft);

  const cap = solid(
    new Mesh(new CylinderGeometry(0.2, 0.22, 0.11, 10), toonMaterial(ART.cream)),
  );
  cap.position.set(-0.02, 0.3, 0.02);
  cap.rotation.z = 0.12;
  if (options.hat) {
    const fitted = new Group();
    // As big for this head as it is for hers, and down as far.
    fitted.scale.setScalar(skullR / SKULL_RADIUS);
    fitted.position.y = (HAT_ANCHOR_UP / SKULL_RADIUS) * skullR;
    fitted.add(options.hat);
    head.add(fitted);
    tuft.visible = false;
  } else if (isChristmas()) {
    // Everybody's December hat instead of the shop's cap, down over the tuft.
    const santa = createSantaHat(2 * skullR);
    santa.position.y = 0.2;
    head.add(santa);
    tuft.visible = false;
  } else {
    head.add(cap);
  }

  const face = sharedFacePatch('keeper', {
    radius: skullR,
    size: 256,
    spreadX: 1.7,
    spreadY: 1.7,
    tilt: 0.04,
    eyeY: 0.45,
    eyeGap: 0.42,
    eyeW: 0.12,
    eyeH: 0.155,
    mouth: 'smile',
    mouthW: 0.075,
    mouthDrop: 0.2,
    blush: ART.blush,
    blushStyle: 'soft',
    blushR: 0.095,
  });
  head.add(face.mesh);

  // Both halves of the contract, from the same measurement: drop the bust onto
  // the floor, and report the height it actually built rather than the
  // hand-written 1.42 it had been claiming against a real 1.456.
  const { bottom, top } = visibleBounds(body);
  stand.position.y = -bottom;

  return {
    root,
    body,
    head,
    hands,
    limbs: null,
    height: top - bottom,
    setExpression: (name: Expression) => face.setExpression(name),
    // Shopkeepers never walk, but the contract says every creature can, and a
    // gentle bob on the spot is exactly what `applyWalk` produces at low speed.
    setWalkPhase: (phase: number, speed: number) => {
      body.position.y = Math.abs(Math.sin(phase * Math.PI * 2)) * 0.03 * speed;
    },
  };
}
