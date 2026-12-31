import {
  alongBoundary,
  PARK_BOUNDARY,
  terrainEdgeRadius,
  type EdgeStation,
  type ParkBoundary,
} from './boundary';
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  type MeshToonMaterial,
  Quaternion,
  SphereGeometry,
  ShapeUtils,
  Vector2,
  Vector3,
} from 'three';
import {
  TERRAIN_RADIUS,
  TERRAIN_SEGMENTS_AROUND,
} from '../core/constants';
import { PALETTE } from '../core/palette';
import { isChristmas } from '../core/season';
import { snowSettlesOn } from './lyingSnow';
import { bandsLawn } from './bandedGround';
import { mowsLawn } from './mownLawn';
import { grassTexture, pinkStoneTexture, snowyGrassTexture } from '../core/textures';
import { HILL_HEIGHT, HILL_WIDTH, LATTICE_HALF, LATTICE_PITCH, wholeBlock } from './hills';
import { GROUND_SPHERE_RADIUS } from './parkSize';
import { planetRadiusAt, placeOnSphere, terrainDiscColumn, terrainHeight, tiltToSphere, upAt } from './terrain';
import { FarGround } from './farGround';
import { cutRoundHole, type GroundMesh } from './groundHole';
import { BALL_PIT_WALL_FOOT_RADIUS, BALL_PIT_WALL_SIDES, BALL_PIT_X, BALL_PIT_Z } from './building/layout';
import { buildPaths, layPaths, type DrawnPaths, type PathGround } from './pathGraph';
import type { Physics } from '../physics/Physics';
import { BOUNDARY_MASONRY_SOLIDS, BOUNDARY_WALL_COLLISION_HALF, BOUNDARY_WALL_OWNER } from './boundary';
import { parkEdgeLeash } from './parkEdgeLeash';
import { NOT_GROUND } from './measuredTop';
import { ENTRANCE_GATE_HALF_WIDTH, entranceGateFrame } from './entrance/layout';
import { parkGateFeet } from './entrance/gateArch';
import { withoutInk } from '../core/inkLook';
import { groundLook, groundMaterial, toonMaterial } from '../art/style/materials';

/**
 * The ground itself: grassy terrain, the winding paths and the pink stone
 * boundary wall.
 *
 * Everything here is static — built once, never updated — so it is a plain
 * builder rather than a GameSystem.
 */
/**
 * Half the width the boundary masonry occupies about the park's outline, in
 * metres — the pillar caps, which are the widest part of it.
 *
 * Exported because anything asking "is this thing clear of the park wall?" has
 * to measure against the *widest* stone, not the collision half-width (0.45)
 * that only the physics sees. A rail passing 0.5 m outside the outline would
 * clear the collider and still be driven straight through a pillar cap.
 *
 * Exported rather than copied, deliberately. This session alone has produced
 * four bugs of the form "the same number declared twice, then diverging" —
 * two stall stand points (#114), two `ParkBoundary` types, two `circleBoundary`
 * functions, and a `BRIDGE_RISE` that no longer matched the locomotive it was
 * supposed to clear. A number that describes built geometry belongs to the
 * module that builds it.
 */
export const BOUNDARY_MASONRY_HALF_WIDTH = 0.86;

// Half-thickness of the boundary wall as collision sees it — owned by
// `boundary.ts` (narrower than BOUNDARY_MASONRY_HALF_WIDTH: the pillar caps
// bulge past the run of blocks and nothing needs to collide with them).
export { BOUNDARY_WALL_COLLISION_HALF };

export class Garden {
  readonly group = new Group();
  /**
   * **The rest of the planet, past the terrain disc, out to the horizon**
   * (`farGround.ts`). Scenery: no collider, and deliberately not under
   * {@link group} — `World` makes it a `garden` root of its own, so it comes
   * and goes with the park without being read as part of it.
   */
  readonly farGround: FarGround;
  private paths: DrawnPaths | null = null;

  constructor(physics: Physics) {
    this.group.name = 'garden';

    const { mesh: terrain, rimNormals } = buildTerrain();
    this.group.add(terrain);
    // The ground she walks on is the ground she sees: the drawn terrain.
    physics.solid(terrain, 'mesh', 'ground');
    // The ground past it, joined on at its rim, in its own material.
    this.farGround = new FarGround({
      radius: terrainEdgeRadius(),
      normals: rimNormals,
      material: terrain.material as MeshToonMaterial,
      uvMetres: GRASS_TILE_METRES,
      colour: grassColour,
    });
    layPaths();
    this.group.add(buildBoundaryWall(physics));
  }

  /** Draws the path network, once `World` has added the last street to it: until then it is only laid ({@link layPaths}). */
  drawPaths(ground?: PathGround): void {
    this.paths = buildPaths(ground);
    this.group.add(this.paths.kerb, this.paths.surface);
  }

  /**
   * Feet on the paving she sees. Called once everything has been placed: until
   * then the ground is the lawn, which is what a saved park was laid on.
   */
  walkOnPaths(physics: Physics): void {
    const { kerb, surface, underfoot } = this.paths!;
    physics.solidPart([surface, kerb], underfoot, 'mesh', 'ground');
  }
}

/**
 * Rolling grass, built as a disc that ends a little way past the boundary wall.
 *
 * Why a disc and not an endless plane? Because the camera is orthographic and
 * tilted 38° down, so it only ever shows about 36 metres of ground depth — an
 * endless plane fills the frame completely and you never see the sky, which
 * would waste the entire day/night cycle. Ending the ground at
 * {@link TERRAIN_RADIUS} turns the park into a diorama on a hilltop: walk near
 * the edge and the sunset, the stars and the distant hills come into view.
 *
 * The visible cut edge is masked by the treeline in `Scenery`.
 */
function buildTerrain(): { readonly mesh: Mesh; readonly rimNormals: Float32Array } {
  const segments = TERRAIN_SEGMENTS_AROUND;

  const positions: number[] = [];
  const uvs: number[] = [];
  const colours: number[] = [];

  const tint = new Color();
  const column = { x: 0, z: 0 };

  const ground: GroundMesh = {
    positions,
    indices: [],
    addVertex(x, height, z) {
      positions.push(x, height, z);

      // UVs come from world position so the grass tiles at a constant scale
      // instead of smearing out towards the rim.
      uvs.push(x / GRASS_TILE_METRES, z / GRASS_TILE_METRES);

      grassColour(x, height, z, 1, tint);
      colours.push(tint.r, tint.g, tint.b);
      return positions.length / 3 - 1;
    },
  };

  // The lattice the ground's height is kept on, corner for corner and cut the
  // same way (`hills.ts`), out to a couple of cells short of the rim…
  const edge = terrainEdgeRadius();
  const cells = Math.ceil(edge / LATTICE_PITCH);
  const corners = new Map<number, number>();
  const cornerAt = (c: number, r: number): number => {
    const key = (r + cells) * (2 * cells + 1) + c + cells;
    let index = corners.get(key);
    if (index === undefined) {
      const x = c * LATTICE_PITCH;
      const z = r * LATTICE_PITCH;
      corners.set(key, (index = ground.addVertex(x, terrainHeight(x, z), z)));
    }
    return index;
  };
  const inside = (c: number, r: number): boolean => Math.hypot(c, r) * LATTICE_PITCH <= edge - RIM_BAND;
  /** The lattice's own edge, as its triangles wind it: from corner to corner. */
  const sides = new Map<string, readonly [number, number]>();
  const triangle = (a: number, b: number, c: number): void => {
    ground.indices.push(a, b, c);
    for (const [from, to] of [[a, b], [b, c], [c, a]] as const) {
      // A side both ways round is inside; once only, it is on the edge.
      if (!sides.delete(`${to}>${from}`)) sides.set(`${from}>${to}`, [from, to]);
    }
  };
  // Four cells that are flat are two triangles, not eight (`hills.ts`'s
  // `wholeBlock`), taking in the corner halfway along any side they share with
  // smaller ones, so the two meet corner for corner.
  const drawnWhole = (c: number, r: number): boolean =>
    wholeBlock(c, r) && [0, 1, 2].every((dc) => [0, 1, 2].every((dr) => inside(c + dc, r + dr)));
  /** The triangles of a fan about `corners[0]`. */
  const fan = (points: readonly number[]): void => {
    for (let i = 1; i + 1 < points.length; i += 1) triangle(points[0] as number, points[i] as number, points[i + 1] as number);
  };
  for (let r = -LATTICE_HALF; r < LATTICE_HALF; r += 2) {
    for (let c = -LATTICE_HALF; c < LATTICE_HALF; c += 2) {
      if (drawnWhole(c, r)) {
        const right = cornerAt(c + 2, r);
        const down = cornerAt(c, r + 2);
        const half = (whole: boolean, hc: number, hr: number): number[] => (whole ? [] : [cornerAt(hc, hr)]);
        const west = half(drawnWhole(c - 2, r), c, r + 1);
        const north = half(drawnWhole(c, r - 2), c + 1, r);
        const south = half(drawnWhole(c, r + 2), c + 1, r + 2);
        const east = half(drawnWhole(c + 2, r), c + 2, r + 1);
        // Fanned from a corner no split side runs from, or from the split point itself: never three corners in a line.
        const wedge = (from: number, one: number[], across: number, to: number, other: number[]): void => {
          // from → (one) → across → to → (other), `across`-`to` being the diagonal.
          if (one.length > 0) fan([one[0] as number, across, to, ...other, from]);
          else if (other.length > 0) fan([other[0] as number, from, across, to]);
          else fan([from, across, to]);
        };
        wedge(cornerAt(c, r), west, down, right, north);
        wedge(cornerAt(c + 2, r + 2), east, right, down, south);
        continue;
      }
      for (const [dc, dr] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
        const [i, j] = [c + dc, r + dr];
        if (!inside(i, j) || !inside(i + 1, j) || !inside(i, j + 1) || !inside(i + 1, j + 1)) continue;
        const right = cornerAt(i + 1, j);
        const down = cornerAt(i, j + 1);
        triangle(cornerAt(i, j), down, right);
        triangle(right, down, cornerAt(i + 1, j + 1));
      }
    }
  }
  // …and from there a band of triangles out to the rim, which is the far
  // ground's first ring vertex for vertex.
  const rim = positions.length / 3;
  for (let segment = 0; segment < segments; segment += 1) {
    const { x, z } = terrainDiscColumn(segment, edge, column);
    ground.addVertex(x, terrainHeight(x, z), z);
  }
  zipToRim(ground, new Map(sides.values()), rim, segments);

  // The ball pit is sunk into the ground: the grass stops at its bowl's wall,
  // so she wades down onto its floor rather than walking over grass drawn
  // through the balls (her floor is the ground she sees, #891).
  // Its frame is the plot's (`AnchorPlots`: stood on the sphere at its foot).
  const pitFoot = new Vector3(BALL_PIT_X, terrainHeight(BALL_PIT_X, BALL_PIT_Z), BALL_PIT_Z);
  const pitFrame = tiltToSphere(pitFoot.x, pitFoot.y, pitFoot.z);
  cutRoundHole(ground, pitFoot, pitFrame, BALL_PIT_WALL_FOOT_RADIUS, BALL_PIT_WALL_SIDES, terrainHeight);

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colours), 3));
  // How far inside the wall: the lawn is mown as far as that, and the woods past it are not.
  if (groundLook !== 'blended' && !isChristmas()) {
    geometry.setAttribute('mown', new BufferAttribute(Float32Array.from({ length: positions.length / 3 }, (_, i) => PARK_BOUNDARY.distanceToEdge(positions[i * 3] as number, positions[i * 3 + 2] as number)), 1));
  }
  geometry.setIndex(ground.indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  // The rim's normals, for the far ground's first ring (see `FarGroundSeam`).
  const normal = geometry.getAttribute('normal') as BufferAttribute;
  const rimNormals = new Float32Array(segments * 3);
  for (let segment = 0; segment < segments; segment += 1) {
    const vertex = rim + segment;
    rimNormals[segment * 3] = normal.getX(vertex);
    rimNormals[segment * 3 + 1] = normal.getY(vertex);
    rimNormals[segment * 3 + 2] = normal.getZ(vertex);
  }

  const flat = groundLook !== 'blended';
  const material = withoutInk(groundMaterial(0xffffff, { ...(flat ? {} : { map: isChristmas() ? snowyGrassTexture(1) : grassTexture(1) }), vertexColors: true }), 'ground');
  // At Christmas it is snow from the start, painted so.
  if (!isChristmas() && !flat) snowSettlesOn(material, GRASS_TILE_METRES);
  mowsLawn(material, GRASS_TILE_METRES);
  bandsLawn(material, GRASS_TILE_METRES, isChristmas() ? SNOW : GRASS);

  const mesh = new Mesh(geometry, material);
  mesh.name = 'terrain';
  mesh.receiveShadow = true;
  // Where the rim's vertices start, for whoever checks the join.
  mesh.userData['rimStart'] = rim;
  return { mesh, rimNormals };
}

/** How far short of the rim the lattice stops, metres: room for {@link zipToRim}'s triangles. */
const RIM_BAND = 0.8;

/**
 * **Joins the lattice's stepped edge to the round rim**: the band between the
 * two, cut into triangles in plan with every corner of both used, so there is
 * no gap and no overlap.
 */
function zipToRim(ground: GroundMesh, open: ReadonlyMap<number, number>, rim: number, segments: number): void {
  const loop: number[] = [];
  const first = open.keys().next().value as number;
  let at = first;
  do {
    loop.push(at);
    at = open.get(at) as number;
  } while (at !== first && loop.length <= open.size);
  if (loop.length !== open.size) throw new Error(`terrain: the lattice's edge is not one loop (${loop.length} of ${open.size} corners)`);
  const outer = Array.from({ length: segments }, (_unused, k) => rim + k);
  const { positions, indices } = ground;
  const inPlan = (vertex: number): Vector2 => new Vector2(positions[vertex * 3] as number, positions[vertex * 3 + 2] as number);
  const corners = [...outer, ...loop];
  const plan = corners.map(inPlan);
  // Wound to face the sky: z before x, as the lattice's own are.
  const triangles = (ShapeUtils.triangulateShape(outer.map(inPlan), [loop.map(inPlan)]) as Corners[]).map(([a, b, c]): Corners => (facesSky(plan, a, b, c) > 0 ? [a, b, c] : [a, c, b]));
  joinNearest(plan, triangles);
  for (const [a, b, c] of triangles) indices.push(corners[a] as number, corners[b] as number, corners[c] as number);
}

type Corners = [number, number, number];

/** Twice a triangle's area in plan: positive if it is wound to face the sky. */
function facesSky(plan: readonly Vector2[], a: number, b: number, c: number): number {
  const [p, q, r] = [plan[a] as Vector2, plan[b] as Vector2, plan[c] as Vector2];
  // flat-ok: a plan's own two axes, x and z; no height in it
  return (q.y - p.y) * (r.x - p.x) - (q.x - p.x) * (r.y - p.y);
}

/**
 * **Turns `triangles` until each joins corners near each other** (Delaunay's
 * rule, a side at a time): cut any other way the band has slivers tens of metres
 * long, and the ground between their ends is metres off the hill's.
 */
function joinNearest(plan: readonly Vector2[], triangles: Corners[]): void {
  const bySide = new Map<number, number>();
  const side = (a: number, b: number): number => a * plan.length + b;
  const enter = (t: number): void => (triangles[t] as Corners).forEach((a, k, of) => bySide.set(side(a, of[(k + 1) % 3] as number), t));
  triangles.forEach((_unused, t) => enter(t));
  const angleAt = (a: number, b: number, c: number): number => {
    const [o, p, q] = [plan[a] as Vector2, plan[b] as Vector2, plan[c] as Vector2];
    // flat-ok: a plan's own two axes, x and z; no height in it
    return Math.atan2(Math.abs((p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x)), (p.x - o.x) * (q.x - o.x) + (p.y - o.y) * (q.y - o.y));
  };
  for (let turned = 1, pass = 0; turned > 0 && pass < 50; pass += 1) {
    turned = 0;
    for (let t = 0; t < triangles.length; t += 1) {
      for (let k = 0; k < 3; k += 1) {
        const of = triangles[t] as Corners;
        const [a, b, c] = [of[k], of[(k + 1) % 3], of[(k + 2) % 3]] as Corners;
        const other = bySide.get(side(b, a));
        if (other === undefined) continue;
        const d = (triangles[other] as Corners).find((corner) => corner !== a && corner !== b) as number;
        if (angleAt(c, a, b) + angleAt(d, a, b) <= Math.PI + 1e-6) continue;
        if (facesSky(plan, a, d, c) <= 1e-6 || facesSky(plan, d, b, c) <= 1e-6) continue;
        bySide.delete(side(a, b));
        bySide.delete(side(b, a));
        triangles[t] = [a, d, c];
        triangles[other] = [d, b, c];
        enter(t);
        enter(other);
        turned += 1;
        break;
      }
    }
  }
}

/** The hill height at which the lawn is as light, or as far down as dark, as it gets, metres. */
const HILL_SHOWS_AT = 0.34 * HILL_HEIGHT;
/** Which way in plan the painted light on the hills comes from: from her left as the camera looks, so a slope is lit across the screen. */
const LIT_FROM_X = -0.6;
const LIT_FROM_Z = 0.8;
/** How much of its brightness the lawn gains or loses for each unit of slope — more where the hills are wide and low, or none would show — and the most it may. */
const SLOPE_SHOWS = (0.195 * HILL_WIDTH) / HILL_HEIGHT;
const SLOPE_SHOWS_MOST = 0.38;
const GRASS = /* @__PURE__ */ new Color(PALETTE.grass);
const GRASS_LIGHT = /* @__PURE__ */ new Color(PALETTE.grassLight);
const GRASS_DARK = /* @__PURE__ */ new Color(PALETTE.grassDark);
const SNOW = /* @__PURE__ */ new Color(PALETTE.snow);
const SNOW_LIGHT = /* @__PURE__ */ new Color(PALETTE.blossomWhite);
const SNOW_SHADE = /* @__PURE__ */ new Color(PALETTE.snowShade);

/**
 * **The lawn's vertex colour at a point** — the one owner of it, for the
 * terrain disc and for the far ground past it, which must match it colour for
 * colour where they meet. `wobble` is 1 for the lawn's own colour; the far
 * ground fades it out where its vertices are too far apart to draw it (see
 * `farGround.ts`), leaving the wobble's mean.
 */
function grassColour(x: number, height: number, z: number, wobble: number, out: Color): void {
  // High ground catches more light, hollows read cooler and darker: by how
  // high the hill stands over the ball, whichever way up it is.
  const t = (planetRadiusAt(x, height, z) - GROUND_SPHERE_RADIUS) / HILL_SHOWS_AT;
  const snowy = isChristmas();
  out.copy(snowy ? SNOW : GRASS);
  if (t >= 0) out.lerp(snowy ? SNOW_LIGHT : GRASS_LIGHT, Math.min(1, t));
  else out.lerp(snowy ? SNOW_SHADE : GRASS_DARK, Math.min(1, -t));

  // One side of every hill is lighter and the other darker, as painted hills
  // are: the lawn is lit in flat bands, and says nothing of a gentle slope by
  // itself. Only near by, with the wobble.
  let lean = 0;
  if (wobble > 0) {
    const over = (px: number, pz: number): number => planetRadiusAt(px, terrainHeight(px, pz), pz);
    lean = (LIT_FROM_X * (over(x + 1, z) - over(x - 1, z)) + LIT_FROM_Z * (over(x, z + 1) - over(x, z - 1))) / 2;
    lean = wobble * Math.max(-SLOPE_SHOWS_MOST, Math.min(SLOPE_SHOWS_MOST, lean * SLOPE_SHOWS));
  }
  // A slow wobble breaks up the regularity of the green.
  const brightness = (0.94 + wobble * 0.08 * Math.sin(x * 0.31 + z * 0.27)) * (1 - lean);
  // Snow throws back nearly all the light there is.
  out.multiplyScalar(snowy ? brightness * 1.15 : brightness);
}

/** The park's edge leash lives in `parkEdgeLeash.ts`; its name is asked for here by older readers. */
export { PARK_EDGE_SOLID } from './parkEdgeLeash';

/**
 * The cute pink stone boundary wall: two courses of cobbles round the park's
 * edge, with fatter pillars capped by rounded balls at regular intervals.
 *
 * The stone is **one mesh, extruded along the park's planned edge** (Jim, 15
 * December 2026: *"currently it is a series of interlocking 'z'-like shapes.
 * I think this can be a generated mesh instead, following the planned
 * curvature"*). It was some 700 bonded blocks, each a box set along a chord of
 * the curve, so every joint stepped out of line with the next — the "z" — and
 * most of their faces stood hidden inside one another, in the pillars, or
 * under the grass. See {@link buildWallStone}.
 */
function buildBoundaryWall(physics: Physics): Group {
  const group = new Group();
  group.name = 'boundary-wall';

  // The gate's opening, cut along the edge itself and closed onto the arch's
  // piers — see {@link gateOpening}.
  const opening = gateOpening(PARK_BOUNDARY);
  // Pillars with rounded caps — the gate's own two posts stand in `Entrance.ts`,
  // so the ring's regular pillars keep out of the opening like everything else.
  const pillarStations = alongBoundary(
    PARK_BOUNDARY,
    PARK_BOUNDARY.perimeter / PILLAR_TARGET_COUNT,
  ).filter((st) => opening.clears(st, PILLAR_HALF_WIDTH));

  const stone = buildWallStone(wallRuns(wallLine(opening), pillarStations));
  group.add(stone);

  const matrix = new Matrix4();
  const positionVector = new Vector3();
  const quaternion = new Quaternion();
  const flatVector = new Vector3();
  const scale = new Vector3(1, 1, 1);

  const pillarCount = pillarStations.length;
  const pillarGeometry = pillarBox();
  const pillarMaterial = toonMaterial(0xffffff, { map: pinkStoneTexture(1, 1), ownShade: true });
  const pillars = new InstancedMesh(pillarGeometry, pillarMaterial, pillarCount);
  pillars.name = 'boundary-pillars';
  pillars.castShadow = true;
  pillars.receiveShadow = true;

  const capGeometry = capBall();
  const capMaterial = toonMaterial(PALETTE.stonePinkLight);
  const caps = new InstancedMesh(capGeometry, capMaterial, pillarCount);
  caps.name = 'boundary-pillar-caps';
  caps.castShadow = true;

  for (let i = 0; i < pillarCount; i += 1) {
    const station = pillarStations[i] as EdgeStation;
    const { x, z } = station;
    const ground = terrainHeight(x, z);

    flatVector.set(x, ground + (PILLAR_HEIGHT - WALL_FOOTING) / 2, z);
    placeOnSphere(flatVector, station.yaw, positionVector, quaternion);
    matrix.compose(positionVector, quaternion, scale);
    pillars.setMatrixAt(i, matrix);

    flatVector.set(x, ground + PILLAR_CAP_Y, z);
    placeOnSphere(flatVector, station.yaw, positionVector, quaternion);
    matrix.compose(positionVector, quaternion, SQUASHED_CAP);
    caps.setMatrixAt(i, matrix);
  }
  pillars.instanceMatrix.needsUpdate = true;
  caps.instanceMatrix.needsUpdate = true;
  group.add(pillars, caps);

  // Every stretch of stone, pillar and cap is solid as drawn, so the wall is
  // solid except through the arch: the hole you can see is the hole you can
  // walk through, closed onto the piers by the returns either side of it.
  // `theWallClosesOntoTheGate` (test/procgen/invariants.ts) sees a gap beside
  // the arch.
  //
  // The stone is one mesh but not one solid: a triangle mesh is a hollow skin,
  // and "does this fence post stand in the stone?" (`fence.ts`) is asked of
  // the physics world, which cannot see a post wholly inside a skin. So each
  // stretch between two of its sections is its own convex solid — the hull of
  // that stretch's eight drawn corners, read off the stone's own vertices —
  // and the stretches meet face to face on the mitres they share, leaving no
  // seam to slip through.
  physics.ownedBy(BOUNDARY_WALL_OWNER, () => {
    const R = physics.R;
    const position = stone.geometry.getAttribute('position');
    stone.updateWorldMatrix(true, false);
    const corner = new Vector3();
    for (const piece of stoneSolidPieces(stone)) {
      const points = new Float32Array(piece.length * 3);
      piece.forEach((vertex, k) => {
        corner.fromBufferAttribute(position, vertex).applyMatrix4(stone.matrixWorld);
        points[3 * k] = corner.x;
        points[3 * k + 1] = corner.y;
        points[3 * k + 2] = corner.z;
      });
      const desc = R.ColliderDesc.convexHull(points);
      if (desc) physics.addStatic(desc, BOUNDARY_MASONRY_SOLIDS.block);
      else physics.unbuildable.push(`${BOUNDARY_WALL_OWNER}: ${BOUNDARY_MASONRY_SOLIDS.block} (a stretch with no volume)`);
    }
    physics.solidInstances(pillars, 'box', BOUNDARY_MASONRY_SOLIDS.pillar);
    physics.solidInstances(caps, 'hull', BOUNDARY_MASONRY_SOLIDS.cap);
    parkEdgeLeash(physics);
  });

  return group;
}

/**
 * A pillar's box: standing {@link WALL_FOOTING} into the ground like the
 * wall's faces, so no dip of the grass under a corner can open a slit under
 * it, and with no bottom face, which would only ever be drawn underground.
 * The stone keeps its old scale: one repeat up the {@link PILLAR_HEIGHT} that
 * shows. `BoxGeometry` lays its faces +x, -x, +y, -y, +z, -z, four vertices
 * and six indices each; the bottom is the fourth (as `snakeToys.ts`'
 * `withoutBoxBottom`).
 */
function pillarBox(): BoxGeometry {
  const geometry = new BoxGeometry(2 * PILLAR_HALF_WIDTH, PILLAR_HEIGHT + WALL_FOOTING, 2 * PILLAR_HALF_WIDTH);
  const faces = Array.from(geometry.getIndex()!.array);
  geometry.setIndex([...faces.slice(0, 18), ...faces.slice(24)]);
  geometry.clearGroups();
  const uv = geometry.getAttribute('uv');
  for (const face of [0, 1, 4, 5]) {
    for (let k = 0; k < 4; k += 1) {
      const i = face * 4 + k;
      uv.setY(i, (uv.getY(i) * (PILLAR_HEIGHT + WALL_FOOTING) - WALL_FOOTING) / PILLAR_HEIGHT);
    }
  }
  return geometry;
}

/** The ball on a pillar is drawn as a sphere of this many rows, pole to pole, and sides round. */
const CAP_ROWS = 10;
const CAP_SIDES = 10;

/**
 * The ball on a pillar, drawn down to the first ring of its surface that lies
 * wholly inside the post, and no further: below that every face would be
 * inside the post, which is all a child would ever see of them. The rows that
 * are drawn are the whole ball's own, so it looks the same.
 */
function capBall(): SphereGeometry {
  const halfHeight = BOUNDARY_MASONRY_HALF_WIDTH * SQUASHED_CAP.y;
  const rise = PILLAR_CAP_Y - PILLAR_HEIGHT;
  let rows = CAP_ROWS;
  for (let k = 1; k < CAP_ROWS; k += 1) {
    const theta = (k / CAP_ROWS) * Math.PI;
    if (BOUNDARY_MASONRY_HALF_WIDTH * Math.sin(theta) < PILLAR_HALF_WIDTH && rise + halfHeight * Math.cos(theta) < 0) {
      rows = k;
      break;
    }
  }
  return new SphereGeometry(BOUNDARY_MASONRY_HALF_WIDTH, CAP_SIDES, rows, 0, Math.PI * 2, 0, (rows / CAP_ROWS) * Math.PI);
}

/**
 * **The convex pieces the boundary wall's stone is made of**, as lists of
 * vertex indices into its geometry: one per stretch between two sections, its
 * eight corners. Written by {@link buildWallStone} onto the geometry it draws,
 * and read by whatever has to treat the stone as solid — its colliders here,
 * and the park's invariants, which measure the drawn stone rather than the
 * rule that laid it.
 */
export const STONE_SOLID_PIECES = 'solidPieces';

function stoneSolidPieces(stone: Mesh): readonly (readonly number[])[] {
  return stone.geometry.userData[STONE_SOLID_PIECES] as readonly (readonly number[])[];
}

/** A point on the line the wall is built along. */
interface WallLinePoint {
  readonly x: number;
  readonly z: number;
  /** Metres along the line from its start: what the stone's pattern is laid by. */
  readonly d: number;
  /** Where the line turns sharply (the wall's end turning to meet a gate pier): always a section. */
  readonly corner: boolean;
}

/**
 * **The line the wall stands on**, as a dense polyline: from the pier ahead of
 * the gate out along the return to the wall's end, the long way round the
 * park's planned edge to the wall's other end, and back in along that return
 * to the pier behind the gate. One continuous line, so the stone that follows
 * it is one continuous wall, returns and all; it starts and ends inside the
 * gate's piers, so neither end of it is ever seen.
 */
function wallLine(opening: GateOpening): WallLinePoint[] {
  const points: WallLinePoint[] = [];
  const add = (x: number, z: number, corner: boolean): void => {
    const last = points[points.length - 1];
    const d = last ? last.d + Math.hypot(x - last.x, z - last.z) : 0;
    if (last && d - last.d < 1e-6) return;
    points.push({ x, z, d, corner });
  };
  const straight = (a: { x: number; z: number }, b: { x: number; z: number }, cornerAtEnd: boolean): void => {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / WALL_LINE_STEP));
    for (let i = 1; i <= n; i += 1) {
      add(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n, cornerAtEnd && i === n);
    }
  };
  const [back, ahead] = opening.ends;
  const [pierBack, pierAhead] = opening.piers;
  const returnBack = Math.hypot(pierBack.x - back.x, pierBack.z - back.z) >= RETURN_MIN_LENGTH;
  const returnAhead = Math.hypot(pierAhead.x - ahead.x, pierAhead.z - ahead.z) >= RETURN_MIN_LENGTH;

  if (returnAhead) {
    add(pierAhead.x, pierAhead.z, false);
    straight(pierAhead, ahead, true);
  } else {
    add(ahead.x, ahead.z, false);
  }
  const [from, to] = opening.span;
  const ringEnd = opening.perimeter + from;
  const steps = Math.max(1, Math.ceil((ringEnd - to) / WALL_LINE_STEP));
  for (let i = 1; i <= steps; i += 1) {
    const p = i === steps ? back : opening.pointAt(to + ((ringEnd - to) * i) / steps);
    add(p.x, p.z, i === steps && returnBack);
  }
  if (returnBack) straight(back, pierBack, false);
  return points;
}

/**
 * **The line cut into runs at the pillars, each run thinned to its sections.**
 *
 * A run stops {@link WALL_INTO_PILLAR} short of each pillar's middle, inside
 * the pillar's own faces — so the stone never stands inside a pillar, and the
 * open end it leaves there is never seen. Within a run a point becomes a
 * section when the line has turned {@link WALL_MAX_TURN} or run
 * {@link WALL_MAX_SEGMENT} since the last one, so the wall is as smooth on a
 * tight bend as on a gentle one and spends no triangles on a straight.
 */
function wallRuns(line: readonly WallLinePoint[], pillarStations: readonly EdgeStation[]): WallLinePoint[][] {
  const at = (d: number): WallLinePoint => {
    let lo = 0;
    let hi = line.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (line[mid]!.d <= d) lo = mid;
      else hi = mid;
    }
    const a = line[lo]!;
    const b = line[hi]!;
    const t = b.d > a.d ? Math.min(1, Math.max(0, (d - a.d) / (b.d - a.d))) : 0;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, d, corner: false };
  };
  // Where along the line each pillar stands: its middle, projected onto the nearest stretch of line.
  const pillarDs = pillarStations
    .map((st) => {
      let best = Infinity;
      let bestD = 0;
      for (let i = 0; i + 1 < line.length; i += 1) {
        const a = line[i]!;
        const b = line[i + 1]!;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const t = Math.min(1, Math.max(0, ((st.x - a.x) * dx + (st.z - a.z) * dz) / (dx * dx + dz * dz)));
        const gap = Math.hypot(a.x + dx * t - st.x, a.z + dz * t - st.z);
        if (gap < best) {
          best = gap;
          bestD = a.d + (b.d - a.d) * t;
        }
      }
      return bestD;
    })
    .sort((a, b) => a - b);

  const end = line[line.length - 1]!.d;
  const spans: [number, number][] = [];
  let start = 0;
  for (const d of pillarDs) {
    if (d - WALL_INTO_PILLAR - start > WALL_MIN_RUN) spans.push([start, d - WALL_INTO_PILLAR]);
    start = Math.max(start, d + WALL_INTO_PILLAR);
  }
  if (end - start > WALL_MIN_RUN) spans.push([start, end]);

  return spans.map(([a, b]) => {
    const dense = [at(a), ...line.filter((p) => p.d > a && p.d < b), at(b)];
    const kept: WallLinePoint[] = [dense[0]!];
    let turned = 0;
    for (let i = 1; i + 1 < dense.length; i += 1) {
      const p = dense[i]!;
      const before = dense[i - 1]!;
      const after = dense[i + 1]!;
      const inX = p.x - before.x;
      const inZ = p.z - before.z;
      const outX = after.x - p.x;
      const outZ = after.z - p.z;
      turned += Math.abs(Math.atan2(inX * outZ - inZ * outX, inX * outX + inZ * outZ));
      if (p.corner || turned >= WALL_MAX_TURN || after.d - kept[kept.length - 1]!.d > WALL_MAX_SEGMENT) {
        kept.push(p);
        turned = 0;
      }
    }
    kept.push(dense[dense.length - 1]!);
    return kept;
  });
}

/** The ten vertices of one section of the wall, as indices: each face of it, foot to top. */
interface WallColumn {
  /** Out-of-park side, then park side: foot, lower course's top, upper course's foot, top. */
  readonly sides: readonly [readonly [number, number, number, number], readonly [number, number, number, number]];
  /** The top, out-of-park edge then park edge. */
  readonly top: readonly [number, number];
}

const _wallFoot = new Vector3();
const _wallUp = new Vector3();
const _wallAcross = new Vector3();
const _wallNormal = new Vector3();
const _wallPoint = new Vector3();

/**
 * **The stone itself: every run, extruded as one mesh.**
 *
 * Each section stands on the ground under it, upright to the planet's up there
 * (`upAt`), so the wall leans out with the sphere and rides every rise of the
 * ground the way the old blocks did, one by one. Its two faces go
 * {@link WALL_FOOTING} on under the grass so no dip between two sections can
 * show daylight under the stone; it has no underside, and no end faces —
 * every run ends inside a pillar or a gate pier.
 *
 * The look is the blocks', kept: two courses each {@link COURSE_HEIGHT} high,
 * the pink stone repeating every {@link BOUNDARY_BLOCK_WIDTH} along the wall
 * and once up each course, the upper course half a repeat along so the two
 * still bond. The side faces are smooth round the curve; a sharp corner (where
 * the wall turns to meet a gate pier) keeps a crease.
 */
function buildWallStone(runs: readonly WallLinePoint[][]): Mesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const pieces: number[][] = [];

  const vertex = (point: Vector3, normal: Vector3, u: number, v: number): number => {
    positions.push(point.x, point.y, point.z);
    normals.push(normal.x, normal.y, normal.z);
    uvs.push(u, v);
    return positions.length / 3 - 1;
  };
  /** One section's ten vertices, its faces facing `normal` (out of the park side, unit, square to up). */
  const column = (foot: Vector3, up: Vector3, across: Vector3, normal: Vector3, d: number): WallColumn => {
    const u = d / BOUNDARY_BLOCK_WIDTH;
    const side = (sign: 1 | -1): readonly [number, number, number, number] => {
      _wallNormal.copy(normal).multiplyScalar(sign);
      const at = (height: number): Vector3 => _wallPoint.copy(foot).addScaledVector(up, height).addScaledVector(across, sign);
      return [
        vertex(at(-WALL_FOOTING), _wallNormal, u, -WALL_FOOTING / COURSE_HEIGHT),
        vertex(at(COURSE_HEIGHT), _wallNormal, u, 1),
        vertex(at(COURSE_HEIGHT), _wallNormal, u + 0.5, 0),
        vertex(at(WALL_HEIGHT), _wallNormal, u + 0.5, 1),
      ];
    };
    const sides = [side(1), side(-1)] as const;
    const topAt = (sign: 1 | -1): Vector3 => _wallPoint.copy(foot).addScaledVector(up, WALL_HEIGHT).addScaledVector(across, sign);
    const top = [vertex(topAt(1), up, u + 0.5, 0), vertex(topAt(-1), up, u + 0.5, 1)] as const;
    return { sides, top };
  };
  /** A quad a-b-c-d, wound to face the way its vertices' normals say. */
  const quad = (a: number, b: number, c: number, d: number): void => {
    const p = (i: number, k: number): number => positions[3 * i + k]!;
    const e1 = [p(b, 0) - p(a, 0), p(b, 1) - p(a, 1), p(b, 2) - p(a, 2)];
    const e2 = [p(d, 0) - p(a, 0), p(d, 1) - p(a, 1), p(d, 2) - p(a, 2)];
    const cross = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
    let facing = 0;
    for (const i of [a, b, c, d]) facing += cross[0]! * normals[3 * i]! + cross[1]! * normals[3 * i + 1]! + cross[2]! * normals[3 * i + 2]!;
    if (facing >= 0) indices.push(a, b, c, a, c, d);
    else indices.push(a, d, c, a, c, b);
  };

  for (const run of runs) {
    const count = run.length;
    let previous: WallColumn | null = null;
    for (let j = 0; j < count; j += 1) {
      const p = run[j]!;
      _wallFoot.set(p.x, terrainHeight(p.x, p.z), p.z);
      upAt(_wallFoot.x, _wallFoot.y, _wallFoot.z, _wallUp);
      // The line's plan normals either side of this section.
      const inward = j > 0 ? planNormal(run[j - 1]!, p) : null;
      const outward = j + 1 < count ? planNormal(p, run[j + 1]!) : null;
      const first = (inward ?? outward)!;
      const second = (outward ?? inward)!;
      // A mitre: the section bisects the turn, and is widened so both faces
      // keep the wall's thickness through it.
      let bx = first[0] + second[0];
      let bz = first[1] + second[1];
      const length = Math.hypot(bx, bz);
      if (length < 1e-6) [bx, bz] = first;
      else {
        bx /= length;
        bz /= length;
      }
      const widen = 1 / Math.max(WALL_MITRE_MIN_COS, bx * first[0] + bz * first[1]);
      squareToUp(bx, bz, _wallUp, _wallAcross);
      const across = _wallAcross.clone().multiplyScalar(WALL_HALF_THICKNESS * widen);
      const turn = Math.acos(Math.min(1, Math.max(-1, first[0] * second[0] + first[1] * second[1])));
      const creased = p.corner && turn > WALL_CREASE_TURN;
      const smooth = _wallAcross.clone();
      const arriving = column(_wallFoot, _wallUp, across, creased ? squareToUp(first[0], first[1], _wallUp, new Vector3()) : smooth, p.d);
      const leaving = creased ? column(_wallFoot, _wallUp, across, squareToUp(second[0], second[1], _wallUp, new Vector3()), p.d) : arriving;
      if (previous) {
        const c0 = previous;
        const c1 = arriving;
        for (const s of [0, 1] as const) {
          const a = c0.sides[s];
          const b = c1.sides[s];
          quad(a[0], b[0], b[1], a[1]);
          quad(a[2], b[2], b[3], a[3]);
        }
        quad(c0.top[0], c1.top[0], c1.top[1], c0.top[1]);
        pieces.push([
          c0.sides[0][0], c0.sides[0][3], c0.sides[1][0], c0.sides[1][3],
          c1.sides[0][0], c1.sides[0][3], c1.sides[1][0], c1.sides[1][3],
        ]);
      }
      previous = leaving;
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  geometry.userData[STONE_SOLID_PIECES] = pieces;

  const material = toonMaterial(0xffffff, { map: pinkStoneTexture(1, 1), ownShade: true });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'boundary-stone';
  // A wall round the park, not the ground it stands on (see NOT_GROUND).
  mesh.userData[NOT_GROUND] = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** The plan normal of the stretch a → b: unit, the same side of the line all the way along it. */
function planNormal(a: { x: number; z: number }, b: { x: number; z: number }): readonly [number, number] {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const length = Math.hypot(dx, dz) || 1;
  return [-dz / length, dx / length];
}

/** A plan direction (x, z) laid square to `up` and made unit, into `target`. */
function squareToUp(x: number, z: number, up: Vector3, target: Vector3): Vector3 {
  target.set(x, 0, z);
  return target.addScaledVector(up, -target.dot(up)).normalize();
}

/*
 * A note for anyone tempted to add distant scenery (hills, mountains, a skyline)
 * beyond the park: it does not work the way you expect under an orthographic
 * camera. There is no perspective convergence, so a point `d` metres further
 * away at height `h` lands at `d*sin(pitch) + h*cos(pitch)` up the screen —
 * distance pushes things *up and off the top of the frame*, not towards a
 * horizon. An earlier build had a ring of big hills here; all that was ever
 * visible was their sunken flanks filling the gap above the crest with green.
 * If you want a horizon, paint it into the Sky shader instead.
 */

/**
 * How many pillars the ring would carry if it had no gate in it.
 *
 * The two or three that fall in the opening are dropped, so the built count is
 * a little lower — spacing is what matters here, not the total.
 */
const PILLAR_TARGET_COUNT = 28;

/**
 * **The gate's opening in the boundary wall, and how the wall closes onto the
 * arch either side of it.**
 *
 * Issue #195 cut the first hole here (the gate had been an arch over unbroken
 * masonry — Jim watched the bus drive through it); #481 made it the arch's own
 * width in metres. Both cut it as a strip squared to the gate. But the park's
 * edge is a spline pinned *through* the gate at (0, 60), not square to it —
 * seed 0 crosses at about 35 degrees — so a strip squared to the gate stops the
 * wall wherever the slanted edge happens to leave the strip: (5.85, 64.13) east
 * and (-5.78, 56.36) west on seed 0, metres from piers standing at (+-4.3, 60).
 * The gap between each pier and its wall end measured 3.16 m and 2.68 m clear on
 * seed 0, and wider than a child's 1.24 m on six of the sixteen parks.
 *
 * So the opening is cut **along the edge's own line**: from where the edge
 * crosses the gate, out each way until it has passed the pier's line across the
 * gateway (`|across| >= ENTRANCE_GATE_HALF_WIDTH`). That is the whole of the
 * gap in the ring, whatever angle the edge crosses at. From each of those two
 * wall ends a **return** runs to its pier — the wall turning to meet the gate —
 * so the ring is closed onto the arch and the arch is the only way through.
 *
 * The ends sit on or beyond the pier's line and a return runs straight to the
 * pier's centre, so no masonry comes inside the pier faces: the 7 m the arch
 * promises between them is untouched. `theGateIsAHoleInTheWall` holds that,
 * and `theWallClosesOntoTheGate` holds the closure.
 */
interface GateOpening {
  /**
   * The two wall ends: `[0]` behind the gate crossing along the edge (decreasing
   * arc length), `[1]` ahead of it.
   */
  readonly ends: readonly [{ x: number; z: number }, { x: number; z: number }];
  /** The pier each end closes onto, same order. */
  readonly piers: readonly [{ x: number; z: number }, { x: number; z: number }];
  /** True if a piece `halfLength` either side of this station is clear of the opening. */
  clears(station: EdgeStation, halfLength: number): boolean;
  /** Signed arc length from the gate crossing to `s`, in `[-P/2, P/2)`. */
  rel(s: number): number;
  /** Signed arc position of the two ends, `[0]` negative and `[1]` positive. */
  readonly span: readonly [number, number];
  /** Length once round the edge the opening was cut in. */
  readonly perimeter: number;
  /** The point on the edge at signed arc position `rel`. */
  pointAt(rel: number): { x: number; z: number };
}

/**
 * How far a wall end may be walked along the edge looking for the pier's line
 * before the park is declared unbuildable. A return is a short piece of wall
 * turning to meet the gate; an edge so nearly parallel to the way in that it
 * has not passed the pier inside this is not a gate in a wall at all.
 */
const GATE_OPENING_MAX_WALK = 30;

/** Step along the edge used to find the opening's ends. */
const GATE_OPENING_STEP = 0.05;

function gateOpening(boundary: ParkBoundary): GateOpening {
  const fine = alongBoundary(boundary, GATE_OPENING_STEP);
  const count = fine.length;
  const perimeter = fine[0]!.perimeter;
  const ds = perimeter / count;
  const at = (k: number): EdgeStation => fine[((k % count) + count) % count]!;

  // Where the edge crosses the gate. The boundary is pinned to pass exactly
  // through it (`generateParkBoundary`), so this is the nearest station.
  let gate = 0;
  let nearest = Infinity;
  for (let k = 0; k < count; k += 1) {
    const { across, along } = entranceGateFrame(fine[k]!.x, fine[k]!.z);
    const d = Math.hypot(across, along);
    if (d < nearest) {
      nearest = d;
      gate = k;
    }
  }

  const walk = (direction: 1 | -1): number => {
    for (let k = 1; k * ds <= GATE_OPENING_MAX_WALK; k += 1) {
      const st = at(gate + direction * k);
      if (Math.abs(entranceGateFrame(st.x, st.z).across) >= ENTRANCE_GATE_HALF_WIDTH) return k;
    }
    throw new Error(
      `gateOpening: the park's edge runs ${GATE_OPENING_MAX_WALK} m from the gate without ` +
        `passing the gate pier's line (${ENTRANCE_GATE_HALF_WIDTH} m off the axis) — it is ` +
        'running along the way in rather than across it, and no wall can close onto the arch',
    );
  };
  const back = at(gate - walk(-1));
  const ahead = at(gate + walk(1));
  const gateS = at(gate).s;
  const rel = (s: number): number => {
    const d = (((s - gateS) % perimeter) + perimeter + perimeter / 2) % perimeter;
    return d - perimeter / 2;
  };
  const from = rel(back.s);
  const to = rel(ahead.s);

  const feet = parkGateFeet();
  const pierFor = (end: { x: number; z: number }): { x: number; z: number } => {
    const side = Math.sign(entranceGateFrame(end.x, end.z).across);
    return feet.find((f) => Math.sign(entranceGateFrame(f.x, f.z).across) === side) ?? feet[0];
  };

  return {
    ends: [
      { x: back.x, z: back.z },
      { x: ahead.x, z: ahead.z },
    ],
    piers: [pierFor(back), pierFor(ahead)],
    clears: (station, halfLength) => {
      const r = rel(station.s);
      return r - halfLength >= to || r + halfLength <= from;
    },
    rel,
    span: [from, to],
    perimeter,
    pointAt: (r) => {
      const st = at(gate + Math.round(r / ds));
      return { x: st.x, z: st.z };
    },
  };
}

/**
 * **How far along the boundary wall its stone pattern repeats**, in metres —
 * one block's length, from when the wall was laid as blocks.
 *
 * The wall is one mesh now (`buildWallStone`), but it keeps the blocks' look:
 * the pink stone repeats once every this many metres along each course, the
 * upper course half a repeat along so the two still bond. Exported because the
 * park facts carry it.
 */
export const BOUNDARY_BLOCK_WIDTH = 1.7;

/** Height of one course of the wall's stone, metres: the old blocks' height. */
const COURSE_HEIGHT = 0.62;
/** The wall's height: two courses. */
const WALL_HEIGHT = 2 * COURSE_HEIGHT;
/** Half the wall's thickness as drawn: the old blocks were 0.7 m deep. */
const WALL_HALF_THICKNESS = 0.35;
/**
 * How far the wall's faces run on under the grass. The stone is straight
 * between two sections while the ground under it curves with the hills: in a
 * hollow it stood 0.26 m over the grass between two of them (seed 5, by
 * (-3.9, -96.7), 30 Dec 2026), and 0.2 m of footing left a slit of daylight
 * there (`check:boundary-wall`). Nothing of it is a face anyone sees.
 */
const WALL_FOOTING = 0.32;
/** Spacing of the dense line the sections are picked from, metres. */
const WALL_LINE_STEP = 0.25;
/** Longest the stone runs straight between two sections, metres. */
const WALL_MAX_SEGMENT = 5;
/**
 * Most the line may turn between two sections. Four degrees bows a straight
 * stretch off the curve by about a centimetre on the tightest bend the park's
 * edge is allowed (`GENTLE_CURVATURE_RADIUS`, 20 m), where it puts a section
 * every 1.4 m.
 */
const WALL_MAX_TURN = (4 * Math.PI) / 180;
/** A corner sharper than this keeps a crease rather than being shaded round. */
const WALL_CREASE_TURN = (25 * Math.PI) / 180;
/** The widest a mitre is allowed to grow, as the cosine of half its turn (twice the thickness). */
const WALL_MITRE_MIN_COS = 0.5;
/** A run shorter than this is left out as a sliver. */
const WALL_MIN_RUN = 0.05;

/** Shorter than this, a return from a wall end to its gate pier is left out. */
const RETURN_MIN_LENGTH = 0.1;

/** Half the side of a boundary pillar, square in plan. */
const PILLAR_HALF_WIDTH = 0.75;
/** A pillar's height over the ground under its middle. */
const PILLAR_HEIGHT = 2.1;
/**
 * How far into a pillar the stone runs from either side: short of its middle,
 * inside its faces by 15 cm, so the stone's open end is always hidden in it.
 */
const WALL_INTO_PILLAR = PILLAR_HALF_WIDTH - 0.15;

const SQUASHED_CAP = new Vector3(1, 0.72, 1);

/**
 * **How much of a pillar's ball is sunk in the post**, by volume. Jim, 15
 * December 2026: *"the wall posts with balls on them have the balls too
 * hidden, only about 20% should be clipped by the post"*. It was 42%: the
 * ball's middle sat 5 cm over the post's top.
 */
const CAP_SUNK_FRACTION = 0.2;

/**
 * How far over a plane through an ellipsoid its middle must sit, in its own
 * semi-axes, for `fraction` of its volume to lie under the plane. A cap of
 * depth `1 - t` holds `(1 - t)²(2 + t) / 4` of the whole; solved by halving.
 */
function capRise(fraction: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i += 1) {
    const t = (lo + hi) / 2;
    if (((1 - t) * (1 - t) * (2 + t)) / 4 > fraction) lo = t;
    else hi = t;
  }
  return (lo + hi) / 2;
}

/**
 * Where a pillar's cap sits, over the ground under it: its middle
 * {@link capRise} of its own half-height over the post's top, so
 * {@link CAP_SUNK_FRACTION} of the ball is inside the post (0.264 m over).
 */
const PILLAR_CAP_Y = PILLAR_HEIGHT + capRise(CAP_SUNK_FRACTION) * BOUNDARY_MASONRY_HALF_WIDTH * SQUASHED_CAP.y;

/** Metres of ground covered by one repeat of the grass texture. */
const GRASS_TILE_METRES = 6;
