import { Quaternion, Vector3 } from 'three';
import {
  PLAYER_BOB_CYCLES_PER_METRE,
  PLAYER_BOB_HEIGHT,
  PLAYER_MAX_SPEED,
  PLAYER_TURN_SPEED,
} from '../../core/constants';
import { clamp, clamp01, damp, lerp, smoothstep, TAU, turnTowards } from '../../core/mathUtils';
import type { Physics } from '../../physics/Physics';
import { terrainHeight } from '../../world/terrain';
import { faceOnGround } from '../../world/up';
import type { Expression } from '../../art/style/faces';
import { createIntent, clearIntent, RUN_INTENT, type CharacterDriver, type CharacterIntent, type GroundHolder } from './driver';
import type { NpcAvatar } from './npcAvatar';
import { applyRidePose, type RidePosture } from '../ridePose';
import { layKick } from '../kickPose';
import { layFlight } from '../flightPose';
import { SnowArm } from '../SnowArm';
import { holdUmbrella, UMBRELLA_TOPS } from '../umbrellaPose';
import { poseInWheelchair } from '../../art/models/wheelchair';
import { CrowdBody } from './crowdBody';

/**
 * A character that is not the player.
 *
 * Deliberately the same shape as {@link Player}: accelerate towards a desired
 * velocity, walk a body through the same physics world with the same character
 * controller ({@link CrowdBody}: her `CharacterBody`, with a quick path for open
 * ground), and animate off distance travelled so the legs never skate. What is
 * different is only where the intent comes from — the player reads devices,
 * this reads a {@link CharacterDriver}.
 *
 * That is the whole point of the split. Swap the driver for one fed by network
 * packets and this class becomes a remote player, with no change here: it is
 * already running the same movement and the same collision as the local one, so
 * a remote child bumps into the same wall at the same place.
 *
 * The model is whatever {@link NpcAvatar} the caller hands in. For an ordinary
 * background child that is a rig inside a `KidCrowd` — posing it means writing
 * joint transforms and letting the crowd upload the instance matrices, see
 * `kidCrowd.ts` for why — but nothing here actually depends on that: a pinned,
 * named NPC whose look needs a hat or a pet hands in a one-off
 * `CharacterModel`-backed avatar instead (see `NpcSystem.ts`'s
 * `buildIndividualAvatar`), and this class poses it exactly the same way.
 */

/**
 * Comfortable child walking pace. A full run is this times `RUN_INTENT`.
 *
 * **Exported since 7 August**, because it was not and the cat bus arrival
 * therefore invented its own `KID_WALK_SPEED = 1.5`. Eleven children walked
 * into the park at 46–75% of the pace of every other child in it, and Jim
 * spotted it immediately: *"they walk unnaturally slowly into the park"*. This
 * is the same disease as #232, where `check:crowd` hard-codes 1.85 against this
 * shipping 2.55 — a second copy of a number nobody can see is wrong from the
 * outside. Anything that walks a child anywhere reads this.
 */
export const NPC_WALK_SPEED = 2.55;

const NPC_ACCELERATION = 18;
const NPC_DECELERATION = 16;

/** How fast a child with a jet pack flies, metres a second: as fast as the player does (`Player.fly`). */
export const NPC_FLY_SPEED = PLAYER_MAX_SPEED;
/** How quickly she gets to it, and the most she rolls into a turn, radians, and how much for each radian a second she turns. */
const FLY_ACCELERATION = 13;
const FLY_BANK_MOST = 0.42;
const FLY_BANK = 0.3;
/** How far a flying child leans the way she goes, flat out, radians. */
const FLY_LEAN = 0.44;
/** Slower than this along the ground, metres a second, she hovers, and does not turn to face it. */
const HOVERS = 0.6;

/** Narrower than the player, so two children pass each other on a path. */
export { NPC_RADIUS } from '../../core/constants';
import { NPC_RADIUS } from '../../core/constants';

const NPC_JUMP_SPEED = 4.6;

/** The fastest a child goes, walking, running or stepping aside: flat out, metres a second. */
const FLAT_OUT = NPC_WALK_SPEED * RUN_INTENT;

/**
 * **How fast a child let go somewhere she does not fit is walked out to where
 * she does**, metres a second (`NpcCharacter.comeBack`): the 3 m/s the
 * collision world always eased anything out of anything else at.
 */
const ESCORT_SPEED = 3;

/** How far from where she is let go a floor she fits on is looked for, metres. */
const BACK_REACH = 2;
const _spot = new Vector3();
const _change = /* @__PURE__ */ new Vector3();
/** Places she is walked to, each taken before she gets there, until she is simply put down: she is never walked about for ever. Four were too few: a pet going her way took all four, and she jumped 0.25 m. */
const ESCORT_PLACES = 12;
/**
 * How far from her spot a child new to the park is looked a standing place for,
 * metres. Wide enough to get her out from under a bridge: on park 5 one's spot
 * is under the low end of the railway bridge's ramp, with the nearest place she
 * fits 1.75 m off, and with 1.5 m to look in she was stood in its underside and
 * never moved again.
 */
const BORN_REACH = 5;

/** How far over a rider's feet the carriage floor under her is looked for from, metres. */
const RIDER_LOOK_UP = 0.6;

/** How a child sits in a seat a script carries: `ridePose.ts`. */
type SeatPosture = 'seated' | 'reclined' | 'braced' | 'thrilled';

/** How high a child lifts at the middle of her hop onto a seat or off it (metres): a hop, not a slide. */
export const SEAT_HOP_LIFT = 0.12;

export class NpcCharacter {
  readonly avatar: NpcAvatar;
  readonly driver: CharacterDriver;
  /** This child's name, for the floating label above their head (see NpcSystem). */
  readonly name: string;

  readonly position = new Vector3();
  readonly velocity = new Vector3();
  /**
   * **Stepping aside**, world metres a second: added to the walk her driver
   * asks for, this frame — set by `NpcSystem` from who she is too close to
   * (another child, the player), and zeroed after her move. The crowd keeps
   * its distance the way people do, by walking, while the bodies themselves
   * are solid and never overlap.
   */
  readonly aside = new Vector3();

  private readonly intent: CharacterIntent = createIntent();
  private readonly desiredVelocity = new Vector3();
  private readonly previousPosition = new Vector3();

  private facing: number;
  private walkPhase: number;
  /** Metres she has covered, for a wheelchair's wheels — `walkPhase` wraps, this does not. */
  private rolled = 0;
  private gait = 0;
  /** Her height when she last left the ground, for the knees' tuck in a hop. */
  private takeoffY = 0;
  /** Being walked out to {@link escortTo}, where she fits, her body out of the world meanwhile (`comeBack`). */
  private escorting = false;
  private readonly escortTo = new Vector3();
  /** How many places she has been walked to so far, this time ({@link ESCORT_PLACES}). */
  private escorts = 0;
  private expression: Expression = 'neutral';

  // --- flying (see together/outing.ts) --------------------------------------
  // Her own movement, unlike the owners below: her driver asks to fly, and her
  // body is swept through the world as it is when she walks, with nothing
  // pulling it down.
  private flyingFlag = false;
  /** How she is flying, world metres a second. */
  private readonly flight = new Vector3();
  /** How much of the flying pose she is in, how far she rolls into a turn, and how hard her jet pack burns. */
  private flightPose = 0;
  private bank = 0;
  /** How far she leans the way she flies, radians. */
  private pitch = 0;
  private thrust = 0;

  // --- tree climbing (see world/TreeClimbing.ts) ---------------------------
  // Deliberately the same shape as Player's beginRide/setRidePose/endRide:
  // something outside the normal move/gravity/collision loop needs to take
  // over positioning for a moment. `move()` is skipped entirely while this
  // flag is set; `TreeClimbing` drives the pose directly every frame instead.
  private climbingFlag = false;

  // --- being carried (see world/train/ParkTrain.ts) ------------------------
  // The same idea as `climbingFlag`, for the other thing that moves a child
  // rather than steering one. Re-asserted every frame by whoever is doing the
  // carrying — `ParkTrain.carryPassengers`, which `World.update` calls just
  // before `NpcSystem.update` — and cleared by `update` itself, so a frame
  // nobody claims a child is a frame they are back on their own feet. That is
  // why there is no `endCarry()`: getting off a ride is not an event the ride
  // has to remember to send.
  private carriedFlag = false;

  // --- being scripted (see world/entrance/ArrivalSequence.ts) --------------
  // The third owner of a child's position, and deliberately modelled on
  // `climbingFlag` rather than on `carriedFlag`. A scripted child is riding in
  // a bus that is outside the park wall, sitting at a height nothing samples,
  // facing where the script says — so like a climb and unlike a train ride it
  // needs **x, y, z and facing**, no gravity, her body out of the world, and
  // **nobody stepping aside for her, nor her for anybody** ({@link fixed}):
  // the bus's seats are a whole child apart (`CHILD_FOOTPRINT`), exactly the
  // crowd's personal space, and a passenger stepping aside would walk out
  // through the side of the vehicle she is sitting in.
  //
  // Explicit begin/end, again like the climb: a child is aboard a bus for
  // fifteen seconds across a phase change, and "a frame nobody claimed you is a
  // frame you are back on your own feet" is the wrong rule for that.
  private scriptedFlag = false;
  /** Gait the script asked for, 0..1 — what makes scripted legs actually walk. */
  private scriptedGait = 0;
  /**
   * Sitting in a seat a script carries ({@link setScriptedSeat}): held on, in
   * the seat's own turn rather than stood upright on the ground's — a car
   * leaning on a climb leans its riders with it.
   */
  private scriptedSeated = false;
  /** How she sits in that seat: holding on, or lying in the ginormous slide (`world/slide/roofRiders.ts`). */
  private scriptedPosture: SeatPosture = 'seated';
  /** The face a ride has her wearing, or null for her driver's ({@link setScriptedFace}). */
  private scriptedFace: Expression | null = null;
  private readonly scriptedTurn = new Quaternion();

  // --- sitting down (see world/library/storyTime.ts) -------------------------
  // The fourth owner of a child's pose, for a child **sitting on something** —
  // a story cushion on the library's rug (#718). Modelled on `scriptedFlag`:
  // explicit begin and end (story time lasts minutes, across many frames
  // nobody else writes), no `move()` and no gravity while it lasts, her body
  // held solid on her seat, and {@link fixed} — whoever comes near her steps
  // aside, never her. Posed in
  // `ridePose.ts`'s `'listening'`, with her own phase so a row of listeners
  // does not breathe in lockstep.
  private seatedFlag = false;
  /** Added to `elapsed` for her pose, so each sitter sways on her own clock. */
  private seatedPhase = 0;
  /**
   * A hop onto her seat, or off it, under way ({@link beginSeated} and
   * {@link endSeated} with a glide): from where, to where, how long, how far
   * through — and whether she stands up at its end. Seated the whole hop, so
   * nothing collides with it; moved by her own `update`, so it is one owner
   * of her position, a few centimetres a frame.
   */
  private readonly glideFrom = new Vector3();
  private readonly glideTo = new Vector3();
  private glideSeconds = 0;
  private glideAt = 0;
  private glideThenStand = false;

  /**
   * **Her body** (#891): a capsule as tall as she is drawn, moved by the
   * character controller the player's is. Everybody is solid: the player
   * bumps into her and stands on her if she can get up there, and she walks
   * round the player, the other children and everything else. Out of the
   * world while something else holds her: up a tree, on the bus, on the train.
   */
  readonly body: CrowdBody;

  constructor(
    avatar: NpcAvatar,
    driver: CharacterDriver,
    physics: Physics,
    x: number,
    z: number,
    facing: number,
    name: string,
  ) {
    this.avatar = avatar;
    this.driver = driver;
    this.name = name;
    this.facing = facing;
    // Offset the walk cycle per child, or the whole park marches in step.
    this.walkPhase = 0;

    this.body = new CrowdBody(physics, { radius: NPC_RADIUS, height: Math.max(avatar.height, 2 * NPC_RADIUS) }, `child: ${name}`);
    // Stood on the floor she fits on nearest her spot in the park, the terrain
    // there as the guess; a space other than the park says where its floor is
    // (`settle`).
    this.position.copy(this.body.putDown(x, terrainHeight(x, z), z, BORN_REACH));
    this.previousPosition.copy(this.position);
    avatar.rig.root.position.copy(this.position);
    faceOnGround(avatar.rig.root, facing);
  }

  /**
   * Which way this child is pointing, in radians — the same convention
   * `Player.facing` uses.
   *
   * Exposed because `NpcSystem` used to read it back off
   * `avatar.rig.root.rotation.y`, and that stopped being the yaw the moment the
   * rig started leaning with the ground: the euler now carries the sphere's
   * tilt as well. This field is the only thing that ever meant "which way is
   * she facing", so it is the thing to ask.
   */
  get facingAngle(): number {
    return this.facing;
  }

  get isAirborne(): boolean {
    return this.body.enabled && this.body.airborne;
  }

  /** Up on her jet pack. */
  get flying(): boolean {
    return this.flyingFlag;
  }

  /** True while `TreeClimbing` owns this character's position instead of `move()`. */
  get climbing(): boolean {
    return this.climbingFlag;
  }

  /** Hands the character to a climb: her body is out of the world until she is down. */
  beginClimb(): void {
    this.climbingFlag = true;
    this.body.setEnabled(false);
    this.velocity.set(0, 0, 0);
  }

  /** Called by `TreeClimbing` every frame while it owns the pose. */
  setClimbPose(x: number, y: number, z: number, facing: number): void {
    this.position.set(x, y, z);
    this.previousPosition.copy(this.position);
    this.facing = facing;
    this.avatar.rig.root.position.copy(this.position);
    faceOnGround(this.avatar.rig.root, facing);
  }

  /**
   * Steps this child through a door, into another space — issue #350.
   *
   * The garden and the castle's interior are six hundred metres apart, so this
   * is a jump rather than a move, and everything that remembers *continuity*
   * has to be told: `previousPosition` (or the next frame reads the crossing as
   * six hundred metres of speed and the legs blur), the velocity, and the
   * airborne state. `setClimbPose` gets the first of those right for the same
   * reason and it is the model here.
   *
   * Called by `NpcSystem` on a `portalRequest` from the driver. Not `scripted`:
   * the child is an ordinary walker on both sides of the door — it is only the
   * single frame of arriving that is unusual. Her body is put down on the
   * floor she fits on nearest the spot (`CrowdBody.putDown`), so a door that
   * opens onto somebody standing on its mat never puts her inside them.
   */
  stepThroughDoor(x: number, y: number, z: number, facing: number): void {
    this.position.copy(this.body.enabled ? this.body.putDown(x, y, z) : this.position.set(x, y, z));
    this.previousPosition.copy(this.position);
    this.velocity.set(0, 0, 0);
    this.facing = facing;
    this.avatar.rig.root.position.copy(this.position);
    faceOnGround(this.avatar.rig.root, facing);
  }

  /**
   * **Set down somewhere else by the park** — off the railway, where the train
   * says is clear (`NpcSystem.offTheLine`). A jump, not a move, exactly as
   * {@link stepThroughDoor} is, and told to everything that remembers
   * continuity the same way; she keeps facing the way she faced. A declared
   * write, so `check:jitter` can tell it from a child moved by two owners.
   */
  setDown(x: number, y: number, z: number): void {
    this.stepThroughDoor(x, y, z, this.facing);
  }

  /** Standing somewhere on purpose — see the structural `GroundHolder` in `driver.ts`. */
  get holdsGround(): boolean {
    return (this.driver as Partial<GroundHolder>).holdsGround === true;
  }

  /** Gives the character back to the wander driver, standing wherever it now is. */
  endClimb(): void {
    this.climbingFlag = false;
  }

  /**
   * **Her body back in the world**, once nothing holds her: on the floor she
   * fits on nearest where she was let go (`Physics.standingSpot`). Let go
   * somewhere she does not fit — between a carriage's seat backs, half in a
   * tree's trunk, in a bus seat's neighbour — she is walked out to that spot
   * first ({@link ESCORT_SPEED}), her body out of the world until she gets
   * there, rather than put there in a frame: a child is never seen to jump.
   */
  private comeBack(dt: number): void {
    if (!this.escorting) {
      const spot = this.body.physics.standingSpot(this.body.shape, this.position.x, this.position.y, this.position.z, BACK_REACH);
      if (!spot) {
        // Nowhere she fits: back where she is, to fall or be pushed from there.
        this.body.setEnabled(true);
        this.body.hold(this.position.x, this.position.y, this.position.z);
        return;
      }
      this.escortTo.set(spot.x, spot.y, spot.z);
      this.escorting = true;
      this.escorts = 1;
    }
    const away = this.position.distanceTo(this.escortTo);
    const most = ESCORT_SPEED * dt;
    if (away > most) {
      this.position.lerp(this.escortTo, most / away);
      this.avatar.rig.root.position.copy(this.position);
      return;
    }
    // Somebody may have stopped there while she was on her way: then on to the
    // next place she fits, walked too. Put there, she jumped 0.25 m in a frame.
    if (this.escorts < ESCORT_PLACES) {
      const { x, y, z } = this.escortTo;
      const spot = this.body.physics.standingSpot(this.body.shape, x, y, z, BACK_REACH);
      if (spot && this.escortTo.distanceTo(_spot.set(spot.x, spot.y, spot.z)) > most) {
        this.position.copy(this.escortTo);
        this.avatar.rig.root.position.copy(this.position);
        this.escortTo.copy(_spot);
        this.escorts += 1;
        return;
      }
    }
    this.escorting = false;
    this.body.setEnabled(true);
    this.position.copy(this.body.putDown(this.escortTo.x, this.escortTo.y, this.escortTo.z));
    this.avatar.rig.root.position.copy(this.position);
  }

  /** Does this child use a wheelchair? A ride's stairs are not her way up: its lift is. */
  get usesWheelchair(): boolean {
    return this.avatar.wheelchair !== undefined;
  }

  /** True while a scripted sequence owns this character's pose outright. */
  get scripted(): boolean {
    return this.scriptedFlag;
  }

  /**
   * Hands the character to a scripted sequence: her body is held where the
   * script puts her, and she steps aside for nobody, until {@link endScripted}.
   */
  beginScripted(): void {
    this.scriptedFlag = true;
    this.velocity.set(0, 0, 0);
    this.scriptedGait = 0;
  }

  /**
   * Called every frame by whoever owns the script.
   *
   * `speed` is metres a second, and drives the walk cycle the same way `move()`
   * does — distance travelled, not wall-clock — so a scripted child's legs
   * match the ground under them exactly as a wandering child's do. Pass 0 for
   * somebody sitting still on a bus seat.
   */
  setScriptedPose(x: number, y: number, z: number, facing: number, speed = 0): void {
    this.scriptedSeated = false;
    // Off distance actually covered, not off the clock and not off the speed
    // that was asked for — the same rule `move()` follows, and the reason a
    // child shoved sideways by the push-apart still plants her feet properly.
    const stepped = Math.hypot(x - this.position.x, z - this.position.z);
    this.position.set(x, y, z);
    this.previousPosition.copy(this.position);
    this.facing = facing;
    this.avatar.rig.root.position.copy(this.position);
    faceOnGround(this.avatar.rig.root, facing);
    this.scriptedGait = clamp01(speed / NPC_WALK_SPEED);
    this.walkPhase += stepped * PLAYER_BOB_CYCLES_PER_METRE * TAU;
    if (this.walkPhase > TAU) this.walkPhase -= TAU;
    this.rolled += stepped;
  }

  /**
   * Gives the character back to their own driver, standing where the script
   * left them, walking at whatever pace the script last asked for.
   */
  /**
   * **Sat in a seat the script moves** — a Sky Cruiser car (`world/coaster/
   * cruiserRiders.ts`): her feet at (x, y, z), holding on (`'seated'`, the
   * train's passengers' posture), turned whole by `turn` so she sits square
   * in a car that is pitched on a climb. Until the next {@link setScriptedPose}.
   *
   * `'reclined'` lays her on her back instead (`ridePose.ts`, the slide's own
   * posture), turned whole by `turn` — which for a body lying in a chute is
   * the chute's frame with the recline in it. Posed at once, not at her next
   * update: the slide builds her body from her drawn self as she lies.
   */
  setScriptedSeat(x: number, y: number, z: number, facing: number, turn: Quaternion, posture: SeatPosture = 'seated'): void {
    this.scriptedSeated = true;
    this.scriptedPosture = posture;
    this.scriptedTurn.copy(turn);
    this.position.set(x, y, z);
    this.previousPosition.copy(this.position);
    this.facing = facing;
    this.scriptedGait = 0;
    this.avatar.rig.root.position.copy(this.position);
    if (posture === 'reclined') applyRidePose(this.avatar.rig, 0, 0, 'reclined');
    this.avatar.rig.root.quaternion.copy(turn);
  }

  /** The face she wears while scripted, whatever her driver would have her look like: a big ride's drop. Null for her own. */
  setScriptedFace(face: Expression | null): void {
    this.scriptedFace = face;
  }

  endScripted(): void {
    this.scriptedFace = null;
    this.scriptedFlag = false;
    this.scriptedSeated = false;

    // **Put down on a floor she fits on, before she owns a velocity.** A
    // scripted child's body goes where the script says, whatever is there —
    // that is how she rides in a bus parked outside the park wall — so the
    // route may well have walked her through a tree trunk on the way in. Her
    // body is put down on the nearest floor she fits on (`CrowdBody.putDown`),
    // and her walk is set below from the script's pace, never read back from
    // that put-down.
    // Out of the world until she is stood somewhere she fits (`comeBack`).
    this.body.setEnabled(false);
    // Not zeroed: she is mid-stride walking into the park, and dropping the
    // velocity here is what would make her stop dead the instant the cutscene
    // ends — a visible hitch exactly when the player takes over.
    this.velocity.set(
      Math.sin(this.facing) * NPC_WALK_SPEED * this.scriptedGait,
      0,
      Math.cos(this.facing) * NPC_WALK_SPEED * this.scriptedGait,
    );
  }

  /** True while she is sitting down — see {@link beginSeated}. */
  get seated(): boolean {
    return this.seatedFlag;
  }

  /**
   * Sits her down at (x, y, z), facing `facing` — a story cushion on the
   * library's rug (#718). `y` is the **floor** under the seat, never the
   * cushion top: the model's origin is at her feet, and `'listening'` hangs
   * her legs straight down from a `KID_HIP_HEIGHT` cushion onto that floor
   * (the dining rule, `ridePose.ts`).
   *
   * Until {@link endSeated}: no `move()`, no gravity, her body held solid
   * where she sits, the `'listening'` pose on `elapsed + phase`, and
   * {@link fixed} — whoever comes near her steps aside
   * (`NpcSystem.stepAside`). Velocity goes to rest, and
   * `previousPosition` is collapsed onto the seat with `position`, so the snap
   * from where she stopped walking to the cushion's centre is never read back
   * as speed.
   */
  beginSeated(x: number, y: number, z: number, facing: number, phase: number, glideSeconds = 0): void {
    this.seatedFlag = true;
    this.seatedPhase = phase;
    this.velocity.set(0, 0, 0);
    this.facing = facing;
    if (glideSeconds > 0) {
      // A hop onto the seat from where her walk ended, over `glideSeconds`
      // (`update`'s seated branch moves her): never a snap of a metre.
      this.glideFrom.copy(this.position);
      this.glideTo.set(x, y, z);
      this.glideSeconds = glideSeconds;
      this.glideAt = 0;
      this.glideThenStand = false;
    } else {
      this.glideSeconds = 0;
      this.position.set(x, y, z);
      this.previousPosition.copy(this.position);
    }
    this.avatar.rig.root.position.copy(this.position);
    faceOnGround(this.avatar.rig.root, facing);
  }

  /**
   * Stands her up, where she sat: her body is put down on the floor she fits
   * on nearest her seat (`CrowdBody.putDown`) — off the cushion she sat on,
   * a solid of its own. A caller that wants her up somewhere else first puts
   * her there with {@link setDown} — or hands this the spot, and she hops off
   * to it over `glideSeconds` (still seated), standing up there: story time's
   * way.
   */
  endSeated(standX?: number, standZ?: number, glideSeconds = 0): void {
    if (this.seatedFlag && standX !== undefined && standZ !== undefined && glideSeconds > 0) {
      this.glideFrom.copy(this.position);
      this.glideTo.set(standX, this.position.y, standZ);
      this.glideSeconds = glideSeconds;
      this.glideAt = 0;
      this.glideThenStand = true;
      return;
    }
    this.glideSeconds = 0;
    this.standUp();
  }

  /** Off her seat: her body out of the world until she is stood on the floor nearest it (`comeBack`). */
  private standUp(): void {
    if (!this.seatedFlag) return;
    this.seatedFlag = false;
    this.body.setEnabled(false);
  }

  /** A hop onto her seat or off it under way ({@link beginSeated}, {@link endSeated}). */
  get hopping(): boolean {
    return this.glideSeconds > 0;
  }

  /** True while a ride is carrying this character instead of `move()` walking it. */
  get carried(): boolean {
    return this.carriedFlag;
  }

  /**
   * "You are aboard, and it is here." Called once a frame, before
   * {@link update}, by something that carries a character rather than steering
   * one — currently just `ParkTrain.carryPassengers`.
   *
   * It takes over x and z outright, `move()` is skipped for that frame, and
   * her body is out of the world while she rides: the train holds her, and
   * nothing a ride does is speed she earned. A rider's walk read back from the
   * ride's own writes once fed back on itself — 2,200 m/s after half a minute
   * aboard (28 July) — which is why a rider never walks.
   *
   * y is left alone deliberately: {@link rideAlong} settles her onto the
   * carriage floor under her, asked of the physics world, where the carriage
   * is a moving solid.
   */
  setCarriedPose(x: number, z: number): void {
    this.carriedFlag = true;
    this.position.x = x;
    this.position.z = z;
    // Nothing a ride does to a passenger is speed they earned, so they step off
    // standing still rather than shooting away from wherever it put them down.
    this.velocity.set(0, 0, 0);
    this.avatar.rig.root.position.copy(this.position);
  }

  /** Her body out of the world for good. */
  dispose(): void {
    this.body.dispose();
  }

  /** Nudges the walk cycle at spawn so children are not in lockstep. */
  setWalkPhase(phase: number): void {
    this.walkPhase = phase;
  }

  /**
   * Puts the character down on the floor she fits on nearest her spot, at
   * about the height `from`.
   *
   * The constructor has to guess a starting height and it guesses
   * `terrainHeight` — right for anybody spawned in the park, and meaningless
   * for anybody spawned somewhere the terrain function has never heard of: a
   * hotel room six hundred metres out has a floor of its own, and
   * `terrainHeight` there is whatever the park's falloff happens to say, tens
   * of metres down. Only the space knows where its own floor is, so only the
   * space can answer this — see `NpcSystem`'s `ResidentSpec.floorY`.
   */
  settle(from: number): void {
    this.position.copy(this.body.putDown(this.position.x, from, this.position.z));
    this.previousPosition.copy(this.position);
    this.avatar.rig.root.position.copy(this.position);
  }

  /**
   * One frame of life. `elapsed` drives idle motion, `playerHopped` is the cue
   * for the giggle-hop, and `dt` is the only thing that moves anybody.
   */
  update(
    dt: number,
    elapsed: number,
    playerPosition: Readonly<Vector3>,
    playerHopped: boolean,
    // Chatting (additive): everything else about `DriverContext` was already
    // enough for the wander driver to decide who to wave at; noticing that
    // the player has *stopped* and whether they have a hat on needed two more
    // read-only facts, both computed once per frame in `NpcSystem` and handed
    // down here rather than duplicated per character.
    playerStationaryFor: number = 0,
    playerWearingHat: boolean = false,
    // Simulation LOD (`simLod.ts`): `NpcSystem` passes false on the frames a
    // child nobody can see is steered but not posed. Everything that moves
    // her still runs; only the walk cycle written onto her rig waits for her
    // next posed frame, which reads the intent of that frame's own step.
    pose: boolean = true,
  ): void {
    clearIntent(this.intent);
    this.driver.update(
      {
        dt,
        elapsed,
        position: this.position,
        playerPosition,
        playerHopped,
        grounded: !this.isAirborne,
        playerStationaryFor,
        playerWearingHat,
      },
      this.intent,
    );

    // Her body is in the world unless she is up a tree or riding the train
    // (whose seats are solid round her); coming back, she is stood where she
    // fits (`comeBack`). Held by a script or sat on a cushion, it is solid
    // where she is drawn.
    if (this.climbingFlag || this.carriedFlag) {
      this.body.setEnabled(false);
      this.escorting = false;
    } else if (!this.body.enabled && !this.scriptedFlag && !this.seatedFlag) {
      this.comeBack(dt);
    }

    // While a climb owns the pose, `setClimbPose` is doing the positioning —
    // running `move()` too would immediately drag the character back down to
    // the ground with gravity. `animate()` still runs
    // so blink/expression transitions (driven by `intent`, set above) and the
    // idle breathing motion keep working while perched. A carried child is the
    // same bargain with a different owner — see `setCarriedPose`.
    if (this.climbingFlag) {
      // TreeClimbing owns everything, including y.
    } else if (this.scriptedFlag) {
      // A scripted sequence owns everything, including y — see beginScripted.
      // Unlike the carry, this is *not* cleared below: it is ended explicitly,
      // because a bus ride spans phase changes and must not lapse on a frame
      // its owner happens not to have written to.
      this.gait = this.scriptedGait;
      // Solid where the script puts her: whoever she walks into is moved out
      // of her way (`CharacterBody.afterStep`), and she is not moved at all.
      this.body.hold(this.position.x, this.position.y, this.position.z);
    } else if (this.seatedFlag) {
      // Sitting on a cushion — see beginSeated. She stays exactly where she was
      // sat: no `move()`, no gravity. Only the walk cycle winds down, so the
      // legs never pedal on the spot — and a hop onto the seat or off it
      // carries her there.
      this.gait = damp(this.gait, 0, 0.07, dt);
      if (this.glideSeconds > 0) this.hop(dt);
      // Solid on her seat, as everybody is: her body held where she sits.
      this.body.hold(this.position.x, this.position.y, this.position.z);
    } else if (this.carriedFlag) {
      this.rideAlong(dt);
    } else if (this.escorting) {
      // Walked out to where she fits; her legs wind down meanwhile.
      this.gait = damp(this.gait, 0, 0.07, dt);
    } else if (this.intent.flying) {
      this.fly(dt);
    } else {
      if (this.flyingFlag) this.velocity.set(this.flight.x, 0, this.flight.z);
      this.flyingFlag = false;
      this.move(dt);
    }
    if (!this.flyingFlag) this.thrust = damp(this.thrust, 0, 0.06, dt);
    this.flightPose = damp(this.flightPose, this.flyingFlag ? 1 : 0, 0.08, dt);
    // Read before the reset below clears the carry — see `animate`'s own note
    // on why the posture has to be decided here rather than inside it. Sitting
    // listens; being carried holds on; anything else walks.
    const posture: RidePosture | null = this.seatedFlag
      ? 'listening'
      : this.carriedFlag
        ? 'seated'
        : this.scriptedFlag && this.scriptedSeated
          ? this.scriptedPosture
          : null;
    // The carry is re-asserted every frame; one that is not is over.
    this.carriedFlag = false;
    // A posture (sitting, being carried) is always written: it is somebody
    // else placing her, and `NpcSystem` never throttles a child in one.
    if (pose || posture !== null) this.animate(elapsed, posture);
  }

  /**
   * **Is she somewhere nobody steps aside for her?** On her seat, on the bus,
   * up a tree, at her place to wait for the train: somebody else put her
   * there, or she is standing there on purpose, so whoever comes near her is
   * the one who walks round (`NpcSystem.stepAside`).
   */
  get fixed(): boolean {
    return this.scriptedFlag || this.seatedFlag || this.climbingFlag || this.carriedFlag || this.escorting || this.holdsGround;
  }

  /** Is she getting about by herself, on the ground, rather than carried, sat, up a tree, flying or in a script's hands? */
  get onOwnFeet(): boolean {
    return !(this.flyingFlag || this.scriptedFlag || this.seatedFlag || this.climbingFlag || this.carriedFlag || this.escorting);
  }

  /** How far up her umbrella is, 0..1: her left arm holds it (`world/weather/show.ts` says, every frame). */
  umbrella = 0;

  /** Her throwing arm, and any snowball in it (`world/snowballs/Snowballs.ts` says, every frame). */
  readonly snowArm = new SnowArm();

  /** The top of her and of any umbrella over her, metres over her feet: where her name goes. */
  get drawnTop(): number {
    return this.avatar.height + this.umbrella * UMBRELLA_TOPS;
  }

  /**
   * One frame of a hop onto her seat or off it: eased along the floor, lifted
   * a little at its middle ({@link SEAT_HOP_LIFT}), standing up at the end of
   * a hop off.
   */
  private hop(dt: number): void {
    this.glideAt += dt;
    const u = Math.min(1, this.glideAt / this.glideSeconds);
    const s = smoothstep(0, 1, u);
    this.previousPosition.copy(this.position);
    this.position.lerpVectors(this.glideFrom, this.glideTo, s);
    this.position.y += Math.sin(Math.PI * u) * SEAT_HOP_LIFT;
    this.avatar.rig.root.position.copy(this.position);
    if (u < 1) return;
    this.glideSeconds = 0;
    if (this.glideThenStand) {
      this.glideThenStand = false;
      this.standUp();
    }
  }

  /** Re-seats the model after any position change made outside `update`. */
  syncTransform(): void {
    this.avatar.rig.root.position.copy(this.position);
  }

  // ---------------------------------------------------------------- internals

  /**
   * One frame aboard something that is carrying you.
   *
   * `setCarriedPose` has already written x and z, so all that is left is what a
   * passenger genuinely does: settle onto the carriage floor under her feet
   * (asked of the physics world, where the carriage is a moving solid), turn
   * her head if the driver asked, and let the walk cycle wind down to a stand.
   *
   * Deliberately a separate path rather than `move()` with a flag threaded
   * through it: the whole point is that **none** of `move()` may run for a
   * rider, and a branch that says so is harder to reintroduce a bug into than
   * four scattered `if`s.
   */
  private rideAlong(dt: number): void {
    const floor = this.body.physics.groundBelow(this.position.x, this.position.y + RIDER_LOOK_UP, this.position.z, RIDER_LOOK_UP * 2);
    if (floor) this.position.y = damp(this.position.y, floor.y, 0.04, dt);

    if (this.intent.lookAt !== null) {
      this.facing = turnTowards(this.facing, this.intent.lookAt, 4.5 * dt);
    }

    const root = this.avatar.rig.root;
    root.position.copy(this.position);
    faceOnGround(root, this.facing);

    // Standing, holding on. `animate` reads `gait`, so easing it down is what
    // stops the legs from walking on the spot for a second after boarding.
    this.gait = damp(this.gait, 0, 0.07, dt);
  }

  /**
   * One frame on her own feet: her walk eased towards what her driver asks
   * (and any stepping aside), her body walked through the world by the
   * controller (`CrowdBody.walk`), and her velocity whatever it actually
   * carried her — walking into a wall stops her, as it stops the player.
   */
  private move(dt: number): void {
    const intentLength = Math.hypot(this.intent.moveX, this.intent.moveZ);

    if (intentLength > 1e-4) {
      const speed = NPC_WALK_SPEED;
      this.desiredVelocity.set(this.intent.moveX * speed, 0, this.intent.moveZ * speed);
    } else {
      this.desiredVelocity.set(0, 0, 0);
    }
    // Stepping aside is walking, and nobody walks faster than she can run.
    this.desiredVelocity.add(this.aside);
    this.aside.set(0, 0, 0);
    const wanted = Math.hypot(this.desiredVelocity.x, this.desiredVelocity.z);
    if (wanted > FLAT_OUT) this.desiredVelocity.multiplyScalar(FLAT_OUT / wanted);

    const asking = intentLength > 1e-4 || this.desiredVelocity.lengthSq() > 1e-8;
    const rate = asking ? NPC_ACCELERATION : NPC_DECELERATION;
    approach(this.velocity, this.desiredVelocity, rate * dt);

    this.previousPosition.copy(this.position);
    const wasAirborne = this.body.airborne;
    const asked = Math.hypot(this.velocity.x, this.velocity.z);
    this.body.walk(this.velocity.x, this.velocity.z, dt, this.intent.hop ? NPC_JUMP_SPEED : 0);
    if (!wasAirborne && this.body.airborne) this.takeoffY = this.previousPosition.y;
    this.position.copy(this.body.feet);
    // What the move actually carried her, along the ground.
    this.body.walkedOver(this.velocity, asked);

    // --- facing ---------------------------------------------------------
    const planarSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (planarSpeed > 0.3) {
      this.facing = turnTowards(
        this.facing,
        Math.atan2(this.velocity.x, this.velocity.z),
        PLAYER_TURN_SPEED * dt,
      );
    } else if (this.intent.lookAt !== null) {
      this.facing = turnTowards(this.facing, this.intent.lookAt, 4.5 * dt);
    }

    const root = this.avatar.rig.root;
    root.position.copy(this.position);
    faceOnGround(root, this.facing);

    this.gait = damp(this.gait, clamp01(planarSpeed / NPC_WALK_SPEED), 0.07, dt);
    this.walkPhase += planarSpeed * PLAYER_BOB_CYCLES_PER_METRE * TAU * dt;
    if (this.walkPhase > TAU) this.walkPhase -= TAU;
    this.rolled += planarSpeed * dt;
  }

  /**
   * One frame up on her jet pack: her flight eased towards what her driver
   * asks, her body swept through the world by it (`CrowdBody.fly`), turned to
   * where she is going and rolled into the turn.
   */
  private fly(dt: number): void {
    if (!this.flyingFlag) {
      this.flyingFlag = true;
      this.flight.set(this.velocity.x, 0, this.velocity.z);
      this.bank = 0;
    }
    this.aside.set(0, 0, 0);
    const { flight } = this;
    _change.subVectors(this.intent.fly, flight);
    const most = FLY_ACCELERATION * dt;
    if (_change.lengthSq() > most * most) _change.setLength(most);
    flight.add(_change);

    this.previousPosition.copy(this.position);
    this.body.fly(flight, dt);
    this.position.copy(this.body.feet);

    const rise = flight.dot(this.body.body.up);
    const speed = Math.sqrt(Math.max(0, flight.lengthSq() - rise * rise));
    const was = this.facing;
    if (speed > HOVERS) this.facing = turnTowards(this.facing, Math.atan2(flight.x, flight.z), PLAYER_TURN_SPEED * dt);
    else if (this.intent.lookAt !== null) this.facing = turnTowards(this.facing, this.intent.lookAt, 4.5 * dt);
    const turned = Math.atan2(Math.sin(this.facing - was), Math.cos(this.facing - was)) / dt;
    this.bank = damp(this.bank, -clamp(turned * FLY_BANK, -FLY_BANK_MOST, FLY_BANK_MOST) * clamp01(speed / NPC_FLY_SPEED), 0.14, dt);
    this.pitch = damp(this.pitch, FLY_LEAN * clamp01(speed / NPC_FLY_SPEED), 0.1, dt);
    this.thrust = damp(this.thrust, 0.6 + 0.4 * clamp01(Math.max(rise / 3, speed / NPC_FLY_SPEED)), 0.05, dt);

    // Where her velocity is read (`setScriptedPose`, the train's list), it is this.
    this.velocity.set(flight.x, 0, flight.z);
    const root = this.avatar.rig.root;
    root.position.copy(this.position);
    faceOnGround(root, this.facing);
    this.gait = damp(this.gait, 0, 0.07, dt);
    this.walkPhase = (this.walkPhase + speed * 0.35 * PLAYER_BOB_CYCLES_PER_METRE * TAU * dt) % TAU;
  }

  /**
   * The house walk cycle, posed onto the rig — or, when `update` names a
   * `posture`, that `ridePose.ts` posture instead: `'seated'` for a rider
   * `setCarriedPose` touched this frame, `'listening'` for a child sitting on
   * a story cushion (`beginSeated`), `null` for everyone on their own feet.
   *
   * Deliberately the same maths as `Player.animate` — bob on each step, squash
   * at the bottom of it, arms and legs in opposition, head lagging a touch —
   * because a park where the background children move differently from the one
   * you are steering reads as two games stitched together.
   *
   * Nothing here hardcodes a joint's rest position; the head's is read off the
   * model at build time, so retuning the kid's proportions carries through.
   *
   * **The posture has to be decided before `update` clears `carriedFlag`,
   * not from the flag itself.** `setCarriedPose` sets `carriedFlag` for the ride to
   * re-assert every frame it still owns the child, and `update` deliberately
   * clears it straight after branching on it — "the carry is re-asserted
   * every frame; one that is not is over" — so that a ride which stops
   * calling it hands the child back to the ordinary walk cycle on the very
   * next frame rather than leaving them frozen mid-pose. `animate` always
   * runs after that reset, so it cannot ask `this.carriedFlag` and has to be
   * told.
   *
   * **Reuses `applyRidePose` rather than a second copy of "holding on,
   * delighted".** `ridePose.ts`'s own header is explicit about why a pose
   * hand-copied a second place is exactly the bug the cat bus shipped —
   * twelve children riding bolt upright with the seat cushions through their
   * shins, because nothing declared what "seated" meant for them. The train's
   * own riders get the same fix: one function, called from both the player's
   * `animate` and this one, is what lets `train/clearance.ts` measure a
   * pose the game actually renders instead of one only a comment promised.
   */
  private animate(elapsed: number, posture: RidePosture | null): void {
    const rig = this.avatar.rig;
    // In her wheelchair while she gets about on her own; on a seat, a ride or
    // up a tree she has moved out of it, and it folds away — the player's own
    // rule (`Player.animateWheelchair`).
    const chair = this.avatar.wheelchair;
    const inChair = chair !== undefined && posture === null && !this.climbingFlag;
    chair?.setOut(inChair);
    if (chair && inChair) {
      this.animateInWheelchair(elapsed, chair);
      return;
    }
    if (posture !== null) {
      // No bob, no squash, no walk-cycle lean — she is not walking, she is
      // riding or sitting. Reset to rest before folding the posture over it,
      // or a stride caught mid-frame at the moment she boarded would freeze
      // into the ride.
      rig.body.position.y = 0;
      rig.body.scale.set(1, 1, 1);
      rig.head.position.y = this.avatar.headBaseY;
      // `'seated'` only ever touches `head.rotation.x` while waving
      // (`climbWave > 0`, never true here) — a rider who boarded mid-stride
      // would otherwise keep whatever idle head tilt the walk cycle last
      // wrote, frozen for the length of the ride. (`'listening'` writes both
      // of these itself; zeroing first costs nothing.)
      rig.head.rotation.x = 0;
      rig.head.rotation.z = 0;
      // One switch for every posture a child can be put in: `ridePose.ts`
      // decides what each one means. Her own phase rides on `elapsed`, so a
      // row of sitters does not sway in lockstep.
      applyRidePose(rig, 0, elapsed + this.seatedPhase, posture);
      // **Her facing is written again, after the pose.** Every posture rights
      // its rig with `root.rotation.x = 0` ("upright, in case the last ride
      // laid her down"), as an Euler component. The player's posed root sits
      // inside her oriented `group`, so for her that line is harmless; this
      // body's root IS the oriented object (`faceOnGround` writes its
      // quaternion), and three.js keeps that root's Euler in the (±π, θ, ±π)
      // branch for any facing past a right angle — so zeroing `x` there rolls
      // her onto her head. Measured on a library child sat facing 2.6 rad: hip
      // at y −0.36, head at −1.36; and on a train rider carried facing 2.6, the
      // same. The one owner of an NPC's orientation is this body, so it says
      // again what it said before the pose. In a scripted seat, the seat's own
      // turn instead, whole: the car may be pitched on a climb, and a child
      // lying in the slide is turned by the chute's frame with her recline in
      // it (`roofRiders.ts`), so that turn replaces the pose's `rotation.x`.
      if (this.scriptedFlag && this.scriptedSeated) rig.root.quaternion.copy(this.scriptedTurn);
      else faceOnGround(rig.root, this.facing);
      const face = this.scriptedFace ?? this.intent.expression;
      if (face !== this.expression) {
        this.expression = face;
        this.avatar.setExpression(this.expression);
      }
      return;
    }
    const gait = this.gait;
    const phase = this.walkPhase;
    const airborne = this.isAirborne && !this.flyingFlag;
    // The little tuck a child pulls their knees into on the way up from a hop —
    // scaled by how far off the ground they are, which is fine for a hop and
    // **wrong for a climb**, where "off the ground" is the whole height of the
    // tree. Left at 0 while climbing, exactly as `Player.update`'s riding
    // branch has always done by passing a hop height of 0 into its own
    // `animate`; this is the crowd catching up with her, not a new rule.
    //
    // It was measurable before anyone could see it — the term lifted a climbing
    // NPC's head 0.30–0.67 m clear of the topmost leaf on ~31 climbers — but
    // while only a head was drawn it read as a peeking child rather than as a
    // fault. Drawing the whole body (`world/TreeClimbing.ts`, Jim's *"make
    // nobody ever just a head"*) makes it a child hovering bodily above the
    // canopy, which is why it is fixed now and was left alone before.
    // Scripted joins climbing here for the identical reason: a child sitting on
    // a bus floor is 0.62 m above the terrain, which is not a hop, and reading
    // it as one tucks her knees up on the seat.
    const hopHeight = this.climbingFlag || this.scriptedFlag || !airborne ? 0 : Math.max(0, this.position.y - this.takeoffY);

    const bob = Math.abs(Math.sin(phase)) * PLAYER_BOB_HEIGHT * gait;
    const breathe = Math.sin(elapsed * 1.9 + this.walkPhase) * 0.014 * (1 - gait) * (1 - this.flightPose);
    rig.body.position.y = bob + breathe + hopHeight * 0.12;

    const squash = 1 - Math.cos(phase * 2) * 0.045 * gait;
    rig.body.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));

    rig.body.rotation.x = lerp(0, -0.13, gait) + (airborne ? -0.1 : 0);
    rig.body.rotation.z = Math.sin(phase) * 0.045 * gait;

    rig.head.rotation.z = -Math.sin(phase) * 0.07 * gait;
    rig.head.rotation.x = Math.sin(phase * 2 + 0.6) * 0.035 * gait + breathe * 2;
    rig.head.position.y = this.avatar.headBaseY + Math.sin(phase * 2 + 1.2) * 0.012 * gait;

    const swing = Math.sin(phase) * (0.95 * gait);
    const armLift = airborne ? -0.9 : 0;
    rig.leftArm.rotation.x = swing + armLift;
    rig.leftArm.rotation.z = 0.12 + gait * 0.08;

    // The right arm is the waving arm: it lifts over the head and wags, blended
    // against whatever the walk cycle wanted so a child can wave mid-stride.
    const wave = this.intent.wave;
    const waggle = Math.sin(elapsed * 11) * 0.42;
    rig.rightArm.rotation.x = lerp(-swing + armLift, -2.45, wave);
    rig.rightArm.rotation.z = lerp(-0.12 - gait * 0.08, -0.75 + waggle, wave);

    holdUmbrella(rig, this.umbrella);

    const legSwing = Math.sin(phase) * (0.85 * gait);
    rig.leftLeg.rotation.x = -legSwing;
    rig.rightLeg.rotation.x = legSwing;

    // A kick at the ball pit's balls, laid over the walk: the player's own
    // swing (`kickPose.ts`).
    if (this.intent.kick > 0) layKick(rig, this.intent.kick);
    layFlight(rig, this.flightPose, this.pitch, this.bank);
    this.avatar.jetpack?.burn(this.thrust);
    this.snowArm.pose(rig, gait);

    // A texture swap, so only ever on a transition.
    if (this.intent.expression !== this.expression) {
      this.expression = this.intent.expression;
      this.avatar.setExpression(this.expression);
    }

  }
  /**
   * Her walk, in a wheelchair: the same phase and gait pushing the wheels
   * instead of swinging the legs (`poseInWheelchair`, the player's own pose),
   * the wheels turned by the ground she has covered. She still waves; there
   * is no hop tuck and no kick, which are both a walker's legs.
   */
  private animateInWheelchair(elapsed: number, chair: NonNullable<NpcAvatar['wheelchair']>): void {
    const rig = this.avatar.rig;
    const gait = this.gait;
    const breathe = Math.sin(elapsed * 1.9 + this.walkPhase) * 0.014 * (1 - gait);
    poseInWheelchair(rig, { phase: this.walkPhase, gait, breathe, headHeight: this.avatar.headBaseY });
    chair.roll(this.rolled);
    holdUmbrella(rig, this.umbrella);

    // The right arm is still the waving arm, lifted off the rim.
    const wave = this.intent.wave;
    if (wave > 0) {
      const waggle = Math.sin(elapsed * 11) * 0.42;
      rig.rightArm.rotation.x = lerp(rig.rightArm.rotation.x, -2.45, wave);
      rig.rightArm.rotation.z = lerp(rig.rightArm.rotation.z, -0.75 + waggle, wave);
    }
    this.snowArm.pose(rig, gait);

    if (this.intent.expression !== this.expression) {
      this.expression = this.intent.expression;
      this.avatar.setExpression(this.expression);
    }
  }
}

/** Moves `current` towards `target` by at most `maxDelta`, componentwise in XZ. */
function approach(current: Vector3, target: Vector3, maxDelta: number): void {
  const dx = target.x - current.x;
  const dz = target.z - current.z;
  const distance = Math.hypot(dx, dz);
  if (distance <= maxDelta || distance < 1e-6) {
    current.x = target.x;
    current.z = target.z;
    return;
  }
  const scale = maxDelta / distance;
  current.x += dx * scale;
  current.z += dz * scale;
}
