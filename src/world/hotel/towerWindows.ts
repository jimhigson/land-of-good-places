import { BufferAttribute, type BufferGeometry, Color, type Mesh, type MeshToonMaterial, Vector3 } from 'three';
import { clamp01, lerp } from '../../core/mathUtils';
import { PALETTE } from '../../core/palette';

/**
 * **The lights in the hotel's windows, from outside.** Jim, 31 December 2026:
 * *"make the light in the window of the land hotel flip on and off at random
 * intervals, not all on all the time, and also make the lights being on more
 * obvious at night than in the day"*.
 *
 * Each window has a while of its own, 48 s to 6 minutes, and at the end of each
 * it chooses again; it is lit if its choice is under the share lit at that hour.
 * All of it is a function of the park's clock and the window's number, worked out
 * in the windows' own shader: nothing is counted or remembered, and a stopped
 * clock stops it.
 */

/** x: days on the clock, in {@link AROUND}. y: the share of windows lit. z: how dark it is. */
const now = { value: new Vector3() };
/** Every window's whiles go into this many days a whole number of times, so the clock can go round. */
const AROUND = 64;

/** The hours, as shares of a day: lights come on through the evening, go off as people go to bed, and the last at dawn. */
const EVENING = [0.7, 0.86] as const;
/** Past midnight. */
const BEDTIME = [0.9, 1.12] as const;
const DAWN = [0.17, 0.3] as const;
const DAY = 0.1;
const NIGHT = 0.62;
const LATE = 0.4;

const past = ([from, to]: readonly [number, number], time: number): number => clamp01((time - from) / (to - from));

/** The share of the windows lit at a time of day. */
export function shareLit(time: number): number {
  const late = lerp(NIGHT, LATE, past(BEDTIME, time < 0.5 ? time + 1 : time));
  return time < 0.5 ? lerp(late, DAY, past(DAWN, time)) : lerp(DAY, late, past(EVENING, time));
}

/** Tells the windows the time. */
export function towerWindowsAt({ dayCount, timeOfDay, nightFactor }: { readonly dayCount: number; readonly timeOfDay: number; readonly nightFactor: number }): void {
  now.value.set((dayCount % AROUND) + timeOfDay, shareLit(timeOfDay), nightFactor);
}

const vec3 = (colour: number): string => `vec3(${new Color(colour).toArray().map((one) => one.toFixed(4)).join()})`;

const CHOOSES = /* glsl */ `
attribute float pane;
uniform vec3 towerNow;
varying vec2 paneLit;
varying float paneUp;
float chance(float a, float b) { return fract(sin(dot(vec2(a, b), vec2(12.9898, 78.233))) * 43758.5453); }`;

/** Gives each window in the mesh, four corners each, its own light. */
export function lightsTowerWindows({ geometry, material }: Mesh<BufferGeometry, MeshToonMaterial>): void {
  geometry.setAttribute('pane', new BufferAttribute(Float32Array.from({ length: geometry.getAttribute('position').count }, (_, i) => Math.floor(i / 4)), 1));
  material.emissive.set(0);
  material.onBeforeCompile = (shader) => {
    shader.uniforms['towerNow'] = now;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>${CHOOSES}`).replace(
      '#include <begin_vertex>',
      /* glsl */ `#include <begin_vertex>
      float whiles = floor(mix(32.0, 240.0, pow(chance(pane, 0.5), 3.0)));
      float turn = mod(floor(towerNow.x * whiles / ${AROUND}.0 + chance(pane, 1.5)), whiles);
      paneLit = vec2(step(chance(pane, turn + 2.0), towerNow.y), chance(pane, 0.7));
      paneUp = position.y;`,
    );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 towerNow;\nvarying vec2 paneLit;\nvarying float paneUp;')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        // Too far off to be told apart they run together, or they would sparkle as she walks.
        float lit = mix(paneLit.x, towerNow.y, 0.8 * smoothstep(0.15, 0.5, fwidth(paneUp)));
        vec3 warm = mix(${vec3(PALETTE.buildingWindowWarm)}, ${vec3(PALETTE.spookyWindow)}, paneLit.y);
        vec3 glass = mix(${vec3(PALETTE.buildingWindow)} * 0.75, ${vec3(PALETTE.skyNightTop)}, towerNow.z);
        diffuseColor.rgb = mix(glass, warm * (1.0 - towerNow.z), lit * mix(0.35, 1.0, towerNow.z));`,
      )
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance = mix(${vec3(PALETTE.skyNightBottom)} * 0.4, warm, lit) * towerNow.z;`);
  };
  material.customProgramCacheKey = () => 'tower-windows';
}
