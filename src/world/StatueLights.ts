import {
  Color,
  CylinderGeometry,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshToonMaterial,
  Quaternion,
  ShaderMaterial,
  Vector3,
  type SpotLight,
} from 'three';
import { createStatueLights } from '../art/models/statueLight';
import { notToon } from '../art/style/notToon';
import type { Claim, GroundClaims } from '../boot/groundClaims';
import { clamp01, smoothstep } from '../core/mathUtils';
import { bulbLight, SPOT_HALF_ANGLE, SPOT_SHADOW_SIZE, SPOTS, spotShadowTargets } from '../core/bulbLightShader';
import { CAMERA_YAW_DEGREES } from '../core/constants';
import type { Physics } from '../physics/Physics';
import { shadowOnly, type BulbLight, type Spill } from './BulbLight';
import { BulbGlow } from './bulbGlow';
import type { Fountain } from './Fountain';
import { isOnPath } from './pathGraph';
import { PLAZA } from './paths';
import { STATUE_LIGHT } from './statueLightSize';
import { placeOnSphere, terrainHeight } from './terrain';

/**
 * **The spotlights round the statue** (Jim, 26 Dec 2026: *"Around the central
 * statue there should be a spotlight aimed at it to illuminate it, [and]
 * walking in front of this spotlight should cast shadows on the statue"*).
 *
 * Two small lamps on the grass at the edge of the plaza, with all its paving
 * between them and her statue, both on the side the camera sees and
 * {@link APART} degrees from each other round it (Jim, 28 Dec 2026).
 *
 * **Nothing but the statue pays for them.** They are no lights of three's, but
 * worked out in the fairy lights' shader (`core/bulbLightShader.ts`) for the
 * materials defined `STATUE_SPOTS`: the fountain's stone. Each lamp has a small
 * shadow map of what stands between it and the statue, drawn only at night,
 * with her near, and while there is somebody in its beam; the nearer the lamp,
 * the more of its light they take, so the bigger the shadow.
 *
 * **What spills from them on the ground, on whoever is in it and on the fountain's
 * wall** (Jim, the same day: *"the player should be illuminated"*) is a part of the
 * fairy lights' picture ({@link StatueLights.spills}), which everything lit reads
 * already, and its shadows are of the fairy lights' three: nothing is worked out
 * for it anywhere that was not before.
 */

/** Degrees between them, seen from the statue: half of it either side of the camera's own bearing. */
export const APART = 120;
const BEARINGS = [-APART / 2, APART / 2] as const;
/** How far both may be turned together for whatever else stands there, and one alone if that is not enough, degrees. */
const TURN = 16;
const SHIFT = 34;
/** Metres out from the plaza's edge: the nearest, and the furthest. */
const OUT = [0.8, 2.6] as const;
/** Clear ground round one, and between it and any paving. */
const CLEAR = 0.6;

const STRENGTH = 1.7;
/** A shadow map holds what is from here to there before its lamp, metres: short of the statue, which shades itself by facing away. */
const FROM = 0.3;
const SHORT_OF_THE_STATUE = 3.4;

/** The spill: its bright core's edge and where it is whole, and its skirt's, radians from the middle of the beam as seen from above. */
const CORE = [0.44, 0.16] as const;
const SKIRT = [1.05, 0.3] as const;
/** How much of it is the skirt's. */
const SKIRTS = 0.4;
/** Metres from the lamp it is half gone, and where it ends. */
const HALF_GONE = 4;
const SPILL_ENDS = [9, 6] as const;
/** Metres from the lamp the shadows in it go: past the fountain's wall, and not to the statue. */
const SPILL_SHADES = 7.4;
/** Metres before a lamp that {@link StatueLights.beforeIt} is. */
const BEFORE = 2.4;
/** Metres from the fountain's middle within which there is none, and where it is whole: inside the wall it lights. */
const IN_THE_FOUNTAIN = [2.7, 3.3] as const;
/** Her distance from the statue within which there are shadows. */
const SEEN_WITHIN = 42;
/** A child's or a big pet's half-width, metres. */
const BODY = 0.9;

interface Lamp {
  readonly at: Vector3;
  readonly way: Vector3;
  readonly light: SpotLight;
  /** How far before it the map ends. */
  readonly reach: number;
  cast: boolean;
}

/** Turns to try, the least first. */
const turns = (most: number): number[] => Array.from({ length: most + 1 }, (_, i) => (i % 2 ? (i + 1) / 2 : -i / 2) * 2);

/**
 * Where each stands: on the grass by the plaza, off every path and clear of everything that has claimed its ground.
 * Both at their own bearings, or both turned as little as will do, so that they stay {@link APART}; one of them alone
 * is moved only if there is no such place, and is left out if there is none at all.
 */
function spots(claims: GroundClaims): { readonly x: number; readonly z: number }[] {
  const free = (bearing: number): { x: number; z: number } | null => {
    const angle = ((CAMERA_YAW_DEGREES + bearing) * Math.PI) / 180;
    for (let out = OUT[0]; out <= OUT[1]; out += 0.3) {
      const x = PLAZA.x + Math.sin(angle) * (PLAZA.radius + out);
      const z = PLAZA.z + Math.cos(angle) * (PLAZA.radius + out);
      if (isOnPath(x, z, CLEAR)) continue;
      const claim: Claim = { kind: 'footprint', shape: { shape: 'disc', x, z, radius: CLEAR } };
      if (claims.blockers('statueLights', [claim]).length === 0) return { x, z };
    }
    return null;
  };
  for (const turn of turns(TURN)) {
    const both = BEARINGS.map((bearing) => free(bearing + turn));
    if (both.every((spot) => spot !== null)) return both;
  }
  return BEARINGS.flatMap((bearing) => {
    for (const turn of turns(SHIFT)) {
      const spot = free(bearing + turn);
      if (spot) return [spot];
    }
    return [];
  });
}

/** How much of a lamp's light falls on the ground there, 0 to 1. */
function falls({ at, way }: Pick<Lamp, 'at' | 'way'>, middle: Vector3, x: number, z: number): number {
  const dx = x - at.x, dz = z - at.z;
  const far = Math.hypot(dx, dz);
  const along = (dx * way.x + dz * way.z) / Math.hypot(way.x, way.z);
  if (along <= 0) return 0;
  const off = Math.acos(clamp01(along / far));
  const wide = (1 - SKIRTS) * smoothstep(CORE[0], CORE[1], off) + SKIRTS * smoothstep(SKIRT[0], SKIRT[1], off);
  return (wide / (1 + (far / HALF_GONE) ** 2)) * smoothstep(SPILL_ENDS[0], SPILL_ENDS[1], far) * smoothstep(IN_THE_FOUNTAIN[0], IN_THE_FOUNTAIN[1], Math.hypot(x - middle.x, z - middle.z));
}

export class StatueLights {
  readonly group = new Group();
  /** Where each stands. */
  readonly feet: readonly Vector3[];
  private readonly lamps: readonly Lamp[];
  private readonly centre: Vector3;
  private readonly flare: BulbGlow;
  private readonly beams: InstancedMesh;
  private readonly beamMaterial: ShaderMaterial;

  constructor(physics: Physics, fountain: Fountain, claims: GroundClaims) {
    this.group.name = 'statue-lights';
    this.centre = fountain.centre;
    const places = spots(claims);
    claims.commit('statueLights', { claims: places.map(({ x, z }) => ({ kind: 'footprint', shape: { shape: 'disc', x, z, radius: STATUE_LIGHT.radius } })) });
    const bodies = createStatueLights(places.length);
    const lenses = new Float32Array(places.length * 16);
    const matrix = new Matrix4();
    const turn = new Quaternion();
    const beamMatrices: Matrix4[] = [];
    this.lamps = places.map(({ x, z }, i) => {
      const body = bodies[i]!;
      body.name = `statue-light-${i}`;
      placeOnSphere({ x, y: terrainHeight(x, z), z }, Math.atan2(PLAZA.x - x, PLAZA.z - z), body.position, body.quaternion);
      this.group.add(body);
      body.updateMatrixWorld(true);
      physics.solid(body, 'hull', 'statue light');
      const { pivot, lens, tilt } = STATUE_LIGHT;
      const way = new Vector3(0, Math.sin(tilt), Math.cos(tilt)).applyQuaternion(body.quaternion);
      const at = new Vector3(0, pivot, 0).applyQuaternion(body.quaternion).add(body.position).addScaledVector(way, lens);
      matrix.makeTranslation(at).toArray(lenses, i * 16);
      // flat-ok: the beam's own long axis, in the shape `beamGeometry` draws, turned onto the way the lamp points
      beamMatrices.push(new Matrix4().compose(at, turn.setFromUnitVectors(new Vector3(0, 1, 0), way), new Vector3(1, 1, 1)));
      const reach = Math.hypot(x - PLAZA.x, z - PLAZA.z) - SHORT_OF_THE_STATUE;
      const light = shadowOnly(`statue-shadow-${i}`, spotShadowTargets[i]!, SPOT_SHADOW_SIZE, reach, SPOT_HALF_ANGLE);
      light.shadow.camera.near = FROM;
      light.position.copy(at);
      light.target.position.copy(at).add(way);
      light.updateMatrixWorld();
      light.target.updateMatrixWorld();
      light.shadow.updateMatrices(light);
      bulbLight.spot[i]!.set(at.x, at.y, at.z, 0);
      bulbLight.spotWay[i]!.set(way.x, way.y, way.z, 0);
      bulbLight.spotMatrix[i]!.copy(light.shadow.matrix);
      return { at, way, light, reach, cast: false };
    });
    this.feet = bodies.map((body) => body.position);

    // The fountain's stone and the statue's: what these shine on.
    fountain.group.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        if (material instanceof MeshToonMaterial && !material.transparent) material.defines = { ...material.defines, STATUE_SPOTS: SPOTS };
      }
    });

    this.flare = new BulbGlow('statue-light-flare', { instanceMatrix: new InstancedBufferAttribute(lenses, 16), instanceColor: null, count: places.length }, { reach: 1.7, middle: 0.4, front: 0.3 }, 0xffe6b0);
    this.beamMaterial = beamMaterial();
    this.beams = new InstancedMesh(beamGeometry(), this.beamMaterial, Math.max(1, places.length));
    this.beams.name = 'statue-light-beams';
    this.beams.count = places.length;
    beamMatrices.forEach((each, i) => this.beams.setMatrixAt(i, each));
    this.beams.castShadow = this.beams.receiveShadow = false;
    this.beams.renderOrder = 2;
    this.group.add(this.flare.mesh, this.beams);
  }

  /** What each throws on the ground and on whoever is by it, for {@link BulbLight}'s picture. */
  get spills(): Spill[] {
    return this.lamps.map((lamp) => ({ at: lamp.at, way: lamp.way, falls: (x, z) => falls(lamp, this.centre, x, z), reach: SPILL_ENDS[0], shades: SPILL_SHADES }));
  }

  /** In a lamp's light, and the bearing that turns her half to it and half to the camera; `null` if there is no lamp. For `/statue`. */
  beforeIt(): { readonly x: number; readonly z: number; readonly facing: number } | null {
    const lamp = this.lamps[0];
    if (!lamp) return null;
    const flat = Math.hypot(lamp.way.x, lamp.way.z);
    return { x: lamp.at.x + (lamp.way.x / flat) * BEFORE, z: lamp.at.z + (lamp.way.z / flat) * BEFORE, facing: ((CAMERA_YAW_DEGREES + BEARINGS[0] / 2) * Math.PI) / 180 };
  }

  /** `night`: the park's lights' own factor. `others`: the feet of everybody on foot but her. After `bulbLight.update`. */
  update(night: number, her: Readonly<Vector3>, others: () => Iterable<Readonly<Vector3>>, shadows: BulbLight): void {
    this.flare.update(night);
    this.beams.visible = night > 0.004;
    this.beamMaterial.uniforms['night']!.value = night;
    const near = night > 0 && her.distanceTo(this.centre) < SEEN_WITHIN;
    for (let i = 0; i < this.lamps.length; i += 1) {
      const lamp = this.lamps[i]!;
      const was = lamp.cast;
      lamp.cast = near && (inBeam(lamp, her) || anyInBeam(lamp, others()));
      bulbLight.spot[i]!.w = STRENGTH * night;
      bulbLight.spotWay[i]!.w = lamp.cast ? 1 : 0;
      if (lamp.cast) shadows.alsoCast(lamp.light, !was);
    }
  }

  dispose(): void {
    this.flare.dispose();
    this.beams.geometry.dispose();
    this.beamMaterial.dispose();
    for (const { light } of this.lamps) light.dispose();
  }
}

function anyInBeam(lamp: Lamp, feet: Iterable<Readonly<Vector3>>): boolean {
  for (const at of feet) if (inBeam(lamp, at)) return true;
  return false;
}

/** Is somebody with their feet here in the lamp's light, before the statue? From above: whoever is, is tall enough. */
function inBeam({ at, way, reach }: Lamp, feet: Readonly<Vector3>): boolean {
  const flat = Math.hypot(way.x, way.z);
  const x = feet.x - at.x;
  const z = feet.z - at.z;
  const along = (x * way.x + z * way.z) / flat;
  // flat-ok: only tells the plaza from another floor, 4 m off; the planet falls a few centimetres over these ten metres in its middle
  if (along < -BODY || along > reach + BODY || Math.abs(feet.y - at.y) > 4) return false;
  return Math.abs(x * way.z - z * way.x) / flat < BODY + Math.max(0, along) * 0.5;
}

const BEAM_LENGTH = 8.5;

/** Open at both ends, along +y from its lamp. */
function beamGeometry(): CylinderGeometry {
  const wide = 0.2 + BEAM_LENGTH * Math.tan(SPOT_HALF_ANGLE - 0.05);
  const cone = new CylinderGeometry(wide, 0.2, BEAM_LENGTH, 28, 1, true);
  cone.translate(0, BEAM_LENGTH / 2, 0);
  return cone;
}

/** Light in the air: thickest seen across its middle and near its lamp, nothing at its edge and its end. */
function beamMaterial(): ShaderMaterial {
  return notToon('light', new ShaderMaterial({
    name: 'statue-light-beam',
    transparent: true,
    depthWrite: false,
    uniforms: { night: { value: 0 }, colour: { value: new Color(0xffeab8) } },
    vertexShader: /* glsl */ `
      varying float along;
      varying vec3 facing;
      varying vec3 seen;
      void main() {
        along = position.y / ${BEAM_LENGTH.toFixed(1)};
        vec4 at = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        facing = mat3(modelViewMatrix) * mat3(instanceMatrix) * normal;
        seen = -at.xyz;
        gl_Position = projectionMatrix * at;
      }`,
    fragmentShader: /* glsl */ `
      uniform float night;
      uniform vec3 colour;
      varying float along;
      varying vec3 facing;
      varying vec3 seen;
      void main() {
        float across = abs(dot(normalize(facing), normalize(seen)));
        float fades = 1.0 - along;
        gl_FragColor = vec4(colour, night * 0.3 * across * across * fades * fades);
        #include <colorspace_fragment>
      }`,
  }));
}
