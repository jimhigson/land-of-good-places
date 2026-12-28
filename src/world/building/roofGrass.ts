import { DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry } from 'three';
import { BEND_NORMAL, BEND_PARS, BEND_POSITION, bendUniforms, breeze, TUFT_LEAN } from '../../core/bladeBend';
import { NOT_IN_SHADOW_MAP } from '../../core/detail';
import { PALETTE } from '../../core/palette';
import { toonMaterial } from '../../art/style/materials';
import type { Collider, Physics } from '../../physics/Physics';
import { markNudgeable } from '../cullSquares';
import { playRustle } from '../leafSound';
import { BREEZE_WAY, windAt, type Wind } from '../wind';
import { GrassSprings } from './grassSprings';
import type { PlantedTuft } from './roofMeadow';
import type { WildPets } from './WildPets';

/**
 * **The long grass on the castle's roof, and what goes through it.**
 *
 * Each tuft is on a spring (`grassSprings.ts`), and leans away from whatever is
 * among its blades: whoever the physics engine says is in the grass (her, her
 * pets, the children, anything loose), and the wild pets, who have no bodies in
 * it. The springs are the CPU's, and only those that are moving; the bend and
 * the breeze are the shader's (`core/bladeBend.ts`).
 *
 * It never slows her or stops her. With the game paused no time passes here, so
 * it stands still; {@link RoofGrass.update} is only called while she is up there.
 */

/** A tuft leans this much, radians, for each metre a second of wind. */
const BLOWN = 0.07;
/** Nothing further than this over the floor is in the grass, metres. */
const LOOK_UP = 2.4;
/** How far a tuft's tip can go from where it stands upright, metres, for the culler. */
const TIP_GOES = 1.6;

/** A rustle beside her at a run is this loud, and one this far off, metres, is not heard: so a pet in the grass can be found by ear. */
const LOUD = 0.55;
const HEARD = 14;
/** As fast as anybody runs through it, metres a second. */
const RUN = 8;

const _at = /* @__PURE__ */ new Vector3();
const _wind: Wind = { x: 0, z: 0 };

export class RoofGrass extends InstancedMesh {
  readonly springs: GrassSprings;
  private readonly leans: InstancedBufferAttribute;
  /** Half the lawn's size and its middle, floor-local. */
  private readonly midX: number;
  private readonly midZ: number;
  private readonly halfX: number;
  private readonly halfZ: number;
  /** Where it lies along the breeze, metres: from, and how far. */
  private readonly alongFrom: number;
  private readonly alongFor: number;
  /** Seconds it has been grown for, pauses left out. */
  private time = 0;
  private herX = 0;
  private herZ = 0;
  private originX = 0;
  private originY = 0;
  private originZ = 0;

  constructor(deck: number, tufts: readonly PlantedTuft[], tuft: BufferGeometry) {
    super(tuft, grassMaterial(), tufts.length);
    this.name = `castle-roof-grass-${deck}`;
    this.castShadow = false;
    this.receiveShadow = true;
    this.userData[NOT_IN_SHADOW_MAP] = true;

    const place = new Matrix4();
    const turn = new Quaternion();
    const up = new Vector3(0, 1, 0); // flat-ok: the roof is a flat floor
    const at = new Vector3();
    const size = new Vector3();
    tufts.forEach((t, i) => this.setMatrixAt(i, place.compose(at.set(t.x, 0.02, t.z), turn.setFromAxisAngle(up, t.yaw), size.set(t.size, t.tall, t.size))));
    this.instanceMatrix.needsUpdate = true;

    tuft.computeBoundingBox();
    this.springs = new GrassSprings(tufts, tuft.boundingBox!.max.y);
    this.springs.onRustle = (x, z, speed) => {
      const near = 1 - Math.hypot(x - this.herX, z - this.herZ) / HEARD;
      if (near > 0) playRustle(LOUD * near * near * Math.min(1, 0.3 + (0.7 * speed) / RUN));
    };
    this.leans = new InstancedBufferAttribute(this.springs.lean, 2);
    this.leans.setUsage(DynamicDrawUsage);
    tuft.setAttribute(TUFT_LEAN, this.leans);
    // A bent tuft reaches further than an upright one, for whoever asks whether it is on the screen.
    markNudgeable(this, TIP_GOES);
    this.computeBoundingSphere();
    this.boundingSphere!.radius += TIP_GOES;

    const xs = tufts.map((t) => t.x);
    const zs = tufts.map((t) => t.z);
    const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    this.midX = (minX + maxX) / 2;
    this.midZ = (minZ + maxZ) / 2;
    this.halfX = (maxX - minX) / 2 + 1;
    this.halfZ = (maxZ - minZ) / 2 + 1;
    const along = tufts.map((t) => t.x * BREEZE_WAY.x + t.z * BREEZE_WAY.z);
    this.alongFrom = Math.min(...along);
    this.alongFor = Math.max(1, Math.max(...along) - this.alongFrom);
    breeze.way.value.set(BREEZE_WAY.x / this.alongFor, BREEZE_WAY.z / this.alongFor, -this.alongFrom / this.alongFor, 0);
  }

  /** A frame of it, while she is on the roof, at `her`, world metres. */
  update(dt: number, physics: Physics, wild: WildPets, her: Readonly<Vector3>): void {
    if (dt <= 0) return;
    this.time += dt;
    this.blow();

    this.updateWorldMatrix(true, false);
    _at.setFromMatrixPosition(this.matrixWorld);
    this.originX = _at.x;
    this.originY = _at.y;
    this.originZ = _at.z;
    this.herX = her.x - _at.x;
    this.herZ = her.z - _at.z;
    physics.moversIn(_at.x + this.midX, _at.y + LOOK_UP / 2 + 0.05, _at.z + this.midZ, this.halfX, LOOK_UP / 2, this.halfZ, this.inTheGrass);
    wild.eachOut(this.wildInTheGrass);
    this.springs.update(dt);

    const { changedFrom, changedTo } = this.springs;
    if (changedTo < changedFrom) return;
    this.leans.clearUpdateRanges();
    this.leans.addUpdateRange(changedFrom * 2, (changedTo - changedFrom + 1) * 2);
    this.leans.needsUpdate = true;
  }

  /** The wind at the end of the lawn it comes to first, in the middle, and at the far end; between them the shader works it out. */
  private blow(): void {
    breeze.way.value.w = this.time;
    this.blowAt(0, breeze.upwind.value);
    this.blowAt(0.5, breeze.middle.value);
    this.blowAt(1, breeze.downwind.value);
  }

  private blowAt(share: number, into: { set(x: number, y: number): unknown }): void {
    const along = this.alongFrom + this.alongFor * share;
    windAt(along * BREEZE_WAY.x, along * BREEZE_WAY.z, this.time, _wind);
    into.set(_wind.x * BLOWN, _wind.z * BLOWN);
  }

  private readonly inTheGrass = (collider: Collider): void => {
    collider.translation(_at);
    // Anything that is neither a ball nor a capsule has none to give.
    const radius = collider.radius() || 0.4;
    // A capsule's middle is half its straight part and a cap over its feet; a ball's, its radius.
    const half = (collider.halfHeight() || 0) + radius;
    const y = _at.y - this.originY;
    this.springs.body(collider, _at.x - this.originX, _at.z - this.originZ, y - half, y + half, radius);
  };

  private readonly wildInTheGrass = (who: object, x: number, z: number, feet: number, height: number, radius: number): void => {
    this.springs.body(who, x, z, feet, feet + height, radius);
  };
}

/** Deep green at the root and pale at the tip, some tufts yellower than others. */
function grassMaterial(): ReturnType<typeof toonMaterial> {
  const material = toonMaterial(PALETTE.grassLight, { side: DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, bendUniforms());
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${BEND_PARS}\nvarying vec2 vBlade;\nvoid main() {`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${BEND_NORMAL}\nvBlade = vec2(bladeRoot.z, fract(dot(instanceMatrix[3].xz, vec2(0.37, 0.61))));`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${BEND_POSITION}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'varying vec2 vBlade;\nvoid main() {')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(0.42, 0.62, 0.42), mix(vec3(0.98, 1.0, 0.9), vec3(1.1, 1.04, 0.8), vBlade.y), smoothstep(0.0, 0.85, vBlade.x));')
      // Lit the same from both sides: a blade seen from behind is not a shadow.
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
  };
  material.customProgramCacheKey = () => 'roof grass';
  return material;
}
