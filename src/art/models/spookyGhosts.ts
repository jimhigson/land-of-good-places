import {
  BackSide,
  Box3,
  DynamicDrawUsage,
  Euler,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Sphere,
  Vector3,
  type BufferGeometry,
} from 'three';
import { inkTint, outlineGeometry, toonMaterial } from '../style/materials';
import { notToon } from '../style/notToon';

/**
 * **The Spooky House's ghosts, flying round it.**
 *
 * Jim, 19 Dec 2026: *"make the ghosts on the outside of the spooky house
 * animated and fly around the house"*. The house's `.glb` draws one little
 * ghost (`art/blend/spooky_house_build.py`'s `build_ghost`); the game takes
 * its shape, centres it on its own middle, and flies {@link GHOST_FLIGHTS}
 * copies of it round the house — one round the upper storey, one round the
 * eaves, one round the roof and the chimney — each at its own height, speed
 * and reach, bobbing and swaying, always looking the way it is going.
 *
 * **They are deliberately not solid.** They are ghosts, and they fly: nothing
 * she can reach stands in their way and they never come down to her. The
 * lowest point any of them reaches is 2.6 m up, over a child's head
 * (`KID_HEIGHT`, 2.12 m), so she can neither walk
 * into one nor stand on one, and a collider following them would only be a
 * moving ceiling over the paths. CLAUDE.md's "The player is not a ghost" asks
 * for a stated reason; this is it.
 *
 * **Cheap**: one `InstancedMesh` each for the body, its ink outline and the
 * face — the same three draw calls the one static ghost cost — sharing one
 * instance-matrix buffer, rewritten in place once a frame. Nothing allocates
 * per frame. Instanced meshes are left live by the browser's static passes
 * (`world/staticFreeze.ts`, `world/staticBatch.ts`), so the frozen house
 * round them does not freeze them.
 *
 * **On the park's frame clock**: they advance by the frame's `dt`, so
 * anything that stops the park's clock (the pause menu, `/view?timeOfDay=`)
 * holds them exactly where they are, like everything else.
 */

/** One ghost's loop round the house, in the house's own frame (origin on the ground at its middle, +Y up, door on +Z). */
export interface GhostFlight {
  /** Half the loop's width along the house's front (X), metres, to the ghost's middle. */
  readonly reachX: number;
  /** Half the loop's depth, front to back (Z), metres. */
  readonly reachZ: number;
  /** Height of the ghost's middle over the ground, metres. */
  readonly height: number;
  /** Seconds for one lap; negative flies the other way round. */
  readonly lap: number;
  /** Where on the loop it starts, radians. */
  readonly start: number;
  /** How far it bobs up and down, metres. */
  readonly bob: number;
  /** Seconds per bob. */
  readonly bobPeriod: number;
}

/**
 * **The three loops** — the one owner of where the ghosts fly. Measured on
 * 19 Dec 2026 against every triangle the house draws, outlines included, by
 * sampling each loop at 20 Hz for a minute: the closest any ghost comes to the
 * house is 0.29 m (the lowest, at a back corner under the eaves), 0.40 m and
 * 0.51 m; their middles never come within 2.47 m of each other (touching is
 * under 1.87 m). A control loop pushed in to the walls measured 0.00 m.
 */
export const GHOST_FLIGHTS: readonly GhostFlight[] = [
  // Round the upper storey, past its windows, under the eaves.
  { reachX: 6.0, reachZ: 5.8, height: 3.6, lap: 17, start: 0.4, bob: 0.16, bobPeriod: 2.7 },
  // Round the eaves, the other way.
  { reachX: 5.4, reachZ: 5.8, height: 6.9, lap: -21, start: 2.6, bob: 0.24, bobPeriod: 3.3 },
  // Round the top of the roof and the chimney.
  { reachX: 4.2, reachZ: 5.0, height: 9.6, lap: 13, start: 4.5, bob: 0.2, bobPeriod: 2.3 },
];

/** How far a ghost leans into its turn, radians. */
const BANK = 0.16;
/** How far it leans forward, into its flight, radians. */
const LEAN = 0.12;
/** How far it sways side to side as it bobs, radians — a little waddle in the air. */
const SWAY = 0.12;
/** How far its heading wanders either side of straight ahead, radians. */
const WANDER = 0.1;

const TAU = Math.PI * 2;

const scratchPosition = new Vector3();
const scratchEuler = new Euler(0, 0, 0, 'YXZ');
const scratchQuaternion = new Quaternion();
const unitScale = new Vector3(1, 1, 1);

/**
 * **Where `flight`'s ghost is, `time` seconds in**, as a matrix in the house's
 * frame — written into `out`, allocating nothing. A pure function of the
 * time, so a check can sample it without a renderer.
 *
 * The ghost's own frame is its shape's: middle at the origin, face to +Z.
 */
export function ghostPose(flight: GhostFlight, time: number, out: Matrix4): Matrix4 {
  const turn = TAU / flight.lap;
  const angle = flight.start + turn * time;
  const bobAngle = (TAU * time) / flight.bobPeriod + flight.start;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  scratchPosition.set(flight.reachX * cos, flight.height + flight.bob * Math.sin(bobAngle), flight.reachZ * sin);
  // Facing the way it is going: the loop's own tangent, signed by the
  // direction it flies.
  const heading = Math.atan2(-flight.reachX * sin * turn, flight.reachZ * cos * turn);
  // Yaw, then a forward lean, then a roll into the turn (the middle of the
  // loop is on its right flying one way round, its left the other) with a
  // waddle on top, in step with the bob.
  scratchEuler.set(
    LEAN,
    heading + WANDER * Math.sin(bobAngle * 0.5),
    Math.sign(turn) * BANK + SWAY * Math.cos(bobAngle),
  );
  scratchQuaternion.setFromEuler(scratchEuler);
  return out.compose(scratchPosition, scratchQuaternion, unitScale);
}

/** The flying ghosts, as built: add {@link meshes} to the house, call {@link update} every frame. */
export interface SpookyGhosts {
  readonly meshes: readonly InstancedMesh[];
  /** Advances the flight by `dt` seconds of the park's clock. */
  update(dt: number): void;
  dispose(): void;
}

export interface GhostLook {
  readonly bodyColour: number;
  readonly faceColour: number;
  /** The body's inverted-hull outline thickness, metres. */
  readonly outline: number;
}

/**
 * Builds the ghosts from the `.glb`'s one ghost — its body and its face, both
 * authored where it used to float, in the house's frame. Both are moved by the
 * body's own middle, so the pair stays together and turns about that middle.
 * The geometries passed in are not changed.
 */
export function createSpookyGhosts(bodyGeometry: BufferGeometry, faceGeometry: BufferGeometry, look: GhostLook): SpookyGhosts {
  const body = bodyGeometry.clone();
  body.computeBoundingBox();
  const middle = (body.boundingBox ?? new Box3()).getCenter(new Vector3());
  body.translate(-middle.x, -middle.y, -middle.z);
  const face = faceGeometry.clone().translate(-middle.x, -middle.y, -middle.z);
  const outline = outlineGeometry(body, look.outline);

  const count = GHOST_FLIGHTS.length;
  const bodyMesh = new InstancedMesh(body, toonMaterial(look.bodyColour), count);
  bodyMesh.name = 'spooky-ghosts';
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  const faceMesh = new InstancedMesh(face, toonMaterial(look.faceColour), count);
  faceMesh.name = 'spooky-ghosts-face';
  faceMesh.castShadow = false;
  faceMesh.receiveShadow = true;
  const outlineMesh = new InstancedMesh(outline, notToon('ink', new MeshBasicMaterial({ color: inkTint(look.bodyColour), side: BackSide })), count);
  outlineMesh.name = 'spooky-ghosts-outline';
  outlineMesh.castShadow = false;
  outlineMesh.receiveShadow = false;
  outlineMesh.renderOrder = -1;

  // One buffer of matrices, read by all three: written once, uploaded once.
  const matrices = bodyMesh.instanceMatrix;
  matrices.setUsage(DynamicDrawUsage);
  faceMesh.instanceMatrix = matrices;
  outlineMesh.instanceMatrix = matrices;

  // The culling sphere holds every loop whole, so a ghost is never culled for
  // having flown out of where it was on the frame the sphere was measured.
  outline.computeBoundingSphere();
  const ghostReach = outline.boundingSphere?.radius ?? 1;
  let low = Infinity;
  let high = -Infinity;
  let wide = 0;
  for (const flight of GHOST_FLIGHTS) {
    low = Math.min(low, flight.height - flight.bob);
    high = Math.max(high, flight.height + flight.bob);
    wide = Math.max(wide, flight.reachX, flight.reachZ);
  }
  const sphere = new Sphere(new Vector3(0, (low + high) / 2, 0), Math.hypot(wide, (high - low) / 2) + ghostReach);
  const meshes = [bodyMesh, faceMesh, outlineMesh];
  for (const mesh of meshes) mesh.boundingSphere = sphere.clone();

  const pose = new Matrix4();
  let time = 0;
  const place = (): void => {
    for (let i = 0; i < count; i += 1) bodyMesh.setMatrixAt(i, ghostPose(GHOST_FLIGHTS[i] as GhostFlight, time, pose));
    matrices.needsUpdate = true;
  };
  place();

  return {
    meshes,
    update(dt: number): void {
      // A stopped clock holds them where they are, and uploads nothing.
      if (dt <= 0) return;
      time += dt;
      place();
    },
    dispose(): void {
      for (const mesh of meshes) mesh.dispose();
    },
  };
}
