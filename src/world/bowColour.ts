/** GLSL: a rainbow's colours from its inside, 0, violet, to its outside, 1, red. The big one in the sky and the small ones in the spray. */
export const BOW_COLOUR = /* glsl */ `
  vec3 bowColour(float t) {
    vec3 c = mix(vec3(0.42, 0.16, 0.86), vec3(0.10, 0.36, 1.0), smoothstep(0.02, 0.24, t));
    c = mix(c, vec3(0.10, 0.80, 0.34), smoothstep(0.24, 0.44, t));
    c = mix(c, vec3(1.0, 0.86, 0.08), smoothstep(0.44, 0.62, t));
    c = mix(c, vec3(1.0, 0.42, 0.06), smoothstep(0.62, 0.78, t));
    return mix(c, vec3(0.96, 0.10, 0.16), smoothstep(0.78, 0.94, t));
  }
`;

/** The way the wind blows over the park, east and south, for all weather to share. */
export const WIND_ALONG = 'vec2(1.0, 0.45)';

/**
 * GLSL: `bowDrops(where, time)`, how many drops there are to catch the light,
 * 0..1 and about a half on the whole. A rainbow is light on drifting rain, not
 * a thing: so it is bright where the rain is thick and gone where it is thin
 * (Jim, 26 Dec 2026). Broad patches go by on the wind over several seconds,
 * and a finer, quicker shimmer lies faintly on top.
 *
 * `bowShows(drops, there)`: how much of a bow shows through them. As `there`
 * goes from 0 to 1 it gathers in the thickest patches first.
 */
export const BOW_DROPS = /* glsl */ `
  float bowHash(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }
  float bowNoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec2 e = vec2(0.0, 1.0);
    return mix(
      mix(mix(bowHash(i), bowHash(i + e.yxx), f.x), mix(bowHash(i + e.xyx), bowHash(i + e.yyx), f.x), f.y),
      mix(mix(bowHash(i + e.xxy), bowHash(i + e.yxy), f.x), mix(bowHash(i + e.xyy), bowHash(i + e.yyy), f.x), f.y),
      f.z);
  }
  float bowDrops(vec3 p, float time) {
    // The whole of it goes round her on the wind: sideways, and never up or
    // down (Jim). Nearer in and further out by turns, its patches change as they go.
    float turn = time * 0.044;
    p = vec3(p.x * cos(turn) + p.z * sin(turn), p.y, p.z * cos(turn) - p.x * sin(turn)) * (1.0 + 0.22 * sin(time * 0.13));
    vec3 quick = p * 0.05 * sin(time * 1.1);
    // Far off zero, where the noise would show its seams; each turned a
    // different way, so its squares never line up into a straight edge.
    p += 60.0;
    quick += p;
    vec3 q = vec3(dot(p, vec3(0.36, 0.48, -0.80)), dot(p, vec3(-0.80, 0.60, 0.0)), dot(p, vec3(0.48, 0.64, 0.60)));
    vec3 r = vec3(dot(quick, vec3(0.60, 0.0, 0.80)), dot(quick, vec3(0.64, 0.60, -0.48)), dot(quick, vec3(-0.48, 0.80, 0.36)));
    float broad = bowNoise(q) * 0.46 + bowNoise(q.yzx * 1.7 + 7.1) * 0.27 + bowNoise(q * 3.6 + 3.3) * 0.16;
    float fine = bowNoise(r * 8.0) * 0.11;
    return broad + fine;
  }
  float bowShows(float drops, float there) {
    float least = mix(0.80, 0.22, there);
    float thick = clamp((drops - least) / 0.5, 0.0, 1.0);
    return thick * thick * (3.0 - 2.0 * thick) * smoothstep(0.0, 0.08, there);
  }
`;
