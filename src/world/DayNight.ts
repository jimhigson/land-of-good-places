import {
  Color,
  DirectionalLight,
  Fog,
  HalfFloatType,
  HemisphereLight,
  RGFormat,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  MathUtils,
  type Camera,
  type PerspectiveCamera,
  type WebGLRenderer,
} from 'three';
import {
  DAY_LENGTH_SECONDS,
  DAY_START_TIME,
  FAIRY_LIGHT_OFF,
  FAIRY_LIGHT_ON,
  FILL_LIGHT_RATIO,
  FOG_FAR,
  FOG_NEAR,
  NIGHT_FOG_FAR,
  NIGHT_FOG_NEAR,
  SHADOW_AREA,
  VIEWMODEL_LAYER,
} from '../core/constants';
import { shadowMapSize } from '../core/device';
import { oneLook } from '../core/oneLight';
import { PALETTE } from '../core/palette';
import { angleDelta, clamp, clamp01, lerp, smoothstep, TAU } from '../core/mathUtils';
import type { FrameContext, GameSystem } from '../core/types';
import type { Sky } from './Sky';
import { gameStore } from '../state';
import { PLANET_CENTRE_WORLD_Y } from './geo';
import { hazeForEye } from './heightFog';
import { sunArc } from './sunArc';
import type { Weather, WeatherMix } from './weather/weather';
import { fitShadowBox, type ShadowBox } from './shadowBox';
import { SunShadowCache, sunShadowCacheRequested, type SunShadowAudit, type SunShadowStats } from './sunShadowCache';

/** How far she walks from the sun's shadow frustum's centre before it follows her (m). See `followPlayer`. */
export const SHADOW_RECENTRE_DISTANCE = 2;
/** The height whose shadow tip {@link SUN_STEP_TOLERANCE} is measured at (m). */
export const SUN_STEP_HEIGHT = 5;
/** How far that shadow tip may lag the true sun before the light steps (m) — about a texel. */
export const SUN_STEP_TOLERANCE = 0.03;

/** The light's frame as last placed (`followPlayer`); module scratch, one `DayNight` per game. */
const shadowAxisX = new Vector3();
const shadowAxisY = new Vector3();
const shadowOffset = new Vector3();

/**
 * Whether the sun has moved far enough from `placed` that a
 * {@link SUN_STEP_HEIGHT}-tall thing's shadow tip has moved more than
 * {@link SUN_STEP_TOLERANCE} on flat ground. Near the horizon the tip runs off
 * to infinity, so there every frame steps — which is also where the light has
 * faded to nothing and the map is not drawn at all.
 */
export function sunStepNeeded(placed: Vector3, sun: Vector3): boolean {
  // flat-ok: `placed` and `sun` are unit sun DIRECTIONS (sunDirection), so .y is sin(elevation), not a height on the sphere
  if (placed.y < 0.02 || sun.y < 0.02) return placed.x !== sun.x || placed.y !== sun.y || placed.z !== sun.z;
  const tipX = sun.x / sun.y - placed.x / placed.y;
  const tipZ = sun.z / sun.y - placed.z / placed.y;
  const reach = SUN_STEP_TOLERANCE / SUN_STEP_HEIGHT;
  return tipX * tipX + tipZ * tipZ > reach * reach;
}

/**
 * Time of day: the sun's arc, the colour of everything, and when the fairy
 * lights come on.
 *
 * The look is driven by a short table of keyframes ({@link SKY_KEYS}) rather
 * than a physical sky model — it is far easier to art-direct "sunset should be
 * this orange" than to derive it. Values are interpolated around the clock, so
 * the table wraps from the last entry back to the first.
 *
 * One full day takes DAY_LENGTH_SECONDS (see constants.ts).
 */

interface SkyKey {
  /** Normalised time of day this key applies at. */
  readonly t: number;
  readonly top: number;
  readonly bottom: number;
  readonly horizon: number;
  readonly horizonStrength: number;
  /** Colour and strength of the key light (sun by day, moon by night). */
  readonly sun: number;
  readonly sunIntensity: number;
  /** Hemisphere light: sky tint, ground bounce tint, strength. */
  readonly ambientSky: number;
  readonly ambientGround: number;
  readonly ambientIntensity: number;
  /** Fog colour — always close to the horizon colour or the world detaches. */
  readonly fog: number;
}

/**
 * The colour distance fades to at midnight.
 *
 * Deliberately **darker than the night sky's own horizon band**
 * (`skyNightBottom`, 0x36407a), and close to the top of the sky
 * (`skyNightTop`, 0x121a3d). Fog that matches the horizon makes distant things
 * *vanish*; fog darker than it makes them read as silhouettes against a
 * lighter sky, which is what "distant items are less visible" actually looks
 * like at night — and it is the half of this the distances cannot do on their
 * own. It was 0x354272, near enough the horizon band to read as pale mist.
 *
 * Still a colour and not black: deep indigo, in keeping with ART_DIRECTION's
 * rule that nothing in this park bottoms out at black.
 */
const NIGHT_FOG_COLOUR = 0x1a2145;

/** {@link NIGHT_FOG_COLOUR} as a Color, so the per-frame blend allocates nothing. */
const NIGHT_FOG = new Color(NIGHT_FOG_COLOUR);

export const SKY_KEYS: readonly SkyKey[] = [
  {
    t: 0.0, // deep night
    top: PALETTE.skyNightTop,
    bottom: PALETTE.skyNightBottom,
    horizon: 0x4a5590,
    horizonStrength: 0.3,
    sun: PALETTE.moon,
    // The key light is the *sun* only now — below the horizon it fades out
    // and {@link DayNight.moonLight} takes over (see MOON_INTENSITY). This
    // value is what the fill light and the sky tint still read at night, so
    // it stays non-zero.
    sunIntensity: 0.34,
    // Lifted alongside the moonlight (from 0x4a5691 / 0x252b48 / 0.52). The
    // hemisphere is what decides how dark the *darkest* thing in the park
    // can get, and midnight was bottoming out barely off black — against the
    // "no black in this game" rule in ART_DIRECTION. Warmer and paler now, so
    // the shadow side of a toy at midnight is still obviously its own colour.
    ambientSky: 0x5d6cad,
    ambientGround: 0x3a3f66,
    ambientIntensity: 0.62,
    fog: NIGHT_FOG_COLOUR,
  },
  {
    t: 0.21, // first light
    top: 0x737ccc,
    bottom: 0xf4bcd8,
    horizon: 0xffabc4,
    horizonStrength: 0.75,
    sun: 0xffb0bc,
    sunIntensity: 0.9,
    ambientSky: 0xccbeee,
    ambientGround: 0x988496,
    ambientIntensity: 0.72,
    fog: 0xecb4cc,
  },
  {
    t: 0.262, // sunrise: pink, on the ground and in the haze as in the sky
    top: 0x8fa2ea,
    bottom: 0xffcade,
    horizon: 0xffb0c6,
    horizonStrength: 0.7,
    sun: 0xffb2bc,
    sunIntensity: 3.2,
    ambientSky: 0xf0d0f2,
    ambientGround: 0xd6b0c0,
    ambientIntensity: 1.06,
    fog: 0xfac6d8,
  },
  {
    t: 0.31, // morning
    top: 0x62b6f2,
    bottom: 0xd8f0ff,
    horizon: 0xffe0bd,
    horizonStrength: 0.4,
    sun: 0xfff0cf,
    sunIntensity: 1.35,
    ambientSky: PALETTE.ambientDay,
    ambientGround: 0x9ec98a,
    ambientIntensity: 0.72,
    fog: 0xd5edff,
  },
  {
    t: 0.5, // noon
    top: PALETTE.skyDayTop,
    bottom: PALETTE.skyDayBottom,
    horizon: 0xdff2ff,
    horizonStrength: 0.28,
    sun: PALETTE.sunDay,
    sunIntensity: 1.75,
    ambientSky: PALETTE.ambientDay,
    ambientGround: 0xa9d68f,
    ambientIntensity: 0.78,
    fog: 0xcfeaff,
  },
  {
    t: 0.59, // afternoon
    top: 0x4ba4e8,
    bottom: 0xd9e9f4,
    horizon: 0xffe6c4,
    horizonStrength: 0.35,
    sun: 0xffecc4,
    sunIntensity: 1.85,
    ambientSky: 0xd9e6fa,
    ambientGround: 0xb4d294,
    ambientIntensity: 0.82,
    fog: 0xe3e8ec,
  },
  {
    t: 0.65, // the golden hour begins
    top: 0x6f90da,
    bottom: 0xffc6a8,
    horizon: 0xffb060,
    horizonStrength: 0.8,
    sun: 0xffbc58,
    sunIntensity: 3.9,
    ambientSky: 0xe2cbee,
    ambientGround: 0xccb49c,
    ambientIntensity: 1.12,
    fog: 0xffcca2,
  },
  {
    t: 0.70, // gold
    top: 0x8a7ccc,
    bottom: 0xffa09c,
    horizon: 0xff9a4c,
    horizonStrength: 0.85,
    sun: 0xffa440,
    sunIntensity: 4.9,
    ambientSky: 0xd8baee,
    ambientGround: 0xc4a896,
    ambientIntensity: 1.14,
    fog: 0xffb488,
  },
  {
    t: 0.755, // rose
    top: 0x6a58b0,
    bottom: 0xf486ac,
    horizon: 0xff8250,
    horizonStrength: 0.88,
    sun: 0xff8c4a,
    sunIntensity: 4.8,
    ambientSky: 0xccaaea,
    ambientGround: 0xb08c98,
    ambientIntensity: 1.1,
    fog: 0xfa9e92,
  },
  {
    t: 0.785, // the sun has gone: afterglow
    top: 0x443f8c,
    bottom: 0xc46ca6,
    horizon: 0xf4748a,
    horizonStrength: 0.85,
    sun: 0xf08c90,
    sunIntensity: 1.4,
    ambientSky: 0xb496da,
    ambientGround: 0x84708e,
    ambientIntensity: 0.9,
    fog: 0xb8749c,
  },
  {
    t: 0.82, // dusk
    top: 0x2f3873,
    bottom: 0x8a6ba8,
    horizon: 0xd4738a,
    horizonStrength: 0.6,
    sun: 0xc9a0d8,
    sunIntensity: 0.45,
    ambientSky: 0x8578b0,
    ambientGround: 0x54506e,
    ambientIntensity: 0.6,
    fog: 0x8a6f9e,
  },
];

/**
 * **Space, as one more keyframe past the far end of night.**
 *
 * Jim's idea, 3 August 2026, and it is the right shape: the ferris wheel does
 * not need a private sky, it needs the park's own sky taken further than the
 * clock can take it. Everything downstream — the gradient, the star strength,
 * the four lights, the fog — is already driven from one interpolated
 * {@link SkyKey}, so "space" is just a key the clock never reaches and a
 * {@link DayNight.setSpaceFactor} that blends towards it.
 *
 * The colour is not invented here. the retired `below.ts` diorama's own climb
 * table ends on `PALETTE.skyNightTop`, which is the space the family has
 * already seen and approved — so that is what this is, flat: **no gradient and
 * no horizon band**, because from up there the sky is the same colour all the
 * way round and a warm band hugging the bottom of the frame would be a horizon
 * that is not there any more.
 *
 * The lights stay deliberately close to deep night rather than going properly
 * airless. A cosy park keeps its rules a hundred kilometres up: nothing bottoms
 * out at black (ART_DIRECTION.md), and the park falling away below still has to
 * be legible while it does.
 */
const SPACE_KEY: SkyKey = {
  t: 0,
  top: PALETTE.skyNightTop,
  bottom: PALETTE.skyNightTop,
  horizon: PALETTE.skyNightTop,
  horizonStrength: 0,
  sun: PALETTE.moon,
  sunIntensity: 0.34,
  ambientSky: 0x4a5590,
  ambientGround: 0x2b3054,
  ambientIntensity: 0.5,
  fog: PALETTE.skyNightTop,
};

/**
 * Where fog sits in space — pushed out past everything, not pulled in.
 *
 * This is the one place the "space is just more night" analogy breaks, and it
 * breaks hard enough to be worth the two constants. Night deliberately pulls
 * the fog *in* (see {@link NIGHT_FOG_COLOUR} and NIGHT_FOG_NEAR) so distance
 * falls away into the dark. A climb needs the exact opposite: the whole point
 * is looking down at a park that is getting further away, and fog that closes
 * at fifty metres would swallow it before it was worth looking at.
 *
 * Far enough out that the ferris wheel's own space show — a star shell at 620 m
 * and the Earth beyond it — is never touched either.
 */
const SPACE_FOG_NEAR = 1200;
const SPACE_FOG_FAR = 5000;

/**
 * How hard the moon shines straight down on the park at its highest.
 *
 * Deliberately about a third of the noon sun. The brief from the family is
 * "a child can see where she is going and the park stays cosy", not "night
 * stops being night" — and the moon is a *pale* light, so most of what makes
 * it read as moonlight is {@link PALETTE.moon}, not the number.
 */
const MOON_INTENSITY = 0.62;

/**
 * The moon's own light is cool, so the cool opposite fill has less to do at
 * night than it does under a warm sun — but a little more of it is what keeps
 * the side of a toy facing away from the moon from going flat. Multiplies
 * {@link FILL_LIGHT_RATIO} for the moon's share only.
 */
const MOON_FILL_BOOST = 1.7;

/**
 * How much of the night's own light, the hemisphere's, the fill's and the moon's, is
 * left once it is dark: the lamps and the strings are what light it. Jim, 26 Dec 2026:
 * *"the ambient light at night might still be a bit much, reduce it by 50%"*,
 * and then, of the three shown him, the one with the moon halved too.
 * It goes as the sun sinks from the horizon to {@link DARK_BELOW}, so sunset keeps
 * all of its own; and in space there are no lamps, so it all stays.
 */
const NIGHT_LIGHT = 0.5;
const DARK_BELOW = -0.28;

/** How high the sun or the moon stands (the sine of it) when its shadow first shows, and when it is all there. */
const SHADOW_GONE = 0.01;
const SHADOW_FULL = 0.1;

/**
 * **What the weather does to the shadows**: how wide they are blurred, in
 * texels of the shadow map, and how dark they are. Numbers the blur and the
 * light already take, so no weather needs a shader or a buffer of its own.
 */
const SHADOW_CLEAR = { radius: 3, strength: 1 } as const;
/** Very sunny: a crisp edge. */
const SHADOW_SUNNY = { radius: 0.9, strength: 1 } as const;
/** Under cloud or in mist: wide and faint, but still there, so nobody floats. */
const SHADOW_SOFT = { radius: 9, strength: 0.5 } as const;

/** How far the light's box reaches from its middle on foot, towards the light and away from it, metres. */
const SHADOW_DEPTH = 95;
/** The least the shadows are blurred, in texels, where the map lies wider than on foot. */
const SHADOW_LEAST_BLUR = 2.5;
/** The map's depth is kept in half floats: moved by whole 512ths of it, every depth is rounded as it was. */
const SHADOW_DEPTH_STEPS = 512;
/** What is taller than this may lose the top of its shadow from high up, metres. */
const SHADOW_TALLEST = 50;
/** How far off its own surface a shadow is asked for, metres, with the map as it lies on foot. */
const SHADOW_NORMAL_BIAS = 0.02;

/** How much nearer the haze comes in rain, and in mist, metres off its near and far ends. */
const RAIN_HAZE = { near: 26, far: 40 } as const;
/** The mist itself (`weather/mist.ts`) is what is seen: this only softens what is far off. */
const MIST_HAZE = { near: 8, far: 20 } as const;
/** The colour cloud pulls the sky, the light and the haze towards, over their own brightness. */
const CLOUD_TINT = new Color(0.9, 0.97, 1.08);

/** What the fireworks make of the sky while they last ({@link DayNight.setShowLook}). */
export interface ShowLook {
  fogNear: number;
  fogFar: number;
  /** Light there always is on everything, so faces are never lost. */
  fill: number;
  /** The bursts' light on the park, 0..1, its colour, and which way it comes from. */
  glow: number;
  readonly glowColour: Color;
  readonly from: Vector3;
}

/** How hard a burst shines on the park at its brightest. */
const SHOW_LIGHT = 1.5;

/** How much of the sun is gone before it is night: all but its very last light. */
const SUN_GONE = 0.95;

/** How dark it is by the clock, 0..1: the sun crosses the horizon in the middle of it. */
function clockNightOf(sunUp: number): number {
  return 1 - smoothstep(-0.12, 0.12, sunUp);
}

/** Which way the sun is at `time`: sunrise in the east (+X) at 0.25, noon overhead, sunset in the west. It leans north so midday shadows fall towards the camera and the park never looks flat. */
function sunAt(time: number, into: Vector3): Vector3 {
  const theta = (sunArc(time) - 0.25) * TAU;
  return into.set(Math.cos(theta), Math.sin(theta), -0.42 * Math.sin(theta) - 0.28).normalize();
}

/**
 * **Whether it is night in the park** at `time`, the one answer to it: the
 * lamps are lit and the sun is right down. By the clock that is from two
 * minutes to seven in the evening until twenty to six in the morning.
 */
export function isNightAt(time: number): boolean {
  return (time > FAIRY_LIGHT_ON || time < FAIRY_LIGHT_OFF) && clockNightOf(sunAt(time, _nightSun).y) >= SUN_GONE;
}
const _nightSun = new Vector3();

/** Dims `colour` to be no brighter than `most`, and the more it has to, the more of that one's own hue it takes. */
function noLighterThan(colour: Color, most: number): void {
  const share = brightness(MIX_B.setHex(most)) / brightness(colour);
  if (share < 1) colour.multiplyScalar(share).lerp(MIX_B, (1 - share) * 0.7);
}

function brightness({ r, g, b }: Color): number {
  return r * 0.3 + g * 0.55 + b * 0.15;
}

/** Moves `point` along `axis` to the nearest whole number of `step`s. */
function toStep(point: Vector3, axis: Readonly<Vector3>, step: number): void {
  const at = point.dot(axis);
  point.addScaledVector(axis, Math.round(at / step) * step - at);
}

/**
 * Where {@link DayNight.applyNapNightSky} parks the moon on screen — a fixed
 * azimuth/altitude, not the real midnight moon's own position.
 *
 * The real deep-night moon sits close enough to overhead that
 * `Sky.directionToScreen`'s orthographic cheat puts it right at the top edge
 * of the frame — reasonable outdoors, where there is a whole park under it,
 * but cramped seen through one bedroom's own wall line. `0` azimuth centres
 * it on the camera's fixed view axis; the altitude was picked (not derived)
 * for a "comfortably high in the sky" screen position, the same kind of
 * placement `Hotel.ts`'s old hand-built moon aimed for.
 */
const NAP_MOON_AZIMUTH = 0;
const NAP_MOON_ALTITUDE = 0.85;

export class DayNight implements GameSystem {
  readonly name = 'dayNight';

  /**
   * Whichever of the sun and the moon is up, and it casts the park's shadows:
   * one shadow map serves them both. They change places with {@link otherLight}
   * as they pass each other at the horizon, where each gives half its light and
   * the shadow has faded to nothing. Before July 2026 this light alone was
   * flipped across the sky at full strength, and every shadow swung with it.
   */
  readonly keyLight: DirectionalLight;
  /** The one that is down, still or already glowing at dusk and dawn. Casts nothing. */
  private readonly otherLight: DirectionalLight;
  /** Whether {@link keyLight} is the moon now. */
  private moonIsKey = false;
  /** The cool opposite fill. Casts nothing; colours the shadow side. */
  readonly fillLight: DirectionalLight;
  readonly ambientLight: HemisphereLight;

  /**
   * Normalised clock. 0 = midnight, 0.25 = sunrise, 0.5 = noon, 0.75 = sunset.
   *
   * Seeded from the store rather than from `DAY_START_TIME` directly, which is
   * what makes the park clock survive a save: `update()` already pushes the
   * time *into* the store every frame, so reading the initial value back out
   * of it closes the loop with no plumbing through `World` or `Game`. A fresh
   * game is unchanged — `createInitialState()` seeds the store with
   * `DAY_START_TIME`, so the two agree by construction.
   */
  private time = gameStore.get().world.timeOfDay;
  private days = gameStore.get().world.dayCount;
  private nightFactorValue = 0;
  private clockNightValue = 0;
  private lightsOnValue = false;
  private paused = false;
  /**
   * How far towards {@link SPACE_KEY} the sky is blended. 0 in the park.
   *
   * Set by whatever is climbing — the ferris wheel — and by nothing else. It is
   * a **look** override and nothing more: it never touches {@link time},
   * {@link days} or the store, so a ride to space and back cannot move the park
   * clock by a second or put anything in the save. Whoever raises it owns
   * putting it back to zero, including when a child quits half way up.
   */
  private spaceFactorValue = 0;
  /**
   * True while the player is indoors under a ceiling (`Building.
   * playerInRoofedInterior`, item 18). The sun stops moving and stops
   * shining the moment this flips on — see `update`.
   */
  private indoors = false;
  /**
   * True while a hotel nap is running (`Hotel.isNapping`). See
   * {@link setNapSkyOverride}.
   */
  private napSkyOverrideActive = false;
  /**
   * {@link napSkyOverrideActive}, as it stood at the *previous* indoor frame —
   * so `update` can tell "the nap just ended" (true → false) apart from every
   * other frame the override is off. See the false-edge repaint in `update`.
   */
  private napSkyOverrideWasActive = false;

  /** World-space direction *towards* the sun. Always the true sun, day or night. */
  private readonly sunDirection = new Vector3(0, 1, 0);
  /** World-space direction *towards* the moon — the sun's, reflected. */
  private readonly moonDirection = new Vector3(0, -1, 0);
  private readonly fogColour = new Color();
  /** The fog as this last set it, before any camera's fitting, and how much a climb may push it out. */
  private fogSet: Fog | null = null;
  private fogBaseNear = FOG_NEAR;
  private fogBaseFar = FOG_FAR;
  private fogClimbWeight = 0;
  /**
   * Scratch sun direction for {@link applyWakeSky}, kept deliberately separate
   * from {@link sunDirection} — see that method's own doc comment.
   */
  private readonly wakeSunDirection = new Vector3(0, 1, 0);

  private readonly scene: Scene;
  private readonly sky: Sky;
  /** Draws the sun's shadow map only when something in it changed. See {@link SunShadowCache}. */
  private readonly shadowCache: SunShadowCache;
  /** Where the shadow frustum is centred, and the sun it was placed for. See `followPlayer`. */
  private readonly shadowCentre = new Vector3();
  private readonly placedSunDirection = new Vector3();
  private shadowPlaced = false;
  /** Where the map lies for a view that is not the walking one. See {@link fitShadowsTo}. */
  private readonly shadowBox: ShadowBox = { centre: new Vector3(), half: SHADOW_AREA };
  /** How soft the weather has the shadows, in texels of the map as it lies on foot. */
  private shadowRadius: number = SHADOW_CLEAR.radius;
  /** Whether {@link SunShadowCache} owns the sun's map. Off, everything below is exactly as it was before step 12. */
  private shadowCacheOn = false;

  constructor(
    scene: Scene,
    sky: Sky,
  ) {
    this.scene = scene;
    this.sky = sky;
    this.keyLight = new DirectionalLight(PALETTE.sunDay, 2.2);
    this.keyLight.castShadow = true;
    // One notch down on a modest phone: the shadow pass is fill-rate bound, and
    // VSM's blur hides most of what the resolution loses.
    const shadowSize = shadowMapSize();
    this.keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    // The blur's halfway picture, as three makes it (`WebGLShadowMap`'s
    // `VSMPass`) but without the depth buffer it never reads: 16 MB of a
    // phone's graphics memory at 2048².
    this.keyLight.shadow.mapPass = new WebGLRenderTarget(shadowSize, shadowSize, {
      format: RGFormat,
      type: HalfFloatType,
      depthBuffer: false,
    });
    const shadowCamera = this.keyLight.shadow.camera;
    shadowCamera.left = -SHADOW_AREA;
    shadowCamera.right = SHADOW_AREA;
    shadowCamera.top = SHADOW_AREA;
    shadowCamera.bottom = -SHADOW_AREA;
    shadowCamera.near = 1;
    shadowCamera.far = 2 * SHADOW_DEPTH;
    shadowCamera.updateProjectionMatrix();
    // Tuned against the chunky, mostly-convex park geometry: enough blur for
    // soft edges without letting light bleed through the wooden walls (VSM's
    // one weakness).
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = SHADOW_NORMAL_BIAS;
    this.keyLight.shadow.radius = SHADOW_CLEAR.radius;
    this.keyLight.shadow.blurSamples = 10;
    scene.add(this.keyLight, this.keyLight.target);
    this.shadowCache = new SunShadowCache(this.keyLight, scene);

    // No shadow camera to keep by her, so its target stays at the origin and only its direction changes.
    this.otherLight = new DirectionalLight(PALETTE.moon, 0);
    this.otherLight.castShadow = false;
    scene.add(this.otherLight, this.otherLight.target);

    // The cool opposite fill (ART_DIRECTION.md §6). It shines from the far side
    // of the sun and slightly above, never casts a shadow, and exists purely so
    // the toon ramp's shadow band keeps a colour temperature instead of sinking
    // into the hemisphere's green ground bounce.
    this.fillLight = new DirectionalLight(PALETTE.skyDayBottom, 0.5);
    this.fillLight.castShadow = false;
    scene.add(this.fillLight);

    this.ambientLight = new HemisphereLight(PALETTE.ambientDay, PALETTE.grass, 1.1);
    scene.add(this.ambientLight);

    // The park's lights have to reach the viewmodel pass as well as the world
    // pass. three.js skips every object the camera's layers exclude and a light
    // is an object, so without this the ferris wheel's car — drawn a second
    // time on VIEWMODEL_LAYER, over the top of everything — comes out pure
    // black. See VIEWMODEL_LAYER's own note.
    for (const light of [this.keyLight, this.otherLight, this.fillLight, this.ambientLight]) {
      light.layers.enable(VIEWMODEL_LAYER);
    }

    // One look applied before the first frame, so nothing is ever drawn
    // against an unwritten sky. `Sky`'s own view starts level and unturned,
    // which is exactly right for a park that has not been ridden yet.
    this.applyLook(this.time);
  }

  /**
   * 0 in broad daylight, 1 in the middle of the night — **and 1 in space**,
   * whatever the clock says.
   *
   * That is not a side effect to work around, it is the good half of the idea.
   * `World` fans this out to the lamp posts, the fairy lights, the tree lights,
   * the fireflies, the fountain glow and the train, so as the wheel climbs and
   * the sky darkens, the whole park lights up underneath the child — for free,
   * and in exactly the right order.
   */
  get nightFactor(): number {
    return this.nightFactorValue;
  }

  /** How dark it is down in the park by the clock alone, wherever the sky is taken. */
  get clockNight(): number {
    return this.clockNightValue;
  }

  /** How far towards space the sky is taken. See {@link setSpaceFactor}. */
  get spaceFactor(): number {
    return this.spaceFactorValue;
  }

  /**
   * Takes the sky past night, towards space. 0 is the park, 1 is up there.
   *
   * Drive it from a climb's own progress. Everything follows from this one
   * number: the sky flattens to {@link SPACE_KEY}'s indigo, the stars come out
   * (they are the park's own stars — the same field, faded up by
   * {@link nightFactor}, so the transition is continuous rather than a swap),
   * the fog is pushed out instead of pulled in, the sun and moon discs fade
   * off, and the park below lights itself up.
   *
   * Ride in the afternoon and the climb *is* a sunset, fast-forwarded, because
   * that is what walking the keyframe table towards night looks like. Ride at
   * midnight and you are most of the way there already and space arrives
   * sooner. Both are correct, and neither had to be written.
   *
   * **Put it back to zero when the climb ends** — including when a child quits
   * half way up. Nothing here does that for you: this is a look override with
   * no notion of a ride.
   */
  setSpaceFactor(value: number): void {
    this.spaceFactorValue = clamp01(value);
  }

  /** True once the fairy lights have switched on for the evening. */
  get lightsOn(): boolean {
    return this.lightsOnValue;
  }

  get timeOfDay(): number {
    return this.time;
  }

  /** Whether it is night now, by the clock: see {@link isNightAt}. */
  get isNight(): boolean {
    return isNightAt(this.time);
  }

  /**
   * **Stops the time of day where it is, and lets it go on from there** (the
   * fireworks: Jim, 29 Dec 2026, *"time shouldn't pass during the display"*).
   * Only the clock: everything in the park goes on moving, the weather too.
   */
  holdClock(held: boolean): void {
    this.clockHeld = held;
  }
  private clockHeld = false;

  /**
   * World-space direction *towards* the sun — the real sun, even at night when
   * it is below the horizon and lighting nothing. (It used to be flipped to
   * point at the moon after dark; {@link moonDirectionVector} is that now.)
   */
  get sunDirectionVector(): Readonly<Vector3> {
    return this.sunDirection;
  }

  /** Towards whichever of the two is up, whose shadows they are. */
  get castingFrom(): Readonly<Vector3> {
    return this.moonIsKey ? this.moonDirection : this.sunDirection;
  }

  /** The sun's light, and the moon's, whichever of the two each is now. */
  get sunLight(): DirectionalLight {
    return this.moonIsKey ? this.otherLight : this.keyLight;
  }

  get moonLight(): DirectionalLight {
    return this.moonIsKey ? this.keyLight : this.otherLight;
  }

  /** World-space direction *towards* the moon. The sun's, reflected. */
  get moonDirectionVector(): Readonly<Vector3> {
    return this.moonDirection;
  }

  /** Jump the clock, e.g. from a debug key or a cutscene. */
  setTimeOfDay(time: number): void {
    this.time = ((time % 1) + 1) % 1;
  }

  /**
   * **Tomorrow morning** — the "Next day" button's clock, and the one owner of
   * what that means: the day count goes up by one, and the time is
   * `DAY_START_TIME`, the morning a brand-new game begins on. Always the *next*
   * day, whatever the hour now: a child who presses "Next day" at breakfast
   * time wakes up on tomorrow's, not on today's again.
   *
   * Written straight into the store as well as here, so a save taken on the
   * very next frame already has the new day in it.
   */
  advanceToNextMorning(): void {
    this.days += 1;
    this.time = DAY_START_TIME;
    gameStore.setTimeOfDay(this.time, this.days, this.lightsOnValue);
  }

  /** How many days have passed since the game began — the store's `dayCount`. */
  get dayCount(): number {
    return this.days;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  /**
   * Told once a frame by `World`, from `Building.playerInRoofedInterior`.
   *
   * The building's interior is a separate continuum from the park (item 30c)
   * and keeps its own constant lighting (item 18): the sun, its fill light and
   * the sky's ambient all switch off rather than tracking the player in there,
   * so nothing here casts a shadow indoors and nothing about the look changes
   * with the time of day. `InteriorLighting` takes over instead. Stepping out
   * onto the roof — genuinely outdoors — clears this straight back to normal.
   */
  setIndoors(indoors: boolean): void {
    this.indoors = indoors;
  }

  /**
   * **The sky for the fireworks** (`world/fireworks/`, issue #1043): while a
   * look is set the sky is the park's own, clouds and all, but never lighter than
   * at midnight, so a burst shows at dusk and at first light too; the haze is
   * pushed out to `fogNear`/`fogFar`, and `glow` of `glowColour` lights the
   * park. `null` gives it back as it was. The object is read every frame, so
   * the show writes into one it keeps.
   */
  setShowLook(look: Readonly<ShowLook> | null): void {
    this.showLook = look;
  }

  private showLook: Readonly<ShowLook> | null = null;

  /** The weather (`weather/weather.ts`), read live every frame: the sky, the lights, the shadows and the haze all follow it. */
  setWeather(weather: Weather): void {
    this.weather = weather.mix;
    this.weatherNow = weather;
  }

  /** The colour of the haze now. Read only. */
  readonly haze = new Color();
  private weatherNow: Weather | null = null;
  private weather: Readonly<WeatherMix> = { sun: 0, cloud: 0, mist: 0, rain: 0, wet: 0, snow: 0, lying: 0 };

  /**
   * Told once a frame by `World`, from `Hotel.isNapping`.
   *
   * PR #279's follow-up (Jim, 18 Aug 2026): *"while sleeping, the sky
   * background outside the room doesn't look like nighttime at all... it
   * should use the same sky shader as the park outside uses, but with
   * nighttime uniforms."* Every hotel room is open-topped precisely so the
   * iso camera can see over the wall line (`Hotel.buildRoomShell`'s own
   * comment), which means the shared {@link Sky} backdrop is *already*
   * visible there, the exact same way it is above the park's own treeline —
   * nothing has to be drawn to reveal it, only driven correctly. The bug was
   * never a missing view, only a frozen one: {@link update} skips
   * {@link applyLook} entirely while indoors (see below), so the backdrop
   * simply keeps whatever look it had the instant she walked in, which is
   * why a daytime nap showed a daytime sky through an ostensibly night-time
   * room.
   *
   * **A sky-only override, deliberately not a second `setIndoors`.** The sun,
   * the shadows, `nightFactor` (which the park's own lamps, fireflies and
   * fountain glow key off of) and the real clock must all stay exactly as
   * they are while she naps — a room three metres across going dark at noon
   * must not turn the whole *park*'s lamps on. So this flag only ever
   * reaches {@link applyLook}'s sky-uniform lines, called with a fixed deep
   * night rather than the real clock, and never the light-rig or
   * `nightFactorValue` side of that same method — see `update`'s own
   * `napSkyOverrideActive` branch.
   */
  setNapSkyOverride(active: boolean): void {
    this.napSkyOverrideActive = active;
  }

  /** Human-readable clock for the HUD, e.g. "14:35". */
  formatClock(): string {
    const totalMinutes = Math.floor(this.time * 24 * 60);
    const hours = Math.floor(totalMinutes / 60) % 24;
    const minutes = totalMinutes % 60;
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
  }

  /**
   * Hands the sun's shadow pass to {@link SunShadowCache}. Until this is
   * called nothing draws the sun's map, so `Game` calls it as soon as the
   * renderer and the world both exist.
   */
  installShadowCache(renderer: WebGLRenderer): void {
    if (!sunShadowCacheRequested()) return;
    this.shadowCache.install(renderer);
    this.shadowCacheOn = true;
  }

  /** What the shadow cache did on the last frame and in total; for `?perf=1` and checks. */
  shadowStats(): Readonly<SunShadowStats> {
    return this.shadowCache.stats();
  }

  /** Whether {@link SunShadowCache} draws the sun's map in this game (see `sunShadowCacheRequested`). */
  get shadowCacheEnabled(): boolean {
    return this.shadowCacheOn;
  }

  /**
   * The cache's map against three's own pass, on the next frame the sun is
   * drawn — for checks and harnesses. See {@link SunShadowCache.audit}.
   */
  auditShadowCache(): Promise<SunShadowAudit> {
    if (!this.shadowCacheOn) return Promise.reject(new Error('the sun shadow cache is not drawing the sun in this game (open the page with ?shadowCache=1)'));
    return this.shadowCache.audit();
  }

  update(context: FrameContext): void {
    if (!this.paused && !this.clockHeld) {
      this.time += context.dt / DAY_LENGTH_SECONDS;
      while (this.time >= 1) {
        this.time -= 1;
        this.days += 1;
      }
    }

    // The clock itself always keeps running — the park outside must be
    // exactly the right time of day the instant the player steps back out —
    // but while indoors none of that is allowed to touch the actual lights:
    // no sun position, no shadow camera chasing the player, no colour drift.
    // Simply not visible is enough: an invisible light contributes nothing to
    // either the lit scene or the shadow pass, and needs no further per-frame
    // work (see `InteriorLighting`, which is what lights the room instead).
    this.keyLight.visible = !this.indoors;
    this.otherLight.visible = !this.indoors;
    this.fillLight.visible = !this.indoors;
    this.ambientLight.visible = !this.indoors;

    if (!this.indoors) {
      this.applyLook(this.time);
      if (this.showLook) this.applyShowLook(this.showLook);
      this.followPlayer(context.playerPosition);
    } else {
      // The sky-only exception to "nothing about the look changes indoors" —
      // see `setNapSkyOverride`'s own doc comment for why this is safe to run
      // even though everything else this branch touches stays frozen.
      if (this.napSkyOverrideActive) {
        this.applyNapNightSky();
      } else if (this.napSkyOverrideWasActive) {
        // False-edge: the nap just ended but she is still in the room. With
        // neither branch of `if (!this.indoors)` / `napSkyOverrideActive` now
        // true, nothing else in this method would touch the sky quad again —
        // it would hold last frame's painted-black-midnight look indefinitely,
        // exactly as frozen as the pre-#279 "daytime sky at night" bug this PR
        // fixed, just with the two times swapped. See {@link applyWakeSky} for
        // why this calls that rather than the full `applyLook`.
        this.applyWakeSky(this.time);
      }
      this.napSkyOverrideWasActive = this.napSkyOverrideActive;

      // Fog is the one thing in this method that is *not* a light, so it does
      // not switch off with them — and `scene.fog` is shared, so whatever the
      // park was last set to follows the player indoors. That never showed
      // before, because night fog only reached full 96 m out and no room is
      // that big. Now that midnight fog closes at 50 m it would hang a dark
      // haze across the far end of the castle's floors, so the interior is
      // given the open daytime distances explicitly. Its own constant lighting
      // is `InteriorLighting`'s job; this is the same idea for depth.
      const fog = this.scene.fog;
      if (fog instanceof Fog) {
        fog.near = FOG_NEAR;
        fog.far = FOG_FAR;
        this.noteFog(fog, 0);
      }
    }
    this.sky.setTime(context.elapsed, this.time);

    gameStore.setTimeOfDay(this.time, this.days, this.lightsOnValue);
  }

  /**
   * **Fits the haze to `camera`, immediately before the park is drawn through
   * it** (`Game.noteView`, the hotel telly). A camera that has climbed sees
   * much further than the follow camera the park's fog is set for, and gets
   * the haze pushed out with its view (`heightFog.ts`), as far as `aloft`
   * says, 0 to 1; the follow camera of a girl on foot — 0 — and every camera
   * near the ground get the fog exactly as the clock set it. Never nearer than that, and by night not pushed at all.
   *
   * Only ever writes the fog this set itself: a scene given a fog of its own
   * (the bus journey's) is left alone.
   */
  fitFogTo(camera: Camera, aloft: number): void {
    const fog = this.scene.fog;
    if (!(fog instanceof Fog) || fog !== this.fogSet) return;
    let near = this.fogBaseNear;
    let far = this.fogBaseFar;
    const weight = this.fogClimbWeight * aloft;
    if (weight > 0) {
      const e = camera.matrixWorld.elements;
      const haze = hazeForEye(Math.hypot(e[12] as number, (e[13] as number) - PLANET_CENTRE_WORLD_Y, e[14] as number));
      near += Math.max(0, haze.near - near) * weight;
      far += Math.max(0, haze.far - far) * weight;
    }
    fog.near = near;
    fog.far = far;
  }

  /**
   * **Lays the shadow map where `camera` will see it, immediately before the
   * park is drawn through it.** Round her for the follow camera of a girl on
   * foot (`aloft` 0); over the ground in the picture for any other
   * (`shadowBox.ts`), as far as `aloft` says.
   */
  fitShadowsTo(camera: PerspectiveCamera, aloft: number): void {
    if (this.shadowCacheOn || this.indoors) return;
    const { shadow, target, position } = this.keyLight;
    const sun = this.castingFrom;
    const centre = target.position.copy(this.shadowCentre);
    let half = SHADOW_AREA;
    let towards = SHADOW_DEPTH;
    let beyond = SHADOW_DEPTH;
    if (aloft > 0) {
      const box = this.shadowBox;
      fitShadowBox(camera, box);
      half = lerp(SHADOW_AREA, box.half, aloft);
      centre.lerp(box.centre, aloft);
      // Deep enough for the ground in the picture, which is no further from
      // the middle than the box is wide, and for what stands tall between it
      // and a low sun. No deeper: the deeper it is, the less near things are
      // told apart, and the shade of her own hat is lost from her face.
      const rise = Math.max(Math.abs(sun.y), 0.05);
      const across = half * Math.sqrt(1 - rise * rise);
      towards = MathUtils.clamp(across + SHADOW_TALLEST / rise, SHADOW_DEPTH, (SHADOW_DEPTH * half) / SHADOW_AREA);
      beyond = Math.max(across, SHADOW_DEPTH);
      // In whole texels across the light, and in whole steps of what the map can
      // tell apart along it, so nothing crawls as the view turns.
      shadowAxisX.set(sun.z, 0, -sun.x);
      if (shadowAxisX.lengthSq() < 1e-8) shadowAxisX.set(1, 0, 0);
      shadowAxisX.normalize();
      shadowAxisY.crossVectors(sun, shadowAxisX);
      const texel = (2 * half) / shadow.mapSize.x;
      toStep(centre, shadowAxisX, texel);
      toStep(centre, shadowAxisY, texel);
      toStep(centre, sun, (towards + beyond) / SHADOW_DEPTH_STEPS);
    }
    target.updateMatrixWorld();
    position.copy(centre).addScaledVector(sun, towards);
    this.keyLight.updateMatrixWorld();
    // As soft, and as far off what throws it, in metres, however wide the map lies.
    // Never crisper than {@link SHADOW_LEAST_BLUR} once it lies wide, or its texels show.
    const wide = Math.min(half / SHADOW_AREA - 1, 1);
    shadow.radius = Math.max(lerp(Math.min(this.shadowRadius, SHADOW_LEAST_BLUR), SHADOW_LEAST_BLUR, wide), (this.shadowRadius * SHADOW_AREA) / half);
    shadow.normalBias = (SHADOW_NORMAL_BIAS * half) / SHADOW_AREA;
    const lens = shadow.camera;
    if (lens.right === half && lens.far === towards + beyond) return;
    lens.left = lens.bottom = -half;
    lens.right = lens.top = half;
    lens.far = towards + beyond;
    lens.updateProjectionMatrix();
  }

  private noteFog(fog: Fog, climbWeight: number): void {
    this.fogSet = fog;
    this.fogBaseNear = fog.near;
    this.fogBaseFar = fog.far;
    this.fogClimbWeight = climbWeight;
  }

  // ------------------------------------------------------------- internals

  /**
   * Paints the shared {@link Sky} backdrop as a fixed deep night — the same
   * colours and star strength {@link SKY_KEYS}' `t: 0` key gives the park at
   * midnight, reused rather than re-invented so there is exactly one place
   * that decides what "night" looks like.
   *
   * **Touches only the sky quad's own uniforms.** Not {@link sunDirection},
   * not {@link moonDirection}, not {@link nightFactorValue} (the number the
   * park's lamps, fireflies, fountain glow and train key off of), not the
   * real clock, and none of the four world lights — all of those stay
   * exactly where the real outdoor time of day left them, because a nap in
   * one small room must not turn the whole park's evening lighting on at
   * noon. Called only from {@link update}, only while
   * {@link napSkyOverrideActive} and {@link indoors} are both true.
   */
  private applyNapNightSky(): void {
    const look = SKY_KEYS[0] as SkyKey; // t: 0, "deep night"
    const uniforms = this.sky.uniforms;
    (uniforms.uTopColour as { value: Color }).value.setHex(look.top);
    (uniforms.uBottomColour as { value: Color }).value.setHex(look.bottom);
    (uniforms.uHorizonColour as { value: Color }).value.setHex(look.horizon);
    (uniforms.uHorizonStrength as { value: number }).value = look.horizonStrength;
    // Full night's own star strength (`smoothstep(0.35, 0.85, nightFactor)`
    // saturates at 1 for any `nightFactor` at or past 0.85, which deep
    // night's own 1.0 comfortably is) — spelled out here rather than reusing
    // `nightFactorValue`, which this method deliberately never touches.
    (uniforms.uStarStrength as { value: number }).value = 1;
    this.sky.setSpace(0);

    (uniforms.uSunVisible as { value: number }).value = 0;
    const moonPosition = (uniforms.uMoonPosition as { value: Vector2 }).value;
    this.sky.directionToScreen(NAP_MOON_AZIMUTH, NAP_MOON_ALTITUDE, moonPosition);
    (uniforms.uMoonVisible as { value: number }).value = 1;
  }

  /**
   * QA on PR #279 (18 Aug 2026): after a nap ends naturally and the room's
   * lighting fully restores, the sky above the wall stayed stuck on
   * {@link applyNapNightSky}'s full starry midnight indefinitely — moon
   * uniform still on, colours still exactly night values — for as long as she
   * stayed in the room. Root cause: {@link update} only ever paints the sky
   * while `!indoors` (the every-frame path) or while `indoors &&
   * napSkyOverrideActive` ({@link applyNapNightSky}); the frame the override
   * clears but she has not stepped back outside, *neither* branch runs, so
   * whatever was last painted — night — simply holds.
   *
   * Called exactly once, on that false edge (see `update`'s
   * `napSkyOverrideWasActive` branch), to repaint the sky quad from the real
   * current time of day, same as stepping outside would.
   *
   * **Still sky-only, same rule as {@link applyNapNightSky}.** Deliberately
   * recomputes the sun direction, altitude, look and night factor into local
   * variables — never reading or writing {@link sunDirection},
   * {@link moonDirection} or {@link nightFactorValue} — because those three
   * are themselves frozen at whatever `applyLook` last wrote *before* she
   * walked in (see `update`'s `!indoors` gate), which is stale by however
   * long the nap ran. Reading them here would paint the sky at the wrong
   * hour; writing them would leak the real elapsed time into
   * {@link nightFactorValue}, which is exactly the "a three-metre bedroom
   * must not turn the whole park's evening lighting on" leak
   * `setNapSkyOverride`'s own doc comment warns against — `nightFactorValue`
   * is what `World` fans out to the park's lamps, fireflies and fountain
   * glow every frame regardless of indoor state, and none of that may react
   * to a nap. The light rig and fog are left alone for the same reason (and
   * the fog is overwritten unconditionally by `update`'s own indoor fog fix
   * immediately after this returns).
   */
  private applyWakeSky(time: number): void {
    const sunDirection = sunAt(time, this.wakeSunDirection);
    const altitude = Math.asin(clamp(sunDirection.y, -1, 1));
    const nightFactor = Math.max(clockNightOf(sunDirection.y), this.spaceFactorValue);

    const sky = weathered(sampleSkyKeys(time), this.weather);
    const look = this.spaceFactorValue > 0 ? mixKeys(sky, SPACE_KEY, this.spaceFactorValue) : sky;

    this.paintSkyQuad(sunDirection, altitude, look, nightFactor);
  }

  /**
   * Keeps the shadow frustum centred on the action rather than the origin —
   * **in steps, not continuously** (120 fps plan, step 12). Every move of the
   * light redraws the whole static shadow cache ({@link SunShadowCache}), so
   * the light moves only when it has to:
   *
   * - **she has moved {@link SHADOW_RECENTRE_DISTANCE}** across the light's
   *   view from the frustum's centre. 26 m of frustum either side, so she is
   *   never nearer its edge than 24 m; at full speed (7.4 m/s) that is under
   *   four steps a second;
   * - **the sun has swung far enough to move a shadow** —
   *   {@link SUN_STEP_TOLERANCE} at the tip of a {@link SUN_STEP_HEIGHT}-tall
   *   thing, about a texel of the 2048² map, which VSM's blur spreads over
   *   three. The day is 180 s long, so at noon that is ~4 steps a second and
   *   in the low morning sun many more; each is one cache redraw, against the
   *   120 a second this used to cost.
   *
   * The centre is snapped to the shadow map's texel grid in the light's own
   * frame, so a re-centre with the sun unchanged rasterises every static edge
   * onto exactly the texels it had — no shimmer as she walks.
   */
  private followPlayer(playerPosition: Vector3): void {
    const sun = this.castingFrom;
    if (!this.shadowCacheOn) {
      // Three's own pass redraws the map every frame: {@link fitShadowsTo} places it for each draw.
      this.shadowCentre.copy(playerPosition);
      return;
    }
    // Distance across the light's view, not along it: the frustum is 190 m
    // deep, so a jump or a climb never needs it to move; walking sideways to
    // the sun does.
    shadowOffset.subVectors(playerPosition, this.shadowCentre);
    const across = shadowOffset.dot(shadowAxisX) ** 2 + shadowOffset.dot(shadowAxisY) ** 2;
    const far = across > SHADOW_RECENTRE_DISTANCE * SHADOW_RECENTRE_DISTANCE;
    if (this.shadowPlaced && !far && !sunStepNeeded(this.placedSunDirection, sun)) return;

    // The light's frame, as `Object3D.lookAt` builds it for the shadow camera
    // (z towards the light, x = up × z, y = z × x).
    const z = sun;
    shadowAxisX.set(z.z, 0, -z.x);
    if (shadowAxisX.lengthSq() < 1e-8) shadowAxisX.set(1, 0, 0);
    shadowAxisX.normalize();
    shadowAxisY.crossVectors(z, shadowAxisX);
    const texel = (2 * SHADOW_AREA) / this.keyLight.shadow.mapSize.x;
    const u = playerPosition.dot(shadowAxisX);
    const v = playerPosition.dot(shadowAxisY);
    this.shadowCentre
      .copy(playerPosition)
      .addScaledVector(shadowAxisX, Math.round(u / texel) * texel - u)
      .addScaledVector(shadowAxisY, Math.round(v / texel) * texel - v);
    this.placedSunDirection.copy(sun);
    this.shadowPlaced = true;

    this.keyLight.target.position.copy(this.shadowCentre);
    this.keyLight.target.updateMatrixWorld();
    this.keyLight.position
      .copy(this.shadowCentre)
      .addScaledVector(sun, 95);
    this.keyLight.updateMatrixWorld();
  }

  /**
   * No longer takes the camera's forward vector: where the sun and moon land
   * on screen is now `Sky`'s to answer, because the star field has to be
   * answered the same way (`Sky.setView`). `FrameContext.cameraForward` stays
   * exactly what it was — the *isometric* rig's ground-plane forward, which is
   * what `Fireflies` and `TreeLights` billboard against — and is deliberately
   * not repointed at the ride camera, which would tip both of them over.
   */
  private applyLook(time: number): void {
    // --- sun position ----------------------------------------------------
    sunAt(time, this.sunDirection);

    const altitude = Math.asin(clamp(this.sunDirection.y, -1, 1));
    // Two different nights, and they are not interchangeable. `clockNight` is
    // how dark it actually is down there, and is what the *fog distances* are
    // built from — space then pushes those the other way. `nightFactorValue`
    // is how dark the sky is being asked to look, space included, and is what
    // the park's lights come on by. See `setSpaceFactor`.
    const clockNight = clockNightOf(this.sunDirection.y);
    this.clockNightValue = clockNight;
    this.nightFactorValue = Math.max(clockNight, this.spaceFactorValue);

    // Hysteresis on the fairy lights so they don't flicker around the
    // threshold at dusk.
    if (!this.lightsOnValue && (time > FAIRY_LIGHT_ON || time < FAIRY_LIGHT_OFF)) {
      this.lightsOnValue = true;
    } else if (this.lightsOnValue && time > FAIRY_LIGHT_OFF && time < FAIRY_LIGHT_ON) {
      this.lightsOnValue = false;
    }

    // --- interpolate the look table --------------------------------------
    //
    // The one seam. Everything below this line — the sky uniforms, the star
    // strength, the two discs, all four lights, the fog — is decided from
    // `look` and nothing else, which is exactly why space can be one more
    // keyframe blended in here rather than a second lighting rig.
    const sky = weathered(sampleSkyKeys(time), this.weather);
    const look = this.spaceFactorValue > 0 ? mixKeys(sky, SPACE_KEY, this.spaceFactorValue) : sky;

    this.paintSkyQuad(this.sunDirection, altitude, look, this.nightFactorValue);

    // --- lights ----------------------------------------------------------
    // The sun and the moon cross-fade through the horizon, in **mirrored**
    // windows — `moonUp` is `1 - sunUp` by construction. That matters: the
    // first version of this used two narrow offset windows, and measuring the
    // whole day's light curve showed that for the few seconds either side of
    // sunrise and sunset *neither* light was contributing, so the park went
    // briefly flat and ambient-only. Mirrored windows mean the two always sum
    // to one light's worth. For those few seconds both are lit at part
    // strength, from opposite sides — which is exactly what dusk looks like
    // with the moon already up.
    const sunUp = smoothstep(-0.12, 0.12, this.sunDirection.y);
    const moonUp = 1 - sunUp;
    const sunStrength = look.sunIntensity * sunUp;
    const moonStrength = MOON_INTENSITY * moonUp;

    this.moonDirection.copy(this.sunDirection).negate();
    this.moonIsKey = this.sunDirection.y < 0;
    const { sunLight, moonLight } = this;
    sunLight.color.setHex(look.sun);
    sunLight.intensity = sunStrength;

    const dimmed = lerp(1, NIGHT_LIGHT, smoothstep(0, DARK_BELOW, this.sunDirection.y) * (1 - this.spaceFactorValue));
    moonLight.color.setHex(PALETTE.moon);
    moonLight.intensity = moonStrength * dimmed;
    this.otherLight.position.copy(this.moonIsKey ? this.sunDirection : this.moonDirection).multiplyScalar(120);

    // Gone by the horizon, where the two change places: see {@link keyLight}.
    const risen = smoothstep(SHADOW_GONE, SHADOW_FULL, Math.abs(this.sunDirection.y));
    const { sun, cloud, mist } = this.weather;
    const soft = Math.min(1, cloud + mist);
    const shadow = this.keyLight.shadow;
    this.shadowRadius = lerp(lerp(SHADOW_CLEAR.radius, SHADOW_SUNNY.radius, sun), SHADOW_SOFT.radius, soft);
    shadow.radius = this.shadowRadius;
    shadow.intensity = risen * lerp(lerp(SHADOW_CLEAR.strength, SHADOW_SUNNY.strength, sun), SHADOW_SOFT.strength, soft);
    this.drawShadows(risen > 0);

    // The fill sits opposite whichever of the two is actually lighting the
    // park, but still above it: straight opposite would light the ground from
    // underneath and every toy would glow along its bottom edge.
    const keyDirection = sunStrength >= moonStrength ? this.sunDirection : this.moonDirection;
    this.fillLight.position
      .set(-keyDirection.x, 0.55, -keyDirection.z);
    // From the one side to the other over the whole of dusk: in one frame, every step of `core/oneLight.ts` jumped with it.
    if (oneLook) {
      const both = Math.max(sunStrength + moonStrength, 1e-6), way = (moonStrength - sunStrength) / both;
      this.fillLight.position.set(this.sunDirection.x * way, 0.55, this.sunDirection.z * way);
    }
    this.fillLight.position
      .normalize()
      .multiplyScalar(60);
    this.fillLight.color.setHex(look.ambientSky);
    this.fillLight.intensity =
      (sunStrength + moonStrength * MOON_FILL_BOOST) * FILL_LIGHT_RATIO * dimmed;

    this.ambientLight.color.setHex(look.ambientSky);
    this.ambientLight.groundColor.setHex(look.ambientGround);
    this.ambientLight.intensity = look.ambientIntensity * dimmed;

    this.fogColour.setHex(look.fog);
    const fog = this.scene.fog;
    if (fog instanceof Fog) {
      fog.color.copy(this.fogColour);
      // ...but pulled to the night colour by `nightFactor`, not by the clock.
      //
      // Found on screen: at 03:18 the park is still pitch dark — the sun does
      // not clear the horizon until nearly 06:00 — yet the fog had already
      // interpolated two thirds of the way from midnight towards the "first
      // light" keyframe's peach, so the distance was a pale pink haze in the
      // middle of the night. The keyframe table is a *clock*, and dawn colours
      // belong to it; how dark the distance is belongs to how dark it actually
      // is. Blending here keeps both: dusk still fades through its mauve, and
      // every hour that is genuinely night gets the genuinely dark fog.
      fog.color.lerp(NIGHT_FOG, this.nightFactorValue);
      // Night pulls the fog right in, so distance falls away into the dark
      // while the ground under the lamps stays bright and legible — see
      // NIGHT_FOG_NEAR. The old 0.7/0.72 scaling put full fog 96 m out, which
      // is further than the far side of the park, so it never did anything.
      //
      // Built from `clockNight`, not `nightFactorValue`: this is the one thing
      // space must move the *opposite* way, and blending it towards night
      // first and then back out again would be a fight rather than a fade.
      // Climbing pushes fog past everything instead — see SPACE_FOG_NEAR.
      fog.near = lerp(
        lerp(FOG_NEAR, NIGHT_FOG_NEAR, clockNight),
        SPACE_FOG_NEAR,
        this.spaceFactorValue,
      );
      fog.far = lerp(
        lerp(FOG_FAR, NIGHT_FOG_FAR, clockNight),
        SPACE_FOG_FAR,
        this.spaceFactorValue,
      );
      // Rain and mist bring it nearer, by day; at night it is near already.
      const { rain, mist: misty } = this.weather;
      this.haze.copy(fog.color);
      const byDay = (1 - clockNight) * (1 - this.spaceFactorValue);
      fog.near -= (RAIN_HAZE.near * rain + MIST_HAZE.near * misty) * byDay;
      fog.far -= (RAIN_HAZE.far * rain + MIST_HAZE.far * misty) * byDay;
      // What a climbing camera may push it out to: all of it by day, none at
      // night — see `fitFogTo`.
      this.noteFog(fog, 1 - clockNight);
    }
  }

  /**
   * Whether the shadow map is drawn. Freezing it (rather than clearing
   * `castShadow`, which changes three.js's light counts and recompiles every
   * material in the park) skips the pass outright. Never frozen before the first
   * map exists, or the shader would sample a texture that was never created:
   * {@link SunShadowCache}, which draws it, never skips that one either.
   */
  private drawShadows(on: boolean): void {
    if (this.shadowCacheOn) this.shadowCache.active = on;
    else this.keyLight.shadow.autoUpdate = on || this.keyLight.shadow.map === null;
  }

  /** The fireworks' own sky, haze and light, over the look just applied — see {@link setShowLook}. */
  private applyShowLook(look: Readonly<ShowLook>): void {
    const midnight = SKY_KEYS[0] as SkyKey;
    const uniforms = this.sky.uniforms;
    noLighterThan((uniforms.uTopColour as { value: Color }).value, midnight.top);
    noLighterThan((uniforms.uBottomColour as { value: Color }).value, midnight.bottom);
    noLighterThan((uniforms.uHorizonColour as { value: Color }).value, midnight.horizon);
    const fog = this.scene.fog;
    if (fog instanceof Fog) {
      noLighterThan(fog.color, midnight.fog);
      fog.near = Math.max(fog.near, look.fogNear);
      fog.far = Math.max(fog.far, look.fogFar);
      this.noteFog(fog, 0);
    }
    // The moon's light comes from where the bursts are instead, and takes their colour as each one goes.
    // All of it from the light that casts nothing, or every burst would swing the park's shadows round.
    const moonStrength = this.moonLight.intensity;
    // `core/oneLight.ts` has the bursts brighten the moonlight and no more: from their side, every step jumped with each.
    if (oneLook) {
      this.otherLight.position.copy(this.moonDirection).multiplyScalar(120);
      this.otherLight.color.setHex(PALETTE.moon).lerp(look.glowColour, look.glow * 0.75);
      this.otherLight.intensity = (this.moonIsKey ? 0 : moonStrength) + look.glow * SHOW_LIGHT;
      this.ambientLight.color.lerp(look.glowColour, look.glow * 0.35);
      this.ambientLight.intensity += look.fill + look.glow * 0.22;
      return;
    }
    if (this.moonIsKey) {
      this.keyLight.intensity = 0;
      this.drawShadows(false);
    }
    this.otherLight.position.copy(look.from).multiplyScalar(120);
    this.otherLight.color.setHex(PALETTE.moon).lerp(look.glowColour, look.glow * 0.75);
    this.otherLight.intensity = moonStrength + look.glow * SHOW_LIGHT;
    this.ambientLight.color.lerp(look.glowColour, look.glow * 0.35);
    this.ambientLight.intensity += look.fill + look.glow * 0.22;
  }

  /**
   * Writes the sky quad's own uniforms — gradient, star strength, sun/moon
   * screen position and visibility — from an already-resolved sun direction,
   * altitude, look and night factor. Nothing else: no light rig, no fog, no
   * field of this class.
   *
   * Pulled out of {@link applyLook} so there is **one** place that turns
   * "a sun direction and a look" into "what's painted on the backdrop",
   * shared by the day-to-day path ({@link applyLook}, fed its own persistent
   * {@link sunDirection}/{@link nightFactorValue}) and the nap wake-up repaint
   * ({@link applyWakeSky}, fed *local* values it computes itself and never
   * stores) — see {@link applyWakeSky}'s own doc comment for why those must
   * stay two different sources of the sun direction while sharing this one
   * painting routine.
   */
  private paintSkyQuad(sunDirection: Vector3, altitude: number, look: SkyKey, nightFactor: number): void {
    const uniforms = this.sky.uniforms;
    (uniforms.uTopColour as { value: Color }).value.setHex(look.top);
    (uniforms.uBottomColour as { value: Color }).value.setHex(look.bottom);
    (uniforms.uHorizonColour as { value: Color }).value.setHex(look.horizon);
    (uniforms.uHorizonStrength as { value: number }).value = look.horizonStrength;
    (uniforms.uStarStrength as { value: number }).value = 
      smoothstep(0.35, 0.85, nightFactor) * lerp(1, 0.25, this.weather.cloud * (1 - this.spaceFactorValue));
    // How high up we are, handed to the sky unshaped. It uses it to ease off
    // the star field's horizon fade: on the ground stars fade out low so they
    // sit behind the park, and in space there is no horizon to fade towards,
    // so they go the whole way round and underfoot — a child looking down
    // through the glass floor is looking at the bottom of the sky. Jim's note
    // after riding it: "the stars need to be all around in every direction,
    // not just upwards."
    this.sky.setSpace(this.spaceFactorValue);
    if (this.weatherNow) {
      const { bow, time } = this.weatherNow;
      (uniforms.uBowAt as { value: Vector3 }).value.copy(bow.at);
      (uniforms.uDropTime as { value: number }).value = time;
      (uniforms.uBow as { value: number }).value = sunDirection.y > 0 ? bow.shown : 0;
    }

    // --- place sun and moon on screen ------------------------------------
    // `Sky` owns the mapping from "a bearing and an altitude" to "a spot on
    // the frame", because the star field has to use the same one — see
    // `Sky.setView`. Under the park's orthographic rig it is the same cheat it
    // always was (there is no true projection of something at infinity through
    // a parallel projection); under a ride's perspective camera it is the
    // camera's real field of view, and both discs then track a turning head.
    const sunAzimuth = Math.atan2(sunDirection.x, sunDirection.z);
    const perspective = this.sky.viewIsPerspective;

    const sunPosition = (uniforms.uSunPosition as { value: Vector2 }).value;
    this.sky.directionToScreen(sunAzimuth, altitude, sunPosition);
    (uniforms.uSunColour as { value: Color }).value.setHex(
      // In the east it is rising, and pink from before it is up.
      sunDirection.y > 0 || sunDirection.x > 0 ? look.sun : PALETTE.sunSet,
    );
    // Below the horizon it fades out, always. The *bearing* fade is the
    // orthographic cheat's own safety rail: with no field of view, a disc more
    // than about 83° off axis has nowhere sensible to be drawn and would wrap
    // across the frame. A real projection has no such problem — a disc behind
    // you simply lands far outside the quad and is not drawn, while its bloom
    // keeps contributing the faint off-frame glow that is actually correct.
    const sunBearingFade = perspective
      ? 1
      : smoothstep(1.45, 0.85, Math.abs(angleDelta(this.sky.viewYaw, sunAzimuth)));
    // Both discs fade off as space comes in. They are painted *into the sky
    // quad*, which is drawn before the world and behind everything in it — so
    // in space they would sit behind the ferris wheel's own 3D Moon and the
    // whole Earth, which reads as a bug rather than as astronomy. Up there the
    // show owns the sky; down here nothing changes, because this is 1.
    // Cloud covers them both the same way.
    const inSky = (1 - this.spaceFactorValue) * (1 - 0.94 * Math.min(1, this.weather.cloud));
    (uniforms.uSunVisible as { value: number }).value =
      inSky * sunBearingFade * smoothstep(-0.14, 0.05, sunDirection.y);

    const moonAzimuth = sunAzimuth + Math.PI;
    const moonPosition = (uniforms.uMoonPosition as { value: Vector2 }).value;
    this.sky.directionToScreen(moonAzimuth, -altitude, moonPosition);
    const moonBearingFade = perspective
      ? 1
      : smoothstep(1.45, 0.85, Math.abs(angleDelta(this.sky.viewYaw, moonAzimuth)));
    (uniforms.uMoonVisible as { value: number }).value =
      inSky * moonBearingFade * smoothstep(0.02, 0.2, -sunDirection.y);
  }
}

/** Interpolates the keyframe table at `time`, wrapping around midnight. */
function sampleSkyKeys(time: number): SkyKey {
  const count = SKY_KEYS.length;
  let index = count - 1;
  for (let i = 0; i < count; i += 1) {
    const key = SKY_KEYS[i] as SkyKey;
    if (key.t <= time) index = i;
    else break;
  }
  const from = SKY_KEYS[index] as SkyKey;
  const to = SKY_KEYS[(index + 1) % count] as SkyKey;
  // The final segment wraps past 1.0 back to the first key.
  const span = to.t > from.t ? to.t - from.t : to.t + 1 - from.t;
  const along = time >= from.t ? time - from.t : time + 1 - from.t;
  const t = clamp01(span > 0 ? along / span : 0);

  const look = mixKeys(from, to, t);
  return { ...look, t: time };
}

/**
 * Blends one look into another, field by field.
 *
 * Pulled out of {@link sampleSkyKeys} so the clock's own interpolation and the
 * blend towards {@link SPACE_KEY} are the *same* arithmetic. Two copies of this
 * would be two places to add a field to, and the one that got missed would fail
 * silently — a sky that is almost right is much harder to spot than one that
 * is obviously wrong.
 */
function mixKeys(from: SkyKey, to: SkyKey, t: number): SkyKey {
  return {
    t: from.t,
    top: mixHex(from.top, to.top, t),
    bottom: mixHex(from.bottom, to.bottom, t),
    horizon: mixHex(from.horizon, to.horizon, t),
    horizonStrength: lerp(from.horizonStrength, to.horizonStrength, t),
    sun: mixHex(from.sun, to.sun, t),
    sunIntensity: lerp(from.sunIntensity, to.sunIntensity, t),
    ambientSky: mixHex(from.ambientSky, to.ambientSky, t),
    ambientGround: mixHex(from.ambientGround, to.ambientGround, t),
    ambientIntensity: lerp(from.ambientIntensity, to.ambientIntensity, t),
    fog: mixHex(from.fog, to.fog, t),
  };
}

/**
 * The clock's look as the weather leaves it. Cloud takes the colour out of the
 * sky and the strength out of the sun, and gives some of it back as even light,
 * so a wet afternoon is soft and never gloomy; a very sunny day is the other way.
 */
function weathered(look: SkyKey, weather: Readonly<WeatherMix>): SkyKey {
  const { sun, cloud, mist } = weather;
  if (sun + cloud + mist <= 0) return look;
  const grey = Math.min(1, cloud * 0.85);
  return {
    t: look.t,
    top: cloudy(look.top, grey * 0.8, sun),
    bottom: cloudy(look.bottom, grey, 0),
    horizon: cloudy(look.horizon, grey, 0),
    horizonStrength: look.horizonStrength * (1 - 0.75 * cloud),
    sun: cloudy(look.sun, grey * 0.7, 0),
    // No stronger still in a golden hour, whose light is all the paths can take already.
    sunIntensity: look.sunIntensity * (1 + 0.16 * sun * (1 - smoothstep(1.9, 2.6, look.sunIntensity)) - 0.5 * cloud - 0.1 * mist),
    ambientSky: cloudy(look.ambientSky, grey * 0.6, 0),
    ambientGround: cloudy(look.ambientGround, grey * 0.4, 0),
    ambientIntensity: look.ambientIntensity * (1 - 0.06 * sun + 0.5 * cloud + 0.12 * mist),
    fog: cloudy(look.fog, grey * 0.8, 0),
  };
}

/** `hex` drained towards a soft blue-grey as bright as itself, or `deeper` towards its own full colour. */
function cloudy(hex: number, grey: number, deeper: number): number {
  MIX_A.setHex(hex);
  const bright = brightness(MIX_A);
  MIX_B.copy(CLOUD_TINT).multiplyScalar(bright);
  MIX_A.lerp(MIX_B, grey - 0.18 * deeper);
  MIX_A.r = clamp01(MIX_A.r);
  MIX_A.g = clamp01(MIX_A.g);
  MIX_A.b = clamp01(MIX_A.b);
  return MIX_A.getHex();
}

const MIX_A = new Color();
const MIX_B = new Color();

function mixHex(a: number, b: number, t: number): number {
  MIX_A.setHex(a);
  MIX_B.setHex(b);
  return MIX_A.lerp(MIX_B, t).getHex();
}
