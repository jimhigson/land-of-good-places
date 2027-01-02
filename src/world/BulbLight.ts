import { Color, DataUtils, Frustum, Group, HalfFloatType, Matrix4, RGFormat, Sphere, SpotLight, Vector3, WebGLRenderTarget, type Camera, type DirectionalLight, type Light, type Object3D, type Scene, type WebGLRenderer } from 'three';
import { BEAMS, BULB_REACH, bulbFalloff, bulbLight, SPOT_COLOUR } from '../core/bulbLightShader';
import { CASTS_CLOSE } from '../core/detail';
import { clamp01 } from '../core/mathUtils';
import { LAMP_POOL, streetLamps } from '../core/oneLight';
import type { FairyBulbs } from './FairyBulbs';
import { joinedIn } from './shadowJoin';

/**
 * **The fairy lights light what is near them, each in its own colour.**
 *
 * Jim, 26 Dec 2026: *"they should be colourful light sources in the game engine,
 * so nearby items get extra shadows in various colours - not one per bulb"*.
 *
 * One bulb in {@link BULBS_PER_SOURCE} stands for its neighbours: five, and four
 * colours, so the pools change colour along a string. The light of
 * all of them is worked out once, into the picture `core/bulbLightShader.ts`
 * explains. None of them casts a shadow: those of the nearest came and went as
 * she walked, a whole step of `core/oneLight.ts` at a time.
 */

const BULBS_PER_SOURCE = 5;
/** Metres to a texel of the picture. */
const TEXEL = 1;

/** A picture of light from above, as `core/bulbLightShader.ts` reads it. */
export interface BulbPicture {
  readonly data: Uint16Array<ArrayBuffer>;
  readonly wide: number;
  readonly deep: number;
  /** Its low corner, world metres, and metres to a texel. */
  readonly x0: number;
  readonly z0: number;
  readonly texel: number;
  /** How much of its light is lost with each metre it falls ({@link bulbLight}'s `now.w`); none unless said. */
  readonly fades?: number;
}

/** A light that never moves and casts no shadow of its own: a lit window. */
export interface Glow {
  readonly at: Vector3;
  readonly colour: Color;
}

/** A spotlight near the ground (`StatueLights.ts`): what of its light falls round it, on the ground and whoever stands in it. */
export interface Spill {
  /** Its lens, and which way it points. */
  readonly at: Vector3;
  readonly way: Vector3;
  /** How much falls on the ground there, 0 to 1. */
  readonly falls: (x: number, z: number) => number;
  /** Metres from it that anything of it falls. */
  readonly reach: number;
}

/** A texel of the picture is a whole metre: a spotlight's light on it is the mean of this many places in it each way. */
const SPILL_GRAIN = 4;

/** Has no shadow map yet: three has to make it before anything is drawn with it. */
const unmapped = (light: Light): boolean => (light as DirectionalLight).shadow?.map === null;

/** The shadow in a beam of light of a few things alone, whoever else stands in it. */
export interface BeamShadow {
  readonly light: SpotLight;
  readonly casters: readonly Object3D[];
  /** All that the beam lights: out of the picture, its map is not drawn. */
  readonly lit: Sphere;
  /** How much of the shadow shows, 0 to 1. */
  strength: number;
}

/** A light that is in no scene: three is only asked to draw its shadow map. */
export function shadowOnly(name: string, map: WebGLRenderTarget, size: number, reach: number, angle: number): SpotLight {
  const light = new SpotLight(0xffffff, 1, reach, angle);
  light.name = name;
  const shadow = light.shadow;
  shadow.mapSize.set(size, size);
  shadow.camera.near = 0.25;
  shadow.camera.userData[CASTS_CLOSE] = true;
  shadow.radius = 4;
  // The sun's own count: another would make three compile its blur again for every map.
  shadow.blurSamples = 10;
  shadow.map = map;
  shadow.mapPass = new WebGLRenderTarget(size, size, { format: RGFormat, type: HalfFloatType, depthBuffer: false });
  return light;
}

const add = (data: Uint16Array, at: number, part: number): void => {
  data[at] = DataUtils.toHalfFloat(DataUtils.fromHalfFloat(data[at]!) + part);
};

export class BulbLight {
  /** The lights whose shadow maps are drawn this frame ({@link alsoCast}). */
  private readonly casting: SpotLight[] = [];
  private night = 0;
  /** There are bulbs at all. */
  private readonly lit: boolean;
  /**
   * While these cast, the moon's map and theirs are drawn in turn, a frame each:
   * a millisecond apiece, and a frame has 8.3. Neither is ever more than a frame
   * behind her.
   */
  private myTurn = false;
  /** One of the maps is of another light than it is now to show: it cannot wait. */
  private changed = false;
  /** How strong the balloon's flame shines now (`balloon/BurnerFire.ts`); where it is goes straight into {@link bulbLight}. */
  flame = 0;
  private park: BulbPicture | null = null;
  private showing: BulbPicture | null = null;
  /** How far the street lamps have come on, 0 to 1 ({@link streetLamps}). */
  lamps = 0;
  /** How strong each headlight beam is now (`fastCoaster/headlights.ts`). */
  readonly beams = new Float32Array(BEAMS);

  /** The shadow in the first of them this frame, if it has one. */
  beamShadow: BeamShadow | null = null;
  private readonly beamLights: SpotLight[] = [];
  /** What is drawn into the beam's map. Never in the scene: its children are another's. */
  private readonly beamCasters = new Group();
  private readonly seen = new Frustum();
  private readonly seenMatrix = new Matrix4();

  /** `lanterns`: the middle of every street lamp's housing. `spots`: the statue's. */
  constructor({ bulbs, runs }: FairyBulbs, lanterns: readonly Vector3[], windows: readonly Glow[] = [], spots: readonly Spill[] = []) {
    const matrix = new Matrix4();
    const sources: Glow[] = [];
    let first = 0;
    for (const { points, lights } of runs) {
      for (let i = 1; lights && i < points.length; i += BULBS_PER_SOURCE) {
        const { mesh, row } = bulbs.locate(first + i);
        const colour = new Color();
        mesh.getColorAt(row, colour);
        // Its hue, pure: bulbs are pastel, and pastel light on a coloured thing is only white light.
        colour.multiplyScalar(1 / Math.max(colour.r, colour.g, colour.b));
        colour.setRGB(Math.pow(colour.r, 2.2), Math.pow(colour.g, 2.2), Math.pow(colour.b, 2.2));
        sources.push({ at: new Vector3().setFromMatrixPosition(bulbs.getMatrixAt(first + i, matrix)), colour });
      }
      first += points.length;
    }
    this.lit = sources.length > 0;
    this.paint([...sources, ...windows], spots, lanterns);
  }

  /** The bytes this keeps on the graphics card. */
  get bytes(): number {
    return bulbLight.field.image.width * bulbLight.field.image.height * 8;
  }

  private paint(glows: readonly Glow[], spots: readonly Spill[], lamps: readonly Vector3[]): void {
    if (glows.length === 0) return;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const { at } of [...glows, ...spots, ...lamps.map((lamp) => ({ at: lamp }))]) {
      x0 = Math.min(x0, at.x); x1 = Math.max(x1, at.x);
      z0 = Math.min(z0, at.z); z1 = Math.max(z1, at.z);
    }
    const margin = (lamps.length > 0 ? LAMP_POOL : BULB_REACH) + 2 * TEXEL;
    x0 -= margin; z0 -= margin;
    const wide = Math.ceil((x1 + margin - x0) / TEXEL);
    const deep = Math.ceil((z1 + margin - z0) / TEXEL);
    const midX = x0 + (wide * TEXEL) / 2, midZ = z0 + (deep * TEXEL) / 2;
    const sum = new Float32Array(wide * deep * 8);
    for (const { at, colour } of glows) {
      const reach = Math.ceil(BULB_REACH / TEXEL) + 1;
      const cx = Math.floor((at.x - x0) / TEXEL), cz = Math.floor((at.z - z0) / TEXEL);
      for (let j = Math.max(0, cz - reach); j <= Math.min(deep - 1, cz + reach); j += 1) {
        for (let i = Math.max(0, cx - reach); i <= Math.min(wide - 1, cx + reach); i += 1) {
          const dx = x0 + (i + 0.5) * TEXEL - at.x, dz = z0 + (j + 0.5) * TEXEL - at.z;
          // To the fourth, so the nearest bulb's colour wins: a plain sum is white wherever strings cross.
          const w = Math.pow(bulbFalloff(dx * dx + dz * dz), 4);
          if (w <= 0) continue;
          const o = (j * wide + i) * 8;
          sum[o]! += colour.r * w; sum[o + 1]! += colour.g * w; sum[o + 2]! += colour.b * w;
          sum[o + 4]! += (at.x - midX) * w; sum[o + 5]! += at.y * w; sum[o + 6]! += (at.z - midZ) * w; sum[o + 7]! += w;
        }
      }
    }
    const data = new Uint16Array(wide * deep * 2 * 4);
    for (let n = 0; n < wide * deep; n += 1) {
      const all = sum[n * 8 + 7]!;
      // As much light as its nearest bulb gives, however many are by.
      const much = all > 0 ? Math.min(1, Math.pow(all, 0.25)) / all : 0;
      for (let c = 0; c < 4; c += 1) {
        data[n * 4 + c] = DataUtils.toHalfFloat(sum[n * 8 + c]! * much);
        data[(wide * deep + n) * 4 + c] = DataUtils.toHalfFloat(sum[n * 8 + 4 + c]! * much);
      }
    }
    for (const { at, falls, reach } of spots) {
      for (let j = Math.max(0, Math.floor((at.z - reach - z0) / TEXEL)); j < Math.min(deep, (at.z + reach - z0) / TEXEL); j += 1) {
        for (let i = Math.max(0, Math.floor((at.x - reach - x0) / TEXEL)); i < Math.min(wide, (at.x + reach - x0) / TEXEL); i += 1) {
          let much = 0;
          for (let k = 0; k < SPILL_GRAIN ** 2; k += 1) much += falls(x0 + (i + ((k % SPILL_GRAIN) + 0.5) / SPILL_GRAIN) * TEXEL, z0 + (j + (Math.floor(k / SPILL_GRAIN) + 0.5) / SPILL_GRAIN) * TEXEL) / SPILL_GRAIN ** 2;
          if (much <= 0) continue;
          const o = (j * wide + i) * 4;
          [...SPOT_COLOUR.map((part) => part * much), much].forEach((part, c) => add(data, o + c, part));
          [(at.x - midX) * much, at.y * much, (at.z - midZ) * much, much].forEach((part, c) => add(data, wide * deep * 4 + o + c, part));
        }
      }
    }
    if (lamps.length > 0) this.paintLamps(lamps, { wide, deep, x0, z0, midX, midZ });
    this.show((this.park = { data, wide, deep, x0, z0, texel: TEXEL }));
  }

  /** The street lamps' own ({@link streetLamps}), over the same ground: at each place a little more than the nearest gives, so that two that are near run together. */
  private paintLamps(lamps: readonly Vector3[], { wide, deep, x0, z0, midX, midZ }: Readonly<Record<'wide' | 'deep' | 'x0' | 'z0' | 'midX' | 'midZ', number>>): void {
    const sum = new Float32Array(wide * deep * 4);
    for (const at of lamps) {
      for (let j = Math.max(0, Math.floor((at.z - LAMP_POOL - z0) / TEXEL)); j < Math.min(deep, (at.z + LAMP_POOL - z0) / TEXEL); j += 1) {
        for (let i = Math.max(0, Math.floor((at.x - LAMP_POOL - x0) / TEXEL)); i < Math.min(wide, (at.x + LAMP_POOL - x0) / TEXEL); i += 1) {
          const dx = x0 + (i + 0.5) * TEXEL - at.x, dz = z0 + (j + 0.5) * TEXEL - at.z;
          const w = Math.max(0, 1 - Math.hypot(dx, dz) / LAMP_POOL) ** 2;
          [at.x - midX, at.y, at.z - midZ, 1].forEach((part, c) => { sum[(j * wide + i) * 4 + c]! += part * w; });
        }
      }
    }
    const data = new Uint16Array(sum.length);
    for (let n = 0; n < sum.length; n += 4) {
      const all = sum[n + 3]!, much = all > 0 ? Math.min(1, all ** 0.5) / all : 0;
      for (let c = 0; c < 4; c += 1) data[n + c] = DataUtils.toHalfFloat(sum[n + c]! * much);
    }
    streetLamps.field.dispose();
    streetLamps.field.image = { data, width: wide, height: deep };
    streetLamps.field.needsUpdate = true;
  }

  /** Puts a picture on the graphics card in place of the one there: a change of place, never a frame's work. */
  private show(picture: BulbPicture | null): void {
    if (!picture) return;
    bulbLight.now.w = picture.fades ?? 0;
    if (picture === this.showing) return;
    this.showing = picture;
    const { data, wide, deep, x0, z0, texel } = picture;
    const field = bulbLight.field;
    field.dispose();
    field.image = { data, width: wide, height: deep * 2 };
    field.needsUpdate = true;
    bulbLight.ground.set(x0, z0, 1 / (wide * texel), 1 / (deep * texel));
  }

  /** Draws `light`'s shadow map ({@link shadowOnly}) with the bulbs' this frame: after {@link update}, before the park is drawn. */
  alsoCast(light: SpotLight, anew: boolean): void {
    if (this.night === 0) return;
    this.casting.push(light);
    this.changed ||= anew;
  }

  /** Draws the shadows with the park, and lights the park alone: a picture of a hat has no bulbs over it. */
  install(renderer: WebGLRenderer, park: Scene): void {
    const shadows = renderer.shadowMap;
    const own = shadows.render.bind(shadows) as (lights: Light[], scene: Scene, camera: Camera) => void;
    shadows.render = (lights: Light[], scene: Scene, camera: Camera): void => {
      if (scene !== park || lights === this.casting || lights === this.beamLights) {
        own(lights, scene, camera);
        return;
      }
      const casting = this.night > 0 && this.casting.length > 0 && (camera.layers.mask & 1) !== 0;
      if (!casting || !this.myTurn || this.changed || lights.some(unmapped)) own(lights, scene, camera);
      bulbLight.now.x = this.night;
      streetLamps.now.x = this.lamps;
      bulbLight.flame.w = this.flame;
      for (let i = 0; i < BEAMS; i += 1) bulbLight.beam[i]!.w = this.beams[i]!;
      this.castBeam(shadows, park, camera);
      if (!casting || !(this.myTurn || this.changed)) return;
      // Asked of the renderer, not of three itself: whoever leaves out what a pass cannot see (`ItemCull`) hears whose pass it is.
      shadows.render(this.casting, scene, camera);
      this.changed = false;
    };
    // Off once the park is drawn, not when something else is: the ink pass draws its backdrop in the middle of it.
    const after = park.onAfterRender.bind(park);
    park.onAfterRender = (...drawn): void => {
      after(...drawn);
      bulbLight.now.x = 0;
      streetLamps.now.x = 0;
      bulbLight.flame.w = 0;
      for (const beam of bulbLight.beam) beam.w = 0;
    };
  }

  /** Draws the map of {@link beamShadow}, if any of what its beam lights is in the picture: a few things only, so every frame. */
  private castBeam(shadows: WebGLRenderer['shadowMap'], park: Scene, camera: Camera): void {
    const shadow = this.beamShadow;
    bulbLight.beamShade.x = 0;
    if (!shadow || !(shadow.strength > 0) || !(this.beams[0]! > 0) || (camera.layers.mask & 1) === 0) return;
    this.seen.setFromProjectionMatrix(this.seenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    if (!this.seen.intersectsSphere(shadow.lit)) return;
    this.beamLights[0] = shadow.light;
    this.beamCasters.children = [...shadow.casters, ...joinedIn(park)];
    shadows.render(this.beamLights, this.beamCasters as Object3D as Scene, camera);
    bulbLight.beamMatrix.copy(shadow.light.shadow.matrix);
    bulbLight.beamShade.x = shadow.strength;
  }

  update(night: number, elapsed: number): void {
    bulbLight.now.z = elapsed;
    this.night = this.lit ? clamp01(night) : 0;
    this.casting.length = 0;
    this.myTurn = !this.myTurn;
    this.changed = false;
    this.show(this.park);
  }

  /**
   * While she is indoors: the park is not drawn, so none of its light may be
   * either. {@link update} brings it back. A room with lamps of its own to
   * light it by (the library's shelves) hands their picture, and is lit by that.
   */
  rest(room: BulbPicture | null = null): void {
    this.show(room);
    // A room's own lamps are all the light it has: `core/oneLight.ts` asks.
    if (!room) bulbLight.now.w = 1;
    this.night = room ? 1 : 0;
    this.casting.length = 0;
  }

  dispose(): void {
    bulbLight.field.dispose();
  }
}
