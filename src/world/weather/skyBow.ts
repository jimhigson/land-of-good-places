import { BOW_COLOUR, BOW_DROPS } from '../bowColour';

/**
 * GLSL for `Sky.ts`: the big rainbow. A ring 42 degrees round {@link Bow.at},
 * red outside, and round that a faint second one the other way about. Four
 * times as wide as a real one, so a child sees seven colours in it (Jim, 26 Dec
 * 2026).
 *
 * It is light on drifting rain, so it shows where there are drops, looked up by
 * the way the ray points: it stays where it is in the sky as she looks about.
 * Whole at its top, it melts away towards the ground.
 */
export const SKY_BOW = /* glsl */ `
  uniform vec3 uBowAt;
  uniform float uBow;
  uniform float uDropTime;
  uniform vec3 uEyeUp;
  uniform float uBowFrom;
  uniform float uBowTall;
  ${BOW_COLOUR}
  ${BOW_DROPS}
  vec3 withBow(vec3 colour, vec3 ray) {
    if (uBow <= 0.001 || uPerspective < 0.5) return colour;
    float off = degrees(acos(clamp(dot(ray, uBowAt), -1.0, 1.0)));
    float high = degrees(asin(clamp(dot(ray, uEyeUp), -1.0, 1.0))) - uBowFrom;
    float melts = smoothstep(0.02, 0.8, high / uBowTall);
    if (off > 36.0 && off < 63.0 && melts > 0.0) {
      float drops = bowDrops(ray * 3.6, uDropTime);
      float shows = bowShows(drops, uBow) * melts;
      // Thick rain spreads it a little; its middle never moves.
      float wide = 8.2 + 1.6 * drops;
      float t = (off - 41.9) / wide + 0.5;
      float lies = smoothstep(0.0, 0.22, t) * smoothstep(1.0, 0.78, t);
      colour = mix(colour, bowColour(t), lies * shows * 0.9);
      float t2 = (off - 56.6) / (wide * 1.14) + 0.5;
      float lies2 = smoothstep(0.0, 0.3, t2) * smoothstep(1.0, 0.7, t2);
      colour = mix(colour, bowColour(1.0 - t2), lies2 * shows * 0.24);
    }
    // The sky inside it is a little brighter.
    return colour + vec3(0.05) * uBow * melts * smoothstep(41.0, 24.0, off);
  }
`;
