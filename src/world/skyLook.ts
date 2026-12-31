import { Color, Vector3 } from 'three';
import { DAY_START_TIME } from '../core/constants';
import { TAU, clamp01, lerp } from '../core/mathUtils';
import { PALETTE } from '../core/palette';
import { sunArc } from './sunArc';

/**
 * **What the sky and its light look like at every hour, and where the sun is.**
 * One owner for the park (`DayNight`) and for the bus ride to it, which is
 * driven before there is a park (`entrance/BusJourney.ts`).
 */
export interface SkyKey {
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
export const NIGHT_FOG_COLOUR = 0x1a2145;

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
    t: DAY_START_TIME, // sunrise, where every game starts: peach up into blue, gold with some pink left in it
    top: 0x7fb0f0,
    bottom: 0xffd4c8,
    horizon: 0xffb27e,
    horizonStrength: 0.8,
    sun: 0xffbe80,
    sunIntensity: 4.7,
    ambientSky: 0xf2d4ea,
    ambientGround: 0xdcbca8,
    ambientIntensity: 1.12,
    fog: 0xffd0be,
  },
  {
    t: 0.315, // the gold goes out of it, and the light stays strong: the sun is low yet
    top: 0x68b4f4,
    bottom: 0xeae6ee,
    horizon: 0xffd6a4,
    horizonStrength: 0.6,
    sun: 0xffe0b0,
    sunIntensity: 3.6,
    ambientSky: 0xe8e2f4,
    ambientGround: 0xc4c49c,
    ambientIntensity: 1.02,
    fog: 0xf0e2e0,
  },
  {
    t: 0.36, // morning
    top: 0x62b6f2,
    bottom: 0xd8f0ff,
    horizon: 0xffe0bd,
    horizonStrength: 0.4,
    sun: 0xfff0cf,
    sunIntensity: 2.5,
    ambientSky: PALETTE.ambientDay,
    ambientGround: 0x9ec98a,
    ambientIntensity: 0.88,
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

/** Which way the sun is at `time`: sunrise in the east (+X) at 0.25, noon overhead, sunset in the west. It leans north so midday shadows fall towards the camera and the park never looks flat. */
export function sunAt(time: number, into: Vector3): Vector3 {
  const theta = (sunArc(time) - 0.25) * TAU;
  return into.set(Math.cos(theta), Math.sin(theta), -0.42 * Math.sin(theta) - 0.28).normalize();
}

/** Interpolates the keyframe table at `time`, wrapping around midnight. */
export function skyKeyAt(time: number): SkyKey {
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
 * Pulled out of {@link skyKeyAt} so the clock's own interpolation and the
 * blend towards `DayNight`'s space are the *same* arithmetic. Two copies of this
 * would be two places to add a field to, and the one that got missed would fail
 * silently — a sky that is almost right is much harder to spot than one that
 * is obviously wrong.
 */
export function mixKeys(from: SkyKey, to: SkyKey, t: number): SkyKey {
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

const MIX_A = new Color();
const MIX_B = new Color();

function mixHex(a: number, b: number, t: number): number {
  MIX_A.setHex(a);
  MIX_B.setHex(b);
  return MIX_A.lerp(MIX_B, t).getHex();
}
