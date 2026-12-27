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
import { bulbLight, SPOT_HALF_ANGLE, SPOT_SHADOW_SIZE, SPOTS, spotShadowTargets } from '../core/bulbLightShader';
import { CAMERA_YAW_DEGREES } from '../core/constants';
import type { Physics } from '../physics/Physics';
import { shadowOnly, type BulbLight } from './BulbLight';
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
 * Three small lamps on the grass at the edge of the plaza, with all its paving
 * between them and her statue: two light the side the camera sees, one the back.
 *
 * **Nothing but the statue pays for them.** They are no lights of three's, but
 * worked out in the fairy lights' shader (`core/bulbLightShader.ts`) for the
 * materials defined `STATUE_SPOTS`: the fountain's stone. Each lamp has a small
 * shadow map of what stands between it and the statue, drawn only at night,
 * with her near, and while there is somebody in its beam; the nearer the lamp,
 * the more of its light they take, so the bigger the shadow.
 */

/** Where they stand, degrees round from the camera's own bearing: the first two before the statue, the last behind it. */
const BEARINGS = [-52, 52, 180] as const;
/** How far either way one may be moved for whatever else stands there, degrees. */
const SHIFT = 34;
/** Metres out from the plaza's edge: the nearest, and the furthest. */
const OUT = [0.8, 2.6] as const;
/** Clear ground round one, and between it and any paving. */
const CLEAR = 0.6;

const STRENGTH = 1.7;
/** A shadow map holds what is from here to there before its lamp, metres: short of the statue, which shades itself by facing away. */
const FROM = 0.3;
const SHORT_OF_THE_STATUE = 3.4;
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

/** Where each stands, `null` where there is no room: on the grass by the plaza, off every path and clear of everything that has claimed its ground. */
function spots(claims: GroundClaims): ({ readonly x: number; readonly z: number } | null)[] {
  return BEARINGS.map((bearing) => {
    for (let out = OUT[0]; out <= OUT[1]; out += 0.3) {
      for (let shift = 0; shift <= SHIFT; shift += 2) {
        for (const side of shift === 0 ? [1] : [1, -1]) {
          const angle = ((CAMERA_YAW_DEGREES + bearing + side * shift) * Math.PI) / 180;
          const x = PLAZA.x + Math.sin(angle) * (PLAZA.radius + out);
          const z = PLAZA.z + Math.cos(angle) * (PLAZA.radius + out);
          if (isOnPath(x, z, CLEAR)) continue;
          const claim: Claim = { kind: 'footprint', shape: { shape: 'disc', x, z, radius: CLEAR } };
          if (claims.blockers('statueLights', [claim]).length === 0) return { x, z };
        }
      }
    }
    return null;
  });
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
    const places = spots(claims).filter((spot) => spot !== null);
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
