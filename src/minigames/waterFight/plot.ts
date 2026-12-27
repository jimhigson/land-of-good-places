import {
  CircleGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PALETTE } from '../../core/palette';
import { Rng } from '../../core/mathUtils';
import { addOutline, decal, groundMaterial, solid, toonMaterial } from '../../art/style/materials';
import { waterMaterial } from '../../art/style/water';
import { buildWaterGun, waterGunMaterials } from './waterGun';
import { ANCHORS_BY_ID } from '../../world/anchors';
import { groundInWarpedPlot, type AnchorPlots } from '../../world/AnchorPlots';
import { bendOntoSphere } from '../../world/geo/warp';
import { segmentAlongGround } from '../../world/geo/segmentAlongGround';
import type { Physics } from '../../physics/Physics';
import { withoutInk } from '../../core/inkLook';

/**
 * Dresses the `waterFight` anchor plot — the doorway into the garden.
 *
 * That plot has stood since day one with a "coming soon" sign on it. This takes
 * the sign down and puts a water-fight corner there instead: a mown lawn,
 * paddling pools, a hedge, a sprinkler, and a rack of **very big water guns**
 * waiting by the path. The thing you actually walk up to is a fun-fair stall
 * like any other — one row in `minigames/stalls.ts`, standing inside this plot —
 * so everything here is the shop window around that door.
 *
 * Deliberately *not* the whole game. GAME_DESIGN's rule for mini-games is that
 * each lives in its own little world rather than in the park's space, and a
 * fight needs a garden six children can run about in without meeting a shop.
 *
 * **Scope note.** This function and its single call in `World.ts` are the only
 * things the water fight adds to the park. Everything else is under
 * `minigames/waterFight/`. It is deliberately static: the plot needs no ticking,
 * so nothing has to be registered with the world's update order either.
 */

/** How far the props keep from the path spur and the stall's counter, in metres. */
const STALL_CLEARANCE = 4.2;

/**
 * Where the water-gun rack stands relative to the door: {@link RACK_INSET}
 * metres in from the door along its bearing (the door itself stands 1.4 m
 * outside the plot's edge) and {@link RACK_ASIDE} to one side of the arrival
 * line. {@link RACK_HALF_X}/{@link RACK_HALF_Z} are the rack's own half-extents
 * in plot-local x/z — the legs at ±0.85 with a 2 m bar, and the guns propped
 * forward — by which it is held inside the lawn.
 */
const RACK_INSET = 2.8;
const RACK_ASIDE = 1.6;
const RACK_HALF_X = 1.1;
const RACK_HALF_Z = 0.8;
/** The rack's legs, the tallest of it. */
const RACK_LEG_HEIGHT = 1.5;
/** A paddling pool's inflatable rim: its tube's radius (it lies on the lawn). */
const POOL_RIM_TUBE = 0.2;
/** The gun rack's cross bar, as drawn: all of the rack's top there is. */
const RACK_BAR_RADIUS = 0.07;
/** The light puffs along a hedge's crown: their height, radius and squash — their tops are the hedge's. */
const HEDGE_PUFF_Y = 1.22;
const HEDGE_PUFF_RADIUS = 0.55;
const HEDGE_PUFF_SQUASH = 0.6;

/** How thick the mown-lawn slab is, and how far its middle sits off the plot's
 * own origin — so its top surface is at {@link LAWN_TOP}. One definition, read
 * by the slab that is built and by the ground query every prop stands on. */
const LAWN_THICKNESS = 0.08;
/**
 * 7 cm higher than it was when it was flat (0.05). Bent onto the planet (the
 * foot of {@link dressWaterFightPlot}) the lawn's top runs parallel to the
 * ground instead of crossing it at an angle, and the ground under this plot
 * rolls ±0.3 m, so wherever the top of a roll comes up to within a centimetre
 * of the lawn's top the two share a plane (`check:coplanar`; seed 4 was 4.4 m²
 * at 3.3 mm). No height is clear of that on every park by construction — it
 * is where the rolls happen to crest — so this one was **measured**: the bent
 * lawn swept against the drawn terrain, the lawn's middle stepped a millimetre
 * at a time, on all sixteen shipped parks. 0.115–0.124 m is the lowest band
 * clear on every one of them (0.05 met seeds 4 and 14; 0.07, seeds 2 and 10;
 * 0.111–0.114, seed 5; 0.125, seed 1), and this is its middle, 5 mm clear of
 * either edge. A park solved later is held to the same by its own acceptance,
 * which runs `check:coplanar` on the garden. 7 cm is nothing at play scale:
 * the lawn already stands proud of the low ground by more than that.
 */
const LAWN_MID = 0.12;

/** Top of the mown lawn, in plot-local metres. */
const LAWN_TOP = LAWN_MID + LAWN_THICKNESS / 2;

/** The paddling pools, plot-local: `x`, `z`, radius, rim colour. Placed by hand rather than scattered: clear of the path spur and the stall counter. */
const POOLS: readonly (readonly [number, number, number, number])[] = [
  [-6.5, -4.2, 2.3, PALETTE.markerLemon],
  [-7.5, 3.4, 1.9, PALETTE.markerSky],
  [1.2, 5.4, 2.1, PALETTE.markerLilac],
  [5.4, -5.6, 1.7, PALETTE.markerMint],
];

/** Keeps a prop off the arrival path and out of the stall's way. */
function clearOfDoor(x: number, z: number, extent: number): boolean {
  const { position, entrance } = ANCHORS_BY_ID.waterFight;
  return Math.hypot(x - (entrance[0] - position[0]), z - (entrance[1] - position[1])) > STALL_CLEARANCE + extent;
}

/** The paddling pools that are there, in the park: her pets go and look at them (`entities/parade/interests.ts`). */
export function paddlingPools(): { x: number; z: number; radius: number }[] {
  const [x, z] = ANCHORS_BY_ID.waterFight.position;
  return POOLS.filter(([px, pz, radius]) => clearOfDoor(px, pz, radius)).map(([px, pz, radius]) => ({ x: x + px, z: z + pz, radius: radius + POOL_RIM_TUBE }));
}

export function dressWaterFightPlot(plots: AnchorPlots, physics: Physics): void {
  const anchor = ANCHORS_BY_ID.waterFight;
  const [centreX, centreZ] = anchor.position;
  const rng = new Rng(0x77a7e5);

  const root = new Group();
  root.name = 'waterfight:plot';
  // The anchor group's origin is the plot centre with y on the ground, so
  // everything below is authored around (0, 0, 0) — see ARCHITECTURE.md,
  // "Dropping a build into an anchor plot".
  plots.getGroup('waterFight').add(root);
  plots.setPlaceholderVisible('waterFight', false);

  const materials = {
    grass: withoutInk(groundMaterial(PALETTE.grassLight), 'ground'),
    water: withoutInk(waterMaterial(PALETTE.waterTop), 'water'),
    hedge: toonMaterial(PALETTE.leafMid),
    hedgeLight: toonMaterial(PALETTE.leafLight),
    pipe: toonMaterial(PALETTE.markerMint),
    post: toonMaterial(PALETTE.wood),
    board: toonMaterial(PALETTE.woodLight),
  };
  const gunMaterials = waterGunMaterials();

  /**
   * Local height of the ground under a plot-local point.
   *
   * Asked of `groundInPlot` rather than differenced out of two world heights:
   * the plot's group now leans to the local up, so the sphere's fall across it
   * has already been taken out by the parent, and subtracting world heights
   * hands it straight back — the prop ends up pushed into the ground by twice
   * the cap's drop. What survives is the rolling waves, which is what a paddling
   * pool should be following anyway.
   */
  // In the plot's flat frame: the dressing is warped onto the planet once it is
  // built (the foot of this function), and the warp puts the sphere's fall in.
  const localGround = (x: number, z: number): number => groundInWarpedPlot(centreX, centreZ, x, z);

  /**
   * The height a **paddling pool** stands at: whichever of the ground and the
   * mown lawn is actually on top under it.
   *
   * The pools used to stand on the terrain alone, and the lawn is a *flat* slab
   * laid over terrain that rolls ±0.32 m across this plot (measured, on every
   * seed). On the low ground the lawn floats above the terrain, so a pool
   * placed on the terrain was placed *under the lawn* — and on the canonical
   * seed that put a pool's water disc exactly in the lawn's own top plane:
   * 16.48 m² of coplanar face, the fifth-worst seam in the game (#472),
   * strobing inside a pool a child stands half a metre from.
   *
   * `Math.max` rather than a stand-off: not a gap being maintained, but the
   * honest answer to "how high is the ground here?" where two surfaces are
   * drawn and only the higher one is seen. Nothing has to be kept in step,
   * because nothing is being tracked — the question is asked afresh under each
   * pool.
   *
   * Only the pools, deliberately. A pool is the one prop here with a wide flat
   * **horizontal** face — the water — and a horizontal face is the only kind
   * that can land in the lawn's own horizontal plane. Lifting the hedges and
   * the gun rack to the same line instead put *their* undersides in the plane
   * of the park terrain on seed 115, which is trading one seam for another.
   */
  const poolGround = (x: number, z: number): number => Math.max(localGround(x, z), LAWN_TOP);

  const [entranceX, entranceZ] = anchor.entrance;
  const doorX = entranceX - centreX;
  const doorZ = entranceZ - centreZ;

  // --- a mown lawn where the plot markings used to be --------------------------
  const halfX = anchor.footprint.kind === 'rect' ? anchor.footprint.halfX : 10;
  const halfZ = anchor.footprint.kind === 'rect' ? anchor.footprint.halfZ : 10;
  const lawn = new Mesh(
    new RoundedBoxGeometry(halfX * 2, LAWN_THICKNESS, halfZ * 2, 2, 0.8),
    materials.grass,
  );
  lawn.position.y = LAWN_MID;
  lawn.receiveShadow = true;
  root.add(lawn);
  // The lawn is a floor she stands on where it lies over the grass (#891).
  physics.solid(lawn, 'mesh', 'water fight lawn');

  // --- paddling pools ------------------------------------------------------------
  for (const [x, z, radius, rimColour] of POOLS) {
    if (!clearOfDoor(x, z, radius)) continue;
    const y = poolGround(x, z);

    const rim = solid(new Mesh(new TorusGeometry(radius, POOL_RIM_TUBE, 6, 30), toonMaterial(rimColour)));
    rim.rotation.x = Math.PI / 2;
    rim.position.set(x, y + POOL_RIM_TUBE, z);
    root.add(rim);
    addOutline(rim, 0.016);
    // The inflatable rim is the solid, its own round tube (#891): no higher
    // than a step, so she walks up over it and paddles in the middle (the
    // water is not solid), and climbs back out the same way.
    physics.solid(rim, 'mesh', 'paddling pool rim');

    const surface = new Mesh(new CircleGeometry(radius, 28), materials.water);
    surface.rotation.x = -Math.PI / 2;
    surface.position.set(x, y + 0.16, z);
    surface.receiveShadow = true;
    root.add(surface);
  }

  // --- hedges to duck behind ------------------------------------------------------
  for (const [x, z, extent] of [
    [-2.6, -6.2, 2.4],
    [7.2, 2.6, 1.8],
  ] as const) {
    if (!clearOfDoor(x, z, extent)) continue;
    const y = localGround(x, z);

    const body = solid(new Mesh(new RoundedBoxGeometry(extent * 2, 1.2, 1.1, 2, 0.26), materials.hedge));
    body.position.set(x, y + 0.6, z);
    root.add(body);
    addOutline(body, 0.02);

    const puffs = Math.round(extent * 2);
    const hedgeParts: Mesh[] = [body];
    for (let i = 0; i < puffs; i += 1) {
      const puff = decal(new Mesh(new SphereGeometry(HEDGE_PUFF_RADIUS, 12, 8), materials.hedgeLight));
      puff.scale.set(1.1, HEDGE_PUFF_SQUASH, 1);
      puff.position.set(
        x + ((i + 0.5) / puffs - 0.5) * extent * 1.8,
        y + HEDGE_PUFF_Y,
        z + rng.range(-0.08, 0.08),
      );
      root.add(puff);
      hedgeParts.push(puff);
    }
    // One box, the body and the puffs along its crown (#891).
    physics.solid(hedgeParts, 'box', 'water fight hedge');
  }

  // --- a sprinkler ----------------------------------------------------------------
  const sprinklerX = -8.4;
  const sprinklerZ = 6.4;
  const sprinklerY = localGround(sprinklerX, sprinklerZ);
  const stem = solid(new Mesh(new CylinderGeometry(0.07, 0.09, 0.8, 8), materials.pipe));
  stem.position.set(sprinklerX, sprinklerY + 0.4, sprinklerZ);
  root.add(stem);
  const sprinklerHead = solid(new Mesh(new SphereGeometry(0.2, 10, 5), materials.pipe));
  sprinklerHead.scale.set(1, 0.7, 1);
  sprinklerHead.position.set(sprinklerX, sprinklerY + 0.85, sprinklerZ);
  root.add(sprinklerHead);
  // Solid as drawn, to the top of its head — a post she can see is one she bumps into.
  physics.solid([stem, sprinklerHead], 'hull', 'water fight sprinkler');

  // NO SIGN. There was a "Water Fight! / come and get soaked" board on two
  // posts standing exactly where the path spur arrives, and it was here for two
  // reasons: to name the ride, and — the note that used to live here — because
  // the placeholder's own sign posts were still registered in the collision
  // world, so a plot with no visible board would have grown an invisible
  // obstacle. Both reasons are now gone. The family had every sign in the park
  // taken out on 28 July 2026, and `AnchorPlots` no longer registers that
  // collider either (it went with the board it held up), so the spot the spur
  // arrives at is simply open grass. The ride names itself on its stall's sign
  // card, and the rack of enormous water guns two metres away says the rest.

  // --- the rack of very big water guns ----------------------------------------------
  // Just inside the plot beside where the path spur arrives, so a child walking
  // up meets three enormous water guns before they meet anything else.
  //
  // **Inside the plot, by construction.** The rack used to stand at a fixed
  // world-axis offset from the door, `door + (-2.6, -1.4)`. But the door is not
  // fixed: `parkLayout` puts it on the plot's edge facing the park middle, so
  // with the bearing it lies anywhere from 12.4 m to 17.7 m out (the rectangle's
  // side to its corner, plus the stand-off), and on a corner bearing the rack
  // landed up to 20.6 m from the centre — outside the plot, past the 19 m the
  // manifest declares, where no path or tree had been told about it or its
  // collider. That was `anchor.reach:waterFight` forcing park restarts (0.1 to
  // 1.1 m over, varying with the door's bearing).
  //
  // So it is placed relative to the door's *bearing* — inward along it, and to
  // one side, so it is beside the arrival rather than across it — and then held
  // inside the lawn by the rack's own half-extents. Nothing now depends on where
  // the door happened to land: the rack's reach is bounded by the rectangle,
  // whatever the seed. Measured over every bearing at 0.5°: the rack centre
  // stays within 14.2 m of the plot centre and within 3.8 m of the door, and at
  // least 0.33 m clear of every pool, hedge and the sprinkler this plot keeps.
  const doorReach = Math.hypot(doorX, doorZ);
  const inX = -doorX / doorReach;
  const inZ = -doorZ / doorReach;
  const rackX = Math.min(
    halfX - RACK_HALF_X,
    Math.max(-halfX + RACK_HALF_X, doorX + inX * RACK_INSET + inZ * RACK_ASIDE),
  );
  const rackZ = Math.min(
    halfZ - RACK_HALF_Z,
    Math.max(-halfZ + RACK_HALF_Z, doorZ + inZ * RACK_INSET - inX * RACK_ASIDE),
  );
  const rackY = localGround(rackX, rackZ);

  // The rack and the guns propped on it, as one hull (#891): a frame she
  // cannot get under or between, with three guns leaning on it.
  const rackParts: Mesh[] = [];
  for (const offset of [-0.85, 0.85]) {
    const leg = solid(new Mesh(new CylinderGeometry(0.09, 0.11, RACK_LEG_HEIGHT, 8), materials.post));
    leg.position.set(rackX + offset, rackY + RACK_LEG_HEIGHT / 2, rackZ);
    root.add(leg);
    rackParts.push(leg);
  }
  const bar = solid(new Mesh(new CylinderGeometry(RACK_BAR_RADIUS, RACK_BAR_RADIUS, 2, 8), materials.post));
  bar.rotation.z = Math.PI / 2;
  bar.position.set(rackX, rackY + 1.42, rackZ);
  root.add(bar);
  rackParts.push(bar);

  for (let i = 0; i < 3; i += 1) {
    const gun = new Group();
    gun.position.set(rackX + (i - 1) * 0.62, rackY + 0.86, rackZ - 0.12);
    // Propped barrel-up against the rail rather than lying along it: laid flat
    // they point straight away from the isometric camera and read as three
    // pipes, and the whole reason this prop is here is that a child should see
    // a water gun from across the park.
    gun.rotation.x = -1.05;
    gun.rotation.z = rng.range(-0.18, 0.18);
    root.add(gun);
    // The gun itself is `waterGun.ts`'s, the one the stall's chip pictures.
    rackParts.push(...buildWaterGun(gun, gunMaterials));
  }
  physics.solid(rackParts, 'hull', 'water gun rack');

  // A garden 32 m across is big enough for Jim's 13 cm rule (`geo/warp.ts`):
  // its long faces built with vertices to bend, then the whole plot warped onto
  // the planet once, before any of its solids is made from it.
  segmentAlongGround(root);
  bendOntoSphere(plots.getGroup('waterFight'));
}
