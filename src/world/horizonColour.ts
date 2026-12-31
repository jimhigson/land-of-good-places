import { Color } from 'three';

/**
 * The colour of the distance in the dead of night: deep indigo, darker than the night sky over it, so far things
 * stand against it instead of paling. Never black (ART_DIRECTION).
 */
export const NIGHT_FOG_COLOUR = 0x1a2145;
const NIGHT = /* @__PURE__ */ new Color(NIGHT_FOG_COLOUR);

/**
 * **The colour at the horizon, now**: what the haze takes the far ground to, and the sky's lowest band, so the one goes
 * over into the other with no line. Whatever wants either asks here.
 *
 * `hazed` is the hour's own, weather and all (`SkyKey.fog`). How dark the distance is goes by how dark it is, 0 to 1,
 * and not by the clock, or it is a pale pink in the middle of the night.
 */
export function horizonColour(hazed: number, night: number, into: Color): Color {
  return into.setHex(hazed).lerp(NIGHT, night);
}
