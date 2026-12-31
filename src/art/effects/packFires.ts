import { type Camera, Group, type Object3D, Scene, Vector3 } from 'three';
import { clamp } from '../../core/mathUtils';
import { CULLS_ITSELF } from '../../world/cullSquares';
import { boosterSparks, COVER, PERIOD } from '../../minigames/ferrisWheel/boosterFire';
import { JETPACK_MOUTHS, type PackFire } from '../models/jetpack';
import { buildSparkMesh, type Jets, type Sparks } from './flyingSparks';

/**
 * **The fire out of every jet pack there is, in one draw**: the ferris wheel
 * cars' own (`boosterFire.ts`), as small as a pack's nozzles, down the pack's own
 * down however whoever wears it leans, and left behind as they go.
 *
 * Each pack is asked where it is as the picture is drawn, when everybody has
 * finished moving, so nobody has to be told of it after anybody.
 */

/** How much of a car's fire one pack has. */
const SHARE = 0.5;
/** The most packs alight at once: hers, a full parade's and the crowd's with room over. */
const MOST = 20;
/** A pack burning less than this is out. */
const OUT = 0.02;
/** A metre of it smaller than this on the screen, as a share of its height, it is drawn with less and less in it, down to `LEAST` of it. */
const THINS_UNDER = 0.03;
const LEAST = 0.4;
/** Faster than this, metres a second, it was put somewhere else and did not fly there. */
const FASTEST = 40;

const at = new Vector3();
const eye = new Vector3();

interface Trail {
  readonly was: Vector3;
  readonly going: Vector3;
  time: number;
}

export class PackFires {
  /** What goes in the scene, always: the mesh in it is what is hidden while nobody's is alight. A hidden root is out of the park (`world/DrawnSpaces.ts`), and gets no shader before play. */
  readonly root = new Group();
  private readonly sparks: Sparks;
  private readonly jets: Jets;
  private readonly packs: Iterable<PackFire>;
  private readonly trails = new WeakMap<PackFire, Trail>();
  private time = 0;

  constructor(packs: Iterable<PackFire>, most = MOST) {
    this.packs = packs;
    const sparks = boosterSparks(JETPACK_MOUTHS, SHARE);
    for (const spark of sparks) spark.origin.z += JETPACK_MOUTHS.back;
    this.sparks = buildSparkMesh(sparks, 'pack-fires', { period: PERIOD, cover: COVER, jets: most });
    this.jets = this.sparks.jets!;
    this.root.name = 'pack-fires';
    this.root.add(this.sparks.mesh);
    this.root.userData[CULLS_ITSELF] = 'jet pack fires: wherever the packs are';
    this.sparks.mesh.onBeforeRender = (_renderer, scene, camera) => this.gather(scene, camera);
  }

  /** The time, seconds; and drawn at all only while somebody's is alight. */
  update(seconds: number): void {
    this.time = seconds;
    this.sparks.setTime(seconds);
    let lit = false;
    for (const pack of this.packs) lit ||= pack.thrust > OUT;
    this.sparks.mesh.visible = lit;
  }

  dispose(): void {
    this.sparks.dispose();
  }

  private gather(scene: Object3D, camera: Camera): void {
    const { frames, burning } = this.jets;
    eye.setFromMatrixPosition(camera.matrixWorld);
    let lit = 0;
    for (const pack of this.packs) {
      if (lit === frames.length) break;
      const going = this.follow(pack);
      if (pack.thrust <= OUT || !seenIn(scene, pack.at)) continue;
      frames[lit]!.copy(pack.at.matrixWorld);
      const metre = camera.projectionMatrix.elements[5]! / (2 * eye.distanceTo(at));
      const thin = clamp(metre / THINS_UNDER, LEAST, 1);
      burning[lit]!.set(-going.x, -going.y, -going.z, pack.thrust * thin);
      lit += 1;
    }
    // Drawn when nobody's is, one that is out: the warm-up's own go at it, before there is anybody.
    if (lit === 0) burning[0]!.set(0, 0, 0, -1);
    this.jets.show(Math.max(1, lit));
  }

  /** How fast it is going, from where it was the last time it was drawn; leaves where it is in `at`. */
  private follow(pack: PackFire): Vector3 {
    at.setFromMatrixPosition(pack.at.matrixWorld);
    let trail = this.trails.get(pack);
    if (!trail) this.trails.set(pack, (trail = { was: at.clone(), going: new Vector3(), time: this.time }));
    const dt = this.time - trail.time;
    if (dt > 0) {
      const { going, was } = trail;
      // Eased, or a frame that comes late would throw it about.
      const ease = Math.min(1, dt * 12);
      const x = (at.x - was.x) / dt;
      const y = (at.y - was.y) / dt; // flat-ok: how fast it moves through the world, whichever way that is
      const z = (at.z - was.z) / dt;
      if (Math.hypot(x, y, z) > FASTEST) going.set(0, 0, 0);
      else going.set(going.x + (x - going.x) * ease, going.y + (y - going.y) * ease, going.z + (z - going.z) * ease); // flat-ok: the same
      was.copy(at);
      trail.time = this.time;
    }
    return trail.going;
  }
}

/** Whether it is in the scene being drawn, or in none, as the crowd's own are, and nothing it hangs from is put away. */
function seenIn(scene: Object3D, object: Object3D): boolean {
  let one: Object3D | null = object;
  while (one) {
    if (!one.visible) return false;
    if (one === scene || one instanceof Scene) return one === scene;
    one = one.parent;
  }
  return true;
}
