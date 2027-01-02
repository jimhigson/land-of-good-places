import { realScene } from '../../core/sceneStandIn';
import { type Camera, Group, Matrix4, type Object3D, Scene, Vector3 } from 'three';
import { clamp, lerp } from '../../core/mathUtils';
import { CULLS_ITSELF } from '../../world/cullSquares';
import { boosterSparks, COVER, PERIOD } from '../../minigames/ferrisWheel/boosterFire';
import { JETPACK_MOUTHS, type PackFire } from '../models/jetpack';
import { buildSparkMesh, CLOCK, type Jets, type Spark, type Sparks, THROWN } from './flyingSparks';

/**
 * **The fire out of every jet pack there is, in one draw**: the ferris wheel
 * cars' own (`boosterFire.ts`), as small as a pack's nozzles, down the pack's own
 * down however whoever wears it leans.
 *
 * **What has left a nozzle is the world's** (Jim, 31 Dec 2026: *"jetpack smoke
 * isn't right, it rotates with the player after they fired it out"*): each puff
 * is written once, as it leaves, with where the nozzle was, which way it
 * pointed and how fast it was going, and nobody's turning moves it afterwards.
 *
 * Each pack is asked where it is as the picture is drawn, when everybody has
 * finished moving, so nobody has to be told of it after anybody. What that
 * throws is in the next picture.
 */

/** How much of a car's fire one pack has. */
const SHARE = 0.5;
/** The most packs with anything in the air at once: hers, a full parade's and the crowd's with room over. */
const MOST = 20;
/** A pack burning less than this is out. */
const OUT = 0.02;
/** How fast a pack that hardly burns throws it out, as a share of one flat out. */
const GENTLEST = 0.45;
/** A metre of it smaller than this on the screen, as a share of its height, it is drawn with less and less in it, down to `LEAST` of it. */
const THINS_UNDER = 0.03;
const LEAST = 0.4;
/** Faster than this, metres a second, it was put somewhere else and did not fly there. */
const FASTEST = 40;
/** Not looked at for longer than this, seconds, it starts afresh. */
const FORGOTTEN = 0.25;

const at = new Vector3();
const eye = new Vector3();
const from = new Vector3();
const speed = new Vector3();
const nozzle = new Matrix4();

/** A pack as it was last seen. */
interface Trail {
  readonly was: Matrix4;
  readonly going: Vector3;
  time: number;
  /** Which of the jets it has. */
  jet: number;
}

export class PackFires {
  /** What goes in the scene, always: the mesh in it is what is hidden while there is no fire. A hidden root is out of the park (`world/DrawnSpaces.ts`), and gets no shader before play. */
  readonly root = new Group();
  private readonly sparks: Sparks;
  private readonly jets: Jets;
  private readonly thrown: readonly Spark[];
  private readonly packs: Iterable<PackFire>;
  private readonly trails = new WeakMap<PackFire, Trail>();
  /** Whose each jet is, and when the last of what it threw is gone. */
  private readonly owners: (PackFire | null)[];
  private readonly until: Float64Array;
  private time = 0;

  constructor(packs: Iterable<PackFire>, most = MOST) {
    this.packs = packs;
    this.thrown = boosterSparks(JETPACK_MOUTHS, SHARE);
    for (const spark of this.thrown) spark.origin.z += JETPACK_MOUTHS.back;
    this.sparks = buildSparkMesh(this.thrown, 'pack-fires', { period: PERIOD, cover: COVER, jets: most });
    this.jets = this.sparks.jets!;
    this.owners = Array.from({ length: most }, () => null);
    this.until = new Float64Array(most).fill(-Infinity);
    this.jets.show(1);
    this.root.name = 'pack-fires';
    this.root.add(this.sparks.mesh);
    this.root.userData[CULLS_ITSELF] = 'jet pack fires: wherever the packs are';
    this.sparks.mesh.onBeforeRender = (_renderer, scene, camera) => this.gather(scene, camera);
  }

  /** The time, seconds; and drawn at all only while somebody's is alight, or what it threw is in the air. */
  update(seconds: number): void {
    this.time = seconds;
    this.sparks.setTime(seconds);
    let lit = false;
    for (const pack of this.packs) lit ||= pack.thrust > OUT;
    for (const until of this.until) lit ||= until > seconds;
    this.sparks.mesh.visible = lit;
  }

  /** For a picture of a moment, `seconds`: every pack as if it had burnt there, held still, all along. */
  hold(seconds: number): void {
    this.update(seconds);
    for (const pack of this.packs) {
      if (pack.thrust <= OUT) continue;
      pack.at.updateWorldMatrix(true, false);
      const trail = this.trailOf(pack);
      trail.was.copy(pack.at.matrixWorld);
      this.throwOut(pack, trail, PERIOD, pack.thrust);
    }
    this.showThoseInUse();
  }

  dispose(): void {
    this.sparks.dispose();
  }

  private gather(scene: Object3D, camera: Camera): void {
    eye.setFromMatrixPosition(camera.matrixWorld);
    for (const pack of this.packs) {
      const trail = this.trailOf(pack);
      const passed = this.time - trail.time;
      // The same moment drawn again, for a photograph.
      if (passed === 0) continue;
      this.follow(pack, trail, passed);
      if (passed > 0 && passed < FORGOTTEN && pack.thrust > OUT && seenIn(realScene(scene), pack.at)) {
        const metre = camera.projectionMatrix.elements[5]! / (2 * eye.distanceTo(at));
        this.throwOut(pack, trail, passed, pack.thrust * clamp(metre / THINS_UNDER, LEAST, 1));
      }
      trail.was.copy(pack.at.matrixWorld);
      trail.time = this.time;
    }
    this.showThoseInUse();
  }

  private trailOf(pack: PackFire): Trail {
    let trail = this.trails.get(pack);
    if (!trail) this.trails.set(pack, (trail = { was: pack.at.matrixWorld.clone(), going: new Vector3(), time: this.time, jet: -1 }));
    return trail;
  }

  /** How fast it is going, from where it was `passed` seconds ago; leaves where it is in `at`. */
  private follow(pack: PackFire, trail: Trail, passed: number): void {
    at.setFromMatrixPosition(pack.at.matrixWorld);
    speed.setFromMatrixPosition(trail.was).sub(at).multiplyScalar(-1 / passed);
    if (passed < 0 || passed >= FORGOTTEN || speed.length() > FASTEST) {
      trail.going.set(0, 0, 0);
      trail.was.copy(pack.at.matrixWorld);
    }
    // Eased, or a frame that comes late would throw it about.
    else trail.going.lerp(speed, Math.min(1, passed * 12));
  }

  /** Writes what left `pack` in the `passed` seconds up to now, from wherever it was as each did. */
  private throwOut(pack: PackFire, trail: Trail, passed: number, many: number): void {
    const jet = this.jetFor(pack, trail);
    if (jet < 0) return;
    const { thrown: sparks, time } = this;
    const { thrown } = this.jets;
    const was = trail.was.elements;
    const is = pack.at.matrixWorld.elements;
    const hard = lerp(GENTLEST, 1, many);
    let any = false;
    for (let i = 0; i < sparks.length; i += 1) {
      const spark = sparks[i]!;
      // No two packs flicker together.
      const ago = (time + spark.birth + jet * 0.37) % PERIOD;
      if (ago >= passed) continue;
      const o = (jet * sparks.length + i) * THROWN;
      any = true;
      if (spark.twinkle > many) {
        thrown[o + 7] = 0;
        continue;
      }
      const e = nozzle.elements;
      const back = ago / passed;
      for (let j = 0; j < 16; j += 1) e[j] = is[j]! + (was[j]! - is[j]!) * back;
      from.copy(spark.origin).applyMatrix4(nozzle);
      const { x, y, z } = spark.velocity;
      const { going } = trail;
      thrown[o] = from.x;
      thrown[o + 1] = from.y;
      thrown[o + 2] = from.z;
      thrown[o + 3] = (e[0]! * x + e[4]! * y + e[8]! * z) * hard + going.x;
      thrown[o + 4] = (e[1]! * x + e[5]! * y + e[9]! * z) * hard + going.y;
      thrown[o + 5] = (e[2]! * x + e[6]! * y + e[10]! * z) * hard + going.z;
      thrown[o + 6] = (((time - ago) % CLOCK) + CLOCK) % CLOCK;
      thrown[o + 7] = spark.life;
      thrown[o + 8] = Math.hypot(e[0]!, e[1]!, e[2]!);
    }
    this.until[jet] = time + PERIOD;
    if (any) this.jets.wrote(jet);
  }

  /** The jet `pack` has, or the first that nobody has anything in the air from; −1 if there is none. */
  private jetFor(pack: PackFire, trail: Trail): number {
    if (trail.jet >= 0 && this.owners[trail.jet] === pack) return trail.jet;
    const jet = this.until.findIndex((until) => until <= this.time);
    trail.jet = jet;
    if (jet < 0) return jet;
    this.owners[jet] = pack;
    const { thrown } = this.jets;
    const size = this.thrown.length * THROWN;
    for (let o = jet * size; o < (jet + 1) * size; o += THROWN) thrown[o + 7] = 0;
    this.jets.wrote(jet);
    return jet;
  }

  /** And lets go of those with nothing left in the air. One is always drawn: the warm-up's own go at it, before there is anybody. */
  private showThoseInUse(): void {
    let many = 1;
    for (let jet = 0; jet < this.owners.length; jet += 1) {
      if (this.until[jet]! <= this.time) this.owners[jet] = null;
      else many = jet + 1;
    }
    this.jets.show(many);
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
