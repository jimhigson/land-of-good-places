import { Box3, CatmullRomCurve3, Group, Matrix4, Raycaster, Vector3 } from 'three';
import type { InteriorControls } from '../building/Building';
import type { CompanionSeat, Player, RideHolder } from '../../entities/Player';
import { pressZone, type InteractZone } from '../interact';
import type { Actor } from '../players';
import { livePicture } from '../../ui/thingIcon';
import { highlightObject } from '../highlight';
import type { ReptileCreatures } from '../../art/models/reptileCreaturesAssets';
import { createTortoise, type TortoiseHandle } from '../../art/models/reptiles';
import type { ReptileProps } from './props';
import { REPTILE_INNER_X, REPTILE_INNER_Z } from './shell';
import { PLAYER_RADIUS } from '../../core/constants';
import {
  REPTILE_HOUSE_FLOOR_Y,
  REPTILE_HOUSE_ORIGIN_X,
  REPTILE_HOUSE_ORIGIN_Z,
  TORTOISE_RIDE_LOOP,
  TORTOISE_RIDE_PARK,
  TORTOISE_RIDE_PICK_RADIUS,
  TORTOISE_RIDE_SCALE,
  TORTOISE_RIDE_SPEED,
  TORTOISE_RIDE_STAND,
  TORTOISE_RIDE_ZONE_SETBACK,
  type LocalPoint,
} from './layout';

/**
 * **The Tortoise Ride** — Jim, 2 October 2026: *"Yeah, put the two rides in,
 * why not?"* (the spec had dropped it). A big friendly tortoise, Tock's
 * grown-up cousin, parked in the foyer: "Hop on!" and she sits on its shell
 * while it plods out of the foyer, once round the ring past Noodle, and back
 * to where it started, where it puts her down on the stand spot.
 *
 * Shaped like the Sky Cruiser's board/arrive (`coaster/Coaster.ts`) with the
 * tree climb's iso-camera loop (`TreeClimbing.ts`): `Player.beginRide` hands
 * her to us, every frame is one `setRidePose` at the seat's world position,
 * `endRide` at the stand spot, which the put-down rule checks
 * (`world/dismount.ts`). No camera override —
 * the fixed iso camera follows `player.position` on its own, and the HUD
 * hides itself while `player.riding`.
 *
 * **Getting off is any input.** Jim, 2 October 2026, having ridden it: *"the
 * tortoise ride needs a way to get off — jumping or trying to walk anywhere
 * should jump off its back and return to normal play."* So mid-lap a jump,
 * any stick or key movement, or a tap anywhere (`Game`'s tap handler, the
 * tree climb's "tap means come down" branch) is {@link dismount}: a hop off
 * the shell onto clear floor beside the tortoise (`Player.endRide`'s put-down
 * rule, never into a kerb or a case) the same frame, and the tortoise
 * plods the rest of its lap back to the bay on its own. GAME_DESIGN's
 * CONTROL rule: pressing left means go left — here it means get off and go
 * left, which is the same thing one frame later.
 *
 * **Solid as drawn, parked or walking** (#891): the tortoise is one moving
 * solid, posed by its own matrix at every step, so wherever it is drawn it is
 * solid and the parking spot is clear floor the moment it leaves. Her body is
 * out of the world while she rides (`Player.beginRide`). Its footprint at the
 * parking spot — measured off the drawn tortoise standing there, never a
 * figure for it — is held clear of the keep-outs like every other prop's: a
 * figure missed its head, which poked 0.2 m into the doorway's keep-out and,
 * once the tortoise was solid as drawn, pinned her against the door's right
 * post 0.2 m short of the exit band (`check:doorframes`). The lap itself (`TORTOISE_RIDE_LOOP`) runs the ring and
 * the south opening, both wider than the tortoise by a stride; riding
 * bypasses collision, so a bed's kerb could not stop it anyway, which is why
 * the loop is proved against the layout's own path widths rather than trusted.
 */
/**
 * **A plan footprint as a capsule** — two hall-local ends and a half-width —
 * along the longer side of a box: the ends half the shorter side in from the
 * box's ends, so the capsule's round ends reach the box's.
 */
function footprintCapsule(box: Box3): { readonly a: LocalPoint; readonly b: LocalPoint; readonly half: number } {
  const cx = (box.min.x + box.max.x) / 2;
  const cz = (box.min.z + box.max.z) / 2;
  const hx = (box.max.x - box.min.x) / 2;
  const hz = (box.max.z - box.min.z) / 2;
  if (hx >= hz) return { a: { x: cx - (hx - hz), z: cz }, b: { x: cx + (hx - hz), z: cz }, half: hz };
  return { a: { x: cx, z: cz - (hz - hx) }, b: { x: cx, z: cz + (hz - hx) }, half: hx };
}

/** What the ride reads of the frame's input: the two things that mean "off", wherever she is. */
export interface RideInput {
  justPressed(action: 'jump'): boolean;
  readonly moveAmount: number;
}

/** A nudge off the shell: sideways, up a little, and she is walking. */
const HOP_OFF_SIDE = 1.2;
const HOP_OFF_UP = 3;
/** Where she lands, beside the tortoise's flank, before the put-down rule has its say. */
const DISMOUNT_BESIDE = 1.7;
/** Whether her body stood at hall-local (x, z) is wholly inside the hall's walls. */
function inTheHall(x: number, z: number): boolean {
  return Math.abs(x) <= REPTILE_INNER_X - PLAYER_RADIUS && Math.abs(z) <= REPTILE_INNER_Z - PLAYER_RADIUS;
}
/**
 * **How far behind her seat her companion sits on the shell**, metres: past her
 * back (she reaches 0.44 m behind her seat, measured on the seated rig) and on
 * the dome's back slope, where its feet are put on the drawn shell itself
 * (`companionSpot`, ray-cast once). There is no room beside her: the shell is
 * 2.06 m across and she is 1.75 m, holding on.
 */
const COMPANION_BACK = 0.75;

export class TortoiseRide {
  readonly tortoise: TortoiseHandle;
  private readonly root: Group;
  private readonly props: ReptileProps;
  private readonly controls: InteriorControls;
  private readonly loop: CatmullRomCurve3;
  private readonly length: number;
  private readonly seat = new Group();
  /** Her companion's place on the shell behind her — see {@link COMPANION_BACK}. */
  private readonly companionSpot = new Group();
  private readonly at = new Vector3();
  private readonly ahead = new Vector3();
  private readonly seatWorld = new Vector3();
  /** Player one, as the ride was told of her. */
  private player: Player | null = null;
  /** The child on its shell, when she is not player one: it is one child's ride, whoever hopped on first. */
  private other: Actor | null = null;
  /** The tortoise is out on its lap (with or without her). */
  private walking = false;
  /** She is on its shell. */
  private riding = false;
  private along = 0;
  private phase = 0;
  private yaw = (TORTOISE_RIDE_PARK.facing * Math.PI) / 180;

  constructor(root: Group, creatures: ReptileCreatures, props: ReptileProps, controls: InteriorControls) {
    this.root = root;
    this.props = props;
    this.controls = controls;
    this.tortoise = createTortoise(creatures, 2024, TORTOISE_RIDE_SCALE);
    this.tortoise.root.name = 'reptile.tortoise-ride';
    root.add(this.tortoise.root);
    // The seat: on top of the shell, a little back of its middle, so she sits
    // on the dome of it rather than on the neck.
    const shell = new Box3().setFromObject(this.tortoise.shell);
    this.seat.position.set(0, shell.max.y - 0.08, -0.15); // flat-ok: the tortoise's box taken under its root before any lean; the hall is flat (floor y 0, off the sphere)
    this.tortoise.root.add(this.seat);
    // Her companion's feet on the drawn shell behind her: straight down onto
    // the shell's own mesh, in the same unposed frame the seat was set in.
    const behind = this.seat.position.z - COMPANION_BACK;
    this.tortoise.root.updateMatrixWorld(true);
    const ray = new Raycaster(new Vector3(0, shell.max.y + 1, behind), new Vector3(0, -1, 0)); // flat-ok: down the tortoise's own up, before any lean, in the flat hall
    const onShell = ray.intersectObject(this.tortoise.shell, true)[0]?.point.y ?? this.seat.position.y;
    this.companionSpot.position.set(0, onShell, behind);
    this.tortoise.root.add(this.companionSpot);

    this.loop = new CatmullRomCurve3(
      TORTOISE_RIDE_LOOP.map((point) => new Vector3(point.x, 0, point.z)),
      true,
      'centripetal',
    );
    this.length = this.loop.getLength();

    this.park();
    // Its footprint parked, as drawn: the tortoise's own box in the hall's
    // frame, standing in its bay.
    root.updateMatrixWorld(true);
    const parked = new Box3().setFromObject(this.tortoise.root).applyMatrix4(new Matrix4().copy(root.matrixWorld).invert());
    const footprint = footprintCapsule(parked);
    this.props.wall('the tortoise ride, parked', footprint.a, footprint.b, footprint.half);
    // On the physics world (#891): the tortoise as drawn, posed by its own
    // matrix at every step — parked or on its lap — and made here, parked,
    // so it starts in its bay rather than wherever it was drawn before. Her
    // body is out of the world while she rides it (`Player.beginRide`), so
    // it never carries her by pushing.
    props.moving('the tortoise ride', this.tortoise.root, 'hull');
  }

  attachPlayer(player: Player): void {
    this.player = player;
  }

  /** Player one is on its shell: what `Game` and the checks ask. */
  get playerRiding(): boolean {
    return this.riding && !this.other;
  }

  /** `player` is the child on its shell. */
  ridingOf(player: Player): boolean {
    return this.rider === player;
  }

  /** Whoever is on its shell now, or null. */
  private get rider(): Player | null {
    return this.riding ? (this.other?.player ?? this.player) : null;
  }

  /** Back in its bay — for the check. */
  get parked(): boolean {
    return !this.walking;
  }

  /** "Hop on!" — from the chip, or from `/tortoise-ride` once she is in the hall. */
  requestBoard(by?: Actor): boolean {
    const other = by && by.index > 0 ? by : null;
    const player = other ? other.player : this.player;
    if (!player || player.riding || this.walking) return false;
    this.other = other;
    // A tapped walk of player one's; another child's own walk ends as she is sat on it.
    if (!other) this.controls.cancelWalk();
    this.walking = true;
    this.riding = true;
    this.along = 0;
    player.beginRide(this.holder);
    this.place(0);
    return true;
  }

  /** Whoever rides the shell is held by this — and let go by hopping off it. */
  private readonly holder: RideHolder = {
    holding: 'the tortoise',
    letGo: () => this.dismount(),
    // Her companion rides on the shell behind her ({@link COMPANION_BACK}).
    companion: { beside: (seat) => this.companionSeat(seat) },
  };

  /** Her companion's place on the shell this frame, turned as the tortoise is. */
  private companionSeat(seat: CompanionSeat): boolean {
    if (!this.riding) return false;
    this.root.updateMatrixWorld();
    this.companionSpot.getWorldPosition(this.seatWorld);
    seat.x = this.seatWorld.x;
    seat.y = this.seatWorld.y;
    seat.z = this.seatWorld.z;
    seat.facing = this.yaw;
    this.tortoise.root.getWorldQuaternion(seat.turn);
    return true;
  }

  zones(): InteractZone[] {
    // Out on its lap it is nobody's to hop on: it is back in its bay in a minute.
    if (this.riding) return [];
    const yaw = (TORTOISE_RIDE_PARK.facing * Math.PI) / 180;
    const zoneX = TORTOISE_RIDE_PARK.x - Math.sin(yaw) * TORTOISE_RIDE_ZONE_SETBACK;
    const zoneZ = TORTOISE_RIDE_PARK.z - Math.cos(yaw) * TORTOISE_RIDE_ZONE_SETBACK;
    return [
      pressZone(
        {
          id: 'reptile:tortoiseRide',
          label: 'Tortoise ride',
          x: REPTILE_HOUSE_ORIGIN_X + zoneX,
          y: 1,
          z: REPTILE_HOUSE_ORIGIN_Z + zoneZ,
          pickRadius: TORTOISE_RIDE_PICK_RADIUS,
          standX: REPTILE_HOUSE_ORIGIN_X + TORTOISE_RIDE_STAND.x,
          standZ: REPTILE_HOUSE_ORIGIN_Z + TORTOISE_RIDE_STAND.z,
          verb: 'Ride',
          highlight: highlightObject(this.tortoise.root),
          // One child's ride at a time: whoever hopped on first.
          everyone: true,
        },
        (by) => {
          this.requestBoard(by);
        },
        'turtle',
        'Hop on!',
        // Grandpa Tock himself (`ui/thingIcon.ts`).
        () => livePicture('reptile:tortoise', this.tortoise.root),
      ),
    ];
  }

  /**
   * Off the shell, onto clear floor beside the tortoise, walking — from a
   * jump, a movement, or a tap. A no-op when she is not on it.
   */
  dismount(): void {
    const player = this.rider;
    if (!player || !this.riding) return;
    this.riding = false;
    this.other = null;
    // Beside its flank, on the side away from the ring's middle — the beds and
    // Noodle's kerb are inboard of the ring, the open floor outboard — and
    // `endRide`'s put-down rule moves her from there if that spot is not clear.
    // **Unless that side is through the hall's wall**: by its bay the lap runs
    // a stride inside the south wall, and the outboard spot there was past it.
    // The rule's nearest spot that fitted was then outside the hall, on its
    // floor slab's lip, and the hop off carried her over its edge into the
    // void (#891, check:exits). The inboard flank is always the hall's floor.
    const sideX = Math.cos(this.yaw);
    const sideZ = -Math.sin(this.yaw);
    const awayFromMiddle = sideX * this.at.x + sideZ * this.at.z >= 0 ? 1 : -1;
    const outward = inTheHall(this.at.x + sideX * awayFromMiddle * DISMOUNT_BESIDE, this.at.z + sideZ * awayFromMiddle * DISMOUNT_BESIDE)
      ? awayFromMiddle
      : -awayFromMiddle;
    player.endRide({
      x: REPTILE_HOUSE_ORIGIN_X + this.at.x + sideX * outward * DISMOUNT_BESIDE,
      y: REPTILE_HOUSE_FLOOR_Y,
      z: REPTILE_HOUSE_ORIGIN_Z + this.at.z + sideZ * outward * DISMOUNT_BESIDE,
      facing: this.yaw,
      velocity: { x: sideX * outward * HOP_OFF_SIDE, y: HOP_OFF_UP, z: sideZ * outward * HOP_OFF_SIDE },
    });
  }

  /** `input`: player one's; another child on the shell gets off with her own. */
  update(dt: number, elapsed: number, input?: RideInput): void {
    const hers = this.other ? (this.other.controls ?? undefined) : input;
    if (this.riding && hers && (hers.justPressed('jump') || hers.moveAmount > 0.22)) this.dismount();
    if (this.walking) {
      this.along += TORTOISE_RIDE_SPEED * dt;
      if (this.along >= this.length) {
        this.arrive();
      } else {
        this.phase = (this.phase + dt * 1.1) % 1;
        this.tortoise.setWalkPhase(this.phase, 1);
        this.place(this.along);
      }
    } else {
      this.tortoise.setWalkPhase(0, 0);
    }
    this.tortoise.update(dt, elapsed);
  }

  /** The tortoise at `along` metres round the lap, and her on its seat. */
  private place(along: number): void {
    const u = Math.min(along / this.length, 0.9999);
    this.loop.getPointAt(u, this.at);
    this.loop.getPointAt(Math.min((along + 0.4) / this.length, 0.9999), this.ahead);
    const dx = this.ahead.x - this.at.x;
    const dz = this.ahead.z - this.at.z;
    if (Math.hypot(dx, dz) > 1e-4) this.yaw = Math.atan2(dx, dz);
    this.tortoise.root.position.set(this.at.x, 0, this.at.z);
    this.tortoise.root.rotation.y = this.yaw;
    if (!this.riding) return;
    this.root.updateMatrixWorld();
    this.seat.getWorldPosition(this.seatWorld);
    this.rider?.setRidePose(this.seatWorld.x, this.seatWorld.y, this.seatWorld.z, this.yaw);
  }

  /** Back at the parking spot: the tortoise parks, and she gets off at the stand. */
  private arrive(): void {
    const player = this.rider;
    this.riding = false;
    this.other = null;
    this.walking = false;
    this.along = 0;
    this.park();
    if (!player) return;
    player.endRide({
      x: REPTILE_HOUSE_ORIGIN_X + TORTOISE_RIDE_STAND.x,
      y: REPTILE_HOUSE_FLOOR_Y,
      z: REPTILE_HOUSE_ORIGIN_Z + TORTOISE_RIDE_STAND.z,
      facing: (TORTOISE_RIDE_STAND.facing * Math.PI) / 180,
    });
  }

  private park(): void {
    this.yaw = (TORTOISE_RIDE_PARK.facing * Math.PI) / 180;
    this.tortoise.root.position.set(TORTOISE_RIDE_PARK.x, 0, TORTOISE_RIDE_PARK.z);
    this.tortoise.root.rotation.y = this.yaw;
  }
}
