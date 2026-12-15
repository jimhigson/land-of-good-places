/**
 * **`check:castle-towers`' measurement, as a function of a built park** — one
 * owner, asked by the script (which prints everything and fails on any of it)
 * and by the root acceptance loop (`scripts/park-attempt.mts`), which asks only
 * the clauses a park's own decisions decide: a stand spot inside a turret's
 * collider, and the castle doorway walled off on the castle's own ground.
 * Whether the turrets are solid is code — the same on every park — and the
 * controls are the instrument's; neither is searched around.
 *
 * Why it marches rather than reading the collider list is the script's header.
 * It marches **her own body in the physics world** (#891, `bodyProbe.mts`'s
 * `Walker`): every start on the floor she would stand on there, the world
 * stepped every stride. The park's edge is lifted for the walks and put back
 * before returning — this check is about the masonry, not the boundary.
 */
import { Vector3 } from 'three';
import type { Collider } from '@dimforge/rapier3d-compat';
import type { HeadlessPark } from '../park-harness.mts';
import { PLAYER_RADIUS, PLAYER_LONGEST_STEP } from '../../src/core/constants.ts';
import { HER, Walker } from './bodyProbe.mts';
import { terrainHeight } from '../../src/world/terrain.ts';

export interface CastleTowerFindings {
  readonly said: readonly string[];
  readonly voids: readonly string[];
  readonly code: readonly string[];
  readonly decisions: readonly string[];
}

export async function castleTowerFindings(park: HeadlessPark): Promise<CastleTowerFindings> {
  const { CASTLE_TOWERS, castleToWorld } = await import('../../src/world/building/layout.ts');
  const { PARK_LAYOUT } = await import('../../src/world/parkLayout.ts');
  const said: string[] = [];
  /** The instrument could not measure: controls misbehaved, or what it finds by name is gone. */
  const voids: string[] = [];
  /** Code faults — the same on every park: fixed at cause, never searched around. */
  const code: string[] = [];
  /** Faults a park's own decisions made — a different restart can clear them. */
  const decisions: string[] = [];

  const physics = park.world.physics;
  physics.flush();
  const zones = park.world.interactZones();

  const towers = CASTLE_TOWERS.filter((t) => t.name.startsWith('tower-body-'));
  if (towers.length === 0) {
    voids.push(
      'CASTLE_TOWERS publishes no tower bodies, so this check measured ' +
        'nothing at all. It has stopped covering the castle rather than passing.',
    );
    return { said, voids, code, decisions };
  }
  const first = towers[0] as (typeof towers)[number];

  // The park's own edge would stop a march before any stone did; this check is
  // about the masonry, not the boundary. Lifted here, put back in `finally`.
  const edge: { setEnabled(on: boolean): void }[] = [];
  physics.world.forEachCollider((c) => {
    if (physics.infoOf(c)?.what === 'park edge (not drawn)') edge.push(c);
  });
  for (const c of edge) c.setEnabled(false);
  physics.stepWorld();
  const walker = new Walker(physics, 'check:castle-towers probe');
  try {

  /**
   * **Her feet on the floor at (x, z)**: her body dropped from a metre and a
   * half over the ground lands within three metres, clear where it starts —
   * or `null`, where the start is inside something (the castle's own plinth,
   * on a bearing that starts in it) and there is no floor to start a walk on.
   */
  const floorAt = (x: number, z: number): number | null =>
    physics.floorBelow(HER, x, terrainHeight(x, z) + 1.5, z, 3, { people: false })?.y ?? null;

  /** What a march found: how near her feet came to the target in plan, and her body to the drawn stone. */
  interface Approach {
    /** Closest her feet came to (tx, tz) in plan, metres. */
    readonly closest: number;
    /** Least gap between her body and the watched solid (negative: she was in it), metres; `Infinity` unwatched. */
    readonly gap: number;
    /** Her middle was ever inside the watched solid. */
    readonly inside: boolean;
  }

  /**
   * Walks her at (tx, tz) from `from` m out, a stride a frame, watching her
   * body against `stone` (a drawn solid's collider) if given; `null` with no
   * floor to start on.
   */
  const marchAt = (
    tx: number,
    tz: number,
    bearing: number,
    step: number,
    from: number,
    stone?: Collider,
  ): Approach | null => {
    const sx = tx + Math.sin(bearing) * from;
    const sz = tz + Math.cos(bearing) * from;
    const y = floorAt(sx, sz);
    if (y === null) return null;
    walker.body.place(sx, y, sz);
    let closest = Infinity;
    let gap = Infinity;
    let inside = false;
    for (let travelled = 0; travelled < from + 4; travelled += step) {
      walker.step(-Math.sin(bearing) * step, -Math.cos(bearing) * step);
      const feet = walker.feet;
      closest = Math.min(closest, Math.hypot(feet.x - tx, feet.z - tz));
      if (stone) {
        const contact = stone.contactCollider(walker.body.collider, 0.5);
        if (contact) gap = Math.min(gap, gapTo(stone, contact.distance));
        if (stone.containsPoint({ x: feet.x, y: feet.y + HER.height / 2, z: feet.z })) inside = true;
      }
    }
    return { closest, gap, inside };
  };

  /**
   * **How far her body is from `stone`, by a contact's distance — believed,
   * when it says she is in the stone, only if she is.** Against a triangle
   * mesh the contact can be measured from a triangle's far side: at an edge of
   * the turret's mesh, a march whose feet moved a centimetre a frame read
   * +0.0101, -0.0101 and +0.0104 m on three frames running, the middle one with
   * its normal reversed — a skin clear of the stone on all three, and her
   * march at it held there. So a negative distance stands only if her body
   * meets the stone's surface; a reading of the other side's is its size.
   */
  const gapTo = (solid: Collider, distance: number): number => {
    if (distance >= 0) return distance;
    const body = walker.body.collider;
    return solid.intersectsShape(body.shape, body.translation(), body.rotation()) ? distance : -distance;
  };

  const BEARINGS = 48;
  const STEPS = [0.05, PLAYER_LONGEST_STEP] as const;
  /** Every walk with a floor to start on, folded: closest in plan, least gap to `stone`, and how many walked. */
  const sweep = (tx: number, tz: number, from: number, stone?: Collider): Approach & { readonly walked: number } => {
    let closest = Infinity;
    let gap = Infinity;
    let inside = false;
    let walked = 0;
    for (let i = 0; i < BEARINGS; i += 1) {
      const bearing = (i / BEARINGS) * Math.PI * 2;
      for (const step of STEPS) {
        const got = marchAt(tx, tz, bearing, step, from, stone);
        if (got === null) continue;
        walked += 1;
        closest = Math.min(closest, got.closest);
        gap = Math.min(gap, got.gap);
        inside ||= got.inside;
      }
    }
    return { closest, gap, inside, walked };
  };

  /**
   * **Each turret's own drawn stone** (#891): the physics solid made from the
   * tower body's drawing, found as the `castle tower` solid that holds the
   * shaft's axis a few metres up, in the castle's own leaning frame. That is
   * what she must be held clear of — the drawing, not a plumb circle at its
   * foot (the old engine's collider, which a leaning shaft is up to 0.5 m off
   * at her height).
   */
  const stoneOf = (tower: (typeof towers)[number]): Collider | null => {
    const axis = castleToWorld(new Vector3(tower.localX, 3, tower.localZ), new Vector3());
    let found: Collider | null = null;
    physics.world.forEachCollider((c) => {
      const info = physics.infoOf(c);
      if (info?.owner === 'castle' && info.what === 'castle tower' && c.containsPoint(axis)) found = c;
    });
    return found;
  };

  const centreX = towers.reduce((a, t) => a + t.x, 0) / towers.length;
  const centreZ = towers.reduce((a, t) => a + t.z, 0) / towers.length;

  // ---------------------------------------------------------- controls: marching
  // Known solid: the castle's own middle, from 24 m out. Known open: the
  // first turret's axis **with the castle taken out** — every solid the castle
  // owns disabled, its turrets, curtain walls, plinth and floors. The walk
  // must then reach the axis, which proves the sweep sees a missing turret and
  // that nothing that is not the castle stands there. (This replaced a march
  // across lawn 150 m out, which has no ground under it in the physics world:
  // the park's ground solid ends at the park. Taking out the turret's own
  // stone alone was tried next, and left the curtain walls and the plinth
  // that meet inside it: she stopped 0.52-0.63 m from the axis against them on
  // seeds 2, 3 and 11, which was the castle's lean on those parks, not
  // anything unnamed.)
  const positiveSweep = sweep(centreX, centreZ, 24);
  const castleSolids: Collider[] = [];
  physics.world.forEachCollider((c) => {
    if (physics.infoOf(c)?.owner === 'castle' && c.isEnabled()) castleSolids.push(c);
  });
  let negativeSweep: ReturnType<typeof sweep> | null = null;
  if (castleSolids.length > 0) {
    for (const c of castleSolids) c.setEnabled(false);
    physics.stepWorld();
    negativeSweep = sweep(first.x, first.z, 14);
    for (const c of castleSolids) c.setEnabled(true);
    physics.stepWorld();
  }
  const positive = positiveSweep.closest;
  const negative = negativeSweep?.closest ?? Infinity;
  said.push(
    `CONTROL march: known-solid castle centre stops at ${positive.toFixed(2)} m ` +
      `(${positiveSweep.walked} of ${BEARINGS * STEPS.length} walks had a floor to start on); ${first.name} with the ` +
      `castle's ${castleSolids.length} solids taken out is reached to ${negative.toFixed(2)} m of its axis (${negativeSweep?.walked ?? 0} walks)`,
  );
  if (positive < 1) {
    voids.push(
      `the control march at the castle's own solid centre reached ${positive.toFixed(2)} m — this ` +
        'check is not consulting the physics world, so every tower result below is meaningless',
    );
  }
  if (negative > 0.5) {
    voids.push(
      `the control march at ${first.name} with the castle taken out stopped ${negative.toFixed(2)} m from ` +
        'its axis — something that is not the castle is blocking this probe, or the castle has no solids, ' +
        'so a "solid" verdict would be an artefact',
    );
  }

  // ------------------------------------------------- 1. every turret is solid
  // **Restated for physics (#891).** The old clause held her body off a plumb
  // circle at the turret's foot, `radiusBottom + PLAYER_RADIUS` from the axis,
  // because that circle *was* the turret's collider. The turret's solid is its
  // drawing now — a leaning 16-sided shaft — so what must be true is that her
  // body never goes into that drawing: her middle never inside it (she walks
  // into the turret) and her body never more than 1 cm into its stone (the
  // old clause's own 0.01 m). Her closest approach to the plumb axis is
  // printed for comparison, and is no longer the measure.
  let solidChecked = 0;
  const walkedPer: string[] = [];
  for (const tower of towers) {
    const stone = stoneOf(tower);
    if (!stone) {
      voids.push(
        `${tower.name}: no 'castle tower' solid in the physics world holds its axis — the turret ` +
          'was never made solid from its drawing, or this check cannot find it',
      );
      continue;
    }
    const { closest, gap, inside, walked } = sweep(tower.x, tower.z, 14, stone);
    solidChecked += 1;
    walkedPer.push(`${tower.name} ${walked} walks, body ${gap.toFixed(3)} m off the drawn stone at closest, feet ${closest.toFixed(2)} m from the plumb axis`);
    // Bearings that start inside the castle have no floor to start on. Most
    // must have one, or the sweep is not looking at the turret from round it.
    if (walked < (BEARINGS * STEPS.length) / 3) {
      voids.push(
        `only ${walked} of ${BEARINGS * STEPS.length} walks at ${tower.name} had a floor to start on — ` +
          'the sweep is not looking at the turret from round it',
      );
    }
    if (inside) {
      code.push(
        `${tower.name} at (${tower.x.toFixed(2)}, ${tower.z.toFixed(2)}) is not solid: a ` +
          `player-sized body marched at it from ${BEARINGS} bearings got her middle inside its drawn ` +
          'stone. She walks into the turret and comes out the other side (Shell.ts, the castle tower solid as drawn)',
      );
    } else if (gap < -0.01) {
      code.push(
        `${tower.name} lets a child ${(-gap).toFixed(2)} m into its drawn stone — her body should be held ` +
          'clear of it',
      );
    }
  }
  said.push(
    `${solidChecked} turrets marched at from ${BEARINGS} bearings x ${STEPS.length} strides ` +
      `(${STEPS.map((s) => s.toFixed(2)).join(' m, ')} m): ${walkedPer.join('; ')}`,
  );

  // --------------------------- 2. solidity has cost nobody a place to stand
  const forbidden = (x: number, z: number): { name: string; gap: number } | null => {
    for (const t of towers) {
      const limit = t.radiusBottom + PLAYER_RADIUS;
      const d = Math.hypot(x - t.x, z - t.z);
      if (d < limit) return { name: t.name, gap: limit - d };
    }
    return null;
  };

  const controlInside = forbidden(first.x, first.z);
  const controlOutside = forbidden(first.x + 30, first.z + 30);
  said.push(
    `CONTROL stand spots: a point on ${first.name}'s axis reads ` +
      `${controlInside ? 'forbidden' : 'CLEAR'}; one 30 m away reads ` +
      `${controlOutside ? 'FORBIDDEN' : 'clear'}`,
  );
  if (!controlInside || controlOutside) {
    voids.push(
      'the stand-spot containment test is not measuring what it claims — "no stand spot blocked" ' +
        'below would mean only that the predicate never fires',
    );
  }

  let blocked = 0;
  let nearest = { id: '(none)', clearance: Infinity };
  for (const zone of zones) {
    const hit = forbidden(zone.standX, zone.standZ);
    if (hit) {
      blocked += 1;
      decisions.push(
        `"${zone.id}" invites a child to stand at (${zone.standX.toFixed(2)}, ` +
          `${zone.standZ.toFixed(2)}), ${hit.gap.toFixed(2)} m inside ${hit.name}'s collider — ` +
          'solidity must never cost a doorway, a stand spot or a seat (CLAUDE.md)',
      );
    }
    for (const t of towers) {
      const clearance =
        Math.hypot(zone.standX - t.x, zone.standZ - t.z) - (t.radiusBottom + PLAYER_RADIUS);
      if (clearance >= 0 && clearance < nearest.clearance) nearest = { id: zone.id, clearance };
    }
  }
  said.push(
    `${zones.length} interact zones checked, ${blocked} blocked; closest surviving stand spot ` +
      `"${nearest.id}" at ${nearest.clearance === Infinity ? 'n/a' : nearest.clearance.toFixed(2) + ' m'} clear`,
  );

  // ------------------------------- 3. the castle's own doorway is still open
  /**
   * Walks a player-sized body from (fromX, fromZ) towards (tx, tz), **re-aiming
   * at the target every stride**, as tap-to-move's seek does; the closest it got.
   *
   * It used to aim once and march blind, which measured whether one straight
   * line was clear rather than whether she could get there: on seed 1 (restart
   * 6, shipped) the straight line to the door grazes a slide leg 7.3 m out, she
   * slid 0.63 m sideways round it and walked the rest of the way in parallel,
   * through the open door, to be scored "0.63 m short". The last stride is cut
   * to the distance left, so an unobstructed walk ends on the target rather than
   * up to half a stride either side of it.
   */
  const marchTo = (tx: number, tz: number, fromX: number, fromZ: number): number => {
    const y = floorAt(fromX, fromZ);
    if (y === null) {
      throw new Error(
        `check:castle-towers: no floor to start the doorway march on at (${fromX.toFixed(2)}, ${fromZ.toFixed(2)})`,
      );
    }
    walker.body.place(fromX, y, fromZ);
    const feet = walker.feet;
    const total = Math.hypot(tx - fromX, tz - fromZ) || 1;
    let closest = Math.hypot(feet.x - tx, feet.z - tz);
    for (let travelled = 0; travelled < total + 4; travelled += PLAYER_LONGEST_STEP) {
      const left = Math.hypot(tx - feet.x, tz - feet.z);
      if (left < 1e-6) break;
      const stride = Math.min(PLAYER_LONGEST_STEP, left);
      walker.step(((tx - feet.x) / left) * stride, ((tz - feet.z) / left) * stride);
      closest = Math.min(closest, Math.hypot(feet.x - tx, feet.z - tz));
    }
    return closest;
  };

  const castleDoor = zones.find((z) => z.id === 'frontDoor');
  if (!castleDoor) {
    // Not "assert nothing and pass": the castle has a front door, so failing to
    // find it means this clause has silently stopped covering what it exists for.
    voids.push(
      'the `frontDoor` interact zone is missing from the built park, so the doorway clause ' +
        'asserted nothing — find what it is called now rather than deleting this clause',
    );
  } else {
    const { standX, standZ } = castleDoor;
    // **Straight out through the door, from the edge of the castle's own
    // ground.** The door's outward line is the zone's own: from where she stands
    // inside the threshold to the chip out on the steps.
    //
    // This march used to start 20 m out along the line from the castle's centre,
    // which put its first metres on open lawn, past the castle's `boundingRadius`
    // — ground the scatter builders own and are right to use. On seed 2 (restart
    // 0, the shipped park) it stalled at (-42.64, 48.48) on a knee-high garden
    // wall and a fairy-light pole about 25 m from the building anchor, and
    // reported the door "18.67 m short": a child walks round a wall on the lawn;
    // the door was open. Whether she can get from the park gate to this door at
    // all is `check:park`'s `route.unreachable` (the front door is one of its
    // destinations), an acceptance measure. What this clause owns is narrower —
    // that making the turrets solid did not shut the doorway — so it walks only
    // the castle's own ground: from where the building anchor's
    // `boundingRadius` (which every scatter builder keeps out of) crosses the
    // door's line, straight in.
    const building = PARK_LAYOUT.entries.get('building');
    if (!building) throw new Error("check:castle-towers: the park layout has no 'building' entry");
    const outLen = Math.hypot(castleDoor.x - standX, castleDoor.z - standZ) || 1;
    const outX = (castleDoor.x - standX) / outLen;
    const outZ = (castleDoor.z - standZ) / outLen;
    // |stand + t·out − anchor| = boundingRadius, the far root.
    const relX = standX - building.x;
    const relZ = standZ - building.z;
    const along = relX * outX + relZ * outZ;
    const disc = along * along - (relX * relX + relZ * relZ - building.boundingRadius ** 2);
    const approach = disc > 0 ? -along + Math.sqrt(disc) : NaN;
    if (!(approach > 0)) {
      throw new Error(
        `check:castle-towers: the front door's stand spot (${standX.toFixed(2)}, ${standZ.toFixed(2)}) ` +
          `is not inside the building's ${building.boundingRadius} m bounding circle — the doorway march has no start`,
      );
    }
    // **Where on that line she can stand to set off**: the outermost point, a
    // quarter metre at a time, never nearer the door than a metre past its chip
    // on the steps. On seed 2 (restart 4) the ginormous slide crossed the door's
    // line 1.3 m up from 8.7 m out to past the bounding circle, so the march's
    // first footing had no room for her, the march threw, and the throw — read
    // as a broken instrument — stopped the whole build:parks run. Nowhere to
    // stand on the castle's own approach is this park's fault, not the
    // instrument's: it is reported below as one, and a restart can clear it.
    const nearestStart = outLen + 1;
    const startOnLine = (baseX: number, baseZ: number): { x: number; z: number; out: number } | null => {
      for (let out = approach; out >= nearestStart; out -= 0.25) {
        const x = baseX + outX * out;
        const z = baseZ + outZ * out;
        if (floorAt(x, z) !== null) return { x, z, out };
      }
      return null;
    };
    const doorStart = startOnLine(standX, standZ);
    if (!doorStart) {
      decisions.push(
        `nowhere on the castle's own ground in front of its door can a child stand: the door's line from ` +
          `${approach.toFixed(2)} m out (the building's bounding circle) to ${nearestStart.toFixed(2)} m out has ` +
          `no floor with room for her over it`,
      );
    }
    const doorReach = doorStart ? marchTo(standX, standZ, doorStart.x, doorStart.z) : Infinity;
    // The control aims at the same depth, 7 m along the facade — solid wall.
    // It must be at the door's own depth: offsetting along the outward normal
    // too puts the target clear of the wall plane, and the probe's correct stop
    // at the stone then reads as a penetration. That mistake was made and caught
    // by this very control.
    //
    // Either side of the door, whichever has a floor to start the walk on: on
    // seed 9 (restart 8) the ginormous slide stands over the start 7 m to the
    // door's right, and a walk with nowhere to start is no control at all. And
    // a metre either way along the facade if neither does: on seed 11 (restart
    // 23) a Sky Cruiser pylon stood on the start 7 m to the left and the start
    // 7 m to the right had no floor a body could be let down onto, so the
    // control voided and stopped the solve. The wall is as solid a metre over,
    // and if it were not, the march would reach its target and void below.
    // Its start is found the same way as the door's own, inward along its line.
    let wallReach: number | null = null;
    let wallSide = 0;
    let wallFrom = 0;
    for (const side of [7, -7, 6, -6, 8, -8]) {
      const sideX = standX - outZ * side;
      const sideZ = standZ + outX * side;
      const start = startOnLine(sideX, sideZ);
      if (!start) continue;
      wallReach = marchTo(sideX, sideZ, start.x, start.z);
      wallSide = side;
      wallFrom = start.out;
      break;
    }
    said.push(
      `CONTROL doorway: solid facade ${wallSide.toFixed(0)} m along, marched from ${wallFrom.toFixed(2)} m out, stops ` +
        `${wallReach === null ? '(no floor to start on either side)' : `${wallReach.toFixed(2)} m`} short; the door ` +
        `itself lets a child to ${doorReach.toFixed(2)} m of her stand spot, marched ` +
        `${doorStart ? `${doorStart.out.toFixed(2)} m` : '(nowhere to start)'} in (the building's ` +
        `${building.boundingRadius} m bounding circle is ${approach.toFixed(2)} m out)`,
    );
    if (wallReach === null) {
      voids.push(
        `the control march at solid facade has no floor to start on 6, 7 or 8 m either side of the door, ` +
          `anywhere from ${approach.toFixed(2)} to ${nearestStart.toFixed(2)} m out — the doorway result cannot be trusted`,
      );
    } else if (wallReach < 0.5) {
      voids.push(
        `the control march at solid facade reached ${wallReach.toFixed(2)} m of its target — the ` +
          'doorway result cannot be trusted',
      );
    }
    if (doorStart && doorReach > PLAYER_RADIUS) {
      decisions.push(
        `the castle's front door is not reachable: a player-sized body stopped ` +
          `${doorReach.toFixed(2)} m short of where she is invited to stand`,
      );
    }
  }
  } finally {
    walker.dispose();
    for (const c of edge) c.setEnabled(true);
    physics.stepWorld();
  }
  return { said, voids, code, decisions };
}
