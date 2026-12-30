import {
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { roundedBox } from '../../core/detail';
import { PALETTE } from '../../core/palette';
import { Rng, TAU } from '../../core/mathUtils';
import { addOutline, decal, groundMaterial, solid, toonMaterial, GLOW } from '../../art/style/materials';
import { revolvedSolid } from '../../art/style/shapes';
import { bendOntoSphere, SPHERE_WARP_MAX_SEGMENT } from '../../world/geo/warp';
import { ANCHORS_BY_ID } from '../../world/anchors';
import { hidesBooth } from '../../world/ticketBooth/spots';
import { STALL_PLACEMENTS } from '../stallPlacement';
import type { AnchorPlots } from '../../world/AnchorPlots';
import type { Physics } from '../../physics/Physics';
import type { FrameContext, GameSystem } from '../../core/types';
import { createCar, PARKED_CAR } from './car';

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
/** The barrier's rail ring: its centre's height above the rink, and its tube's radius. */
const BARRIER_RAIL_Y = 1.0;
const BARRIER_RAIL_TUBE = 0.14;
/** The fake tree's plinth top, above the rink. */
const FAKE_TREE_PLINTH_TOP = 0.4;
/** The light posts round the rink: their height (the flag sits on top) and their foot's radius. */
const POST_HEIGHT = 3.4;
const POST_FOOT_RADIUS = 0.14;
const POSTS = 8;

/** How big a bulb is as it pulses, and how much bigger and smaller it gets. */
const BULB_MIDDLE = 0.82;
const BULB_SWELL = 0.3;

export function buildDodgemsPlot(
  anchorPlots: AnchorPlots,
  physics: Physics,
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
  const floorMaterial = groundMaterial(PALETTE.trampolinePad);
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
        { materialOf: (edge) => (edge === 3 ? 1 : 0), alongGround: SPHERE_WARP_MAX_SEGMENT },
      ),
      [toonMaterial(PALETTE.buildingTrimDeep), floorMaterial],
    ),
  );
  rink.name = 'dodgems-rink';
  root.add(rink);
  // The floor she drives and walks on, its kerb and its skirt: its own
  // triangles (#891). The old engine had no floor here at all; she stood on
  // the grass 16 cm under it.
  physics.solid(rink, 'mesh', 'dodgems rink');

  const glitterMaterial = toonMaterial(PALETTE.blossomWhite, { transparent: true, opacity: 0.75, glow: GLOW });
  const glitterGeometry = new CircleGeometry(0.11, 6);
  for (let i = 0; i < 54; i += 1) {
    const radius = Math.sqrt(rng.unit()) * (RINK_RADIUS - 0.5);
    const angle = rng.range(0, TAU);
    const fleck = decal(new Mesh(glitterGeometry, glitterMaterial));
    fleck.rotation.x = -Math.PI / 2;
    fleck.position.set(Math.cos(angle) * radius, deck + 0.01, Math.sin(angle) * radius);
    root.add(fleck);
  }

  const ringMaterial = toonMaterial(PALETTE.buildingFloorAlt, { transparent: true, opacity: 0.3, glow: GLOW });
  const ring = decal(new Mesh(new RingGeometry(RINK_RADIUS * 0.56, RINK_RADIUS * 0.62, 56), ringMaterial));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = deck + 0.012;
  root.add(ring);

  // --- the barrier ----------------------------------------------------------
  const railMaterial = toonMaterial(PALETTE.buildingTrim);
  const woodMaterial = toonMaterial(PALETTE.woodLight);

  const padsAt: Matrix4[] = [];
  const padColours: number[] = [];
  for (let i = 0; i < BARRIER_SEGMENTS; i += 1) {
    const angle = (i / BARRIER_SEGMENTS) * TAU;
    // Leave the doorway open.
    if (Math.abs(shortestAngle(angle - gapAngle)) < GAP_HALF_ANGLE) continue;

    const x = Math.cos(angle) * (RINK_RADIUS + 0.4);
    const z = Math.sin(angle) * (RINK_RADIUS + 0.4);
    // Tangent to the ring, not radial.
    padsAt.push(new Matrix4().makeRotationY(-angle + Math.PI / 2).setPosition(x, deck + 0.5, z));
    padColours.push(i % 2 === 0 ? PALETTE.markerPink : PALETTE.buildingWall);
  }
  // One draw, and each pad cheaper from far off.
  const pads = solid(new InstancedMesh(roundedBox(2.05, 0.95, 0.5, 0.18), toonMaterial(0xffffff), padsAt.length));
  pads.name = 'dodgems:pads';
  const padColour = new Color();
  padsAt.forEach((at, i) => {
    pads.setMatrixAt(i, at);
    pads.setColorAt(i, padColour.set(padColours[i]!));
  });
  // Beside the ride rather than in it: they never move, so they are drawn pad by pad.
  plot.add(pads);
  // The pads themselves, as drawn (#891). The rail ring along their tops is
  // not solid: it is one ring, drawn right across the doorway at chest
  // height, and solid it would shut the way in.
  physics.solidInstances(pads, 'box', 'dodgems barrier');

  // --- posts, lights and flags ---------------------------------------------
  // The bulbs and the flags, each kind one draw: a colour to each, on one glowing paint.
  const lit = toonMaterial(0xffffff, { glow: 0.85 });
  const alight = (geometry: BufferGeometry, at: readonly (readonly [Matrix4, number])[]): InstancedMesh => {
    const mesh = decal(new InstancedMesh(geometry, lit, at.length));
    const colour = new Color();
    at.forEach(([matrix, value], i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, colour.set(value));
    });
    plot.add(mesh);
    return mesh;
  };
  const flagsAt: [Matrix4, number][] = [];
  const bulbsAt: [Matrix4, number][] = [];
  const bulbGeometry = new SphereGeometry(0.16, 10, 5);
  const postGeometry = new CylinderGeometry(0.11, POST_FOOT_RADIUS, POST_HEIGHT, 8);

  // The string hangs post to post, and is left out of any span that would hang
  // between the ride's ticket booth and the camera.
  const booth = STALL_PLACEMENTS.dodgems.position;
  const postAngle = (i: number): number => (i / POSTS) * TAU + 0.4;
  const open = Array.from({ length: POSTS }, (_, i) =>
    Array.from({ length: 13 }, (__, k) => postAngle(i) + ((k / 12) * TAU) / POSTS).some((angle) =>
      hidesBooth(booth, [centreX + Math.cos(angle) * (RINK_RADIUS + 0.9), centreZ + Math.sin(angle) * (RINK_RADIUS + 0.9)]),
    ),
  );
  for (let i = 0; i < POSTS; i += 1) {
    const angle = postAngle(i);
    if (open[i] && open[(i + POSTS - 1) % POSTS]) continue;
    if (Math.abs(shortestAngle(angle - gapAngle)) < GAP_HALF_ANGLE) continue;
    const x = Math.cos(angle) * (RINK_RADIUS + 0.9);
    const z = Math.sin(angle) * (RINK_RADIUS + 0.9);
    const post = solid(new Mesh(postGeometry, woodMaterial));
    post.position.set(x, POST_HEIGHT / 2, z);
    root.add(post);
    // A post she can see is a post she bumps into, as drawn.
    physics.solid(post, 'hull', 'dodgems post');

    flagsAt.push([new Matrix4().makeRotationZ(-0.42).setPosition(x, 3.6, z), BULB_COLOURS[i % BULB_COLOURS.length]!]);
  }

  const wireMaterial = toonMaterial(PALETTE.woodDark);
  const wireOver = (start: number, arc: number): void => {
    const wire = decal(new Mesh(new TorusGeometry(RINK_RADIUS + 0.9, 0.035, 5, Math.ceil((arc / TAU) * 72), arc).rotateZ(start), wireMaterial));
    wire.rotation.x = Math.PI / 2;
    wire.position.y = 3.3;
    root.add(wire);
  };
  if (!open.includes(true)) wireOver(0, TAU);
  // One run from each span that is hung and follows one that is not.
  open.forEach((left, i) => {
    if (left || !open[(i + POSTS - 1) % POSTS]) return;
    let spans = 1;
    while (!open[(i + spans) % POSTS]) spans += 1;
    wireOver(postAngle(i), (spans * TAU) / POSTS);
  });

  for (let i = 0; i < 22; i += 1) {
    const angle = (i / 22) * TAU;
    if (open[Math.floor((((angle - 0.4 + TAU) % TAU) / TAU) * POSTS)]) continue;
    bulbsAt.push([new Matrix4().makeTranslation(Math.cos(angle) * (RINK_RADIUS + 0.9), 3.16, Math.sin(angle) * (RINK_RADIUS + 0.9)), BULB_COLOURS[i % BULB_COLOURS.length]!]);
  }
  const flags = alight(new ConeGeometry(0.24, 0.62, 3), flagsAt);
  const bulbs = alight(bulbGeometry, bulbsAt);

  const railRing = solid(
    new Mesh(new TorusGeometry(RINK_RADIUS + 0.45, BARRIER_RAIL_TUBE, 6, 72), railMaterial),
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
  physics.solid(plinthMesh, 'hull', 'dodgems tree');
  physics.solid(trunkMesh, 'hull', 'dodgems tree');

  // --- a parked car ---------------------------------------------------------
  // RiPika is already sitting in one, waiting. It is the single strongest hint
  // that the thing in the middle of the garden is a ride you can get into.
  const parked = createCar(PARKED_CAR);
  parked.root.position.set(
    Math.cos(gapAngle + 1.1) * 4.6,
    deck,
    Math.sin(gapAngle + 1.1) * 4.6,
  );
  parked.root.rotation.y = -gapAngle + 0.6;
  root.add(parked.root);
  // The car's body round, its seat's back a box (#891); RiPika is soft.
  physics.solid(parked.solidParts.body, 'hull', 'dodgems car');
  physics.solid(parked.solidParts.seat, 'box', 'dodgems car');

  // A rink 19 m across is big enough for Jim's 13 cm rule: warped onto the
  // planet once, here, before any of its solids is made from it.
  bendOntoSphere(plot);

  // Where each bulb now is: it pulses about its own middle there.
  const places = bulbsAt.map((_, i) => {
    const place = new Matrix4();
    bulbs.getMatrixAt(i, place);
    return place;
  });
  const swell = new Vector3();
  const now = new Matrix4();
  const pulse = (size: (i: number) => number): void => places.forEach((place, i) => bulbs.setMatrixAt(i, now.copy(place).scale(swell.setScalar(size(i)))));
  // What they are culled by holds them at their biggest.
  pulse(() => BULB_MIDDLE + BULB_SWELL);
  bulbs.computeBoundingSphere();

  return {
    name: 'dodgemsPlot',

    update({ elapsed }: FrameContext): void {
      // The one moving part in the park: the lights round the ride, twinkling
      // the same way the rink's own do.
      pulse((i) => BULB_MIDDLE + BULB_SWELL * Math.sin(elapsed * 3 + i * 0.7));
      bulbs.instanceMatrix.needsUpdate = true;
    },

    dispose(): void {
      parked.dispose();
      floorMaterial.dispose();
      glitterMaterial.dispose();
      glitterGeometry.dispose();
      ringMaterial.dispose();
      pads.removeFromParent();
      pads.geometry.dispose();
      (pads.material as Material).dispose();
      bulbGeometry.dispose();
      postGeometry.dispose();
      railMaterial.dispose();
      woodMaterial.dispose();
      lit.dispose();
      flags.removeFromParent();
      flags.geometry.dispose();
      bulbs.removeFromParent();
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
    const plank = decal(new Mesh(new RoundedBoxGeometry(0.16, 2.8, 0.1, 1, 0.04), barkDarkMaterial));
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
      new Mesh(new SphereGeometry(radius, 16, 8), index % 2 === 0 ? leafMaterial : leafLightMaterial),
    );
    blob.position.set(x, y, z);
    blob.scale.y = 0.88;
    canopy.add(blob);
    if (index < 2) addOutline(blob, 0.03);
  });

  const appleGeometry = new SphereGeometry(0.24, 10, 5);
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
