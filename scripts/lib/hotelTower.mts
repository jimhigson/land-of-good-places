/**
 * **`check:hotel`'s probe 22, as a function of a built park** — the tower is
 * solid from every bearing but the door. One owner, asked by `check:hotel`
 * (which fails on all of it) and by the root acceptance loop
 * (`scripts/park-attempt.mts`), which asks only what a park decides: scenery
 * the park stood in front of the tower that stops every march short of the
 * shell, or walls up the doorway. Whether the shell itself is closed is the
 * hotel's code, the same on every park, and is never restarted around.
 *
 *
 * Jim, playing, 9 Aug 2026: *"The hotel building is not solid. I can walk
 * straight through it."* He was right, and the reason was in the old
 * engine's `registerTowerCollision`: an undrawn octagon built by trimming the
 * *start* of every sector by the door's arc, so six evenly-spaced 0.32 rad
 * gaps stood open round the tower and the "doorway" itself was a 1.43 rad
 * hole, nearly four times the door. Since #891 the tower is solid as its
 * crystals are drawn (`Hotel.ts`, `'hotel tower'`), and this measures that.
 *
 * So this walks up to the building the way a child does, from all round it:
 * her own body (`bodyProbe.mts`'s `Walker`, the `CharacterBody` the game
 * walks her with) marched at the centre from 16 m out, on 32 bearings,
 * **twice** — once creeping at 5 cm a frame and once at
 * `PLAYER_LONGEST_STEP`, the longest stride the loop can hand out, because a
 * gap you cannot walk into you may still be able to tunnel into on a
 * stuttering frame.
 *
 * Every bearing but the doorway's own cone must be stopped outside the tower's
 * middle crystal (`towerCoreRadius`, read off the drawn solid) unless it came in
 * **through the doorway** — judged by where the march crossed
 * the facade plane, not where it ended. On seed 10 two posts and the jamb's end
 * cap steer the 22.5° marches round into the door; the old end-point test read
 * that as a hole 5.97 m from the centre, when the shell was closed all along.
 * The doorway's cone must let her in, and the count of bearings that actually
 * reach the shell is asserted too — otherwise a park that happened to fence
 * the tower off with trees would pass this without ever testing the tower.
 *
 * Proven red before trusted green, on the pre-fix build: **19 of the 64
 * marches walked inside the 6.65 m shell**, at nine distinct bearings from 23°
 * to 169° off the doorway, and the closest approach was 0.00 m — the middle of
 * the tower. It also trips the reach guard ("only 25 of 64 marches reached the
 * shell"), because a body that walks straight through a wall never stops
 * against it.
 *
 * **Restated on Rapier (#891).** The 6.65 m "shell" was the old engine's
 * undrawn octagon; the crystals as drawn stand inside it (she is stopped
 * 2.9–6.4 m from the middle depending on the bearing, and every one of those
 * stops is against a drawn crystal), so "inside the shell" read 28 marches of
 * a perfectly solid tower as holes. A hole is now a march that gets nearer the
 * axis than the nearest drawn vertex at her height. The control, run every
 * time, switches the tower's solid off and must put marches inside.
 */
import type { Collider } from '@dimforge/rapier3d-compat';
import type { HeadlessPark } from '../park-harness.mts';
import { PLAYER_LONGEST_STEP } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { terrainHeight } from '../../src/world/terrain.ts';
import { Walker } from './bodyProbe.mts';

/**
 * **How far from the tower's axis the drawn crystals come, at her height**,
 * read off the physics solid's own vertices: the nearest any vertex between a
 * metre under her feet and the top of her head comes to the axis, in plan.
 *
 * This is what "inside the tower" is measured against, and it is *not* the
 * 6.65 m `TOWER_FACADE_ALONG`: that was the radius of the old engine's undrawn
 * octagon, and the crystals as drawn stand well inside it (the back of the
 * tower is stopped 3.9 m from its middle, the front's lobby wall at 6.4). A
 * body that has come nearer the axis than the nearest drawn vertex at her
 * height is inside the middle crystal, and nothing but a hole got her there.
 */
export function towerCoreRadius(towerSolids: readonly Collider[], x: number, z: number, groundY: number): number {
  let core = Infinity;
  for (const c of towerSolids) {
    const vertices = (c.shape as { vertices?: Float32Array }).vertices;
    if (!vertices) continue;
    for (let i = 0; i < vertices.length; i += 3) {
      const y = vertices[i + 1]!;
      if (y < groundY - 1 || y > groundY + KID_HEIGHT) continue;
      core = Math.min(core, Math.hypot(vertices[i]! - x, vertices[i + 2]! - z));
    }
  }
  return core;
}

export interface HotelTowerFindings {
  /** The shell let a body in off the doorway — code. */
  readonly code: readonly string[];
  /** What the park put in front of the tower — decisions. */
  readonly decisions: readonly string[];
  readonly notes: readonly string[];
}

export async function hotelTowerFindings(park: Pick<HeadlessPark, 'world'>): Promise<HotelTowerFindings> {
  const { placedEntry } = await import('../../src/world/parkLayout.ts');
  const { TOWER_DOOR_HALF, TOWER_FACADE_ALONG } = await import('../../src/world/hotel/Hotel.ts');
  const code: string[] = [];
  const decisions: string[] = [];
  const notes: string[] = [];

  const physics = park.world.physics;
  physics.flush();
  const walker = new Walker(physics, 'check:hotel tower march');
  try {
  const plot = placedEntry('hotel');
  const facadeYaw = Math.atan2(plot.entranceX - plot.x, plot.entranceZ - plot.z);
  /** Where a bearing has to stop to count as "outside": the shell's own flat. */
  const facade = TOWER_FACADE_ALONG;
  /** Half the angle the doorway subtends at the tower's centre. */
  const doorCone = Math.atan2(TOWER_DOOR_HALF, facade);

  // Along / across the door's axis, relative to the tower's centre.
  const alongOf = (px: number, pz: number): number =>
    (px - plot.x) * Math.sin(facadeYaw) + (pz - plot.z) * Math.cos(facadeYaw);
  const acrossOf = (px: number, pz: number): number =>
    (px - plot.x) * Math.sin(facadeYaw + Math.PI / 2) +
    (pz - plot.z) * Math.cos(facadeYaw + Math.PI / 2);

  /**
   * March in and report the closest approach, and how deep she got **without
   * having come through the doorway**. Ask what she crossed, not where she
   * landed: scenery in front of the hotel can turn an off-axis march into the
   * doorway (seed 10: two posts and the jamb's end cap slide a 22.5° march
   * round into the door, and she walks in properly between the jambs), and
   * that is the door working, not a hole in the shell. So a step that carries
   * her across the facade plane *between the jambs* marks the march as
   * entered-by-the-door; any depth inside the shell reached before that — or
   * without it at all — is a hole.
   */
  const marchIn = (
    bearing: number,
    step: number,
  ): { closest: number; closestNotByDoor: number; byDoor: boolean } => {
    // Her own body, stood on whatever is under her start, walked a stride a
    // frame with the world stepped after it — it steps up what she steps up
    // and stops where she stops.
    const startX = plot.x + Math.sin(bearing) * 16;
    const startZ = plot.z + Math.cos(bearing) * 16;
    let closest = Infinity;
    let closestNotByDoor = Infinity;
    let byDoor = false;
    let fromAlong = alongOf(startX, startZ);
    let fromAcross = acrossOf(startX, startZ);
    walker.march(
      { x: startX, y: terrainHeight(startX, startZ) + 1, z: startZ },
      { x: plot.x, z: plot.z },
      step,
      20,
      {
        each: (feet) => {
          const toAlong = alongOf(feet.x, feet.z);
          const toAcross = acrossOf(feet.x, feet.z);
          if (!byDoor && fromAlong >= facade && toAlong < facade) {
            const t = (fromAlong - facade) / (fromAlong - toAlong);
            const crossedAt = fromAcross + t * (toAcross - fromAcross);
            if (Math.abs(crossedAt) < TOWER_DOOR_HALF) byDoor = true;
          }
          fromAlong = toAlong;
          fromAcross = toAcross;
          const r = Math.hypot(feet.x - plot.x, feet.z - plot.z);
          closest = Math.min(closest, r);
          if (!byDoor) closestNotByDoor = Math.min(closestNotByDoor, r);
        },
      },
    );
    return { closest, closestNotByDoor, byDoor };
  };

  const BEARINGS = 32;
  // The tower's solid, and the radius inside which she is in the middle crystal.
  const towerSolids: Collider[] = [];
  physics.world.forEachCollider((c) => {
    if (physics.infoOf(c)?.what === 'hotel tower') towerSolids.push(c);
  });
  if (towerSolids.length === 0) code.push("the hotel has no 'hotel tower' solid at all (world/hotel/Hotel.ts)");
  const core = towerCoreRadius(towerSolids, plot.x, plot.z, terrainHeight(plot.x, plot.z));
  if (!Number.isFinite(core)) {
    code.push("ASSERTS NOTHING: no drawn vertex of the 'hotel tower' solid lies at her height, so there is no core to be inside");
  }

  interface Findings {
    reachedShell: number;
    doorwaysIn: number;
    turnedInByDoor: number;
    /** Marches off the doorway that got inside the core without the door. */
    inside: { readonly offAxis: number; readonly step: number; readonly closest: number }[];
    /** The nearest any off-door march got to the axis. */
    nearest: number;
  }
  const marchAll = (): Findings => {
    const out: Findings = { reachedShell: 0, doorwaysIn: 0, turnedInByDoor: 0, inside: [], nearest: Infinity };
    for (let i = 0; i < BEARINGS; i += 1) {
      const bearing = facadeYaw + (i / BEARINGS) * Math.PI * 2;
      // Signed angle off the door's axis, wrapped into (−π, π].
      const offAxis = Math.abs(Math.atan2(Math.sin(bearing - facadeYaw), Math.cos(bearing - facadeYaw)));
      for (const step of [0.05, PLAYER_LONGEST_STEP]) {
        const { closest, closestNotByDoor, byDoor } = marchIn(bearing, step);
        if (closest < facade + 1.2) out.reachedShell += 1;
        if (offAxis > doorCone) {
          if (byDoor && closest < facade) out.turnedInByDoor += 1;
          out.nearest = Math.min(out.nearest, closestNotByDoor);
          if (closestNotByDoor < core) out.inside.push({ offAxis, step, closest: closestNotByDoor });
        } else if (closest < facade) {
          out.doorwaysIn += 1;
        }
      }
    }
    return out;
  };

  const real = marchAll();
  for (const { offAxis, step, closest } of real.inside) {
    code.push(
      `the hotel tower is not solid ${((offAxis * 180) / Math.PI).toFixed(0)}° off its ` +
        `doorway: a player-sized body marched at it in ${step.toFixed(2)} m steps got to ` +
        `${closest.toFixed(2)} m from the axis, inside its ${core.toFixed(2)} m middle crystal ` +
        `(the nearest any drawn vertex comes at her height), without coming through the doorway ` +
        `(world/hotel/Hotel.ts, the 'hotel tower' solid)`,
    );
  }
  if (real.doorwaysIn === 0) {
    decisions.push(
      'no bearing inside the tower doorwaylets a child in at all — the front door is walled up',
    );
  }
  if (real.turnedInByDoor > 0) {
    notes.push(
      `  note: ${real.turnedInByDoor} off-doorway march(es) at the hotel tower were steered in through ` +
        `the doorway by scenery in front of it — counted as the door, not a hole\n`,
    );
  }
  // Green must mean "measured", not "never got near it".
  if (real.reachedShell < BEARINGS) {
    decisions.push(
      `only ${real.reachedShell} of ${BEARINGS * 2} marches at the hotel tower reached its shell at ` +
        `all — the rest were stopped by other scenery, so this probe is not measuring the tower`,
    );
  }

  // **The control**: the same marches with the tower's solid switched off must
  // get inside the core, or "stopped outside it" proves nothing about the solid.
  for (const c of towerSolids) c.setEnabled(false);
  physics.stepWorld();
  let control: Findings;
  try {
    control = marchAll();
  } finally {
    for (const c of towerSolids) c.setEnabled(true);
    physics.stepWorld();
  }
  if (control.inside.length === 0) {
    code.push(
      `CONTROL FAILED: with the tower's solid off, no off-doorway march got inside its ${core.toFixed(2)} m core ` +
        `(nearest ${control.nearest.toFixed(2)} m) — this probe cannot see a missing tower`,
    );
  }
  notes.push(
    `  hotel tower: ${real.inside.length} off-doorway march(es) inside the ${core.toFixed(2)} m core; ` +
      `nearest off the door ${real.nearest.toFixed(2)} m; control (tower off): ${control.inside.length} inside, nearest ${control.nearest.toFixed(2)} m\n`,
  );
  } finally {
    walker.dispose();
  }
  return { code, decisions, notes };
}
