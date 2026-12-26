import type { Color, Object3D, Vector3 } from 'three';
import type { Physics } from '../../physics/Physics';
import type { NpcCharacter } from '../../entities/npc/NpcCharacter';
import type { Player } from '../../entities/Player';
import { visibleTop } from '../../art/style/measure';
import { isOutdoors } from '../up';
import { Rain } from './rain';
import { RoofMap } from './roofMap';
import { Umbrellas, type UmbrellaHolder } from './umbrellas';
import { smoothstep } from '../../core/mathUtils';
import { SprayBows, type Spray } from './sprayBow';
import { Steam } from './steam';
import { sunOnWet, type WeatherMix } from './weather';

export { Snowfall } from '../Snowfall';

/**
 * **What the weather puts in the park**: the rain, and an umbrella over
 * everybody it would fall on. What the weather *is* comes from `weather.ts`;
 * what it does to the light is `DayNight`'s.
 */

/** It has to be raining this hard before umbrellas go up, and drop under the second before they come down. */
const UP_ABOVE = 0.3;
const DOWN_BELOW = 0.12;
/** Seconds one takes to go up or be put away. */
const UP_IN = 0.7;
/** Something solid this far over her feet is a roof over her. */
const ROOF_OVER = 1.6;

/** Whoever holds one, as both she and the crowd's children are. */
type Body = Player | NpcCharacter;

class Holder implements UmbrellaHolder {
  up = 0;
  readonly body: Body;
  /** Read live: her model is rebuilt when she changes how she looks. */
  private readonly rig: () => { readonly root: Object3D; readonly leftArm: Object3D };
  private readonly sizes: () => { readonly top: number; readonly brim: number };

  constructor(body: Body, rig: Holder['rig'], sizes: Holder['sizes']) {
    this.body = body;
    this.rig = rig;
    this.sizes = sizes;
  }
  get root(): Object3D {
    return this.rig().root;
  }
  get leftArm(): Object3D {
    return this.rig().leftArm;
  }
  get top(): number {
    return this.sizes().top;
  }
  get brim(): number {
    return this.sizes().brim;
  }
  get inChair(): boolean {
    return this.body.usesWheelchair;
  }
}

export class WeatherShow {
  readonly groups: readonly Object3D[];
  private readonly roof: RoofMap;
  private readonly rain: Rain;
  private readonly umbrellas: Umbrellas;
  private readonly steam: Steam;
  private readonly bows: SprayBows;
  private readonly holders: Holder[] = [];
  private out = false;
  private anyUp = false;

  private readonly crowd: readonly NpcCharacter[];

  constructor(physics: Physics, crowd: readonly NpcCharacter[], sprays: readonly Spray[]) {
    this.crowd = crowd;
    this.roof = new RoofMap(physics);
    this.rain = new Rain(this.roof.texture);
    this.umbrellas = new Umbrellas(crowd.length + 1);
    this.steam = new Steam(physics);
    this.bows = new SprayBows(sprays);
    this.groups = [this.rain.group, this.umbrellas.group, this.steam.group, this.bows.group];
  }

  attachPlayer(player: Player): void {
    this.holders.length = 0;
    const hers = { top: 0, brim: 0 };
    const herSizes = (): typeof hers => {
      hers.top = player.topHeight;
      hers.brim = player.hatBrim;
      return hers;
    };
    this.holders.push(new Holder(player, () => player.model, herSizes));
    for (const child of this.crowd) {
      const { rig, height } = child.avatar;
      // The crowd wears no hats, and says how tall it is; a child with a model of
      // her own (`NpcSystem.buildIndividualAvatar`) may have one on.
      const top = child.avatar.member ? height : Math.max(height, visibleTop(rig.root));
      const sizes = { top, brim: 0 };
      this.holders.push(new Holder(child, () => rig, () => sizes));
    }
  }

  /** What the sun does to wet grass and to spray. `middle` is where she is. */
  updateSunlit(dt: number, elapsed: number, mix: Readonly<WeatherMix>, sun: Readonly<Vector3>, light: Color, middle: Vector3): void {
    const up = smoothstep(-0.02, 0.15, sun.y);
    this.steam.update(elapsed, sunOnWet(mix) * up, middle, light);
    this.bows.update(dt, elapsed, up * Math.max(0, 1 - 1.6 * mix.cloud) * (1 - mix.rain), sun);
  }

  /** After everybody has moved. `night` and `space` are the sky's own (`DayNight`). */
  update(dt: number, elapsed: number, mix: Readonly<WeatherMix>, night: number, space: number): void {
    const falling = mix.rain * (1 - Math.min(1, space * 2.5));
    this.rain.update(elapsed, falling, night);
    if (falling > 0) this.roof.update(this.rain.middle);
    if (falling > UP_ABOVE) this.out = true;
    else if (falling < DOWN_BELOW) this.out = false;
    if (!this.out && !this.anyUp) return;

    this.anyUp = false;
    for (const holder of this.holders) {
      const { body } = holder;
      const { x, y, z } = body.position;
      const wants = this.out && body.onOwnFeet && isOutdoors(x, z) && !this.roof.covers(x, y, z, ROOF_OVER);
      holder.up = Math.min(1, Math.max(0, holder.up + (wants ? dt : -dt) / UP_IN));
      // On a ride, or through a door, it is simply not there.
      if (!body.onOwnFeet || !isOutdoors(x, z)) holder.up = 0;
      body.umbrella = holder.up;
      if (holder.up > 0) this.anyUp = true;
    }
    this.umbrellas.update(this.holders);
  }

  dispose(): void {
    this.roof.dispose();
    this.rain.dispose();
    this.umbrellas.dispose();
    this.steam.dispose();
    this.bows.dispose();
  }
}
