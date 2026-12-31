/** Where one flat band of the sky ends and the next begins, in degrees over the horizon. */
export const SKY_EDGES = [4, 11, 21, 36, 58] as const;
/** How wide the smallest round of a cloud is on each edge, in degrees: the low ones are far off. */
const ROUNDS = [2.6, 3.8, 5.6, 8, 11] as const;
/** Rounds to a cloud. */
const TO_A_CLOUD = 6;

const list = (numbers: readonly number[]): string => `float[${numbers.length}](${numbers.map((n) => n.toFixed(3)).join(', ')})`;
const LAST = SKY_EDGES.length - 1;

/**
 * GLSL for `Sky.ts`: **the sky in a few flat bands**, whose edges say what the weather is (Jim, 31 Dec 2026). Clean in the
 * sun; with some cloud, cartoon clouds sit along them; under a covered sky they are banks of cloud; on a clear night they
 * wander, with stepped wisps of nebula and a few sparkles on them, behind the real stars.
 *
 * It is all worked out from which way a pixel looks, so it stays in the sky as she turns. Whatever comes with the weather
 * grows and shrinks, and never jumps.
 */
export const SKY_BANDS = /* glsl */ `
  uniform float uCloud;
  uniform float uFair;
  uniform vec3 uLowest;
  /** How much of this pixel is the lowest band and nothing else. */
  float skyLow = 0.0;
  const float EDGES[${SKY_EDGES.length}] = ${list(SKY_EDGES)};
  const float ROUNDS[${ROUNDS.length}] = ${list(ROUNDS)};
  const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

  float skyHash(vec2 at) {
    vec3 p = fract(vec3(at.xyx) * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  /** Smooth noise, whole every \`round\` along x, so it meets itself behind her. */
  float skyNoise(vec2 at, float round_) {
    vec2 cell = floor(at), in_ = at - cell;
    in_ *= in_ * (3.0 - 2.0 * in_);
    float a = mod(cell.x, round_), b = mod(cell.x + 1.0, round_);
    return mix(mix(skyHash(vec2(a, cell.y)), skyHash(vec2(b, cell.y)), in_.x), mix(skyHash(vec2(a, cell.y + 1.0)), skyHash(vec2(b, cell.y + 1.0)), in_.x), in_.y);
  }
  vec3 skyBand(int band) {
    float h = float(band) / ${SKY_EDGES.length.toFixed(1)};
    vec3 colour = mix(uBottomColour, uTopColour, pow(h, 0.72));
    return mix(colour, uHorizonColour, (1.0 - h) * (1.0 - h) * uHorizonStrength);
  }
  /** 1 inside, where \`off\` degrees is under nought, with a pixel's worth of blend. */
  float skyIn(float off, float pixel) { return clamp(0.5 - off / pixel, 0.0, 1.0); }

  vec3 bandedSky(vec3 ray) {
    float pixel = max(length(fwidth(ray)) * 40.0, 1e-4);
    float high = degrees(asin(clamp(dot(ray, uEyeUp), -1.0, 1.0))) - uBowFrom;
    float round_ = atan(ray.x, ray.z) / 6.2831853 + 0.5;
    float down = 1.0 - uSpace;
    float night = uStarStrength * (1.0 - uCloud) * down;
    float cover = smoothstep(0.45, 0.9, uCloud) * down;
    float amount = max(uFair * 0.52 * (1.0 - uStarStrength), uCloud) * down;
    // The clouds take the light of the hour: white by day, pink at sunrise, slate at night.
    float day = smoothstep(0.04, 0.45, dot(uBottomColour, LUMA));
    vec3 lit = mix(uBottomColour * 1.25, vec3(1.0), 0.86 * day * (1.0 - 0.55 * cover));
    lit *= 1.0 - (0.2 + 0.2 * smoothstep(0.85, 1.0, uCloud)) * cover;
    vec3 shade = mix(lit, mix(uBottomColour, uTopColour, 0.45), 0.42);
    vec3 belly = mix(lit, mix(uBottomColour, uTopColour, 0.55), 0.68);

    vec3 colour = skyBand(${LAST + 1});
    for (int i = ${LAST}; i >= 0; i--) {
      float edge = EDGES[i], wide = ROUNDS[i], ring = 360.0 * cos(radians(edge));
      float of = float(i);
      if (night > 0.001) {
        float slow = uDropTime * 0.004;
        edge += night * (0.22 * edge + 1.2) * ((skyNoise(vec2(round_ * 9.0 + slow, of * 7.0), 9.0) - 0.5) * 1.6 + (skyNoise(vec2(round_ * 31.0 - slow, of * 7.0 + 3.0), 31.0) - 0.5) * 0.6);
      }
      float over = high - edge;
      vec3 band = skyBand(i);
      colour = mix(colour, band, skyIn(over, pixel));
      if (i == 0) skyLow = skyIn(over, pixel) * down;

      if (night > 0.001 && i > 0) {
        float reach = 3.0 + EDGES[i] * 0.22;
        float near_ = 1.0 - abs(over) / reach;
        if (near_ > 0.0) {
          vec2 at = vec2(round_ * 40.0 + uDropTime * 0.006, high * 0.16 + of * 9.0);
          at.y += (skyNoise(at * vec2(2.0, 1.4) + 5.0, 80.0) - 0.5) * 1.7;
          float wisp = skyNoise(at, 40.0) * 0.65 + skyNoise(at * vec2(3.0, 2.6), 120.0) * 0.35 + near_ * 0.55 - 0.92 - (1.0 - night) * 0.6;
          float soft = max(fwidth(wisp), 1e-4);
          vec3 violet = i % 2 == 0 ? vec3(0.085, 0.035, 0.17) : vec3(0.03, 0.06, 0.18);
          colour += violet * (0.32 * skyIn(-wisp, soft) + 0.4 * skyIn(0.13 - wisp, soft) + 0.5 * skyIn(0.25 - wisp, soft));
        }
        // A sparkle here and there on the edge itself.
        float cells = floor(ring / 15.0), along = round_ * cells, cell = floor(along);
        float luck = skyHash(vec2(mod(cell, cells), of + 51.0));
        if (luck > 0.45) {
          vec2 off = abs(vec2((along - cell - 0.25 - 0.5 * fract(luck * 91.0)) * 15.0, over - (fract(luck * 57.0) - 0.5) * 3.0));
          float size = (0.35 + 0.65 * fract(luck * 23.0)) * night * (0.8 + 0.2 * sin(uDropTime * 0.9 + luck * 60.0));
          // Four points: the shape between two lines and their corner.
          float spark = pow(sqrt(off.x) + sqrt(off.y), 2.0) - size;
          colour = mix(colour, vec3(0.72, 0.78, 1.0), 0.85 * skyIn(spark, pixel * 1.5));
        }
      }

      float here = clamp(amount * (i == ${LAST} ? 0.7 : 1.0) * 1.3 - 0.15 * (1.0 - amount), 0.0, 1.0);
      if (here > 0.001) {
        float cells = floor(ring / wide / ${TO_A_CLOUD.toFixed(1)}) * ${TO_A_CLOUD.toFixed(1)}, clouds = cells / ${TO_A_CLOUD.toFixed(1)};
        wide = ring / cells;
        float along = round_ * cells + uDropTime * (0.012 + 0.004 * of) + of * 17.0, cell = floor(along);
        float off = 1e3, sunny = 1e3;
        for (float j = -1.0; j <= 1.0; j += 1.0) {
          float one = cell + j, group = floor(one / ${TO_A_CLOUD.toFixed(1)});
          float luck = skyHash(vec2(mod(one, cells), of + 11.0));
          float shape = sin(3.14159 * (one - group * ${TO_A_CLOUD.toFixed(1)} + 0.5) / ${TO_A_CLOUD.toFixed(1)});
          float comes = mix(smoothstep(-0.12, 0.12, here - skyHash(vec2(mod(group, clouds), of + 31.0))), 1.0, cover);
          // A single cloud's ends are left off: they were a ball by themselves.
          shape = smoothstep(0.26, 1.0, shape);
          float big = wide * (0.62 + 0.42 * luck) * mix(shape, 1.0, 0.75 * cover) * comes;
          if (big < 0.02) continue;
          vec2 way = vec2((along - one - 0.5 - 0.3 * (luck - 0.5)) * wide, over - big * 0.3);
          off = min(off, length(way) - big);
          sunny = min(sunny, length(way - vec2(-0.16, 0.24) * big) - big * (0.84 - 0.14 * cover));
        }
        // Its foot is flat; a bank of them has none, and goes down behind the next.
        float cloud = max(off, -over - cover * 60.0);
        vec3 tone = mix(shade, lit, skyIn(sunny, pixel));
        tone = mix(tone, mix(belly, band, 0.6 * cover), skyIn(over - 0.16 * wide, pixel) * (1.0 - skyIn(sunny + 0.4 * wide, pixel) * (1.0 - cover)));
        cloud = min(cloud, mix(1e3, over, step(0.5, cover)));
        colour = mix(colour, tone, skyIn(cloud, pixel));
        skyLow *= 1.0 - skyIn(cloud, pixel);
      }
    }
    return colour;
  }
  /** Rings of light round the sun or the moon, \`off\` it, each flat. */
  float skyRings(float off, vec3 rings) {
    float pixel = max(fwidth(off), 1e-5);
    return 0.45 * skyIn(off - rings.x, pixel) + 0.33 * skyIn(off - rings.y, pixel) + 0.22 * skyIn(off - rings.z, pixel);
  }
`;
