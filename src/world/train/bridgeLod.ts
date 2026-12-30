/**
 * **Which of its two levels each railway bridge is drawn at**: the model up
 * close (`bridgeShellModel`, every stone cut into its surface), or its far
 * level (`bridgeShellFarModel`: the same masonry's envelope, flat, the stones
 * baked into its maps by the same build script). Chosen by how much of the
 * picture the bridge fills — `projectedShare` round the bridge's bounding
 * sphere, the measure the crowd's children are chosen by
 * (`core/instancedLod.ts`), with the same hysteresis so nothing flickers on
 * the boundary — once a frame, from `Game.noteView`.
 *
 * **Where it switches.** The far level's atlas carries
 * {@link BRIDGE_FAR_TEXELS_PER_METRE} texels a metre, so it is drawn no
 * coarser than the model up close once one texel covers at most one device
 * pixel; a mortar joint is about a texel, and the switch then moves nothing
 * by more than a pixel. On a window 900 CSS px tall at device pixel ratio 2 —
 * a laptop, and finer than any phone held upright — that is a bridge's sphere
 * {@link BRIDGE_FAR_BELOW_SHARE} of the picture tall or less, about 77 m from
 * the camera under the ordinary lens (`IsoCamera`'s 50°). The ordinary camera
 * frames 15 m of world at her depth (`CAMERA_VIEW_HEIGHT`), where a bridge's
 * sphere is 2.5 of the picture: every bridge near her is the model up close,
 * and the far level is the bridges across the park, from a ride, or with the
 * camera pinched right out.
 *
 * `?bridgeLod=off` (or `low`, or `auto`) sets the mode at boot, as
 * `?crowdLod=` does for the crowd: the same frame drawn at either level, to
 * compare them or to time the difference.
 */
import { Matrix4, Sphere, type Camera, type Mesh, type Object3D } from 'three';
import { LOD_FULL, lodLevelBetween, lodModeFromUrl, projectedShare, type LodMode } from '../../core/instancedLod';

/** The far level's atlas density: `FAR_TEXTURE_SIZE` over the unrolled bridge (`bridge_shell_build.py`, `far_atlas`). */
export const BRIDGE_FAR_TEXELS_PER_METRE = 25;
/**
 * A bridge goes to its far level once its sphere is drawn shorter than this
 * share of the picture's height, and back to the model up close once it is
 * taller than {@link BRIDGE_FULL_ABOVE_SHARE}. The canonical bridge's sphere
 * 18.74 m in radius: at a share of 0.52 on a picture 1800 device px tall, a
 * metre at its centre is 1800 × 0.52 / (2 × 18.74) = 25 px — one texel of the
 * atlas. The way back is the crowd's ratio (0.6 / 0.5) above it.
 */
export const BRIDGE_FAR_BELOW_SHARE = 0.52;
export const BRIDGE_FULL_ABOVE_SHARE = 0.62;

interface BridgeLevels {
  /** The model up close, once it is here and whole ({@link addBridgeLevels}). */
  near: Mesh | null;
  readonly far: Mesh;
  level: number;
}

const LIVE = new Set<BridgeLevels>();
const viewProjection = new Matrix4();
const sphere = new Sphere();
let mode: LodMode = lodModeFromUrl('bridgeLod');

/** The mode in force (`?bridgeLod=`). */
export function getBridgeLodMode(): LodMode {
  return mode;
}

/** Changes the mode from the next draw — for a harness drawing one frame both ways. Nothing in the game calls it. */
export function setBridgeLodMode(next: LodMode): void {
  mode = next;
}

/** One bridge's place in the choice. */
export interface BridgeLevelsHandle {
  /** The model up close is here and whole: from now on it is chosen too. */
  readonly nearIsHere: (near: Mesh) => void;
  /** Takes the bridge out of the choice. */
  readonly forget: () => void;
}

/**
 * Puts one bridge in the choice, `far` drawn for as long as that is all there
 * is of it. Once it has its model up close that is drawn, and `far` hidden,
 * until the next frame says otherwise — so a headless park, which draws no
 * frames, is always the model up close.
 */
export function addBridgeLevels(far: Mesh): BridgeLevelsHandle {
  const levels: BridgeLevels = { near: null, far, level: LOD_FULL };
  LIVE.add(levels);
  return {
    nearIsHere: (near) => {
      near.geometry.computeBoundingSphere();
      near.visible = true;
      far.visible = false;
      levels.near = near;
    },
    forget: () => void LIVE.delete(levels),
  };
}

/** Chooses every bridge's level for a frame drawn by `camera` into `scene`. */
export function chooseBridgeLevels(scene: Object3D, camera: Camera): void {
  if (LIVE.size === 0) return;
  viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const lensScale = camera.projectionMatrix.elements[5]!;
  for (const levels of LIVE) {
    const { near, far } = levels;
    if (!near) continue;
    const parent = near.parent;
    if (!parent || !drawnIn(parent, scene)) continue;
    const bounds = near.geometry.boundingSphere;
    if (!bounds) continue;
    sphere.copy(bounds).applyMatrix4(near.matrixWorld);
    const share = projectedShare(viewProjection, lensScale, sphere.center.x, sphere.center.y, sphere.center.z, sphere.radius);
    levels.level = lodLevelBetween(levels.level, share, BRIDGE_FULL_ABOVE_SHARE, BRIDGE_FAR_BELOW_SHARE, mode);
    near.visible = levels.level === LOD_FULL;
    far.visible = !near.visible;
  }
}

/** Drawn by a render of `scene`: it and every parent up to the scene visible. */
function drawnIn(object: Object3D, scene: Object3D): boolean {
  for (let at: Object3D | null = object; at; at = at.parent) {
    if (!at.visible) return false;
    if (at === scene) return true;
  }
  return false;
}
