import type { Group, PerspectiveCamera } from 'three';
import type { FrameContext } from '../../core/types';
import type { Player } from '../../entities/Player';
import type { Physics } from '../../physics/Physics';
import type { Actor } from '../players';
import { Passenger, type PassengerSeat } from '../rides/passenger';
import { Chute, HER_CHUTE } from './Chute';
import type { HerPack } from './herPack';
import type { LandingAsk } from './landing';
import type { FallenChute, ParachuteJump, ParachuteStart } from './ParachuteJump';
import { PARACHUTE } from './parachutePart';

/**
 * **The other child in the balloon's basket** (two playing; Jim, 1 Jan 2027:
 * *"Both in the same vehicle: full screen, outside view of both"*): stood
 * beside the child whose flight it is, carried with the basket, with **her
 * own parachute, her own pack and her own jump**, floating down under her own
 * controls with her own pets under theirs. Everything else about the flight
 * is `BalloonRide`'s, which keeps one of these.
 */
export class BalloonFriend {
  private seat: Passenger | null = null;
  /** Her jump, from the leap until she is on her feet, and whose it is. */
  private jump: ParachuteJump | null = null;
  private jumper: Actor | null = null;
  /** Her own parachute and pack, made the first time a second child gets in. */
  private chute: Chute | null = null;
  private pack: HerPack | null = null;
  private packOf: Player | null = null;
  private falling: FallenChute[] = [];
  private readonly group: Group;
  private readonly physics: Physics;

  constructor(group: Group, physics: Physics) {
    this.group = group;
    this.physics = physics;
  }

  /** Whether a second child is stood in the basket. */
  get riding(): boolean {
    return this.seat !== null;
  }

  /** Whether she is in the basket, or floating down from it. */
  get busy(): boolean {
    return this.seat !== null || this.jump !== null;
  }

  /** The child in the basket beside the first, or null. */
  get by(): Actor | null {
    return this.seat?.by ?? null;
  }

  /** Whether it is `player` stood in the basket beside the first child. */
  has(player: Player | null | undefined): boolean {
    return this.seat !== null && this.seat.player === player;
  }

  /** Into the basket beside the first child. */
  board(by: Actor, place: PassengerSeat): void {
    this.seat = new Passenger(by, {
      ...place,
      left: () => {
        this.seat = null;
        place.left?.();
      },
    });
    this.fetchPack();
  }

  /** In the air her picture is the ride's from outside: the one the two share, and hers alone if the first child gets out. */
  watch(camera: PerspectiveCamera): void {
    const { seat } = this;
    if (!seat) return;
    seat.boarding.camera = seat.boarding.outside = camera;
    seat.player.label.withhold();
  }

  /** Her pack, once the parachute's part is here: without it she has no jump. */
  private fetchPack(): boolean {
    const player = this.seat?.player;
    const kit = PARACHUTE.loaded;
    if (!player || !kit) return false;
    if (this.packOf !== player) {
      this.pack?.dispose();
      this.pack = new kit.HerPack(player);
      this.packOf = player;
    }
    return true;
  }

  /** May she jump out, with the basket `high` enough? */
  mayJump(high: boolean): boolean {
    return high && this.seat !== null && this.fetchPack();
  }

  /** Out she jumps, as the first child does: handed straight from her place in the basket to her parachute. */
  jumpOut(ask: LandingAsk, start: ParachuteStart): boolean {
    const seat = this.seat;
    const kit = PARACHUTE.loaded;
    if (!seat || !kit || !this.fetchPack() || !this.pack) return false;
    const { by } = seat;
    this.chute ??= new Chute(HER_CHUTE);
    const jump = new kit.ParachuteJump(ask, by.player, this.chute, this.pack, by.parade, start);
    this.jump = jump;
    this.jumper = by;
    this.group.add(jump.group);
    // Handed straight on: the parachute has her now, and her line with her.
    seat.handOn(jump.holder);
    return true;
  }

  /** Whether it is `player` who floats down under the second parachute. */
  parachutes(player: Player): boolean {
    return (this.jump?.active ?? false) && this.jumper?.player === player;
  }

  steerTo(x: number, z: number): void {
    this.jump?.steerTo(x, z);
  }

  /** A frame, after the basket has moved. `context` is player one's frame: another child's jump is steered by her own. */
  update(context: FrameContext): void {
    const seat = this.seat;
    if (seat) {
      seat.carry();
      seat.player.ridePosture = 'walking';
      seat.player.setScriptedWalk(0);
    }
    const jump = this.jump;
    if (jump) {
      jump.update(this.jumper?.index === 0 ? context : (this.jumper?.frame ?? context));
      if (!jump.active) {
        this.falling.push(...jump.fallen());
        for (const { chute } of this.falling) this.group.add(chute.root);
        jump.group.removeFromParent();
        this.jump = null;
        this.jumper = null;
      }
    }
    if (this.falling.length === 0) return;
    let left = 0;
    for (const fallen of this.falling) {
      if (fallen.chute.fall(context.dt, fallen.wearer, this.physics)) this.falling[left++] = fallen;
      else this.clear(fallen);
    }
    this.falling.length = left;
  }

  /** Off, now, at the ride's way out: the flight is over, or the first child ended it. */
  off(): void {
    this.seat?.off();
  }

  /** The landed canopies gone at once: nobody is there to see them come down. */
  passUnseen(): void {
    for (const fallen of this.falling) this.clear(fallen);
    this.falling.length = 0;
  }

  private clear({ chute, wearer }: FallenChute): void {
    wearer.wearPack('off');
    if (chute === this.chute) chute.pack();
    else chute.dispose();
  }

  dispose(): void {
    this.off();
    for (const fallen of this.jump?.fallen() ?? []) this.clear(fallen);
    this.jump = null;
    this.passUnseen();
    this.chute?.dispose();
    this.pack?.dispose();
  }
}
