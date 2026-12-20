import { Frustum, Sphere, type Camera, type Light, type Object3D, type Scene, type WebGLRenderer } from 'three';
import { PLANET_CENTRE_WORLD_Y, PLANET_RADIUS } from './geo';

/**
 * **Nothing the planet's curve hides is drawn** (Jim, 19 December 2026: *"if we
 * know the camera's altitude, the items' height of its tallest rendered part
 * … it is easy to know if the earth curve hides it"*).
 *
 * The park is on a ball {@link PLANET_RADIUS} across, so from her ordinary
 * camera the ground runs over a real horizon a hundred-odd metres out, and
 * three.js — which culls only by the frustum — still draws everything past it
 * that the frustum takes in: the far half of the wall, the railway across the
 * park, children on the far side of the hill.
 *
 * ## The test, and why it is exact
 *
 * From the camera `C`, at `rc` from the planet's centre `O`, the ball of radius
 * `R` hides exactly the points that are **inside the cone from `C` tangent to
 * the ball** and **past the plane of the circle where that cone touches it**
 * (the horizon circle, `R²/rc` from `O` along `OC`). Anything in the cone short
 * of that plane is on the near side of the ball, above ground, and seen;
 * anything outside the cone is seen past the ball's edge. So a sphere round an
 * object is wholly hidden when it is wholly past the plane and wholly inside
 * the cone — the second is one signed distance to the cone's surface,
 * `along·sin β − across·cos β`, with `sin β = R / rc`. No trigonometry a draw,
 * one square root a sphere.
 *
 * The sphere tested is **the one three.js already culls the object by**
 * (`geometry.boundingSphere`, or an instanced or skinned mesh's own
 * `boundingSphere`, through `matrixWorld`), so the top of its tallest drawn
 * part is in it by construction, for a thing standing still or one walking
 * about; nothing here keeps a second idea of how big anything is. And the test
 * runs **inside three's own frustum test** ({@link patchFrustum}), after
 * `render` has updated every matrix, so a moving thing — a child, the train, a
 * ride's car, everything she wears — is tested where it is drawn this frame.
 *
 * ## The ball must be under drawn ground, or it hides nothing
 *
 * The ball is an idea; what actually stops a sightline is the drawn terrain,
 * which is a **disc**, `terrainEdgeRadius()` across, with sky beyond its rim.
 * A sightline to a point the ball hides enters the ball somewhere on the
 * great-circle arc between the camera's foot and the point's foot (the
 * sightline, the camera, the point and the planet's centre share one plane).
 * So the test hides nothing unless **the camera's foot and the whole sphere
 * stand over the drawn disc** — a cap of the planet, which contains every arc
 * between two of its points, so the sightline enters the ball under drawn
 * ground, and on its way down it has crossed that ground's upper face. Until
 * `Game` says how far the ground reaches ({@link setHorizonGround}) the test
 * hides nothing at all; and a camera at or below the ground's highest (the
 * planet plus the waves' 0.69 m) hides nothing either, since a sightline from
 * under the surface need not cross it.
 *
 * That costs nothing today: the ordinary camera at the park's edge stands
 * behind her, past the rim, and from there the horizon hides nothing anyway.
 *
 * ## The margins
 *
 * - **The ball is {@link HORIZON_GROUND_SLACK_M} smaller than the planet.** The
 *   drawn ground rolls `groundWaves` above and below the sphere (at most
 *   0.69 m: the three amplitudes summed, × `TERRAIN_HEIGHT_SCALE`), and a
 *   sightline grazing a dip sees a little further than the sphere says. The
 *   occluder is a ball that the ground never goes below — nor the ball pit's
 *   floor, scooped 0.55 m under the grass (`test/geo/horizonCull.test.ts`
 *   measures both).
 * - **Every sphere is padded by {@link HORIZON_SPHERE_MARGIN_M}**: float slop,
 *   and a crowd child's box is a frame old (`InstancedCrowd.cullTo`).
 *
 * ## Shadows
 *
 * The shadow pass is **untouched**: the test is switched off at the door of
 * `shadowMap.render` ({@link HorizonCull.install}), so every shadow map is
 * drawn from everything, exactly as before. That is the cautious answer to
 * "can something past the horizon throw a shadow you can see?". Onto visible
 * *ground* it cannot (a caster whose top is hidden is further from the camera
 * than its own horizon reaches, so the ground its shadow can touch is past the
 * camera's), but onto a tall visible receiver near the horizon — a tower, a
 * tree — it can, and the sun's shadow camera culls far casters by its own
 * frustum anyway.
 *
 * Nothing is hidden by changing it, so the warm-up (`core/viewWarmup.ts`),
 * which walks the scene before the draw, still compiles everything past the
 * horizon, and nothing links on the frame it rises.
 *
 * The crowd's children are not objects of their own; `InstancedCrowd.cullTo`
 * asks {@link horizonHides} child by child, alongside its frustum test.
 *
 * `?horizonCull=0` turns all of it off — this file's test, the crowd's, and the
 * sections `world/sectionStatic.ts` cuts — so the same build draws the frame
 * both ways.
 */

/** How far under the planet's surface the occluding ball sits: below the lowest the ground's waves reach (0.69 m), with room for a dip. */
export const HORIZON_GROUND_SLACK_M = 1.5;
/** Added to every sphere tested: float slop, and a crowd child's frame-old box. */
export const HORIZON_SPHERE_MARGIN_M = 0.5;

/** How far inside the drawn ground's rim a camera's foot, and all of a hidden sphere, must stand ({@link setHorizonGround}). */
export const HORIZON_RIM_MARGIN_M = 2;
/**
 * The farthest from the planet's axis the drawn ground is trusted to reach:
 * `test/geo/horizonCull.test.ts` measures that the ground never dips under the
 * occluding ball out to here. A park drawn wider is culled only this far out.
 */
export const HORIZON_GROUND_CHECKED_M = 200;
/** The highest the drawn ground reaches above the planet's sphere (the waves' summed amplitudes); a camera no higher than this hides nothing. */
export const HORIZON_GROUND_TOP_M = 0.69;

/** The ball that hides things: the planet, {@link HORIZON_GROUND_SLACK_M} smaller. */
export const HORIZON_OCCLUDER_RADIUS = PLANET_RADIUS - HORIZON_GROUND_SLACK_M;

/**
 * The occluder's radius in this page: {@link HORIZON_OCCLUDER_RADIUS}, unless
 * `?horizonSlack=<m>` says how far under the surface to put it instead. **For
 * the pop-in sweep's control only**: a negative slack makes a ball bigger than
 * the planet, which hides things that are in plain sight, and the sweep must
 * then see them go.
 */
function occluderRadiusRequested(search: string = typeof location === 'undefined' ? '' : location.search): number {
  const asked = new URLSearchParams(search).get('horizonSlack');
  return asked !== null && asked !== '' && Number.isFinite(Number(asked)) ? PLANET_RADIUS - Number(asked) : HORIZON_OCCLUDER_RADIUS;
}

const occluderRadius = occluderRadiusRequested();

/**
 * Whether horizon culling is on: everything this file and `sectionStatic.ts`
 * do. **On unless the URL says `?horizonCull=0`.**
 */
export function horizonCullRequested(search: string = typeof location === 'undefined' ? '' : location.search): boolean {
  return new URLSearchParams(search).get('horizonCull') !== '0';
}

let enabled = horizonCullRequested();

/** Whether horizon culling is on now ({@link setHorizonCullEnabled}). */
export function horizonCullEnabled(): boolean {
  return enabled;
}

/** Turns the culling on or off from the next draw — for a harness drawing one frame both ways. Nothing in the game calls it. */
export function setHorizonCullEnabled(on: boolean): void {
  enabled = on;
}

/**
 * The drawn ground, as a cone from the planet's centre round world up: the cap
 * of the planet it covers ({@link setHorizonGround}). Nothing outside it can be
 * hidden, and nothing can be hidden from a camera standing outside it.
 */
const ground = { known: false, sinD: 0, cosD: 1 };

/**
 * Tells the horizon how far the drawn ground reaches: `edgeRadius` from the
 * planet's axis, as the terrain is built (`terrainEdgeRadius()`). Until this is
 * called nothing is hidden. `Game` calls it once the park exists.
 */
export function setHorizonGround(edgeRadius: number): void {
  const reach = Math.max(0, Math.min(HORIZON_GROUND_CHECKED_M, edgeRadius) - HORIZON_RIM_MARGIN_M);
  ground.known = reach > 0;
  ground.sinD = reach / PLANET_RADIUS;
  ground.cosD = Math.sqrt(1 - ground.sinD * ground.sinD);
}

/**
 * How far inside the drawn ground's cap the point `(x, y, z)` stands, in
 * metres (negative outside): its distance to the cone's surface. A sphere of
 * radius `r` is wholly over the drawn ground when this is at least `r`.
 */
function insideGround(x: number, y: number, z: number): number {
  return (y - PLANET_CENTRE_WORLD_Y) * ground.sinD - Math.sqrt(x * x + z * z) * ground.cosD;
}

/**
 * The horizon of one camera: written by {@link noteHorizonView}, read by
 * {@link horizonHides}. Module state rather than an object handed about, so the
 * crowd and the scene ask the same question of the same camera without a
 * second owner of the maths; nothing allocates.
 */
const view = {
  /** False when there is nothing to hide: culling off, the ground not yet known, the camera not over it or not above it. */
  active: false,
  cx: 0,
  cy: 0,
  cz: 0,
  /** Unit vector from the planet's centre to the camera. */
  ux: 0,
  uy: 0,
  uz: 0,
  /** Distance from the planet's centre to the plane of the horizon circle. */
  plane: 0,
  sinB: 0,
  cosB: 0,
};

/** Reads `camera`'s position (its `matrixWorld`, as last written) into the horizon every later {@link horizonHides} measures from. */
export function noteHorizonView(camera: Camera): void {
  const e = camera.matrixWorld.elements;
  const cx = e[12]!;
  const cy = e[13]!;
  const cz = e[14]!;
  const ox = cx;
  const oy = cy - PLANET_CENTRE_WORLD_Y;
  const oz = cz;
  const rc = Math.sqrt(ox * ox + oy * oy + oz * oz);
  const R = occluderRadius;
  // Hide nothing unless the camera stands over the drawn ground and above the
  // highest of it: then every sightline the ball stops crosses that ground on
  // its way down (see the header).
  view.active = enabled && ground.known && rc > Math.max(R, PLANET_RADIUS + HORIZON_GROUND_TOP_M) + 0.01 && insideGround(cx, cy, cz) >= 0;
  if (!view.active) return;
  view.cx = cx;
  view.cy = cy;
  view.cz = cz;
  view.ux = ox / rc;
  view.uy = oy / rc;
  view.uz = oz / rc;
  view.plane = (R * R) / rc;
  view.sinB = R / rc;
  view.cosB = Math.sqrt(1 - view.sinB * view.sinB);
}

/**
 * Whether the planet wholly hides the sphere at `(x, y, z)` of `radius` from
 * the camera last given to {@link noteHorizonView}. The sphere is padded by
 * {@link HORIZON_SPHERE_MARGIN_M} here, so pass the bound three culls by.
 */
export function horizonHides(x: number, y: number, z: number, radius: number): boolean {
  if (!view.active) return false;
  const r = radius + HORIZON_SPHERE_MARGIN_M;
  // Wholly past the plane of the horizon circle…
  const along = x * view.ux + (y - PLANET_CENTRE_WORLD_Y) * view.uy + z * view.uz;
  if (along > view.plane - r) return false;
  // …and wholly inside the cone from the camera that grazes the ball.
  const vx = x - view.cx;
  const vy = y - view.cy;
  const vz = z - view.cz;
  const down = -(vx * view.ux + vy * view.uy + vz * view.uz);
  if (down <= 0) return false;
  const across = Math.sqrt(Math.max(0, vx * vx + vy * vy + vz * vz - down * down));
  if (down * view.sinB - across * view.cosB < r) return false;
  // …and wholly over the drawn ground, so it is the ground that hides it.
  return insideGround(x, y, z) >= r;
}

/** What the main pass culled by the horizon on the last draw, for `?perf=1` and the harness. */
export interface HorizonStats {
  /** Objects the frustum let through and the horizon was asked about. */
  tested: number;
  /** Of those, hidden by the planet and not drawn. */
  hidden: number;
  /** Crowd children the planet hid this draw (`InstancedCrowd.cullTo`). */
  children: number;
}

/** Counts a crowd child the planet hid, for {@link HorizonStats.children}; reset by `Game` each draw. */
export const crowdHorizonCount = { children: 0 };

/** Shadow map `render`, as three and `sunShadowCache.ts` call it. */
type ShadowRender = (lights: Light[], scene: Scene, camera: Camera) => void;

type Bounded = Object3D & {
  boundingSphere?: Sphere | null;
  computeBoundingSphere?: () => void;
  geometry: { boundingSphere: Sphere | null; computeBoundingSphere(): void };
};

/** Whether the main pass of the park's draw is under way: the only time the frustum asks the horizon too. */
let active = false;
const stats: HorizonStats = { tested: 0, hidden: 0, children: 0 };
const sphere = new Sphere();
let patched = false;
/** When set ({@link HorizonCull.logHidden}), every object the horizon hides is pushed here — for a harness naming what a frame lost. */
let hiddenLog: Object3D[] | null = null;

/**
 * **The one place the horizon is asked: three's own frustum test.** three.js
 * decides what the main pass draws in `projectObject`, one
 * `frustum.intersectsObject(object)` per object with `frustumCulled` on — the
 * existing culling. While {@link HorizonCull.begin} has the park's main pass
 * under way, that test also says no to an object the planet hides, by the very
 * sphere it was about to test: so the hidden object never reaches the render
 * list, nothing about it is changed, and nothing has to be put back.
 *
 * Outside that window — the shadow pass (switched off at its door, see
 * {@link HorizonCull.install}), the warm-up's `drawnBy`, the crowd's own
 * frustum, `check:cull-audit`'s walk, every other render — the test is three's,
 * unchanged. The sphere is computed exactly as three's own `intersectsObject`
 * computes it (an instanced or skinned mesh's own `boundingSphere`, otherwise
 * the geometry's), which is what makes it the same test with one more clause.
 */
function patchFrustum(): void {
  if (patched) return;
  patched = true;
  const proto = Frustum.prototype as Frustum & { intersectsObject(object: Object3D): boolean };
  const threes = proto.intersectsObject;
  proto.intersectsObject = function intersectsObject(this: Frustum, object: Object3D): boolean {
    if (!active) return threes.call(this, object);
    const bounded = object as Bounded;
    if (bounded.boundingSphere !== undefined) {
      if (bounded.boundingSphere === null) bounded.computeBoundingSphere?.();
      sphere.copy(bounded.boundingSphere!).applyMatrix4(object.matrixWorld);
    } else {
      const geometry = bounded.geometry;
      if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
      sphere.copy(geometry.boundingSphere!).applyMatrix4(object.matrixWorld);
    }
    if (!this.intersectsSphere(sphere)) return false;
    stats.tested += 1;
    if (horizonHides(sphere.center.x, sphere.center.y, sphere.center.z, sphere.radius)) {
      stats.hidden += 1;
      if (hiddenLog) hiddenLog.push(object);
      return false;
    }
    return true;
  };
}

/**
 * **The one owner of the horizon cull of a draw.** `Game.draw` brackets the
 * park's main `renderer.render` with {@link begin} and {@link end}; the work is
 * done inside three's own frustum test (see {@link patchFrustum}), so it costs
 * one cone test per object the frustum already let through, and moving things —
 * children, the train, a ride's car — are tested where `render` has just put
 * them, with no lag.
 */
export class HorizonCull {
  /** The last draw's counts. */
  get stats(): Readonly<HorizonStats> {
    stats.children = crowdHorizonCount.children;
    return stats;
  }

  /**
   * Starts (`true`, returning the list it will fill) or stops keeping a list of
   * every object the horizon hides — for a harness naming what a frame lost.
   * Nothing in the game calls it.
   */
  logHidden(on: boolean): Object3D[] | null {
    hiddenLog = on ? [] : null;
    return hiddenLog;
  }

  /** Turns all horizon culling on or off from the next draw ({@link setHorizonCullEnabled}) — for a harness. */
  setEnabled(on: boolean): void {
    setHorizonCullEnabled(on);
  }

  /**
   * Teaches three's frustum test the horizon (inert until {@link begin}) over
   * ground drawn `groundEdgeRadius` from the planet's axis, and
   * switches it off at the door of `renderer`'s shadow pass, so **the shadow
   * maps are drawn from everything, exactly as before**. Call after anything
   * else that wraps the shadow pass (`sunShadowCache.ts`), so this runs first.
   */
  install(renderer: WebGLRenderer, groundEdgeRadius: number): void {
    setHorizonGround(groundEdgeRadius);
    patchFrustum();
    const shadowMap = renderer.shadowMap;
    const original = shadowMap.render.bind(shadowMap) as ShadowRender;
    shadowMap.render = (lights: Light[], scene: Scene, camera: Camera): void => {
      active = false;
      original(lights, scene, camera);
    };
  }

  /** The park's main pass through `camera` starts: from here to the shadow pass, the frustum asks the horizon too. */
  begin(camera: Camera): void {
    stats.tested = 0;
    stats.hidden = 0;
    noteHorizonView(camera);
    active = view.active;
  }

  /** The draw is over. Safe to call twice. */
  end(): void {
    active = false;
  }
}
