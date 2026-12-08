import { Vector3 } from 'three';
import {
  FALL_THRESHOLD,
  PLAYER_BOB_CYCLES_PER_METRE,
  PLAYER_BOB_HEIGHT,
  PLAYER_TURN_SPEED,
} from '../../core/constants';
import { clamp01, damp, lerp, smoothstep, TAU, turnTowards } from '../../core/mathUtils';
import { separatedByHeight, type CollisionWorld } from '../../world/Collision';
import { KID_HEIGHT } from '../../art/models/kidHeight';
import { terrainHeight } from '../../world/terrain';
import { faceOnGround } from '../../world/up';
import { carryReference } from '../../world/building/stepReach';
import { aheadOf, altitudeAbove, chartStep, fallStoppedAt, flightSideways, landsOn, radialTravel, realStep, riseInColumn } from '../movement/gravity';
import type { GroundSampler } from '../Player';
import type { Expression } from '../../art/style/faces';
import { createIntent, clearIntent, type CharacterDriver, type CharacterIntent, type GroundHolder } from './driver';
import type { NpcAvatar } from './npcAvatar';
import { applyRidePose, type RidePosture } from '../ridePose';

/**
 * A character that is not the player.
 *
 * Deliberately the same shape as {@link Player}: accelerate towards a desired
 * velocity, resolve against the same {@link CollisionWorld}, ask the same
 * ground sampler how high the floor is, and animate off distance travelled so
 * the legs never skate. What is different is only where the intent comes from —
 * the player reads devices, this reads a {@link CharacterDriver}.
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

/** Narrower than the player, so two children pass each other on a path. */
export { NPC_RADIUS } from '../../core/constants';
import { NPC_RADIUS } from '../../core/constants';
import type { Mover } from '../../physics/Physics';

const NPC_JUMP_SPEED = 4.6;
const GRAVITY = 17;

/**
 * How much faster than the ordinary `MAX_DEPENETRATION_SPEED` a free child
 * is corrected away from a *scripted* one it cannot ask to move in return.
 *
 * The ordinary child-vs-child case splits the correction between two
 * movers, each covering half the overlap at the shared rate limit. A
 * scripted encounter already gives the free side the *whole* correction in
 * one go (`pushAway`, not the halved version below) — this is the other
 * half of that same idea, applied to the rate rather than the amount: one
 * mover doing the whole job alone is allowed to do it faster, not just more.
 */
const SCRIPTED_ENCOUNTER_SPEED_FACTOR = 2.4;

/** How high a child lifts at the middle of her hop onto a seat or off it (metres): a hop, not a slide. */
export const SEAT_HOP_LIFT = 0.12;

export class NpcCharacter {
  readonly avatar: NpcAvatar;
  readonly driver: CharacterDriver;
  /** This child's name, for the floating label above their head (see NpcSystem). */
  readonly name: string;

  readonly position = new Vector3();
  readonly velocity = new Vector3();

  /** Where the ground is. The building installs the same sampler the player uses. */
  groundSampler: GroundSampler | null = null;

  private readonly intent: CharacterIntent = createIntent();
  private readonly desiredVelocity = new Vector3();
  private readonly previousPosition = new Vector3();

  private facing: number;
  private walkPhase: number;
  private gait = 0;
  private verticalVelocity = 0;
  private airborne = false;
  /**
   * Where her feet left the ground for the hop (or the drop) she is in — the
   * height a solid's top is cleared from (`CollisionWorld.resolve`'s `feetY`):
   * the crowd never stands on a top, so a hop must never carry it over one.
   */
  private takeoffY = 0;
  // --- flight on the sphere (`entities/movement/gravity.ts`, as hers) --------
  /** A take-off's or a landing's sideways half, for the next frame's step to carry. */
  private readonly heldSideways = new Vector3();
  /** This frame's flight's sideways half. */
  private readonly flightStep = new Vector3();
  /** What this frame's step carried that was not walking: held plus flight. */
  private readonly carriedSideways = new Vector3();
  private readonly walkStep = new Vector3();
  private readonly walkBack = new Vector3();
  private readonly giveBack = new Vector3();
  /** How far along the up this frame's vertical work carried her. */
  private risen = 0;
  /** What of this frame's fall `fallStoppedAt` held back (`landsOn`). */
  private unspentFall = 0;
  /**
   * The surface under her as the last frame of a hop ended: half of what the
   * next frame's fall stops at (`fallStoppedAt`); set on every frame she is in
   * the air, and every reset lands her, so it is never read stale.
   */
  private flightGround = 0;
  /** Scratch for `groundAhead`: the walk, and where the step is taking her. */
  private readonly aheadWalk = new Vector3();
  private readonly ahead = new Vector3();
  private expression: Expression = 'neutral';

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
  // needs **x, y, z and facing**, no gravity, no collision, no soft park
  // boundary, and **exemption from separation**.
  //
  // That last one is not a nicety. `SEPARATION` and the bus's `SEAT_PITCH` are
  // now the same number — a whole child, 1.8 m — because both are derived from
  // `CHILD_FOOTPRINT`, so fore-and-aft seat neighbours sit exactly on the
  // crowd's threshold. A bus is also a box the crowd knows nothing about:
  // without the exemption the relaxation pass walks passengers out through the
  // sides of the vehicle they are sitting in.
  //
  // Explicit begin/end, again like the climb: a child is aboard a bus for
  // fifteen seconds across a phase change, and "a frame nobody claimed you is a
  // frame you are back on your own feet" is the wrong rule for that.
  private scriptedFlag = false;
  /** Gait the script asked for, 0..1 — what makes scripted legs actually walk. */
  private scriptedGait = 0;

  // --- sitting down (see world/library/storyTime.ts) -------------------------
  // The fourth owner of a child's pose, for a child **sitting on something** —
  // a story cushion on the library's rug (#718). Modelled on `scriptedFlag`:
  // explicit begin and end (story time lasts minutes, across many frames
  // nobody else writes), no `move()` and no gravity while it lasts, and the
  // same one-directional exemption from separation — a seated child is
  // furniture, so whoever bumps into her steps aside, never her. Posed in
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

  private readonly collision: CollisionWorld;
  /**
   * **Her solid body** (#891): a capsule as tall as she is drawn, standing
   * where she stands. Everybody is solid: the player bumps into her, stands
   * on her if she can get up there, and is moved out of her way when she
   * walks into the player. Out of the world while she is up a tree.
   */
  private readonly solid: Mover;

  constructor(
    avatar: NpcAvatar,
    driver: CharacterDriver,
    collision: CollisionWorld,
    x: number,
    z: number,
    facing: number,
    name: string,
  ) {
    this.collision = collision;
    this.avatar = avatar;
    this.driver = driver;
    this.name = name;
    this.facing = facing;
    // Offset the walk cycle per child, or the whole park marches in step.
    this.walkPhase = 0;

    this.position.set(x, terrainHeight(x, z), z);
    this.previousPosition.copy(this.position);
    avatar.rig.root.position.copy(this.position);
    faceOnGround(avatar.rig.root, facing);
    this.solid = collision.physics.movingCapsule(avatar.rig.root, NPC_RADIUS, Math.max(avatar.height, 2 * NPC_RADIUS), `child: ${name}`);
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
    return this.airborne;
  }

  /** True while `TreeClimbing` owns this character's position instead of `move()`. */
  get climbing(): boolean {
    return this.climbingFlag;
  }

  /** Hands the character to a climb: gravity and collision stop applying. */
  beginClimb(): void {
    this.climbingFlag = true;
    this.collision.physics.setMoverEnabled(this.solid, false);
    this.velocity.set(0, 0, 0);
    this.verticalVelocity = 0;
    this.airborne = false;
    this.heldSideways.set(0, 0, 0);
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
   * the child is an ordinary walker on both sides of the door and wants
   * collision and separation the whole way — it is only the single frame of
   * arriving that is unusual.
   */
  stepThroughDoor(x: number, y: number, z: number, facing: number): void {
    this.position.set(x, y, z);
    this.previousPosition.copy(this.position);
    this.velocity.set(0, 0, 0);
    this.verticalVelocity = 0;
    this.airborne = false;
    this.heldSideways.set(0, 0, 0);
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
    this.collision.physics.setMoverEnabled(this.solid, true);
  }

  /** True while a scripted sequence owns this character's pose outright. */
  get scripted(): boolean {
    return this.scriptedFlag;
  }

  /**
   * Hands the character to a scripted sequence: gravity, collision, the park
   * boundary and separation all stop applying until {@link endScripted}.
   */
  beginScripted(): void {
    this.scriptedFlag = true;
    this.velocity.set(0, 0, 0);
    this.verticalVelocity = 0;
    this.airborne = false;
    this.heldSideways.set(0, 0, 0);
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
  }

  /**
   * Gives the character back to their own driver, standing where the script
   * left them, walking at whatever pace the script last asked for.
   */
  endScripted(): void {
    this.scriptedFlag = false;

    // **Step out of anything they were standing in, before they own a
    // velocity.** A scripted child bypasses collision — that is the point, it
    // is how they ride in a bus parked outside the park wall — so the route may
    // well have walked them through a tree trunk on the way in. The first
    // ordinary frame after this would call `collision.resolve`, be shoved a
    // third of a metre, and then `move()` would read that shove back as *speed
    // the child earned*: measured, 26.9 m/s against a bound of 8, which is the
    // same feedback loop that once had train passengers doing 2,200 m/s.
    //
    // Resolving here, while the velocity is still being decided rather than
    // derived, makes the hand-back silent to `move()` — but not, on its own,
    // to anything watching `this.position` itself frame to frame: a scripted
    // route can be dropped by a collider that did not exist when it was
    // planned (issue #116: the rail fence's new centre-line wall, at the
    // narrow gap between two crossings close together), and `resolve` alone
    // is then free to snap the hand-back a metre or more in this one frame.
    // `boundEscape` (`move()`'s own note has the full reasoning) caps that
    // the same way it caps an ordinary frame's — `this.previousPosition`
    // still holds where the script left her, from `setScriptedPose`'s own
    // copy, so it is the right "before" to measure the escape against.
    this.collision.resolve(this.position, NPC_RADIUS, 0, Infinity, undefined, KID_HEIGHT, this.clearsFrom());
    this.boundEscape(this.previousPosition);
    this.previousPosition.copy(this.position);
    this.avatar.rig.root.position.copy(this.position);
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
   * Until {@link endSeated}: no `move()`, no gravity, no collision, the
   * `'listening'` pose on `elapsed + phase`, and furniture to separation
   * (`separateFrom`, `NpcSystem.separateFromPlayer`) — the one who bumps into
   * her steps aside. Velocity and the airborne state go to rest, and
   * `previousPosition` is collapsed onto the seat with `position`, so the snap
   * from where she stopped walking to the cushion's centre is never read back
   * as speed.
   */
  beginSeated(x: number, y: number, z: number, facing: number, phase: number, glideSeconds = 0): void {
    this.seatedFlag = true;
    this.seatedPhase = phase;
    this.velocity.set(0, 0, 0);
    this.verticalVelocity = 0;
    this.airborne = false;
    this.heldSideways.set(0, 0, 0);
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
   * Stands her up, where she sat. Nothing else is touched: the flag clears,
   * and the next frame's `move()` walks her again. A seat that is a solid —
   * a library story cushion is a filled disc with a top (PR #722), and the
   * crowd never climbs a solid — then holds her inside its disc, so the
   * resolver carries her out of it as it escorts any body out of a solid, at
   * `NPC_RADIUS / 2` a frame: about a metre in four frames, before her own
   * driver walks her away. A caller that wants her up somewhere else first
   * puts her there with {@link setDown} — or hands this the spot, and she hops
   * off to it over `glideSeconds` (still seated, so nothing collides with the
   * hop), standing up there: story time's way, out of the cushion's disc
   * without the resolver's four-frame slide.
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
    this.seatedFlag = false;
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
   * It takes over x and z outright, and `move()` is skipped for that frame.
   * Both halves of that matter, and the second one is a bug fix (28 July):
   *
   * - A child standing on a carriage is standing **on the track**, which is
   *   ringed by the rail-exclusion fence's colliders. `move()`'s
   *   `collision.resolve` therefore shoved every rider ~7 cm off the train,
   *   every frame.
   * - `move()` then rewrites `velocity` from how far the character actually
   *   ended up moving — the line that makes walking into a wall kill your
   *   momentum. For a rider, "how far they moved" is the ride's own write plus
   *   that shove, neither of which is speed the child asked for. It fed back:
   *   1.9 m/s on the first frame out of Bluebell Halt, 29 m/s twenty frames
   *   later, ~2200 m/s after half a minute, with the child ping-ponging 73 m
   *   between the seat and the fence every frame. That was the vibration.
   *
   * y is left alone deliberately: the carriage floor registers with
   * `WalkSurfaces` as a moving platform, so {@link rideAlong} settles onto it
   * the same way a walking child settles onto the ground.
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

  /** Nudges the walk cycle at spawn so children are not in lockstep. */
  setWalkPhase(phase: number): void {
    this.walkPhase = phase;
  }

  /** The height her feet count from when clearing a top — see {@link takeoffY}. */
  /** Her height and her take-off's, carried from column `(fromX, fromZ)` to where she now is — `carryReference`, the one owner. */
  private carryFlight(fromX: number, fromZ: number): void {
    const { x, z } = this.position;
    this.position.y = carryReference(fromX, fromZ, this.position.y, x, z);
    this.takeoffY = carryReference(fromX, fromZ, this.takeoffY, x, z);
  }

  /**
   * This frame's vertical work: `verticalVelocity · dt` along the up, in her
   * own column (`riseInColumn`), a fall stopped at the surface it is falling
   * to (`fallStoppedAt`), with its sideways half left in `flightStep`.
   */
  private rise(dt: number, groundHere: number, groundAhead: number): void {
    const { x, y: before, z } = this.position;
    const asked = this.verticalVelocity * dt;
    const intended = fallStoppedAt(x, before, z, asked, groundHere, groundAhead);
    this.unspentFall = intended - asked;
    this.position.y += riseInColumn(x, before, z, intended);
    this.risen = radialTravel(x, before, z, this.position.y, intended);
    flightSideways(x, before, z, this.position.y, intended, this.flightStep);
  }

  /**
   * `Player.groundAhead`, as hers: the surface under where this frame's step
   * is taking her, handed back in her own column at the same distance from
   * the planet's centre, so `fallStoppedAt` compares like with like.
   */
  private groundAhead(dt: number): number {
    const { x, y, z } = this.position;
    chartStep(x, y, z, this.velocity.x * dt, this.velocity.z * dt, this.aheadWalk);
    aheadOf(x, y, z, this.aheadWalk, this.heldSideways, this.verticalVelocity * dt, this.ahead);
    const ground = this.groundAt(this.ahead.x, this.ahead.z, carryReference(x, z, y, this.ahead.x, this.ahead.z));
    return carryReference(this.ahead.x, this.ahead.z, ground, x, z);
  }

  private clearsFrom(): number {
    return this.airborne ? Math.min(this.position.y, this.takeoffY) : this.position.y;
  }

  /**
   * Puts the character down on whatever the ground sampler finds under it,
   * looking from the height `from`.
   *
   * The constructor has to guess a starting height and it guesses
   * `terrainHeight` — right for anybody spawned in the park, and meaningless
   * for anybody spawned somewhere the terrain function has never heard of. A
   * hotel room six hundred metres out is a floor *plate* registered with
   * `WalkSurfaces`, not a hill; `terrainHeight` there is whatever the park's
   * falloff happens to say, tens of metres down.
   *
   * That is why `from` is a parameter rather than "wherever you currently
   * are": `WalkSurfaces.sample` only offers a platform that is within a step
   * *up* of where you are asking from, so a body that begins the frame far
   * below its own floor is told there is no floor, decides it is falling, and
   * falls for ever. Measured before this existed: hotel guests at y = −16.5 m
   * and still going after ninety seconds. Only the space knows where its own
   * floor is, so only the space can answer this — see `NpcSystem`'s
   * `ResidentSpec.floorY`.
   *
   * Called by whoever installs the sampler, once, immediately after doing so:
   * a body cannot ask the question before it has been handed the thing that
   * answers it.
   */
  settle(from: number): void {
    this.position.y = this.groundAt(this.position.x, this.position.z, from);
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
        grounded: !this.airborne,
        playerStationaryFor,
        playerWearingHat,
      },
      this.intent,
    );

    // While a climb owns the pose, `setClimbPose` is doing the positioning —
    // running `move()` too would immediately drag the character back down to
    // the ground via gravity and the ground sampler. `animate()` still runs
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
    } else if (this.seatedFlag) {
      // Sitting on a cushion — see beginSeated. She stays exactly where she was
      // sat: no `move()`, no gravity. Only the walk cycle winds down, so the
      // legs never pedal on the spot — and a hop onto the seat or off it
      // carries her there.
      this.gait = damp(this.gait, 0, 0.07, dt);
      if (this.glideSeconds > 0) this.hop(dt);
    } else if (this.carriedFlag) {
      this.rideAlong(dt);
    } else {
      this.move(dt);
    }
    // Read before the reset below clears the carry — see `animate`'s own note
    // on why the posture has to be decided here rather than inside it. Sitting
    // listens; being carried holds on; anything else walks.
    const posture: RidePosture | null = this.seatedFlag ? 'listening' : this.carriedFlag ? 'seated' : null;
    // The carry is re-asserted every frame; one that is not is over.
    this.carriedFlag = false;
    // A posture (sitting, being carried) is always written: it is somebody
    // else placing her, and `NpcSystem` never throttles a child in one.
    if (pose || posture !== null) this.animate(elapsed, posture);
  }

  /**
   * Pushes the character apart from a neighbour standing on top of them.
   *
   * Children are not colliders — registering a dozen moving circles with a
   * collision world built for tree trunks would make every one of them a wall.
   * Instead the system relaxes overlaps directly, which cannot jitter because
   * it moves both parties half way and then stops.
   */
  separateFrom(other: NpcCharacter, minimum: number, maxPush = Infinity): void {
    // A climbing character's (x, z) is the tree it is up, not somewhere it is
    // standing — shoving it "apart" from a passer-by at ground level would
    // knock it out of setClimbPose's next call for nothing visible in return.
    if (this.climbingFlag || other.climbingFlag) return;
    // One above the other — a guest on the hotel landing and one walking
    // under it — are not in each other's way. See `separatedByHeight`.
    if (separatedByHeight(this.position.x, this.position.y, this.position.z, other.position.x, other.position.y, other.position.z)) return;

    // **A scripted child cannot be pushed, but must still push.**
    //
    // Exempting them outright was the first attempt and it left a real hole:
    // the moment one bus passenger was handed back to their own driver, that
    // now-free child and the still-scripted one behind them had *no* separation
    // between them at all — the crowd skipped the pair because one was
    // scripted, and the arrival's own push-apart skipped it because the other
    // was released. Measured: two children 0.07 m apart, which is one child
    // standing inside another.
    //
    // So the exemption is one-directional. Two scripted children are the bus's
    // business (they are sitting 1.8 m apart in seats the crowd cannot see, and
    // shoving them "apart" empties the vehicle through its own side panels).
    // A scripted child and a free one is a real encounter, and the free one is
    // the one who steps aside.
    //
    // **A seated child is treated exactly the same way** (`beginSeated`): she
    // is sitting on a cushion and cannot step aside, so two sitters are left
    // where they sat and a walker who brushes one is the one who moves.
    //
    // **And a child standing at her place to wait for the train**
    // ({@link holdsGround}): the children walking up to their own places go
    // round her. Sent to one spot, they used to push the first there half the
    // overlap a frame — a metre across the platform in a second, and off its
    // edge onto the track within a minute, where the train she was waiting
    // for stood for her (22 Oct 2026, check:jitter: Theo at Sunny Side).
    const thisFixed = this.scriptedFlag || this.seatedFlag || this.holdsGround;
    const otherFixed = other.scriptedFlag || other.seatedFlag || other.holdsGround;
    if (thisFixed && otherFixed) return;
    // A scripted child cannot react at all, so the free one takes the *whole*
    // correction (`pushAway`, never the halved one below) at a faster rate
    // than the ordinary two-sided case — the one place in this system where
    // a single mover has to cover the entire correction alone. Measured on
    // the cat bus arrival (issue #269 QA, `check:cat-bus`): at the ordinary
    // rate two children still closed to 0.5-0.7 m (needs 0.99 m) even after
    // the scripted route was shortened to the minimum a bus door can't avoid
    // (`ArrivalSequence.ts`'s `RELEASE_Z`) — a wider *trigger* radius alone
    // did not help (tried and measured worse: 0.50 m), because the free
    // child's own wander target keeps steering it back onto the same
    // crossing; only moving it faster, once it is actually being corrected,
    // clears the gap in time.
    if (thisFixed) {
      pushAway(other, this, minimum, maxPush * SCRIPTED_ENCOUNTER_SPEED_FACTOR);
      return;
    }
    if (otherFixed) {
      pushAway(this, other, minimum, maxPush * SCRIPTED_ENCOUNTER_SPEED_FACTOR);
      return;
    }
    const dx = other.position.x - this.position.x;
    const dz = other.position.z - this.position.z;
    const distanceSquared = dx * dx + dz * dz;
    if (distanceSquared >= minimum * minimum || distanceSquared < 1e-8) return;

    const distance = Math.sqrt(distanceSquared);
    const push = Math.min((minimum - distance) * 0.5, maxPush);
    const nx = (dx / distance) * push;
    const nz = (dz / distance) * push;
    this.position.x -= nx;
    this.position.z -= nz;
    other.position.x += nx;
    other.position.z += nz;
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
      this.seatedFlag = false;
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
   * passenger genuinely does: settle onto whatever is under their feet — the
   * carriage floor, which registers with `WalkSurfaces` as a moving platform,
   * exactly like the lift car — turn their head if the driver asked, and let
   * the walk cycle wind down to a stand.
   *
   * Deliberately a separate path rather than `move()` with a flag threaded
   * through it: the whole point is that **none** of `move()`'s horizontal half
   * may run for a rider, and a branch that says so is harder to reintroduce a
   * bug into than four scattered `if`s.
   */
  private rideAlong(dt: number): void {
    // A ride cannot drop you, and it cannot launch you either: no gravity, no
    // hop (a giggle-hop banked just before boarding would otherwise fire from
    // the seat), no falling off the edge of the carriage floor.
    this.verticalVelocity = 0;
    this.airborne = false;
    this.heldSideways.set(0, 0, 0);

    const groundY = this.groundAt(this.position.x, this.position.z, this.position.y);
    this.position.y = damp(this.position.y, groundY, 0.04, dt);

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
   * Caps how far a single `collision.resolve()` call is allowed to have just
   * moved `this.position` away from `from` — shared by `move()` (every
   * ordinary frame) and `endScripted()` (the one-off hand-back from a
   * scripted pose), because both call `resolve` and both can meet the same
   * failure: `resolve` is entitled to push a genuinely embedded child
   * however far it takes to stand clear of every collider, and normally that
   * is at most the couple of centimetres a frame's own step could have
   * driven them into something. It stops being that small only when the
   * *starting* position was already standing in newly-solid ground through
   * no fault of anything this frame did — a new collider landing under an
   * existing spawn, waypoint or scripted drop-off point (issue #116: the
   * rail fence's new centre-line collider did exactly this at the narrow gap
   * between two crossings close together). Snapping there outright reads
   * exactly like a teleport to anything watching position frame to frame
   * (`check:jitter`'s "own step" bound exists for precisely this — and see
   * `move()`'s own note on the matching "own speed" half of the same bug,
   * from reading that one-time snap back as momentum). Taking only a bounded
   * bite of the correction here means the same number of `resolve` calls
   * gets there just the same, over the next few *ordinary* frames — a child
   * pinned in new geometry is walked back out, not thrown there in one.
   *
   * Half a body-radius per call, not a whole one: `endScripted()` can hand
   * straight off into `move()`'s own first frame, and each has its own call
   * to bound — two escapes landing in the same single frame is exactly the
   * case to leave headroom for, not the rare case to ignore. A quarter-metre
   * twice is still comfortably under `check:jitter`'s 1 m own-step bound
   * (`NPC_RADIUS * 2`) with this frame's own ordinary step added on top;
   * measured live, the un-halved version left two characters landing at
   * 1.02–1.04 m, a hair over the bound, for exactly this reason.
   */
  private boundEscape(from: Vector3): void {
    const dx = this.position.x - from.x;
    const dz = this.position.z - from.z;
    const distance = Math.hypot(dx, dz);
    const maxEscape = NPC_RADIUS / 2;
    if (distance > maxEscape) {
      const take = maxEscape / distance;
      this.position.x = from.x + dx * take;
      this.position.z = from.z + dz * take;
    }
  }

  private move(dt: number): void {
    const intentLength = Math.hypot(this.intent.moveX, this.intent.moveZ);

    if (intentLength > 1e-4) {
      const speed = NPC_WALK_SPEED;
      this.desiredVelocity.set(this.intent.moveX * speed, 0, this.intent.moveZ * speed);
    } else {
      this.desiredVelocity.set(0, 0, 0);
    }

    const rate = intentLength > 1e-4 ? NPC_ACCELERATION : NPC_DECELERATION;
    approach(this.velocity, this.desiredVelocity, rate * dt);

    // The speed this frame was actually asking for — resolve() is allowed to
    // cut it down to nothing (a wall stops you dead) but never to hand back
    // *more* than this, however far it ends up moving `this.position`. See
    // the clamp below.
    const askedSpeed = Math.hypot(this.velocity.x, this.velocity.z);

    this.previousPosition.copy(this.position);
    // A frame already in the air does its vertical work *before* its step, as
    // hers does (`Player.update`; `entities/movement/gravity.ts` has why): up
    // in her own column, then the sideways half through the one resolve below.
    const inFlight = this.airborne;
    this.flightStep.set(0, 0, 0);
    if (inFlight) {
      this.verticalVelocity -= GRAVITY * dt;
      this.rise(dt, this.flightGround, this.groundAhead(dt));
    }
    // The walk in the chart metres the resolve takes (`chartStep`): walking
    // outward near the rim covered about 1.5x the ground asked for. The
    // flight's sideways half is a displacement, added after the conversion.
    chartStep(this.position.x, this.position.y, this.position.z, this.velocity.x * dt, this.velocity.z * dt, this.walkStep);
    this.carriedSideways.copy(this.heldSideways).add(this.flightStep);
    this.heldSideways.set(0, 0, 0);
    this.position.x += this.walkStep.x + this.carriedSideways.x;
    this.position.z += this.walkStep.z + this.carriedSideways.z;
    // A hop keeps its distance from the planet's centre, as hers does
    // (`Player.update`: a jump is a jump everywhere) — before the resolve, so
    // the height it clears from is the one in the column it is asked in.
    if (this.airborne) this.carryFlight(this.previousPosition.x, this.previousPosition.z);
    const movedX = this.position.x;
    const movedZ = this.position.z;
    this.collision.resolve(this.position, NPC_RADIUS, 0, Infinity, undefined, KID_HEIGHT, this.clearsFrom());
    this.boundEscape(this.previousPosition);
    if (this.airborne) this.carryFlight(movedX, movedZ);

    // Trust the resolved position over the intended one, so walking into a wall
    // kills the momentum instead of grinding against it.
    if (dt > 0) {
      // Real ground covered (`realStep`), less what the step carried that was
      // not walking: a chart delta read back as a real speed is compressed
      // again next frame, a decay to a crawl at the rim.
      realStep(
        this.position.x,
        this.position.y,
        this.position.z,
        this.position.x - this.previousPosition.x - this.carriedSideways.x,
        this.position.z - this.previousPosition.z - this.carriedSideways.z,
        this.walkBack,
      );
      this.velocity.x = this.walkBack.x / dt;
      this.velocity.z = this.walkBack.z / dt;

      // A wall can only ever take momentum away — this formula has no other
      // way to express "stopped dead" than dividing the resolved delta by
      // `dt`, and normally that delta is at most the step just taken, so it
      // reads back at or under `askedSpeed`. It stops being at most that only
      // when `collision.resolve` has to escape a position that did not come
      // from this frame's own small step at all — a genuine overlap with
      // something the character did not walk into, discovered here instead
      // (a newly-solid collider under an existing spawn or waypoint, a
      // procgen ordering change, anything). Un-clamped, that one-time escape
      // reads as a burst of speed many times a child's own walking pace, and
      // `approach`'s bounded deceleration then takes many frames to bleed it
      // back off — exactly `check:jitter`'s own signature (issue #116: the
      // rail fence's new centre-line collider, closing a different hole,
      // landed under a handful of existing NPC positions on some seeds).
      // Clamping the *velocity* reading to what was actually asked for keeps
      // `this.position` exactly where `resolve` decided it must be — nobody
      // ends up standing inside a wall — while refusing to let that escape
      // masquerade as the child's own accelerating stride.
      const resolvedSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      if (resolvedSpeed > askedSpeed && resolvedSpeed > 1e-6) {
        const scale = askedSpeed / resolvedSpeed;
        this.velocity.x *= scale;
        this.velocity.z *= scale;
      }
    }

    // In flight, asked from where her feet began the frame, carried: the
    // frame's fall has already happened, and a surface she fell past is one she
    // lands on.
    const reference = inFlight
      ? carryReference(this.previousPosition.x, this.previousPosition.z, this.previousPosition.y, this.position.x, this.position.z)
      : this.position.y;
    const groundY = this.groundAt(this.position.x, this.position.z, reference);

    // Her real height above it, as hers is: at the rim a y difference
    // over-reads it by 1 / cos θ.
    if (!this.airborne && altitudeAbove(this.position.x, this.position.y, this.position.z, groundY) > FALL_THRESHOLD) {
      this.airborne = true;
      this.takeoffY = this.position.y;
      this.verticalVelocity = 0;
    }

    if (this.intent.hop && !this.airborne) {
      // From the ground, as hers is (`Player.update`): the damped height lags
      // under it on a climb, and a hop from there landed on its first frame.
      if (this.position.y < groundY) this.position.y = groundY;
      this.verticalVelocity = NPC_JUMP_SPEED;
      this.airborne = true;
      this.takeoffY = this.position.y;
    }

    if (this.airborne) {
      if (!inFlight) {
        // The frame she leaves the ground rises after its step, so a hop starts
        // on the frame it is asked for; its sideways half waits for the next.
        this.verticalVelocity -= GRAVITY * dt;
        this.rise(dt, groundY, groundY);
        this.heldSideways.add(this.flightStep);
      }
      this.flightGround = groundY;
      if (landsOn(this.position.x, this.position.y, this.position.z, groundY, this.unspentFall)) {
        // The clamp back onto the surface gives back the overshoot's sideways
        // part, which this frame's step has already carried.
        this.heldSideways.add(
          flightSideways(this.position.x, this.position.y, this.position.z, groundY, -this.risen, this.giveBack),
        );
        this.position.y = groundY;
        this.verticalVelocity = 0;
        this.airborne = false;
      }
    } else {
      this.position.y = damp(this.position.y, groundY, 0.04, dt);
    }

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
      // again what it said before the pose. (No NPC is ever reclined, so there
      // is no recline here for this to undo.)
      faceOnGround(rig.root, this.facing);
      if (this.intent.expression !== this.expression) {
        this.expression = this.intent.expression;
        this.avatar.setExpression(this.expression);
      }
      return;
    }
    const gait = this.gait;
    const phase = this.walkPhase;
    const groundY = this.groundAt(this.position.x, this.position.z, this.position.y);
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
    const hopHeight =
      this.climbingFlag || this.scriptedFlag
        ? 0
        : Math.max(0, altitudeAbove(this.position.x, this.position.y, this.position.z, groundY));

    const bob = Math.abs(Math.sin(phase)) * PLAYER_BOB_HEIGHT * gait;
    const breathe = Math.sin(elapsed * 1.9 + this.walkPhase) * 0.014 * (1 - gait);
    rig.body.position.y = bob + breathe + hopHeight * 0.12;

    const squash = 1 - Math.cos(phase * 2) * 0.045 * gait;
    rig.body.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));

    rig.body.rotation.x = lerp(0, -0.13, gait) + (this.airborne ? -0.1 : 0);
    rig.body.rotation.z = Math.sin(phase) * 0.045 * gait;

    rig.head.rotation.z = -Math.sin(phase) * 0.07 * gait;
    rig.head.rotation.x = Math.sin(phase * 2 + 0.6) * 0.035 * gait + breathe * 2;
    rig.head.position.y = this.avatar.headBaseY + Math.sin(phase * 2 + 1.2) * 0.012 * gait;

    const swing = Math.sin(phase) * (0.95 * gait);
    const armLift = this.airborne ? -0.9 : 0;
    rig.leftArm.rotation.x = swing + armLift;
    rig.leftArm.rotation.z = 0.12 + gait * 0.08;

    // The right arm is the waving arm: it lifts over the head and wags, blended
    // against whatever the walk cycle wanted so a child can wave mid-stride.
    const wave = this.intent.wave;
    const waggle = Math.sin(elapsed * 11) * 0.42;
    rig.rightArm.rotation.x = lerp(-swing + armLift, -2.45, wave);
    rig.rightArm.rotation.z = lerp(-0.12 - gait * 0.08, -0.75 + waggle, wave);

    const legSwing = Math.sin(phase) * (0.85 * gait);
    rig.leftLeg.rotation.x = -legSwing;
    rig.rightLeg.rotation.x = legSwing;

    // A texture swap, so only ever on a transition.
    if (this.intent.expression !== this.expression) {
      this.expression = this.intent.expression;
      this.avatar.setExpression(this.expression);
    }

  }

  private groundAt(x: number, z: number, y: number): number {
    return this.groundSampler ? this.groundSampler(x, z, y) : terrainHeight(x, z);
  }
}

/**
 * Moves `mover` clear of `fixed`, all of the correction on the mover.
 *
 * The asymmetric half of {@link NpcCharacter.separateFrom}: used when one of
 * the pair is under scripted control and so cannot be moved by anybody else.
 */
function pushAway(
  mover: NpcCharacter,
  fixed: NpcCharacter,
  minimum: number,
  maxPush = Infinity,
): void {
  const dx = mover.position.x - fixed.position.x;
  const dz = mover.position.z - fixed.position.z;
  const distanceSquared = dx * dx + dz * dz;
  if (distanceSquared >= minimum * minimum || distanceSquared < 1e-8) return;
  const distance = Math.sqrt(distanceSquared);
  const push = Math.min(minimum - distance, maxPush);
  mover.position.x += (dx / distance) * push;
  mover.position.z += (dz / distance) * push;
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
