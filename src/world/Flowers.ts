import { edgeRadiusAt, PARK_BOUNDARY } from './boundary';
import {
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
  type BufferGeometry,
} from 'three';
import { LUMP, sphere } from '../core/detail';
import { refreshInstanceBounds } from '../core/tiledInstances';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE } from '../core/palette';
import { Rng, TAU, clamp01, lerp, smoothstep } from '../core/mathUtils';
import { toonMaterial } from '../art/style/materials';
import { createFlowerPickEffect, type FlowerPickEffect } from '../art/effects/flowerSparkle';
import { placeOnSphere, terrainHeight } from './terrain';
import { isOnPath } from './pathGraph';
import { PATH_KERB_OVERHANG } from '../core/constants';
import { clearOfCruiser, clearOfRailway } from './Scenery';
import type { Physics } from '../physics/Physics';
import {
  LARGE_HEAD_SCALE,
  LARGE_STEM_SCALE,
  TALLEST_FLOWER,
  WIDEST_FLOWER,
  flowerReach,
} from './flowerDimensions';
import { ANCHORS } from './anchors';
import { noteAnswer, readAnswer } from './prebuilt/answers';
import { pressZone, type InteractZone } from './interact';
import { highlightInstance } from './highlight';
import { STALL_PICK_RADIUS, STALL_PLACEMENTS } from '../minigames/stallPlacement';
import { TAP_FINGER_METRES } from './tapSpacing';
import { lawnWind } from './lawnWind';
import { windAt, windBlows, type Wind } from './wind';
import type { FrameContext, GameSystem } from '../core/types';
import { FLOWER_COLOURS, FLOWER_HEX } from '../state';
import type { Actor, ParkPlayers } from './players';

/**
 * Living, pickable flowers.
 *
 * This replaces the old static flower scatter in `Scenery.ts` (decorative,
 * planted once and never touched again) with a small population that keeps
 * itself alive: every flower grows continuously from a seedling to a full
 * bloom, a bloom can be picked (it joins the inventory and can be worn in the
 * player's hair — see `entities/WornFlower.ts`), and picking one starts a
 * fresh seedling elsewhere after a short pause. The meadow never runs empty
 * and never grows past its cap.
 *
 * Three decisions carry the whole system, the same three the rest of the
 * park's foliage runs on (see ART_DIRECTION.md §7 "Instancing"):
 *
 *  - **One InstancedMesh per part** (stem, head), sized to the population cap
 *    and never resized. A "picked" flower is not removed from the buffer —
 *    it is scaled to nothing until it respawns, which is why the mesh count
 *    never has to change.
 *  - **No per-flower objects.** Every flower is a row across a handful of
 *    typed arrays (struct-of-arrays), not a `Group` or a `Mesh` — four hundred
 *    of those would be four hundred scene-graph nodes for something that only
 *    ever needs a position, a colour and a couple of numbers.
 *  - **Growth is read off one continuous number per flower** (`growth`,
 *    0 → 1 over `GROWTH_SECONDS`), and only flowers that are still changing
 *    — growing, or mid-wiggle — touch the instance buffers each frame. A
 *    fully bloomed, settled flower costs nothing until it is picked.
 *
 * ### Two sizes, and only one of them is pickable
 *
 * The meadow started out with every one of its four hundred flowers offering a
 * "Pick!" chip, which meant the chip was on screen almost permanently and had
 * stopped meaning anything — the family's report was that it "appears far too
 * often". So the population is split, deterministically per index:
 *
 *  - **90 % SMALL** — the original model, and now *pure decoration*. It
 *    registers no interact zone at all, so you walk straight through it and it
 *    can never be highlighted, selected or picked.
 *  - **10 % LARGE** — a proper stem with a five-petal bloom on top
 *    ({@link petalRingGeometry}), roughly 2–2.5× the presence of a small one.
 *    These are the flowers you can pick, and being both rarer and much easier
 *    to see is what makes finding one feel like finding something.
 *
 * See {@link SIZE_SEED} for why the split gets its own random stream.
 */

/** How many flowers are alive at once — the population cap. Roughly the old
 *  static scatter's count (430), rounded down for the extra per-frame cost
 *  of a living system. */
export const FLOWER_POPULATION = 400;

/**
 * Real seconds for one flower to grow from a just-planted seedling to a full
 * bloom. Long enough that growth is a background thing you notice over a
 * session, short enough that watching one for a minute or two visibly
 * changes it — Eleri's brief was "slowly but noticeably".
 *
 * For a time-lapse check in the browser, drop this to single digits, watch a
 * few flowers bloom, then put it back before committing — see PROGRESS-FLOWERS.md.
 */
const GROWTH_SECONDS = 165;

/** How many places are tried for one flower. */
const TRIES = 40;
/** The letter for a flower that stood at its first try, and for one that is well where it is. */
const FIRST_TRY = 48;
const STAYS = '.';

/**
 * **The meadow as the park is built, saved with it** (`prebuilt/answers.ts`): a
 * letter for each flower sown, which of its tries it stood at, and one for
 * each looked at again once the park is finished. The dice are thrown as they
 * always were; what is not done again is asking, of each place they fell,
 * whether it is taken.
 */
interface Sowing {
  readonly saved: string | null;
  /** How far into {@link saved} it has got, and what it says itself. */
  read: number;
  said: string;
}

/** Real seconds a picked flower's slot waits before a new seedling appears. */
const RESPAWN_DELAY_MIN = 5;
const RESPAWN_DELAY_MAX = 16;

/** How close (metres, planar) the player must be to pick or prod a flower. */
const PICK_RADIUS = 1.3;

/** How long the "not yet!" bud wiggle lasts, in seconds. */
const WIGGLE_SECONDS = 0.4;

/** Scatter radius, matching the old decorative flowers' footprint. */
/** How far inside the park's edge flowers stop. Was `55` against a 60 m wall. */
const FLOWER_MARGIN = 5;

/**
 * Share of the meadow that grows up into a large, pickable flower. The other
 * nine in ten stay small and are decoration only.
 *
 * Ten per cent of four hundred is forty pickable flowers across a 55 m radius —
 * sparse enough that a "Pick!" chip is an event rather than the default state
 * of the screen, dense enough that a child crossing the park will still walk
 * past several.
 */
const LARGE_SHARE = 0.1;

/**
 * The size split's **own** random stream, seeded separately from
 * {@link Flowers.rng}.
 *
 * Two reasons, and both matter. It has to be deterministic per flower index —
 * a slot that is large must be large in every session, on every device, and
 * must stay large when it respawns, or the park would reshuffle itself under a
 * returning player. And drawing from a separate stream means the main `rng`'s
 * sequence is untouched, so every flower's position, colour and growth stagger
 * are exactly what they were before the split existed.
 */
const SIZE_SEED = 0x1a3e07;

/**
 * The meadow's own dimensions live in `./flowerDimensions`, which imports
 * nothing — so `test/procgen` and the check scripts can ask how wide a
 * flower is without dragging this module (and `Scenery`, and the park) in
 * behind it. See that file's header for the bug that put them there.
 *
 * They exist for one reason beyond the modelling: to ask {@link
 * clearOfCruiser} whether the Sky Cruiser's car passes low over a spot before
 * a flower is planted there, and now {@link clearOfRailway} and the physics
 * world the same question. Every other scattered thing in the park already
 * asked them — trees, bushes, hiding walls, lamp posts — and the meadow was
 * the one population that never did. Measured on seed 11: the car flies
 * through `living-flower-heads` at 4.0 m along its loop, world
 * (-57.51, 0.70, -20.16), the ride's own station approach where the profile
 * is barely off the grass.
 */
/** How much wider a large flower's stalk is. A tall stem on a hair needs it. */
const LARGE_STALK_WIDTH = 2.1;

/**
 * The bloom's centre, on large flowers only.
 *
 * Warm amber, deliberately the one colour that is not in {@link FLOWER_HEX}:
 * every flower colour in this park is a pastel, so a single warm centre reads
 * cleanly against all six petals rather than needing a per-colour table.
 */
const BLOOM_CENTRE = 0xf2a83c;

/** Fraction of the petal ring's radius the centre disc takes up. */
const CENTRE_RATIO = 0.44;

/** A flower leans this much, radians, for each metre a second of wind, and trembles by that share of it. */
const BLOWN = 0.035;
const TREMBLES = 0.35;
/** Those nearer her than this sway, metres: further off nobody sees a few centimetres. */
const SWAYS_WITHIN = 22;
const _wind: Wind = { x: 0, z: 0 };

const STAGE_GROWING = 0;
const STAGE_BLOOMED = 1;
const STAGE_PICKED = 2;

export class Flowers implements GameSystem {
  readonly name = 'flowers';
  readonly group = new Group();

  private readonly count = FLOWER_POPULATION;
  private readonly rng = new Rng(0xf7010e);

  /**
   * Pick areas no flower may grow inside — the booths' from birth, the train
   * platforms' once the route is solved. See {@link insideAnyTapKeepOut}.
   */
  private readonly tapKeepOuts: { x: number; z: number; pickRadius: number }[] = Object.values(
    STALL_PLACEMENTS,
  ).map((placement) => ({
    x: placement.position[0],
    z: placement.position[1],
    pickRadius: STALL_PICK_RADIUS,
  }));

  private readonly posX = new Float32Array(this.count);
  private readonly posZ = new Float32Array(this.count);
  private readonly groundY = new Float32Array(this.count);
  private readonly rotY = new Float32Array(this.count);
  private readonly colourIndex = new Uint8Array(this.count);
  private readonly widthTarget = new Float32Array(this.count);
  private readonly stemHeightTarget = new Float32Array(this.count);
  private readonly growth = new Float32Array(this.count);
  private readonly stage = new Uint8Array(this.count);
  private readonly respawnTimer = new Float32Array(this.count);
  private readonly wiggle = new Float32Array(this.count);

  /**
   * 1 for a large (pickable) flower, 0 for a small decorative one. Decided
   * once, in the constructor, and never written again — see {@link SIZE_SEED}.
   */
  private readonly large = new Uint8Array(this.count);
  /**
   * Row in the {@link petals} buffer for flower `i`, or −1 for a small flower.
   *
   * The petal ring is the one part only a tenth of the meadow ever uses, so its
   * mesh is sized to the large flowers alone rather than to the population:
   * three hundred and sixty permanently zero-scaled instances of a five-lobed
   * geometry is real vertex work every frame in exchange for nothing at all.
   */
  private readonly petalSlot = new Int16Array(this.count);
  private readonly largeCount: number;

  private readonly stems: InstancedMesh;
  private readonly heads: InstancedMesh;
  private readonly petals: InstancedMesh;
  private readonly pickEffect: FlowerPickEffect;

  /**
   * Who may do the bending and the smelling: every child in the park
   * ({@link attachPlayers}). Null until `World.attachPlayer` hands the list
   * over, and treated as optional throughout: the meadow works perfectly well
   * without a character in it, and a missing flourish must never be able to
   * stop a flower being picked.
   */
  private players: ParkPlayers | null = null;

  // Scratch objects, reused every frame — nothing here allocates in the loop.
  private readonly scratchMatrix = new Matrix4();
  private readonly scratchQuaternion = new Quaternion();
  private readonly scratchPosition = new Vector3();
  private readonly scratchScale = new Vector3();
  /**
   * The flat, authored position of the part being written — an (x, z) and a
   * height above the ground there. {@link placeOnSphere} turns it into the
   * leaning one; it is a separate vector from `scratchPosition` because that
   * is the output and this is the input.
   */
  private readonly scratchFlat = new Vector3();
  private readonly scratchColour = new Color();
  private readonly scratchFoot = new Vector3();
  private readonly scratchLean = new Matrix4();
  private readonly scratchLeanAxis = new Vector3();
  private swayed = false;

  /**
   * **The physics world as it stands when the meadow is sown** — the one
   * owner of "is this ground already taken" (`Physics.groundClear`), asked
   * instead of the meadow keeping its own list of what to avoid.
   *
   * This is #502's answer for bushes, adopted here for the same reason and
   * with the same honesty about its reach: `World` builds `Garden` and
   * `Scenery` before the meadow and everything else after it, so at this
   * instant the world holds the boundary masonry, the stone and wooden wall
   * runs, and the tree trunks — and not the stalls, the entrance or the
   * train. It is not a query that catches everything; it is a query that
   * cannot go blind, and it grows for free the day the build order changes.
   * The three things built later that a flower must still avoid are asked of
   * their own owners in {@link pickSpawnPoint}, exactly as they always were.
   */
  private readonly physics: Physics;
  /** Until the park is finished; a flower that comes up later asks for itself. */
  private sowing: Sowing | null;

  constructor(physics: Physics) {
    this.physics = physics;
    this.sowing = { saved: readAnswer<string>('flowers', (answer) => answer.length >= 2 * this.count) ?? null, read: 0, said: '' };
    this.group.name = 'flowers';

    // Which slots are large is settled before anything is planted, because the
    // size class decides how big a flower's targets are and which mesh rows it
    // owns. Its own stream, drawn strictly in index order — see SIZE_SEED.
    const sizeRng = new Rng(SIZE_SEED);
    let largeCount = 0;
    for (let i = 0; i < this.count; i += 1) {
      const isLarge = sizeRng.chance(LARGE_SHARE);
      this.large[i] = isLarge ? 1 : 0;
      this.petalSlot[i] = isLarge ? largeCount : -1;
      if (isLarge) largeCount += 1;
    }
    this.largeCount = largeCount;

    const stemGeometry = new CylinderGeometry(0.02, 0.028, 1, 4, 1, true);
    const headGeometry = sphere(1, LUMP);

    this.stems = new InstancedMesh(stemGeometry, toonMaterial(0xffffff), this.count);
    this.stems.name = 'living-flower-stems';
    this.stems.castShadow = false;
    this.stems.receiveShadow = false;

    this.heads = new InstancedMesh(headGeometry, toonMaterial(0xffffff), this.count);
    this.heads.name = 'living-flower-heads';
    this.heads.castShadow = false;
    this.heads.receiveShadow = false;

    // `Math.max(1, …)` only so a hypothetical share of zero cannot ask three.js
    // for a zero-length instance buffer.
    this.petals = new InstancedMesh(
      petalRingGeometry(),
      toonMaterial(0xffffff),
      Math.max(1, this.largeCount),
    );
    this.petals.name = 'living-flower-petals';
    this.petals.castShadow = false;
    this.petals.receiveShadow = false;

    this.group.add(this.stems, this.heads, this.petals);

    this.pickEffect = createFlowerPickEffect();
    this.group.add(this.pickEffect.root);

    // Every petal row starts at zero scale. `writeMatrix` fills in the real
    // ones a few lines below, so this only actually matters for the padding
    // row a share of zero would leave — but an unwritten InstancedMesh row is
    // an identity matrix, i.e. a metre-wide white bloom sitting on the plaza,
    // and that is not a bug worth ever risking for four lines.
    this.scratchQuaternion.identity();
    this.scratchScale.set(0, 0, 0);
    this.scratchPosition.set(0, 0, 0);
    this.scratchMatrix.compose(this.scratchPosition, this.scratchQuaternion, this.scratchScale);
    for (let row = 0; row < this.petals.count; row += 1) {
      this.petals.setMatrixAt(row, this.scratchMatrix);
    }

    for (let i = 0; i < this.count; i += 1) {
      this.spawnAt(i, true);
      this.writeMatrix(i);
    }
    this.flushMatrices();
    if (this.stems.instanceColor) this.stems.instanceColor.needsUpdate = true;
    if (this.heads.instanceColor) this.heads.instanceColor.needsUpdate = true;
    if (this.petals.instanceColor) this.petals.instanceColor.needsUpdate = true;
  }

  update({ dt, playerPosition, players }: FrameContext): void {
    let matrixDirty = false;
    let swaying = false;
    // One frame more after the wind has dropped, for them to stand up.
    const sways = dt > 0 && (windBlows.now > 0 || this.swayed);
    this.swayed = windBlows.now > 0;

    for (let i = 0; i < this.count; i += 1) {
      let changed = false;

      if (this.stage[i] === STAGE_PICKED) {
        const timer = (this.respawnTimer[i] ?? 0) - dt;
        this.respawnTimer[i] = timer;
        if (timer <= 0) {
          this.spawnAt(i, false);
          changed = true;
        }
      }

      if (this.stage[i] === STAGE_GROWING) {
        const next = (this.growth[i] ?? 0) + dt / GROWTH_SECONDS;
        const clamped = next >= 1 ? 1 : next;
        this.growth[i] = clamped;
        changed = true;
        if (clamped >= 1) {
          this.stage[i] = STAGE_BLOOMED;
          this.paintColour(i, true);
        }
      }

      if ((this.wiggle[i] ?? 0) > 0) {
        const next = (this.wiggle[i] ?? 0) - dt / WIGGLE_SECONDS;
        this.wiggle[i] = next <= 0 ? 0 : next;
        changed = true;
      }

      let near = sways && this.stage[i] !== STAGE_PICKED && Math.hypot((this.posX[i] ?? 0) - playerPosition.x, (this.posZ[i] ?? 0) - playerPosition.z) < SWAYS_WITHIN;
      // Or near any other child: a flower sways for whoever is beside it.
      if (players && sways && !near && this.stage[i] !== STAGE_PICKED) {
        for (let p = 1; p < players.length && !near; p += 1) near = Math.hypot((this.posX[i] ?? 0) - players[p]!.position.x, (this.posZ[i] ?? 0) - players[p]!.position.z) < SWAYS_WITHIN;
      }
      if (changed || near) this.writeMatrix(i);
      matrixDirty ||= changed;
      swaying ||= near;
    }

    if (matrixDirty) {
      this.flushMatrices();
    } else if (swaying) {
      // A few centimetres, which the bounds have to spare.
      for (const mesh of [this.stems, this.heads, this.petals]) mesh.instanceMatrix.needsUpdate = true;
    }

    this.pickEffect.update(dt);

    // No interact handling here any more, and that is the point of issue #122.
    // This used to read the press itself and pick the nearest flower within
    // {@link PICK_RADIUS} — which is how a flower growing beside a platform
    // stole a press from the station's own "Get on" chip. Picking is now
    // reached only through this flower's own zone action below, so a press can
    // only ever pick the flower the child is actually being shown.
  }

  /**
   * One tap target per live **large** flower — hidden (picked, awaiting
   * respawn) ones are left out so a tap cannot land on thin air, and small
   * ones are left out because they are decoration and nothing else.
   *
   * That second filter is the whole of the "Pick! is always on screen" fix.
   * A small flower with no zone is invisible to the interact system end to
   * end: no chip, no rainbow outline, nothing to select, nothing to stand in
   * front of. It is scenery you walk through, which is what it always looked
   * like it was.
   *
   * Built fresh on request rather than cached, same as the stalls: this is
   * only ever read when the player actually taps the world, not once a frame.
   */
  interactZones(): InteractZone[] {
    const zones: InteractZone[] = [];
    for (let i = 0; i < this.count; i += 1) {
      if (this.large[i] !== 1) continue;
      if (this.stage[i] === STAGE_PICKED) continue;
      const petalRow = this.petalSlot[i] ?? -1;
      zones.push(
        pressZone(
          {
            id: `flower:${i}`,
            label: 'flower',
            x: this.posX[i] ?? 0,
            y: this.groundY[i] ?? 0,
            z: this.posZ[i] ?? 0,
            pickRadius: 0.9,
            standX: this.posX[i] ?? 0,
            standZ: this.posZ[i] ?? 0,
            // Tighter than the default three metres, and it has to be: picking
            // is gated on {@link PICK_RADIUS} below, so a "Pick!" chip offered
            // from further off would be a button that does nothing.
            standRadius: PICK_RADIUS,
            // Below everything you can properly *do* something with — the same
            // rank signs sit at, and for the same reason. Flowers are scattered
            // over the whole park by the hundred, and one growing beside a
            // station platform or a shop counter must not be what a child is
            // offered when she walks up to the train or the till. Tapping a
            // flower still selects it outright; this is only about which of two
            // things she is standing between wins by itself.
            selectRank: -1,
            // A flower is picked by whichever child's chip it was: into her own hair and her own things.
            everyone: true,
            // The HIGHLIGHT RULE's interesting case: there is no flower object
            // to point at, only a row of an instance buffer. The highlight
            // system shares one shell across every instance of the mesh and
            // reads the instance's own matrix each frame, so the rainbow grows
            // with the flower and vanishes with it when it is picked.
            //
            // The petal ring, not the head: on a large flower the head is only
            // the little amber centre, and outlining that would put a rainbow
            // in the middle of the bloom instead of around it.
            highlight:
              petalRow >= 0 ? highlightInstance(this.petals, petalRow) : highlightInstance(this.heads, i),
          },
          // This flower, by row, and no other. `Selection` has already checked
          // that she is standing within `standRadius` (= PICK_RADIUS) of it
          // before this runs, so there is no second proximity test to disagree
          // with the chip — see `world/InteractRouter.ts`.
          (by) => this.pickByIndex(i, by),
          'flower',
          'Pick the flower!',
          // This flower, in its own colour, as the Cute-o-dex draws it (`ui/thingIcon.ts`).
          () => ({ kind: 'flower', colour: FLOWER_COLOURS[this.colourIndex[i] ?? 0] ?? 'yellow' }),
        ),
      );
    }
    return zones;
  }

  /** Every flower standing, small ones too, by its feet: what her pets sniff at (`parade/interests.ts`). */
  forEachBloom(visit: (index: number, x: number, y: number, z: number) => void): void {
    for (let i = 0; i < this.count; i += 1) {
      if (this.stage[i] !== STAGE_PICKED) visit(i, this.posX[i] ?? 0, this.groundY[i] ?? 0, this.posZ[i] ?? 0);
    }
  }

  /**
   * Lets the meadow ask whoever picks a flower to bend, pick and smell: the
   * park's list of players (`players/ParkPlayers.ts`), handed over once.
   *
   * `World.attachPlayer`'s pattern, and here for the same reason it is used
   * for the fountain and the crowd: `World` is built before any `Player`
   * exists (see `Game`'s constructor), so this cannot be a constructor argument.
   */
  attachPlayers(players: ParkPlayers): void {
    this.players = players;
  }

  dispose(): void {
    this.stems.geometry.dispose();
    this.heads.geometry.dispose();
    this.petals.geometry.dispose();
    (this.stems.material as { dispose(): void }).dispose();
    (this.heads.material as { dispose(): void }).dispose();
    (this.petals.material as { dispose(): void }).dispose();
    this.pickEffect.dispose();
  }

  // -------------------------------------------------------------- internals

  /**
   * Pick (or prod) flower `index` — the run body of its own chip.
   *
   * The player is where the picked bloom flies to, so a flowerbed with nobody
   * attached simply does nothing; `attachPlayers` is what turns the park on.
   */
  private pickByIndex(index: number, by?: Actor): void {
    // Whose chip it was; player one where nobody was named (a check, calling it bare).
    if (!this.players?.any) return;
    this.tryInteract(index, this.players.or(by));
  }

  /** Bloomed → picked. Growing → a wiggle of resistance. Nothing else reacts. */
  private tryInteract(index: number, by: Actor): void {
    // Belt and braces with `nearestWithin`'s own filter: nothing anywhere in
    // the game may ever pick a small flower, so the guard sits on the one
    // function that does the picking rather than only on the ways in.
    if (this.large[index] !== 1) return;
    if (this.stage[index] === STAGE_BLOOMED) {
      this.pick(index, by);
    } else if (this.stage[index] === STAGE_GROWING) {
      this.wiggle[index] = 1;
    }
  }

  private pick(index: number, by: Actor): void {
    const colour = FLOWER_COLOURS[this.colourIndex[index] ?? 0] ?? 'yellow';
    const x = this.posX[index] ?? 0;
    const z = this.posZ[index] ?? 0;
    // At the bloom, not at the roots. It never mattered when every flower was
    // a blob two handspans off the ground; a large one holds its head most of
    // a metre up, and a sparkle bursting from the soil under it reads as
    // coming from the wrong thing.
    const y = (this.groundY[index] ?? 0) + (this.stemHeightTarget[index] ?? 0.2);
    const hex = FLOWER_HEX[colour];

    // The flower is hers *first*, and worn a moment later — the flourish that
    // follows is decoration and nothing waits on it. That is what makes
    // walking off mid-bend cost nothing: there is no half-picked flower to
    // finish picking, only a pose that stops being applied.
    by.store.collectFlower(colour);

    // Bend, pick, smell (family design feedback). Never blocks: she can walk
    // out of it on the next frame — see `Player.pickFlower`.
    by.player.pickFlower();

    // The flight target is read live every frame of the flourish, so it keeps
    // heading for the player even if they walk off immediately after picking.
    // Her body as it is then: a stand-in's place may be taken by the child herself.
    this.pickEffect.burst(x, y, z, hex, () => by.player.position);

    this.stage[index] = STAGE_PICKED;
    this.respawnTimer[index] = this.rng.range(RESPAWN_DELAY_MIN, RESPAWN_DELAY_MAX);
    this.wiggle[index] = 0;
    this.writeMatrix(index); // scales it to nothing until it respawns
    this.flushMatrices();
  }

  /**
   * Plants (or replants) slot `index` somewhere new: a fresh seedling, a
   * random colour, a random target size, always clear of paths and anchor
   * plots — the same placement rules the old decorative scatter used.
   *
   * The slot's **size class is not touched here**. A large flower's slot stays
   * large forever: it is what the interact zone that has already been handed
   * out was built from, and a slot that could change class on respawn would
   * make a returning player's park quietly different from the one she left.
   */
  private spawnAt(index: number, initial: boolean): void {
    const point = this.pickSpawnPoint(index, initial);
    this.posX[index] = point.x;
    this.posZ[index] = point.z;
    this.groundY[index] = terrainHeight(point.x, point.z);
    this.rotY[index] = this.rng.range(0, TAU);
    this.colourIndex[index] = this.rng.int(0, FLOWER_COLOURS.length - 1);
    // Drawn at the small flower's scale and then multiplied up, rather than
    // from a second pair of ranges: two flowers of the same size class stay in
    // the same proportion to each other whichever class it is, and the main
    // rng consumes exactly the same two numbers per flower it always has.
    const big = this.large[index] === 1;
    this.widthTarget[index] = this.rng.range(0.17, 0.27) * (big ? LARGE_HEAD_SCALE : 1);
    this.stemHeightTarget[index] = this.rng.range(0.18, 0.32) * (big ? LARGE_STEM_SCALE : 1);
    this.wiggle[index] = 0;
    this.respawnTimer[index] = 0;

    // At boot, stagger growth so the meadow starts full of variety rather than
    // every flower being a seedling on the same clock. A respawn always starts
    // fresh — that is the whole point of "a new seedling sprouts elsewhere".
    const seedGrowth = initial
      ? this.rng.chance(0.6)
        ? this.rng.range(0.82, 1.05)
        : this.rng.range(0, 0.82)
      : 0;
    this.growth[index] = clamp01(seedGrowth);
    this.stage[index] = this.growth[index] >= 1 ? STAGE_BLOOMED : STAGE_GROWING;
    this.paintColour(index, this.stage[index] === STAGE_BLOOMED);
  }

  /**
   * Somewhere clear of paths, every reserved anchor plot, every booth's tap
   * area, the Sky Cruiser's low passes and the railway.
   */
  /**
   * **Every reason a flower may not stand somewhere, in one place.**
   *
   * Both {@link pickSpawnPoint} and {@link settleAgainstTheFinishedPark} ask
   * exactly this. They used to ask different questions — sowing refused
   * paving, anchors, tap zones, the cruiser's air, the railway and anything
   * solid, while the settle pass re-asked **only** `isClearCircle`. So a
   * flower that became unacceptable for any of the other five reasons after
   * the park finished building was never replanted, and the one the settle
   * pass exists for is the one it could not see.
   *
   * Found by `check:coplanar` on seed 11 of this branch:
   * `garden|flowers/living-flower-stems|garden/path-kerb`, 0.001 m² of shared
   * plane. Paving is laid *after* the meadow is sown, and this branch gives
   * seed 11 two connectors it did not have, so a flower that was on open lawn
   * when it was sown found a kerb built under it. Nothing was standing off
   * anything; the acceptance test simply had two definitions.
   */
  private acceptableSpot(index: number, x: number, z: number): boolean {
    // **The flower's own reach plus the kerb's**, not a hand-typed 0.5.
    // `distanceToPath` measures from the paved *surface*, whose half-width is
    // what `recordSamples` records — and `buildPaths` draws the kerb a further
    // `PATH_KERB_OVERHANG` (0.425 m) outboard of it. So a flower cleared at
    // 0.5 m stood clear of the surface and could still be planted squarely on
    // the kerb, which is what `check:coplanar` found on seed 11 of this branch:
    // `garden|flowers/living-flower-stems|garden/path-kerb`.
    //
    // Every other gate below already passes `WIDEST_FLOWER` as its clearance
    // radius — `flowerDimensions.ts` says in as many words that it is "the
    // number every caller here passes". This was the one that did not, and it
    // was also the one that had forgotten the kerb is drawn wider than the
    // paving it edges.
    if (isOnPath(x, z, WIDEST_FLOWER + PATH_KERB_OVERHANG)) return false;
    if (this.insideAnyAnchor(x, z, 0.5)) return false;
    if (this.insideAnyTapKeepOut(x, z)) return false;
    // Under the Sky Cruiser's car where it flies low — see
    // {@link TALLEST_FLOWER}. The same gate, and the same grid, every other
    // scattered thing in the park already passes through.
    if (!clearOfCruiser(x, z, WIDEST_FLOWER, TALLEST_FLOWER)) return false;
    // And the train's own ground: the corridor, the platforms and every
    // bridge's deck and ramps, asked of `Scenery`'s `onRailway`, which is
    // the single owner of that question for every other scatter in the park.
    // The meadow never asked it, and a flower duly grew out of the ballast
    // on pool seed 225 — see {@link clearOfRailway}.
    if (!clearOfRailway(x, z, WIDEST_FLOWER)) return false;
    // And anything solid already standing here, as tall as a flower — see
    // {@link collision}. A refusal drops the candidate rather than nudging it:
    // a flower is decoration and has no claim on ground something solid
    // already holds (#502's words, for the bushes this follows).
    if (!this.physics.groundClear(x, z, WIDEST_FLOWER, TALLEST_FLOWER)) return false;
    return this.clearOfOtherFlowers(index, x, z);
  }

  /**
   * Whether slot `index` could stand here at full size without its bloom
   * growing into another flower's. Nothing asked this, so two flowers could
   * share a petal's plane, and any change to the ground moved which two.
   */
  private clearOfOtherFlowers(index: number, x: number, z: number): boolean {
    const reach = flowerReach(this.large[index] === 1);
    for (let other = 0; other < this.count; other += 1) {
      // A slot not sown yet has no height target, and stands nowhere.
      if (other === index || this.stemHeightTarget[other] === 0) continue;
      const apart = Math.hypot(x - (this.posX[other] ?? 0), z - (this.posZ[other] ?? 0));
      if (apart < reach + flowerReach(this.large[other] === 1)) return false;
    }
    return true;
  }

  private pickSpawnPoint(index: number, initial: boolean): { x: number; z: number } {
    const sowing = initial ? this.sowing : null;
    const saved = sowing?.saved ?? null;
    const found = saved === null ? null : saved.charCodeAt(sowing!.read++) - FIRST_TRY;
    for (let attempt = 0; attempt < TRIES; attempt += 1) {
      const angle = this.rng.range(0, TAU);
      // Scaled to the park's reach on this bearing rather than a fixed radius,
      // which on a boundary running 57-110 m would leave the wide side bare.
      const distance =
        Math.sqrt(this.rng.unit()) * (edgeRadiusAt(PARK_BOUNDARY, angle) - FLOWER_MARGIN);
      const x = Math.cos(angle) * distance;
      const z = Math.sin(angle) * distance;
      if (found === null ? !this.acceptableSpot(index, x, z) : attempt !== found) continue;
      if (sowing) sowing.said += String.fromCharCode(FIRST_TRY + attempt);
      return { x, z };
    }
    if (sowing) sowing.said += String.fromCharCode(FIRST_TRY + TRIES);
    // Fell through every attempt (shouldn't happen with this much open lawn) —
    // the plaza edge is always clear of both paths and plots.
    return { x: 0, z: 12 };
  }

  /**
   * Inside some other tap target's pick area (plus the finger margin) — the
   * tap-spacing rule (`world/tapSpacing.ts`): a pickable flower is a "Pick"
   * zone, and one that grows within a finger of a booth's "Play" zone or a
   * platform's "Ride" zone steals taps aimed at it. Found live on 8 Aug 2026:
   * flower 111 sprouted 0.59 m from the water-fight stall's pick edge. The
   * 5 cm on top is float head-room so a respawn can never land exactly on the
   * rule's own boundary.
   *
   * The stalls are known at construction ({@link STALL_PLACEMENTS} is data);
   * anything solved later — the train's platforms — arrives through
   * {@link keepClearOfTapZones}.
   */
  private insideAnyTapKeepOut(x: number, z: number): boolean {
    for (const zone of this.tapKeepOuts) {
      if (Math.hypot(x - zone.x, z - zone.z) < zone.pickRadius + TAP_FINGER_METRES + 0.05) {
        return true;
      }
    }
    return false;
  }

  /**
   * Tells the meadow about tap targets that did not exist when it was planted
   * — the train stations, solved against the finished park after the flowers
   * are in. Any bloom already inside one is replanted elsewhere on the spot.
   */
  keepClearOfTapZones(zones: readonly { x: number; z: number; pickRadius: number }[]): void {
    this.tapKeepOuts.push(...zones);
    for (let i = 0; i < this.count; i += 1) {
      const x = this.posX[i] ?? 0;
      const z = this.posZ[i] ?? 0;
      if (!this.insideAnyTapKeepOut(x, z)) continue;
      this.spawnAt(i, true);
      this.writeMatrix(i);
    }
    this.flushMatrices();
  }

  /**
   * **Replants every flower now standing inside something solid** — called
   * once, after `World` has finished building the park.
   *
   * The meadow is sown early, so {@link collision} can only ever tell it about
   * what already exists at that moment: the boundary masonry, the wall runs
   * and the tree trunks. The lamp posts, the stalls, the rides and the
   * entrance are all built afterwards, and a lamp planted on top of a flower
   * leaves the flower inside its post.
   *
   * That is not hypothetical and it is not rare: it is how this method came to
   * exist. `check:coplanar` found `living-flower-stems` sharing a plane with
   * `lamp-posts/<Mesh:CylinderGeometry>`, having already found it sharing one
   * with the track ballast and then with a stone wall — three symptoms of one
   * cause, which is a scatter answering a question about a park that does not
   * exist yet.
   *
   * So the question is asked again when the answer is finally knowable. This
   * is the same shape as {@link keepClearOfTapZones}, which the train's
   * platforms have always arrived through, and it is deliberately a *replant*
   * rather than a nudge: the flower is drawn a whole new spot through
   * {@link pickSpawnPoint}, which now puts it to a physics world holding the
   * entire park.
   */
  settleAgainstTheFinishedPark(): void {
    const sowing = this.sowing;
    const saved = sowing?.saved ?? null;
    for (let i = 0; i < this.count; i += 1) {
      const x = this.posX[i] ?? 0;
      const z = this.posZ[i] ?? 0;
      // **The same question the sowing asked**, not a subset of it — see
      // {@link acceptableSpot}. Paving in particular is laid after the meadow,
      // and the ground alone (paving is not solid, a child walks on it) could
      // never see a kerb built under a flower.
      if (saved === null ? this.acceptableSpot(i, x, z) : saved[sowing!.read] === STAYS) {
        if (sowing) {
          sowing.said += STAYS;
          sowing.read += 1;
        }
        continue;
      }
      this.spawnAt(i, true);
      this.writeMatrix(i);
    }
    this.flushMatrices();
    if (sowing && saved === null) noteAnswer('flowers', sowing.said);
    this.sowing = null;
  }

  private insideAnyAnchor(x: number, z: number, margin: number): boolean {
    for (const anchor of ANCHORS) {
      const dx = x - anchor.position[0];
      const dz = z - anchor.position[1];
      if (Math.hypot(dx, dz) < anchor.boundingRadius + margin) return true;
    }
    return false;
  }

  /**
   * Uploads the instance matrices just written **and re-measures what three
   * culls each mesh by**. three caches an `InstancedMesh`'s bounding sphere the
   * first time it draws it and never looks again, but these flowers grow, and
   * a picked one comes back somewhere else — so the cached sphere went stale
   * and a bloom outside it could be culled while on screen (`check:cull-audit`
   * found a petal row outside its mesh's bound on the slide's camera).
   * Matrices are only flushed while something is growing, wiggling or
   * respawning, so a settled park pays nothing here.
   */
  private flushMatrices(): void {
    this.stems.instanceMatrix.needsUpdate = true;
    this.heads.instanceMatrix.needsUpdate = true;
    this.petals.instanceMatrix.needsUpdate = true;
    refreshInstanceBounds(this.stems, { margin: 0.2 });
    refreshInstanceBounds(this.heads, { margin: 0.2 });
    refreshInstanceBounds(this.petals, { margin: 0.2 });
  }

  /**
   * Composes both instances' matrices from a flower's current state.
   *
   * Growth drives two things at once, which is what makes it read as a plant
   * opening rather than just getting bigger: the stem rises first
   * (`smoothstep(0, 0.55, t)`), then the head fills out and flattens from a
   * round, closed bud into the same flat bloom shape the old decorative
   * flowers used (`smoothstep(0.55, 1, t)`).
   *
   * A large flower runs the same two curves and adds a third: its petal ring
   * stays folded away inside the bud until {@link PETAL_OPEN_START}, then
   * flares out while the round bud tightens down into the bloom's centre. The
   * flare is deliberately late — a bud you cannot pick yet should not look
   * like an open flower, and finishing the opening at the same moment the
   * centre turns amber means the two changes cover for each other.
   */
  private writeMatrix(index: number): void {
    const t = this.growth[index] ?? 0;
    const picked = this.stage[index] === STAGE_PICKED;
    const petalRow = this.petalSlot[index] ?? -1;
    const x = this.posX[index] ?? 0;
    const z = this.posZ[index] ?? 0;
    const groundY = this.groundY[index] ?? 0;
    const rotY = this.rotY[index] ?? 0;

    if (picked) {
      this.scratchQuaternion.identity();
      this.scratchScale.set(0, 0, 0);
      this.scratchPosition.set(x, groundY, z);
      this.scratchMatrix.compose(this.scratchPosition, this.scratchQuaternion, this.scratchScale);
      this.stems.setMatrixAt(index, this.scratchMatrix);
      this.heads.setMatrixAt(index, this.scratchMatrix);
      if (petalRow >= 0) this.petals.setMatrixAt(petalRow, this.scratchMatrix);
      return;
    }

    this.leanInWind(index, x, groundY, z);
    const stemT = smoothstep(0, 0.55, t);
    const openT = smoothstep(0.55, 1, t);
    const overall = lerp(0.1, 1, smoothstep(0.04, 0.8, t));
    const flatten = lerp(0.92, 0.5, openT);
    const stemHeight = Math.max(0.015, (this.stemHeightTarget[index] ?? 0.2) * Math.max(stemT, 0.08));
    const width = (this.widthTarget[index] ?? 0.2) * overall;
    const stalkWidth = this.large[index] === 1 ? LARGE_STALK_WIDTH : 1;
    // A wiggle jitters the head's yaw and gives it a brief extra flare — the
    // "no, not yet!" of a bud that got prodded before it was ready.
    const wig = this.wiggle[index] ?? 0;
    const wiggleYaw = Math.sin(wig * TAU * 2.5) * wig * 0.6;
    const wiggleFlare = 1 + wig * 0.18;

    // Stem, head and petals all measure their height from the ground at the
    // *same* (x, z), so they lean by the same angle and the flower stays one
    // rigid thing — a head tilted about its own centre would slide off a stem
    // that had leaned away from it.
    this.scratchFlat.set(x, groundY + stemHeight / 2, z);
    placeOnSphere(this.scratchFlat, rotY, this.scratchPosition, this.scratchQuaternion);
    this.scratchScale.set(stalkWidth, stemHeight, stalkWidth);
    this.scratchMatrix.compose(this.scratchPosition, this.scratchQuaternion, this.scratchScale).premultiply(this.scratchLean);
    this.stems.setMatrixAt(index, this.scratchMatrix);

    if (petalRow < 0) {
      // Small: one flattening blob on a short stalk, exactly as it always was.
      this.scratchFlat.set(x, groundY + stemHeight, z);
      placeOnSphere(this.scratchFlat, rotY + wiggleYaw, this.scratchPosition, this.scratchQuaternion);
      this.scratchScale.set(width * wiggleFlare, width * flatten * wiggleFlare, width * wiggleFlare);
      this.scratchMatrix.compose(this.scratchPosition, this.scratchQuaternion, this.scratchScale).premultiply(this.scratchLean);
      this.heads.setMatrixAt(index, this.scratchMatrix);
      return;
    }

    const petalOpen = smoothstep(PETAL_OPEN_START, 1, t);

    const petalRadius = width * petalOpen * wiggleFlare;
    this.scratchFlat.set(x, groundY + stemHeight, z);
    placeOnSphere(this.scratchFlat, rotY + wiggleYaw, this.scratchPosition, this.scratchQuaternion);
    this.scratchScale.set(petalRadius, petalRadius, petalRadius);
    this.scratchMatrix.compose(this.scratchPosition, this.scratchQuaternion, this.scratchScale).premultiply(this.scratchLean);
    this.petals.setMatrixAt(petalRow, this.scratchMatrix);

    // The same head sphere the small flower uses, doing double duty: a fat
    // round bud on its own while the flower grows, and the bloom's centre once
    // the petals are out from around it.
    const centre = width * lerp(1, CENTRE_RATIO, petalOpen) * wiggleFlare;
    // Same flat position and same yaw as the petal ring it sits inside — both
    // are re-derived rather than reusing the ring's, so a later edit to one
    // cannot quietly leave the other behind.
    this.scratchFlat.set(x, groundY + stemHeight, z);
    placeOnSphere(this.scratchFlat, rotY + wiggleYaw, this.scratchPosition, this.scratchQuaternion);
    this.scratchScale.set(centre, centre * flatten, centre);
    this.scratchMatrix.compose(this.scratchPosition, this.scratchQuaternion, this.scratchScale).premultiply(this.scratchLean);
    this.heads.setMatrixAt(index, this.scratchMatrix);
  }

  /** Into `scratchLean`: the whole flower turned about its foot, over the way the wind blows. */
  private leanInWind(index: number, x: number, groundY: number, z: number): void {
    this.scratchLean.identity();
    if (windBlows.now <= 0) return;
    const clock = lawnWind.clock.value;
    windAt(x, z, clock, _wind);
    const by = BLOWN * windBlows.now * (1 + TREMBLES * Math.sin(clock * 2.3 + index * 1.7));
    const lean = Math.hypot(_wind.x, _wind.z) * by;
    if (lean < 1e-5) return;
    this.scratchFlat.set(x, groundY, z);
    placeOnSphere(this.scratchFlat, 0, this.scratchFoot, this.scratchQuaternion);
    this.scratchLeanAxis.set(_wind.z, 0, -_wind.x).normalize().applyQuaternion(this.scratchQuaternion);
    this.scratchLean.makeRotationAxis(this.scratchLeanAxis, lean);
    const { x: fx, y: fy, z: fz } = this.scratchFoot;
    this.scratchFlat.copy(this.scratchFoot).applyMatrix4(this.scratchLean);
    this.scratchLean.setPosition(fx - this.scratchFlat.x, fy - this.scratchFlat.y, fz - this.scratchFlat.z);
  }

  /**
   * Paints flower `index` for its current stage.
   *
   * Small flowers work as they always did: a green bud that becomes its own
   * colour the moment it blooms. On a large one the two halves split up — the
   * petals carry the flower's colour from the moment it is planted (they are
   * folded away inside the bud until the very end of its growth, so there is
   * never a green petal to see) and the head is what changes, from a green bud
   * to the bloom's warm centre.
   */
  private paintColour(index: number, bloomed: boolean): void {
    const colour = FLOWER_COLOURS[this.colourIndex[index] ?? 0] ?? 'yellow';
    const hex = FLOWER_HEX[colour];
    const petalRow = this.petalSlot[index] ?? -1;

    if (petalRow >= 0) {
      this.scratchColour.setHex(hex);
      this.petals.setColorAt(petalRow, this.scratchColour);
      if (this.petals.instanceColor) this.petals.instanceColor.needsUpdate = true;
      this.scratchColour.setHex(bloomed ? BLOOM_CENTRE : PALETTE.leafDeep);
    } else {
      this.scratchColour.setHex(bloomed ? hex : PALETTE.leafDeep);
    }
    this.heads.setColorAt(index, this.scratchColour);
    if (this.heads.instanceColor) this.heads.instanceColor.needsUpdate = true;

    // Stems stay leaf-green throughout — only the head announces the colour.
    this.scratchColour.setHex(PALETTE.leafDeep);
    this.stems.setColorAt(index, this.scratchColour);
    if (this.stems.instanceColor) this.stems.instanceColor.needsUpdate = true;
  }
}

/** Growth fraction at which a large flower's petals start to unfold. */
const PETAL_OPEN_START = 0.72;

/** How far the petal ring is turned from the bud's own facets: a quarter of the gap between petals. */
const PETAL_TURN = TAU / 20;

/**
 * The large flower's bloom: five plump petals in a ring, merged into one
 * geometry so the whole thing is a single instance.
 *
 * Built here rather than in `art/models/` because it exists only to be an
 * instance in this file's buffer — it is never a `Mesh` anybody holds. Toon
 * style throughout (ART_DIRECTION §2): rounded lobes, low segment counts, no
 * detail smaller than the ink line would be.
 *
 * Normalised so the ring's outer edge sits at radius 1, which lets the instance
 * scale be the bloom's radius in metres and read the same way as the small
 * flower's head sphere.
 */
function petalRingGeometry(): BufferGeometry {
  const PETAL_COUNT = 5;
  /** Distance from the stem to a petal's own centre, before normalising. */
  const REACH = 0.66;
  /** Half-length of a petal along the direction it points, before normalising. */
  const PETAL_LENGTH = 0.5;

  const parts: BufferGeometry[] = [];
  for (let i = 0; i < PETAL_COUNT; i += 1) {
    const petal = sphere(1, LUMP);
    petal.scale(PETAL_LENGTH, 0.22, 0.34);
    petal.translate(REACH, 0, 0);
    petal.rotateY((i / PETAL_COUNT) * TAU);
    parts.push(petal);
  }

  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();

  // `mergeGeometries` only returns null for mismatched attributes, which five
  // identical spheres cannot have — the fallback is here so a future edit that
  // mixes in a different primitive fails visibly rather than crashing.
  const geometry = merged ?? sphere(1, LUMP);
  const normalise = 1 / (REACH + PETAL_LENGTH);
  geometry.scale(normalise, normalise, normalise);
  // Turned against the bud, which is the same faceted ball: in line with it, a
  // petal lay flush along the bud's own faces at 87% grown (`check:coplanar`).
  geometry.rotateY(PETAL_TURN);
  geometry.computeVertexNormals();
  return geometry;
}
