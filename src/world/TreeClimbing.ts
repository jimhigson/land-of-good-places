import { Quaternion, Vector3 } from 'three';
import { CAMERA_YAW_DEGREES } from '../core/constants';
import { clamp01, damp, DEG, lerp, smoothstep, turnTowards } from '../core/mathUtils';
import { isTouchDevice } from '../core/device';
import { KID_HEIGHT } from '../art/models/kid';
import type { FrameContext, GameSystem } from '../core/types';
import type { PlayerControls } from '../core/input';
import type { Player, RideHolder } from '../entities/Player';
import { WanderDriver, type ClimbPhase } from '../entities/npc/wanderDriver';
import type { NpcSystem } from '../entities/npc';
import type { Hud } from '../ui/Hud';
import { pressZone, type InteractZone } from './interact';
import { PerPlayer, type Actor, type ParkPlayers } from './players';
import type { ClimbableTreeSeed } from './Scenery';
import { groundRadiusAt, placeOnSphere, terrainHeight } from './terrain';
import { createTreeModel } from './treeModel';
import type { ModelThing } from '../ui/thingIcon';

/**
 * Tree climbing (family design feedback: NPCs — and the player — climb trees,
 * peek out of the leaves, and climb back down).
 *
 * Both the player and every NPC go through the same three-phase scripted
 * moment — `up` (a quick scramble), `peek` (held, looking around), `down` (the
 * scramble in reverse) — computed by the pure {@link climbPose} function at
 * the bottom of this file. What differs is who drives it:
 *
 * - The **player**'s phase timer lives here, directly. It is started by the
 *   tree's own chip action and ended by `jump`, by moving, by a tap, or by the
 *   interact key arriving back through `world/InteractRouter.ts`'s
 *   `playerPeeking` claim — this class reads the interact key nowhere at all
 *   (issue #122). Positioning reuses `Player.beginRide/setRidePose/endRide` — the
 *   exact mechanism already used to hand the character to a slide — so
 *   normal movement, collision and tap-to-move all switch off for free while
 *   `player.riding` is true, and switch back on the moment `endRide` fires.
 * - Every **NPC**'s phase timer lives in its own `WanderDriver` (see the
 *   climbing block in `entities/npc/wanderDriver.ts`), which decides *when*
 *   and *which tree*; this class only reads that state and turns it into a
 *   pose, via the small `beginClimb/setClimbPose/endClimb` trio added to
 *   `NpcCharacter` for exactly this.
 *
 * **Everybody who climbs is drawn whole — the player and every NPC alike.**
 * Jim, 6 August: *"make nobody ever just a head."*
 *
 * The history is worth keeping, because the reasoning failed in an instructive
 * way. Originally *everyone* was hidden below the neck: rather than trust the
 * isometric camera to see a body occluded by a canopy blob from every one of
 * its four snap angles, the body was switched off for the duration and the
 * head positioned at the canopy top. What that actually relied on — nobody
 * wrote it down, which is the whole problem — was the **canopy being wide
 * enough to hide the absence of a body**. It was not hiding a torso; it was
 * hiding the hole where the torso would have been. Widen the set of climbable
 * trees so thinner canopies qualify, or raise the climber out of the leaves
 * ({@link CLIMB_PEEK_LIFT}), and the hole stops being covered: what you see is
 * a head and a hand floating over a tree. Jim, on seeing exactly that:
 * *"why do they no longer have a body?"*
 *
 * The ruling was to draw all of her — *"just include the whole body, no other
 * change needed"* — and, on the legs that then hang out past the canopy and
 * the trunk, *"legs poking out is fine when climbing a tree, that's natural"*.
 * That is the look: a child sitting up a tree with her legs dangling, not a
 * disembodied head. The player got it first; **that left ~31 NPC climbers as
 * floating heads, and his *"they"* had been plural all along**, so they now
 * get the same treatment.
 *
 * It cost nothing to give it to them, which is worth stating because the
 * instanced path looks like it might be the reason they were left out. It is
 * not: an NPC is drawn through `InstancedCrowd`, where a proxy's `.visible` is
 * not what `commit()` reads — only `CrowdMember.shown[partIndex]` is — and
 * that array is built `.fill(1)`. Drawing a whole child is therefore the
 * *default*, and hiding one was the work: a cached list of part indices, a
 * `Uint8Array` copy of every climber's flags to restore afterwards, and a
 * separate `.visible` ledger for the one pinned kid built as a real
 * `CharacterModel`. All three are now deleted, so this is less code and less
 * per-climb allocation than before, on every one of those climbers.
 *
 * **The tree's collider is untouched.** Nothing here adds or removes a
 * collision shape; the trunk stays exactly as solid as it always was for
 * everyone not currently climbing it, because climbing works by taking a
 * character *out* of the normal move/collide/gravity loop for a few seconds,
 * not by changing the world.
 */

/** Each climbable tree's picture, made once (`ui/thingIcon.ts`). */
const treeThings = new WeakMap<ClimbableTreeSeed, ModelThing>();

/** The chip's picture of `tree`: that tree, from its own parts. */
function treeThing(tree: ClimbableTreeSeed): ModelThing {
  let thing = treeThings.get(tree);
  if (!thing) {
    thing = {
      kind: 'model',
      id: `tree:${tree.x.toFixed(2)},${tree.z.toFixed(2)}`,
      build: () => createTreeModel(tree.parts, tree.x, tree.z),
      view: { yaw: 0.6, pitch: 0.2 },
    };
    treeThings.set(tree, thing);
  }
  return thing;
}

/** What of a child's controls a climb reads: her hop and her stick. Her use button comes through her own router's claim. */
type ClimbControls = Pick<PlayerControls, 'justPressed' | 'moveAmount'>;

/** Where a climb's "come down" words go: her HUD's prompt line. */
type ClimbPrompt = Pick<Hud, 'setPrompt'>;

/**
 * **One child's climb**: which tree, how far up, and the wave. Player one has
 * one, and each child who is not player one has her own (`TreeClimbing.climbOf`),
 * so two can be up two trees, or the same one, at once.
 *
 * The members keep the names they had when there was one child (`playerPhase`,
 * `playerTree`): `scripts/check-exits.mts` knows each of these ride starts and
 * ends by its source line.
 */
class Climb {
  playerPhase: ClimbPhase | null = null;
  playerTree: ClimbableTreeSeed | null = null;
  playerTimer = 0;
  playerStartX = 0;
  playerStartZ = 0;
  /** Which way she faces while peeking — captured at the top of the scramble. */
  playerPeekFacing = 0;
  /** Seconds into the current wave cycle. Runs only during `peek`. */
  playerWaveClock = 0;
  /** Eased 0..1 — 0 arms down, 1 arm up and waggling. */
  playerWaveAmount = 0;
  /** The facing actually in use this frame, eased between peek and camera. */
  playerFacingNow = 0;

  private readonly who: () => Player;
  private readonly prompts: () => ClimbPrompt | null;

  constructor(who: () => Player, prompts: () => ClimbPrompt | null) {
    this.who = who;
    this.prompts = prompts;
  }

  private get player(): Player {
    return this.who();
  }

  private get hud(): ClimbPrompt {
    return this.prompts() ?? NO_PROMPT;
  }

  /**
   * "Climb this one" — the run body of a tree's own chip.
   *
   * Re-checks the gates rather than trusting them from when the chip was drawn:
   * a chip pressed from across the park walks her over first, and in those few
   * seconds she may have been put on a slide or already be up something else.
   */
  requestClimb(tree: ClimbableTreeSeed): void {
    if (this.playerPhase !== null) return;
    if (this.player.riding) return;
    this.beginPlayerClimb(tree);
  }

  /**
   * True while she is up a tree and looking around — the one moment when a
   * press means "come down".
   *
   * Read by `world/InteractRouter.ts` as a claim. It is exclusive by
   * construction: `player.riding` is true throughout, so no zone is selectable
   * and there is no chip for a press to disagree with.
   */
  get playerPeeking(): boolean {
    return this.playerPhase === 'peek';
  }

  /** A tap landed anywhere while the player is up a tree: that means "come down". */
  requestDescend(): void {
    if (this.playerPhase !== 'peek') return;
    this.beginPlayerDescend();
  }

  private beginPlayerClimb(tree: ClimbableTreeSeed): void {
    this.playerTree = tree;
    this.playerStartX = this.player.position.x;
    this.playerStartZ = this.player.position.z;
    this.playerPhase = 'up';
    this.playerTimer = 0;
    this.player.beginRide(this.climbHolder);
  }

  /**
   * Up a tree she is held by this — and let go by being back down at its foot
   * now: the very spot the scramble down ends on.
   */
  private readonly climbHolder: RideHolder = {
    holding: 'a tree',
    // A climb, not a ride: her line waits for her at the foot of the trunk.
    companion: 'not a ride',
    letGo: () => {
      const tree = this.playerTree;
      this.endPlayerWave();
      this.hud.setPrompt(null);
      if (tree) this.player.endRide(this.footOf(tree));
      else if (this.player.riding) this.player.endRide(this.startSpot());
      this.playerPhase = null;
      this.playerTree = null;
    },
  };

  /** Where the scramble down ends — the descent's own last pose, as the exit. */
  private footOf(tree: ClimbableTreeSeed): { x: number; y: number; z: number; facing: number } {
    const pose = climbPose(
      tree,
      this.playerStartX,
      this.playerStartZ,
      this.player.model.headHeight,
      'down',
      1,
      0,
      CLIMB_PEEK_LIFT,
    );
    return { x: pose.x, y: pose.y, z: pose.z, facing: pose.facing };
  }

  /** Where she stood to start climbing, on the ground. */
  private startSpot(): { x: number; y: number; z: number } {
    return {
      x: this.playerStartX,
      y: terrainHeight(this.playerStartX, this.playerStartZ),
      z: this.playerStartZ,
    };
  }

  private beginPlayerDescend(): void {
    this.playerPhase = 'down';
    this.playerTimer = 0;
    this.endPlayerWave();
  }

  updatePlayerClimb(dt: number, input: ClimbControls): void {
    const tree = this.playerTree;
    if (!tree) {
      // Bailing out has to undo everything the climb did, not just the phase.
      // Clearing the phase alone left her still `riding` — a player who cannot
      // move. (It used to leave her *invisible* too, the body being restored
      // only on a normal descent; drawing the whole child has retired that
      // half of the hazard outright.) Cheap to make safe, and impossible to
      // notice in testing if it is ever reachable.
      this.endPlayerWave();
      if (this.player.riding) this.player.endRide(this.startSpot());
      this.playerPhase = null;
      return;
    }
    this.playerTimer += dt;
    const headOffset = this.player.model.headHeight;

    if (this.playerPhase === 'up') {
      const t = clamp01(this.playerTimer / PLAYER_SCRAMBLE_UP_SECONDS);
      const pose = climbPose(
        tree,
        this.playerStartX,
        this.playerStartZ,
        headOffset,
        'up',
        t,
        0,
        CLIMB_PEEK_LIFT,
      );
      this.player.setRidePose(pose.x, pose.y, pose.z, pose.facing);
      this.hud.setPrompt(null);
      if (t >= 1) {
        this.playerPhase = 'peek';
        this.playerTimer = 0;
        this.playerPeekFacing = pose.facing;
        this.playerFacingNow = pose.facing;
        // Wound so the first wave lands WAVE_FIRST_DELAY from here, rather than
        // the instant she arrives — she gets a beat to look pleased with
        // herself first.
        this.playerWaveClock = WAVE_CYCLE_SECONDS - WAVE_FIRST_DELAY;
        this.playerWaveAmount = 0;
        this.player.model.setExpression('happy');
      }
      return;
    }

    if (this.playerPhase === 'peek') {
      // The peek holds the facing it arrived with, and the stick does not
      // touch it.
      //
      // It used to: holding left or right turned the head where she stood.
      // That is a rotation control, in a third-person view, which the CONTROL
      // RULE (GAME_DESIGN.md; see `core/screenBasis.ts`) does not allow
      // anywhere outside first person — and it was barely reachable in any
      // case, because a deflection of more than a fifth already means "down
      // and off that way" a few lines below. Pressing a direction up a tree
      // now means exactly what it means everywhere else: go there. The
      // scramble down happens first, and then she walks.
      const wave = this.updatePlayerWave(dt);
      // **The hoist goes into the lift, not onto `pose.y`.** It used to be
      // `pose.y + WAVE_RISE * wave`, added after the pose was leant onto the
      // sphere — a world `+Y` rise out of a canopy that is itself tilted by up
      // to 40° at the park's edge, which slid her sideways out of the leaves
      // instead of hauling her up through them. Passed as part of the lift it
      // is a height above the canopy top, which is what it always meant, and
      // `climbPose` leans it with everything else.
      const pose = climbPose(
        tree,
        this.playerStartX,
        this.playerStartZ,
        headOffset,
        'peek',
        0,
        this.playerPeekFacing,
        CLIMB_PEEK_LIFT + WAVE_RISE * wave,
      );
      // She turns to the camera to wave and drifts back to her peek facing
      // afterwards. This is a *scripted pose*, not a control — the CONTROL RULE
      // bans the stick rotating her, and nothing here reads the stick.
      // Which way "to the camera" is lives in `waveFacingYaw`, shared with
      // `check:climb-wave` so the check poses the facing the game draws.
      this.playerFacingNow = turnTowards(
        this.playerFacingNow,
        wave > WAVE_TURN_THRESHOLD
          ? waveFacingYaw()
          : this.playerPeekFacing,
        PEEK_TURN_SPEED * dt,
      );
      // The hoist. Her arm cannot reach above her own head (shoulder 0.72 +
      // reach 0.455 against a 1.36 head), so raising the arm alone leaves the
      // hand inside the leaves — the whole child has to come up, which is what
      // a child hauling herself up to be seen actually does. See WAVE_RISE.
      this.player.setRidePose(pose.x, pose.y, pose.z, this.playerFacingNow);
      // The arm pose itself belongs to `Player`: its riding branch rewrites both
      // arms from scratch every frame (a ride's "holding on" pose), so an arm
      // posed from out here would survive exactly one tick.
      this.player.setClimbWave(wave);
      // Reasserted every frame rather than only on the transition: Player's
      // own blink cycle (`Player.animate`) calls `setExpression('neutral')`
      // whenever a blink ends, which would otherwise quietly erase the happy
      // face a few seconds into the peek. One texture-swap call a frame for
      // a single character is not worth engineering around.
      this.player.model.setExpression('happy');
      this.hud.setPrompt(descendPrompt());

      // The interact key is *not* read here — `world/InteractRouter.ts` holds
      // the only reader in the game and routes it back through
      // {@link requestDescend} via the `playerPeeking` claim. Hopping and
      // walking off still work from here, because `jump` and the stick mean the
      // same thing wherever she is standing and so can never be aimed at the
      // wrong thing.
      const wantsDown = input.justPressed('jump') || input.moveAmount > 0.22;
      if (wantsDown) this.beginPlayerDescend();
      return;
    }

    // 'down'
    const t = clamp01(this.playerTimer / PLAYER_SCRAMBLE_DOWN_SECONDS);
    const pose = climbPose(
      tree,
      this.playerStartX,
      this.playerStartZ,
      headOffset,
      'down',
      t,
      0,
      CLIMB_PEEK_LIFT,
    );
    this.player.setRidePose(pose.x, pose.y, pose.z, pose.facing);
    this.hud.setPrompt(null);
    if (t >= 1) {
      this.player.endRide({ x: pose.x, y: pose.y, z: pose.z, facing: pose.facing });
      this.playerPhase = null;
      this.playerTree = null;
    }
  }

  /**
   * The wave cycle while peeking: a settle, a wave, a settle, repeat.
   *
   * The timing is the whole feature. Too often and it reads as a twitch; too
   * rarely and she looks like she has forgotten she is up there. One wave per
   * {@link WAVE_CYCLE_SECONDS} is roughly a child checking you are still
   * watching — and the *first* one comes fast (see {@link WAVE_FIRST_DELAY}),
   * because the whole point of climbing something is being seen to have done it.
   */
  private updatePlayerWave(dt: number): number {
    this.playerWaveClock = (this.playerWaveClock + dt) % WAVE_CYCLE_SECONDS;
    const waving = this.playerWaveClock < WAVE_DURATION_SECONDS;
    this.playerWaveAmount = damp(this.playerWaveAmount, waving ? 1 : 0, WAVE_EASE_HALF_LIFE, dt);
    return this.playerWaveAmount;
  }

  /**
   * Puts the wave away. Called on every way out of a climb, normal or not.
   *
   * This used to be `showPlayerBody`, and used to have a second job: restoring
   * the `.visible` flags of every part `hidePlayerBody` had switched off. Both
   * are gone — **the whole child is drawn up a tree now** (see the class doc),
   * so there is nothing to restore and nothing that could be left hidden by a
   * climb that ended in an unusual way.
   *
   * That deletion took the PR #188 model-swap guard with it, and it is worth
   * recording *why* that is safe rather than just noting it went: the guard
   * existed because the parts we had switched off might belong to a model
   * already thrown away by the time the climb ended, so restoring them would
   * touch a dead object. Nothing is switched off any more, so there is no
   * second object to get out of step with — the hazard is gone rather than
   * merely unhandled.
   */
  private endPlayerWave(): void {
    this.playerWaveAmount = 0;
    this.player.setClimbWave(0);
  }
}

export class TreeClimbing implements GameSystem {
  readonly name = 'treeClimbing';

  private readonly trees: readonly ClimbableTreeSeed[];

  // --- NPC state ---------------------------------------------------------
  //
  // There is none. A climbing NPC is simply posed, exactly like the player:
  // nothing is switched off, so nothing has to be remembered and put back. The
  // three maps that used to live here — a cached list of part indices, a
  // `Uint8Array` copy of every climber's `shown` flags, and a parallel
  // `.visible` ledger for the one pinned kid built as a real `CharacterModel`
  // — all existed only to undo the hiding. See the class doc.

  private readonly npcs: NpcSystem;
  private readonly first: Player;
  /** Player one's climb. */
  private readonly mine: Climb;
  /** The climb of each child who is not player one, made when she first goes up a tree. */
  private readonly theirs: PerPlayer<Climb>;
  /** The park's list of players, with two playing (`players/ParkPlayers.ts`); null for a check that builds this with one. */
  private readonly players: ParkPlayers | null;
  /** The zones, made once: a tree does not move. */
  private zones: InteractZone[] | null = null;

  /**
   * `players`, `hudOf`: the park's list, and each child's own HUD (her
   * prompt line), for two players. Without them every tree is player one's.
   */
  constructor(
    player: Player,
    npcs: NpcSystem,
    hud: Hud,
    trees: readonly ClimbableTreeSeed[],
    players: ParkPlayers | null = null,
    hudOf: (by: Actor) => ClimbPrompt | null = () => null,
  ) {
    this.npcs = npcs;
    this.trees = trees;
    this.players = players;
    this.first = player;
    this.mine = new Climb(() => player, () => hud);
    this.theirs = new PerPlayer((actor) => new Climb(() => actor.player, () => hudOf(actor)));
  }

  /** The climb of `by`: her own; player one's for her and where nobody is named. */
  private climbOf(by?: Actor | null): Climb {
    return by && by.index > 0 ? this.theirs.of(by) : this.mine;
  }

  /** The climb `player` is on, or null: she is not up a tree. */
  private climbing(player: Player): Climb | null {
    const actor = player === this.first ? null : this.players?.of(player);
    const climb = player === this.first ? this.mine : actor && actor.index > 0 ? this.theirs.peek(actor) : null;
    return climb && climb.playerPhase !== null ? climb : null;
  }

  /** Whether `player` is up a tree, in any phase: a press of hers anywhere means "come down" (`game/pointer/parkClicks.ts`). */
  climbingOf(player: Player): boolean {
    return this.climbing(player) !== null;
  }

  /** Whether `player` is up a tree and looking about: her use button means "come down" (her own router's claim, `SessionActions`). */
  peekingOf(player: Player): boolean {
    return this.climbing(player)?.playerPeeking === true;
  }

  /** `player`'s press anywhere while she is up a tree: she comes down. */
  descend(player: Player): void {
    this.climbing(player)?.requestDescend();
  }

  /** Trees big enough to climb, for `NpcSystem` to hand to every wander driver. */
  get climbableTrees(): readonly ClimbableTreeSeed[] {
    return this.trees;
  }

  /** True while the player is up a tree, in any phase — for `Game`'s tap routing. */
  get playerClimbing(): boolean {
    return this.mine.playerPhase !== null;
  }

  /** Player one is up a tree and looking about: her press means "come down" (`Game`'s router claim). */
  get playerPeeking(): boolean {
    return this.mine.playerPeeking;
  }

  /** Player one's press, or her tap anywhere, while she is up a tree. */
  requestDescend(): void {
    this.mine.requestDescend();
  }

  /**
   * Every tap target this system owns: one zone per climbable tree (see
   * `world/interact.ts`). The *pick* point (what a tap has to land near) is
   * the trunk's true centre, generous enough to catch a tap anywhere on the
   * canopy overhead — but the *stand* point is offset just outside the
   * trunk's own collision circle. Standing dead-centre is not something a
   * character can ever do (the trunk collider pushes them out to its edge),
   * and `TapNavigator`'s arrival radius (0.55 m) is smaller than some of
   * these trunks — aim it at the centre and a walk to a tapped tree "gets
   * stuck" short of arriving, so the chip that sent her there fires nothing.
   */
  interactZones(): InteractZone[] {
    return (this.zones ??= this.trees.map((tree, index) => {
      const y = terrainHeight(tree.x, tree.z);
      // Offset radially outward from the park centre rather than a fixed
      // compass direction: trees near the plaza sit close to the decorative
      // fences ringing the fountain, and a fixed "south" offset can land the
      // stand point behind one of them. Outward, toward the open lawn beyond
      // the tree, is clear far more often.
      const outward = Math.hypot(tree.x, tree.z) || 1; // guard the one tree at the origin
      const standDistance = tree.trunkRadius + 0.9;
      const standX = tree.x + (tree.x / outward) * standDistance;
      const standZ = tree.z + (tree.z / outward) * standDistance;
      return pressZone(
        {
          id: `tree-${index}`,
          label: 'Climbable tree',
          x: tree.x,
          y,
          z: tree.z,
          pickRadius: tree.trunkRadius + 2.6,
          standX,
          standZ,
          // Measured from the trunk's surface rather than its centre, so a
          // child standing anywhere she could plausibly reach the bark from is
          // offered the chip. It is now the *only* distance in play: the E key
          // runs this zone's own action, so there is no second margin for it to
          // disagree with (issue #122).
          standRadius: tree.trunkRadius + INTERACT_MARGIN,
          outline: tree.drawn,
          // Whoever pressed it goes up it (`climbOf`).
          everyone: true,
        },
        // This tree, and no other. `Selection` has already established that it
        // is the selected thing and that she is standing within `standRadius`
        // of it, so there is no `nearestClimbableTree` search here to come to a
        // different answer than the chip did (issue #122).
        (by) => this.climbOf(by).requestClimb(tree),
        'tree',
        'Climb the tree!',
        // This very tree, drawn as the park draws it (`ui/thingIcon.ts`).
        () => treeThing(tree),
      );
    }));
  }

  update(context: FrameContext): void {
    this.updateNpcClimbs(context);

    if (this.mine.playerPhase !== null) this.mine.updatePlayerClimb(context.dt, context.input);
    // Every other child's, from her own controls (none, for a stand-in: she stays up till she is let go).
    const all = this.players?.all;
    if (all) {
      for (let i = 1; i < all.length; i += 1) {
        const actor = all[i]!;
        if (actor.index === 0) continue;
        const climb = this.theirs.peek(actor);
        if (climb && climb.playerPhase !== null) climb.updatePlayerClimb(context.dt, actor.controls ?? NO_CONTROLS);
      }
    }

    // Climbing is *started* by the tree's own chip action and nothing else —
    // see `interactZones` above. This used to search for the nearest climbable
    // tree and read `justPressed('interact')` itself, which is exactly the
    // pattern issue #122 removed: a second proximity test, with its own margin,
    // racing every other system's second proximity test for the same key.
    //
    // It is also the end of the double-fire hazard noted on #103. Climb and
    // un-climb were two independent readers of one global edge, kept apart only
    // by the order the systems happen to run in and by `Selection` refusing to
    // act in reach. Climb is a zone action now, un-climb is a router claim, and
    // the key itself has exactly one reader.
  }

  // ================================================================= NPCs

  private updateNpcClimbs(context: FrameContext): void {
    for (const character of this.npcs.all) {
      const driver = character.driver;
      if (!(driver instanceof WanderDriver)) continue;
      // Held still with the rest of the crowd while she is somewhere it is not
      // (`NpcSystem.crowdLiveAt`): up her tree, exactly as she was.
      if (this.npcs.isHeldStill(character)) continue;

      const shouldClimb = driver.climbing;
      const isClimbing = character.climbing;

      if (shouldClimb && !isClimbing) {
        character.beginClimb();
      } else if (!shouldClimb && isClimbing) {
        character.endClimb();
        continue;
      }

      if (!shouldClimb) continue;

      const tree = driver.climbTree;
      if (!tree) continue;
      const spot = driver.climbGroundSpot;
      // A little automatic sway stands in for the player's stick-driven free
      // look — enough that a peeking child reads as "looking around" rather
      // than a statue. The seed keeps several simultaneous climbers from all
      // swaying in lockstep.
      const seed = tree.x * 12.9 + tree.z * 7.3;
      const peekFacing =
        Math.atan2(spot.x - tree.x, spot.z - tree.z) +
        Math.PI +
        Math.sin(context.elapsed * 0.7 + seed) * 0.55;

      const pose = climbPose(
        tree,
        spot.x,
        spot.z,
        character.avatar.headBaseY,
        driver.climbPhase ?? 'peek',
        driver.climbProgress,
        peekFacing,
      );
      character.setClimbPose(pose.x, pose.y, pose.z, pose.facing);
    }
  }

}

// -------------------------------------------------------------------- pose

/** A child with no controls (a check's stand-in): nothing is pressed. */
const NO_CONTROLS: ClimbControls = { justPressed: () => false, moveAmount: 0 };
/** A child with no HUD: her prompt goes nowhere. */
const NO_PROMPT: ClimbPrompt = { setPrompt: () => {} };

/** How long the up/down scramble takes. Quick and cute, not a climbing sim. */
const PLAYER_SCRAMBLE_UP_SECONDS = 0.45;
const PLAYER_SCRAMBLE_DOWN_SECONDS = 0.4;

/** How close (trunk edge to feet) counts as "near enough to climb". */
const INTERACT_MARGIN = 2.4;

/**
 * How far outside the trunk the climber actually perches.
 *
 * Exported because it decides *where* on the canopy the head and the waving
 * hand come out, which is what `check:climb-wave` has to sample.
 */
export const CLIMB_EDGE_GAP = 0.35;

/**
 * How much of a child's height the seat came down once she had a body.
 *
 * **Jim, 6 August: "make them lower by about 30% of their height."** Said
 * immediately after the whole body started being drawn, which is what makes
 * "their height" a *child's* height rather than a tree's: with her body clear
 * of the canopy she read as floating above the tree instead of sitting in it,
 * and a third of a child is the amount of her he wanted back in the leaves.
 *
 * Taken from {@link KID_HEIGHT} rather than written as the 0.636 m it currently
 * comes to, so resizing the character carries the seat with it.
 *
 * The alternative reading — 30% of the *tree* — was ruled out by measuring
 * rather than by taste. The 43 climbable trees stand 4.69–6.79 m above their
 * own ground, mean 5.79, so it would have meant dropping her **1.74 m**: a lift
 * of −0.54 m, putting her head half a metre *under* the canopy top and burying
 * the child, the wave and the face he had just asked to see. The two readings
 * differ by 1.1 m and only one of them leaves anything on screen.
 *
 * The effect of the chosen one, against `canopyTopY`: her head goes +1.20 →
 * **+0.56 m** and her feet −0.16 → **−0.80 m**, so where she used to sit with
 * her whole body clear of the leaves she now has about 0.8 m of herself down
 * in them. That is the "sitting in it rather than floating above it" he wanted.
 */
const CLIMB_SEAT_DROP = 0.3 * KID_HEIGHT;

/**
 * How much higher she sits than the canopy top, in metres.
 *
 * **Jim's number, 5 August: "about 1 m higher and ship it."** Raised to 1.2 m
 * on 6 August after he tried it (*"another 20cm higher"*), then brought back
 * down by {@link CLIMB_SEAT_DROP} the same day once she had a body to see.
 *
 * The 1.2 is kept as the term it was rather than folded into a single literal,
 * because the drop is a correction *to* it and the history is the reason both
 * numbers exist: the lift is the fix for a specific measured failure. Her
 * waving hand tops out 0.303 m below her head, which put it essentially level
 * with `canopyTopY`, so from the far bearings the bulk of the canopy sat in
 * front of it — QA found the arm contributed **zero pixels to the whole
 * screen** at 225°, 270° and 315°, on every tree.
 *
 * **So this constant is the one place the PR's two asks pull against each
 * other**, and lowering her was a real risk to the wave that opened it.
 *
 * Measured after the drop rather than assumed. `check:climb-wave` reports the
 * hand **100% un-occluded on all 43 climbable trees**, and 18 px at play scale
 * — unchanged from the 1.2 m seat. The wave survives because it never needed
 * the whole lift: her hand tops out 0.303 m below her head, so anything above
 * about **0.31 m** keeps the hand clear of `canopyTopY`, and 0.564 still has
 * 0.25 m of room. Below that the geometry puts the hand back among the leaves,
 * and `check:climb-wave` is the arbiter — the 0.31 is where it *starts* being
 * at risk, not a number that check reads.
 *
 * What the drop did cost is how much of her body you can see, which is the
 * point of it: 60 px → 20 px at the worst approach. See `REQUIRED_BODY_PIXELS`.
 *
 * **This is the player's lift and nobody else's.** It reaches `climbPose` as an
 * argument from her three call sites; see that function's `lift` parameter for
 * why putting it back inside would be a regression, and `check:crowd`'s
 * NPC-perch assertion (issue #224) for what now catches it if anyone does.
 */
export const CLIMB_PEEK_LIFT = 1.2 - CLIMB_SEAT_DROP;

// ------------------------------------------------------------------- waving
//
// "After climbing a tree the player waves toward the camera every few seconds"
// (issue #120, REQUIREMENTS-2026-07-28.md §11).
//
// One wave every {@link WAVE_CYCLE_SECONDS}, held for
// {@link WAVE_DURATION_SECONDS}, so she is waving a bit under half the time she
// is up there. Faster reads as a twitch; much slower and she seems to have
// forgotten she climbed anything.

/** How long from reaching the top to the first wave. Deliberately short. */
const WAVE_FIRST_DELAY = 0.85;
/** Wave, then settle, then wave again. */
const WAVE_CYCLE_SECONDS = 4.4;
const WAVE_DURATION_SECONDS = 1.7;
/** Half-life of the eased 0..1 blend, so the arm swings up rather than snaps. */
const WAVE_EASE_HALF_LIFE = 0.09;

/**
 * A small pop as she hoists herself up to wave, in metres. **Decorative.**
 *
 * This used to claim the wave was invisible without it, and that was true when
 * written: she peeked with her head at `canopyTopY`, and since her arm cannot
 * reach above her own head — shoulder 0.72 on a body whose head sits at 1.36
 * (`kid.ts`), hand topping out 0.303 m below it — a raised arm alone stayed
 * buried in the leaves.
 *
 * {@link CLIMB_PEEK_LIFT} does that job now, and does it far better. Set this
 * to 0 and `check:climb-wave` passes with **identical** numbers (18 px of
 * hand, 7.0 px of rock): it no longer moves anything the check gates on.
 *
 * It survives only as a little vertical pop at the start of each wave, which
 * QA liked the look of. Keep or delete on taste — but do not restore the claim
 * that it is load-bearing, and do not add a *new* number here expecting it to
 * buy visibility. The camera follows `player.position` and damps toward it, so
 * it eats vertical translation; that is why the wave's readable motion is a
 * rotation ({@link CLIMB_WAVE_LEAN}) and its clearance is a static perch
 * height, neither of which the camera can cancel.
 */
export const WAVE_RISE = 0.3;

/** Above this much wave, she has turned to the camera to do it. */
const WAVE_TURN_THRESHOLD = 0.15;
/** Radians per second she swings round to the camera and back. */
const PEEK_TURN_SPEED = 2.6;

/**
 * The yaw that points her at the camera.
 *
 * `facingAngle`'s forward is `(sin, cos)` (`Player`), and `cameraOffset` puts
 * the camera at `(sin yaw, cos yaw)` from its target (`core/cameraRig.ts`), so
 * facing the camera is the camera's own yaw. This is a *scripted* turn, not a
 * control — the CONTROL RULE bans the stick rotating her, and nothing here
 * reads the stick.
 */
const CAMERA_FACING = CAMERA_YAW_DEGREES * DEG;

/**
 * **The yaw that turns a waving climber, standing at `(x, y, z)`, to the camera.**
 *
 * The one owner of that answer: `TreeClimbing` turns her with it and
 * `check:climb-wave` poses its kid with it, so the check measures the facing the
 * game draws rather than a copy of it.
 *
 * **In her own frame, which is the camera's frame too.** `IsoCamera` rotates its
 * flat offset by the local up at its focus (`eyeForFocus`), and `faceOnGround`
 * leans her by the local up at her feet — the same rotation, a few centimetres
 * apart. So the camera sits at local yaw {@link CAMERA_FACING} from her,
 * exactly as it did on a flat park, and no conversion is wanted.
 *
 * This was briefly `yawForBearing(x, y, z, CAMERA_FACING)`, which turns her to
 * the *flat-frame* bearing — right only for an upright camera the game never
 * renders, which is what `check:climb-wave` used to look down. Measured by that
 * check's aim clause once it posed a real child on every real tree under the
 * camera `eyeForFocus` builds (scale 1, canonical seed, 41 trees x 4 approaches):
 *
 * ```
 *                        gaze at rock crossing   worst rock swing
 *   CAMERA_FACING              0.00°                 7.52°  (the rock's own design value)
 *   yawForBearing              1.43° (tree 14)       9.03°
 * ```
 *
 * Hand visibility and body pixels are identical between the two, so the aim is
 * the only thing that tells them apart, and it says this one. It takes no
 * position because in her own frame the answer does not depend on one.
 */
export function waveFacingYaw(): number {
  return CAMERA_FACING;
}

export interface ClimbPose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly facing: number;
}

/**
 * The one piece of maths both the player and every NPC climb through.
 *
 * `startX/startZ` is wherever the climber was standing when the climb began —
 * the scramble visibly closes the gap between that and the tree, rather than
 * assuming anyone arrived exactly on the trunk. The climbing spot itself is
 * not the trunk's centre but a point just outside it, in the direction the
 * climber approached from (`edgeX/edgeZ` below) — `BackpackPeek` uses the
 * same trick for the same reason: dead centre reads as floating, leaning out
 * to one side reads as *climbing*, and it conveniently also means "climb back
 * down" never has to divide by a distance of zero.
 *
 * `peekFacing` is only used for the `peek` phase (the caller works out
 * whatever "look around" means for a player or an NPC); `up`/`down` always
 * face the trunk, because a body sliding up or down a tree looking anywhere
 * else would look broken.
 *
 * **Exported so `scripts/check-climb-wave.mts` can pose its kid through this
 * rather than beside it.** It had its own copy of the perch — trunk radius plus
 * `CLIMB_EDGE_GAP`, at `canopyTopY - headHeight + CLIMB_PEEK_LIFT` — which was
 * right while both were flat and stopped being right the moment this one leant
 * onto the sphere. A check that re-implements a pose is a check that can pass a
 * pose the game never renders.
 */
export function climbPose(
  tree: ClimbableTreeSeed,
  startX: number,
  startZ: number,
  headOffsetY: number,
  phase: ClimbPhase,
  progress: number,
  peekFacing: number,
  /**
   * How far above the canopy top this climber perches — **the player's own
   * lift, and hers alone**. Defaults to 0, so NPCs are unaffected.
   *
   * A parameter rather than a constant read inside here, because this function
   * is shared: `updateNpcClimbs` calls it too. Adding the lift inside it raised
   * every NPC climber by the same metre, and they get none of what the metre
   * buys — their body-hide leaves no arm drawn and they have no wave — so it
   * was pure elevation: a head floating above the canopy with nothing under it.
   * Jim ruled on *her* height, and dismissed the floating worry because she has
   * a wave to justify it. That reasoning does not carry to a character with no
   * wave at all.
   */
  lift = 0,
): ClimbPose {
  const approachAngle = Math.atan2(startX - tree.x, startZ - tree.z);
  const edgeDistance = tree.trunkRadius + CLIMB_EDGE_GAP;
  const edgeX = tree.x + Math.sin(approachAngle) * edgeDistance;
  const edgeZ = tree.z + Math.cos(approachAngle) * edgeDistance;
  // **Her perch is a height above the tree's own ground, carried to her column.**
  // `canopyTopY` is a flat-frame `y`, a height above the ground under the tree's
  // foot, and `onSphere` reads whatever it is given as a height above the ground
  // under *her* — the trunk's edge, most of a metre away. On a flat park those
  // two grounds were one number; on a leaning one they differ by the slope
  // across that metre, so she sat that much deeper in the leaves on the uphill
  // side of every tree and that much higher on the downhill side. Measured
  // (scale 1, canonical seed): tree 27 at r=94.9, ground 0.35 m higher at the
  // 270° edge than at the foot, and the main canopy blob stood **0.37 m higher
  // relative to her** than the flat description says; at 90° it stood 0.37 m
  // lower. `check:climb-wave`'s body clause read 0 px of her below the neck
  // across 180–345°. The correction is that difference, added back.
  // …but for the hill between the two, which the tree does not follow: it stands on the ground at its foot alone.
  const uphill = groundRadiusAt(edgeX, edgeZ) - groundRadiusAt(tree.x, tree.z);
  const edgeGroundLift = terrainHeight(edgeX, edgeZ) - terrainHeight(tree.x, tree.z) - uphill;
  const topY = tree.canopyTopY - headOffsetY + lift + edgeGroundLift;

  if (phase === 'peek') return onSphere(edgeX, topY, edgeZ, peekFacing);

  const t = clamp01(progress);
  const eased = smoothstep(0, 1, t);
  // A little wiggle on the way up and down — fades out as the scramble
  // completes so it never disturbs the held peek.
  const wiggle = Math.sin(t * Math.PI * 6) * 0.14 * (1 - t);
  const climbingUp = phase === 'up';
  const groundY = terrainHeight(startX, startZ);

  return onSphere(
    lerp(climbingUp ? startX : edgeX, climbingUp ? edgeX : startX, eased) + wiggle,
    lerp(climbingUp ? groundY : topY, climbingUp ? topY : groundY, eased),
    lerp(climbingUp ? startZ : edgeZ, climbingUp ? edgeZ : startZ, eased) + wiggle * 0.6,
    approachAngle + Math.PI,
  );
}

const _climbFlat = { x: 0, y: 0, z: 0 };
const _climbPosition = /* @__PURE__ */ new Vector3();
const _climbSpin = /* @__PURE__ */ new Quaternion();

/**
 * **Lean a climbing pose onto the sphere.**
 *
 * Everything above this line is authored the way the whole park is authored —
 * an `(x, z)` and a height above the ground there — and that description is
 * still exactly what is meant. What has changed is that "above" leans, and a
 * tree's canopy leans with it: `Scenery` maps every canopy blob through
 * `placeOnSphere`, so at the park's edge the leaves a child is climbing into
 * sit metres further out than the column their trunk stands in.
 *
 * Left flat, she was placed in that column and the canopy was not, so she
 * perched in clear air beside her own tree. Measured on the canonical seed, the
 * gap between a `ClimbableTreeSeed`'s foot and its drawn canopy centre runs
 * from **1.67 m at a radius of 80 m to 2.94 m at 176 m** — and
 * `check:climb-wave`, which asks whether the leaves get in the way of her wave,
 * was reporting **100.0% visible with no blocker at all on every one of 46
 * trees**, because there was no longer any foliage anywhere near her.
 *
 * The same map `Scenery` used, so the two cannot disagree about where a tree
 * is. The facing is untouched: a yaw is a turn about her own up, and
 * `Player`/`Character` already stand her on the ground they are on.
 */
function onSphere(x: number, y: number, z: number, facing: number): ClimbPose {
  _climbFlat.x = x;
  _climbFlat.y = y;
  _climbFlat.z = z;
  placeOnSphere(_climbFlat, 0, _climbPosition, _climbSpin);
  return { x: _climbPosition.x, y: _climbPosition.y, z: _climbPosition.z, facing };
}

function descendPrompt(): string {
  return isTouchDevice() ? 'Tap anywhere — Climb down' : 'Press E or hop — Climb down';
}
