import { CylinderGeometry, Group, Mesh, PointLight, Quaternion, Vector3 } from 'three';
import { CAMERA_FACING_YAW } from '../../core/constants';
import { PALETTE } from '../../core/palette';
import { TAU, clamp01 } from '../../core/mathUtils';
import { BALL_LEAST, sphere } from '../../core/detail';
import { GLOW, disposeTree, solid, toonMaterial } from '../../art/style/materials';
import { gameStore } from '../../state';
import { groundInPlot } from '../../world/AnchorPlots';
import { closeTheRoute } from '../../world/closures';
import { PLANET_RADIUS } from '../../world/geo';
import type { AnchorDefinition } from '../../world/anchors';
import { TICKET_BOOTHS } from '../../world/ticketBooth/booths';
import { ticketBoothModel } from '../../world/ticketBooth/model';
import type { Physics } from '../../physics/Physics';
import { CAR_COUNT, CAR_IN_PARK, CAR_PIVOT_Y } from './carPlan';
import { launchPad } from './launchPad';
import { joined, painted, stood } from './paintedShape';
import { AXLE_HALF, WHEEL_RADIUS, createSpaceWheel } from './spaceWheel';
import {
  FERRIS_DECK_HEIGHT as DECK_HEIGHT,
  FERRIS_DECK_LENGTH as DECK_LENGTH,
  FERRIS_DECK_RAIL_Z as DECK_RAIL_Z,
  FERRIS_DECK_WIDTH as DECK_WIDTH,
  FERRIS_DECK_X,
  FERRIS_KIOSK_RAIL_END_X,
  ferrisKioskSide,
  FERRIS_FOOT_PAD_RADIUS,
  FERRIS_FOOT_SPREAD_X,
  FERRIS_FOOT_SPREAD_Z,
  ferrisWheelYaw,
  wheelToWorld,
} from './wheelPlan';

/**
 * The Space Ferris Wheel, as it stands in the park: the landmark she sees from
 * the fountain, turning against the sky. The ride is
 * `world/ferrisWheel/FerrisWheelRide.ts`.
 *
 * What goes round is `spaceWheel.ts`, which the ride draws too. This is what
 * holds it up: four legs on landing pads, a bar across each pair, and the
 * launch pad she gets on from.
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
 * on the launch pad (`check:ferris-cars`). Its top is then under 18.9 m.
 */
export const HUB_Y = 11.45;
/** The bars between the feet: their height and thickness. */
const BRACE_Y = 2.4;
const BRACE_R = 0.13;
/** A leg's radius at its foot and at the axle. */
const LEG_FOOT_RADIUS = 0.36;
const LEG_TOP_RADIUS = 0.2;

const DECK_RAIL_TUBE = 0.09;
const DECK_RAIL_LENGTH = 3.1;
const DECK_RAIL_Y = 1.05;
/** Where along the deck its railing posts stand, either side of its middle. */
const DECK_RAIL_POST_X = 1.45;

/** The name board: as wide as the gap between the legs at its top. */
const SIGN_SCALE = 0.85;

/** How long one full turn takes while it is turning, seconds, and how long it takes to get going or to stop. */
const TURN_SECONDS = 42;
const RAMP_SECONDS = 2;
/** It stops for a car at the launch pad, then goes on by three cars: in eight stops each has had its turn. */
const CARS_A_STOP = 3;
const STOP_SECONDS = 5;
const SPEED = TAU / TURN_SECONDS;
const HOP = (CARS_A_STOP / CAR_COUNT) * TAU;
const HOP_SECONDS = HOP / SPEED + RAMP_SECONDS;
const CYCLE = STOP_SECONDS + HOP_SECONDS;
/** Getting out and getting in rocks the car: when, after it has stopped, and how hard, radians a second. */
const STEPS_AT = [1.2, 3] as const;
const STEP_ROCK = 0.13;

/** How far round the park's wheel is at `time` of its own clock: stopped, then a hop of three cars, for ever. */
export function wheelAngle(time: number): number {
  const cycle = Math.floor(time / CYCLE);
  const t = time - cycle * CYCLE - STOP_SECONDS;
  let done = 0;
  if (t > 0) {
    const cruise = HOP_SECONDS - RAMP_SECONDS;
    if (t < RAMP_SECONDS) done = (SPEED * t * t) / (2 * RAMP_SECONDS);
    else if (t < cruise) done = SPEED * (t - RAMP_SECONDS / 2);
    else done = HOP - (SPEED * (HOP_SECONDS - t) ** 2) / (2 * RAMP_SECONDS);
  }
  return cycle * HOP + done;
}

/** Which car is at, or nearest, the bottom when the wheel is this far round. */
function carAtBottom(angle: number): number {
  return ((Math.round((-angle / TAU) * CAR_COUNT) % CAR_COUNT) + CAR_COUNT) % CAR_COUNT;
}

/**
 * How high the lowest car's floor is over the plot's ground: where the ride
 * puts the one she sits in (`world/ferrisWheel/FerrisWheelRide.ts`).
 */
export const FERRIS_CAR_LOW_Y = HUB_Y - WHEEL_RADIUS - CAR_PIVOT_Y * CAR_IN_PARK;

export interface FerrisWheelProp {
  /** Add to the anchor plot group. Origin at the plot centre, on the ground. */
  readonly root: Group;
  /**
   * Shows or hides the whole wheel: hidden for the length of a ride, which
   * draws this same wheel round her.
   */
  setVisible(visible: boolean): void;
  /** The car at, or nearest, the launch pad now: the one she gets into. */
  readonly carAtThePad: number;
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
  // The ticket kiosk is built onto the deck's corner on this side
  // (`wheelPlan.ts`): that side's railing ends at its back wall.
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
        return painted(new CylinderGeometry(radiusAt(y + 0.3) + 0.03, radiusAt(y - 0.3) + 0.03, 0.6, 10), PALETTE.trampolinePad, stood([0, y, 0]));
      });
      const leg = solid(new Mesh(joined([painted(new CylinderGeometry(LEG_TOP_RADIUS, LEG_FOOT_RADIUS, long, 10), PALETTE.buildingWall), ...bands]), paint));
      leg.position.copy(foot).addScaledVector(span, 0.5);
      leg.quaternion.copy(new Quaternion().setFromUnitVectors(leg.up, span.normalize()));
      root.add(leg);

      // A landing pad under each foot, so the wheel sits on the grass.
      const pad = solid(new Mesh(new CylinderGeometry(0.5, FERRIS_FOOT_PAD_RADIUS, 0.34, 12), orbit));
      pad.position.set(sx * FERRIS_FOOT_SPREAD_X, footY + 0.17, sz * FERRIS_FOOT_SPREAD_Z);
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

  // Its name, stood on the bar on the side the camera sees, between the legs.
  const sign = ticketBoothModel().createRideSign(TICKET_BOOTHS.spaceFerrisWheel);
  const seen = Math.cos(CAMERA_FACING_YAW - wheelYaw) >= 0 ? 1 : -1;
  sign.root.position.set(0, BRACE_Y + BRACE_R - 0.02, seen * braceZ);
  // As wide as the gap between them at the board's top.
  sign.root.scale.setScalar(SIGN_SCALE);
  sign.root.rotation.y = seen > 0 ? 0 : Math.PI;
  root.add(sign.root);
  physics.solid(sign.board, 'hull', 'ferris wheel sign');

  // --- the axle, out to the legs ---------------------------------------------------
  const axle = solid(new Mesh(new CylinderGeometry(0.32, 0.32, AXLE_HALF * 2 + 0.36, 12), pink));
  axle.rotation.x = Math.PI / 2;
  axle.position.y = HUB_Y;
  root.add(axle);
  physics.solid(axle, 'hull', 'ferris wheel axle');

  // --- what goes round -----------------------------------------------------------
  const space = createSpaceWheel({ seenFrom: 'the grass', hubFromPlanetCentre: () => PLANET_RADIUS + HUB_Y });
  space.root.position.y = HUB_Y;
  // Its axle is `X` and its cars face `-Z`; here the axle is `Z`, and they face the launch pad.
  space.root.rotation.y = Math.PI / 2;
  root.add(space.root);

  // One real light, at the sun: it has to read as light on what is near it.
  const sunLight = new PointLight(PALETTE.fairyWarm, 0, 26, 2);
  sunLight.position.y = HUB_Y;
  root.add(sunLight);

  // --- the launch pad ------------------------------------------------------------
  const deck = new Group();
  deck.position.set(FERRIS_DECK_X, ferrisDeckBase(anchor), 0);
  root.add(deck);

  const platform = solid(new Mesh(launchPad(DECK_WIDTH, DECK_HEIGHT, DECK_LENGTH), paint));
  platform.name = 'ferris-deck';
  deck.add(platform);
  // What she steps up onto, as drawn (#891).
  physics.solid(platform, 'box', 'ferris deck');

  const lampShapes = [];
  for (const sz of [-1, 1] as const) {
    // On the kiosk's side the railing runs from the far end into the kiosk's
    // back corner post, and loses the post the kiosk now stands over.
    const railStart = sz === kioskSide ? FERRIS_KIOSK_RAIL_END_X - FERRIS_DECK_X : -DECK_RAIL_LENGTH / 2;
    const railLength = DECK_RAIL_LENGTH / 2 - railStart;
    const rail = solid(new Mesh(new CylinderGeometry(DECK_RAIL_TUBE, DECK_RAIL_TUBE, railLength, 8), pink));
    rail.rotation.z = Math.PI / 2;
    rail.position.set(railStart + railLength / 2, DECK_RAIL_Y, sz * DECK_RAIL_Z);
    deck.add(rail);

    const railing: Mesh[] = [rail];
    for (const sx of [-1, 1] as const) {
      if (sx * DECK_RAIL_POST_X < railStart) continue;
      const postMesh = solid(new Mesh(new CylinderGeometry(0.1, 0.12, 0.76, 8), cream));
      postMesh.position.set(sx * DECK_RAIL_POST_X, DECK_HEIGHT + 0.36, sz * DECK_RAIL_Z);
      deck.add(postMesh);
      railing.push(postMesh);
      lampShapes.push(painted(sphere(0.17, BALL_LEAST), PALETTE.fairyWarm, stood([sx * DECK_RAIL_POST_X, DECK_RAIL_Y + 0.18, sz * DECK_RAIL_Z])));
    }
    // A railing is its rail and its posts: one box, along the deck's edge (#891).
    physics.solid(railing, 'box', 'ferris deck rail');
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
    const [ax, az] = toWorld(FERRIS_DECK_X, -DECK_LENGTH / 2);
    const [bx, bz] = toWorld(FERRIS_DECK_X, DECK_LENGTH / 2);
    closeTheRoute(physics, { x: ax, z: az }, { x: bx, z: bz }, DECK_WIDTH / 2, null, 'ferris deck (closed to routes)', 0);
  }

  // --------------------------------------------------------------- each frame
  /** The wheel's own clock: it stands still while she rides. */
  let clock = 0;
  /** 0 in daylight, 1 once the fairy lights are on. Eased, never snapped. */
  let lit = 0;
  space.update(0, wheelAngle, 0);

  return {
    root,

    setVisible(visible: boolean): void {
      root.visible = visible;
    },

    get carAtThePad(): number {
      return carAtBottom(wheelAngle(clock));
    },

    standAt(car: number): void {
      let stop = 0;
      while (carAtBottom(wheelAngle(stop * CYCLE)) !== car) stop += 1;
      clock = stop * CYCLE;
    },

    update(dt: number): void {
      if (!root.visible) return;
      const before = clock % CYCLE;
      clock += dt;
      for (const at of STEPS_AT) if (before < at && before + dt >= at) space.swing.nudge(carAtBottom(wheelAngle(clock)), at === STEPS_AT[0] ? STEP_ROCK : -STEP_ROCK);

      // `lightsOn` is a hard boolean on the store, so it is eased here: a
      // fairground does not come on like a light bulb in a hallway.
      const wanted = gameStore.get().world.lightsOn ? 1 : 0;
      lit += (wanted - lit) * clamp01(dt * 1.6);
      space.update(clock, wheelAngle, lit);
      sunLight.intensity = lit * 14;
    },

    dispose(): void {
      disposeTree(root);
      space.dispose();
    },
  };
}
