import { InstancedBufferAttribute, Matrix4, Sphere, Vector3, type Object3D } from 'three';
import { BEAM_HALF_ANGLE, BEAM_SHADOW_SIZE, BEAMS, beamShadowTarget, bulbLight } from '../../core/bulbLightShader';
import { shadowOnly, type BeamShadow, type BulbLight } from '../BulbLight';
import { BulbGlow } from '../bulbGlow';
import type { ThrillRideSystem } from '../thrillRide/types';
import { FAST_LAMP, FAST_TRACK_PARTS } from './dimensions';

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
 *
 * **The nearest one's throw the shadow of the track** (Jim, 2 January 2027): its rails, ties and supports, on the ground
 * and whatever else is in the beam, sweeping as the train goes. It is a small map of those four meshes and nothing else,
 * drawn only after dark with what the beam lights in the picture (`BulbLight.beamShadow`), and read only inside the beam.
 */
const REACH = 30;
const STRENGTH = 3.4;
/** How far down the beam looks: a metre in this many. */
const DOWN = 1 / 9;
/** No beam for a train further from her than this, metres. */
const SEEN_WITHIN = 110;
/** As another train comes to be the nearest, the shadow goes from one and comes to the other over this many metres between them. */
const HANDS_OVER = 5;

export class Headlights {
  private readonly trains: readonly { readonly front: Object3D; readonly flare: BulbGlow; readonly at: Vector3; distance: number }[];
  private readonly nearest: Headlights['trains'][number][];
  private readonly ahead = new Vector3();
  private readonly shadow: BeamShadow;

  /** `rides`: each such coaster, its track and its trains. */
  constructor(rides: readonly Pick<ThrillRideSystem, 'group' | 'frontCars'>[]) {
    const track = rides.flatMap(({ group }) => FAST_TRACK_PARTS.map((name) => {
      const part = group.getObjectByName(name);
      if (!part) throw new Error(`Headlights: the coaster has no '${name}'`);
      return part;
    }));
    const light = shadowOnly('fastCoaster:headlight-shadow', beamShadowTarget, BEAM_SHADOW_SIZE, REACH, BEAM_HALF_ANGLE);
    light.shadow.radius = 2;
    this.shadow = { light, casters: track, lit: new Sphere(new Vector3(), REACH / 2 / Math.cos(BEAM_HALF_ANGLE)), strength: 0 };
    this.trains = rides.flatMap(({ frontCars }) => frontCars).map((front) => {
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

  /** Tells `lights` how strong each beam is, and whose shadow is in the first, for it to turn on while the park is drawn. */
  update(night: number, her: Readonly<Vector3>, lights: Pick<BulbLight, 'beams' | 'beamShadow'>): void {
    const strengths = lights.beams;
    lights.beamShadow = null;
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
      if (i > 0) continue;
      const { light, lit } = this.shadow;
      light.position.copy(train.at);
      light.target.position.copy(train.at).add(this.ahead);
      light.updateMatrixWorld();
      light.target.updateMatrixWorld();
      lit.center.copy(train.at).addScaledVector(this.ahead, lit.radius);
      this.shadow.strength = Math.min(1, ((this.nearest[1]?.distance ?? Infinity) - train.distance) / HANDS_OVER);
      lights.beamShadow = this.shadow;
    }
  }

  dispose(): void {
    for (const { flare } of this.trains) flare.dispose();
    this.shadow.light.dispose();
  }
}

const byDistance = (a: { distance: number }, b: { distance: number }): number => a.distance - b.distance;
