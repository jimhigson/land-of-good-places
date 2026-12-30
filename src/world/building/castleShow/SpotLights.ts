import { Color, CylinderGeometry, DoubleSide, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, ShaderMaterial, Sphere, Vector3, type BufferGeometry, type Group, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { notToon } from '../../../art/style/notToon';
import { BUILDING_SLAB } from '../../../core/constants';
import { HALL_SPOTS, hallLight } from '../../../core/hallLightShader';
import { clamp, smoothstep } from '../../../core/mathUtils';
import { CASTLE_WINDOWS, WINDOW_HEAD_Y, WINDOW_SILL_Y } from '../../coaster/castleWindows';
import { PLANET_RADIUS } from '../../geo/Geo';
import { CASTLE_INNER_X, CASTLE_INNER_Z, CASTLE_OUTER_X, CASTLE_WALL_HEIGHT } from '../cruiserWindow';
import { castleToWorld } from '../layout';
import type { Seen } from './Copies';
import { KnightShadows } from './KnightShadows';
import type { Knights } from './Knights';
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
  /** Which knight it is for. It is lit for whoever comes to him. */
  readonly knight?: number;
}

/** `castle_show.sculta`'s `lamp`: how far under the beam its barrel turns, how far before that its glass is, and how far down it looks. */
const LAMP = { drop: 0.2, glass: 0.205, down: (38 * Math.PI) / 180 } as const;

/** The most a lamp's light changes in a second. */
const FADES = 5;
/** How bright a suit's or a display's lamp is with nobody near it, of its own; and how near along the hall somebody is, metres, for all of it. */
const ALONE = 0.12;
const NEAR = [6.5, 2.5] as const;

/** The light on her by herself: from how far, metres, half its spread, radians, and how bright. */
const HERS = { from: 3.4, spread: 0.36, bright: 0.6 } as const;
const _way = new Vector3();

/** Which way a lamp's body faces: round to what it lights. */
export const lampYaw = ({ x, z, at }: LampSpot): number => Math.atan2(at.x - x, at.z - z);

/**
 * **The spotlights in the castle's hall, and the dark between them**: the
 * drawn half of `core/hallLightShader.ts`.
 *
 * **The knights are lit one at a time** (Jim, 30 December 2026), each as a
 * train pauses at him or as she comes up to him by herself (`CastleShow`'s
 * `attend`). The suits and the displays are never as bright: they come up a
 * little out of the dark as somebody nears them.
 */
export class SpotLights {
  /** How bright each lamp is now, 0 to 1. */
  readonly levels: Float32Array;
  readonly lamps: readonly LampSpot[];
  readonly shadows = new KnightShadows();
  private readonly beams: InstancedMesh;
  private readonly at: readonly Vector3[];
  private readonly way: readonly Vector3[];
  private readonly reach: readonly Sphere[];

  constructor(into: Group, pass: CastlePass, lamps: readonly LampSpot[], trench: { readonly half: number; readonly low: number; readonly stage: number }) {
    if (lamps.length + 1 > HALL_SPOTS) throw new Error(`castleShow: ${lamps.length} lamps, and the shader has room for ${HALL_SPOTS}, hers among them`);
    this.lamps = lamps;
    this.levels = new Float32Array(lamps.map(({ knight }) => (knight === undefined ? ALONE : 0)));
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
    // A bend through the trench's middle line at either end and in the middle.
    const [low, middle, high] = [pass.zAt(-CASTLE_INNER_X), pass.zAt(0), pass.zAt(CASTLE_INNER_X)];
    const slant = (high - low) / (CASTLE_INNER_X * 2);
    const bend = ((high + low) / 2 - middle) / CASTLE_INNER_X ** 2;
    // The track may bend more at one end than that has it: as wide as takes the whole trench in.
    let off = 0.2;
    for (let x = -CASTLE_INNER_X; x <= CASTLE_INNER_X; x += 0.25) off = Math.max(off, Math.abs(pass.zAt(x) - middle - x * (slant + x * bend)));
    hallLight.trench.set(middle, slant, trench.half + off + 0.1, 1 / (2 * PLANET_RADIUS));
    hallLight.low.set(trench.low - 0.06, WINDOW_SILL_Y + 0.35, (WINDOW_SILL_Y + WINDOW_HEAD_Y) / 2, Math.max(...CASTLE_WINDOWS.map(({ minZ, maxZ }) => (maxZ - minZ) / 2)) + 0.05);
    const doorway = (wall: 'east' | 'west'): number => {
      const hole = CASTLE_WINDOWS.find((each) => each.wall === wall);
      return hole ? (hole.minZ + hole.maxZ) / 2 : 0;
    };
    hallLight.cast.z = trench.stage;
    hallLight.doors.set(doorway('west'), doorway('east'), (WINDOW_HEAD_Y - WINDOW_SILL_Y) / 2 + 0.05, bend);
  }

  /** `lit`: how much of each knight's light is wanted; `near`: how far along the hall whoever is in it is, castle-local. */
  update(dt: number, lit: ArrayLike<number>, near: readonly number[]): void {
    this.lamps.forEach(({ knight, at }, i) => {
      let want = 0;
      if (knight !== undefined) want = lit[knight] ?? 0;
      else for (const x of near) want = Math.max(want, ALONE + (1 - ALONE) * smoothstep(NEAR[0], NEAR[1], Math.abs(x - at.x)));
      if (knight === undefined) want = Math.max(want, ALONE);
      const now = this.levels[i]!;
      this.levels[i] = now + clamp(want - now, -FADES * dt, FADES * dt);
    });
  }

  /** `at`: the middle of her, in the root's frame, while she is in there by herself; null while she is not. */
  follow(dt: number, at: Vector3 | null): void {
    if (at) this.her.copy(at);
    this.onHer = clamp(this.onHer + (at ? dt : -dt) * 3, 0, 1);
  }
  private readonly her = new Vector3();
  private onHer = 0;

  /** The hall is in the picture about to be drawn, as `eye` (in the root's frame) sees it: `open`, how far its doors stand open, in the doorways' order. */
  shine(seen: Seen, eye: Vector3, open: (doorway: number) => number, knights: Knights): void {
    this.shadows.none();
    const bright = this.beams.geometry.getAttribute('bright') as InstancedBufferAttribute;
    let lit = 0;
    this.lamps.forEach((lamp, i) => {
      const level = this.levels[i]!;
      bright.setX(i, level * (lamp.knight === undefined ? 0.45 : 1));
      if (level <= 0.004 || !seen.sphere(this.reach[i]!)) return;
      const { x, y, z } = this.at[i]!;
      const way = this.way[i]!;
      hallLight.spot[lit]!.set(x, y, z, level * lamp.bright);
      hallLight.way[lit]!.set(way.x, way.y, way.z, Math.cos(lamp.spread));
      if (lamp.knight !== undefined) this.shadows.add(lamp.knight, lit, this.at[i]!, way, lamp.spread, knights.bodyAt[lamp.knight]!, knights.armAt[lamp.knight]!);
      lit += 1;
    });
    bright.needsUpdate = true;
    // A little light on her from where she is seen from, and no lamp or beam to it: she can always find herself.
    if (this.onHer > 0) {
      _way.subVectors(this.her, eye).normalize();
      const { x, y, z } = _way;
      hallLight.spot[lit]!.set(this.her.x - x * HERS.from, this.her.y - y * HERS.from, this.her.z - z * HERS.from, HERS.bright * this.onHer);
      hallLight.way[lit]!.set(x, y, z, Math.cos(HERS.spread));
      lit += 1;
    }
    let west = 0, east = 0;
    CASTLE_WINDOWS.forEach(({ wall }, i) => {
      const wide = smoothstep(0, 1, open(i));
      if (wall === 'west') west = Math.max(west, wide);
      else east = Math.max(east, wide);
    });
    hallLight.now.set(hallLight.now.x, west, east, lit);
  }
}

/** The hall's light, on while `park` is drawn with the hall in it and at no other time. */
export function hallLitIn(park: Scene, drawn: () => boolean, shadows: KnightShadows | null): void {
  const before = park.onBeforeRender.bind(park);
  const after = park.onAfterRender.bind(park);
  park.onBeforeRender = (...picture): void => {
    before(...picture);
    hallLight.now.x = drawn() ? 1 : 0;
    shadows?.draw(picture[0]);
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
