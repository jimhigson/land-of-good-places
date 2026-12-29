import { BackSide, CircleGeometry, Color, ConeGeometry, DirectionalLight, Group, HemisphereLight, InstancedMesh, Light, MathUtils, Matrix4, Mesh, PerspectiveCamera, Quaternion, Scene, SphereGeometry, Vector3 } from 'three';
import type { KidHandle } from '../../art/models/kid';
import { hasWalk, type AssetHandle } from '../../art/style/asset';
import type { Expression } from '../../art/style/faces';
import { toonMaterial } from '../../art/style/materials';
import { PALETTE } from '../../core/palette';
import { biteAt, EAT_BITES } from '../../ui/chime';
import type { KeebKerbGlbFigure } from '../keebKerb/glbFigure';
import type { KeebKerbMouth } from '../keebKerb/mouth';
import { biggestThatFits, boxOf, cornersOf } from './fits';
import { holdOut, reachOut, shouldersOf } from './hands';
import { createDinnerProps } from './props';
import { AT, CLOTH_FLIGHT, type Flight, flights, LINED_UP, type Menu, mouthFor, mouthOpen, swell, through } from './script';
import { cameraShot } from './shots';
import { SEAT_HEIGHT, STOOL_HEIGHT, TABLE_HEIGHT } from './sizes';

/**
 * **The dinner as it is seen**: his room, the feast, him, her and her pets, and
 * where all of them are at any moment of `script.ts`. No page and no save here,
 * so `test/keebDinnerFits.test.ts` measures the very dinner she watches.
 */

const ROOM_RADIUS = 5.6;
/** She sits on one side of the table, he stands on his stool at the other, both turned a little to the camera. */
const HER_X = -2.15;
const HIS_X = 2.05;
const TO_CAMERA = 0.4;
/** How wide he is, metres, before dinner, and how much bigger after. */
const HIS_WIDTH = 1.4;
const GROWS = 0.4;
/** He turns this much more to the camera to eat, so his open mouth is seen. */
const TURNS = 0.4;
const DISH_SCALE = 1.12;
/** Round the table: how far out the dishes stand, and her plate. */
const DISH_RING = 1.02;
/** Room for this many of her pets, behind the table where they are seen. */
export const PET_SPOTS = [
  [-1.15, -2.15],
  [0.35, -2.4],
  [-2.75, -1.75],
] as const;
const STREAKS = 16;

const ONE: Readonly<Vector3> = new Vector3(1, 1, 1);
/** The tablecloth, gathered up as it is sucked in. */
const BUNCHED: Readonly<Vector3> = new Vector3(0.36, 1.3, 0.4);
/** Where his hand goes from his shoulder, in his own frame: out with the biscuit, and to his mouth. */
const HELD_UP: Readonly<Vector3> = new Vector3(0.6, 0.3, 0.74);
const TO_HIS_MOUTH: Readonly<Vector3> = new Vector3(-0.5, 0.32, 0.9);
/** After it is all over: the last of it is held until the curtain is down. */
const AFTER = AT.end + 9;

interface Guest {
  readonly handle: AssetHandle;
  readonly x: number;
  readonly z: number;
  face: Expression | null;
}

/** Who comes to dinner, already dressed, and what there is. The stage lets go of them all when it is taken down. */
export interface DinnerParty {
  readonly him: KeebKerbGlbFigure;
  readonly her: KidHandle;
  readonly guests: readonly AssetHandle[];
  readonly menu: Menu;
}

export interface DinnerStage {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  /** Over his head, in the world, for what he says. */
  readonly crown: Vector3;
  readonly mouth: KeebKerbMouth;
  readonly flights: readonly Flight[];
  /** All he eats and when, in order, the tablecloth last. */
  readonly eaten: readonly { readonly thing: Group; readonly flight: Flight; readonly small: number }[];
  readonly her: KidHandle;
  /** Her half of the biscuit. */
  readonly hers: Group;
  /** Everything as it is `at` seconds in; `dt` since it was last asked. */
  pose(at: number, dt: number): void;
  /** Only him, close to, his mouth opening slowly and shutting again. */
  tryMouth(at: number, dt: number): void;
  resize(width: number, height: number): void;
  dispose(): void;
}

export function stageDinner({ him, her, guests: pets, menu }: DinnerParty): DinnerStage {
  const scene = new Scene();
  scene.background = new Color(PALETTE.keebPlaster);
  const camera = new PerspectiveCamera(40, 1, 0.1, 60);
  const props = createDinnerProps();
  const spare: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(made: T): T => {
    spare.push(made);
    return made;
  };

  // ---- the room
  scene.add(new HemisphereLight(PALETTE.ambientDay, PALETTE.wood, 1.25));
  const key = new DirectionalLight(PALETTE.sunDay, 1.9);
  key.position.set(-3, 7, 6);
  scene.add(key);
  const fire = new DirectionalLight(PALETTE.fairyWarm, 0.6);
  fire.position.set(6, 2, -3);
  scene.add(fire);
  const wall = new Mesh(own(new SphereGeometry(ROOM_RADIUS, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2)), own(toonMaterial(PALETTE.keebPlasterLight, { side: BackSide, glow: 0.4 })));
  // Taller than it is round, and the floor runs on towards us: a phone held
  // upright looks in from outside, and must not see past the edges.
  wall.scale.y = 1.7;
  const floor = new Mesh(own(new CircleGeometry(ROOM_RADIUS * 4, 40)), own(toonMaterial(PALETTE.woodLight)));
  floor.rotation.x = -Math.PI / 2; // flat-ok: the floor of a room that is its own scene
  scene.add(wall, floor);
  const put = (name: string, x: number, y: number, z: number, yaw = 0): Group => {
    const thing = props.make(name);
    thing.position.set(x, y, z);
    thing.rotation.y = yaw;
    scene.add(thing);
    return thing;
  };
  /** Against the wall, `bearing` round from the back, facing in. */
  const onWall = (name: string, bearing: number, y: number, from: number): Group => put(name, Math.sin(bearing) * from, y, -Math.cos(bearing) * from, -bearing);
  put('rug', 0, 0, 0);
  put('table', 0, 0, 0);
  put('chair', HER_X - 0.05, 0, 0, Math.PI / 2 - TO_CAMERA);
  put('stool', HIS_X, 0, 0);
  onWall('oven', 0.62, 0, 4.3);
  onWall('window', -0.42, 1.25, 5.25);
  onWall('shelf', -1.12, 1.9, 4.95);
  onWall('shelf', 0.08, 2.35, 4.75);
  put('beam', 0, 4.5, -1.2);
  const lamp = put('lamp', 0.1, 4.5, -1.2);

  // ---- the feast
  const top = TABLE_HEIGHT + 0.03;
  const cloth = put('cloth', 0, 0, 0);
  const plateAt = new Vector3(-1.02, top, 0.12);
  const plate = put('plate', plateAt.x, top, plateAt.z);
  const laid: Morsel[] = [];
  const lay = (name: string, x: number, y: number, z: number, yaw: number): void => {
    const thing = put(name, x, y, z, yaw);
    thing.scale.setScalar(DISH_SCALE);
    laid.push(morsel(thing));
  };
  menu.round.forEach((dish, i) => {
    const round = ((i + 1) / 8) * Math.PI * 2;
    lay(dish, -Math.cos(round) * DISH_RING, top, Math.sin(round) * DISH_RING, i * 0.7);
  });
  lay(menu.middle, 0.05, top, 0, 0.3);
  lay(menu.hers, plateAt.x, top + 0.04, plateAt.z, 0);
  const clothes = morsel(cloth, BUNCHED);
  /** In the order he eats them: the smallest first, and hers last. */
  const roomy = { across: 0.4, up: 0.3 };
  const need = (one: Morsel): number => -biggestThatFits(one.corners, one.middle, roomy, 9);
  const hersToo = laid.pop()!;
  const feast = [...laid.sort((a, b) => need(a) - need(b)), hersToo];
  const going = flights(feast.length);

  // ---- him
  him.setSize(HIS_WIDTH);
  him.root.position.set(HIS_X, STOOL_HEIGHT + 0.05, 0);
  him.root.rotation.y = -Math.PI / 2 + TO_CAMERA;
  scene.add(him.root);
  const { mouth } = him;
  const hisArm = him.root.getObjectByName('keebKerb-arm-L')!;
  const hisHand = him.root.getObjectByName('keebKerb-hand-L')!;
  const hisArmAtRest = hisArm.quaternion.clone();

  // ---- her
  her.root.rotation.y = Math.PI / 2 - TO_CAMERA;
  scene.add(her.root);
  her.root.updateMatrixWorld(true);
  const hips = her.limbs.leftLeg.getWorldPosition(new Vector3()).y;
  const herSeat = SEAT_HEIGHT - hips + 0.12;
  her.root.position.set(HER_X, herSeat, 0);
  const shoulders = shouldersOf(her.limbs);
  let herFace: Expression | null = null;

  // ---- her pets
  const guests = pets.map((handle, i): Guest => {
    const [x, z] = PET_SPOTS[i]!;
    handle.root.position.set(x, 0, z);
    put('stool', x, 0, z);
    scene.add(handle.root);
    return { handle, x, z, face: null };
  });

  // ---- the biscuit, and the air rushing in
  /** A half: whole, with one bite out of it, and with two. */
  const biscuit = (name: string): Group => {
    const half = put(name, 0, 0, 0);
    half.add(props.make(`${name}1`), props.make(`${name}2`));
    return half;
  };
  const left = biscuit('lefthalf');
  const right = biscuit('righthalf');
  const streaks = new InstancedMesh(own(new ConeGeometry(0.011, 1, 5)), own(toonMaterial(0xffffff, { glow: 0.85 })), STREAKS);
  streaks.frustumCulled = false;
  scene.add(streaks);

  let aspect = 1;
  let posed = 0;
  const crown = new Vector3();
  const matrix = new Matrix4();
  const at3 = new Vector3();
  const size3 = new Vector3();
  const lean = new Quaternion();
  const palm = new Vector3();
  const inHands = new Matrix4();
  const upright = new Matrix4();
  const across = new Matrix4();
  const inward = new Vector3();
  const up = new Vector3(0, 1, 0); // flat-ok: the dinner is its own scene, its floor flat

  const bites = Array.from({ length: EAT_BITES }, (_, n) => AT.munch + biteAt(n));
  const faceOf = (at: number): Expression => {
    const blinking = at % 3.3 > 3.18;
    if (at < AT.taste) return blinking ? 'blink' : at > AT.tada ? 'happy' : 'neutral';
    if (at < AT.full + 1) return 'surprised';
    if (at < AT.hidden) return blinking ? 'blink' : 'sad';
    // A big open mouth for each bite.
    if (bites.some((bite) => at > bite - 0.22 && at < bite + 0.06)) return 'surprised';
    return blinking ? 'blink' : 'happy';
  };

  /** Him, `at` seconds in, and where that puts his mouth. */
  const poseHim = (at: number, dt: number, open = mouthOpen(at, going) + swell(at, AT.munch - 0.2, AT.cheer, 0.1) * 0.5 * Math.abs(Math.cos((at - AT.munch) * 5))): void => {
    const breath = Math.max(swell(at, AT.taste - 0.1, AT.taste + 0.95, 0.25, 0.1), swell(at, AT.breathe, CLOTH_FLIGHT.to, 0.5, 0.12));
    const stuffed = MathUtils.smoothstep(at, AT.breathe, AT.full) * (1 - 0.45 * MathUtils.smoothstep(at, AT.burp, AT.oops));
    const gulp = going.reduce((most, flight) => Math.max(most, swell(at, flight.to, flight.to + 0.16, 0.06, 0.1)), swell(at, CLOTH_FLIGHT.to, CLOTH_FLIGHT.to + 0.3, 0.08, 0.2));
    const pleased = swell(at, AT.tada, AT.hungry, 0.3) + swell(at, AT.hidden, AFTER, 0.3) * (1 - swell(at, AT.lift, AT.cheer, 0.2));
    const burp = swell(at, AT.burp, AT.burp + 0.5, 0.08, 0.3);
    const munching = swell(at, AT.munch, AT.cheer, 0.2);
    him.setSize(HIS_WIDTH * (1 + GROWS * stuffed));
    him.root.position.y = STOOL_HEIGHT + 0.05 + pleased * Math.abs(Math.sin(at * 5.2)) * 0.12;
    him.root.position.x = HIS_X - breath * 0.12;
    him.root.rotation.y = -Math.PI / 2 + TO_CAMERA + TURNS * (swell(at, AT.eyeing, AT.breathe, 0.6) + swell(at, AT.breathe, AT.share + 0.4, 0.6));
    him.pose({
      time: at,
      dt,
      stride: 0,
      inhale: Math.max(breath, burp),
      mouthOpen: open,
      full: Math.min(1, stuffed + munching * Math.abs(Math.sin(at * 9)) * 0.5),
      puff: stuffed * 0.55 * (1 - burp * 0.6),
      squash: gulp * 0.4 + burp,
      nod: breath * -0.08 + swell(at, AT.oops - 0.6, AT.hidden, 0.4) * 0.22 + swell(at, AT.eyeing, AT.taste, 0.4) * 0.16,
      grin: pleased > 0 ? 1 : 0,
      earRaise: [pleased * 0.35, pleased * 0.35],
      earDroop: swell(at, AT.oops, AT.hidden, 0.4),
      expression:
        at < AT.eyeing ? 'gleeful'
        : at < AT.taste ? 'dreamy'
        : at < AT.breathe ? 'happy'
        : at < AT.burp ? 'full'
        : at < AT.plate ? 'surprised'
        : at < AT.hidden ? 'shy'
        : at < AT.munch ? 'gleeful'
        : at < AT.cheer ? 'happy'
        : 'gleeful',
    });
    // His arm nearer us: up with the biscuit, then round to his mouth.
    const holding = swell(at, AT.hidden, AT.cheer + 0.3, 0.4);
    const toMouth = swell(at, AT.lift, AT.cheer + 0.3, AT.munch - AT.lift, 0.3);
    reachOut(hisArm, hisHand, hisArmAtRest, at3.lerpVectors(HELD_UP, TO_HIS_MOUTH, toMouth), holding);
    him.root.updateMatrixWorld(true);
    mouth.place();
  };

  // How big each may be to go through his mouth, as it will be when it gets there.
  for (const [k, one] of [...feast, clothes].entries()) {
    const flight = going[k] ?? CLOTH_FLIGHT;
    const wide = going[k] ? mouthFor(k, going.length) : 1;
    poseHim(MathUtils.lerp(flight.from, flight.to, LINED_UP), 0, wide);
    one.small = biggestThatFits(one.corners, one.middle, { across: mouth.half.across * wide, up: mouth.half.up * wide }, DISH_SCALE);
  }

  /** Up off the table, round in front of his mouth, and straight in. */
  const fly = (one: Morsel, flight: Flight, at: number, turn: number): void => {
    const u = through(flight, at);
    const { thing, home, size, small, middle, deep } = one;
    thing.visible = u < 1;
    if (!thing.visible) return;
    const near = MathUtils.smoothstep(u, 0, LINED_UP);
    const now = MathUtils.lerp(size, small, near);
    thing.scale.copy(at3.copy(ONE).lerp(one.bunch, near)).multiplyScalar(now);
    thing.quaternion.slerpQuaternions(one.facing, lean.setFromRotationMatrix(matrix.makeBasis(mouth.across, mouth.up, mouth.out)), near);
    // From `deep` in front of his lips to `deep` behind them.
    const reach = deep * small;
    const inside = MathUtils.clamp((u - LINED_UP) / (1 - LINED_UP), 0, 1);
    at3.copy(mouth.middle).addScaledVector(mouth.out, MathUtils.lerp(reach + 0.12, -reach - 0.2, inside));
    at3.sub(size3.copy(middle).multiply(thing.scale).applyQuaternion(thing.quaternion));
    thing.position.lerpVectors(home, at3, near * near);
    const swirl = Math.sin(near * Math.PI);
    thing.position.y += swirl * (0.42 + Math.cos(near * 8 + turn) * 0.12);
    thing.position.z += Math.sin(near * 8 + turn) * 0.22 * swirl;
  };

  const pose = (at: number, dt: number): void => {
    posed = at;
    const breath = swell(at, AT.breathe, CLOTH_FLIGHT.to, 0.5, 0.12);
    poseHim(at, dt);
    him.root.localToWorld(crown.set(0, (him.rig.height + 0.12) * him.rig.frame.scale.x, 0));

    // ---- everything he eats
    going.forEach((flight, k) => {
      const one = feast[k]!;
      fly(one, flight, at, k);
      // A tremble before it goes, once he is breathing in.
      if (at > AT.breathe && at < flight.from) {
        one.thing.position.x += Math.sin(at * 41 + k * 2) * 0.015;
        one.thing.rotation.z += Math.sin(at * 37 + k) * 0.06;
      }
    });
    fly(clothes, CLOTH_FLIGHT, at, 0.5);
    // Her plate is left behind, spinning down on to the bare table.
    const drop = MathUtils.clamp((at - CLOTH_FLIGHT.from) / 0.9, 0, 1);
    plate.position.y = drop === 0 ? top : TABLE_HEIGHT + Math.abs(Math.sin(drop * Math.PI * 2)) * 0.22 * (1 - drop);
    plate.rotation.set(Math.sin(at * 26) * 0.2 * (drop > 0 ? 1 - drop : 0), drop * 5, 0);

    // ---- her: leant back from the wind, then down at her empty plate
    const wind = swell(at, AT.breathe + 0.2, CLOTH_FLIGHT.to, 0.5, 0.2);
    const sad = swell(at, AT.plate, AT.hidden + 0.2, 0.5);
    const eager = swell(at, AT.hungry, AT.eyeing, 0.25);
    const catching = MathUtils.smootherstep(at, AT.share, AT.caught) * (1 - MathUtils.smoothstep(at, AT.cheer, AT.cheer + 0.4));
    const lift = MathUtils.smootherstep(at, AT.lift, AT.munch - 0.25);
    // The less there is left, the higher her hands come up with it.
    const last = bites.reduce((sum, bite, n) => sum + [0, 0.4, 0.6][n]! * MathUtils.smoothstep(at, bite - 0.35, bite - 0.05), 0);
    const biting = bites.reduce((most, bite) => Math.max(most, swell(at, bite - 0.2, bite + 0.2, 0.18)), 0);
    const looking = swell(at, AT.caught - 0.2, AT.lift + 0.2, 0.3);
    her.root.position.set(HER_X + wind * 0.1, herSeat + eager * Math.abs(Math.sin(at * 7)) * 0.05, 0);
    her.body.rotation.x = wind * 0.14 + Math.sin(at * 1.7) * 0.012;
    her.head.rotation.x = sad * 0.2 - eager * 0.05 + looking * 0.3 + (lift * 0.16 + biting * 0.16) * catching;
    her.head.rotation.y = swell(at, AT.feast + 0.3, AT.hungry, 0.4) * Math.sin((at - AT.feast) * 2.1) * 0.4;
    her.limbs.leftLeg.rotation.x = -1.35 + Math.sin(at * 3) * 0.07 * (1 - sad);
    her.limbs.rightLeg.rotation.x = -1.35 - Math.sin(at * 3) * 0.07 * (1 - sad);
    const hands = -0.75 - eager * 1.5 - wind * 0.9 + sad * 0.45;
    her.limbs.leftArm.rotation.set(hands + eager * Math.sin(at * 9) * 0.2, 0, 0);
    her.limbs.rightArm.rotation.set(hands - eager * Math.sin(at * 9) * 0.2, 0, 0);
    holdOut(her.limbs, shoulders, catching, lift, last, inHands);
    const face = faceOf(at);
    if (face !== herFace) her.setExpression((herFace = face));
    her.update?.(dt);
    her.root.updateMatrixWorld(true);
    inHands.premultiply(her.body.matrixWorld);

    // ---- the biscuit: out from behind him and up in his hand, snapped, and
    // her half over to her two hands; then each to its own mouth.
    const found = MathUtils.smootherstep(at, AT.hidden, AT.hidden + 0.7);
    const bitten = at < AT.munch ? 0 : bites.filter((bite) => at >= bite).length;
    left.visible = right.visible = found > 0 && bitten < EAT_BITES;
    if (left.visible) {
      const parted = MathUtils.smoothstep(at, AT.snap, AT.snap + 0.25);
      hisHand.getWorldPosition(palm);
      // Held up: its long way up, its face between his front and us.
      upright.makeBasis(at3.copy(mouth.across).addScaledVector(mouth.out, -0.8).normalize(), size3.copy(mouth.out).addScaledVector(mouth.across, 0.8).normalize(), inward.copy(mouth.up).negate());
      upright.setPosition(at3.copy(palm).addScaledVector(mouth.up, 0.3 * found).addScaledVector(mouth.out, 0.1));
      // To his mouth: from his palm along to his lips.
      size3.copy(mouth.middle).addScaledVector(mouth.up, mouth.half.up * 0.3).addScaledVector(mouth.out, 0.04).sub(palm).addScaledVector(mouth.out, 0.06).normalize();
      at3.copy(mouth.out).addScaledVector(size3, -mouth.out.dot(size3)).normalize();
      across.makeBasis(inward.crossVectors(at3, size3), at3, size3);
      across.setPosition(size3.multiplyScalar(0.2).add(palm).addScaledVector(mouth.out, 0.1));
      blend(right, upright, across, lift, 0);
      right.position.addScaledVector(mouth.across, parted * 0.05);
      const over = MathUtils.smootherstep(at, AT.share, AT.caught);
      blend(left, upright, inHands, over, 0.75);
      left.position.addScaledVector(mouth.across, -parted * 0.1 * (1 - over));
      left.position.y += parted * 0.1 * (1 - over);
      for (const half of [left, right]) {
        half.scale.setScalar(found);
        half.children.forEach((step, i) => (step.visible = i === bitten));
      }
    }

    // ---- her pets, watching it go, and sliding a little towards him
    for (const [i, guest] of guests.entries()) {
      const { root } = guest.handle;
      root.position.set(guest.x + wind * 0.12, STOOL_HEIGHT + Math.abs(Math.sin(at * 5 + i)) * 0.09 * (eager + swell(at, AT.share, AFTER, 0.3)), guest.z);
      root.rotation.set(0, Math.atan2(HIS_X * 0.4 - guest.x, 2.6 - guest.z), -wind * 0.16);
      if (hasWalk(guest.handle) && guest.face !== face) guest.handle.setExpression((guest.face = face));
      guest.handle.update?.(dt, at);
    }
    lamp.rotation.z = Math.sin(at * 1.3) * 0.03 - wind * 0.3;

    // ---- the air
    streaks.visible = breath > 0.05;
    if (streaks.visible) {
      for (let i = 0; i < STREAKS; i += 1) {
        const u = (at * 1.7 + i * 0.618) % 1;
        const round = i * 2.4;
        const far = 1 - u;
        at3.copy(mouth.middle).addScaledVector(mouth.out, 1.9 * far).addScaledVector(mouth.up, Math.sin(round) * far).addScaledVector(mouth.across, Math.cos(round) * far);
        inward.copy(mouth.middle).sub(at3).normalize();
        matrix.compose(at3, lean.setFromUnitVectors(up, inward), size3.set(breath, 0.28 * Math.sin(u * Math.PI) + 0.01, breath));
        streaks.setMatrixAt(i, matrix);
      }
      streaks.instanceMatrix.needsUpdate = true;
    }
    cameraShot(camera, at, aspect);
    camera.updateMatrixWorld();
  };

  /** `/keeb-dinner?mouth`: only him, close to, his mouth opening slowly and shutting again, every other time with his eyes shut, as he is seen a little from each side. */
  const tryMouth = (at: number, dt: number): void => {
    posed = 0;
    for (const thing of scene.children) if (!(thing instanceof Light)) thing.visible = thing === him.root;
    const SECONDS = 6;
    const wide = 0.5 - 0.5 * Math.cos((at / SECONDS) * 2 * Math.PI);
    him.pose({ time: at, dt, stride: 0, mouthOpen: wide < 0.01 ? 0 : wide, blink: Math.floor(at / SECONDS) % 2, expression: 'calm' });
    him.root.updateMatrixWorld(true);
    mouth.place();
    const away = (Math.max(1, 1 / aspect) * 1.1 * HIS_WIDTH) / Math.tan(MathUtils.degToRad(camera.fov / 2));
    const round = Math.sin((at / (SECONDS * 4)) * 2 * Math.PI) * 0.8;
    him.root.localToWorld(at3.set(0, him.rig.middle * HIS_WIDTH, 0));
    camera.position.copy(at3).addScaledVector(mouth.out, Math.cos(round) * away * 0.62).addScaledVector(mouth.across, Math.sin(round) * away * 0.62).addScaledVector(mouth.up, away * 0.08);
    camera.lookAt(at3);
    camera.updateMatrixWorld();
  };

  pose(0, 0);
  return {
    scene,
    camera,
    crown,
    mouth,
    flights: going,
    eaten: [...feast, clothes].map((one, k) => ({ thing: one.thing, flight: going[k] ?? CLOTH_FLIGHT, small: one.small })),
    her,
    hers: left,
    pose,
    tryMouth,
    resize(width, height) {
      aspect = width / Math.max(1, height);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      cameraShot(camera, posed, aspect);
    },
    dispose() {
      him.dispose();
      her.dispose?.();
      for (const { handle } of guests) handle.dispose?.();
      streaks.dispose();
      for (const one of spare) one.dispose();
      props.dispose();
    },
  };
}

/** Something of the feast, on its way into him. */
interface Morsel {
  readonly thing: Group;
  readonly home: Vector3;
  readonly facing: Quaternion;
  readonly size: number;
  /** Squeezed like this as it goes in. */
  readonly bunch: Readonly<Vector3>;
  /** As squeezed, before it is made smaller: its corners, their middle, and half its length front to back. */
  readonly corners: readonly Vector3[];
  readonly middle: Vector3;
  readonly deep: number;
  /** How big it is as it goes through his mouth. */
  small: number;
}

function morsel(thing: Group, bunch: Readonly<Vector3> = ONE): Morsel {
  const corners = cornersOf(thing).map((corner) => corner.multiply(bunch));
  const { middle, deep } = boxOf(corners);
  return { thing, home: thing.position.clone(), facing: thing.quaternion.clone(), size: thing.scale.x, bunch, corners, middle: middle.divide(bunch), deep, small: 1 };
}

const fromAt = new Vector3();
const toAt = new Vector3();
const fromTurn = new Quaternion();
const toTurn = new Quaternion();
const noScale = new Vector3();

/** Part of the way from one place to another, up over an arch `high`. */
function blend(thing: Group, from: Matrix4, to: Matrix4, u: number, high: number): void {
  from.decompose(fromAt, fromTurn, noScale);
  to.decompose(toAt, toTurn, noScale);
  thing.position.lerpVectors(fromAt, toAt, u);
  thing.position.y += Math.sin(u * Math.PI) * high;
  thing.quaternion.slerpQuaternions(fromTurn, toTurn, u);
}
