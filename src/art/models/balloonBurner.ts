import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  LatheGeometry,
  Mesh,
  Quaternion,
  ShaderMaterial,
  TorusGeometry,
  TubeGeometry,
  UniformsLib,
  UniformsUtils,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE } from '../style/bridge';
import { ART } from '../style/artPalette';
import { decal, solid, toonMaterial } from '../style/materials';
import { notToon } from '../style/notToon';

/**
 * **The hot air balloon's burner** — Jim, 26 Dec 2026: *"The hot air balloon
 * really should have a burner that is making the hot air"*.
 *
 * What a real one has: a pole up from each corner of the basket, bending in
 * over her head to a square frame; two cans side by side on it, each wound in
 * copper pipe and open at the top; a gas bottle in each back corner with a hose
 * up its pole; and the lines that hold the envelope, from the poles' shoulders
 * to its throat. The poles go straight up before they bend, so none of them is
 * near her eye (`world/balloon/eye.ts`), and nothing crosses the front, where
 * she jumps out.
 *
 * All of it but the flame is one mesh in one material, its colours in its
 * corners. The flame is a second, shaped as it burns by its own shader: blue at
 * the root, then yellow, then orange, up into the throat; and between blasts a
 * little blue pilot flame.
 */

/** How far out and up each pole goes before it bends in, metres. */
const SHOULDER = 2.5;
/** The frame the cans stand on: half its width, and how high it is. */
const FRAME_HALF = 0.42;
const FRAME_Y = 3.12;
const POLE = 0.045;
/** The cans: how far each is from the middle, how wide, how tall. */
const CAN_OUT = 0.25;
const CAN_RADIUS = 0.19;
const CAN_HEIGHT = 0.48;
/** The mouths of the cans, where the flames start, metres above the basket's bottom. */
export const BURNER_MOUTH_Y = FRAME_Y + CAN_HEIGHT;
/** How far up a full blast reaches from there, metres: well inside the envelope. */
const FLAME_LONG = 3.1;
const FLAME_WIDE = 0.36;
/** The pilot flame, as shares of a full one. */
const PILOT_LONG = 0.09;
const PILOT_WIDE = 0.3;
/** The gas bottles, in the basket's back corners. */
const BOTTLE_RADIUS = 0.19;
const BOTTLE_HEIGHT = 0.8;

export interface BurnerFit {
  /** Half the way between the poles' feet, their height, and the floor the bottles stand on. */
  readonly postOut: number;
  readonly rimTop: number;
  readonly floorTop: number;
  /** Where the lines go: the envelope's throat. */
  readonly throatY: number;
  readonly throatRadius: number;
}

export interface BalloonBurnerHandle {
  readonly root: Group;
  /** All that is solid of it. */
  readonly rig: Mesh;
  /** `heat`: how hard it burns, 0 to 1. */
  burn(heat: number, elapsed: number): void;
}

const CORNERS = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

/** `geometry` in one colour, unindexed, with nothing on it but what the one material reads. */
function painted(geometry: BufferGeometry, colour: number): BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  if (flat !== geometry) geometry.dispose();
  flat.deleteAttribute('uv');
  const count = flat.getAttribute('position').count;
  const tint = new Color(colour);
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) tint.toArray(data, i * 3);
  flat.setAttribute('color', new BufferAttribute(data, 3));
  return flat;
}

function bar(a: Vector3, b: Vector3, radius: number): BufferGeometry {
  const geometry = new CylinderGeometry(radius, radius, a.distanceTo(b), 6, 1);
  // flat-ok: model-local, a cylinder's own axis turned onto the bar
  geometry.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3().subVectors(b, a).normalize()));
  const middle = new Vector3().addVectors(a, b).multiplyScalar(0.5);
  return geometry.translate(middle.x, middle.y, middle.z);
}

const pipe = (points: readonly Vector3[], radius: number, pieces: number, sides: number): BufferGeometry =>
  new TubeGeometry(new CatmullRomCurve3([...points]), pieces, radius, sides);

function rigGeometry(fit: BurnerFit): BufferGeometry {
  const steel = ART.castleSteel;
  const parts: BufferGeometry[] = [];
  const out = fit.postOut;
  const poleAt = (sx: number, sz: number): Vector3[] => [
    new Vector3(sx * out, fit.rimTop - 0.06, sz * out),
    new Vector3(sx * out, (fit.rimTop + SHOULDER) / 2, sz * out),
    new Vector3(sx * out * 0.97, SHOULDER, sz * out * 0.97),
    new Vector3(sx * out * 0.72, FRAME_Y - 0.08, sz * out * 0.72),
    new Vector3(sx * FRAME_HALF, FRAME_Y, sz * FRAME_HALF),
  ];
  for (const [sx, sz] of CORNERS) {
    parts.push(painted(pipe(poleAt(sx, sz), POLE, 8, 6), PALETTE.woodLight));
    const from = new Vector3(sx * out * 0.97, SHOULDER, sz * out * 0.97);
    const throat = new Vector3(sx, 0, sz).normalize().multiplyScalar(fit.throatRadius * 0.95).setY(fit.throatY + 0.05);
    parts.push(painted(bar(from, throat, 0.028), PALETTE.signBoard));
  }
  // The square frame, and the bar across it that the two cans stand on.
  for (const s of [1, -1] as const) {
    parts.push(painted(bar(new Vector3(-FRAME_HALF, FRAME_Y, s * FRAME_HALF), new Vector3(FRAME_HALF, FRAME_Y, s * FRAME_HALF), POLE), steel));
    parts.push(painted(bar(new Vector3(s * FRAME_HALF, FRAME_Y, -FRAME_HALF), new Vector3(s * FRAME_HALF, FRAME_Y, FRAME_HALF), POLE), steel));
  }
  parts.push(painted(bar(new Vector3(-FRAME_HALF, FRAME_Y, 0), new Vector3(FRAME_HALF, FRAME_Y, 0), POLE * 1.2), steel));
  for (const s of [1, -1] as const) {
    // Narrow at the foot, wide at the mouth, and hollow: she looks up into it, and so does the ground.
    const can = new LatheGeometry(
      [
        new Vector2(0.001, 0),
        new Vector2(CAN_RADIUS * 0.72, 0.02),
        new Vector2(CAN_RADIUS, CAN_HEIGHT * 0.3),
        new Vector2(CAN_RADIUS * 1.02, CAN_HEIGHT * 0.86),
        new Vector2(CAN_RADIUS * 1.22, CAN_HEIGHT),
        new Vector2(CAN_RADIUS * 0.86, CAN_HEIGHT * 0.96),
        new Vector2(0.001, CAN_HEIGHT * 0.6),
      ],
      12,
    );
    parts.push(painted(can.translate(s * CAN_OUT, FRAME_Y, 0), steel));
    for (const up of [0.4, 0.58, 0.76]) {
      const coil = new TorusGeometry(CAN_RADIUS * 1.08, 0.034, 5, 12);
      // flat-ok: model-local, a ring laid round the can
      coil.rotateX(Math.PI / 2);
      parts.push(painted(coil.translate(s * CAN_OUT, FRAME_Y + CAN_HEIGHT * up, 0), PALETTE.slideChuteDeep));
    }
    // Its bottle, in the back corner on its side, and the hose up the pole.
    const at = out - BOTTLE_RADIUS - 0.08;
    const bottle = new LatheGeometry(
      [
        new Vector2(0.001, 0),
        new Vector2(BOTTLE_RADIUS, 0.03),
        new Vector2(BOTTLE_RADIUS, BOTTLE_HEIGHT * 0.78),
        new Vector2(BOTTLE_RADIUS * 0.55, BOTTLE_HEIGHT * 0.95),
        new Vector2(BOTTLE_RADIUS * 0.3, BOTTLE_HEIGHT),
        new Vector2(0.001, BOTTLE_HEIGHT * 1.02),
      ],
      10,
    );
    parts.push(painted(bottle.translate(s * at, fit.floorTop, -at), PALETTE.flowerRed));
    parts.push(painted(new CylinderGeometry(BOTTLE_RADIUS * 1.03, BOTTLE_RADIUS * 1.03, 0.09, 10, 1, true).translate(s * at, fit.floorTop + 0.36, -at), PALETTE.buildingWall));
    const top = fit.floorTop + BOTTLE_HEIGHT;
    const inside = out - 0.09;
    parts.push(
      painted(
        pipe(
          [
            new Vector3(s * at, top - 0.02, -at),
            new Vector3(s * (at + 0.03), top + 0.16, -(at + 0.03)),
            new Vector3(s * inside, (fit.rimTop + SHOULDER) / 2, -inside),
            new Vector3(s * inside * 0.97, SHOULDER - 0.02, -inside * 0.97),
            new Vector3(s * inside * 0.7, FRAME_Y - 0.16, -inside * 0.7),
            new Vector3(s * CAN_OUT, FRAME_Y + 0.02, -0.05),
          ],
          0.026,
          11,
          5,
        ),
        ART.castleIron,
      ),
    );
  }
  const geometry = mergeGeometries(parts);
  if (!geometry) throw new Error('balloonBurner: parts that will not merge');
  for (const part of parts) part.dispose();
  return geometry;
}

/** Both flames: each a wide one with a narrower, hotter one in it, a metre tall and a metre wide until the shader shapes them. */
function flameGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const profile = [0.42, 0.8, 1, 0.98, 0.84, 0.62, 0.36, 0.001];
  for (const side of [1, -1] as const) {
    for (const core of [0, 1] as const) {
      const part = new LatheGeometry(profile.map((r, i) => new Vector2(r * (core ? 0.55 : 1), i / (profile.length - 1))), 10);
      const count = part.getAttribute('position').count;
      const which = new Float32Array(count * 2);
      for (let i = 0; i < count; i += 1) which.set([side, core], i * 2);
      part.setAttribute('which', new BufferAttribute(which, 2));
      part.deleteAttribute('uv');
      parts.push(part);
    }
  }
  const geometry = mergeGeometries(parts);
  if (!geometry) throw new Error('balloonBurner: flames that will not merge');
  // Where the shader can take them, for the culler: it never sees the shaping.
  geometry.computeBoundingSphere();
  geometry.boundingSphere!.center.set(0, FLAME_LONG / 2, 0);
  geometry.boundingSphere!.radius = FLAME_LONG * 0.75;
  return geometry;
}

function flameMaterial(): ShaderMaterial {
  return notToon('light', new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    fog: true,
    uniforms: UniformsUtils.merge([UniformsLib.fog, { heat: { value: 0 }, clock: { value: 0 } }]),
    vertexShader: /* glsl */ `
      attribute vec2 which;
      uniform float heat, clock;
      varying float up, core, facing;
      #include <fog_pars_vertex>
      void main() {
        up = position.y;
        core = which.y;
        float t = clock + which.x * 3.7;
        float flicker = 1.0 + 0.12 * sin(t * 31.0) + 0.08 * sin(t * 17.3 + 1.0);
        float tall = mix(${PILOT_LONG}, 1.0, heat) * ${FLAME_LONG.toFixed(2)} * mix(1.0, flicker, 0.3 + 0.7 * heat) * mix(1.0, 0.72, core);
        float wide = mix(${PILOT_WIDE}, 1.0, sqrt(heat)) * ${FLAME_WIDE.toFixed(2)};
        // Tongues that run up it, nothing at the root and most at the tip.
        float lick = 1.0 + 0.22 * up * sin(up * 11.0 - t * 23.0 + atan(position.z, position.x) * 2.0);
        vec3 p = vec3(position.x * wide * lick, up * tall, position.z * wide * lick);
        p.x += which.x * ${CAN_OUT.toFixed(2)} * (1.0 - 0.75 * up * heat) + up * up * 0.14 * heat * sin(t * 9.0);
        p.z += up * up * 0.14 * heat * sin(t * 7.0 + 2.0);
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        facing = abs(dot(normalize(normalMatrix * normal), normalize(mvPosition.xyz)));
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float heat;
      varying float up, core, facing;
      #include <fog_pars_fragment>
      void main() {
        vec3 blue = vec3(0.10, 0.34, 1.0), gold = vec3(1.0, 0.50, 0.03), orange = vec3(1.0, 0.16, 0.01), pale = vec3(1.0, 0.78, 0.16);
        float h = mix(0.0, up, smoothstep(0.0, 0.3, heat));
        vec3 colour = mix(blue, mix(gold, pale, core), smoothstep(0.05, 0.24, h));
        colour = mix(colour, mix(orange, gold, core), smoothstep(0.42, 0.92, h));
        // Soft at the edges and gone at the tip.
        float cover = mix(0.5, 0.95, core) * smoothstep(0.0, 0.55, facing + 0.12) * (1.0 - smoothstep(0.72, 1.0, up));
        gl_FragColor = vec4(colour, cover);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  }));
}

export function createBalloonBurner(fit: BurnerFit): BalloonBurnerHandle {
  const root = new Group();
  root.name = 'hotAirBalloon:burner';
  const rig = solid(new Mesh(rigGeometry(fit), toonMaterial(0xffffff, { vertexColors: true })));
  rig.name = 'hotAirBalloon:burnerRig';
  root.add(rig);
  const material = flameMaterial();
  const flame = decal(new Mesh(flameGeometry(), material));
  flame.name = 'hotAirBalloon:flame';
  flame.position.y = BURNER_MOUTH_Y - 0.12;
  flame.renderOrder = 1;
  root.add(flame);
  return {
    root,
    rig,
    burn(heat, elapsed) {
      material.uniforms['heat']!.value = heat;
      material.uniforms['clock']!.value = elapsed % 1000;
    },
  };
}
