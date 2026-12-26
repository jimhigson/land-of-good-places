import { Color, InstancedBufferAttribute, Matrix4, Vector3 } from 'three';
import { BURNER_MOUTH_Y } from '../../art/models/balloonBurner';
import { BALLOON_THROAT_Y, type HotAirBalloonHandle } from '../../art/models/hotAirBalloon';
import { audioContext } from '../../core/audio';
import { bulbLight } from '../../core/bulbLightShader';
import { damp, lerp } from '../../core/mathUtils';
import { BulbGlow } from '../bulbGlow';

/**
 * **What the burner's fire does to everything but the balloon's flight**: the
 * flame itself, the glow of the envelope, the flare in front of it, the light
 * it throws on her, the basket and the ground, and its roar — all of them from
 * the one {@link heat}, so none can say the burner is lit when another says
 * it is not. Jim, 26 Dec 2026: *"The flame in the burner should also be a light
 * source"*.
 *
 * The flare is the park's own (`bulbGlow.ts`) and so is the light
 * (`BulbLight.ts`): no light is added to the scene, which would make every
 * material be built again as she rides.
 */

/** Half-lives of a blast catching and dying down, seconds. */
const CATCHES = 0.05;
const DIES = 0.12;
/** How strong the light is at a full blast: by day, and by night. */
const BY_DAY = 1.1;
const BY_NIGHT = 5.2;
/** How much of a blast's light the pilot flame gives. */
const PILOT = 0.035;
/** How brightly the envelope shows a full blast through its cloth, by day and by night. */
const CLOTH_BY_DAY = 0.12;
const CLOTH_BY_NIGHT = 0.85;
/** The light comes from inside the flame, this far over the mouths of the cans, metres. */
const LIGHT_OVER_THE_MOUTH = 0.35;
/** She hears it from this near, metres, when she is not in the basket. */
export const HEARD_WITHIN = 26;

export class BurnerFire {
  /** How hard it burns just now, 0 to 1. */
  heat = 0;
  /** How strong its light is, for `BulbLight.flame`. */
  light = 0;
  private readonly balloon: HotAirBalloonHandle;
  private readonly flare: BulbGlow;
  private readonly roar = new BurnerRoar();
  private readonly at = new Vector3();

  constructor(balloon: HotAirBalloonHandle) {
    this.balloon = balloon;
    const one = {
      instanceMatrix: new InstancedBufferAttribute(new Float32Array(new Matrix4().makeTranslation(0, BALLOON_THROAT_Y - 0.22, 0).elements), 16),
      instanceColor: new InstancedBufferAttribute(new Float32Array(new Color(1, 0.62, 0.2).toArray()), 3),
      count: 1,
    };
    this.flare = new BulbGlow('hotAirBalloon:flare', one, { reach: 2.4, middle: 0.45, front: 0.6, up: 0, strength: 0.85 });
    balloon.root.add(this.flare.mesh);
  }

  /** `burning`: is the gas on. `night`: 0 by day to 1. `heard`: how near she is to hear it, 0 to 1. */
  update(dt: number, elapsed: number, burning: boolean, night: number, heard: number): void {
    this.heat = damp(this.heat, burning ? 1 : 0, burning ? CATCHES : DIES, dt);
    if (this.heat < 0.004 && !burning) this.heat = 0;
    const flicker = 1 + 0.09 * Math.sin(elapsed * 31) + 0.07 * Math.sin(elapsed * 17.3 + 1) + 0.05 * Math.sin(elapsed * 47.1);
    const shines = Math.max(PILOT, this.heat) * flicker;
    this.light = shines * lerp(BY_DAY, BY_NIGHT, night);
    this.balloon.burn(this.heat, shines * lerp(CLOTH_BY_DAY, CLOTH_BY_NIGHT, night), elapsed);
    this.flare.update(this.heat * lerp(0.45, 1, night) * flicker);
    this.balloon.root.localToWorld(this.at.set(0, BURNER_MOUTH_Y + LIGHT_OVER_THE_MOUTH, 0));
    bulbLight.flame.x = this.at.x;
    bulbLight.flame.y = this.at.y;
    bulbLight.flame.z = this.at.z;
    this.roar.update(this.heat * heard, heard > 0);
  }

  /** Nobody can see or hear it. */
  quiet(): void {
    this.light = 0;
    this.roar.update(0, false);
  }

  dispose(): void {
    this.roar.update(0, false);
    this.flare.dispose();
  }
}

/** How loud a full blast is in the basket: under the rides' wind, as it comes and goes over her head. */
const LOUD = 0.2;

/**
 * **The burner's roar**: one looped hiss through a low filter and a high one,
 * made as the big rides' wind is (`thrillRide/wind.ts`), and running only while
 * she is near enough to hear it.
 */
class BurnerRoar {
  private playing: { readonly out: GainNode; readonly low: BiquadFilterNode; readonly source: AudioBufferSourceNode } | null = null;
  private hiss: AudioBuffer | null = null;
  private was = 0;

  update(level: number, near: boolean): void {
    if (!near) {
      this.stop();
      return;
    }
    // Made with the first blast she can hear, and not before.
    if (!this.playing && level > 0.01) this.start();
    if (!this.playing || Math.abs(level - this.was) < 0.004) return;
    this.was = level;
    const now = audioContext()?.currentTime ?? 0;
    this.playing.out.gain.setTargetAtTime(LOUD * level, now, 0.03);
    this.playing.low.frequency.setTargetAtTime(260 + 620 * level, now, 0.05);
  }

  private start(): void {
    const ctx = audioContext();
    if (!ctx) return;
    if (!this.hiss) {
      this.hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = this.hiss.getChannelData(0);
      // A fixed sequence, not `Math.random`, as the wind's is.
      let state = 0x0ba11004;
      let brown = 0;
      for (let i = 0; i < data.length; i += 1) {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        const white = state / 2147483648 - 1;
        // Half of it a rumble, or it is only a tap running.
        brown = brown * 0.985 + white * 0.12;
        data[i] = white * 0.45 + brown * 0.8;
      }
    }
    const source = ctx.createBufferSource();
    source.buffer = this.hiss;
    source.loop = true;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.Q.value = 0.5;
    low.frequency.value = 260;
    const out = ctx.createGain();
    out.gain.value = 0;
    source.connect(low).connect(out).connect(ctx.destination);
    source.start();
    this.was = 0;
    this.playing = { out, low, source };
  }

  private stop(): void {
    const playing = this.playing;
    if (!playing) return;
    this.playing = null;
    const now = audioContext()?.currentTime ?? 0;
    playing.out.gain.setTargetAtTime(0, now, 0.08);
    playing.source.stop(now + 0.5);
  }
}
