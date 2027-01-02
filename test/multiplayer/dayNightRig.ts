import { createHash } from 'node:crypto';
import { Color, Fog, PerspectiveCamera, Scene, Vector2, Vector3 } from 'three';
import type { FrameContext } from '../../src/core/types.ts';
import type { DayNight, ShowLook } from '../../src/world/DayNight.ts';
import type { Sky } from '../../src/world/Sky.ts';

/**
 * A real `DayNight` and `Sky` on a bare scene, a scripted day to run them
 * through, and everything `DayNight` writes as numbers: shared by
 * `dayNightGolden.test.ts` and `viewRig.test.ts`.
 */

const DT = 0.5;
export const STEPS = 420;

let DayNightClass: typeof DayNight;
let SkyClass: typeof Sky;
let resetClock: () => void;

/** Loads the classes (they want a canvas, headless). Once, in a `beforeAll`. */
export async function loadDayNight(): Promise<void> {
  const HEADLESS_CANVAS = '../../scripts/headless-canvas.mjs';
  await import(/* @vite-ignore */ HEADLESS_CANVAS);
  ({ DayNight: DayNightClass } = await import('../../src/world/DayNight.ts'));
  ({ Sky: SkyClass } = await import('../../src/world/Sky.ts'));
  const { gameStore } = await import('../../src/state/store.ts');
  const { DAY_START_TIME } = await import('../../src/core/constants.ts');
  resetClock = () => gameStore.setTimeOfDay(DAY_START_TIME, 0, false);
}

export interface Rig {
  readonly scene: Scene;
  readonly sky: Sky;
  readonly dayNight: DayNight;
  readonly ground: PerspectiveCamera;
  readonly aloft: PerspectiveCamera;
}

export function makeRig(): Rig {
  resetClock();
  const scene = new Scene();
  scene.fog = new Fog(0xffffff, 1, 100);
  const sky = new SkyClass();
  const dayNight = new DayNightClass(scene, sky);
  const ground = new PerspectiveCamera(40, 16 / 9, 0.5, 400);
  ground.position.set(12, 30, 40);
  ground.lookAt(0, 0, 0);
  ground.updateMatrixWorld(true);
  const aloft = new PerspectiveCamera(60, 16 / 9, 0.5, 2000);
  aloft.position.set(-40, 140, 90);
  aloft.lookAt(10, 0, -20);
  aloft.updateMatrixWorld(true);
  return { scene, sky, dayNight, ground, aloft };
}

function put(out: number[], value: unknown): void {
  if (typeof value === 'number') out.push(value);
  else if (typeof value === 'boolean') out.push(value ? 1 : 0);
  else if (value instanceof Color) out.push(value.r, value.g, value.b);
  else if (value instanceof Vector2) out.push(value.x, value.y);
  else if (value instanceof Vector3) out.push(value.x, value.y, value.z);
  else if (Array.isArray(value)) for (const one of value) put(out, one);
  // A texture or a matrix: not DayNight's to write.
}

/** Everything `DayNight` writes, as numbers, in one fixed order. */
export function stateOf({ scene, sky, dayNight }: Rig): number[] {
  const out: number[] = [];
  for (const light of [dayNight.sunLight, dayNight.moonLight, dayNight.fillLight]) {
    put(out, [light.visible, light.intensity, light.color, light.position, light.target.position]);
  }
  const { ambientLight, keyLight } = dayNight;
  put(out, [ambientLight.visible, ambientLight.intensity, ambientLight.color, ambientLight.groundColor]);
  const { shadow } = keyLight;
  put(out, [shadow.radius, shadow.intensity, shadow.autoUpdate, shadow.normalBias, shadow.camera.right, shadow.camera.far, keyLight.castShadow]);
  const fog = scene.fog as Fog;
  put(out, [fog.near, fog.far, fog.color]);
  const { uniforms } = sky;
  for (const name of Object.keys(uniforms).sort()) put(out, uniforms[name]!.value);
  put(out, [dayNight.nightFactor, dayNight.clockNight, dayNight.lightsOn, dayNight.timeOfDay, dayNight.dayCount, dayNight.spaceFactor, dayNight.haze]);
  put(out, [dayNight.sunDirectionVector as Vector3, dayNight.moonDirectionVector as Vector3]);
  return out;
}

const SHOW: ShowLook = { fogNear: 120, fogFar: 400, fill: 0.2, glow: 0, glowColour: new Color(0xff88cc), from: new Vector3(0.3, 0.8, 0.2) };

/** What the script asks of it at `step`, before its update: exactly what `World` and the fireworks do. */
export function script(dayNight: DayNight, step: number): void {
  const indoors = (step >= 60 && step < 130) || (step >= 300 && step < 330);
  dayNight.setIndoors(indoors);
  dayNight.setNapSkyOverride(step >= 80 && step < 110);
  if (step === 200) dayNight.setShowLook(SHOW);
  if (step >= 200 && step < 240) SHOW.glow = 0.5 + 0.5 * Math.sin(step);
  if (step === 240) dayNight.setShowLook(null);
  dayNight.setSpaceFactor(step >= 350 && step < 390 ? (step - 350) / 40 : 0);
}

export function contextAt(step: number, at: Vector3): FrameContext {
  return { dt: DT, elapsed: step * DT, playerPosition: at, frame: step } as unknown as FrameContext;
}

/** The scripted day, with `each` run after every step's update and fitting. */
export function runDay(rig: Rig, each: (step: number) => void, update: (context: FrameContext, step: number) => void = (context) => rig.dayNight.update(context)): void {
  const at = new Vector3(3, 0.5, -7);
  for (let step = 0; step < STEPS; step += 1) {
    script(rig.dayNight, step);
    at.x += 0.4;
    update(contextAt(step, at), step);
    const camera = step % 7 === 3 ? rig.aloft : rig.ground;
    const high = step % 7 === 3 ? 0.75 : 0;
    rig.dayNight.fitFogTo(camera, high);
    rig.dayNight.fitShadowsTo(camera, high);
    each(step);
  }
}

export function digestOfDay(rig: Rig, update?: (context: FrameContext, step: number) => void): { digest: string; numbers: number } {
  const hash = createHash('sha256');
  let numbers = 0;
  runDay(
    rig,
    () => {
      const state = stateOf(rig);
      numbers += state.length;
      // Every bit of every number, as text: `-0` and `0` differ, as do two numbers a rounding apart.
      const bytes = new Uint8Array(new Float64Array(state).buffer);
      let text = '';
      for (let i = 0; i < bytes.length; i += 1) text += bytes[i]!.toString(16).padStart(2, '0');
      hash.update(text);
    },
    update,
  );
  return { digest: hash.digest('hex'), numbers };
}

