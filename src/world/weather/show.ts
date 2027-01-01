import type { Color, DirectionalLight, Object3D, PerspectiveCamera, Texture, Vector3, WebGLRenderer } from 'three';
import type { Physics } from '../../physics/Physics';
import type { NpcCharacter } from '../../entities/npc/NpcCharacter';
import type { Player } from '../../entities/Player';
import { visiblePoints } from '../../art/style/measure';
import { isOutdoors } from '../up';
import type { Actor, ParkPlayers } from '../players';
import { Mist } from './mist';
import { air, OLD_MIST } from '../../core/air';
import { Pollen } from './pollen';
import { Parting } from './parting';
import { Rain } from './rain';
import { RoofMap } from './roofMap';
import { crowdRoom, PAST_HAIR, type UmbrellaRoom } from '../../entities/umbrellaPose';
import { roomPast, Umbrellas, type UmbrellaHolder } from './umbrellas';
import { smoothstep } from '../../core/mathUtils';
import { SprayBows, type Spray } from './sprayBow';
import { Steam } from './steam';
import { sunOnWet, sunShines, type WeatherMix } from './weather';

export { Snowfall } from '../Snowfall';
export { Snowballs } from '../snowballs/Snowballs';
export { Weather } from './weather';
export { SKY_BOW } from './skyBow';
export { SKY_BANDS } from './skyBands';

/**
 * **What the weather puts in the park**: the rain, an umbrella over everybody
 * it would fall on, mist and rays of sun, steam and small rainbows. What the weather *is* comes from `weather.ts`;
 * what it does to the light is `DayNight`'s.
 */

/** It has to be raining this hard before umbrellas go up, and drop under the second before they come down. */
const UP_ABOVE = 0.3;
const DOWN_BELOW = 0.12;
/** Seconds one takes to go up or be put away. */
const UP_IN = 0.7;
/** Something solid this far over her feet is a roof over her. */
const ROOF_OVER = 1.6;
/** How wide a gap a person, a pet and a train's car leave in the mist, metres squared. */
const PARTS = { person: 1.5, pet: 0.7, car: 3.5 } as const;

/** The most of an audience that hold one. */
const MOST_WATCHING = 32;

/** Whoever holds one, as both she and the crowd's children are. */
type Body = Player | NpcCharacter;

class Holder implements UmbrellaHolder {
  readonly body: Body;
  /** Read live: her model is rebuilt when she changes how she looks. */
  private readonly arm: () => Object3D;
  private readonly past: () => UmbrellaRoom;

  constructor(body: Body, arm: Holder['arm'], past: Holder['past']) {
    this.body = body;
    this.arm = arm;
    this.past = past;
  }
  /** The one number both what is drawn and how her arm is posed are made from. */
  get up(): number {
    return this.body.umbrella;
  }
  set up(up: number) {
    this.body.umbrella = up;
  }
  /** On a ride, or through a door, it is simply not there. */
  get mayHold(): boolean {
    return this.body.onOwnFeet && isOutdoors(this.body.position.x, this.body.position.z);
  }
  /** Eating what takes both hands: down it comes until she has done. */
  get handsFull(): boolean {
    return 'eating' in this.body && this.body.eating.bothHands;
  }
  get leftArm(): Object3D {
    return this.arm();
  }
  get room(): UmbrellaRoom {
    return this.past();
  }
}

/**
 * **Other people under the rain than the park's**: the fireworks' crowd, whom
 * the park's own children are put away for (`World`). While `watching`, the
 * umbrellas are theirs and hers.
 */
export interface RainAudience {
  readonly watching: boolean;
  /** Everybody but her who has one to hold. */
  readonly holders: readonly (UmbrellaHolder & { up: number })[];
}

export class WeatherShow {
  readonly groups: readonly Object3D[];
  private readonly roof: RoofMap;
  private readonly rain: Rain;
  private readonly umbrellas: Umbrellas;
  private readonly steam: Steam;
  private readonly bows: SprayBows;
  private readonly mist = new Mist();
  private readonly parting = new Parting();
  readonly pollen = new Pollen();
  private readonly train: readonly Object3D[];
  private readonly holders: Holder[] = [];
  /** The children playing after player one: kept, so they are still holders if player one is handed over again. */
  private readonly others: Holder[] = [];
  /** Children after player one whose line of pets has not yet been seen: empty with one player, and once each has hers. */
  private readonly petless: Actor[] = [];
  private out = false;
  private anyUp = false;

  private readonly crowd: readonly NpcCharacter[];
  private readonly audience: RainAudience | null;
  /** Her and the audience, as {@link Umbrellas} takes them, from when they sit down. */
  private readonly seated: (UmbrellaHolder & { up: number })[] = [];
  /** {@link seated}, and after them the children playing after player one ({@link sheltered}). */
  private readonly seatedAndOthers: (UmbrellaHolder & { up: number })[] = [];

  constructor(physics: Physics, crowd: readonly NpcCharacter[], audience: RainAudience | null, sprays: readonly Spray[], train: readonly Object3D[]) {
    this.train = train;
    this.crowd = crowd;
    this.audience = audience;
    this.roof = new RoofMap(physics);
    this.rain = new Rain(this.roof.texture);
    // Her, and a second child playing.
    this.umbrellas = new Umbrellas(Math.max(crowd.length, MOST_WATCHING) + 2);
    this.steam = new Steam(physics);
    this.bows = new SprayBows(sprays);
    this.groups = [this.rain.group, this.umbrellas.group, this.steam.group, this.bows.group, this.mist.group, this.pollen.group];
  }

  attachPlayer(player: Player): void {
    this.holders.length = 0;
    this.holders.push(this.holderFor(player));
    this.parting.add([player.group], PARTS.person);
    for (const child of this.crowd) {
      const { rig, height } = child.avatar;
      // The crowd wears no hats but Santa's, and says how tall it is; a child with a
      // model of her own (`NpcSystem.buildIndividualAvatar`) may have any on.
      const its = child.avatar.member
        ? crowdRoom(height / rig.root.scale.y)
        : roomPast((visit) => visiblePoints(rig.head, visit, rig.body));
      this.holders.push(new Holder(child, () => rig.leftArm, () => its));
    }
    // Every child after player one, after the crowd: the first holder is player one, whose umbrella is the rainbow one.
    for (const other of this.others) this.holders.push(other);
  }

  /**
   * Every child playing after player one has an umbrella up in the rain as
   * she has, and the rain parts round her: the park's list of players, handed
   * over once (`players/ParkPlayers.ts`).
   */
  attachPlayers(players: ParkPlayers): void {
    players.forEachNowAndLater((actor) => {
      if (actor.index === 0) return;
      const holder = this.holderFor(actor.player);
      this.others.push(holder);
      this.holders.push(holder);
      this.parting.add([actor.player.group], PARTS.person);
      // Her pets part the rain too, once she has a line of them: made after she is put in the park.
      this.petless.push(actor);
    });
  }

  /** A child playing, as somebody who holds an umbrella: with room past whatever hat she has on. */
  private holderFor(player: Player): Holder {
    let hat: Object3D | null = null;
    let room = PAST_HAIR;
    const herRoom = (): UmbrellaRoom => {
      // Measured once for each hat, at its full size.
      const on = player.hatShape;
      if (on !== hat) {
        hat = on;
        room = on ? roomPast((visit) => visiblePoints(on, (at) => visit(at.setY(at.y + player.model.hatAnchorHeight)))) : PAST_HAIR;
      }
      return room;
    };
    return new Holder(player, () => player.model.leftArm, herRoom);
  }

  /** `pets` is read live. */
  attachPets(pets: readonly Object3D[]): void {
    this.parting.add(pets, PARTS.pet);
    this.parting.add(this.train, PARTS.car);
    this.parting.add(this.crowd.map((child) => child.avatar.rig.root), PARTS.person);
  }

  /** The mist and the rays of sun; `space` is the sky's own (`DayNight`). True while there are any, so everything's distance is wanted however far off. */
  updateAir(dt: number, elapsed: number, mix: Readonly<WeatherMix>, space: number, sun: Readonly<Vector3>, light: DirectionalLight, haze: Color, middle: Vector3, hour: number): void {
    const up = smoothstep(0.03, 0.2, sun.y);
    const here = 1 - Math.min(1, space * 2.5);
    const beams = up * (0.9 * mix.sun + 0.5 * mix.mist) * (1 - mix.rain) * (1 - 0.6 * mix.cloud);
    // A light wind, always.
    air.x = 0.9 * elapsed;
    air.y = 0.4 * elapsed;
    // Some lies in the hollows round sunrise on any dry day.
    const early = OLD_MIST ? 0 : 0.5 * smoothstep(0.19, 0.25, hour) * (1 - smoothstep(0.31, 0.37, hour)) * (1 - Math.max(mix.rain, mix.snow));
    const lying = Math.max(mix.mist, early);
    this.mist.update(dt, elapsed, lying * here, beams * here, sun, light, haze);
    if (lying > 0.003) this.parting.update(dt, this.mist, middle);
  }

  get inTheAir(): boolean {
    return this.mist.about;
  }

  /** Lays the mist over the pictures drawn from now on, or no longer: only the game's own view has it, not the suite's telly. */
  layAir(on: boolean): void {
    this.mist.mesh.visible = on && this.mist.about;
  }

  /** `depth` is how far everything in the picture is; nothing has touched the screen yet. */
  beforeAir(renderer: WebGLRenderer, camera: PerspectiveCamera, depth: Texture, light: DirectionalLight): void {
    this.mist.before(renderer, camera, depth, light);
  }

  /** What the sun does to wet grass and to spray. `middle` is where she is. */
  updateSunlit(dt: number, elapsed: number, mix: Readonly<WeatherMix>, sun: Readonly<Vector3>, light: Color, middle: Vector3): void {
    const up = smoothstep(0.03, 0.2, sun.y);
    this.steam.update(elapsed, sunOnWet(mix) * up, middle, light);
    // All day, not only after rain: "rainbows all day" (Jim, 26 Dec 2026).
    this.bows.update(dt, elapsed, sunShines(mix) * up);
  }

  /** After everybody has moved. `night` and `space` are the sky's own (`DayNight`); `snowing`, 0..1, is how much snow falls. */
  update(dt: number, elapsed: number, mix: Readonly<WeatherMix>, night: number, space: number, snowing: number): void {
    for (let i = this.petless.length - 1; i >= 0; i -= 1) {
      const line = this.petless[i]!.parade;
      if (!line) continue;
      this.parting.add(line.group.children, PARTS.pet);
      this.petless.splice(i, 1);
    }
    const here = 1 - Math.min(1, space * 2.5);
    // On clear nights and misty ones. None while snow is falling, which it would be taken for.
    this.pollen.update(elapsed, (1 - snowing) * night * here * (1 - Math.min(1, mix.rain * 3)) * (1 - smoothstep(0.5, 0.8, mix.cloud)));
    const falling = mix.rain * here;
    this.rain.update(elapsed, falling, night);
    if (falling > 0) this.roof.update(this.rain.middle);
    if (falling > UP_ABOVE) this.out = true;
    else if (falling < DOWN_BELOW) this.out = false;
    if (this.audience?.watching) return this.shelter(this.audience.holders, dt);
    this.seated.length = 0;
    if (!this.out && !this.anyUp) return;

    this.anyUp = false;
    for (const holder of this.holders) {
      const { x, y, z } = holder.body.position;
      const may = holder.mayHold;
      const wants = this.out && may && !holder.handsFull && !this.roof.covers(x, y, z, ROOF_OVER);
      holder.up = may ? Math.min(1, Math.max(0, holder.up + (wants ? dt : -dt) / UP_IN)) : 0;
      if (holder.up > 0) this.anyUp = true;
    }
    this.umbrellas.update(this.holders);
  }

  /** The fireworks' crowd and her on her bench, all out under the sky. The park's children keep theirs as they were. */
  private shelter(watching: RainAudience['holders'], dt: number): void {
    const her = this.holders[0];
    if (!her) return;
    if (this.seated.length === 0) {
      this.seated.push(her, ...watching);
      this.seatedAndOthers.length = 0;
      // They have been sitting there a while.
      for (const holder of this.seated) holder.up = this.out ? 1 : 0;
    }
    for (const holder of this.seated) holder.up = Math.min(1, Math.max(0, holder.up + (this.out ? dt : -dt) / UP_IN));
    // A child playing after player one keeps hers by the park's own rule, watching beside her or off about the park: after the audience's.
    for (const holder of this.others) {
      const { x, y, z } = holder.body.position;
      const may = holder.mayHold;
      const wants = this.out && may && !holder.handsFull && !this.roof.covers(x, y, z, ROOF_OVER);
      holder.up = may ? Math.min(1, Math.max(0, holder.up + (wants ? dt : -dt) / UP_IN)) : 0;
    }
    this.anyUp = true;
    this.umbrellas.update(this.others.length > 0 ? this.sheltered() : this.seated);
  }

  /** The audience and her, and then every child playing after her: the list is kept, and made again only when its length is wrong. */
  private sheltered(): readonly (UmbrellaHolder & { up: number })[] {
    const { seated, others, seatedAndOthers } = this;
    if (seatedAndOthers.length !== seated.length + others.length) {
      seatedAndOthers.length = 0;
      seatedAndOthers.push(...seated, ...others);
    }
    return seatedAndOthers;
  }

  /** While the park is not drawn: whoever has come indoors has put hers away, and her arm is her own again. */
  passUnseen(): void {
    if (!this.anyUp) return;
    let away = false;
    for (const holder of this.holders) {
      if (holder.up <= 0 || holder.mayHold) continue;
      holder.up = 0;
      away = true;
    }
    if (away) this.umbrellas.update(this.holders);
  }

  dispose(): void {
    this.roof.dispose();
    this.rain.dispose();
    this.umbrellas.dispose();
    this.steam.dispose();
    this.bows.dispose();
    this.mist.dispose();
    this.pollen.dispose();
  }
}
