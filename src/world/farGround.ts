import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  Sphere,
  Vector3,
  type Camera,
  type Material,
} from 'three';
import { NOT_IN_SHADOW_MAP } from '../core/detail';
import { TERRAIN_SEGMENTS_AROUND } from '../core/constants';
import { smoothstep } from '../core/mathUtils';
import { PLANET_CENTRE_WORLD_Y, PLANET_RADIUS } from './geo';
import { GROUND_WAVE_MAX_DIP, terrainDiscColumn, terrainHeight } from './terrain';
import { hillsToward } from './hills';

/**
 * **The ground past the park, out to the horizon.**
 *
 * Jim, 21 December 2026, looking out of the hot air balloon: *"from this
 * perspective it looks like the park has an edge - is this so? The ground
 * should be an infinite plane (or a sphere at least) but culling means that we
 * only render the part of the sphere viewable from our camera altitude (cached
 * and only recalculated as required, not every frame, allow a certain amount
 * of movement before re-calculating the ground)"*.
 *
 * It was so: the park's terrain is a disc that ends `TERRAIN_APRON` past
 * the wall (`Garden.buildTerrain`), and past it there was nothing but sky. This
 * is the rest of the planet, as scenery: drawn, never walked on (no collider,
 * and the park's edge leash keeps her inside anyway), and never filed with the
 * park's own props.
 *
 * ## One fixed lattice, and a cap of it chosen for the camera
 *
 * The planet is laid out once, at build, as rings round the park's centre —
 * the pole of the sphere — from the terrain disc's rim out to the far pole.
 * Its first ring **is** the disc's rim, vertex for vertex
 * ({@link terrainDiscColumn}), so the two meet with no crack and no overlap;
 * its rings stay a few metres apart out to the horizons a child sees from the
 * balloon and the wheel, and open out past the equator, where only a camera
 * hundreds of metres up could see.
 *
 * What is **chosen** per camera is which of its cells are drawn: those within
 * the camera's horizon — `acos(R / ε)` from the point under an eye `ε` from
 * the centre, plus the waves' own reach — and a slack. The vertices never move,
 * so a rebuild changes nothing anyone can see: it only adds or drops cells far
 * past the horizon. And a rebuild is rare by construction. The cap is chosen
 * for an eye higher than the real one and wider than it needs, and is kept
 * until the camera has moved or climbed far enough that it no longer reaches
 * the horizon with margin (or has come down so far that it is mostly waste) —
 * see {@link FarGround.follow}. Between rebuilds, the cost of a frame is one
 * dot product and two `acos`.
 *
 * Cells past the horizon that the slack keeps are drawn back-face first on a
 * convex ball and are culled by the GPU before a single pixel; the slack costs
 * vertices, not fill.
 *
 * ## Why it is not in the park's groups
 *
 * It is its own `garden` root (`World.parkGroups`): shown with the park and
 * taken away with it, but not under `Garden.group`, because the balloon reads
 * every vertex under that group to find the park's tops
 * (`balloon/obstacles.ts`), and a planet's worth of ground folded back under
 * the park past its equator is not a top of anything. It is marked to opt out
 * of the item culler ({@link CULLS_ITSELF_KEY}) for the same reason: it culls
 * itself, and is one always-drawn mesh.
 */

/**
 * **How far a ground point can stand above the sphere**: the hills are bounded
 * alike both ways (`hills.ts`'s `HILL_MAX`).
 */
const GROUND_WAVE_MAX_RISE = GROUND_WAVE_MAX_DIP;

/** The lowest the ground can be from the planet's centre: what hides things. */
const OCCLUDER_RADIUS = PLANET_RADIUS - GROUND_WAVE_MAX_DIP;
/** The highest the ground can be from the planet's centre. */
const CREST_RADIUS = PLANET_RADIUS + GROUND_WAVE_MAX_RISE;

/**
 * **How far round the ball an eye at `eyeRadius` from the centre can see the
 * ground**, as an angle at the centre from the point under it.
 *
 * A ground point at radius ρ is in sight of an eye at ε when the angle between
 * them at the centre is under `acos(R/ε) + acos(R/ρ)`, with R the lowest the
 * grass can be — the eye's horizon plus the point's own, since a crest pokes up
 * over the horizon a little. The farthest ground anyone can see is a crest, so
 * that is the reach. An eye at or below the lowest grass (a camera in the ball
 * pit) sees only what pokes up beside it.
 */
export function groundInSightAngle(eyeRadius: number): number {
  return inSightAngle(eyeRadius, CREST_RADIUS);
}

/**
 * The same reach for a thing standing up off the ground: anything no further
 * than `pointRadius` from the planet's centre is out of sight of an eye at
 * `eyeRadius` once it is more than this angle round the ball from it. A tree's
 * top pokes over the horizon further round than the grass at its foot, so the
 * far trees (`farTrees.ts`) ask with their tallest top, not the crest.
 */
export function inSightAngle(eyeRadius: number, pointRadius: number): number {
  const eye = eyeRadius > OCCLUDER_RADIUS ? Math.acos(OCCLUDER_RADIUS / eyeRadius) : 0;
  return eye + Math.acos(OCCLUDER_RADIUS / Math.max(OCCLUDER_RADIUS, pointRadius));
}

/**
 * **How far, in a straight line, an eye at `eyeRadius` from the planet's
 * centre can see a point `pointRadius` from it** — the two tangents to the
 * lowest the ground can be, the eye's and the point's, end to end. The same
 * geometry as {@link inSightAngle}, as a distance: what the haze is fitted to
 * (`heightFog.ts`).
 */
export function inSightDistance(eyeRadius: number, pointRadius: number): number {
  const tangent = (radius: number): number => Math.sqrt(Math.max(0, radius * radius - OCCLUDER_RADIUS * OCCLUDER_RADIUS));
  return tangent(eyeRadius) + tangent(pointRadius);
}

/** {@link inSightDistance} to the highest the grass can be: how far away the horizon is. */
export function groundInSightDistance(eyeRadius: number): number {
  return inSightDistance(eyeRadius, CREST_RADIUS);
}

/**
 * The item culler's opt-out (`perf/item-cull`, #991): a mesh carrying this
 * key in its `userData` is never filed in the culler's grid and is drawn by
 * three as with no culler. The string, not #991's `CULLS_ITSELF` constant, so
 * this does not wait on that branch; when it lands, import the constant.
 */
export const CULLS_ITSELF_KEY = 'cullsItself';

/**
 * Metres of arc between the far ground's first rings — about the terrain disc's
 * own last ring spacing (2.4 m), so the two meshes are as fine as each other
 * where they meet.
 */
const FIRST_RING_STEP = 3;
/** Each ring's spacing over the last's, as it opens out from the park. */
const RING_GROWTH = 1.1;
/**
 * The widest ring spacing on the near side of the equator, metres of arc. The
 * horizons a child sees from the balloon, the wheel and the follow camera all
 * fall here, and a horizon drawn with long chords shows them: a 24 m chord sags
 * a third of a metre off the ball, which the follow camera's 9.5° lens would
 * turn into a dozen pixels of bumps along the skyline.
 */
const NEAR_SIDE_MAX_STEP = 8;
/** Past the equator — seen only from hundreds of metres up, far off and fogged — they open out to this. */
const FAR_SIDE_MAX_STEP = 40;
/** Where the near side ends, radians from the park's centre: a little past the equator. */
const NEAR_SIDE_END = (95 * Math.PI) / 180;

/**
 * How far round the ball the ground is still laid out by column, as the disc
 * is, and from where it is laid out by direction ({@link groundPoint}). The
 * hills go all the way round.
 */
const COLUMNS_TO = (50 * Math.PI) / 180;
const DIRECTIONS_FROM = (70 * Math.PI) / 180;

/**
 * How finely the grass colour's own wobble can be drawn. The terrain paints a
 * ±6 % brightness wobble about 15 m long into its vertex colours; sampled every
 * 8 m it would alias into blotches 30 m wide that are not in the park. So the
 * wobble fades out as the rings open out, from whole at the seam (where the two
 * meshes must match colour for colour) to none at {@link WOBBLE_GONE_AT}.
 */
const WOBBLE_WHOLE_AT = FIRST_RING_STEP;
const WOBBLE_GONE_AT = 6;

/**
 * **The slack a cap is built with.** Generous, because a cell kept past the
 * horizon costs four vertices and no pixels: the cap is chosen for an eye
 * {@link CLIMB_FACTOR}× as high plus {@link CLIMB_SLACK} metres, and
 * {@link ROAM_SLACK} wider again, so walking the park, a ride's climb and the
 * balloon's loops rebuild it only now and then.
 */
const CLIMB_FACTOR = 1.5;
const CLIMB_SLACK = 30;
const ROAM_SLACK = (20 * Math.PI) / 180;
/**
 * A cap this much wider than one chosen afresh would be is rebuilt smaller: a
 * camera that came down from the sky should not go on paying for the sky's view.
 */
const SHRINK_AT = (15 * Math.PI) / 180;

/** What the far ground needs from the park's own ground to join it without a seam. */
export interface FarGroundSeam {
  /** The plan radius of the terrain disc's rim, metres (`terrainEdgeRadius`). */
  readonly radius: number;
  /**
   * The disc's own vertex normals round its rim, three floats per vertex for
   * each of the {@link TERRAIN_SEGMENTS_AROUND} vertices. The far ground's
   * first ring takes them, so the light is continuous across the join rather
   * than the two meshes each shading the rim from their own side.
   */
  readonly normals: Float32Array;
  /** The disc's own material: one look, so the two grasses are one grass in the light and the fog. */
  readonly material: Material;
  /** Metres per repeat of the grass texture, as the disc maps it: `uv = (x, z) / metres`. */
  readonly uvMetres: number;
  /**
   * The disc's vertex colour at a point, into `out`. `wobble` is 1 for exactly
   * the disc's colour and fades the colour's small-scale wobble to 0 — see
   * {@link WOBBLE_GONE_AT}.
   */
  colour(x: number, height: number, z: number, wobble: number, out: Color): void;
}

/** What a rebuild and a frame cost, for `?perf=1` and for the measurements in the PR. */
export interface FarGroundStats {
  /** Times the cap was chosen afresh, the first included. */
  readonly rebuilds: number;
  /** Frames (strictly, draws) that checked the cap and kept it. */
  readonly checks: number;
  /** Cells drawn now, of {@link FarGroundStats.cells}. */
  readonly cellsDrawn: number;
  readonly cells: number;
  /** Triangles drawn now. */
  readonly triangles: number;
  /** The cap's half-angle now, degrees, and what the camera needed when it was last checked. */
  readonly capDegrees: number;
  readonly neededDegrees: number;
  /** Milliseconds: the slowest rebuild, and the total spent checking across every frame. */
  readonly slowestRebuildMs: number;
  readonly checkMsTotal: number;
}

const _eye = /* @__PURE__ */ new Vector3();
const _tint = /* @__PURE__ */ new Color();
const _column = { x: 0, z: 0 };

export class FarGround {
  readonly mesh: Mesh;
  /** Unit direction from the planet's centre to each cell's middle: 3 floats a cell. */
  private readonly cellDirections: Float32Array;
  /** Each cell's angular radius about its middle, radians: how far round from it its corners reach. */
  private readonly cellRadii: Float32Array;
  /** Every cell's six indices, in lattice order; a rebuild copies the chosen cells' out of this. */
  private readonly allIndices: Uint16Array;
  private readonly index: BufferAttribute;
  private readonly cellCount: number;
  /** Every vertex, as drawn, in world metres — what {@link groundRadiusAlong} intersects. */
  private readonly positions: Float32Array;
  /** Each ring's polar angle round the park's centre, ring 0 the disc's rim. */
  private readonly rings: readonly number[];
  /** Told every time the cap is chosen again — the far road and trees follow it. */
  private readonly capListeners: ((middle: Readonly<Vector3>, angle: number) => void)[] = [];

  /** The cap now drawn: its middle's direction from the centre, and its half-angle. */
  // flat-ok: the sphere's own centred frame: the direction from the planet's centre to the pole, the starting point before the cap is chosen.
  private readonly capMiddle = new Vector3(0, 1, 0);
  private capAngle = Math.PI;
  private drawn: number;

  private rebuildCount = 0;
  private checkCount = 0;
  /** False under `?farCull=0`: the whole ball is drawn, for measuring what choosing saves. */
  private culling = true;
  private slowestRebuildMs = 0;
  private checkMsTotal = 0;
  private neededAngle = 0;

  constructor(seam: FarGroundSeam) {
    const around = TERRAIN_SEGMENTS_AROUND;
    const rings = ringAngles(seam.radius);
    const ringCount = rings.length;

    const positions = new Float32Array(ringCount * around * 3);
    const uvs = new Float32Array(ringCount * around * 2);
    const colours = new Float32Array(ringCount * around * 3);
    for (let ring = 0; ring < ringCount; ring += 1) {
      const theta = rings[ring] as number;
      // Arc to the next ring out (or from the last, for the far pole): how
      // finely this ring's colour can be drawn.
      const step = ((rings[Math.min(ringCount - 1, ring + 1)] as number) - (rings[Math.max(0, ring - 1)] as number)) * 0.5 * PLANET_RADIUS;
      const wobble = ring === 0 ? 1 : 1 - smoothstep(WOBBLE_WHOLE_AT, WOBBLE_GONE_AT, step);
      for (let segment = 0; segment < around; segment += 1) {
        let x: number;
        let y: number;
        let z: number;
        if (ring === 0) {
          // The rim, exactly as the disc builds it: same columns, same height.
          terrainDiscColumn(segment, seam.radius, _column);
          x = _column.x;
          z = _column.z;
          y = terrainHeight(x, z);
        } else {
          terrainDiscColumn(segment, PLANET_RADIUS * Math.sin(theta), _column);
          groundPoint(_column.x, _column.z, theta, _ground);
          ({ x, y, z } = _ground);
        }
        const at = (ring * around + segment) * 3;
        positions[at] = x;
        positions[at + 1] = y;
        positions[at + 2] = z;
        uvs[(ring * around + segment) * 2] = x / seam.uvMetres;
        uvs[(ring * around + segment) * 2 + 1] = z / seam.uvMetres;
        seam.colour(x, y, z, wobble, _tint);
        colours[at] = _tint.r;
        colours[at + 1] = _tint.g;
        colours[at + 2] = _tint.b;
      }
    }

    // Cells: ring k to k + 1, segment j to j + 1 (wrapping), two triangles
    // wound as the disc winds its own, so up is the front.
    const cellCount = (ringCount - 1) * around;
    const allIndices = new Uint16Array(cellCount * 6);
    const cellDirections = new Float32Array(cellCount * 3);
    const cellRadii = new Float32Array(cellCount);
    const corner = new Vector3();
    const middle = new Vector3();
    for (let ring = 0; ring + 1 < ringCount; ring += 1) {
      for (let segment = 0; segment < around; segment += 1) {
        const cell = ring * around + segment;
        const a = ring * around + segment;
        const b = ring * around + ((segment + 1) % around);
        const c = a + around;
        const d = b + around;
        allIndices.set([a, b, c, b, d, c], cell * 6);
        // The middle, as a direction from the centre, and how far round from it the corners reach.
        middle.set(0, 0, 0);
        for (const v of [a, b, c, d]) middle.add(fromCentre(positions, v, corner).normalize());
        middle.normalize();
        let reach = 0;
        for (const v of [a, b, c, d]) {
          reach = Math.max(reach, middle.angleTo(fromCentre(positions, v, corner)));
        }
        cellDirections[cell * 3] = middle.x;
        cellDirections[cell * 3 + 1] = middle.y;
        cellDirections[cell * 3 + 2] = middle.z;
        cellRadii[cell] = reach;
      }
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
    geometry.setAttribute('color', new BufferAttribute(colours, 3));
    // Normals from the whole lattice, once, so choosing a cap never changes the light.
    geometry.setIndex(new BufferAttribute(allIndices.slice(), 1));
    geometry.computeVertexNormals();
    const normals = geometry.getAttribute('normal') as BufferAttribute;
    for (let segment = 0; segment < around; segment += 1) {
      normals.setXYZ(
        segment,
        seam.normals[segment * 3] as number,
        seam.normals[segment * 3 + 1] as number,
        seam.normals[segment * 3 + 2] as number,
      );
    }
    // The index the draw uses: every cell to begin with — so a headless park,
    // which never renders, measures the whole of it — narrowed to the camera's
    // cap at the first draw.
    const index = geometry.getIndex() as BufferAttribute;
    // The planet, crests and all: the frustum test needs no more than that.
    geometry.boundingSphere = new Sphere(new Vector3(0, PLANET_CENTRE_WORLD_Y, 0), CREST_RADIUS);

    const mesh = new Mesh(geometry, seam.material);
    mesh.name = 'far-ground';
    mesh.receiveShadow = true;
    mesh.userData[NOT_IN_SHADOW_MAP] = true;
    mesh.castShadow = false;
    mesh.matrixAutoUpdate = false;
    mesh.userData[CULLS_ITSELF_KEY] = 'far ground: rebuilt round the camera';
    mesh.onBeforeRender = (_renderer, _scene, camera) => this.follow(camera);

    this.mesh = mesh;
    this.cellDirections = cellDirections;
    this.cellRadii = cellRadii;
    this.allIndices = allIndices;
    this.index = index;
    this.cellCount = cellCount;
    this.positions = positions;
    this.rings = rings;
    this.drawn = cellCount;
  }

  /**
   * **Called just before every draw, with the camera drawing it.** Keeps the
   * cap if it still reaches the horizon with margin; chooses it afresh if not,
   * or if it is now far wider than the camera needs.
   *
   * The camera is whichever is drawing — the follow camera, a ride's, the
   * balloon's, `/view`'s — so no owner has to remember to tell this which.
   */
  follow(camera: Camera): void {
    if (!this.culling) return;
    const started = performance.now();
    const e = camera.matrixWorld.elements;
    _eye.set(e[12] as number, (e[13] as number) - PLANET_CENTRE_WORLD_Y, e[14] as number);
    const eyeRadius = _eye.length();
    if (eyeRadius === 0) return;
    _eye.divideScalar(eyeRadius);
    const needed = groundInSightAngle(eyeRadius);
    this.neededAngle = needed;
    // What a cap chosen now would be: for an eye higher than this one, and wider.
    const climbed = PLANET_RADIUS + Math.max(0, eyeRadius - PLANET_RADIUS) * CLIMB_FACTOR + CLIMB_SLACK;
    const fresh = Math.min(Math.PI, groundInSightAngle(climbed) + ROAM_SLACK);
    const off = Math.acos(Math.min(1, Math.max(-1, _eye.dot(this.capMiddle))));
    const reaches = off + needed <= this.capAngle;
    // Measured against the cap a rebuild would choose, never against what the
    // eye needs: the slack is wider than any threshold on the latter, so a cap
    // judged by it is rebuilt every frame (693 rebuilds in 25 s of balloon,
    // the first time this ran).
    const wasteful = this.capAngle - fresh > SHRINK_AT;
    if (reaches && !wasteful) {
      this.checkCount += 1;
      this.checkMsTotal += performance.now() - started;
      return;
    }
    this.choose(_eye, fresh);
    const took = performance.now() - started;
    this.slowestRebuildMs = Math.max(this.slowestRebuildMs, took);
  }

  /** Draws exactly the cells that reach within `angle` of `middle` (a unit direction from the centre). */
  choose(middle: Readonly<Vector3>, angle: number): void {
    this.capMiddle.copy(middle);
    this.capAngle = angle;
    const indices = this.index.array as Uint16Array;
    const directions = this.cellDirections;
    let written = 0;
    for (let cell = 0; cell < this.cellCount; cell += 1) {
      const dot =
        (directions[cell * 3] as number) * middle.x +
        (directions[cell * 3 + 1] as number) * middle.y +
        (directions[cell * 3 + 2] as number) * middle.z;
      const off = Math.acos(Math.min(1, Math.max(-1, dot)));
      if (off - (this.cellRadii[cell] as number) > angle) continue;
      indices.set(this.allIndices.subarray(cell * 6, cell * 6 + 6), written * 6);
      written += 1;
    }
    this.drawn = written;
    this.mesh.geometry.setDrawRange(0, written * 6);
    this.index.clearUpdateRanges();
    this.index.addUpdateRange(0, written * 6);
    this.index.needsUpdate = true;
    this.rebuildCount += 1;
    for (const listener of this.capListeners) listener(this.capMiddle, angle);
  }

  /**
   * Calls `listener` with the cap's middle (a unit direction from the planet's
   * centre) and its angle every time {@link choose} picks a new one, and once
   * now with the cap as it stands — so the far road and trees are only ever
   * re-chosen when the ground is, and never disagree with it about where the
   * horizon is.
   */
  onCap(listener: (middle: Readonly<Vector3>, angle: number) => void): void {
    this.capListeners.push(listener);
    listener(this.capMiddle, this.capAngle);
  }

  /**
   * Stops choosing: the whole ball stays drawn, as it is when built. Only for
   * `?farCull=0`, set before the first draw, to measure what the cap saves.
   */
  stopCulling(): void {
    this.culling = false;
  }

  /** The cap as it stands: its middle (a unit direction from the planet's centre) and its angle. */
  cap(): { readonly middle: Readonly<Vector3>; readonly angle: number } {
    return { middle: this.capMiddle, angle: this.capAngle };
  }

  /** The terrain disc's rim, as an angle round the ball from the park's centre: where this mesh begins. */
  rimAngle(): number {
    return this.rings[0] as number;
  }

  /** How many times the cap has been chosen: a follower compares this to know it is current. */
  get rebuilds(): number {
    return this.rebuildCount;
  }

  /**
   * **How far from the planet's centre the drawn far ground is, along `direction`**
   * (a unit vector from the centre): where that ray meets this mesh's own
   * triangles, so a thing stood on the result stands on the grass that is
   * drawn, not on a formula the grass only approximates between its corners.
   * The lattice's chords sit up to 0.9 m under the sphere where the rings are
   * 40 m apart, and anything laid on the sphere there would float that far.
   *
   * `NaN` for a direction inside the terrain disc's rim, which this mesh does
   * not cover — the disc's own ground is `terrainHeight`'s there.
   */
  groundRadiusAlong(direction: Readonly<Vector3>): number {
    const rings = this.rings;
    const around = TERRAIN_SEGMENTS_AROUND;
    const polar = Math.acos(Math.min(1, Math.max(-1, direction.y)));
    if (polar < (rings[0] as number) - RIM_SEARCH_SLACK) return Number.NaN;
    // The ring at or below this angle, by bisection: rings are in order.
    let low = 0;
    let high = rings.length - 1;
    while (high - low > 1) {
      const mid = (low + high) >> 1;
      if ((rings[mid] as number) <= polar) low = mid;
      else high = mid;
    }
    let bearing = Math.atan2(direction.z, direction.x);
    if (bearing < 0) bearing += Math.PI * 2;
    const segment = Math.floor((bearing / (Math.PI * 2)) * around) % around;
    // That cell first, then its neighbours, then as many rings either way as a
    // hill can move a vertex off its ring's own angle: near the rim that is several.
    for (let n = 0; ; n += 1) {
      const dRing = n % 2 === 0 ? n / 2 : -(n + 1) / 2;
      const ring = low + dRing;
      if (Math.abs(dRing) > 1) {
        const inward = (rings[Math.max(0, low - Math.abs(dRing) + 1)] as number) > polar - RIM_SEARCH_SLACK && low - Math.abs(dRing) >= 0;
        const outward = low + Math.abs(dRing) + 1 < rings.length && (rings[low + Math.abs(dRing)] as number) < polar + RIM_SEARCH_SLACK;
        if (!inward && !outward) break;
      }
      if (ring < 0 || ring + 1 >= rings.length) continue;
      for (const dSegment of CELL_SEARCH) {
        const s = (segment + dSegment + around) % around;
        const a = ring * around + s;
        const b = ring * around + ((s + 1) % around);
        const c = a + around;
        const d = b + around;
        const hit = rayHitsTriangle(direction, this.positions, a, b, c);
        if (hit > 0) return hit;
        const other = rayHitsTriangle(direction, this.positions, b, d, c);
        if (other > 0) return other;
      }
    }
    return Number.NaN;
  }

  stats(): FarGroundStats {
    return {
      rebuilds: this.rebuildCount,
      checks: this.checkCount,
      cellsDrawn: this.drawn,
      cells: this.cellCount,
      triangles: this.drawn * 2,
      capDegrees: round2((this.capAngle * 180) / Math.PI),
      neededDegrees: round2((this.neededAngle * 180) / Math.PI),
      slowestRebuildMs: round2(this.slowestRebuildMs),
      checkMsTotal: round2(this.checkMsTotal),
    };
  }
}

/**
 * The polar angle of each ring from the park's centre, radians: the disc's
 * rim first, then rings {@link FIRST_RING_STEP} apart opening out by
 * {@link RING_GROWTH}, held to {@link NEAR_SIDE_MAX_STEP} short of the equator
 * and {@link FAR_SIDE_MAX_STEP} past it, ending on the far pole.
 */
/** How far inside ring 0's angle {@link FarGround.groundRadiusAlong} still looks, radians: a rim corner on a hill or in a dip is that much nearer or further round. */
const RIM_SEARCH_SLACK = GROUND_WAVE_MAX_RISE / PLANET_RADIUS;
/** The cell under a direction, then its neighbours either side. */
const CELL_SEARCH = [0, -1, 1] as const;

const _v0 = /* @__PURE__ */ new Vector3();
const _e1 = /* @__PURE__ */ new Vector3();
const _e2 = /* @__PURE__ */ new Vector3();
const _p = /* @__PURE__ */ new Vector3();
const _q = /* @__PURE__ */ new Vector3();

/**
 * Where the ray from the planet's centre along `direction` meets the triangle
 * `a b c` of `positions` (world metres), as a distance along it; `-1` if it
 * misses. Möller–Trumbore, with the edges allowed a hair of slack so a ray
 * down a shared edge is caught by one of the two triangles either side.
 */
function rayHitsTriangle(direction: Readonly<Vector3>, positions: Float32Array, a: number, b: number, c: number): number {
  fromCentre(positions, a, _v0);
  fromCentre(positions, b, _e1).sub(_v0);
  fromCentre(positions, c, _e2).sub(_v0);
  _p.crossVectors(direction, _e2);
  const det = _e1.dot(_p);
  if (Math.abs(det) < 1e-12) return -1;
  const inverse = 1 / det;
  // The ray starts at the centre, so the vector to the corner is minus it.
  _q.copy(_v0).negate();
  const u = _q.dot(_p) * inverse;
  if (u < -1e-7 || u > 1 + 1e-7) return -1;
  _q.cross(_e1);
  const v = direction.dot(_q) * inverse;
  if (v < -1e-7 || u + v > 1 + 1e-7) return -1;
  return _e2.dot(_q) * inverse;
}

function ringAngles(rimRadius: number): number[] {
  const rings = [Math.asin(Math.min(1, rimRadius / PLANET_RADIUS))];
  let step = FIRST_RING_STEP;
  for (;;) {
    const last = rings[rings.length - 1] as number;
    if (last >= Math.PI) break;
    const most = last < NEAR_SIDE_END ? NEAR_SIDE_MAX_STEP : FAR_SIDE_MAX_STEP;
    rings.push(Math.min(Math.PI, last + Math.min(step, most) / PLANET_RADIUS));
    step *= RING_GROWTH;
  }
  return rings;
}

/**
 * Where the ground stands for the ring at polar angle `theta`, whose column is
 * `(x, z)`: in that column, exactly as the disc has it, while columns still
 * meet the ground at a fair angle; and on that **direction** from the planet's
 * centre further round, where in the end no column reaches the ball at all.
 * Eased from the one to the other between {@link COLUMNS_TO} and
 * {@link DIRECTIONS_FROM}: the two differ only by a hill's own lean.
 */
function groundPoint(x: number, z: number, theta: number, target: { x: number; y: number; z: number }): void {
  target.x = x;
  target.z = z;
  if (theta <= COLUMNS_TO) {
    target.y = terrainHeight(x, z);
    return;
  }
  const cos = Math.cos(theta);
  const radius = PLANET_RADIUS + hillsToward(x / PLANET_RADIUS, cos, z / PLANET_RADIUS);
  const turned = smoothstep(COLUMNS_TO, DIRECTIONS_FROM, theta);
  const scale = 1 + (radius / PLANET_RADIUS - 1) * turned;
  target.x = x * scale;
  target.z = z * scale;
  const inColumn = turned < 1 ? Math.sqrt(Math.max(0, radius * radius - x * x - z * z)) : 0;
  target.y = inColumn * (1 - turned) + radius * cos * turned - PLANET_RADIUS;
}

function fromCentre(positions: Float32Array, vertex: number, target: Vector3): Vector3 {
  return target.set(
    positions[vertex * 3] as number,
    (positions[vertex * 3 + 1] as number) - PLANET_CENTRE_WORLD_Y,
    positions[vertex * 3 + 2] as number,
  );
}

const _ground = { x: 0, y: 0, z: 0 };

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
