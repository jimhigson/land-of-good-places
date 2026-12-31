import { Color, DataUtils, HalfFloatType, Matrix4, RGFormat, SpotLight, Vector3, WebGLRenderTarget, type Camera, type DirectionalLight, type Light, type Scene, type WebGLRenderer } from 'three';
import { BEAMS, BULB_REACH, BULB_SEES, BULB_SHADOW_SIZE, BULB_SHADOWS, bulbFalloff, bulbLight, bulbShadowTargets, SPOT_COLOUR } from '../core/bulbLightShader';
import { CASTS_CLOSE } from '../core/detail';
import { clamp01, smoothstep } from '../core/mathUtils';
import { oneLook, streetLamps } from '../core/oneLight';
import type { FairyBulbs } from './FairyBulbs';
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
 * explains. The nearest to her also cast shadows, {@link BULB_SHADOWS} at most and none
 * further off than its own pool of light reaches (Jim: "only … the lights which
 * are very close"), so away from the strings nothing is drawn for them: each looks
 * straight down from its bulb and keeps a small soft shadow map, and has a
 * soft colour of its own for its shadow.
 *
 * `?bulbLight=off|light|shadows` compares them.
 */
export type BulbLightMode = 'off' | 'light' | 'shadows';
const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('bulbLight');
/** `core/oneLight.ts` has no shadows of the nearest bulbs: they came and went as she walked, a whole step at a time. */
export const BULB_LIGHT_MODE: BulbLightMode = asked === 'off' || asked === 'light' ? asked : oneLook ? 'light' : 'shadows';

const BULBS_PER_SOURCE = 5;
/** Metres from a bulb, height and all, past which it has no shadow for her: more than from the ground at the edge of its light. */
const OVER_THE_STRING = 7.5;
/** The most of a shadow that comes in a second. */
const MELT = 6;
/** Metres to a texel of the picture. */
const TEXEL = 1;
/** Half the angle a source looks down through: out to where its light on the ground ends. */
const LOOK = (56 * Math.PI) / 180;

/**
 * The shadows' colours, one bulb after another: violet, blue, rose and teal. All
 * about as strong, all pastel: worked out from the next bulb's own light instead,
 * a gold bulb's was hard red paint and most of the rest were grey.
 */
const SHADOWS = [new Color(0.44, 0.2, 0.86), new Color(0.12, 0.34, 0.95), new Color(0.74, 0.28, 0.6), new Color(0.06, 0.58, 0.55)] as const;

/** A street lamp's: they shine warm white, so all of theirs are one soft violet. */
const LAMP_SHADOW = new Color(0.42, 0.3, 0.78);
/** How far its light goes along the ground in the experiment (`core/oneLight.ts`), where the lamps have a picture too. */
const LAMP_POOL = 8;
/** Metres its shadows reach: inside the pool of light it lays on the ground, and as far as it can look down to. */
const LAMP_REACH = 5.6;
const LAMP_LOOK = (60 * Math.PI) / 180;
/** Metres over its lantern that a lamp's shadows are cast from: the lantern is hardly over her hat, and from there her shadow is three metres across. */
const LAMP_OVER = 1.4;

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
  /** Metres from it that anybody's shadow in it goes: short of the statue, which has its own of them. */
  readonly shades: number;
}

interface Source {
  readonly at: Vector3;
  readonly colour: Color;
  /** Its shadow's: its own always, so it never changes as she walks. */
  readonly shadow: Color;
  /** Metres along the ground its light, and so its shadow, goes. */
  readonly reach: number;
  /** Down past its own housing, or a lamp is in its own shade. */
  readonly from: number;
  readonly look: number;
  readonly lamp: boolean;
  /** False: lights what is near it, and throws no shadow. */
  readonly casts: boolean;
  /** Which way its shadow map looks: straight down unless said. */
  readonly way?: Vector3;
}

/** Half the angle a spotlight's shadow map looks through: all of whoever stands in its light, hat and all. */
const SPILL_LOOK = (50 * Math.PI) / 180;
/** How far up it looks, a metre in this many: past her hat, not over her feet. */
const SPILL_UP = 8;
/** A texel of the picture is a whole metre: a spotlight's light on it is the mean of this many places in it each way. */
const SPILL_GRAIN = 4;

/** Has no shadow map yet: three has to make it before anything is drawn with it. */
const unmapped = (light: Light): boolean => (light as DirectionalLight).shadow?.map === null;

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
  mode: BulbLightMode = BULB_LIGHT_MODE;
  private readonly sources: Source[] = [];
  private readonly lights: SpotLight[] = [];
  /** Those of {@link lights} near enough to her to cast now. */
  private readonly casting: SpotLight[] = [];
  private readonly nearest = new Int32Array(BULB_SHADOWS + 1);
  private readonly distance = new Float64Array(BULB_SHADOWS + 1);
  private night = 0;
  /**
   * While these cast, the moon's map and theirs are drawn in turn, a frame each:
   * a millisecond apiece, and a frame has 8.3. Neither is ever more than a frame
   * behind her.
   */
  private myTurn = false;
  /** Whose light each map was last drawn for. */
  private readonly drawnFor = new Int32Array(BULB_SHADOWS).fill(-1);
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
  /** How much of each source's shadow shows now: it comes no faster than {@link MELT}, and goes as she walks off. */
  private shown = new Float32Array(0);

  /** `lanterns`: the middle of every street lamp's housing, `below` metres over its underside. They light the ground themselves: only their shadows are here. `windows` only light. `spots`: the statue's. */
  constructor({ bulbs, runs }: FairyBulbs, lanterns: readonly Vector3[], below: number, windows: readonly Glow[] = [], spots: readonly Spill[] = []) {
    const matrix = new Matrix4();
    let first = 0;
    for (const { points, lights } of runs) {
      for (let i = 1; lights && i < points.length; i += BULBS_PER_SOURCE) {
        const { mesh, row } = bulbs.locate(first + i);
        const colour = new Color();
        mesh.getColorAt(row, colour);
        // Its hue, pure: bulbs are pastel, and pastel light on a coloured thing is only white light.
        colour.multiplyScalar(1 / Math.max(colour.r, colour.g, colour.b));
        colour.setRGB(Math.pow(colour.r, 2.2), Math.pow(colour.g, 2.2), Math.pow(colour.b, 2.2));
        this.sources.push({ at: new Vector3().setFromMatrixPosition(bulbs.getMatrixAt(first + i, matrix)), colour, shadow: SHADOWS[this.sources.length % SHADOWS.length]!, reach: BULB_REACH, from: 0.25, look: LOOK, lamp: false, casts: lights !== 'colour' });
      }
      first += points.length;
    }
    this.paint([...this.sources.map(({ at, colour }) => ({ at, colour })), ...windows], spots, oneLook ? lanterns : []);
    for (const lantern of lanterns) this.sources.push({ at: upAt(lantern.x, lantern.y, lantern.z, new Vector3()).multiplyScalar(LAMP_OVER).add(lantern), colour: LAMP_SHADOW, shadow: LAMP_SHADOW, reach: LAMP_REACH, from: LAMP_OVER + below + 0.05, look: LAMP_LOOK, lamp: true, casts: true });
    for (const { at, way, shades } of spots) this.sources.push({ at, colour: LAMP_SHADOW, shadow: LAMP_SHADOW, reach: shades, from: 0.25, look: SPILL_LOOK, lamp: false, casts: true, way: new Vector3(way.x, Math.hypot(way.x, way.z) / SPILL_UP, way.z).normalize() });
    this.shown = new Float32Array(this.sources.length);
    for (let k = 0; k < BULB_SHADOWS; k += 1) this.lights.push(shadowOnly(`bulb-shadow-${k}`, bulbShadowTargets[k]!, BULB_SHADOW_SIZE, BULB_SEES, LOOK));
  }

  /** The bytes this keeps on the graphics card. */
  get bytes(): number {
    return bulbLight.field.image.width * bulbLight.field.image.height * 8 + BULB_SHADOWS * BULB_SHADOW_SIZE * BULB_SHADOW_SIZE * 12;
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
      if (scene !== park || lights === this.casting) {
        own(lights, scene, camera);
        return;
      }
      const casting = this.night > 0 && this.casting.length > 0 && (camera.layers.mask & 1) !== 0;
      if (!casting || !this.myTurn || this.changed || lights.some(unmapped)) own(lights, scene, camera);
      bulbLight.now.x = this.night;
      streetLamps.now.x = this.mode === 'off' ? 0 : this.lamps;
      bulbLight.flame.w = this.mode === 'off' ? 0 : this.flame;
      for (let i = 0; i < BEAMS; i += 1) bulbLight.beam[i]!.w = this.mode === 'off' ? 0 : this.beams[i]!;
      if (!casting || !(this.myTurn || this.changed)) return;
      // Asked of the renderer, not of three itself: whoever leaves out what a pass cannot see (`ItemCull`) hears whose pass it is.
      shadows.render(this.casting, scene, camera);
      for (let k = 0; k < BULB_SHADOWS; k += 1) if (bulbLight.near[k]!.w > 0) this.drawnFor[k] = this.nearest[k]!;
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

  update(night: number, player: Vector3, elapsed: number): void {
    const melt = MELT * clamp01(elapsed - bulbLight.now.z);
    bulbLight.now.z = elapsed;
    this.night = this.mode === 'off' || this.sources.length === 0 ? 0 : clamp01(night);
    this.casting.length = 0;
    this.myTurn = !this.myTurn;
    this.changed = false;
    bulbLight.now.y = 0;
    this.show(this.park);
    if (this.night === 0 || this.mode !== 'shadows' || this.sources.length <= BULB_SHADOWS) return;
    this.findNearest(player);
    // Gone by the end of its own pool of light, and by where the next one along would take its place, so none pops.
    const edge = Math.min(this.distance[BULB_SHADOWS]!, 1e6);
    if (edge < 1e6) this.shown[this.nearest[BULB_SHADOWS]!] = 0;
    for (let k = 0; k < BULB_SHADOWS; k += 1) {
      const distance = this.distance[k]!;
      const near = bulbLight.near[k]!;
      near.w = 0;
      const drawnFor = this.drawnFor[k]!;
      this.drawnFor[k] = -1;
      // Fewer than there is room for: whatever this place held before is not one of them.
      if (distance >= 1) continue;
      const i = this.nearest[k]!;
      const source = this.sources[i]!;
      const light = this.lights[k]!;
      near.set(source.at.x, source.at.y, source.at.z, 0);
      const want = smoothstep(edge, edge * 0.55, distance) * smoothstep(1, 0.75, distance);
      near.w = this.shown[i] = Math.min(want, this.shown[i]! + melt);
      if (near.w <= 0) continue;
      this.casting.push(light);
      this.drawnFor[k] = drawnFor;
      if (drawnFor !== i) this.changed = true;
      if (!light.position.equals(source.at)) {
        light.position.copy(source.at);
        if (source.way) light.target.position.copy(source.at).add(source.way);
        else upAt(source.at.x, source.at.y, source.at.z, light.target.position).negate().add(source.at);
        light.angle = source.look;
        light.shadow.camera.near = source.from;
        light.shadow.camera.updateProjectionMatrix();
        light.updateMatrixWorld();
        light.target.updateMatrixWorld();
        light.shadow.updateMatrices(light);
      }
      bulbLight.shadowMatrix[k]!.copy(light.shadow.matrix);
      bulbLight.nearColour[k]!.set(source.shadow.r, source.shadow.g, source.shadow.b, (source.lamp ? -1 : 1) / source.reach ** 2);
    }
    bulbLight.now.y = this.casting.length;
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
    this.night = room && this.mode !== 'off' ? 1 : 0;
    this.casting.length = 0;
    bulbLight.now.y = 0;
  }

  /** The nearest sources to her for how far each reaches, so a lamp comes before a bulb as near, and none for her behind a spotlight: nearest first, each keeping its own light while it is among them. */
  private findNearest(player: Vector3): void {
    const { nearest, distance, sources } = this;
    distance.fill(Infinity);
    for (let i = 0; i < sources.length; i += 1) {
      const { at, reach, casts, way } = sources[i]!;
      if (!casts) continue;
      // None for her on a ride high over the string.
      const d = at.distanceTo(player) > OVER_THE_STRING ? Infinity : Math.hypot(at.x - player.x, at.z - player.z) / reach + (way ? Math.max(0, (at.x - player.x) * way.x + (at.z - player.z) * way.z) / 2 : 0);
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
