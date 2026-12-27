import { InstancedBufferAttribute, Matrix4, Vector3, type Object3D } from 'three';
import { BEAMS, bulbLight } from '../../core/bulbLightShader';
import { BulbGlow } from '../bulbGlow';
import { FAST_LAMP } from './dimensions';

/**
 * **The Rollercoaster's headlights** (Jim, 26 Dec 2026: *"headlights that light
 * the way in front of it"*): the two lamps on the nose of every train shine
 * after dark, and light the track, the supports and the ground before it.
 *
 * The light is no light of three's, which every lit thing in the park would pay
 * for: it is a cone worked out in the shader the fairy lights already have
 * (`core/bulbLightShader.ts`), nothing but a question asked while it is off.
 * A train has one cone for its two lamps, and only the {@link BEAMS} trains
 * nearest her have one; every train's lamps shine.
 */
const REACH = 30;
const STRENGTH = 3.4;
/** How far down the beam looks: a metre in this many. */
const DOWN = 1 / 9;
/** No beam for a train further from her than this, metres. */
const SEEN_WITHIN = 110;

export class Headlights {
  private readonly trains: readonly { readonly front: Object3D; readonly flare: BulbGlow; readonly at: Vector3; distance: number }[];
  private readonly nearest: Headlights['trains'][number][];
  private readonly ahead = new Vector3();

  /** `fronts`: the first car of every train. */
  constructor(fronts: readonly Object3D[]) {
    this.trains = fronts.map((front) => {
      const places = new Float32Array(32);
      [-1, 1].forEach((side, i) => new Matrix4().makeTranslation(side * FAST_LAMP.x, FAST_LAMP.y, FAST_LAMP.z).toArray(places, i * 16));
      const flare = new BulbGlow(
        'fastCoaster:headlights',
        { instanceMatrix: new InstancedBufferAttribute(places, 16), instanceColor: null, count: 2 },
        { reach: 1.5, middle: 0.3, front: 0.35 },
        0xffe6a8,
      );
      front.add(flare.mesh);
      return { front, flare, at: new Vector3(), distance: Infinity };
    });
    this.nearest = [...this.trains];
  }

  /** `strengths`: `BulbLight.beams`, how strong each beam is, for it to turn on while the park is drawn. */
  update(night: number, her: Readonly<Vector3>, strengths: Float32Array): void {
    for (const train of this.trains) {
      train.flare.update(night);
      if (night <= 0) continue;
      train.front.updateWorldMatrix(true, false);
      train.front.localToWorld(train.at.set(0, FAST_LAMP.y, FAST_LAMP.z));
      train.distance = train.at.distanceTo(her);
    }
    if (night > 0) this.nearest.sort(byDistance);
    for (let i = 0; i < BEAMS; i += 1) {
      const train = this.nearest[i];
      strengths[i] = 0;
      if (night <= 0 || !train || train.distance > SEEN_WITHIN) continue;
      strengths[i] = STRENGTH * night * Math.min(1, (SEEN_WITHIN - train.distance) / 15);
      this.ahead.set(0, -DOWN, 1).transformDirection(train.front.matrixWorld);
      bulbLight.beam[i]!.set(train.at.x, train.at.y, train.at.z, 0);
      bulbLight.beamWay[i]!.set(this.ahead.x, this.ahead.y, this.ahead.z, 1 / REACH);
    }
  }

  dispose(): void {
    for (const { flare } of this.trains) flare.dispose();
  }
}

const byDistance = (a: { distance: number }, b: { distance: number }): number => a.distance - b.distance;
