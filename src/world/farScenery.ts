import { Group, type Camera, type Material, type Object3D } from 'three';
import { CULLS_ITSELF_KEY, type FarGround, type FarGroundStats } from './farGround';
import { FarRoad } from './farRoad';
import { farRoadRoute } from './farRoadRoute';
import { FarTrees, type FarTreesStats, type TreeObstacle } from './farTrees';

/**
 * **Everything past the park's own ground**: the far ground out to the
 * horizon, the bus's road carrying on round the planet, and the countryside's
 * trees. One root, its own rather than under the garden's group — the
 * balloon's `DrawnTops` reads every vertex under that group as something to
 * fly over — and marked for the item culler (#991) to leave alone, since every
 * part of it chooses what to draw round the camera itself, once, when the far
 * ground's cap is chosen again.
 *
 * The ground and the road do that in their own `onBeforeRender`, which three
 * calls with whichever camera is drawing them, so any camera is right without
 * being told. The trees cannot: what an `InstancedMesh` draws is uploaded
 * before any `onBeforeRender` runs, so they are chosen by
 * {@link chooseFarScenery}, called before each draw of the park as the crowd's
 * and the bridges' are (`Game.noteView`, the hotel telly).
 */
export class FarScenery {
  readonly root: Group;
  readonly ground: FarGround;
  readonly road: FarRoad;
  readonly trees: FarTrees;

  constructor(ground: FarGround, roadMaterial: Material, treeObstacles: readonly TreeObstacle[]) {
    this.ground = ground;
    const route = farRoadRoute();
    this.road = new FarRoad(route, ground, roadMaterial);
    this.trees = new FarTrees(ground, treeObstacles);
    const root = new Group();
    root.name = 'far-scenery';
    root.userData[CULLS_ITSELF_KEY] = 'far scenery: chosen round the camera';
    root.add(ground.mesh, this.road.mesh, ...this.trees.meshes);
    this.root = root;
    if (farCullingOff()) {
      ground.stopCulling();
      this.trees.stopCulling();
    }
    LIVE.add(this);
  }

  /** What `?perf=1` reports: how often the cap was chosen, and what it draws. */
  stats(): FarSceneryStats {
    return { ...this.ground.stats(), road: this.road.stats(), trees: this.trees.stats() };
  }

  /** Takes it out of {@link chooseFarScenery}'s list, for a world being thrown away. */
  dispose(): void {
    LIVE.delete(this);
  }
}

export interface FarSceneryStats extends FarGroundStats {
  readonly road: ReturnType<FarRoad['stats']>;
  readonly trees: FarTreesStats;
}

const LIVE = new Set<FarScenery>();

/**
 * `?farCull=0`: draw the whole planet's ground, road and trees, every frame, at
 * full detail — never a thing a child is sent, only the "off" side of a
 * measurement of what choosing round the camera saves.
 */
function farCullingOff(): boolean {
  return typeof location !== 'undefined' && new URLSearchParams(location.search).get('farCull') === '0';
}

/**
 * **Choose what of the far scenery `camera` can see**, immediately before
 * `renderer.render(scene, camera)`: the far ground's cap (chosen again only if
 * the camera has left it), then the trees' patches inside it that are over
 * the horizon and in the frustum, at their level of detail.
 */
export function chooseFarScenery(scene: Object3D, camera: Camera): void {
  if (LIVE.size === 0) return;
  for (const far of LIVE) {
    if (!drawnIn(far.root, scene)) continue;
    camera.updateWorldMatrix(true, false);
    far.ground.follow(camera);
    far.trees.chooseFor(camera);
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
