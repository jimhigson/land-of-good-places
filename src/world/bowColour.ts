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
