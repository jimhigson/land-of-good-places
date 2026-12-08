import {
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PALETTE } from '../../core/palette';
import { Rng, TAU } from '../../core/mathUtils';
import { addOutline, decal, softMaterial, solid, toonMaterial } from '../../art/style/materials';
import { revolvedSolid } from '../../art/style/shapes';
import { ANCHORS_BY_ID } from '../../world/anchors';
import type { AnchorPlots } from '../../world/AnchorPlots';
import { solidInFrame } from '../../world/terrain';
import { roundTopHalf, type CollisionWorld } from '../../world/Collision';
import type { FrameContext, GameSystem } from '../../core/types';
import { createCar } from './car';

/**
 * The dodgems as they stand **in the park**: the ride you walk up to, before
 * you climb in and the world swaps for the rink's own.
 *
 * This is the outside of the same building the mini-game is the inside of, so
 * it is built from the same parts — striped bumper wall, fairy lights on posts,
 * a lilac glitter floor and, unmistakably from right across the garden, the
 * fake wooden tree standing in the middle of it. A child should be able to see
 * the tree from the fountain and want to go and hit it.
 *
 * Everything is authored around `(0, 0, 0)`, because the anchor group already
 * sits at the plot centre with its origin on the ground
 * (ARCHITECTURE.md, "Dropping a build into an anchor plot").
 */

/** Radius of the rink as it appears in the park. Fits the plot's 12 × 10 footprint. */
const RINK_RADIUS = 8.4;
/** Half-width of the gap in the barrier where the entrance is, in radians. */
const GAP_HALF_ANGLE = 0.34;
const BARRIER_SEGMENTS = 26;

const BULB_COLOURS = [PALETTE.fairyWarm, PALETTE.fairyPink, PALETTE.fairyMint, PALETTE.fairyBlue];

export interface DodgemsPlot extends GameSystem {
  dispose(): void;
}

/**
 * Builds the ride into the `dodgems` anchor plot and retires its "coming soon"
 * dressing.
 *
 * Returns a small system: the only thing that moves is the fairy lights, and
 * they twinkle on `elapsed` like the rest of the park's lighting.
 */
/** The barrier's rail ring: its centre's height above the rink, and its tube's radius — its top is the barrier's. */
const BARRIER_RAIL_Y = 1.0;
const BARRIER_RAIL_TUBE = 0.14;
/** The fake tree's plinth top, and the top of its canopy (the tallest blob's crown), above the rink. */
const FAKE_TREE_PLINTH_TOP = 0.4;
const FAKE_TREE_TOP = 3.4 + 0.5 + 1.7 * 0.88;
/** The parked car (`car.ts`): its tub's rim, and its seat back's top and how far behind the car's middle it stands. */
const CAR_TUB_TOP = 0.66 + 0.46;
const CAR_SEAT_TOP = 1.16 + 0.36;
const CAR_SEAT_Z = -0.6;
/** How far from the car's middle its tub's top is flat enough to stand on, and the seat back's (0.28 m deep, 0.12 m rounding). */
const CAR_TUB_TOP_HALF = 0.55;
const CAR_SEAT_BACK_TOP_HALF = 0.28 / 2 - 0.12;
/** The light posts round the rink: their height (the flag sits on top) and their foot's radius. */
const POST_HEIGHT = 3.4;
const POST_FOOT_RADIUS = 0.14;

export function buildDodgemsPlot(
  anchorPlots: AnchorPlots,
  collision: CollisionWorld,
): DodgemsPlot {
  const anchor = ANCHORS_BY_ID.dodgems;
  const [centreX, centreZ] = anchor.position;

  const plot = anchorPlots.getGroup('dodgems');
  const root = new Group();
  root.name = 'dodgems:ride';
  plot.add(root);
  anchorPlots.setPlaceholderVisible('dodgems', false);

  const rng = new Rng(0xd0d6b1);

  // Which way the entrance faces, in plot-local space.
  const [entranceX, entranceZ] = anchor.entrance;
  const gapAngle = Math.atan2(entranceZ - centreZ, entranceX - centreX);

  // --- the floor ------------------------------------------------------------
  // Lifted a hand's width off the grass and given a kerb, which hides the fact
  // that the ground under a seventeen-metre disc is not actually flat.
  //
  // **One closed solid: the floor, the kerb's lip and the skirt.** It was a
  // flat disc with an open-ended cylinder round it, and the cylinder had no
  // inside face for the 8 cm its lip stands proud of the floor — so over the
  // near side the far kerb was seen from behind, culled, and a band of grass
  // showed between the floor and the barrier. Swept as one profile, the lip
  // has an inside face of its own, standing on the floor's edge, and the
  // rink is a body down to the skirt's foot rather than a disc over a hollow:
  // nothing faces into the space under the floor.
  const deck = 0.16;
  const kerbTop = deck + 0.08;
  const kerbFoot = deck - 0.58;
  const floorMaterial = softMaterial(PALETTE.trampolinePad, 0.42);
  const rink = solid(
    new Mesh(
      revolvedSolid(
        [
          [0, kerbFoot],
          [RINK_RADIUS + 0.25, kerbFoot],
          [RINK_RADIUS, kerbTop],
          [RINK_RADIUS, deck],
          [0, deck],
        ],
        56,
        // Edge 3 runs across the floor; the rest is kerb.
        { materialOf: (edge) => (edge === 3 ? 1 : 0) },
      ),
      [toonMaterial(PALETTE.buildingTrimDeep), floorMaterial],
    ),
  );
  rink.name = 'dodgems-rink';
  root.add(rink);
  // The floor she drives and walks on, its kerb and its skirt: its own
  // triangles (#891). The old engine had no floor here at all; she stood on
  // the grass 16 cm under it.
  collision.physics.solid(rink, 'mesh', 'dodgems rink');

  const glitterMaterial = new MeshBasicMaterial({
    color: PALETTE.blossomWhite,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
    toneMapped: false,
  });
  const glitterGeometry = new CircleGeometry(0.11, 6);
  for (let i = 0; i < 54; i += 1) {
    const radius = Math.sqrt(rng.unit()) * (RINK_RADIUS - 0.5);
    const angle = rng.range(0, TAU);
    const fleck = decal(new Mesh(glitterGeometry, glitterMaterial));
    fleck.rotation.x = -Math.PI / 2;
    fleck.position.set(Math.cos(angle) * radius, deck + 0.01, Math.sin(angle) * radius);
    root.add(fleck);
  }

  const ringMaterial = new MeshBasicMaterial({
    color: PALETTE.buildingFloorAlt,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });
  const ring = decal(new Mesh(new RingGeometry(RINK_RADIUS * 0.56, RINK_RADIUS * 0.62, 56), ringMaterial));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = deck + 0.012;
  root.add(ring);

  // --- the barrier ----------------------------------------------------------
  const padA = toonMaterial(PALETTE.markerPink);
  const padB = toonMaterial(PALETTE.buildingWall);
  const railMaterial = toonMaterial(PALETTE.buildingTrim);
  const woodMaterial = toonMaterial(PALETTE.woodLight);

  const segmentGeometry = new RoundedBoxGeometry(2.05, 0.95, 0.5, 4, 0.18);
  for (let i = 0; i < BARRIER_SEGMENTS; i += 1) {
    const angle = (i / BARRIER_SEGMENTS) * TAU;
    // Leave the doorway open.
    if (Math.abs(shortestAngle(angle - gapAngle)) < GAP_HALF_ANGLE) continue;

    const x = Math.cos(angle) * (RINK_RADIUS + 0.4);
    const z = Math.sin(angle) * (RINK_RADIUS + 0.4);
    const pad = solid(new Mesh(segmentGeometry, i % 2 === 0 ? padA : padB));
    pad.position.set(x, deck + 0.5, z);
    pad.rotation.y = -angle + Math.PI / 2; // tangent to the ring, not radial
    root.add(pad);
    // The pad itself, as drawn (#891). The rail ring along the pads' tops is
    // not solid: it is one ring, drawn right across the doorway at chest
    // height, and solid it would shut the way in.
    collision.physics.solid(pad, 'box', 'dodgems barrier');

    // Solid: a child should bounce off the outside of the ride, not walk
    // through the bumper wall. Its top is the rail ring's, which runs along the
    // pads' tops, and it stands where the pad is drawn (`solidInFrame`).
    const half = 1.05;
    const tx = -Math.sin(angle) * half;
    const tz = Math.cos(angle) * half;
    const barrierTop = deck + BARRIER_RAIL_Y + BARRIER_RAIL_TUBE;
    const a = solidInFrame(centreX, centreZ, centreX + x - tx, centreZ + z - tz, deck, barrierTop);
    const b = solidInFrame(centreX, centreZ, centreX + x + tx, centreZ + z + tz, deck, barrierTop);
    const middle = solidInFrame(centreX, centreZ, centreX + x, centreZ + z, deck, barrierTop);
    // Its top is the rail ring's crown, round and 28 cm across — no ledge.
    collision.kinded('dodgems barrier', () =>
      collision.toppedNarrow(roundTopHalf(BARRIER_RAIL_TUBE), () => collision.addWall(a.x, a.z, b.x, b.z, 0.32, middle.top, false, true)),
    );
  }

  // --- posts, lights and flags ---------------------------------------------
  const bulbMaterials = BULB_COLOURS.map((colour) =>
    toonMaterial(colour, { emissive: colour, emissiveIntensity: 0.85 }),
  );
  const bulbGeometry = new SphereGeometry(0.16, 10, 8);
  const postGeometry = new CylinderGeometry(0.11, POST_FOOT_RADIUS, POST_HEIGHT, 8);
  const bulbs: Mesh[] = [];

  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * TAU + 0.4;
    if (Math.abs(shortestAngle(angle - gapAngle)) < GAP_HALF_ANGLE) continue;
    const x = Math.cos(angle) * (RINK_RADIUS + 0.9);
    const z = Math.sin(angle) * (RINK_RADIUS + 0.9);
    const post = solid(new Mesh(postGeometry, woodMaterial));
    post.position.set(x, POST_HEIGHT / 2, z);
    root.add(post);
    collision.physics.solid(post, 'hull', 'dodgems post');
    // A post she can see is a post she bumps into — up to its top, under the flag.
    const standing = solidInFrame(centreX, centreZ, centreX + x, centreZ + z, 0, POST_HEIGHT);
    collision.kinded('dodgems post', () =>
      collision.addCircle(standing.x, standing.z, POST_FOOT_RADIUS, standing.top, false, true),
    );

    const flag = decal(new Mesh(new ConeGeometry(0.24, 0.62, 3), bulbMaterials[i % 4] ?? padA));
    flag.position.set(x, 3.6, z);
    flag.rotation.z = -0.42;
    root.add(flag);
  }

  const wire = decal(
    new Mesh(new TorusGeometry(RINK_RADIUS + 0.9, 0.035, 5, 72), new MeshBasicMaterial({ color: PALETTE.woodDark })),
  );
  wire.rotation.x = Math.PI / 2;
  wire.position.y = 3.3;
  root.add(wire);

  for (let i = 0; i < 22; i += 1) {
    const angle = (i / 22) * TAU;
    const material = bulbMaterials[i % bulbMaterials.length];
    if (!material) continue;
    const bulb = decal(new Mesh(bulbGeometry, material));
    bulb.position.set(
      Math.cos(angle) * (RINK_RADIUS + 0.9),
      3.16,
      Math.sin(angle) * (RINK_RADIUS + 0.9),
    );
    // A handle on a driven node: `update` below scales it every frame, and a
    // node carrying `userData` is left live by the browser's static passes
    // (`world/staticFreeze.ts`, `world/staticBatch.ts`), which would otherwise
    // freeze or merge it as furniture.
    bulb.userData.twinkles = true;
    root.add(bulb);
    bulbs.push(bulb);
  }

  const railRing = solid(
    new Mesh(new TorusGeometry(RINK_RADIUS + 0.45, BARRIER_RAIL_TUBE, 8, 72), railMaterial),
  );
  railRing.rotation.x = Math.PI / 2;
  railRing.position.y = deck + BARRIER_RAIL_Y;
  root.add(railRing);

  // --- the entrance doorway ---------------------------------------------------
  // There used to be an arch here — two posts, a wooden lintel, a string of
  // fairground bulbs and a cone on the peak — built as the "coming soon"
  // board's replacement when every painted sign came out of the park (28 July
  // 2026). It never carried an interact zone or a word of text, so a child
  // walking up to it got nothing: no prompt, no message, just a blank board on
  // its own dead-end spur (issue #298). Jim's ruling was to move it rather than
  // give it a voice it was never built for, so the whole board-and-posts group
  // now stands at the park's own entrance as the welcome sign
  // (`world/entrance/Entrance.ts`) instead. The doorway itself needs no
  // separate marker: the barrier's gap, the rink's own bulbs, the fake tree and
  // RiPika's parked car already say "this is a ride, come in" without one.

  // --- the fake wooden tree -------------------------------------------------
  const { tree, plinth: plinthMesh, trunk: trunkMesh } = buildStaticTree(rng);
  tree.position.y = deck;
  root.add(tree);
  // The plinth and the trunk, each round (#891). The canopy is leaves, over
  // her head, and is not solid.
  collision.physics.solid(plinthMesh, 'hull', 'dodgems tree');
  collision.physics.solid(trunkMesh, 'hull', 'dodgems tree');
  // Its yellow plinth, a step up from the rink, and the trunk standing on it
  // up to the top of the canopy: two solids, each to its own drawn top.
  {
    const plinth = solidInFrame(centreX, centreZ, centreX, centreZ, deck, deck + FAKE_TREE_PLINTH_TOP);
    const trunk = solidInFrame(centreX, centreZ, centreX, centreZ, deck, deck + FAKE_TREE_TOP);
    collision.kinded('dodgems tree', () => {
      collision.addCircle(plinth.x, plinth.z, 1.9, plinth.top, false, true);
      collision.addCircle(trunk.x, trunk.z, 0.8, trunk.top, false, true);
    });
  }

  // --- a parked car ---------------------------------------------------------
  // RiPika is already sitting in one, waiting. It is the single strongest hint
  // that the thing in the middle of the garden is a ride you can get into.
  const parked = createCar({ body: PALETTE.markerLemon, driver: { kind: 'ripika' } });
  parked.root.position.set(
    Math.cos(gapAngle + 1.1) * 4.6,
    deck,
    Math.sin(gapAngle + 1.1) * 4.6,
  );
  parked.root.rotation.y = -gapAngle + 0.6;
  root.add(parked.root);
  // The car's body round, its seat's back a box (#891); RiPika is soft.
  collision.physics.solid(parked.solidParts.body, 'hull', 'dodgems car');
  collision.physics.solid(parked.solidParts.seat, 'box', 'dodgems car');
  // The car's tub, to its rim, and its seat's high back behind the driver —
  // each its own solid (the driver is a person, and people are soft).
  {
    const carX = centreX + parked.root.position.x;
    const carZ = centreZ + parked.root.position.z;
    const yaw = parked.root.rotation.y;
    const tub = solidInFrame(centreX, centreZ, carX, carZ, deck, deck + CAR_TUB_TOP);
    const seat = solidInFrame(
      centreX,
      centreZ,
      carX + Math.sin(yaw) * CAR_SEAT_Z,
      carZ + Math.cos(yaw) * CAR_SEAT_Z,
      deck,
      deck + CAR_SEAT_TOP,
    );
    // Stood on only where drawn: the tub's flat top, its rounded corners and
    // bumper falling away beyond 0.55 m; the seat back's rounded top is 4 cm
    // of flat, no ledge at all.
    collision.kinded('dodgems car', () => {
      collision.toppedNarrow(CAR_TUB_TOP_HALF, () => collision.addCircle(tub.x, tub.z, 1.1, tub.top, false, true));
      collision.toppedNarrow(CAR_SEAT_BACK_TOP_HALF, () => collision.addCircle(seat.x, seat.z, 0.5, seat.top, false, true));
    });
  }

  return {
    name: 'dodgemsPlot',

    update({ elapsed }: FrameContext): void {
      // The one moving part in the park: the lights round the ride, twinkling
      // the same way the rink's own do.
      for (let i = 0; i < bulbs.length; i += 1) {
        const bulb = bulbs[i];
        if (!bulb) continue;
        bulb.scale.setScalar(0.82 + 0.3 * Math.sin(elapsed * 3 + i * 0.7));
      }
    },

    dispose(): void {
      parked.dispose();
      floorMaterial.dispose();
      glitterMaterial.dispose();
      glitterGeometry.dispose();
      ringMaterial.dispose();
      segmentGeometry.dispose();
      bulbGeometry.dispose();
      postGeometry.dispose();
      padA.dispose();
      padB.dispose();
      railMaterial.dispose();
      woodMaterial.dispose();
      for (const material of bulbMaterials) material.dispose();
      root.traverse((object) => {
        const mesh = object as Partial<Mesh>;
        mesh.geometry?.dispose();
      });
    },
  };
}

/**
 * The park-side wooden tree: the same silhouette as the one in the rink, minus
 * everything that moves.
 *
 * Kept separate from `tree.ts` on purpose — the rink's tree carries an apple
 * pool, a leaf system and a bird, and none of that should be sitting in the
 * park's scene graph being updated every frame for a prop nobody can hit.
 */
function buildStaticTree(rng: Rng): { tree: Group; plinth: Mesh; trunk: Mesh } {
  const tree = new Group();
  tree.name = 'dodgems:fakeTree';

  const barkMaterial = toonMaterial(PALETTE.wood);
  const barkDarkMaterial = toonMaterial(PALETTE.woodDark);
  const leafMaterial = toonMaterial(PALETTE.leafMid);
  const leafLightMaterial = toonMaterial(PALETTE.leafLight);
  const appleMaterial = toonMaterial(PALETTE.flowerRed);

  const plinth = solid(
    new Mesh(new CylinderGeometry(1.75, 1.95, FAKE_TREE_PLINTH_TOP, 20), toonMaterial(PALETTE.markerLemon)),
  );
  plinth.position.y = FAKE_TREE_PLINTH_TOP / 2;
  tree.add(plinth);
  addOutline(plinth, 0.026);

  const trunk = solid(new Mesh(new CylinderGeometry(0.6, 0.8, 3.0, 12), barkMaterial));
  trunk.position.y = 1.9;
  tree.add(trunk);
  addOutline(trunk, 0.026);

  for (let i = 0; i < 4; i += 1) {
    const angle = (i / 4) * TAU + 0.4;
    const plank = decal(new Mesh(new RoundedBoxGeometry(0.16, 2.8, 0.1, 3, 0.04), barkDarkMaterial));
    plank.position.set(Math.cos(angle) * 0.66, 1.9, Math.sin(angle) * 0.66);
    plank.lookAt(new Vector3(Math.cos(angle) * 4, 1.9, Math.sin(angle) * 4));
    tree.add(plank);
  }

  const canopy = new Group();
  canopy.position.y = 3.4;
  tree.add(canopy);

  const blobs: [number, number, number, number][] = [
    [0, 0.5, 0, 1.7],
    [-1.2, 0, 0.3, 1.15],
    [1.15, 0.1, -0.3, 1.25],
    [0.3, -0.1, 1.15, 1.0],
    [-0.4, 0.1, -1.2, 1.05],
  ];
  blobs.forEach(([x, y, z, radius], index) => {
    const blob = solid(
      new Mesh(new SphereGeometry(radius, 16, 12), index % 2 === 0 ? leafMaterial : leafLightMaterial),
    );
    blob.position.set(x, y, z);
    blob.scale.y = 0.88;
    canopy.add(blob);
    if (index < 2) addOutline(blob, 0.03);
  });

  const appleGeometry = new SphereGeometry(0.24, 12, 9);
  for (let i = 0; i < 6; i += 1) {
    const angle = (i / 6) * TAU + 0.4;
    const radius = rng.range(1.1, 1.6);
    const apple = solid(new Mesh(appleGeometry, appleMaterial));
    apple.position.set(Math.cos(angle) * radius, rng.range(-0.3, 0.5), Math.sin(angle) * radius);
    canopy.add(apple);
  }

  return { tree, plinth, trunk };
}

/** Wraps an angle difference into (-π, π]. */
function shortestAngle(delta: number): number {
  let d = delta % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}
