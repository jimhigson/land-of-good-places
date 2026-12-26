import { Color, DataUtils, HalfFloatType, Matrix4, RGFormat, SpotLight, Vector3, WebGLRenderTarget, type Camera, type Light, type Scene, type WebGLRenderer } from 'three';
import { BULB_REACH, BULB_SHADOW_SIZE, BULB_SHADOWS, bulbFalloff, bulbLight, bulbShadowTargets } from '../core/bulbLightShader';
import { clamp01, smoothstep } from '../core/mathUtils';
import type { TiledInstances } from '../core/tiledInstances';
import { upAt } from './terrain';

/**
 * **The fairy lights light what is near them, each in its own colour.**
 *
 * Jim, 26 Dec 2026: *"they should be colourful light sources in the game engine,
 * so nearby items get extra shadows in various colours - not one per bulb"*.
 *
 * One bulb in {@link BULBS_PER_SOURCE} stands for its neighbours: five, and four
 * colours, so the pools change colour along a string. The light of
 * all of them is worked out once, into the picture `core/bulbLightShader.ts`
 * explains. The {@link BULB_SHADOWS} nearest her also cast shadows: each looks
 * straight down from its bulb and keeps a small soft shadow map, and a shadow
 * takes away that one source's colour, so what is left there is its neighbours'.
 *
 * `?bulbLight=off|light|shadows` compares them.
 */
export type BulbLightMode = 'off' | 'light' | 'shadows';
const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('bulbLight');
export const BULB_LIGHT_MODE: BulbLightMode = asked === 'off' || asked === 'light' ? asked : 'shadows';

const BULBS_PER_SOURCE = 5;
/** Metres to a texel of the picture. */
const TEXEL = 1;
/** Half the angle a source looks down through: out to where its light on the ground ends. */
const LOOK = (56 * Math.PI) / 180;

interface Source {
  readonly at: Vector3;
  readonly colour: Color;
}

export class BulbLight {
  mode: BulbLightMode = BULB_LIGHT_MODE;
  private readonly sources: Source[] = [];
  private readonly lights: SpotLight[] = [];
  private readonly nearest = new Int32Array(BULB_SHADOWS + 1);
  private readonly distance = new Float64Array(BULB_SHADOWS + 1);
  private night = 0;

  constructor(strings: readonly TiledInstances[]) {
    const matrix = new Matrix4();
    for (const bulbs of strings) {
      for (let i = 1; i < bulbs.count; i += BULBS_PER_SOURCE) {
        const { mesh, row } = bulbs.locate(i);
        const colour = new Color();
        mesh.getColorAt(row, colour);
        // Its hue, pure: bulbs are pastel, and pastel light on a coloured thing is only white light.
        colour.multiplyScalar(1 / Math.max(colour.r, colour.g, colour.b));
        colour.setRGB(colour.r ** 2.2, colour.g ** 2.2, colour.b ** 2.2);
        this.sources.push({ at: new Vector3().setFromMatrixPosition(bulbs.getMatrixAt(i, matrix)), colour });
      }
    }
    this.paint();
    for (let k = 0; k < BULB_SHADOWS; k += 1) this.lights.push(this.shadowLight(k));
  }

  /** The bytes this keeps on the graphics card. */
  get bytes(): number {
    return bulbLight.field.image.width * bulbLight.field.image.height * 8 + BULB_SHADOWS * BULB_SHADOW_SIZE * BULB_SHADOW_SIZE * 12;
  }

  private paint(): void {
    if (this.sources.length === 0) return;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const { at } of this.sources) {
      x0 = Math.min(x0, at.x); x1 = Math.max(x1, at.x);
      z0 = Math.min(z0, at.z); z1 = Math.max(z1, at.z);
    }
    const margin = BULB_REACH + 2 * TEXEL;
    x0 -= margin; z0 -= margin;
    const wide = Math.ceil((x1 + margin - x0) / TEXEL);
    const deep = Math.ceil((z1 + margin - z0) / TEXEL);
    const sum = new Float32Array(wide * deep * 8);
    for (const { at, colour } of this.sources) {
      const reach = Math.ceil(BULB_REACH / TEXEL) + 1;
      const cx = Math.floor((at.x - x0) / TEXEL), cz = Math.floor((at.z - z0) / TEXEL);
      for (let j = Math.max(0, cz - reach); j <= Math.min(deep - 1, cz + reach); j += 1) {
        for (let i = Math.max(0, cx - reach); i <= Math.min(wide - 1, cx + reach); i += 1) {
          const dx = x0 + (i + 0.5) * TEXEL - at.x, dz = z0 + (j + 0.5) * TEXEL - at.z;
          // To the fourth, so the nearest bulb's colour wins: a plain sum is white wherever strings cross.
          const w = bulbFalloff(dx * dx + dz * dz) ** 4;
          if (w <= 0) continue;
          const o = (j * wide + i) * 8;
          sum[o]! += colour.r * w; sum[o + 1]! += colour.g * w; sum[o + 2]! += colour.b * w;
          sum[o + 4]! += at.x * w; sum[o + 5]! += at.y * w; sum[o + 6]! += at.z * w; sum[o + 7]! += w;
        }
      }
    }
    const data = new Uint16Array(wide * deep * 2 * 4);
    for (let n = 0; n < wide * deep; n += 1) {
      const all = sum[n * 8 + 7]!;
      // As much light as its nearest bulb gives, however many are by.
      const much = all > 0 ? Math.min(1, all ** 0.25) / all : 0;
      for (let c = 0; c < 4; c += 1) {
        data[n * 4 + c] = DataUtils.toHalfFloat(sum[n * 8 + c]! * much);
        data[(wide * deep + n) * 4 + c] = DataUtils.toHalfFloat(sum[n * 8 + 4 + c]! * much);
      }
    }
    const field = bulbLight.field;
    field.dispose();
    field.image = { data, width: wide, height: deep * 2 };
    field.needsUpdate = true;
    bulbLight.ground.set(x0, z0, 1 / (wide * TEXEL), 1 / (deep * TEXEL));
  }

  /** A light that is in no scene: three is only asked to draw its shadow map. */
  private shadowLight(k: number): SpotLight {
    const light = new SpotLight(0xffffff, 1, 9, LOOK);
    light.name = `bulb-shadow-${k}`;
    const shadow = light.shadow;
    shadow.mapSize.set(BULB_SHADOW_SIZE, BULB_SHADOW_SIZE);
    shadow.camera.near = 0.25;
    shadow.radius = 2;
    // The sun's own count: another would make three compile its blur again for every map.
    shadow.blurSamples = 10;
    shadow.map = bulbShadowTargets[k]!;
    shadow.mapPass = new WebGLRenderTarget(BULB_SHADOW_SIZE, BULB_SHADOW_SIZE, { format: RGFormat, type: HalfFloatType, depthBuffer: false });
    return light;
  }

  /** Draws the shadows with the park, and lights the park alone: a picture of a hat has no bulbs over it. */
  install(renderer: WebGLRenderer, park: Scene): void {
    const shadows = renderer.shadowMap;
    const own = shadows.render.bind(shadows) as (lights: Light[], scene: Scene, camera: Camera) => void;
    shadows.render = (lights: Light[], scene: Scene, camera: Camera): void => {
      own(lights, scene, camera);
      if (scene !== park) return;
      bulbLight.now.x = this.night;
      if (this.night > 0 && bulbLight.now.y > 0 && (camera.layers.mask & 1) !== 0) own(this.lights, scene, camera);
    };
    // Off once the park is drawn, not when something else is: the ink pass draws its backdrop in the middle of it.
    const after = park.onAfterRender.bind(park);
    park.onAfterRender = (...drawn): void => {
      after(...drawn);
      bulbLight.now.x = 0;
    };
  }

  update(night: number, player: Vector3, elapsed: number): void {
    bulbLight.now.z = elapsed;
    this.night = this.mode === 'off' || this.sources.length === 0 ? 0 : clamp01(night);
    bulbLight.now.y = this.mode === 'shadows' && this.sources.length > BULB_SHADOWS ? 1 : 0;
    if (this.night === 0 || bulbLight.now.y === 0) return;
    this.findNearest(player);
    // The next one along is where a source would be handed over: its shadow is gone by then, so none pops.
    const edge = this.distance[BULB_SHADOWS]!;
    for (let k = 0; k < BULB_SHADOWS; k += 1) {
      const source = this.sources[this.nearest[k]!]!;
      const light = this.lights[k]!;
      if (!light.position.equals(source.at)) {
        light.position.copy(source.at);
        upAt(source.at.x, source.at.y, source.at.z, light.target.position).negate().add(source.at);
        light.updateMatrixWorld();
        light.target.updateMatrixWorld();
        light.shadow.updateMatrices(light);
      }
      bulbLight.shadowMatrix[k]!.copy(light.shadow.matrix);
      bulbLight.near[k]!.set(source.at.x, source.at.y, source.at.z, smoothstep(edge, edge * 0.85, this.distance[k]!));
      bulbLight.nearColour[k]!.set(source.colour.r, source.colour.g, source.colour.b, 0);
    }
  }

  /** The nearest sources to her, nearest first, each keeping its own light while it is among them. */
  private findNearest(player: Vector3): void {
    const { nearest, distance, sources } = this;
    distance.fill(Infinity);
    for (let i = 0; i < sources.length; i += 1) {
      const at = sources[i]!.at;
      const d = Math.hypot(at.x - player.x, at.z - player.z);
      let k = BULB_SHADOWS;
      if (d >= distance[k]!) continue;
      for (; k > 0 && distance[k - 1]! > d; k -= 1) {
        distance[k] = distance[k - 1]!;
        nearest[k] = nearest[k - 1]!;
      }
      distance[k] = d;
      nearest[k] = i;
    }
  }

  dispose(): void {
    for (const light of this.lights) light.dispose();
    bulbLight.field.dispose();
  }
}
