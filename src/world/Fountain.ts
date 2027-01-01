import {
  BufferAttribute,
  CylinderGeometry,
  Group,
  Mesh,
  type MeshToonMaterial,
  Quaternion,
  RingGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { PALETTE } from '../core/palette';
import { pinkStoneTexture } from '../core/textures';
import { toonMaterial } from '../art/style/materials';
import { waterMaterial } from '../art/style/water';
import { revolvedSolid } from '../art/style/shapes';
import { createRipikaStatue, type RipikaStatueHandle } from '../art/models/ripikaStatue';
import type { SightlineOccluder } from './FoliageFade';
import {
  createWaterSplashEffects,
  playPlip,
  playPloosh,
  type WaterSplashEffects,
} from '../art/effects/waterSplash';
import { LivePool } from './parkWater/LivePool';
import { waterLookAsked } from './parkWater/ParkWater';
import { roundPool } from './parkWater/waves';
import { standOnSphere, terrainHeight, upAt } from './terrain';
import type { FrameContext, GameSystem } from '../core/types';
import type { Physics } from '../physics/Physics';
import type { Player } from '../entities/Player';
import type { ParkPlayers } from './players';

/**
 * The wishing fountain in the middle of the plaza.
 *
 * Water is not a shader: the surface is a ring mesh whose vertices are nudged
 * every frame by a couple of sine waves. That keeps it compatible with the
 * scene's fog and shadows for free, and it costs about a thousand vertex writes
 * a frame — nothing.
 *
 * Coin-tossing arrives in a later step. When you build it, the rim radius and
 * water height are exposed as {@link rimRadius} and {@link waterLevel}.
 *
 * **The rim is jumpable** (design feedback #12 — "the fountain is jumpable").
 * The fountain is solid as it is drawn: the basin (its wall and the floor
 * under the water) and the rim's stone torus are each their own triangles, so
 * the middle is hollow and she can be in it; the column and the bowl over it
 * are solid too. She jumps the rim to get in and jumps it to get out, from the
 * basin floor as from the grass (`scripts/physics/fountain.mts` walks and
 * jumps her both ways on 24 bearings). The basin is not a trap.
 */
/**
 * Height of the basin's water above the ground the fountain stands on.
 *
 * One owner: the water disc is drawn at this height in the fountain's own
 * frame, {@link Fountain.waterLevel} is the same height in world Y, and
 * {@link Fountain.waterSurfaceY} works out where that surface has got to now
 * the frame leans. They used to be three separate `0.82`s.
 */
export const WATER_HEIGHT = 0.82;

/** The rim's stone crest: a torus of this tube radius… */
const RIM_TUBE = 0.22;
/** …whose centre line stands this high above the fountain's base. */
const RIM_CREST_CENTRE = 1.05;
/**
 * How far the basin is let into the plaza, metres: its crest is 1.27 m over
 * its own foot and her jump tops out at 1.28, so on level ground she would
 * clear it by a hair or not at all.
 */
const SET_IN = 0.04;
/** The basin wall rises to the crest's centre line, inside the torus. */
const BASIN_WALL_TOP = RIM_CREST_CENTRE;
/** The basin floor, under the water. */
export const BASIN_FLOOR_TOP = 0.16;

/** The central column's foot, the widest it gets. */
const COLUMN_FOOT_RADIUS = 0.62;
/** Where the six streams fall, metres out, and how many rings a second they make between them. */
const FALLS_AT = 1.32;
const FALLS = 9;
/** What a jump in and a foot push down of the pool: how wide, and how deep. */
const JUMP = [0.42, 0.2] as const;
const FOOT = [0.2, 0.02] as const;
/**
 * The upper bowl: its rim radius, and the heights of its underside and its
 * top. Exported as the reach of the fountain's solid middle, so a measure of
 * where a child can wade knows where the water stops being somewhere to stand
 * (`fountainHop.ts`).
 */
export const BOWL_RADIUS = 1.35;
const BOWL_BOTTOM = 1.74;
const BOWL_TOP = 2.16;

/** The basin's rim radius — the ground the fountain claims, plus its rim collider's half. */
export const FOUNTAIN_RIM_RADIUS = 4.2;

/**
 * How far out from the centre the open water runs before the stone does: the
 * inner side of the rim's crest, which leans in over the basin's own wall.
 */
export const OPEN_WATER_RADIUS = FOUNTAIN_RIM_RADIUS + 0.06 - RIM_TUBE;

export class Fountain implements GameSystem {
  readonly name = 'fountain';
  readonly group = new Group();

  /** Centre of the fountain in world space. */
  readonly centre: Vector3;
  readonly rimRadius = FOUNTAIN_RIM_RADIUS;
  /** The basin's inner wall, which is also where the water ends. */
  private readonly basinInnerRadius = FOUNTAIN_RIM_RADIUS - 0.08;
  /** World Y of the water surface **at the fountain's centre** — see {@link waterSurfaceY}. */
  readonly waterLevel: number;

  /** The local up here, and the rotation that takes a world offset into the leaning frame. */
  private readonly up = new Vector3(0, 1, 0);
  private readonly intoFountain = new Quaternion();
  /** Scratch for turning a world offset into a splash's place in the group. */
  private readonly splashLocal = new Vector3();

  /** Anything closer to the centre than this counts as "in the water". */
  private readonly waterRadius = this.rimRadius - 0.3;

  /** Feet sink this far below the water's visual surface while wading. */
  private static readonly WADE_SINK = 0.12;

  /** Wading multiplies the player's speed limit by this. */
  private static readonly WADE_SPEED_FACTOR = 0.6;

  /** How often a fresh foot splash may spawn while wading and moving. */
  private static readonly FOOT_SPLASH_INTERVAL = 0.28;
  /** The plip that goes with it plays less often than the splash itself —
   *  a plip on every single footfall reads as a leaky tap, not a puddle. */
  private static readonly FOOT_SOUND_INTERVAL = 0.6;

  private readonly waterGeometry: RingGeometry;
  private readonly waterBase: Float32Array;
  private readonly waterMaterial: MeshToonMaterial;
  private readonly bowlMaterial: MeshToonMaterial;
  /** The basin's ripples and reflections. */
  readonly pool: LivePool;
  private readonly jets: Mesh[] = [];
  /** The grey-stone RiPika standing on the upper bowl — issue #121. */
  readonly statue: RipikaStatueHandle;

  /**
   * The statue, as something that can get out of the player's way.
   *
   * Hand this to `FoliageFade.addOccluder`. Published rather than wired up in
   * here because the fountain has no business knowing about the camera, and
   * because the fade system owns "what is hiding the child" for the whole park.
   */
  readonly statueOccluder: SightlineOccluder;
  private readonly splashEffects: WaterSplashEffects;

  /** Set once by `attachPlayer`. Read from `update()` — see the class doc. */
  private player: Player | null = null;
  /** Every child playing ({@link attachPlayers}): each wades and splashes for herself. */
  private players: ParkPlayers | null = null;
  /** Player one's wading, and the only one there is before the park's list is handed over. */
  private readonly hers: Wading = newWading();
  /** Each child's own, by her place in the list: player one's is {@link hers}. */
  private readonly wadings: Wading[] = [this.hers];

  constructor(physics: Physics, x = 0, z = 0) {
    this.group.name = 'fountain';
    const groundY = terrainHeight(x, z) - SET_IN;
    this.centre = new Vector3(x, groundY, z);
    this.group.position.copy(this.centre);
    // The fountain is built around an origin on the ground at its own centre,
    // so leaning the group there leans basin, statue and jets together
    // and keeps that centre point exactly where it was. Everything inside goes
    // on being authored in plain local `+Y`.
    standOnSphere(this.group);
    upAt(x, groundY, z, this.up);
    this.intoFountain.copy(this.group.quaternion).invert();
    this.waterLevel = groundY + WATER_HEIGHT;

    // Stonework is a toy object, so it bands with everything else in the park.
    const stoneMaterial = toonMaterial(0xffffff, { map: pinkStoneTexture(6, 1) });
    const trimMaterial = toonMaterial(PALETTE.stonePinkLight);

    // --- basin -----------------------------------------------------------
    // One closed solid: the sloping outer wall, the top (under the rim), the
    // inner wall, and the floor. It used to be an open-ended cylinder plus a
    // separate floor disc, which had no inner wall at all — looking over the
    // near rim, the far wall was seen from behind and culled, and the grass
    // showed through the water by the far side. The inner wall stands where
    // the water ends, so the two meet at an edge rather than overlapping.
    const basin = new Mesh(
      revolvedSolid(
        [
          [0, 0],
          [this.rimRadius + 0.22, 0],
          [this.rimRadius, BASIN_WALL_TOP],
          [this.basinInnerRadius, BASIN_WALL_TOP],
          [this.basinInnerRadius, BASIN_FLOOR_TOP],
          [0, BASIN_FLOOR_TOP],
        ],
        40,
        {
          // The stone's courses run at the same heights inside and out.
          vAt: (_radius, y) => y / BASIN_WALL_TOP,
          // Edge 4 runs across the floor, which is painted, not coursed.
          materialOf: (edge) => (edge === 4 ? 1 : 0),
        },
      ),
      [stoneMaterial, toonMaterial(PALETTE.stonePinkDark)],
    );
    basin.name = 'fountain-basin';
    basin.castShadow = true;
    basin.receiveShadow = true;
    this.group.add(basin);
    // Its own triangles: the wall she climbs, the floor she wades on.
    physics.solid(basin, 'mesh', 'fountain basin');

    const rim = new Mesh(new TorusGeometry(this.rimRadius + 0.06, RIM_TUBE, 6, 44), trimMaterial);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = RIM_CREST_CENTRE;
    rim.castShadow = true;
    rim.receiveShadow = true;
    this.group.add(rim);
    physics.solid(rim, 'mesh', 'fountain rim');

    // --- water -----------------------------------------------------------
    this.waterGeometry = new RingGeometry(0.42, this.basinInnerRadius, 44, 7);
    this.waterGeometry.rotateX(-Math.PI / 2);
    const positions = this.waterGeometry.getAttribute('position') as BufferAttribute;
    this.waterBase = Float32Array.from(positions.array);

    this.waterMaterial = waterMaterial(PALETTE.waterTop, { transparent: true, depthWrite: true, opacity: 0.86 });
    const water = new Mesh(this.waterGeometry, this.waterMaterial);
    water.name = 'fountain-water';
    water.position.y = WATER_HEIGHT;
    water.receiveShadow = true;
    this.group.add(water);
    const shape = roundPool(this.basinInnerRadius, COLUMN_FOOT_RADIUS);
    let falls = 0;
    this.pool = new LivePool({
      name: 'fountain',
      water,
      material: this.waterMaterial,
      frame: this.group,
      level: WATER_HEIGHT,
      shape,
      at: 'position.xz',
      stirred: ({ waves }, dt) => {
        for (falls += FALLS * dt; falls >= 1; falls -= 1) {
          const turn = (Math.floor(Math.random() * 6) / 6) * Math.PI * 2;
          waves.push(Math.cos(turn) * FALLS_AT + (Math.random() - 0.5) * 0.12, Math.sin(turn) * FALLS_AT + (Math.random() - 0.5) * 0.12, 0.15, 0.014 + Math.random() * 0.012);
        }
      },
    });
    // Its ripples are the water's own, not rings painted over it.
    this.splashEffects = createWaterSplashEffects(waterLookAsked() === 'off');

    // --- pedestal and upper bowl -----------------------------------------
    const column = new Mesh(new CylinderGeometry(0.42, COLUMN_FOOT_RADIUS, 1.7, 16), stoneMaterial);
    column.position.y = 0.95;
    column.castShadow = true;
    column.receiveShadow = true;
    this.group.add(column);
    physics.solid(column, 'hull', 'fountain centrepiece');

    const bowl = new Mesh(new CylinderGeometry(BOWL_RADIUS, 0.55, BOWL_TOP - BOWL_BOTTOM, 16), trimMaterial);
    bowl.position.y = (BOWL_TOP + BOWL_BOTTOM) / 2;
    bowl.castShadow = true;
    bowl.receiveShadow = true;
    this.group.add(bowl);
    physics.solid(bowl, 'hull', 'fountain centrepiece');

    this.bowlMaterial = waterMaterial(PALETTE.waterTop, { transparent: true, depthWrite: true, opacity: 0.86 });
    const bowlWater = new Mesh(
      new CylinderGeometry(1.2, 1.2, 0.06, 16),
      this.bowlMaterial,
    );
    bowlWater.position.y = 2.14;
    this.group.add(bowlWater);

    // --- the statue -------------------------------------------------------
    // Family request (#121): a large grey-stone RiPika in the fountain's
    // middle. It stands where the old stone finial and its little water spout
    // used to be — both are gone, and the fountain reads better for it: a
    // figure standing in a bowl that brims over into the six jets below is a
    // fountain, where a ball with water bobbling out of the top was an
    // ornament.
    //
    // Seated on the **surface of the bowl water** (`bowlWater` spans y 2.11 to
    // 2.17), and the statue's origin is the base of its plinth, so this single
    // number is the whole placement — no fudge factor, per the asset contract.
    //
    // Clearances, both measured rather than assumed:
    //  - the six jets occupy y 0.80–2.10 at radius 1.22. The plinth starts
    //    0.07 m above their tops and is 0.82 m at its widest, so nothing the
    //    statue owns comes near them.
    //  - the bowl water it stands on is a 1.2 m-radius disc, against the
    //    plinth's 0.82 m footing — it sits comfortably inside its own puddle.
    //
    // The statue itself needs no solid of its own: its plinth starts 2.17 m
    // up, on top of the bowl, and the column and the bowl are solid as drawn
    // (above): a child wading round the column meets the bowl at her
    // shoulders, as she would a stone bowl at head height.
    this.statue = createRipikaStatue();
    this.statue.root.position.y = 2.17;
    this.group.add(this.statue.root);

    // At 4x the statue hides a standing child anywhere within 10.6 m of here —
    // 32.8 m² of walkable plaza, measured on the built park. That is design
    // feedback #16 ("no more rotating round a tree that's in the way") arriving
    // by a new route, so it goes to the system that already owns that problem
    // rather than growing a second one here. Published as a plain occluder;
    // `Game.ts` hands it to `FoliageFade`.
    //
    // Now that the statue turns, the patch it hides changes shape through the
    // cycle and the capsule had to be widened to cover the paw's whole swept
    // circle rather than one pose's silhouette — see `OCCLUDER_RADIUS`, which
    // went 1.8 → 2.5 for it. Nothing here changes: the capsule is a body of
    // revolution, so it is the same shape at every angle and this occluder is
    // as static as it ever was.
    //
    // World space, because the fade test works against the camera and the
    // player. `this.centre` is the fountain's own world position and the statue
    // stands 2.17 m above it on the bowl water.
    // Measured **along the local up**, not straight up the world Y axis: the
    // statue stands four and a half metres above a frame that leans, so out at
    // the plaza its middle is getting on for half a metre to one side of the
    // fountain's centre. The capsule is generous, but a capsule that is
    // generous *in the wrong place* stops hiding the child it exists for.
    const statueMiddle = 2.17 + this.statue.halfHeight;
    this.statueOccluder = {
      x: this.centre.x + this.up.x * statueMiddle,
      z: this.centre.z + this.up.z * statueMiddle,
      centreY: this.centre.y + this.up.y * statueMiddle,
      halfHeight: this.statue.halfHeight,
      radius: this.statue.occluderRadius,
      setFade: (alpha: number) => this.statue.setFade(alpha),
      // Its faded materials are warmed too (`FoliageFade.fadedVariant`).
      root: this.statue.root,
    };

    // --- falling water ----------------------------------------------------
    // Four thin tapered streams arcing from the upper bowl into the basin.
    const jetMaterial = waterMaterial(PALETTE.waterFoam, { banded: true, transparent: true, depthWrite: true, opacity: 0.55 });
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * Math.PI * 2;
      const jet = new Mesh(new CylinderGeometry(0.05, 0.12, 1.3, 7, 1, true), jetMaterial);
      jet.position.set(Math.cos(angle) * 1.22, 1.45, Math.sin(angle) * 1.22);
      jet.rotation.z = Math.cos(angle) * 0.16;
      jet.rotation.x = -Math.sin(angle) * 0.16;
      this.group.add(jet);
      this.jets.push(jet);
    }

    // No wishing coins. There were seven, from the first commit of this
    // fountain, at y 0.095 with a 0.025 m thickness — every one of them inside
    // the 0.16 m basin floor slab above, so not one was ever on screen. Buried
    // faces are free to delete (ART_DIRECTION.md §7), and these were not free
    // to keep: on pool seed 428 the plaza's paving passes under the basin
    // within 4 mm of a coin's top, which `check:coplanar` reported as a new
    // seam. Coins a child could actually see glinting under the water would be
    // a new, visible decoration — a design call, not this fix.


    this.group.add(this.splashEffects.root);
  }

  /**
   * Gives the fountain the player, so `update()` can read their position,
   * velocity and airborne state to drive wading and splashes. Called once
   * from `World.attachPlayer`, same as `Building.attachPlayer`.
   */
  attachPlayer(player: Player): void {
    this.player = player;
  }

  /** The park's list of players: every child in the water wades at half speed, beams and splashes. */
  attachPlayers(players: ParkPlayers): void {
    this.players = players;
  }

  /** A splash on the water at a spot in the fountain's own frame: a proper one, or a ripple. */
  splashAt(x: number, z: number, big: boolean): void {
    const [wide, depth] = big ? JUMP : FOOT;
    this.pool.splash(x, z, wide, depth);
    if (big) this.splashEffects.splash(x, WATER_HEIGHT, z);
    else this.splashEffects.footSplash(x, WATER_HEIGHT, z);
  }

  /**
   * The ground-sampler hook: inside the water disc, the ground is a fixed
   * shallow-water height regardless of the terrain underneath; everywhere
   * else, `fallback` (whatever the building or bare terrain already said)
   * passes straight through untouched. `World.attachPlayer` composes this on
   * top of the player's existing ground sampler, so this is the only place
   * that needs to know the fountain dips the ground at all.
   */
  groundLevel(x: number, z: number, fallback: number): number {
    const dx = x - this.centre.x;
    const dz = z - this.centre.z;
    if (dx * dx + dz * dz < this.waterRadius * this.waterRadius) {
      return this.waterSurfaceY(x, z) - Fountain.WADE_SINK;
    }
    return fallback;
  }

  /**
   * World Y of the basin's surface over (x, z).
   *
   * **Not one number any more.** The water is a flat disc in a frame that now
   * leans, so in world terms it is a tilted plane: measured on the bare cap
   * with the fountain 21.6 m from the park's origin, the two sides of the
   * 7.8 m basin sit 0.35 m apart. Wading was the one place that mattered — a single height
   * would have the child's feet under the surface on one side of the fountain
   * and above it on the other — so the plane is solved rather than sampled:
   * every point of the surface satisfies `up · (P − centre) = WATER_HEIGHT`.
   */
  private waterSurfaceY(x: number, z: number): number {
    const { x: ux, y: uy, z: uz } = this.up;
    return (
      this.centre.y +
      (WATER_HEIGHT - ux * (x - this.centre.x) - uz * (z - this.centre.z)) / uy
    );
  }

  update({ dt, elapsed }: FrameContext): void {
    this.splashEffects.update(dt);
    this.wade(dt);

    // The statue turns on its plinth (Jim, 5 Aug). One line, because the asset
    // owns the behaviour and the rate — see `STATUE_TURN_SECONDS`. Nothing here
    // knows which node moves or how fast, which is the point: the same handle
    // would spin identically in `/art-samples.html` or in a check script.
    //
    // Not gated on `dt > 0`. `Game.ts` zeroes `dt` under pause but deliberately
    // keeps `elapsed` advancing so idle animation carries on behind the pause
    // screen, and the ripples below already rely on exactly that.
    this.statue.update(dt, elapsed);

    // Ripples: two crossing waves plus a radial ring travelling outwards.
    const positions = this.waterGeometry.getAttribute('position') as BufferAttribute;
    const array = positions.array as Float32Array;
    for (let i = 0; i < positions.count; i += 1) {
      const index = i * 3;
      const x = this.waterBase[index] ?? 0;
      const z = this.waterBase[index + 2] ?? 0;
      const radius = Math.hypot(x, z);
      const ripple =
        Math.sin(radius * 3.1 - elapsed * 3.4) * 0.028 +
        Math.sin(x * 1.9 + elapsed * 2.1) * 0.016 +
        Math.sin(z * 2.3 - elapsed * 1.7) * 0.016;
      array[index + 1] = ripple;
    }
    positions.needsUpdate = true;

    // Jets wobble and shimmer rather than being rigid tubes.
    for (let i = 0; i < this.jets.length; i += 1) {
      const jet = this.jets[i];
      if (!jet) continue;
      const phase = elapsed * 5 + i * 1.1;
      jet.scale.y = 1 + Math.sin(phase) * 0.07;
      const material = jet.material as MeshToonMaterial;
      material.opacity = 0.48 + Math.sin(phase * 1.3) * 0.08;
    }
  }

  /**
   * Wading, speed, expression and splashes — all read from the player rather
   * than pushed onto it (see the class doc and `Player.speedMultiplier` /
   * `Player.waterHappy`, the only two fields that exist on the other end of
   * this). Runs after `Player.update()` this same frame (see `Game.ts`'s
   * frame order), so `player.position` and `player.isAirborne` are this
   * frame's settled values; what this writes back only takes effect next
   * frame, the same one-frame lag `hopClearance` already tolerates.
   *
   * **Public, and run wherever she is** — `World.update` calls it on its own
   * while the park is not drawn, and {@link update} calls it while it is.
   * It writes *her* speed and mood, so it is hers rather than the park's: a
   * child taken out of the water any way but on foot (a teleport, a change of
   * space) must not wade on at half speed through a room indoors because the
   * fountain stopped being asked.
   */
  wade(dt: number): void {
    const all = this.players?.all;
    if (!all || all.length === 0) {
      if (this.player) this.wadeFor(this.player, this.hers, dt);
      return;
    }
    for (let i = 0; i < all.length; i += 1) this.wadeFor(all[i]!.player, (this.wadings[i] ??= newWading()), dt);
  }

  /** One child's wading this frame: `state` is what is remembered of hers from the last. */
  private wadeFor(player: Player, state: Wading, dt: number): void {
    const dx = player.position.x - this.centre.x;
    const dz = player.position.z - this.centre.z;
    const inWater = dx * dx + dz * dz < this.waterRadius * this.waterRadius;
    const airborne = player.isAirborne;
    const grounded = !airborne;

    player.speedMultiplier = inWater ? Fountain.WADE_SPEED_FACTOR : 1;
    player.waterHappy = inWater;

    // Splash positions are given in the fountain group's own local space, and
    // **that frame leans now**, so a world offset is no longer local x/z with
    // the water's height dropped in beside it — it has to be turned back
    // through the group's own rotation first, or a splash drifts off the spot
    // her feet are actually in by the width of the tilt.
    this.splashLocal
      .set(dx, this.waterSurfaceY(player.position.x, player.position.z) - this.centre.y, dz)
      .applyQuaternion(this.intoFountain);
    const { x: splashX, y: localY, z: splashZ } = this.splashLocal;

    // Landed in the water from a jump: the proper splash.
    if (state.wasAirborne && !airborne && inWater) {
      this.splashEffects.splash(splashX, localY, splashZ);
      this.pool.splash(splashX, splashZ, ...JUMP);
      playPloosh();
    }

    // Jumped while standing in the water: a smaller splash on takeoff.
    if (!state.wasAirborne && airborne && state.wasInWaterGrounded) {
      this.splashEffects.footSplash(splashX, localY, splashZ);
      playPlip(0.8);
    }

    // Wading: small continuous splashes at the feet while moving.
    if (grounded && inWater) {
      const speed = Math.hypot(player.velocity.x, player.velocity.z);
      if (speed > 0.4) {
        state.footSplashTimer -= dt;
        state.footSoundTimer -= dt;
        if (state.footSplashTimer <= 0) {
          state.footSplashTimer = Fountain.FOOT_SPLASH_INTERVAL;
          this.splashEffects.footSplash(splashX, localY, splashZ);
        }
        if (state.footSoundTimer <= 0) {
          state.footSoundTimer = Fountain.FOOT_SOUND_INTERVAL;
          playPlip(0.5);
        }
      } else {
        // Standing still in the water: ready to splash again the moment you
        // move, rather than waiting out the rest of a stale interval.
        state.footSplashTimer = Math.min(state.footSplashTimer, Fountain.FOOT_SPLASH_INTERVAL * 0.4);
      }
    }

    state.wasAirborne = airborne;
    state.wasInWaterGrounded = grounded && inWater;
  }

  dispose(): void {
    this.waterGeometry.dispose();
    this.waterMaterial.dispose();
    this.bowlMaterial.dispose();
    this.pool.dispose();
    this.splashEffects.dispose();
    this.statue.dispose?.();
  }
}

/** What the fountain remembers of one child from frame to frame: see `Fountain.wade`. */
interface Wading {
  wasAirborne: boolean;
  wasInWaterGrounded: boolean;
  footSplashTimer: number;
  footSoundTimer: number;
}

function newWading(): Wading {
  return { wasAirborne: false, wasInWaterGrounded: false, footSplashTimer: 0, footSoundTimer: 0 };
}
