import { Group, Vector3 } from 'three';
import type { CompanionSeat, Player, RideHolder } from '../entities/Player';
import type { DressingSpot } from './DressUpScene';

/**
 * Where the pet at the front of her line stands while she is dressed: this far
 * to her side, in metres, level with her — her radius (0.62 m), a pet's
 * half-width and a hand's breadth between them, so it is in the picture of all
 * of her and never in front of her. The rest of her line is in her backpack,
 * as on a ride (Jim, 19 Oct 2026: on any ride all pets but one hop into her
 * backpack, one sits beside her). Without it her line stood where it had
 * walked to — in front of her, between her and the camera.
 */
export const COMPANION_SIDE = 1.1;

/**
 * **She walks out of where she was dressed**, to clear floor in front of it
 * (`DressingSpot.out`), while the view sweeps back out to her: her pet beside
 * her, held until she is there. Left inside, a push down the screen ran her
 * into the clothes on the wall and she stood there (Dec 2026).
 */
export class StepOut {
  private readonly holder: RideHolder;
  private readonly seat = new Group();
  private readonly player: Player;
  private readonly spot: DressingSpot;
  private readonly seconds: number;
  private for = 0;
  private finished = false;

  constructor(player: Player, spot: DressingSpot, seconds: number) {
    this.player = player;
    this.spot = spot;
    this.seconds = seconds;
    this.holder = {
      holding: 'her walk out of her wardrobe',
      letGo: () => this.finish(),
      companion: { beside: (seat) => this.companionSeat(seat) },
    };
    player.beginRide(this.holder);
    player.ridePosture = 'walking';
    this.update(0);
  }

  /** She is out, and on her own feet. */
  get done(): boolean {
    return this.finished;
  }

  update(dt: number): void {
    if (this.finished) return;
    this.for += dt;
    const { spot, player } = this;
    const k = Math.min(1, this.for / this.seconds);
    const x = spot.x + (spot.out.x - spot.x) * k;
    const z = spot.z + (spot.out.z - spot.z) * k;
    player.setScriptedWalk(Math.hypot(spot.out.x - spot.x, spot.out.z - spot.z) / this.seconds); // flat-ok: along an interior's flat floor
    player.setRidePose(x, spot.y, z, spot.facing);
    this.seat.position.set(x, spot.y, z);
    this.seat.rotation.y = spot.facing;
    if (k === 1) this.finish();
  }

  /** Out now: what else wants her takes her from there. */
  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    if (this.player.rideHolder === this.holder) this.player.endRide({ ...this.spot.out, y: this.spot.y, facing: this.spot.facing });
  }

  private companionSeat(seat: CompanionSeat): boolean {
    if (this.finished) return false;
    this.seat.updateMatrixWorld();
    this.seat.localToWorld(_side.set(COMPANION_SIDE, 0, 0));
    seat.x = _side.x;
    seat.y = _side.y;
    seat.z = _side.z;
    seat.facing = this.spot.facing;
    this.seat.getWorldQuaternion(seat.turn);
    return true;
  }
}

const _side = /* @__PURE__ */ new Vector3();
