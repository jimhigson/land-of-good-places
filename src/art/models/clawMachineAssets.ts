import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  Quaternion,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import { addOutline, decal, markShared, solid, toonMaterial } from '../style/materials';
import { glassMaterial } from '../../world/building/parts';
import { PALETTE } from '../../core/palette';
import {
  CLAW_CABLE_REST,
  CLAW_CHUTE_RADIUS,
  CLAW_CHUTE_TOP_Y,
  CLAW_CHUTE_X,
  CLAW_CHUTE_Z,
  CLAW_DOOR_BOTTOM_Y,
  CLAW_DOOR_HALF_WIDTH,
  CLAW_DOOR_TOP_Y,
  CLAW_DOOR_X,
  CLAW_GANTRY_Y,
  CLAW_GLASS_MAX_X,
  CLAW_GLASS_MAX_Z,
  CLAW_GLASS_MIN_X,
  CLAW_GLASS_MIN_Z,
  CLAW_GLASS_TOP_Y,
  CLAW_LOWEST_Y,
  CLAW_MACHINE_HALF_X,
  CLAW_MACHINE_HALF_Z,
  CLAW_MACHINE_PANEL_Y,
  CLAW_MACHINE_TOP_Y,
  CLAW_PIT_FLOOR_Y,
  CLAW_PRIZE_RADIUS,
  CLAW_REST_X,
  CLAW_REST_Y,
  CLAW_REST_Z,
} from '../../world/arcade/clawMachineDimensions';

/**
 * **The claw machine's model (#825)** — what `world/arcade/clawMachine.ts`
 * moves, in the machine's own frame (`clawMachineDimensions.ts`: origin on the
 * floor at the footprint's middle, +Z out through the glass, +Y up).
 *
 * The Artist is building the real one in Blender (`art/claw-machine`,
 * `CLAW_MACHINE_CONTRACT.md`). Until its `.glb` lands, {@link createClawMachine}
 * returns a **placeholder** built from boxes and balls — with exactly the
 * contract's node names, pivots and numbers, so the game moves the same
 * nodes the same way, and swapping the real model in changes this file only.
 */

/** One of the claw's three prongs: its node (origin at its hinge) and its rest turn, which closing is applied on top of. */
export interface ClawProng {
  readonly node: Object3D;
  readonly rest: Quaternion;
}

/** A toy capsule: two halves that come apart at the reveal, both with their origin at the capsule's middle. */
export interface ClawCapsuleModel {
  readonly root: Group;
  readonly top: Object3D;
  readonly bottom: Object3D;
}

export interface ClawMachineModel {
  /** Everything, machine-local. */
  readonly root: Group;
  /** The static body — what the rainbow outline is drawn round before she plays. */
  readonly body: Object3D;
  /** The bridge bar: moves in z only. */
  readonly railX: Object3D;
  /** Moves in x and z; its origin is where the cable leaves it. */
  readonly carriage: Object3D;
  /** Origin at its top; scaled in y by length / `CLAW_CABLE_REST`. */
  readonly cable: Object3D;
  /** The head: origin at its top, where the cable ends. Moves in x, y and z. */
  readonly claw: Object3D;
  /** Parented to {@link claw}; each closes by turning about its own local +X (positive closes). */
  readonly prongs: readonly ClawProng[];
  /** The joystick's shaft and its ball, one pivot at the base: tilt both. */
  readonly joystick: readonly Object3D[];
  /** The big drop button: pivot at its base, pressed in −Y. */
  readonly dropButton: Object3D;
  /** The prize door: pivot on its top hinge, turning about X (positive swings its bottom in). */
  readonly chuteFlap: Object3D;
  /** The panes, see-through to the close-up's sightlines. */
  readonly glass: readonly Object3D[];
  /** A capsule's middle's height, lying on the pile. */
  readonly capsuleY: number;
  /** How many colour pairs a capsule comes in. */
  readonly capsuleColours: number;
  /** A fresh capsule in colour pair `colour`. */
  createCapsule(colour: number): ClawCapsuleModel;
}

/** The placeholder's paints, one material each, shared. */
const paints = new Map<number, Material>();
function paint(colour: number, glow = false): Material {
  const key = glow ? -colour - 1 : colour;
  let material = paints.get(key);
  if (!material) {
    material = markShared(toonMaterial(colour, glow ? { emissive: colour, emissiveIntensity: 0.7 } : {}));
    paints.set(key, material);
  }
  return material;
}

const OUTLINE = 0.018;

function box(name: string, w: number, h: number, d: number, colour: number, at: Vector3, outline = true): Mesh {
  const mesh = new Mesh(markShared(new BoxGeometry(w, h, d)), paint(colour));
  mesh.name = name;
  mesh.position.copy(at);
  solid(mesh);
  if (outline) addOutline(mesh, OUTLINE);
  return mesh;
}

function part(name: string, geometry: BufferGeometry, material: Material, outline = true): Mesh {
  const mesh = new Mesh(markShared(geometry), material);
  mesh.name = name;
  solid(mesh);
  if (outline) addOutline(mesh, OUTLINE);
  return mesh;
}

/** The capsules' colour pairs: a top and a bottom, like the toy capsules from a gacha machine. */
const CAPSULE_TOPS = [PALETTE.markerPink, PALETTE.markerSky, PALETTE.markerLemon, PALETTE.markerMint, PALETTE.markerLilac] as const;
const CAPSULE_BOTTOM = PALETTE.blossomWhite;

/** How deep the placeholder's pile of capsules lies on the pit floor. */
const PILE_DEPTH = 0.05;

/**
 * **The claw machine** — the placeholder, until the Artist's `.glb` lands
 * (this module's header). Every node the game moves is named and pivoted as
 * the contract says.
 */
export function createClawMachine(): ClawMachineModel {
  const root = new Group();
  root.name = 'claw-machine';
  const body = new Group();
  body.name = 'claw-machine-body';
  root.add(body);

  const halfX = CLAW_MACHINE_HALF_X;
  const halfZ = CLAW_MACHINE_HALF_Z;
  const glassW = CLAW_GLASS_MAX_X - CLAW_GLASS_MIN_X;
  const glassD = CLAW_GLASS_MAX_Z - CLAW_GLASS_MIN_Z;
  const glassMidZ = (CLAW_GLASS_MAX_Z + CLAW_GLASS_MIN_Z) / 2;
  const caseH = CLAW_GLASS_TOP_Y - CLAW_PIT_FLOOR_Y;

  // The base, the ledge in front of the glass, and the pit floor.
  body.add(box('body', halfX * 2, CLAW_MACHINE_PANEL_Y, halfZ * 2, PALETTE.markerPink, new Vector3(0, CLAW_MACHINE_PANEL_Y / 2, 0)));
  body.add(
    box('pit-floor', glassW, CLAW_PIT_FLOOR_Y - CLAW_MACHINE_PANEL_Y, glassD, PALETTE.markerLilac, new Vector3(0, (CLAW_PIT_FLOOR_Y + CLAW_MACHINE_PANEL_Y) / 2, glassMidZ), false),
  );
  // The back and sides of the case's frame: four corner posts.
  for (const [x, z] of [
    [CLAW_GLASS_MIN_X, CLAW_GLASS_MIN_Z],
    [CLAW_GLASS_MAX_X, CLAW_GLASS_MIN_Z],
    [CLAW_GLASS_MIN_X, CLAW_GLASS_MAX_Z],
    [CLAW_GLASS_MAX_X, CLAW_GLASS_MAX_Z],
  ] as const) {
    const sx = Math.sign(x);
    const sz = Math.sign(z);
    body.add(box('trim', 0.08, caseH, 0.08, PALETTE.markerLemon, new Vector3(x + sx * 0.04, CLAW_PIT_FLOOR_Y + caseH / 2, z + sz * 0.04)));
  }
  // The roof housing and the marquee on top.
  const roofY = CLAW_GLASS_TOP_Y;
  const roofH = 0.35;
  body.add(box('trim', halfX * 2, roofH, glassD + 0.16, PALETTE.markerPink, new Vector3(0, roofY + roofH / 2, glassMidZ)));
  const marqueeH = CLAW_MACHINE_TOP_Y - roofY - roofH - 0.12;
  const marquee = box('marquee-panel', halfX * 1.7, marqueeH, 0.12, PALETTE.markerLemon, new Vector3(0, roofY + roofH + marqueeH / 2, CLAW_GLASS_MAX_Z));
  marquee.material = paint(PALETTE.markerLemon, true);
  body.add(marquee);
  const topper = part('topper', new SphereGeometry(0.1, 16, 10), paint(PALETTE.markerSky, true));
  topper.position.set(0, CLAW_MACHINE_TOP_Y - 0.1, CLAW_GLASS_MAX_Z);
  body.add(topper);

  // The chute: a round well in the front-left corner, its rim at `CLAW_CHUTE_TOP_Y`.
  const chuteH = CLAW_CHUTE_TOP_Y - CLAW_PIT_FLOOR_Y;
  const chute = part('chute', new CylinderGeometry(CLAW_CHUTE_RADIUS, CLAW_CHUTE_RADIUS, chuteH, 20, 1, true), paint(PALETTE.markerSky));
  chute.position.set(CLAW_CHUTE_X, CLAW_PIT_FLOOR_Y + chuteH / 2, CLAW_CHUTE_Z);
  body.add(chute);
  const hollow = part('hollow', new CylinderGeometry(CLAW_CHUTE_RADIUS * 0.92, CLAW_CHUTE_RADIUS * 0.92, 0.01, 20), paint(PALETTE.ink), false);
  hollow.position.set(CLAW_CHUTE_X, CLAW_PIT_FLOOR_Y + 0.02, CLAW_CHUTE_Z);
  body.add(hollow);

  // The static pile of capsules on the pit floor — dressing; the loose ones are the game's.
  const pileBall = new SphereGeometry(CLAW_PRIZE_RADIUS, 12, 8);
  for (let i = 0; i < 26; i += 1) {
    const u = (i * 0.618034) % 1;
    const v = (i * 0.381966 + 0.13) % 1;
    const x = CLAW_GLASS_MIN_X + CLAW_PRIZE_RADIUS + u * (glassW - 2 * CLAW_PRIZE_RADIUS);
    const z = CLAW_GLASS_MIN_Z + CLAW_PRIZE_RADIUS + v * (glassD - 2 * CLAW_PRIZE_RADIUS);
    if (Math.hypot(x - CLAW_CHUTE_X, z - CLAW_CHUTE_Z) < CLAW_CHUTE_RADIUS + CLAW_PRIZE_RADIUS) continue;
    const ball = part(`prize-pile-top-${i % 4}`, pileBall, paint(CAPSULE_TOPS[i % CAPSULE_TOPS.length] ?? PALETTE.markerPink), false);
    ball.position.set(x, CLAW_PIT_FLOOR_Y + CLAW_PRIZE_RADIUS * 0.45, z);
    body.add(ball);
  }

  // The panes: see-through, their own nodes.
  const glassMat = glassMaterial(0.18);
  const glass: Mesh[] = [];
  const pane = (name: string, w: number, d: number, x: number, z: number): void => {
    const mesh = new Mesh(markShared(new BoxGeometry(w, caseH, d)), glassMat);
    mesh.name = name;
    mesh.position.set(x, CLAW_PIT_FLOOR_Y + caseH / 2, z);
    decal(mesh);
    root.add(mesh);
    glass.push(mesh);
  };
  pane('glass-front', glassW, 0.01, 0, CLAW_GLASS_MAX_Z);
  pane('glass-back', glassW, 0.01, 0, CLAW_GLASS_MIN_Z);
  pane('glass-left', 0.01, glassD, CLAW_GLASS_MIN_X, glassMidZ);
  pane('glass-right', 0.01, glassD, CLAW_GLASS_MAX_X, glassMidZ);

  // The gantry: two rails along z, the bridge bar along x, the carriage on it.
  for (const x of [CLAW_GLASS_MIN_X + 0.05, CLAW_GLASS_MAX_X - 0.05]) {
    body.add(box('rails-z', 0.04, 0.04, glassD, PALETTE.stoneGreyLight, new Vector3(x, CLAW_GANTRY_Y + 0.07, glassMidZ), false));
  }
  const railX = box('rail-x', glassW - 0.1, 0.04, 0.05, PALETTE.stoneGreyLight, new Vector3(0, CLAW_GANTRY_Y + 0.07, CLAW_REST_Z), false);
  root.add(railX);
  const carriage = new Group();
  carriage.name = 'carriage';
  carriage.position.set(CLAW_REST_X, CLAW_GANTRY_Y, CLAW_REST_Z);
  carriage.add(box('carriage-box', 0.12, 0.08, 0.12, PALETTE.markerLemon, new Vector3(0, 0.04, 0)));
  root.add(carriage);

  // The cable: built `CLAW_CABLE_REST` long hanging down from its origin.
  const cable = new Group();
  cable.name = 'claw-cable';
  cable.position.set(CLAW_REST_X, CLAW_GANTRY_Y, CLAW_REST_Z);
  const cableMesh = part('claw-cable-mesh', new CylinderGeometry(0.008, 0.008, CLAW_CABLE_REST, 6), paint(PALETTE.stoneGreyDark), false);
  cableMesh.position.y = -CLAW_CABLE_REST / 2;
  cable.add(cableMesh);
  root.add(cable);

  // The head and its three prongs, hinged round its underside.
  const claw = new Group();
  claw.name = 'claw';
  claw.position.set(CLAW_REST_X, CLAW_REST_Y, CLAW_REST_Z);
  const headH = 0.1;
  const head = part('claw-head', new CylinderGeometry(0.05, 0.065, headH, 14), paint(PALETTE.markerLemon));
  head.position.y = -headH / 2;
  claw.add(head);
  const tipDrop = CLAW_LOWEST_Y - CLAW_PIT_FLOOR_Y;
  const prongLength = tipDrop - headH;
  const prongs: ClawProng[] = [];
  for (let i = 0; i < 3; i += 1) {
    const yaw = (i * 2 * Math.PI) / 3;
    const node = new Group();
    node.name = `claw-prong-${i}`;
    // At its hinge, on the head's rim, turned so its local +Z points out from the axis.
    node.position.set(Math.sin(yaw) * 0.05, -headH, Math.cos(yaw) * 0.05);
    node.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), yaw); // flat-ok: machine-local, the claw's own axis
    // Splayed open as built: the arm runs down and out, the tip turned back in.
    const arm = part(`claw-prong-${i}-arm`, new BoxGeometry(0.025, prongLength * 0.75, 0.025), paint(PALETTE.stoneGreyLight));
    arm.rotation.x = -0.32;
    arm.position.set(0, -prongLength * 0.36, 0.06);
    node.add(arm);
    const tip = part(`claw-prong-${i}-tip`, new BoxGeometry(0.025, prongLength * 0.3, 0.025), paint(PALETTE.stoneGreyLight));
    tip.rotation.x = 0.5;
    tip.position.set(0, -prongLength * 0.86, 0.07);
    node.add(tip);
    claw.add(node);
    prongs.push({ node, rest: node.quaternion.clone() });
  }
  root.add(claw);

  // The controls on the ledge: a joystick on her left, the big drop button on her right.
  const ledgeZ = (CLAW_GLASS_MAX_Z + halfZ) / 2 + 0.03;
  const stick = new Group();
  stick.name = 'joystick';
  stick.position.set(-0.18, CLAW_MACHINE_PANEL_Y, ledgeZ);
  const shaft = part('joystick-shaft', new CylinderGeometry(0.015, 0.015, 0.14, 8), paint(PALETTE.ink));
  shaft.position.y = 0.07;
  stick.add(shaft);
  root.add(stick);
  const ball = new Group();
  ball.name = 'joystick-ball';
  ball.position.copy(stick.position);
  const knob = part('joystick-knob', new SphereGeometry(0.045, 14, 10), paint(PALETTE.markerPink));
  knob.position.y = 0.16;
  ball.add(knob);
  root.add(ball);
  const dropButton = new Group();
  dropButton.name = 'drop-button';
  dropButton.position.set(0.22, CLAW_MACHINE_PANEL_Y, ledgeZ);
  const cap = part('drop-button-cap', new CylinderGeometry(0.075, 0.08, 0.05, 20), paint(PALETTE.flowerRed));
  cap.position.y = 0.025;
  dropButton.add(cap);
  root.add(dropButton);

  // The prize door under the ledge, hinged along its top edge.
  const chuteFlap = new Group();
  chuteFlap.name = 'chute-flap';
  chuteFlap.position.set(CLAW_DOOR_X, CLAW_DOOR_TOP_Y, halfZ - 0.005);
  const doorH = CLAW_DOOR_TOP_Y - CLAW_DOOR_BOTTOM_Y;
  const flap = box('chute-flap-panel', CLAW_DOOR_HALF_WIDTH * 2, doorH, 0.02, PALETTE.markerSky, new Vector3(0, -doorH / 2, 0));
  chuteFlap.add(flap);
  root.add(chuteFlap);

  const capsuleY = CLAW_PIT_FLOOR_Y + PILE_DEPTH + CLAW_PRIZE_RADIUS;
  const half = new SphereGeometry(CLAW_PRIZE_RADIUS, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  markShared(half);
  const createCapsule = (colour: number): ClawCapsuleModel => {
    const capsule = new Group();
    capsule.name = 'prize-capsule';
    // No ink hull: an open hemisphere's hull is a ring, not an outline.
    const top = part('prize-capsule-top', half, paint(CAPSULE_TOPS[colour % CAPSULE_TOPS.length] ?? PALETTE.markerPink), false);
    const bottom = part('prize-capsule-bottom', half, paint(CAPSULE_BOTTOM), false);
    bottom.rotation.x = Math.PI;
    capsule.add(top, bottom);
    return { root: capsule, top, bottom };
  };

  return {
    root,
    body,
    railX,
    carriage,
    cable,
    claw,
    prongs,
    joystick: [stick, ball],
    dropButton,
    chuteFlap,
    glass,
    capsuleY,
    capsuleColours: CAPSULE_TOPS.length,
    createCapsule,
  };
}
