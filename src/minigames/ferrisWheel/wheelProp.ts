import { CylinderGeometry, Group, Mesh, Quaternion, Vector3, type Object3D } from 'three';
import { PALETTE } from '../../core/palette';
import { clamp01 } from '../../core/mathUtils';
import { BALL_LEAST, sphere } from '../../core/detail';
import { GLOW, disposeTree, solid, toonMaterial } from '../../art/style/materials';
import { gameStore } from '../../state';
import { keepRigidOnSphere } from '../../world/geo/warp';
import { groundInPlot } from '../../world/AnchorPlots';
import { closeTheRoute } from '../../world/closures';
import { PLANET_RADIUS } from '../../world/geo';
import type { AnchorDefinition } from '../../world/anchors';
import type { Physics } from '../../physics/Physics';
import { CAR_PIVOT_Y, type CarKind } from './carPlan';
import { launchPad, pier } from './launchPad';
import { joined, painted, stood } from './paintedShape';
import { AXLE_HALF, WHEEL_RADIUS, createSpaceWheel } from './spaceWheel';
import {
  FERRIS_DECK_HEIGHT as DECK_HEIGHT,
  FERRIS_DECK_LENGTH as DECK_LENGTH,
  FERRIS_DECK_RAIL_Z as DECK_RAIL_Z,
  FERRIS_DECK_WIDTH as DECK_WIDTH,
  FERRIS_DECK_X,
  FERRIS_DECK_MOUTH_X,
  FERRIS_GATE_X,
  FERRIS_GATE_POST_R,
  FERRIS_KIOSK_WIDTH,
  ferrisGatePostSpot,
  ferrisKioskSide,
  ferrisKioskSpot,
  ferrisPierOutline,
  FERRIS_FOOT_PAD_RADIUS,
  FERRIS_FOOT_SPREAD_X,
  FERRIS_FOOT_SPREAD_Z,
  ferrisWheelYaw,
  wheelToWorld,
} from './wheelPlan';
import { createParkTurn } from './parkTurn';

/**
 * The Space Ferris Wheel, as it stands in the park: the landmark she sees from
 * the fountain, turning against the sky. The ride is
 * `world/ferrisWheel/FerrisWheelRide.ts`.
 *
 * What goes round is `spaceWheel.ts`, which the ride draws too. This is what
 * holds it up: four legs on landing pads, a bar across each pair, the launch
 * pad she gets on from, and the pier from it out to the gate (`kioskProp.ts`).
 *
 * The wheel is a disc in local XY with its axle down local Z, and the whole root
 * is turned by `ferrisWheelYaw` (`wheelPlan.ts`), which aims the launch pad at
 * the plot's entrance.
 *
 * *You can walk underneath it.* Only the legs, their pads, the bars and the
 * launch pad are solid, and no car comes lower than over her head on the grass.
 */

/**
 * Height of the axle above the plot, in metres: so high that the lowest part of
 * the lowest car passes over the head of a child on the grass, and of one stood
 * on the launch pad (`check:ferris-cars`). Its top is then under 23 m.
 */
export const HUB_Y = 14.15;
/** The bars between the feet: their height and thickness. */
const BRACE_Y = 2.4;
const BRACE_R = 0.28;
/** A leg's radius at its foot and at the axle. */
const LEG_FOOT_RADIUS = 0.74;
const LEG_TOP_RADIUS = 0.5;

const DECK_RAIL_TUBE = 0.12;
const DECK_RAIL_LENGTH = 3.1;
const DECK_RAIL_Y = 1.05;
/** Where along the deck its railing posts stand, either side of its middle. */
const DECK_RAIL_POST_X = 1.45;
/** Where on the pier each arrow to the cars begins, in the wheel's own `X`. */
const PIER_ARROWS = [-7.1, -5.9, -4.95] as const;

/**
 * How high the lowest car's floor is over the plot's ground: where the ride
 * puts the one she sits in (`world/ferrisWheel/FerrisWheelRide.ts`).
 */
export const FERRIS_CAR_LOW_Y = HUB_Y - WHEEL_RADIUS - CAR_PIVOT_Y;

export interface FerrisWheelProp {
  /** Add to the anchor plot group. Origin at the plot centre, on the ground. */
  readonly root: Group;
  /**
   * Shows or hides what goes round, and its light: hidden for the length of a
   * ride, which draws this same wheel, on these same legs, with her car on it.
   */
  setVisible(visible: boolean): void;
  /** Stands `target` in the hub: the wheel's own frame, axle `X`, in the park. */
  poseAtHub(target: Object3D): void;
  /** The car at, or nearest, the launch pad now: the one she gets into. */
  readonly carAtThePad: number;
  /** Turns to the nearer car of this kind, and stops with it at the launch pad. */
  bringCar(kind: CarKind): void;
  /** True until the car asked for is there. */
  readonly bringing: boolean;
  /** Stands the wheel with this car just stopped at the launch pad: where she has got out of it. */
  standAt(car: number): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

/**
 * **The deck's foot, in the plot's own frame**: the ground under the deck's
 * middle (`groundInPlot`). The deck stands on it, and so does the ticket kiosk
 * built onto the deck's corner (`kioskProp.ts`), so its plinth meets the deck
 * at the height `wheelPlan.ts` says.
 */
export function ferrisDeckBase(anchor: Pick<AnchorDefinition, 'position' | 'entrance'>): number {
  const [centreX, centreZ] = anchor.position;
  const [x, z] = wheelToWorld(anchor.position, ferrisWheelYaw(anchor.position, anchor.entrance), FERRIS_DECK_X, 0);
  return groundInPlot(centreX, centreZ, x - centreX, z - centreZ);
}

/** Builds the wheel for an anchor plot, and makes it solid as drawn. */
export function createFerrisWheelProp(
  anchor: AnchorDefinition,
  physics: Physics,
): FerrisWheelProp {
  const root = new Group();
  root.name = 'prop.ferrisWheel';

  const [centreX, centreZ] = anchor.position;
  // Aim the boarding deck (local -X) at the entrance.
  const wheelYaw = ferrisWheelYaw(anchor.position, anchor.entrance);
  root.rotation.y = wheelYaw;
  /** Plot-local (x, z) to world (x, z), through the wheel's own yaw. */
  const toWorld = (lx: number, lz: number): [number, number] => wheelToWorld(anchor.position, wheelYaw, lx, lz);
  // The side the booth's end of the gate is on (`wheelPlan.ts`).
  const kioskSide = ferrisKioskSide(anchor.position, anchor.entrance);

  const cream = toonMaterial(PALETTE.buildingWall);
  const orbit = toonMaterial(PALETTE.trampolinePad);
  const pink = toonMaterial(PALETTE.slideRail);
  const paint = toonMaterial(0xffffff, { vertexColors: true });

  // --- legs ------------------------------------------------------------------
  // Two splayed A-frames, one either side of the wheel, meeting the axle outside
  // the rims, so nothing on the wheel or hanging from it passes a leg.
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      const [footWorldX, footWorldZ] = toWorld(sx * FERRIS_FOOT_SPREAD_X, sz * FERRIS_FOOT_SPREAD_Z);
      // In the plot's own leaning frame, not as a difference of two world
      // heights: the plot group's `+Y` is already the local up, so the sphere's
      // fall across the wheel's footprint has been taken out by the parent and
      // subtracting world heights would hand it back. What is left is the waves,
      // which is what a foot should follow.
      const footY = groundInPlot(centreX, centreZ, footWorldX - centreX, footWorldZ - centreZ);

      const top = new Vector3(0, HUB_Y, sz * AXLE_HALF);
      const foot = new Vector3(sx * FERRIS_FOOT_SPREAD_X, footY + 0.1, sz * FERRIS_FOOT_SPREAD_Z);
      const span = top.clone().sub(foot);
      const long = span.length();
      const radiusAt = (y: number): number => LEG_FOOT_RADIUS + (LEG_TOP_RADIUS - LEG_FOOT_RADIUS) * (y / long + 0.5);
      // Banded like a rocket: the bands stand proud of the leg, all one solid.
      const bands = [-0.34, 0.02, 0.36].map((at) => {
        const y = at * long;
        return painted(new CylinderGeometry(radiusAt(y + 0.3) + 0.06, radiusAt(y - 0.3) + 0.06, 0.9, 12), PALETTE.trampolinePad, stood([0, y, 0]));
      });
      const leg = solid(new Mesh(joined([painted(new CylinderGeometry(LEG_TOP_RADIUS, LEG_FOOT_RADIUS, long, 12), PALETTE.buildingWall), ...bands]), paint));
      leg.position.copy(foot).addScaledVector(span, 0.5);
      leg.quaternion.copy(new Quaternion().setFromUnitVectors(leg.up, span.normalize()));
      root.add(leg);

      // A landing pad under each foot, so the wheel sits on the grass.
      const pad = solid(new Mesh(new CylinderGeometry(FERRIS_FOOT_PAD_RADIUS - 0.08, FERRIS_FOOT_PAD_RADIUS, 0.46, 14), orbit));
      pad.position.set(sx * FERRIS_FOOT_SPREAD_X, footY + 0.23, sz * FERRIS_FOOT_SPREAD_Z);
      root.add(pad);
      // Each round, each as drawn (#891): one hull of both would fill the wedge
      // between a leaning leg and its pad.
      physics.solid(leg, 'hull', 'ferris wheel leg');
      physics.solid(pad, 'hull', 'ferris wheel leg');
    }
  }

  // A bar between each pair of feet, from leg to leg where the legs are.
  const share = BRACE_Y / HUB_Y;
  const braceZ = FERRIS_FOOT_SPREAD_Z + (AXLE_HALF - FERRIS_FOOT_SPREAD_Z) * share;
  const braceHalf = FERRIS_FOOT_SPREAD_X * (1 - share);
  for (const sz of [-1, 1] as const) {
    const brace = solid(new Mesh(new CylinderGeometry(BRACE_R, BRACE_R, braceHalf * 2, 8), pink));
    brace.rotation.z = Math.PI / 2;
    brace.position.set(0, BRACE_Y, sz * braceZ);
    root.add(brace);
    // Over her head where the grass is level, but a bar she can see (#891).
    physics.solid(brace, 'hull', 'ferris wheel brace');
  }

  // --- the axle, out to the legs ---------------------------------------------------
  const axle = solid(new Mesh(new CylinderGeometry(0.68, 0.68, AXLE_HALF * 2 + 1.5, 14), pink));
  axle.rotation.x = Math.PI / 2;
  axle.position.y = HUB_Y;
  root.add(axle);
  physics.solid(axle, 'hull', 'ferris wheel axle');

  // --- what goes round -----------------------------------------------------------
  const space = createSpaceWheel({ seenFrom: 'the grass', hubFromPlanetCentre: PLANET_RADIUS + HUB_Y });
  space.root.position.y = HUB_Y;
  // Its axle is `X` and its cars face `-Z`; here the axle is `Z`, and they face the launch pad.
  space.root.rotation.y = Math.PI / 2;
  // It turns, so it stands whole and is not bent to the ground.
  root.add(keepRigidOnSphere(space.root));

  // --- the launch pad ------------------------------------------------------------
  const deck = new Group();
  deck.position.set(FERRIS_DECK_X, ferrisDeckBase(anchor), 0);
  root.add(deck);

  const platform = solid(new Mesh(launchPad(DECK_WIDTH, DECK_HEIGHT, DECK_LENGTH), paint));
  platform.name = 'ferris-deck';
  deck.add(platform);
  // What she steps up onto, as drawn (#891).
  physics.solid(platform, 'box', 'ferris deck');

  // --- the pier, out to the gate ---------------------------------------------------
  // As high as the pad, so she steps up once and walks on to the target, the
  // way the arrows point. It lies in the wheel's own frame; the deck's group is
  // only moved along `X` and up.
  const inDeck = ([x, z]: readonly [number, number]): readonly [number, number] => [x - FERRIS_DECK_X, z];
  const outline = ferrisPierOutline(kioskSide).map(inDeck);
  const walk = solid(new Mesh(pier(outline, DECK_HEIGHT, PIER_ARROWS.map((x) => inDeck([x, 0]))), paint));
  walk.name = 'ferris-pier';
  deck.add(walk);
  physics.solid(walk, 'hull', 'ferris deck');

  const lampShapes = [];
  /** A rail between two spots on the deck, at the railings' height. */
  const railing = (from: readonly [number, number], to: readonly [number, number]): Mesh => {
    const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
    const rail = solid(new Mesh(new CylinderGeometry(DECK_RAIL_TUBE, DECK_RAIL_TUBE, Math.hypot(dx, dz), 8), pink)); // flat-ok: in the deck's own frame
    rail.rotation.set(0, -Math.atan2(dz, dx), Math.PI / 2, 'YXZ');
    rail.position.set((from[0] + to[0]) / 2, DECK_RAIL_Y, (from[1] + to[1]) / 2);
    deck.add(rail);
    return rail;
  };
  for (const sz of [-1, 1] as const) {
    const parts: Mesh[] = [railing([-DECK_RAIL_LENGTH / 2, sz * DECK_RAIL_Z], [DECK_RAIL_LENGTH / 2, sz * DECK_RAIL_Z])];
    for (const sx of [-1, 1] as const) {
      const postMesh = solid(new Mesh(new CylinderGeometry(0.13, 0.15, 0.76, 8), cream));
      postMesh.position.set(sx * DECK_RAIL_POST_X, DECK_HEIGHT + 0.36, sz * DECK_RAIL_Z);
      deck.add(postMesh);
      parts.push(postMesh);
      lampShapes.push(painted(sphere(0.23, BALL_LEAST), PALETTE.fairyWarm, stood([sx * DECK_RAIL_POST_X, DECK_RAIL_Y + 0.22, sz * DECK_RAIL_Z])));
    }
    // A railing is its rail and its posts: one box, along the deck's edge (#891).
    physics.solid(parts, 'box', 'ferris deck rail');
    // And on along the pier, into the booth's wall on its side and the small
    // rocket on the other, so that the way in is the one under the name.
    const [to, wall] = sz === kioskSide ? [inDeck(ferrisKioskSpot(kioskSide)), FERRIS_KIOSK_WIDTH / 2] : [inDeck(ferrisGatePostSpot(kioskSide)), FERRIS_GATE_POST_R];
    const from = [-DECK_RAIL_POST_X, sz * DECK_RAIL_Z] as const;
    const reach = 1 - (wall - 0.05) / Math.hypot(to[0] - from[0], to[1] - from[1]); // flat-ok: in the deck's own frame
    physics.solid(railing(from, [from[0] + (to[0] - from[0]) * reach, from[1] + (to[1] - from[1]) * reach]), 'hull', 'ferris deck rail');
  }
  const padLamps = new Mesh(joined(lampShapes), toonMaterial(0xffffff, { vertexColors: true, glow: GLOW }));
  padLamps.name = 'ferris-deck-lamps';
  deck.add(padLamps);
  physics.solid(padLamps, 'mesh', 'ferris deck lamp');

  // The deck is a solid she steps up onto (it is no higher than a step), and
  // its two railings are solid as drawn, along the deck's `±Z` edges, the
  // cars coming down between them; the open `±X` ends are how you get on.
  //
  // And it is closed to routes (`closeTheRoute`): she can step onto the deck,
  // but a route never sends her across it. It is the cars' platform, under
  // the wheel, not a way through the plot — and a dash routed end to end over
  // it on #792's seed 0 came down off a hop against its end, 2 cm short of
  // clearing it, and walked the deck (`check:tap-dash`, 4.77 s against 4.35).
  {
    // And the pier with it, from the gate to the deck: the way up to the cars,
    // not a way through.
    const [gx, gz] = toWorld(FERRIS_GATE_X + 0.9, 0);
    const [mx, mz] = toWorld(FERRIS_DECK_MOUTH_X - 1.2, 0);
    closeTheRoute(physics, { x: gx, z: gz }, { x: mx, z: mz }, 1.2, null, 'ferris pier (closed to routes)', 0);
    const [ax, az] = toWorld(FERRIS_DECK_X, -DECK_LENGTH / 2);
    const [bx, bz] = toWorld(FERRIS_DECK_X, DECK_LENGTH / 2);
    closeTheRoute(physics, { x: ax, z: az }, { x: bx, z: bz }, DECK_WIDTH / 2, null, 'ferris deck (closed to routes)', 0);
  }

  // --------------------------------------------------------------- each frame
  const going = createParkTurn();
  /** 0 in daylight, 1 once the fairy lights are on. Eased, never snapped. */
  let lit = 0;
  space.update(0, going.angleAt, 0);

  return {
    root,

    setVisible(visible: boolean): void {
      space.setVisible(visible);
    },

    poseAtHub(target: Object3D): void {
      space.root.updateWorldMatrix(true, false);
      space.root.getWorldPosition(target.position);
      space.root.getWorldQuaternion(target.quaternion);
    },

    get carAtThePad(): number {
      return going.carAtThePad;
    },

    get bringing(): boolean {
      return going.bringing;
    },

    bringCar: going.bringCar,
    standAt: going.stopAt,

    update(dt: number): void {
      if (!space.root.visible) return;
      const step = going.advance(dt);
      if (step !== 0) space.swing.nudge(going.carAtThePad, step);

      // `lightsOn` is a hard boolean on the store, so it is eased here: a
      // fairground does not come on like a light bulb in a hallway.
      const wanted = gameStore.get().world.lightsOn ? 1 : 0;
      lit += (wanted - lit) * clamp01(dt * 1.6);
      space.swing.steadied = going.steadied;
      space.update(going.time, going.angleAt, lit);
    },

    dispose(): void {
      disposeTree(root);
      space.dispose();
    },
  };
}
