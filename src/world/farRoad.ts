import { BufferAttribute, BufferGeometry, Frustum, Matrix4, Mesh, Sphere, Vector3, type Camera, type Material } from 'three';
import { ROAD_HALF_WIDTH, ROAD_TILE_METRES } from './entrance/road';
import { entranceRoadRibbonVertex, ROAD_COLUMNS, ROAD_LIFT } from './entrance/Entrance';
import { entranceRoadStations } from './entrance/roadRoute';
import type { FarGround } from './farGround';
import { CULLS_ITSELF_KEY } from './farGround';
import type { FarRoadRoute } from './farRoadRoute';
import { PLANET_CENTRE_WORLD_Y, PLANET_RADIUS } from './geo';
import { NOT_IN_SHADOW_MAP } from '../core/detail';
import { groundRadiusAt, terrainHeight } from './terrain';

/** How many metres of road are looked for in the picture at a time. */
const LOOKED_AT_EACH = 8;
const frustum = new Frustum();
const toClip = new Matrix4();
const piece = new Sphere();

/**
 * **The road past the tails, drawn** — the ribbon along `farRoadRoute()`, out
 * of one tail, round the back of the planet and into the other.
 *
 * - **The same road.** The kerb's own material, its sixteen columns across, its
 *   lift, its slabs in metres. Its first and last rows are the kerb ribbon's
 *   last and first corners, read from the one owner of those
 *   (`entranceRoadRibbonVertex`), so the two meshes share an edge exactly and
 *   no seam can open between them. The slabs are stretched by a fraction of a
 *   percent (`FarRoadRoute.vStretch`) so they come round the loop to meet the
 *   second tail as it has them.
 * - **On the grass that is drawn.** Past the terrain disc's rim every corner
 *   stands on the far ground's own triangles (`FarGround.groundRadiusAlong`)
 *   lifted {@link ROAD_LIFT} along the planet's up; inside the rim on
 *   `terrainHeight`, as the kerb does. Rows a metre apart and sixteen columns
 *   across, so between its corners the ribbon follows the lattice's creases
 *   closely — the kerb's own reasoning about chord error (`ROAD_COLUMNS`).
 * - **Drawn only where it can be seen.** The far ground chooses a cap round
 *   the camera, rarely; this keeps the stretches of road inside it at the
 *   front of its index and draws only those, exactly as the ground does with
 *   its cells. Vertices never move.
 *
 * Scenery, not ground she walks on: it has no collider, like the ground under
 * it (`farGround.ts`), and nothing reachable is near it.
 */
export class FarRoad {
  readonly mesh: Mesh;
  /** Each stretch's middle, as a unit direction from the planet's centre: 3 a stretch. */
  private readonly stretchDirections: Float32Array;
  /** Each stretch's angular reach round its middle. */
  private readonly stretchRadii: Float32Array;
  private readonly allIndices: Uint16Array | Uint32Array;
  private readonly index: BufferAttribute;
  private readonly stretches: number;
  private drawnStretches: number;
  /** Which stretch is at each place in the index, front first. */
  private readonly drawn: Uint16Array;

  constructor(route: FarRoadRoute, ground: FarGround, material: Material) {
    const across = ROAD_COLUMNS;
    const rows = route.rows;
    const lastStation = entranceRoadStations().length - 1;
    const positions = new Float32Array(rows * (across + 1) * 3);
    const uvs = new Float32Array(rows * (across + 1) * 2);
    const corner = new Vector3();
    const direction = new Vector3();
    for (let row = 0; row < rows; row += 1) {
      const v = (route.startAt - (route.along[row] as number) * route.vStretch) / ROAD_TILE_METRES;
      for (let column = 0; column <= across; column += 1) {
        if (row === 0) entranceRoadRibbonVertex(0, column, corner);
        else if (row === rows - 1) entranceRoadRibbonVertex(lastStation, column, corner);
        else {
          // Across the road from its inner edge (column 0, the park's side).
          const offset = ROAD_HALF_WIDTH - (column / across) * ROAD_HALF_WIDTH * 2;
          direction.set(
            (route.centres[row * 3] as number) + (route.inner[row * 3] as number) * offset,
            (route.centres[row * 3 + 1] as number) + (route.inner[row * 3 + 1] as number) * offset,
            (route.centres[row * 3 + 2] as number) + (route.inner[row * 3 + 2] as number) * offset,
          ).normalize();
          laidOnTheGround(direction, ground, corner);
        }
        const at = row * (across + 1) + column;
        positions[at * 3] = corner.x;
        positions[at * 3 + 1] = corner.y;
        positions[at * 3 + 2] = corner.z;
        uvs[at * 2] = column / across;
        // The last row is the second tail's own: there the stretched slabs land
        // a whole number of tiles off its `at`, which the repeating texture
        // cannot tell from its own.
        uvs[at * 2 + 1] = row === rows - 1 ? route.endAt / ROAD_TILE_METRES + Math.round(v - route.endAt / ROAD_TILE_METRES) : v;
      }
    }

    layOverTheGround(positions, rows, across + 1, ground);

    // Two triangles a quad, wound to face the sky — asked of the first one
    // rather than assumed, as the kerb does (`facesTheGround` in Entrance.ts).
    const stretches = rows - 1;
    const vertexCount = rows * (across + 1);
    const allIndices = vertexCount > 65535 ? new Uint32Array(stretches * across * 6) : new Uint16Array(stretches * across * 6);
    let flip = false;
    {
      const a = new Vector3().fromArray(positions, 0);
      const b = new Vector3().fromArray(positions, (across + 1) * 3);
      const c = new Vector3().fromArray(positions, 3);
      const normal = b.clone().sub(a).cross(c.clone().sub(a));
      const up = a.clone().setY(a.y - PLANET_CENTRE_WORLD_Y);
      flip = normal.dot(up) < 0;
    }
    for (let row = 0; row < stretches; row += 1) {
      for (let column = 0; column < across; column += 1) {
        const a = row * (across + 1) + column;
        const b = a + across + 1;
        const c = a + 1;
        const d = b + 1;
        const at = (row * across + column) * 6;
        if (flip) allIndices.set([a, c, b, c, d, b], at);
        else allIndices.set([a, b, c, c, b, d], at);
      }
    }

    const stretchDirections = new Float32Array(stretches * 3);
    const stretchRadii = new Float32Array(stretches);
    for (let row = 0; row < stretches; row += 1) {
      const middle = direction.set(
        (route.centres[row * 3] as number) + (route.centres[row * 3 + 3] as number),
        (route.centres[row * 3 + 1] as number) + (route.centres[row * 3 + 4] as number),
        (route.centres[row * 3 + 2] as number) + (route.centres[row * 3 + 5] as number),
      ).normalize();
      stretchDirections[row * 3] = middle.x;
      stretchDirections[row * 3 + 1] = middle.y;
      stretchDirections[row * 3 + 2] = middle.z;
      const run = (route.along[row + 1] as number) - (route.along[row] as number);
      // Half its run and half the road's width, with a metre for the joins'
      // rows, which are the kerb's corners rather than the route's.
      stretchRadii[row] = (Math.hypot(run / 2, ROAD_HALF_WIDTH) + 1) / PLANET_RADIUS;
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
    geometry.setIndex(new BufferAttribute(allIndices.slice(), 1));
    geometry.computeVertexNormals();
    // Three culls by this before anything else: the whole ball, so it is only
    // ever culled with the planet; the cap below does the real culling.
    geometry.boundingSphere = new Sphere(new Vector3(0, PLANET_CENTRE_WORLD_Y, 0), PLANET_RADIUS + 2);

    const mesh = new Mesh(geometry, material);
    mesh.name = 'far-road';
    mesh.receiveShadow = true;
    mesh.userData[NOT_IN_SHADOW_MAP] = true;
    mesh.castShadow = false;
    mesh.matrixAutoUpdate = false;
    mesh.userData[CULLS_ITSELF_KEY] = 'far road: drawn inside the far ground\'s cap';
    // Whichever of the road and the ground is drawn first brings the cap up to
    // date for this camera; the other then finds it current.
    mesh.onBeforeRender = (_renderer, _scene, camera) => {
      ground.follow(camera);
      this.drawInView(camera);
    };

    this.mesh = mesh;
    this.stretchDirections = stretchDirections;
    this.stretchRadii = stretchRadii;
    this.allIndices = allIndices;
    this.index = geometry.getIndex() as BufferAttribute;
    this.stretches = stretches;
    this.drawnStretches = stretches;
    this.drawn = Uint16Array.from({ length: stretches }, (_, s) => s);
    ground.onCap((middle, angle) => this.select(middle, angle));
  }

  /** Puts every stretch within `angle` of `middle` at the front of the index, and draws only those. */
  private select(middle: Readonly<Vector3>, angle: number): void {
    const across = ROAD_COLUMNS;
    const perStretch = across * 6;
    const indices = this.index.array as Uint16Array | Uint32Array;
    const directions = this.stretchDirections;
    let written = 0;
    for (let s = 0; s < this.stretches; s += 1) {
      const dot =
        (directions[s * 3] as number) * middle.x +
        (directions[s * 3 + 1] as number) * middle.y +
        (directions[s * 3 + 2] as number) * middle.z;
      const off = Math.acos(Math.min(1, Math.max(-1, dot)));
      if (off - (this.stretchRadii[s] as number) > angle) continue;
      indices.set(this.allIndices.subarray(s * perStretch, (s + 1) * perStretch), written * perStretch);
      this.drawn[written] = s;
      written += 1;
    }
    this.drawnStretches = written;
    this.mesh.geometry.setDrawRange(0, written * perStretch);
    this.index.clearUpdateRanges();
    this.index.addUpdateRange(0, written * perStretch);
    this.index.needsUpdate = true;
  }

  /**
   * Draws the stretches from the first this camera has in view to the last.
   * They are in order along the road, so when it leaves only one way out of the
   * picture the other way is not drawn.
   */
  private drawInView(camera: Camera): void {
    frustum.setFromProjectionMatrix(toClip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const positions = this.mesh.geometry.getAttribute('position').array as Float32Array;
    const row = (ROAD_COLUMNS + 1) * 3;
    let first = -1;
    let last = -1;
    for (let k = 0; k < this.drawnStretches; k += LOOKED_AT_EACH) {
      const end = Math.min(k + LOOKED_AT_EACH, this.drawnStretches);
      // The middle of the piece's middle row, and room for all of it.
      const at = (this.drawn[(k + end) >> 1]! * row) + (ROAD_COLUMNS >> 1) * 3;
      piece.center.set(positions[at]!, positions[at + 1]!, positions[at + 2]!);
      piece.radius = LOOKED_AT_EACH + ROAD_HALF_WIDTH + 1;
      // A piece with the gap between the road's two ends in it is always drawn.
      const whole = this.drawn[end - 1]! - this.drawn[k]! < LOOKED_AT_EACH;
      if (whole && !frustum.intersectsSphere(piece)) continue;
      if (first < 0) first = k;
      last = end;
    }
    const perStretch = ROAD_COLUMNS * 6;
    this.mesh.geometry.setDrawRange(Math.max(0, first) * perStretch, first < 0 ? 0 : (last - first) * perStretch);
  }

  /** Stretches (a metre of road each) drawn under the current cap, and in all. */
  stats(): { readonly stretchesDrawn: number; readonly stretches: number; readonly triangles: number } {
    return { stretchesDrawn: this.drawnStretches, stretches: this.stretches, triangles: this.drawnStretches * ROAD_COLUMNS * 2 };
  }
}

/** The least the road is over the grass between its corners, metres. */
const ROAD_LEAST_OVER = ROAD_LIFT / 3;
/** Where between a road triangle's corners it is asked whether it is over the ground: its middle and the middles of its sides. */
const BETWEEN_CORNERS = [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]] as const;

/**
 * **Lifts the road off the ridges of the ground under it.** Its corners are on
 * the ground, and where the ground comes to a ridge between them the straight
 * road would cut through it: there all the corners of that piece go up until
 * it is {@link ROAD_LEAST_OVER} over the grass. The two end rows are the
 * kerb's own, and stay.
 */
function layOverTheGround(positions: Float32Array, rows: number, columns: number, ground: FarGround): void {
  const lift = new Float64Array(rows * columns);
  const at = new Vector3();
  const corner = new Vector3();
  for (let row = 0; row < rows - 1; row += 1) {
    for (let column = 0; column < columns - 1; column += 1) {
      const a = row * columns + column;
      for (const triangle of [[a, a + columns, a + 1], [a + 1, a + columns, a + columns + 1]] as const) {
        for (const weights of BETWEEN_CORNERS) {
          at.set(0, 0, 0);
          let free = 0;
          weights.forEach((weight, k) => {
            const vertex = triangle[k] as number;
            at.addScaledVector(corner.fromArray(positions, vertex * 3), weight);
            if (vertex >= columns && vertex < (rows - 1) * columns) free += weight;
          });
          at.y -= PLANET_CENTRE_WORLD_Y;
          const radius = at.length();
          const short = groundRadiusUnder(at.divideScalar(radius), ground) + ROAD_LEAST_OVER - radius;
          if (short <= 0 || free === 0) continue;
          for (const vertex of triangle) lift[vertex] = Math.max(lift[vertex] as number, short / free);
        }
      }
    }
  }
  for (let vertex = columns; vertex < (rows - 1) * columns; vertex += 1) {
    if (lift[vertex] === 0) continue;
    corner.fromArray(positions, vertex * 3);
    corner.y -= PLANET_CENTRE_WORLD_Y;
    corner.multiplyScalar(1 + (lift[vertex] as number) / corner.length());
    corner.y += PLANET_CENTRE_WORLD_Y;
    corner.toArray(positions, vertex * 3);
  }
}

/** How far the planet's centre is under the grass along `direction` (a unit vector from it): the far ground's own past the disc's rim, the park's inside it. */
function groundRadiusUnder(direction: Readonly<Vector3>, ground: FarGround): number {
  const far = ground.groundRadiusAlong(direction);
  if (Number.isFinite(far)) return far;
  // The column whose ground lies along this ray: a step or two, the hills are gentle.
  let radius = PLANET_RADIUS;
  for (let i = 0; i < 4; i += 1) radius = groundRadiusAt(direction.x * radius, direction.z * radius);
  return radius;
}

/**
 * Where a corner of the road along `direction` (a unit vector from the planet's
 * centre) is laid: on the far ground's own triangles past the disc's rim,
 * lifted along the planet's up; on `terrainHeight` inside it, lifted as the
 * kerb lifts its corners.
 */
function laidOnTheGround(direction: Readonly<Vector3>, ground: FarGround, target: Vector3): Vector3 {
  const far = ground.groundRadiusAlong(direction);
  if (Number.isFinite(far)) {
    const radius = far + ROAD_LIFT;
    return target.set(direction.x * radius, direction.y * radius + PLANET_CENTRE_WORLD_Y, direction.z * radius);
  }
  const radius = groundRadiusUnder(direction, ground);
  const x = direction.x * radius;
  const z = direction.z * radius;
  return target.set(x, terrainHeight(x, z) + ROAD_LIFT, z);
}
