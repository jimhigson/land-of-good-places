import {
  BufferAttribute,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PointLight,
  Quaternion,
  RingGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { FOUNTAIN_RIM_COLLIDER_HALF } from '../core/constants';
import { PALETTE } from '../core/palette';
import { pinkStoneTexture } from '../core/textures';
import { toonMaterial } from '../art/style/materials';
import { revolvedSolid } from '../art/style/shapes';
import { createRipikaStatue, type RipikaStatueHandle } from '../art/models/ripikaStatue';
import type { SightlineOccluder } from './FoliageFade';
import {
  createWaterSplashEffects,
  playPlip,
  playPloosh,
  type WaterSplashEffects,
} from '../art/effects/waterSplash';
import { groundRadiusAt, standOnSphere, terrainHeight, upAt, yAtRadius } from './terrain';
import type { FrameContext, GameSystem } from '../core/types';
import { roundTopHalf, type CollisionWorld } from './Collision';
import type { Player } from '../entities/Player';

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
 * The collider is not a single `addCircle`: a circle collider has no notion
 * of "hollow in the middle", so one big circle would make the whole interior
 * solid rather than just its edge. Instead the rim is a ring of short
 * `addWall` segments approximating a circle — each one only blocks the
 * ground right at the wall, so a grounded walker bounces off from any angle
 * exactly as a single circle would, but a jump that clears one segment's
 * `topHeight` finds nothing left to push it back out once it lands inside.
 * See `attachPlayer` and `groundLevel` for what happens once you're in.
 *
 * **And the route planner knows it** — Jim, 29 August 2026: *"make the fountain
 * wall hoppable, but give hoppable walls a high penalty so the route finding
 * goes around them unless they are a much better path — for example the
 * destination is the water in the fountain itself."* The segments are
 * `autoHoppable`, so `NavGrid` prices a crossing rather than treating the rim
 * as solid: a tap on the water now walks a child up to the rim and hops her in,
 * where before the router called the whole fountain a wall and gave up at the
 * edge of it. Walking *past* the fountain is unaffected — going round costs
 * far less than the crossing does. See `NavGrid`'s `HOP_COST_MULTIPLIER`.
 *
 * She can always get out again. `resolve` measures a jump's clearance above the
 * mover's **own ground**, and inside the rim that ground is the wading surface
 * (see {@link groundLevel}) — so the rim is exactly {@link RIM_TOP_HEIGHT} above
 * her feet whichever side of it she is standing on, and the hop that got her in
 * is the same hop that gets her out. The basin is not a trap.
 */
/**
 * The fountain's share of "make the lit area three times bigger in radius".
 *
 * Same solve as `LampPosts` and `FairyLights`, and the same trap: `distance`
 * is only a hard outer edge in three.js's falloff, and at the old decay of 2.0
 * the light had faded to nothing long before reaching it, so moving it out
 * alone would have changed nothing anyone could see. Decay 2.0 → 1.25,
 * intensity solved (6 → 5.23) to hold the brightness in the water itself
 * exactly where it was. Ground pool 6.0 m → 17.4 m, ratio 2.9–3.1× across
 * every visibility threshold tested.
 *
 * Kept at a higher decay than the other two on purpose. This light sits *in*
 * the water, 1.2 m up rather than 3.2 m, and it is the fountain's own glow
 * rather than a lamp meant to light a path — it should still fall away faster
 * than the lamps do, so the fountain reads as the bright thing in the middle
 * of the plaza instead of a floodlight.
 */
const GLOW_INTENSITY = 5.23;
const GLOW_DECAY = 1.25;
const GLOW_DISTANCE = 27;

/**
 * Height of the basin's water above the ground the fountain stands on.
 *
 * One owner: the water disc is drawn at this height in the fountain's own
 * frame, {@link Fountain.waterLevel} is the same height in world Y, and
 * {@link Fountain.waterSurfaceY} works out where that surface has got to now
 * the frame leans. They used to be three separate `0.82`s.
 */
const WATER_HEIGHT = 0.82;

/** The rim's stone crest: a torus of this tube radius… */
const RIM_TUBE = 0.22;
/** …whose centre line stands this high above the fountain's base… */
const RIM_CREST_CENTRE = 1.05;
/** …so its top, where a child lands on the rim, is here. One owner for the mesh and the solid. */
const RIM_CREST = RIM_CREST_CENTRE + RIM_TUBE;
/** The basin wall rises to the crest's centre line, inside the torus. */
const BASIN_WALL_TOP = RIM_CREST_CENTRE;
/** The basin floor, under the water. */
const BASIN_FLOOR_TOP = 0.16;

/** The central column's foot, the widest it gets. */
const COLUMN_FOOT_RADIUS = 0.62;
/**
 * The upper bowl: its rim radius, and the heights of its underside and its
 * top. Exported as the reach of the fountain's solid middle, so a measure of
 * where a child can wade knows where the water stops being somewhere to stand
 * (`fountainHop.ts`).
 */
export const BOWL_RADIUS = 1.35;
const BOWL_BOTTOM = 1.74;
const BOWL_TOP = 2.16;

/**
 * **The fountain's middle is solid** — the column and the bowl over it, which
 * a wading child used to walk straight through (no collider at all: the
 * statue's plinth is out of reach, and "the central column below has never had
 * one either").
 *
 * The column stands on the basin floor (`COLUMN_FOOT_RADIUS`, its top at the
 * bowl's underside); the bowl is **banded** — it begins `BOWL_BOTTOM` up — and
 * reaches out to `BOWL_RADIUS`, so a child wading round the column meets the
 * bowl at her shoulders and is held off it, exactly as she would be by a stone
 * bowl at head height. It is `navStamped` for the same reason the lobby's
 * flight flanks are: a body cannot stand under it, so the route lattice must
 * not offer the water under it as somewhere to walk. Its top is where the
 * statue stands, out of any jump's reach from the water.
 *
 * Both held as radii from the planet's centre through the fountain's own
 * centre, the rigid lean the whole fountain is drawn with.
 */
function registerCentrepiece(collision: CollisionWorld, x: number, z: number): void {
  const base = groundRadiusAt(x, z);
  collision.kinded('fountain centrepiece', () => {
    collision.addCircle(x, z, COLUMN_FOOT_RADIUS, yAtRadius(x, z, base + BOWL_BOTTOM), false, true);
    collision.addCircle(x, z, BOWL_RADIUS, yAtRadius(x, z, base + BOWL_TOP), false, true, yAtRadius(x, z, base + BOWL_BOTTOM), true);
  });
}

/** The basin's rim radius — the ground the fountain claims, plus its rim collider's half. */
export const FOUNTAIN_RIM_RADIUS = 4.2;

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

  /** 0 in daylight, 1 at night. Set by the DayNight system each frame. */
  nightFactor = 0;

  /**
   * How high a jump must clear to sail over the rim — see the class doc.
   *
   * **1.0, and it has to be**, because the rim is `autoHoppable` now and
   * `Collision.ts` owns what that can mean: `MAX_AUTO_HOP_HEIGHT` is 1.0 m, so
   * at the old 1.1 m `autoHopClears` was false, `NavGrid` went on stamping the
   * rim solid and `Player`'s lookahead never fired at it — the flag would have
   * been completely inert.
   *
   * It is not a number bent to fit the flag, either. Measured on the rim's own
   * 0.32 m half-thickness with `measure-hop-clearance.mts`'s rig, 210 attempts
   * over 20–120 fps × walk/sprint × 0–40° approach × seven frame phases: at
   * 1.10 m, 182 were clean and **28 were "popped"** — the wall going solid
   * under her mid-footprint and ejecting her out the far side, which a route
   * must never plan on. The worst-case clean ceiling at that thickness is
   * 1.045 m, and `measuredHopCeiling(2 * (0.32 + PLAYER_RADIUS))` reads
   * 1.010 m. 1.0 is under both, so `checkHoppableColliders` passes it at boot.
   *
   * Nothing moves on screen. The visible stone crest is the torus at
   * `y = 1.05 ± 0.22`, so it tops out at 1.27 m: the collider already sat
   * 0.17 m below what you can see, and now sits 0.27 m below it.
   */
  private static readonly RIM_TOP_HEIGHT = 1.0;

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
  private readonly waterMaterial: MeshStandardMaterial;
  private readonly jets: Mesh[] = [];
  private readonly glow: PointLight;
  /** The grey-stone RiPika standing on the upper bowl — issue #121. */
  private readonly statue: RipikaStatueHandle;

  /**
   * The statue, as something that can get out of the player's way.
   *
   * Hand this to `FoliageFade.addOccluder`. Published rather than wired up in
   * here because the fountain has no business knowing about the camera, and
   * because the fade system owns "what is hiding the child" for the whole park.
   */
  readonly statueOccluder: SightlineOccluder;
  private readonly splashEffects: WaterSplashEffects = createWaterSplashEffects();

  /** Set once by `attachPlayer`. Read from `update()` — see the class doc. */
  private player: Player | null = null;
  private wasAirborne = false;
  private wasInWaterGrounded = false;
  private footSplashTimer = 0;
  private footSoundTimer = 0;

  constructor(collision: CollisionWorld, x = 0, z = 0) {
    this.group.name = 'fountain';
    const groundY = terrainHeight(x, z);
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
    // The water below is deliberately NOT toon-shaded — see `waterMaterial`.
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
    collision.physics.solid(basin, 'mesh', 'fountain basin');

    const rim = new Mesh(new TorusGeometry(this.rimRadius + 0.06, RIM_TUBE, 10, 44), trimMaterial);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = RIM_CREST_CENTRE;
    rim.castShadow = true;
    rim.receiveShadow = true;
    this.group.add(rim);
    collision.physics.solid(rim, 'mesh', 'fountain rim');

    // --- water -----------------------------------------------------------
    this.waterGeometry = new RingGeometry(0.42, this.basinInnerRadius, 44, 7);
    this.waterGeometry.rotateX(-Math.PI / 2);
    const positions = this.waterGeometry.getAttribute('position') as BufferAttribute;
    this.waterBase = Float32Array.from(positions.array);

    // Water stays MeshStandardMaterial on purpose: banding a transparent
    // rippling surface looks broken, and the faint specular is what sells it.
    this.waterMaterial = new MeshStandardMaterial({
      color: PALETTE.waterTop,
      roughness: 0.08,
      metalness: 0.3,
      transparent: true,
      opacity: 0.86,
      emissive: PALETTE.waterDeep,
      emissiveIntensity: 0.12,
    });
    const water = new Mesh(this.waterGeometry, this.waterMaterial);
    water.name = 'fountain-water';
    water.position.y = WATER_HEIGHT;
    water.receiveShadow = true;
    this.group.add(water);

    // --- pedestal and upper bowl -----------------------------------------
    const column = new Mesh(new CylinderGeometry(0.42, COLUMN_FOOT_RADIUS, 1.7, 16), stoneMaterial);
    column.position.y = 0.95;
    column.castShadow = true;
    column.receiveShadow = true;
    this.group.add(column);
    collision.physics.solid(column, 'hull', 'fountain centrepiece');

    const bowl = new Mesh(new CylinderGeometry(BOWL_RADIUS, 0.55, BOWL_TOP - BOWL_BOTTOM, 24), trimMaterial);
    bowl.position.y = (BOWL_TOP + BOWL_BOTTOM) / 2;
    bowl.castShadow = true;
    bowl.receiveShadow = true;
    this.group.add(bowl);
    collision.physics.solid(bowl, 'hull', 'fountain centrepiece');

    const bowlWater = new Mesh(
      new CylinderGeometry(1.2, 1.2, 0.06, 24),
      this.waterMaterial,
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
    // The statue itself needs no collider: its plinth starts 2.17 m up, on top
    // of the bowl, and the bowl is solid (below). The column and the bowl were
    // ghosts until the engine rework — a wading child walked through the stone
    // — and are solids now: see `registerCentrepiece`.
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
    const jetMaterial = new MeshStandardMaterial({
      color: PALETTE.waterFoam,
      transparent: true,
      opacity: 0.55,
      roughness: 0.1,
      metalness: 0.1,
      emissive: PALETTE.waterTop,
      emissiveIntensity: 0.25,
    });
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * Math.PI * 2;
      const jet = new Mesh(new CylinderGeometry(0.05, 0.12, 1.3, 7, 1, true), jetMaterial);
      jet.position.set(Math.cos(angle) * 1.22, 1.45, Math.sin(angle) * 1.22);
      jet.rotation.z = Math.cos(angle) * 0.16;
      jet.rotation.x = -Math.sin(angle) * 0.16;
      this.group.add(jet);
      this.jets.push(jet);
    }

    // A hint of light in the water so the fountain still reads after dark.
    this.glow = new PointLight(PALETTE.waterTop, 0, GLOW_DISTANCE, GLOW_DECAY);
    this.glow.position.y = 1.2;
    this.group.add(this.glow);

    // No wishing coins. There were seven, from the first commit of this
    // fountain, at y 0.095 with a 0.025 m thickness — every one of them inside
    // the 0.16 m basin floor slab above, so not one was ever on screen. Buried
    // faces are free to delete (ART_DIRECTION.md §7), and these were not free
    // to keep: on pool seed 428 the plaza's paving passes under the basin
    // within 4 mm of a coin's top, which `check:coplanar` reported as a new
    // seam. Coins a child could actually see glinting under the water would be
    // a new, visible decoration — a design call, not this fix.

    // --- rim collider: a ring of short walls, not one filled circle --------
    // See the class doc for why, including why every segment is `autoHoppable`
    // and why `RIM_TOP_HEIGHT` is what it is. The segment count is high enough
    // that the polygon reads as a circle: at 28 segments the midpoint of an
    // edge sags under the true radius by about 2.5 cm, well inside the walls'
    // own thickness.
    //
    // **Its top is the crest she can see**, as a place (the engine rework):
    // the torus's own top, `RIM_CREST`, held at one radius from the planet's
    // centre all the way round because the fountain is one rigid thing leaned
    // at its centre. A jump that clears it can land on it and walk round it;
    // from the water, 0.57 m below, she steps up onto it. The hop is still
    // planned on `RIM_TOP_HEIGHT` (`hopHeight`), the height the route lattice
    // and the lookahead have always asked about, so the fountain's routes are
    // exactly what they were.
    const crestRadius = groundRadiusAt(x, z) + RIM_CREST;
    const RIM_SEGMENTS = 28;
    // She stands on the torus's crown, not on the solid's inner edge out over
    // the water (`roundTopHalf`).
    collision.kinded('fountain rim', () => collision.toppedNarrow(roundTopHalf(RIM_TUBE), () => {
      for (let i = 0; i < RIM_SEGMENTS; i += 1) {
        const a1 = (i / RIM_SEGMENTS) * Math.PI * 2;
        const a2 = ((i + 1) / RIM_SEGMENTS) * Math.PI * 2;
        const x1 = x + Math.cos(a1) * this.rimRadius;
        const z1 = z + Math.sin(a1) * this.rimRadius;
        const x2 = x + Math.cos(a2) * this.rimRadius;
        const z2 = z + Math.sin(a2) * this.rimRadius;
        collision.addWall(
          x1,
          z1,
          x2,
          z2,
          FOUNTAIN_RIM_COLLIDER_HALF,
          yAtRadius((x1 + x2) / 2, (z1 + z2) / 2, crestRadius),
          true,
          true,
          -Infinity,
          false,
          Fountain.RIM_TOP_HEIGHT,
        );
      }
    }));
    registerCentrepiece(collision, x, z);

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
      const material = jet.material as MeshStandardMaterial;
      material.opacity = 0.48 + Math.sin(phase * 1.3) * 0.08;
    }

    this.waterMaterial.emissiveIntensity = 0.12 + this.nightFactor * 0.55;
    // `dt` is unused for the ripple maths (it is driven by `elapsed`), but the
    // light eases so a sudden nightfall doesn't pop.
    this.glow.intensity +=
      (this.nightFactor * GLOW_INTENSITY - this.glow.intensity) * Math.min(1, dt * 3);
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
   * child taken out of the water by a teleport ("Next day") must not wade on
   * at half speed through her hotel suite because the fountain stopped
   * being asked.
   */
  wade(dt: number): void {
    const player = this.player;
    if (!player) return;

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
    if (this.wasAirborne && !airborne && inWater) {
      this.splashEffects.splash(splashX, localY, splashZ);
      playPloosh();
    }

    // Jumped while standing in the water: a smaller splash on takeoff.
    if (!this.wasAirborne && airborne && this.wasInWaterGrounded) {
      this.splashEffects.footSplash(splashX, localY, splashZ);
      playPlip(0.8);
    }

    // Wading: small continuous splashes at the feet while moving.
    if (grounded && inWater) {
      const speed = Math.hypot(player.velocity.x, player.velocity.z);
      if (speed > 0.4) {
        this.footSplashTimer -= dt;
        this.footSoundTimer -= dt;
        if (this.footSplashTimer <= 0) {
          this.footSplashTimer = Fountain.FOOT_SPLASH_INTERVAL;
          this.splashEffects.footSplash(splashX, localY, splashZ);
        }
        if (this.footSoundTimer <= 0) {
          this.footSoundTimer = Fountain.FOOT_SOUND_INTERVAL;
          playPlip(0.5);
        }
      } else {
        // Standing still in the water: ready to splash again the moment you
        // move, rather than waiting out the rest of a stale interval.
        this.footSplashTimer = Math.min(this.footSplashTimer, Fountain.FOOT_SPLASH_INTERVAL * 0.4);
      }
    }

    this.wasAirborne = airborne;
    this.wasInWaterGrounded = grounded && inWater;
  }

  dispose(): void {
    this.waterGeometry.dispose();
    this.waterMaterial.dispose();
    this.splashEffects.dispose();
    this.statue.dispose?.();
  }
}
