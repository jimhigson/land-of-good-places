import { Frustum, Matrix4, Sphere, Vector3, type Camera, type Mesh, type MeshToonMaterial, type Vector2 } from 'three';
import { PALETTE } from '../../core/palette';
import type { SharedUniforms, WaterBody, WaterSurroundings } from '../parkWater/ParkWater';
import { teachWater } from '../parkWater/waterShader';
import { FLUME_LENGTH } from './circuit';
import { FLUME_CHANNEL_HALF, FLUME_LOG_HALF_LENGTH, FLUME_LOG_HALF_WIDTH, FLUME_LOG_SIDE, FLUME_RIM } from './dimensions';
import { FLUME_COLOURS } from './kitStyles';

/**
 * **The water running down the flume's channel, and what it shows.** It winds
 * and falls, so no one mirror could serve it, and it is too narrow and broken
 * to want one. What stands over it is little and simple, so its shader finds it:
 * a look thrown back up off the water meets the channel's wall, a log's side,
 * or the sky with its stars and fairy lights. The ripples that break it all up
 * go along with the water, as fast as the streaks painted on it, and spread
 * from each log.
 */

/** Fewer pixels across the screen than the first and it does without; by the second it shows all. */
const SMALL = [120, 240] as const;
/** How many logs the shader is told of. */
const LOGS = 3;

export class RunningWater implements WaterBody {
  readonly mirrors = null;
  readonly surface: Mesh;
  /** Where each log is, metres round. */
  readonly logs = new Vector3(-1e3, -1e3, -1e3);
  private readonly material: MeshToonMaterial;
  private seen = 0;
  private readonly now = { value: new Vector3() };
  private readonly frustum = new Frustum();
  private readonly through = new Matrix4();
  private readonly round = new Sphere();
  private readonly tileSeconds: number;

  /** `tileSeconds`: how long the painted streaks take to go their own length. */
  constructor(surface: Mesh, material: MeshToonMaterial, tileSeconds: number) {
    this.surface = surface;
    this.material = material;
    this.tileSeconds = tileSeconds;
  }

  join(shared: SharedUniforms, _around: WaterSurroundings): void {
    // The mirror is not for this water, and is being drawn with it in sight.
    const { waterMirror: _, ...sky } = shared;
    teachWater(this.material, 'running-water', { ...sky, runNow: this.now, runLogs: { value: this.logs } }, SHADER);
  }

  update(_dt: number, elapsed: number): void {
    this.now.value.set(0, (elapsed / this.tileSeconds) % 1000, elapsed % 1000);
  }

  look(camera: Camera, pixels: Readonly<Vector2>): number {
    const { geometry, matrixWorld } = this.surface;
    this.seen = 0;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    this.round.copy(geometry.boundingSphere!).applyMatrix4(matrixWorld);
    this.through.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (!this.frustum.setFromProjectionMatrix(this.through).intersectsSphere(this.round)) return 0;
    const { center, radius } = this.round;
    const e = this.through.elements;
    const away = Math.max(1, e[3]! * center.x + e[7]! * center.y + e[11]! * center.z + e[15]!);
    const across = (Math.abs(camera.projectionMatrix.elements[0]!) * radius * pixels.x) / away;
    this.seen = Math.min(1, Math.max(0, (across - SMALL[0]) / (SMALL[1] - SMALL[0])));
    return this.seen;
  }

  show(): void {
    this.now.value.x = this.seen;
  }
}

const rgb = (hex: number): string => {
  const line = (c: number): string => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)).toFixed(4);
  return `vec3(${line(((hex >> 16) & 255) / 255)}, ${line(((hex >> 8) & 255) / 255)}, ${line((hex & 255) / 255)})`;
};
const f = (n: number): string => n.toFixed(3);

const SHADER = {
  varyings: /* glsl */ `
varying vec4 vRun;
varying vec3 vRunAlong;
varying vec3 vRunAt;`,
  attributes: 'attribute vec4 runs;',
  // Across the channel from the middle, metres; the seconds the water has taken to here, in tiles; metres round; is it white?
  vertex: /* glsl */ `
vRun = vec4((fract(uv.x * 2.0) - 0.5) / 0.46 * ${f(FLUME_CHANNEL_HALF)}, uv.y, runs.w, step(0.5, uv.x));
vRunAlong = mat3(modelMatrix) * runs.xyz;
vRunAt = (modelMatrix * vec4(position, 1.0)).xyz;`,
  declare: /* glsl */ `
uniform vec3 runNow;
uniform vec3 runLogs;
vec2 runSlope = vec2(0.0);
vec3 runFacing;
mat3 runFrame;
// How far ahead of a log the water here is, metres, round the shorter way.
vec3 runAhead() {
  vec3 ahead = vec3(vRun.z) - runLogs;
  return ahead - ${f(FLUME_LENGTH)} * floor(ahead / ${f(FLUME_LENGTH)} + 0.5);
}
`,
  facing: /* glsl */ `
if (runNow.x > 0.0) {
  // Long ripples, carried on the water: these are its own places, not the channel's.
  vec2 on = vec2(vRun.x, (vRun.y - runNow.y) * 3.6);
  runSlope = 0.05 * vec2(sin(on.x * 4.1 + 1.6 * sin(on.y * 1.3)), 0.8 * sin(on.y * 2.3 + on.x * 1.7 + 1.2 * sin(on.x * 2.6)));
  runSlope += 0.03 * vec2(sin(on.x * 9.0 - on.y * 1.9), sin(on.y * 5.1 - on.x * 3.0));
  // From each log's nose and its stern, and out from its sides.
  vec3 ahead = runAhead();
  for (int i = 0; i < ${LOGS}; i++) {
    float past = abs(ahead[i]) - ${f(FLUME_LOG_HALF_LENGTH)};
    float near = exp(-max(past, 0.0) * 0.75);
    if (near < 0.03) continue;
    float wave = sin(max(past, 0.0) * 6.5 + abs(vRun.x) * 2.2 - runNow.z * 7.0);
    runSlope += near * 0.13 * wave * vec2(sign(vRun.x) * 0.45, sign(ahead[i]));
  }
  runSlope *= runNow.x;
  vec3 runUp = normalize(normal * mat3(viewMatrix));
  vec3 runAlong = normalize(vRunAlong - runUp * dot(vRunAlong, runUp));
  runFrame = mat3(cross(runUp, runAlong), runUp, runAlong);
  runFacing = normalize(runFrame * vec3(-runSlope.x, 1.0, -runSlope.y));
  normal = normalize((viewMatrix * vec4(runFacing, 0.0)).xyz);
}
`,
  reflect: /* glsl */ `
if (runNow.x > 0.0) {
  vec3 runLook = -geometryViewDir * mat3(viewMatrix);
  vec3 runRay = reflect(runLook, runFacing);
  float runRise = dot(runRay, runFrame[1]);
  vec3 runSky = waterSky(runRay, runRise, vRunAt, vec2(vRun.x, vRun.z) * 1.7 + runSlope * 0.5, 0.4 * smoothstep(0.02, 0.17, -dot(runLook, runFrame[1]) - runRise));
  // The same look in the channel's own frame: across, up and along.
  vec3 go = runRay * runFrame;
  float up = max(go.y, 0.0);
  vec3 lit = outgoingLight / max(diffuseColor.rgb, vec3(0.08));
  vec3 thing = vec3(0.0);
  float seen = 0.0;
  // The wall it meets, lighter along its rim.
  float toWall = (sign(go.x) * ${f(FLUME_CHANNEL_HALF)} - vRun.x) / (abs(go.x) < 0.001 ? 0.001 : go.x);
  float high = up * toWall;
  seen = smoothstep(${f(FLUME_RIM + 0.05)}, ${f(FLUME_RIM - 0.05)}, high);
  thing = mix(${rgb(FLUME_COLOURS.bay_wall)}, ${rgb(FLUME_COLOURS.bay_rim)}, smoothstep(${f(FLUME_RIM - 0.14)}, ${f(FLUME_RIM - 0.08)}, high));
  // A log, before the wall: a box as long, as wide and as high.
  vec3 ahead = runAhead();
  for (int i = 0; i < ${LOGS}; i++) {
    if (abs(ahead[i]) > 6.0) continue;
    vec2 from = vec2(vRun.x, ahead[i]);
    vec2 way = vec2(abs(go.x) < 0.001 ? 0.001 : go.x, abs(go.z) < 0.001 ? 0.001 : go.z);
    vec2 one = (vec2(-${f(FLUME_LOG_HALF_WIDTH)}, -${f(FLUME_LOG_HALF_LENGTH)}) - from) / way;
    vec2 two = (vec2(${f(FLUME_LOG_HALF_WIDTH)}, ${f(FLUME_LOG_HALF_LENGTH)}) - from) / way;
    vec2 near = min(one, two);
    vec2 far = max(one, two);
    float enter = max(max(near.x, near.y), 0.0);
    if (enter > min(far.x, far.y) || enter > toWall) continue;
    float side = smoothstep(${f(FLUME_LOG_SIDE + 0.06)}, ${f(FLUME_LOG_SIDE - 0.06)}, up * enter);
    thing = mix(thing, ${rgb(PALETTE.bark)}, side);
    seen = max(seen, side);
  }
  float share = runNow.x * waterShare(runLook, runFacing, outgoingLight, seen) * (1.0 - 0.6 * vRun.w);
  outgoingLight = mix(outgoingLight, mix(runSky, thing * lit, seen), share);
  outgoingLight += waterGlint(runRay, length(runSlope)) * runNow.x * 0.6;
}
`,
} as const;
