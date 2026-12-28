import {
  BufferGeometry,
  Color,
  CylinderGeometry,
  Euler,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  Object3D,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { PALETTE } from '../../core/palette';
import { Rng, TAU, clamp01, damp } from '../../core/mathUtils';
import { addOutline, decal, disposeTree, solid, toonMaterial, GLOW } from '../../art/style/materials';
import { createFacePatch } from '../../art/style/faces';
import { blob, stub } from '../../art/style/asset';
import { createRipika } from '../../art/models/ripika';
import { createSpaceTurtle } from '../../art/models/spaceTurtle';
import { notToon } from '../../art/style/notToon';
import { joined, painted } from './paintedShape';

/**
 * The friends who share the sky with you: the alien in their flying saucer,
 * Space RiPika in a tiny astronaut helmet, a nebula made of sweeties, and a
 * little formation of space turtles.
 *
 * They are the reason this ride has any interactivity at all. A ninety-second
 * cut-scene is a lovely thing to watch once; something you can *wave at* is a
 * thing a small hand comes back to. So every one of them:
 *
 * - comes right up to her front window, one after another (`passes.ts`), big
 *   enough to fill much of it, and goes on its way;
 * - carries a generous invisible hit sphere, because a finger aimed at a mouse
 *   forty metres away is aimed at roughly where the mouse is;
 * - waves back with its whole body (or, for the nebula, a shimmer) when
 *   tapped, and keeps going for a moment afterwards, so the answer is never in
 *   doubt.
 *
 * Space RiPika is the park's own `createRipika({ space: true })` — the helmet
 * has been waiting in that model file for exactly this ride. The turtles are
 * `createSpaceTurtle()` from `art/models/spaceTurtle.ts`, an original design.
 */

/** Seconds a friend keeps waving after being waved at. */
const WAVE_SECONDS = 2.6;

export type FriendId = 'alien' | 'ripika' | 'nebula' | 'turtles';

export interface SpaceFriend {
  readonly id: FriendId;
  readonly root: Group;
  /** What a tap has to hit. Deliberately much bigger than the model. */
  readonly hitTarget: Object3D;
  /** True once the friend has drifted into view and can be tapped. */
  readonly greetable: boolean;
  /** Where sparks should be thrown from, in world space. */
  sparkPoint(into: Vector3): Vector3;
  /** They saw you! */
  wave(): void;
  /** Has this friend been waved at at least once? */
  readonly greeted: boolean;
  /** How far from its middle it reaches, metres. */
  readonly reach: number;
  /** 0 = not here, 1 = here. It comes from far off (`passes.ts`) and never grows. */
  setPresence(presence: number): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

/**
 * A hit proxy: a sphere that raycasts but never draws.
 *
 * `visible = false` would be simpler and does not work — the raycaster skips
 * invisible objects. Writing neither colour nor depth leaves a shape a finger
 * can find and the frame cannot see.
 */
function hitSphere(radius: number): Mesh {
  const mesh = new Mesh(
    new SphereGeometry(radius, 8, 6),
    notToon('unseen', new MeshBasicMaterial({ colorWrite: false, depthWrite: false })),
  );
  mesh.name = 'hit';
  mesh.renderOrder = -10;
  return mesh;
}

// --------------------------------------------------------------- the alien

/** How much light of its own a friend has. */
const FRIEND_GLOW = 0.8;

/** Lets a whole friend shine a little of its own: up here there is only starlight to see it by. */
function starlit(root: Object3D): void {
  root.traverse((node) => {
    const material = node instanceof Mesh ? node.material : null;
    if (!(material instanceof MeshToonMaterial) || material.defines?.TOON_GLOW !== undefined) return;
    material.defines = { ...material.defines, TOON_GLOW: '' };
    material.emissive.setScalar(FRIEND_GLOW);
  });
}

/** The glass over the pilot, metres; and the pilot, big enough to see its face from her car. */
const DOME = 1.68;
const PILOT_SIZE = 1.35;
const PILOT_Y = -0.22;

export function createAlienSaucer(): SpaceFriend {
  const root = new Group();
  root.name = 'ferris:alien';
  root.visible = false;

  const shell = toonMaterial(PALETTE.markerSky);
  const shellDeep = toonMaterial(PALETTE.buildingRoofDeep);
  const glass = toonMaterial(PALETTE.glassTint, { transparent: true, opacity: 0.42 });
  const skin = toonMaterial(PALETTE.markerMint);
  const skinDeep = toonMaterial(PALETTE.buildingTrimDeep);

  // --- the saucer -------------------------------------------------------------
  const hull = solid(new Mesh(new SphereGeometry(2.6, 16, 8), shell));
  hull.scale.set(1, 0.28, 1);
  root.add(hull);
  addOutline(hull, 0.03);

  const underside = solid(new Mesh(new SphereGeometry(1.5, 16, 8), shellDeep));
  underside.scale.set(1, 0.5, 1);
  underside.position.y = -0.5;
  root.add(underside);

  // Lamps around the rim, glowing like every bulb in this park.
  const lampMaterial = toonMaterial(PALETTE.markerLemon, { glow: GLOW });
  const lamps: Mesh[] = [];
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * TAU;
    const lamp = decal(new Mesh(new SphereGeometry(0.19, 10, 5), lampMaterial));
    lamp.position.set(Math.cos(angle) * 2.4, -0.12, Math.sin(angle) * 2.4);
    root.add(lamp);
    lamps.push(lamp);
  }

  const dome = decal(new Mesh(new SphereGeometry(DOME, 16, 6, 0, TAU, 0, Math.PI / 2), glass));
  dome.position.y = 0.18;
  root.add(dome);

  const domeRing = solid(new Mesh(new TorusGeometry(DOME, 0.12, 6, 24), shellDeep));
  domeRing.rotation.x = Math.PI / 2;
  domeRing.position.y = 0.18;
  root.add(domeRing);

  // --- the pilot ---------------------------------------------------------------
  const pilot = new Group();
  pilot.position.y = PILOT_Y;
  pilot.scale.setScalar(PILOT_SIZE);
  root.add(pilot);

  const body = blob(0.44, skin, [1, 1.05, 0.92]);
  body.position.y = 0.34;
  pilot.add(body);
  addOutline(body, 0.014);

  const head = new Group();
  head.position.y = 0.86;
  pilot.add(head);

  // Big skull, small chin: the head is 60% of the pilot, which is where all the
  // cuteness in this park comes from (ART_DIRECTION §4).
  const skullRadius = 0.46;
  const skull = blob(skullRadius, skin, [1.12, 0.94, 1]);
  head.add(skull);
  addOutline(skull, 0.014);

  const face = createFacePatch({
    radius: skullRadius,
    spreadX: 1.9,
    spreadY: 1.9,
    tilt: 0.18,
    size: 512,
    eyeY: 0.44,
    eyeGap: 0.5,
    eyeW: 0.135,
    eyeH: 0.18,
    mouth: 'bigSmile',
    mouthW: 0.09,
    mouthDrop: 0.24,
    blush: PALETTE.markerMint,
    blushStyle: 'soft',
    blushR: 0.1,
    iris: PALETTE.markerLilac,
  });
  face.mesh.scale.set(1.12, 0.94, 1);
  head.add(face.mesh);

  // Two antennae with bobbles, one longer than the other — nothing is plumb.
  const antennae: Group[] = [];
  for (const side of [-1, 1] as const) {
    const antenna = new Group();
    antenna.position.set(side * 0.2, 0.36, -0.02);
    antenna.rotation.z = side * 0.34;
    head.add(antenna);

    const stalk = solid(new Mesh(new CylinderGeometry(0.035, 0.045, side < 0 ? 0.42 : 0.34, 8), skinDeep));
    stalk.position.y = side < 0 ? 0.21 : 0.17;
    antenna.add(stalk);

    const bobble = solid(new Mesh(new SphereGeometry(0.11, 10, 5), toonMaterial(PALETTE.markerLemon)));
    bobble.position.y = side < 0 ? 0.46 : 0.38;
    antenna.add(bobble);
    antennae.push(antenna);
  }

  const arms: Group[] = [];
  for (const side of [-1, 1] as const) {
    const arm = new Group();
    arm.position.set(side * 0.42, 0.52, 0.02);
    pilot.add(arm);

    const limb = stub(0.075, 0.2, skin);
    limb.position.y = -0.14;
    arm.add(limb);

    const hand = blob(0.11, skinDeep, [1, 0.95, 1]);
    hand.position.y = -0.3;
    arm.add(hand);
    arms.push(arm);
  }

  const hit = hitSphere(3.4);
  root.add(hit);
  starlit(root);

  let waveTimer = 0;
  let greetedYet = false;
  let presence = 0;

  return {
    id: 'alien',
    root,
    reach: 2.6,
    hitTarget: hit,
    get greetable(): boolean {
      return presence > 0.6;
    },
    get greeted(): boolean {
      return greetedYet;
    },

    sparkPoint(into: Vector3): Vector3 {
      return into.set(0, 1.1, 0).applyMatrix4(root.matrixWorld);
    },

    wave(): void {
      waveTimer = WAVE_SECONDS;
      greetedYet = true;
      face.setExpression('happy');
    },

    setPresence(next: number): void {
      presence = clamp01(next);
      root.visible = presence > 0.5;
    },

    update(dt: number, elapsed: number): void {
      if (!root.visible) return;

      if (waveTimer > 0) {
        waveTimer = Math.max(0, waveTimer - dt);
        if (waveTimer === 0) face.setExpression('neutral');
      }
      const excited = waveTimer > 0 ? 1 : 0;

      // The saucer rocks gently and bobs; when waved at it bounces.
      root.rotation.z = Math.sin(elapsed * 0.9) * 0.07 + Math.sin(elapsed * 7) * 0.05 * excited;
      root.rotation.x = Math.cos(elapsed * 0.7) * 0.05;
      pilot.position.y = PILOT_Y + Math.sin(elapsed * 2.4) * 0.03 + excited * 0.06;

      // The near arm waves: a big slow arc normally, a fast happy one when
      // somebody has just waved first.
      const nearArm = arms[1];
      const farArm = arms[0];
      const rate = excited > 0 ? 9 : 1.8;
      const swing = Math.sin(elapsed * rate);
      if (nearArm) {
        nearArm.rotation.z = -1.5 - swing * (excited > 0 ? 0.6 : 0.35);
        nearArm.rotation.x = 0.2;
      }
      if (farArm) farArm.rotation.z = 0.35 + Math.sin(elapsed * 1.2) * 0.12;

      for (let i = 0; i < antennae.length; i += 1) {
        const antenna = antennae[i];
        if (!antenna) continue;
        antenna.rotation.x = Math.sin(elapsed * 3 + i * 1.7) * (0.12 + excited * 0.25);
      }

      // The rim lamps chase round the saucer.
      for (let i = 0; i < lamps.length; i += 1) {
        const lamp = lamps[i];
        if (!lamp) continue;
        const pulse = 0.55 + 0.45 * Math.sin(elapsed * 4 - (i / lamps.length) * TAU * 2);
        lamp.scale.setScalar(0.7 + pulse * 0.6);
      }
    },

    dispose(): void {
      disposeTree(root);
    },
  };
}

// ---------------------------------------------------------- Space RiPika

const RIPIKA_SIZE = 2.75;
/** Half as tall as it is, helmet and all. */
const RIPIKA_REACH = 0.72 * RIPIKA_SIZE;

export function createSpaceRipika(): SpaceFriend {
  const root = new Group();
  root.name = 'ferris:spaceRipika';
  root.visible = false;

  // The park's own RiPika, wearing the helmet its model file has always known
  // how to put on. Space RiPika is not a different mouse.
  const ripika = createRipika({ space: true });
  // From this near its face is seen through the helmet: hardly any glass before it.
  const helmet = ripika.root.getObjectByName('spaceHelmet');
  if (helmet instanceof Mesh) helmet.material.opacity = 0.16;
  const tumbler = new Group();
  tumbler.add(ripika.root);
  // Origin at the feet, so the mouse is lifted to float about its middle.
  ripika.root.position.y = -0.55;
  // Bigger than life. RiPika comes closest to the window of anything in the
  // show and is meant to fill it: this is the moment of the whole ride.
  tumbler.scale.setScalar(RIPIKA_SIZE);
  // Its middle at the root's: feet to ears.
  tumbler.position.y = -0.18 * RIPIKA_SIZE;
  root.add(tumbler);

  // A little tank on its back, because a helmet on its own reads as a fishbowl.
  const tank = solid(new Mesh(new CylinderGeometry(0.13, 0.13, 0.42, 10), toonMaterial(PALETTE.markerSky)));
  tank.position.set(0, -0.18, -0.3);
  tank.rotation.x = 0.2;
  tumbler.add(tank);

  const tankCap = solid(new Mesh(new SphereGeometry(0.14, 10, 5), toonMaterial(PALETTE.markerLemon)));
  tankCap.position.set(0, 0.04, -0.32);
  tumbler.add(tankCap);

  const hit = hitSphere(RIPIKA_REACH * 1.15);
  root.add(hit);
  starlit(root);

  let waveTimer = 0;
  let greetedYet = false;
  let presence = 0;
  let spinRate = 0;
  let spun = 0;
  let expression: 'neutral' | 'happy' = 'neutral';

  return {
    id: 'ripika',
    root,
    reach: RIPIKA_REACH,
    hitTarget: hit,
    get greetable(): boolean {
      return presence > 0.6;
    },
    get greeted(): boolean {
      return greetedYet;
    },

    sparkPoint(into: Vector3): Vector3 {
      return into.set(0, 0.2, 0).applyMatrix4(root.matrixWorld);
    },

    wave(): void {
      waveTimer = WAVE_SECONDS;
      greetedYet = true;
      // A delighted spin, because a mouse in zero gravity would absolutely do
      // a delighted spin.
      spinRate = 7.5;
    },

    setPresence(next: number): void {
      presence = clamp01(next);
      root.visible = presence > 0.5;
    },

    update(dt: number, elapsed: number): void {
      if (!root.visible) return;

      if (waveTimer > 0) waveTimer = Math.max(0, waveTimer - dt);
      const excited = waveTimer > 0;

      // Faces are canvas textures — only ever swapped on a transition.
      const wanted = excited ? 'happy' : 'neutral';
      if (wanted !== expression) {
        expression = wanted;
        ripika.setExpression(wanted);
      }

      // Turned to her, but for the spin, which always ends facing her again.
      spinRate = damp(spinRate, 0, 0.6, dt);
      spun += spinRate * dt;
      if (!excited) spun = damp(spun, Math.round(spun / TAU) * TAU, 0.35, dt);
      tumbler.rotation.y = spun + Math.sin(elapsed * 0.45) * 0.35;
      tumbler.rotation.z = Math.sin(elapsed * 0.7) * 0.24;
      tumbler.rotation.x = Math.sin(elapsed * 0.5 + 1.2) * 0.16;

      // Paddling: there is nothing to walk on, so the legs and arms drift, and
      // both arms go up when it is being waved at.
      ripika.setWalkPhase((elapsed * 0.28) % 1, excited ? 0.85 : 0.3);
      if (ripika.limbs) {
        const lift = excited ? -1.5 : -0.5 + Math.sin(elapsed * 1.4) * 0.2;
        ripika.limbs.leftArm.rotation.x = lift;
        ripika.limbs.rightArm.rotation.x = lift - (excited ? Math.sin(elapsed * 11) * 0.5 : 0);
      }
      ripika.head.rotation.x = -0.12;
    },

    dispose(): void {
      disposeTree(root);
    },
  };
}

// ---------------------------------------------------------- the sweetie nebula

/** How many of each kind of sweet: lollies, wrapped sweets and jelly beans. */
const LOLLIES = 22;
const WRAPPED = 26;
const BEANS = 26;

/** The candy cloud's own radius, in metres: big and soft, not a tight knot. */
const NEBULA_RADIUS = 8.4;
/** How far its flat side is tipped up to face her, radians. */
const NEBULA_TIP = 0.95;

const sweetPart = (shape: BufferGeometry, colour: number, x = 0, y = 0, turn = 0): BufferGeometry =>
  painted(shape, colour, new Matrix4().makeRotationZ(turn).setPosition(x, y, 0));

/** A lolly on its stick, a pinwheel of white and its own colour on both faces. */
function lollyShape(): BufferGeometry {
  const parts: BufferGeometry[] = [sweetPart(new CylinderGeometry(0.07, 0.07, 1.5, 5, 1, true), 0xffffff, 0, -1.6)];
  const SLICES = 12;
  parts.push(painted(new CylinderGeometry(1, 1, 0.34, SLICES * 2, 1, true), 0xffffff, new Matrix4().makeRotationX(Math.PI / 2)));
  for (let i = 0; i < SLICES; i += 1) {
    const from = (i / SLICES) * TAU;
    // Each slice sweeps round as it goes out, like the swirl on a real one.
    const at = (radius: number, slice: number): [number, number] => [Math.cos(from + (slice / SLICES) * TAU + radius * 0.9) * radius, Math.sin(from + (slice / SLICES) * TAU + radius * 0.9) * radius];
    const rings = [0, 0.55, 1];
    const [front, back]: [number[], number[]] = [[], []];
    for (let k = 0; k < 2; k += 1) {
      const [a, b, c, d] = [at(rings[k]!, 0), at(rings[k + 1]!, 0), at(rings[k + 1]!, 1), at(rings[k]!, 1)];
      const faces = k === 0 ? [[a, b, c]] : [[a, b, c], [a, c, d]];
      for (const face of faces) {
        for (const [x, y] of face) front.push(x, y, 0.17);
        for (const [x, y] of [...face].reverse()) back.push(x, y, -0.17);
      }
    }
    for (const [places, facing] of [[front, 1], [back, -1]] as const) {
      const slice = new BufferGeometry();
      slice.setAttribute('position', new Float32BufferAttribute(places, 3));
      slice.setAttribute('normal', new Float32BufferAttribute(places.map((_, n) => (n % 3 === 2 ? facing : 0)), 3));
      parts.push(painted(slice, i % 2 === 0 ? 0xffffff : LOLLY_STRIPE));
    }
  }
  return joined(parts);
}
/** What the darker half of a lolly's swirl is made of its own colour. */
const LOLLY_STRIPE = 0x8c8c8c;

/** A round sweet in its paper, twisted at both ends. */
function wrappedShape(): BufferGeometry {
  const parts = [painted(new SphereGeometry(0.72, 12, 7), 0xffffff)];
  // A band round it, so that it is seen to be wrapped.
  parts.push(sweetPart(new CylinderGeometry(0.745, 0.745, 0.3, 12, 1, true), LOLLY_STRIPE, 0, 0, Math.PI / 2));
  for (const side of [-1, 1]) parts.push(sweetPart(new CylinderGeometry(0.1, 0.55, 0.7, 8, 1, false), 0xffffff, side * 0.95, 0, side * Math.PI / 2));
  return joined(parts);
}

/** A jelly bean: a little bent. */
function beanShape(): BufferGeometry {
  const bean = new SphereGeometry(0.62, 10, 7);
  bean.scale(1.5, 0.9, 0.9);
  const places = bean.getAttribute('position');
  for (let i = 0; i < places.count; i += 1) places.setY(i, places.getY(i) + 0.3 * places.getX(i) ** 2);
  bean.computeVertexNormals();
  return painted(bean, 0xffffff);
}

/**
 * A nebula made of sweeties: a soft, glowing spiral of lollies, wrapped sweets
 * and jelly beans, drifting in space exactly where a nebula has no business
 * being.
 *
 * Three `InstancedMesh`es, one for each kind of sweet, scattered along a
 * golden-angle spiral so the cloud reads as swirling rather than scattered at
 * random. It brightens like a star (instance-colour twinkle): glowing paint,
 * never additive. ART_DIRECTION §5 tried additive on an effect once and it blew
 * out to a flat white halo, and a nebula that blows out to a white halo is just
 * a light bulb.
 */
export function createSweetieNebula(): SpaceFriend {
  const root = new Group();
  root.name = 'ferris:nebula';
  root.visible = false;

  const rng = new Rng(0xcedec9);
  // Tipped, so that the spiral's face is towards her; and turning in its own plane.
  const tipped = new Group();
  tipped.rotation.x = NEBULA_TIP;
  const swirl = new Group();
  tipped.add(swirl);
  root.add(tipped);

  const material = toonMaterial(0xffffff, { vertexColors: true, side: 2, glow: GLOW });
  const kinds = [
    { shape: lollyShape(), many: LOLLIES, size: 0.95 },
    { shape: wrappedShape(), many: WRAPPED, size: 1 },
    { shape: beanShape(), many: BEANS, size: 0.9 },
  ].map(({ shape, many, size }) => {
    const mesh = new InstancedMesh(shape, material, many);
    mesh.frustumCulled = false;
    swirl.add(mesh);
    return { mesh, size, many, used: 0 };
  });

  const goldenAngle = 2.399963;
  const matrix = new Matrix4();
  const position = new Vector3();
  const quaternion = new Quaternion();
  const turn = new Euler();
  const scale = new Vector3();
  const twinkle: { mesh: InstancedMesh; at: number; phase: number; rate: number; tint: Color }[] = [];
  const candyTints = [
    PALETTE.markerPink,
    PALETTE.markerLemon,
    PALETTE.markerMint,
    PALETTE.markerSky,
    PALETTE.markerLilac,
    PALETTE.flowerYellow,
  ];

  const count = LOLLIES + WRAPPED + BEANS;
  for (let i = 0; i < count; i += 1) {
    let kind = kinds[i % kinds.length]!;
    if (kind.used === kind.many) kind = kinds.find(({ used, many }) => used < many)!;
    const r = 0.9 + Math.sqrt(i / count) * (NEBULA_RADIUS - 2.3);
    const angle = i * goldenAngle;
    position.set(Math.cos(angle) * r, Math.sin(angle * 0.6) * NEBULA_RADIUS * 0.14, Math.sin(angle) * r);
    // The broad side of every sweet more or less to her, any way up.
    turn.set(-NEBULA_TIP + rng.range(-0.5, 0.5), rng.range(-0.5, 0.5), rng.range(0, TAU));
    quaternion.setFromEuler(turn);
    scale.setScalar(kind.size * rng.range(0.75, 1.15));
    matrix.compose(position, quaternion, scale);
    kind.mesh.setMatrixAt(kind.used, matrix);
    twinkle.push({ mesh: kind.mesh, at: kind.used, phase: rng.range(0, TAU), rate: rng.range(0.5, 1.8), tint: new Color(rng.pick(candyTints)) });
    kind.used += 1;
  }

  const hit = hitSphere(NEBULA_RADIUS * 1.2);
  root.add(hit);

  let waveTimer = 0;
  let greetedYet = false;
  let presence = 0;
  const sweetColour = new Color();

  return {
    id: 'nebula',
    root,
    reach: NEBULA_RADIUS,
    hitTarget: hit,
    get greetable(): boolean {
      return presence > 0.6;
    },
    get greeted(): boolean {
      return greetedYet;
    },

    sparkPoint(into: Vector3): Vector3 {
      return into.set(0, 0, 0).applyMatrix4(root.matrixWorld);
    },

    wave(): void {
      waveTimer = WAVE_SECONDS;
      greetedYet = true;
    },

    setPresence(next: number): void {
      presence = clamp01(next);
      root.visible = presence > 0.5;
    },

    update(dt: number, elapsed: number): void {
      if (!root.visible) return;

      if (waveTimer > 0) waveTimer = Math.max(0, waveTimer - dt);
      const shimmer = waveTimer > 0 ? 1 : 0;

      // Its middle turns in its own plane, slowly.
      swirl.rotation.y = elapsed * 0.05;
      root.rotation.z = Math.sin(elapsed * 0.07) * 0.12;

      for (const { mesh, at, phase, rate, tint } of twinkle) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * rate + phase);
        mesh.setColorAt(at, sweetColour.copy(tint).multiplyScalar(0.8 + pulse * (0.3 + shimmer * 0.4)));
      }
      for (const { mesh } of kinds) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },

    dispose(): void {
      disposeTree(root);
      for (const { mesh } of kinds) mesh.dispose();
    },
  };
}

// ------------------------------------------------------------ space turtles

/** How big each is beside one in the hand, and how far the three of them reach from their middle, metres. */
const TURTLE_SIZE = 3.6;
const TURTLES_REACH = 3.1;

/**
 * A little formation of space Bulba-squirt — original park turtles, each with
 * a leafy sprout on its shell — paddling past, one below and two above. Three of
 * them: a little formation, not a crowd.
 *
 * One shared hit sphere covers the whole formation: a child aiming for "the
 * turtles" should not have to land a tap on the smallest one at the back.
 */
export function createSpaceTurtles(): SpaceFriend {
  const root = new Group();
  root.name = 'ferris:turtles';
  root.visible = false;

  const offsets: [number, number, number][] = [
    [0, -2.25, 0.6],
    [-1.6, -0.25, -0.8],
    [1.6, 0.05, -0.7],
  ];

  const turtles = offsets.map(([x, y, z], index) => {
    const turtle = createSpaceTurtle();
    turtle.root.position.set(x, y, z);
    turtle.root.rotation.y = x < 0 ? 0.3 : x > 0 ? -0.3 : 0;
    turtle.root.scale.setScalar(TURTLE_SIZE);
    root.add(turtle.root);
    return { turtle, baseY: y, phase: index * 0.6 };
  });

  const hit = hitSphere(TURTLES_REACH * 1.15);
  root.add(hit);
  starlit(root);

  let waveTimer = 0;
  let greetedYet = false;
  let presence = 0;

  return {
    id: 'turtles',
    root,
    reach: TURTLES_REACH,
    hitTarget: hit,
    get greetable(): boolean {
      return presence > 0.6;
    },
    get greeted(): boolean {
      return greetedYet;
    },

    sparkPoint(into: Vector3): Vector3 {
      return into.set(0, 0, 0).applyMatrix4(root.matrixWorld);
    },

    wave(): void {
      waveTimer = WAVE_SECONDS;
      greetedYet = true;
      for (const { turtle } of turtles) turtle.setExpression('happy');
    },

    setPresence(next: number): void {
      presence = clamp01(next);
      root.visible = presence > 0.5;
    },

    update(dt: number, elapsed: number): void {
      if (!root.visible) return;

      if (waveTimer > 0) {
        waveTimer = Math.max(0, waveTimer - dt);
        if (waveTimer === 0) for (const { turtle } of turtles) turtle.setExpression('neutral');
      }
      const excited = waveTimer > 0;

      // A gentle bobbing tumble through space, plus a happier, faster paddle
      // for a moment after a wave.
      root.rotation.z = Math.sin(elapsed * 0.4) * 0.08;
      for (const { turtle, baseY, phase } of turtles) {
        const paddleRate = excited ? 1.1 : 0.32;
        turtle.setWalkPhase((elapsed * paddleRate + phase) % 1, excited ? 0.9 : 0.45);
        turtle.root.position.y = baseY + Math.sin(elapsed * 0.9 + phase * TAU) * 0.05;
        turtle.head.rotation.y = Math.sin(elapsed * 0.6 + phase) * 0.2;
      }
    },

    dispose(): void {
      for (const { turtle } of turtles) turtle.dispose?.();
      disposeTree(root);
    },
  };
}
