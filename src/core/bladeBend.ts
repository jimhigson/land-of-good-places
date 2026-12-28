import { Vector2, Vector4 } from 'three';

/**
 * **How a blade of grass bends, for every shader that draws one**: the picture's
 * own (`world/building/roofGrass.ts`) and the ink line's hidden picture
 * (`core/inkPass.ts`), which draws everything again with a program of its own.
 * Were the two not the same, the lines would stand where the grass does not.
 *
 * A mesh bends if its geometry has both:
 *
 * - {@link BLADE_ROOT}, a corner: where its blade grows from (x and z, in the
 *   tuft's own frame), and how far up the blade it is, 0 to 1;
 * - {@link TUFT_LEAN}, an instance: which way the tuft leans and how far,
 *   radians, along the x and z of the mesh.
 *
 * Bent, a corner turns about its blade's root: a little less near the root than
 * at the tip, so the blade curves, and all of it alike once it is trodden flat.
 * The breeze is added here rather than to the tufts, so grass that only sways
 * costs the CPU nothing.
 */
export const BLADE_ROOT = 'bladeRoot';
export const TUFT_LEAN = 'tuftLean';

/** The most a tuft leans, radians: trodden flat. */
export const FLATTEST_LEAN = 1.5;

/** The breeze over the one lawn there is: the same objects for every program. */
export const breeze = {
  /** The lean it gives, radians along x and z, at the end it comes to first, in the middle and at the far end. */
  upwind: { value: new Vector2() },
  middle: { value: new Vector2() },
  downwind: { value: new Vector2() },
  /** From x and z in the mesh to 0..1 along the wind's way: `x * a + z * b + c`; and the clock of the flutter, in `w`. */
  way: { value: new Vector4() },
};

/** The uniforms {@link BEND_PARS} wants. */
export const bendUniforms = (): Record<string, { value: unknown }> => ({
  breezeUpwind: breeze.upwind,
  breezeMiddle: breeze.middle,
  breezeDownwind: breeze.downwind,
  breezeWay: breeze.way,
});

/** Before `main`. */
export const BEND_PARS = /* glsl */ `
attribute vec3 ${BLADE_ROOT};
attribute vec2 ${TUFT_LEAN};
uniform vec2 breezeUpwind, breezeMiddle, breezeDownwind;
uniform vec4 breezeWay;
vec3 bentAxis;
float bentBy;
vec3 turned(vec3 v) { return v * cos(bentBy) + cross(bentAxis, v) * sin(bentBy) + bentAxis * dot(bentAxis, v) * (1.0 - cos(bentBy)); }
`;

/** Straight after \`#include <beginnormal_vertex>\`: works out the bend, and turns the normal. */
export const BEND_NORMAL = /* glsl */ `
{
  vec2 foot = instanceMatrix[3].xz;
  float along = clamp(foot.x * breezeWay.x + foot.y * breezeWay.y + breezeWay.z, 0.0, 1.0) * 2.0;
  vec2 blown = along < 1.0 ? mix(breezeUpwind, breezeMiddle, along) : mix(breezeMiddle, breezeDownwind, along - 1.0);
  float own = dot(foot, vec2(1.7, 2.3));
  blown = blown * (1.0 + 0.35 * sin(breezeWay.w * 1.7 + own)) + vec2(-blown.y, blown.x) * 0.3 * sin(breezeWay.w * 2.3 + own * 1.9);
  float held = length(${TUFT_LEAN}) / ${FLATTEST_LEAN.toFixed(2)};
  vec2 lean = ${TUFT_LEAN} + blown * max(0.0, 1.0 - held);
  float most = min(length(lean), ${FLATTEST_LEAN.toFixed(2)});
  // The way it leans, in the tuft's own frame: a tuft is only ever turned about its up and made bigger.
  vec2 local = vec2(dot(lean, instanceMatrix[0].xz), dot(lean, instanceMatrix[2].xz));
  local = most > 1e-4 ? normalize(local) : vec2(1.0, 0.0);
  bentAxis = vec3(local.y, 0.0, -local.x);
  float flat_ = clamp(most / ${FLATTEST_LEAN.toFixed(2)}, 0.0, 1.0);
  bentBy = most * mix(0.45 + 0.55 * ${BLADE_ROOT}.z, 1.0, flat_ * flat_);
  objectNormal = turned(objectNormal);
}
`;

/** Straight after \`#include <begin_vertex>\`: turns the corner about its root. */
export const BEND_POSITION = /* glsl */ `
transformed = turned(transformed - vec3(${BLADE_ROOT}.x, 0.0, ${BLADE_ROOT}.y)) + vec3(${BLADE_ROOT}.x, 0.0, ${BLADE_ROOT}.y);
// Flat on the earth it lies on it, not in it.
transformed.y = max(transformed.y, 0.012 + 0.03 * ${BLADE_ROOT}.z);
`;
