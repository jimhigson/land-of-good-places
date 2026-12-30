import { Color, CylinderGeometry, DoubleSide, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, ShaderMaterial, Sphere, Vector3, type BufferGeometry, type Group, type Object3D, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { notToon } from '../../../art/style/notToon';
import { BUILDING_SLAB } from '../../../core/constants';
import type { RideCamera } from '../../../core/RideCamera';
import { HALL_SPOTS, hallLight } from '../../../core/hallLightShader';
import { clamp, damp, smoothstep } from '../../../core/mathUtils';
import { CASTLE_WINDOWS, WINDOW_HEAD_Y, WINDOW_SILL_Y } from '../../coaster/castleWindows';
import { PLANET_RADIUS } from '../../geo/Geo';
import { CASTLE_INNER_X, CASTLE_INNER_Z, CASTLE_OUTER_X, CASTLE_WALL_HEIGHT } from '../cruiserWindow';
import { castleToWorld } from '../layout';
import type { Seen } from './Copies';
import type { CastlePass } from './pass';

/** One lamp under the roof, castle-local: where it hangs, and what it is turned to. */
export interface LampSpot {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly at: Vector3;
  /** Half its spread, radians. */
  readonly spread: number;
  readonly bright: number;
  /** For a knight's: how far along the way the train goes the knight stands. It is lit as whoever goes by comes to him. */
  readonly ahead?: number;
}

/** `castle_show.sculta`'s `lamp`: how far under the beam its barrel turns, how far before that its glass is, and how far down it looks. */
const LAMP = { drop: 0.2, glass: 0.205, down: (38 * Math.PI) / 180 } as const;

/** On a train the light runs this far before her, metres: nearer, and a knight is out at the side of an upright phone's picture before he is lit. */
const BEFORE_HER = 7.6;
/** It waits at the last knight until she is this near him, metres, there being no next. */
const PAST_THE_LAST = 6;
/** A knight is wholly lit within the first of these of that place, metres along the hall, and dark past the second: as it comes to him, and as it leaves him. They stand 3 m apart, so one hands on to the next. */
const COMES = [0.7, 2.2] as const;
const LEAVES = [1, 2.4] as const;
/** The most a knight's light changes in a second, if she is put somewhere else at once. */
const FADES = 5;

/** The most her view turns to a knight, radians, and the half-life of its turning, seconds. */
const TURNS_TO = (14 * Math.PI) / 180;
const TURNING = 0.3;
/** Half a knight's width with his arm up, metres, and what is left beside him in the picture, radians. */
const KNIGHT_HALF = 0.75;
const BESIDE_HIM = 0.06;
/** With her head turned this far by herself, radians, she is looking at something else, and is left to. */
const HER_OWN_LOOK = [0.12, 0.35] as const;

/** Which way a lamp's body faces: round to what it lights. */
export const lampYaw = ({ x, z, at }: LampSpot): number => Math.atan2(at.x - x, at.z - z);

/** How much of a knight's light is on with the light `at` metres along the hall: by where, and nothing else. */
export function knightLight(ahead: number, at: number): number {
  const [whole, none] = at < ahead ? COMES : LEAVES;
  return smoothstep(none, whole, Math.abs(ahead - at));
}

/**
 * **The spotlights in the castle's hall, and the dark between them**: the
 * drawn half of `core/hallLightShader.ts`.
 *
 * The suits and the displays are lit whenever the hall is drawn. **The knights
 * are lit one at a time** (Jim, 30 December 2026), each just before whoever is
 * going by reaches him, and dark again behind her as the next steps out of the
 * dark: by where she is along the hall and not by a clock ({@link knightLight}).
 */
export class SpotLights {
  /** How bright each lamp is now, 0 to 1. */
  readonly levels: Float32Array;
  readonly lamps: readonly LampSpot[];
  private turned = 0;
  private readonly beams: InstancedMesh;
  private readonly at: readonly Vector3[];
  private readonly way: readonly Vector3[];
  private readonly reach: readonly Sphere[];
  private readonly ends: readonly [number, number];

  constructor(into: Group, pass: CastlePass, lamps: readonly LampSpot[], trench: { readonly half: number; readonly low: number }) {
    if (lamps.length > HALL_SPOTS) throw new Error(`castleShow: ${lamps.length} lamps, and the shader has room for ${HALL_SPOTS}`);
    this.lamps = lamps;
    const knights = lamps.flatMap(({ ahead }) => (ahead === undefined ? [] : [ahead]));
    this.ends = [Math.min(...knights), Math.max(...knights)];
    this.levels = new Float32Array(lamps.map(({ ahead }) => (ahead === undefined ? 1 : 0)));
    const toRoot = new Matrix4().copy(into.matrixWorld).invert();
    const here = (x: number, y: number, z: number): Vector3 => castleToWorld(new Vector3(x, y, z), new Vector3()).applyMatrix4(toRoot);
    this.at = lamps.map((lamp) => {
      const yaw = lampYaw(lamp);
      const out = LAMP.glass * Math.cos(LAMP.down);
      return here(lamp.x + Math.sin(yaw) * out, lamp.y - LAMP.drop - LAMP.glass * Math.sin(LAMP.down), lamp.z + Math.cos(yaw) * out);
    });
    this.way = lamps.map(({ at }, i) => here(at.x, at.y, at.z).sub(this.at[i]!).normalize());
    this.reach = lamps.map(({ at }) => new Sphere(here(at.x, at.y, at.z), 3.4));

    this.beams = new InstancedMesh(beamGeometry(), beamMaterial(), lamps.length);
    this.beams.name = 'castle-show:beams';
    this.beams.geometry.setAttribute('bright', new InstancedBufferAttribute(new Float32Array(lamps.length), 1));
    this.beams.renderOrder = 2;
    const turn = new Quaternion();
    lamps.forEach(({ at, spread }, i) => {
      const long = here(at.x, at.y, at.z).distanceTo(this.at[i]!) + 1;
      // flat-ok: the beam's own long axis, turned onto the way its lamp points
      this.beams.setMatrixAt(i, new Matrix4().compose(this.at[i]!, turn.setFromUnitVectors(new Vector3(0, 1, 0), this.way[i]!), new Vector3(long * Math.tan(spread), long, long * Math.tan(spread))));
    });
    this.beams.computeBoundingSphere();
    into.add(this.beams);

    hallLight.to.copy(into.matrixWorld).invert();
    hallLight.size.set(CASTLE_OUTER_X - 0.03, CASTLE_INNER_Z + 0.1, CASTLE_OUTER_X - CASTLE_INNER_X, CASTLE_WALL_HEIGHT - BUILDING_SLAB + 0.05);
    const [low, high] = [pass.zAt(-CASTLE_INNER_X), pass.zAt(CASTLE_INNER_X)];
    hallLight.trench.set((low + high) / 2, (high - low) / (CASTLE_INNER_X * 2), trench.half + 0.3, 1 / (2 * PLANET_RADIUS));
    hallLight.low.set(trench.low - 0.06, WINDOW_SILL_Y + 0.35, (WINDOW_SILL_Y + WINDOW_HEAD_Y) / 2, Math.max(...CASTLE_WINDOWS.map(({ minZ, maxZ }) => (maxZ - minZ) / 2)) + 0.05);
    const doorway = (wall: 'east' | 'west'): number => {
      const hole = CASTLE_WINDOWS.find((each) => each.wall === wall);
      return hole ? (hole.minZ + hole.maxZ) / 2 : 0;
    };
    hallLight.doors.set(doorway('west'), doorway('east'), (WINDOW_HEAD_Y - WINDOW_SILL_Y) / 2 + 0.05, 0);
  }

  /** Where the light is, along the hall, for whoever is `ahead` along it. */
  private place({ ahead, train }: { readonly ahead: number; readonly train: boolean }): number {
    const [first, last] = this.ends;
    if (train) return Math.max(first, Math.min(ahead + BEFORE_HER, last), ahead + PAST_THE_LAST);
    return clamp(ahead, first, last);
  }

  /**
   * `by`: how far along the hall whoever goes through it is, the way the train goes, and whether by train; null
   * for nobody. Before the first knight, as the doors open for them, it is the first who is lit; and for somebody on foot past the last, the last.
   */
  update(dt: number, by: { readonly ahead: number; readonly train: boolean } | null): void {
    const at = by && this.place(by);
    this.lamps.forEach(({ ahead }, i) => {
      if (ahead === undefined) return;
      const want = at === null ? 0 : knightLight(ahead, at);
      const now = this.levels[i]!;
      this.levels[i] = now + clamp(want - now, -FADES * dt, FADES * dt);
    });
  }

  /**
   * How far to the right her view turns on the train, radians: only as far as has the lit knight whole in it, and
   * it stays there for the next if he is in it too; so not at all in a wide picture, and not while she is looking about by herself.
   */
  glance(dt: number, view: Pick<RideCamera, 'camera' | 'heading'> | null, seat: Object3D | null): number {
    let want = 0;
    let light = 0;
    if (view && seat) {
      seat.updateWorldMatrix(true, false);
      const half = Math.atan(Math.tan((view.camera.fov * Math.PI) / 360) * view.camera.aspect);
      this.lamps.forEach(({ ahead, at }, i) => {
        const level = this.levels[i]!;
        if (ahead === undefined || level === 0) return;
        seat.worldToLocal(castleToWorld(at, _knight));
        if (_knight.z <= 0) return;
        const right = Math.atan2(-_knight.x, _knight.z);
        const room = Math.max(0, half - Math.atan(KNIGHT_HALF / _knight.z) - BESIDE_HIM);
        want += level * clamp(this.turned, right - room, right + room);
        light += level;
      });
      want = clamp(want / Math.max(1, light), -TURNS_TO, TURNS_TO) * smoothstep(HER_OWN_LOOK[1], HER_OWN_LOOK[0], Math.abs(view.heading));
    }
    this.turned = damp(this.turned, want, TURNING, dt);
    if (Math.abs(this.turned) < 1e-4) this.turned = 0;
    return this.turned;
  }

  /** The hall is in the picture about to be drawn: `open`, how far its doors stand open, in the doorways' order. */
  shine(seen: Seen, open: (doorway: number) => number): void {
    const bright = this.beams.geometry.getAttribute('bright') as InstancedBufferAttribute;
    let lit = 0;
    this.lamps.forEach((lamp, i) => {
      const level = this.levels[i]!;
      bright.setX(i, level * (lamp.ahead === undefined ? 0.6 : 1));
      if (level <= 0.004 || !seen.sphere(this.reach[i]!)) return;
      const { x, y, z } = this.at[i]!;
      const way = this.way[i]!;
      hallLight.spot[lit]!.set(x, y, z, level * lamp.bright);
      hallLight.way[lit]!.set(way.x, way.y, way.z, Math.cos(lamp.spread));
      lit += 1;
    });
    bright.needsUpdate = true;
    let west = 0, east = 0;
    CASTLE_WINDOWS.forEach(({ wall }, i) => {
      const wide = smoothstep(0, 1, open(i));
      if (wall === 'west') west = Math.max(west, wide);
      else east = Math.max(east, wide);
    });
    hallLight.now.set(hallLight.now.x, west, east, lit);
  }
}

const _knight = new Vector3();

/** The hall's light, on while `park` is drawn with the hall in it and at no other time. */
export function hallLitIn(park: Scene, drawn: () => boolean): void {
  const before = park.onBeforeRender.bind(park);
  const after = park.onAfterRender.bind(park);
  park.onBeforeRender = (...picture): void => {
    before(...picture);
    hallLight.now.x = drawn() ? 1 : 0;
  };
  park.onAfterRender = (...picture): void => {
    after(...picture);
    hallLight.now.x = 0;
  };
}

/** The glass's half-width, metres. */
const GLASS = 0.1;

/** One lamp's light in the air, along +y from its glass, a metre long and a metre wide at its end, where each lamp's is stretched to its own size; and the glass itself, a bright round, `position.y` under 0. What is at the lamp is in metres, and not stretched. */
function beamGeometry(): BufferGeometry {
  const cone = new CylinderGeometry(1, GLASS, 1, 16, 1, true).translate(0, 0.5, 0);
  const glass = new CylinderGeometry(GLASS, GLASS, 0, 8, 1, false).translate(0, -0.002, 0);
  // Its two ends are one round: only the one towards the hall.
  const index = [...glass.getIndex()!.array];
  const { start, count } = glass.groups[1]!;
  glass.setIndex(index.slice(start, start + count));
  const both = mergeGeometries([cone, glass]);
  if (!both) throw new Error('castleShow: a beam and its glass do not join');
  return both;
}

function beamMaterial(): ShaderMaterial {
  return notToon('light', new ShaderMaterial({
    name: 'castle-show-beam',
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: { colour: { value: new Color(0xffeab8) } },
    vertexShader: /* glsl */ `
      attribute float bright;
      varying float along;
      varying float shown;
      varying vec3 facing;
      varying vec3 seen;
      void main() {
        along = position.y;
        shown = bright;
        vec3 from = position;
        if (along < 0.001) from = vec3(from.xz / length(instanceMatrix[0].xyz), 0.03 / length(instanceMatrix[1].xyz)).xzy;
        vec4 at = modelViewMatrix * instanceMatrix * vec4(from, 1.0);
        facing = mat3(modelViewMatrix) * mat3(instanceMatrix) * normal;
        seen = -at.xyz;
        gl_Position = bright > 0.004 ? projectionMatrix * at : vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 colour;
      varying float along;
      varying float shown;
      varying vec3 facing;
      varying vec3 seen;
      void main() {
        float across = abs(dot(normalize(facing), normalize(seen)));
        float fades = 1.0 - along;
        gl_FragColor = vec4(colour, shown * (along < 0.0 ? 1.0 : 0.34 * across * across * fades * fades));
        #include <colorspace_fragment>
      }`,
  }));
}
