import {
  ConeGeometry,
  BufferGeometry,
  DataTexture,
  ExtrudeGeometry,
  Group,
  DoubleSide,
  LatheGeometry,
  LinearFilter,
  Mesh,
  type MeshToonMaterial,
  Path,
  Shape,
  Vector2,
  type Material,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE } from '../style/bridge';
import { addOutline, solid, toonMaterial } from '../style/materials';
import { createBalloonBurner } from './balloonBurner';
import type { AssetHandle } from '../style/asset';

/**
 * **The hot air balloon** — Jim, 19 Dec 2026: *"the balloon should have a
 * loosely woven basket that can be seen through"*.
 *
 * Chunky primitives (ART_DIRECTION §7): a square basket that is all open
 * sides — Jim, 21 Dec 2026: *"make the sides more open, and only the woven
 * latice on the floor"* — so a light frame of four corner posts and a padded
 * top rail to lean on, with the park in the open air between them, and a
 * woven lattice floor she looks down through at the park going by; a burner
 * on four poles over her head (`balloonBurner.ts`), its flame going up into a
 * striped envelope, which glows from inside like a lantern when it burns.
 *
 * Open, but never a way out: the basket's collider is the hull of all of it
 * (`BalloonRide`), the same box the posts and rail stand at, so nobody walks
 * in through a side from the deck; and she rides it carried, not walking.
 *
 * Every number the ride and the colliders need is exported from here, the one
 * owner: the ride stands her on {@link BALLOON_FLOOR_TOP}, the launch deck is
 * sized round {@link BALLOON_BASKET_HALF_WIDTH}, and the flight keeps
 * {@link BALLOON_ENVELOPE_RADIUS} clear of everything it passes.
 *
 * Origin at the bottom of the basket, centred; forward +Z.
 */

/** Half the basket's outside width, metres (it is square). */
export const BALLOON_BASKET_HALF_WIDTH = 1.15;
/** The floor's top, metres above the basket's bottom: where her feet go. */
export const BALLOON_FLOOR_TOP = 0.14;
/** The padded rim's top, metres above the basket's bottom. */
export const BALLOON_RIM_TOP = 1.3;
/** The envelope's widest radius, metres. */
export const BALLOON_ENVELOPE_RADIUS = 4.6;
/** The envelope's throat (its open bottom), metres above the basket's bottom. */
export const BALLOON_THROAT_Y = BALLOON_RIM_TOP + 2.7;
/** The envelope's height from throat to crown, metres. */
const ENVELOPE_HEIGHT = BALLOON_ENVELOPE_RADIUS * 2.15;
/** The whole balloon's height, basket bottom to crown, metres. */
export const BALLOON_HEIGHT = BALLOON_THROAT_Y + ENVELOPE_HEIGHT;

/** Where she stands in the basket, in its own frame: a little to the left of the middle. */
export const BALLOON_HER_SPOT = { x: -0.42, z: 0.1 } as const;
/** Where her companion stands beside her, in the basket's own frame. */
export const BALLOON_COMPANION_SPOT = { x: 0.52, z: 0.05 } as const;

/**
 * The woven floor: slats one way over slats the other, metres. Chunky, a
 * toy's, never thin; the gaps between are what she sees the park through —
 * Jim, 21 Dec 2026: *"still opaque floor"*. Six each way leaves a hand-wide
 * hole between slats, and about half of what she sees looking straight down
 * through the lattice is the park (`test/balloonEye.test.ts`). The floor's
 * collider is the basket's hull, solid whatever the gaps: she and her pets
 * stand on it.
 */
const SLAT_WIDTH = 0.08;
const SLAT_THICKNESS = 0.05;
const SLATS_EACH_WAY = 6;
/** How far each slat's ends run into the floor's frame, metres — buried, so no end face shows or meets another. */
const SLAT_BURY = 0.05;
/** The frame round the floor: its width in from the outside, and how far it stands proud of the slats. */
const FLOOR_FRAME_WIDTH = 0.18;
const FLOOR_FRAME_PROUD = 0.012;
/**
 * Half the width of the woven lattice inside the floor's frame, metres — the
 * part of the floor she sees the park through (`test/balloonEye.test.ts`
 * measures how much of it she does).
 */
export const BALLOON_WEAVE_HALF_WIDTH = BALLOON_BASKET_HALF_WIDTH - FLOOR_FRAME_WIDTH;
/** The floor's frame stands this far inside the posts' outer faces, so no face of the one lies in a face of the other. */
const FLOOR_FRAME_INSET = 0.012;
const POST_HALF = 0.09;
const RIM_THICKNESS = 0.16;
const GORES = 12;
/** The vent's lid at the crown: how wide, and how far it lifts, metres. */
const VENT_RADIUS = 1.15;
const VENT_LIFTS = 0.5;

export interface HotAirBalloonHandle extends AssetHandle {
  /** The basket and everything in it — what she stands in, and what is solid at her height. */
  readonly basket: Group;
  /** The striped envelope, solid on its own. */
  readonly envelope: Mesh;
  /** The burner's poles, cans, bottles and lines, solid on their own. */
  readonly burnerRig: Mesh;
  /** The burner at `heat`, 0 to 1 (at 0 its pilot flame), and how brightly the envelope shows it, 0 to 1. */
  burn(heat: number, glow: number, elapsed: number): void;
  /** The vent at the crown, 0 shut to 1 open: its lid lifts to let hot air out. */
  vent(open: number): void;
  dispose(): void;
}

/** The envelope's profile, (radius, height) from the throat up — a cosy teardrop. */
function envelopeProfile(): Vector2[] {
  const points: Vector2[] = [];
  const R = BALLOON_ENVELOPE_RADIUS;
  const H = ENVELOPE_HEIGHT;
  const widest = 0.6;
  const steps = 18;
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    let r: number;
    if (u <= widest) {
      const k = u / widest;
      r = R * (0.2 + 0.8 * Math.sin((Math.PI / 2) * k) ** 0.9);
    } else {
      const k = (u - widest) / (1 - widest);
      r = R * Math.sqrt(Math.max(0, 1 - k * k));
    }
    points.push(new Vector2(Math.max(r, i === steps ? 0 : 0.01), u * H));
  }
  return points;
}

/**
 * The parts as one geometry, `groups` keeping each part's own material slot.
 * Every part is taken unindexed first: the rounded boxes are, the cylinders
 * and lathes are not, and `mergeGeometries` gives back null for a mix.
 */
function merged(parts: readonly BufferGeometry[], groups = false): BufferGeometry {
  const geometry = mergeGeometries(parts.map((part) => (part.index ? part.toNonIndexed() : part)), groups);
  if (!geometry) throw new Error('hotAirBalloon: parts that will not merge (their attributes differ)');
  return geometry;
}

/** How the light in the envelope falls off up its cloth, throat to crown: brightest a little over the flame. */
function lanternMap(): DataTexture {
  const steps = 32;
  const data = new Uint8Array(steps * 4);
  for (let i = 0; i < steps; i += 1) {
    const up = i / (steps - 1);
    const lit = Math.round(255 * (0.1 + 0.9 * Math.exp(-(((up - 0.2) / 0.34) ** 2))));
    data.set([lit, Math.round(lit * (0.86 - 0.2 * up)), Math.round(lit * (0.6 - 0.3 * up)), 255], i * 4);
  }
  const map = new DataTexture(data, 1, steps);
  map.magFilter = map.minFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

function turned(geometry: BufferGeometry, angle: number): BufferGeometry {
  geometry.rotateY(angle);
  return geometry;
}

export function createHotAirBalloon(): HotAirBalloonHandle {
  const root = new Group();
  root.name = 'prop.hotAirBalloon';
  const basket = new Group();
  basket.name = 'hotAirBalloon:basket';
  root.add(basket);

  const half = BALLOON_BASKET_HALF_WIDTH;
  const rimBottom = BALLOON_RIM_TOP - RIM_THICKNESS;

  const wickerLight = toonMaterial(PALETTE.woodLight);
  const wicker = toonMaterial(PALETTE.wood);
  const frame = toonMaterial(PALETTE.woodDark);
  const materials: Material[] = [wickerLight, wicker, frame];

  // The floor: a frame round the edge, one closed piece, and inside it the
  // woven lattice — slats along X laid over slats along Z, their tops flush
  // with where she stands, the two layers through each other where they
  // cross so no face of one lies in a face of the other.
  const frameOuter = half - FLOOR_FRAME_INSET;
  const frameInner = BALLOON_WEAVE_HALF_WIDTH;
  const ring = new Shape()
    .moveTo(-frameOuter, -frameOuter)
    .lineTo(frameOuter, -frameOuter)
    .lineTo(frameOuter, frameOuter)
    .lineTo(-frameOuter, frameOuter)
    .lineTo(-frameOuter, -frameOuter);
  ring.holes.push(
    new Path()
      .moveTo(-frameInner, -frameInner)
      .lineTo(-frameInner, frameInner)
      .lineTo(frameInner, frameInner)
      .lineTo(frameInner, -frameInner)
      .lineTo(-frameInner, -frameInner),
  );
  const floorFrame = new ExtrudeGeometry(ring, { depth: BALLOON_FLOOR_TOP + FLOOR_FRAME_PROUD, bevelEnabled: false });
  // flat-ok: model-local, the extrusion's own axis stood upright
  floorFrame.rotateX(-Math.PI / 2);
  const over: BufferGeometry[] = [];
  const under: BufferGeometry[] = [];
  const reach = 2 * (frameInner + SLAT_BURY);
  for (let i = 0; i < SLATS_EACH_WAY; i += 1) {
    const across = -frameInner + ((i + 0.5) * (2 * frameInner)) / SLATS_EACH_WAY;
    const top = new RoundedBoxGeometry(reach, SLAT_THICKNESS, SLAT_WIDTH, 2, 0.015);
    top.translate(0, BALLOON_FLOOR_TOP - SLAT_THICKNESS / 2, across);
    over.push(top);
    const below = new RoundedBoxGeometry(SLAT_WIDTH, SLAT_THICKNESS, reach, 2, 0.015);
    below.translate(across, BALLOON_FLOOR_TOP - SLAT_THICKNESS * 1.35, 0);
    under.push(below);
  }
  const weave = new Mesh(merged([merged(over), merged(under)], true), [wickerLight, wicker]);
  weave.name = 'hotAirBalloon:weave';
  basket.add(solid(weave));

  // The frame: the floor's frame, the corner posts and the padded rail round
  // the top — and nothing else at the sides but open air.
  const frameParts: BufferGeometry[] = [floorFrame];
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    const post = new RoundedBoxGeometry(2 * POST_HALF, rimBottom - BALLOON_FLOOR_TOP + 0.02, 2 * POST_HALF, 2, 0.03);
    post.translate(sx * (half - POST_HALF), (BALLOON_FLOOR_TOP + rimBottom) / 2, sz * (half - POST_HALF));
    frameParts.push(post);
  }
  for (let side = 0; side < 4; side += 1) {
    // Two sides run the whole width and the other two butt between them, so
    // no two pieces of the rim share a face at the corners.
    const length = side % 2 === 0 ? 2 * half : 2 * (half - RIM_THICKNESS);
    const rim = new RoundedBoxGeometry(length, RIM_THICKNESS, RIM_THICKNESS, 1, 0.06);
    rim.translate(0, BALLOON_RIM_TOP - RIM_THICKNESS / 2, half - RIM_THICKNESS / 2);
    frameParts.push(turned(rim, (side * Math.PI) / 2));
  }
  const frameMesh = new Mesh(merged(frameParts), frame);
  frameMesh.name = 'hotAirBalloon:frame';
  addOutline(frameMesh, 0.02);
  basket.add(solid(frameMesh));

  // The burner: its poles stand on the corner posts, and its lines hold the envelope.
  const profile = envelopeProfile();
  const burner = createBalloonBurner({
    postOut: half - POST_HALF,
    rimTop: BALLOON_RIM_TOP,
    floorTop: BALLOON_FLOOR_TOP,
    throatY: BALLOON_THROAT_Y,
    throatRadius: profile[0]!.x,
  });
  root.add(burner.root);

  // The envelope: twelve gores in three colours, one mesh, outlined whole.
  const colours = [PALETTE.slideRail, PALETTE.flowerYellow, PALETTE.buildingRoof] as const;
  // Both sides: from the basket she looks up through the open throat at the inside of it.
  const lantern = lanternMap();
  const goreMaterials: MeshToonMaterial[] = colours.map((colour) => {
    const cloth = toonMaterial(colour, { side: DoubleSide, emissive: colour, emissiveIntensity: 0 });
    cloth.emissiveMap = lantern;
    return cloth;
  });
  materials.push(...goreMaterials);
  const byColour: BufferGeometry[][] = colours.map(() => []);
  const step = (2 * Math.PI) / GORES;
  for (let i = 0; i < GORES; i += 1) {
    byColour[i % colours.length]!.push(new LatheGeometry(profile, 4, i * step, step));
  }
  const envelopeGeometry = merged(
    byColour.map((list) => merged(list)),
    true,
  );
  const envelope = new Mesh(envelopeGeometry, goreMaterials);
  envelope.position.y = BALLOON_THROAT_Y;
  envelope.name = 'hotAirBalloon:envelope';
  addOutline(envelope, 0.03);
  root.add(solid(envelope));

  // The vent's lid, a round of cloth over the crown.
  const crown = profile[profile.length - 1]!.y;
  // As steep as the cloth it lies on, a hair above it.
  const shoulder = profile[profile.length - 2]!;
  // flat-ok: model-local, two points on the envelope's own outline
  const lidHeight = (VENT_RADIUS * (crown - shoulder.y)) / shoulder.x;
  const lidCloth = toonMaterial(PALETTE.flowerYellow, { side: DoubleSide });
  materials.push(lidCloth);
  const lid = new Mesh(new ConeGeometry(VENT_RADIUS, lidHeight, 2 * GORES, 1, true), lidCloth);
  lid.name = 'hotAirBalloon:vent';
  addOutline(lid, 0.03);
  envelope.add(solid(lid));
  const setVent = (open: number): void => void lid.position.set(0, crown - lidHeight / 2 + 0.03 + VENT_LIFTS * open, 0);
  setVent(0);

  const geometries = new Set<BufferGeometry>();
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    geometries.add(object.geometry as BufferGeometry);
    if (object.parent === burner.root) materials.push(object.material as Material);
  });

  return {
    root,
    height: BALLOON_HEIGHT,
    basket,
    envelope,
    burnerRig: burner.rig,
    burn(heat, glow, elapsed): void {
      burner.burn(heat, elapsed);
      for (const cloth of goreMaterials) cloth.emissiveIntensity = glow;
    },
    vent: setVent,
    dispose(): void {
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      lantern.dispose();
    },
  };
}
