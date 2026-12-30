import { BoxGeometry, CircleGeometry, Curve, EllipseCurve, Group, Mesh, TubeGeometry, Vector3 } from 'three';
import type { Physics } from '../../physics/Physics';
import { interiorMaterial } from '../building/parts';
import { DOOR_HALF, WALL_HALF_DEPTH } from '../hotel/layout';
import { cornerClosedSpans, segmentsMinusGaps } from '../wallRuns';
import type { PortalBand } from '../tapSpacing';
import { PALETTE } from '../../core/palette';
import { whitens } from '../lyingSnow';
import { buildDoorFrame, doorFrameSolid, drawnClearOfFrame, type DoorFrameKit, type PlacedDoorFrame } from '../../art/models/doorFrames';
import { solid, decal, groundMaterial, toonMaterial } from '../../art/style/materials';
import {
  REPTILE_ARCH_WIDTH,
  REPTILE_BACK_WALL_ALONG,
  REPTILE_DOOR_BAND_OUTER,
  REPTILE_DOOR_X,
  REPTILE_EXIT_BAND_Z,
  REPTILE_FORECOURT_RADIUS,
  REPTILE_HALF_X,
  REPTILE_HALF_Z,
  REPTILE_HOUSE_FLOOR_Y,
  REPTILE_HOUSE_ORIGIN_X,
  REPTILE_HOUSE_ORIGIN_Z,
  REPTILE_TAIL_BEARING_OFFSET,
  REPTILE_TAIL_REACH,
  REPTILE_WALL_HEIGHT,
  type LocalPoint,
} from './layout';

/**
 * **The Reptile House's two shells.**
 *
 * The hall is a hotel room in shape — `Hotel.buildRoomShell`, copied with the
 * reptile house's own numbers: a floor slab, four walls per `wallRuns.ts`
 * minus the south doorway, each span drawn as one box and solid as drawn, the
 * south and east walls hidden (not shortened) so the fixed iso camera can see
 * in. The exterior (`ReptileHouse`) is solid as drawn: Sunny's own triangles,
 * the mouth's bore through her head the one way in.
 */

/** The hall's inner wall faces. */
export const REPTILE_INNER_X = REPTILE_HALF_X - WALL_HALF_DEPTH;
export const REPTILE_INNER_Z = REPTILE_HALF_Z - WALL_HALF_DEPTH;

/** How far the hall's floor plate reaches past the walls' middle line, metres: the plate is `2 × (half + this)` across. The ceiling covers the plate. */
export const REPTILE_FLOOR_APRON = 0.6;

/**
 * The solid's name of each of the three greenhouse ribs over the hall — the one owner of the name: the ribs are made with it here and the hall's
 * ceiling (`world/reptileHouse/hall.ts`) is allowed through them by it (`CeilingPlan.outOfReach`).
 */
export const REPTILE_RIB_SOLID = 'reptile hall rib';

/** The south doorway's clear gap along X. */
export function reptileDoorGap(): readonly [number, number] {
  return [REPTILE_DOOR_X - DOOR_HALF, REPTILE_DOOR_X + DOOR_HALF];
}

/** The exit band on the south wall — crossing it is leaving. World metres. */
export function reptileExitBand(): PortalBand {
  // `along` is the walk's own direction — out through the south wall, +Z —
  // so the band is 1.2 m deep and the doorway's width across.
  return {
    what: "the Reptile House's exit",
    centreX: REPTILE_HOUSE_ORIGIN_X + REPTILE_DOOR_X,
    centreZ: REPTILE_HOUSE_ORIGIN_Z + REPTILE_EXIT_BAND_Z,
    halfAlong: 0.6,
    halfAcross: DOOR_HALF + 0.4,
    yaw: 0,
    y: REPTILE_HOUSE_FLOOR_Y,
  };
}

/**
 * The facade's own frame, wherever it stands: `along` runs out through the
 * door, `across` it, with the building's centre at (x, z).
 */
export interface FacadeFrame {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

export function facadeToWorld(frame: FacadeFrame, along: number, across: number): { x: number; z: number } {
  return {
    x: frame.x + Math.sin(frame.yaw) * along + Math.sin(frame.yaw + Math.PI / 2) * across,
    z: frame.z + Math.cos(frame.yaw) * along + Math.cos(frame.yaw + Math.PI / 2) * across,
  };
}

/** The inverse of {@link facadeToWorld}: a world plan point in the facade's own `along`/`across`. */
export function worldToFacade(frame: FacadeFrame, x: number, z: number): { along: number; across: number } {
  const dx = x - frame.x;
  const dz = z - frame.z;
  return {
    along: Math.sin(frame.yaw) * dx + Math.cos(frame.yaw) * dz,
    across: Math.sin(frame.yaw + Math.PI / 2) * dx + Math.cos(frame.yaw + Math.PI / 2) * dz,
  };
}

/**
 * The front door's walk-through band, from the back wall out to the doormat.
 * Its `y` is the floor it sits on (`PortalBand.y`, the same-storey test),
 * `levelAt` its middle: the ground there in the park. It was a constant 0, the
 * forecourt's floor, while the park's reptile house stands on the sphere 8 m
 * and more below that — so every same-storey test in the park put its door on
 * another storey, and a run-and-jump landing in the mouth (which takes her in,
 * `bandWalkedThrough` being in plan) was censused as a place she could not get
 * back from (check:solids clause 4, 11 Dec 2026).
 */
export function reptileEntryBand(frame: FacadeFrame, levelAt: (x: number, z: number) => number): PortalBand {
  const centreAlong = (REPTILE_BACK_WALL_ALONG + REPTILE_DOOR_BAND_OUTER) / 2;
  const centre = facadeToWorld(frame, centreAlong, 0);
  return {
    what: "the Reptile House's front door",
    centreX: centre.x,
    centreZ: centre.z,
    halfAlong: (REPTILE_DOOR_BAND_OUTER - REPTILE_BACK_WALL_ALONG) / 2,
    halfAcross: REPTILE_ARCH_WIDTH / 2,
    yaw: frame.yaw,
    y: levelAt(centre.x, centre.z),
    ownZoneId: 'reptile-entrance',
  };
}

/** Where the tail signpost's base stands, in the facade's frame. */
export function reptileTailBase(frame: FacadeFrame): { x: number; z: number } {
  const bearing = frame.yaw + (REPTILE_TAIL_BEARING_OFFSET * Math.PI) / 180;
  return { x: frame.x + Math.sin(bearing) * REPTILE_TAIL_REACH, z: frame.z + Math.cos(bearing) * REPTILE_TAIL_REACH };
}

/** The mouth's lips either side of the bore, across. */
const JAMB_HALF = 0.3;
/**
 * The doorway strip, `|across|` under this: the bore and the lips either side
 * of it. `reptileHouseLowDiscs` leaves the strip alone, so the mouth's reach
 * (`REPTILE_LIPS_REACH`, where the park's doormat is placed from) is measured
 * off the lips and the cheeks beside them, not off the open bore.
 */
export const REPTILE_JAMB_STRIP = REPTILE_ARCH_WIDTH / 2 + 2 * JAMB_HALF;

/** How tall the forecourt's undrawn edge stands: over a jump's apex and a step, so no jump clears it. */
const FORECOURT_EDGE_HEIGHT = 4;

/**
 * **The forecourt lawn** — a flat disc the building stands on while the park
 * has no plot for it, with a paved spur from the door and the tongue doormat
 * on it. The lawn is solid as drawn, which is what makes it walkable: off the
 * park there is no ground under it.
 */
export function buildForecourt(root: Group, physics: Physics, originX: number, originZ: number, frame: FacadeFrame): void {
  const lawn = new Mesh(new CircleGeometry(REPTILE_FORECOURT_RADIUS, 48), groundMaterial(PALETTE.grass));
  whitens(lawn);
  lawn.rotation.x = -Math.PI / 2; // flat-ok: the forecourt lawn on its flat plate; the reptile house is its own flat space at x 600, floor y 0, off the sphere
  lawn.receiveShadow = true;
  lawn.name = 'reptile-forecourt-lawn';
  root.add(lawn);
  // She stands on the lawn she sees (#891).
  physics.solid(lawn, 'mesh', 'reptile forecourt lawn');
  // **Its edge holds her on it.** The lawn is a disc in its own space with
  // nothing round it, and the space's play bounds were the old engine's; a
  // ring of walls just past the grass, not drawn, is what stops her walking
  // off into the sky now (#891). Only on a park with no plot for the house.
  const EDGE_SEGMENTS = 48;
  const edgeHalf = (Math.PI * (REPTILE_FORECOURT_RADIUS + 0.5)) / EDGE_SEGMENTS + 0.05;
  for (let i = 0; i < EDGE_SEGMENTS; i += 1) {
    const angle = ((i + 0.5) / EDGE_SEGMENTS) * Math.PI * 2;
    const r = REPTILE_FORECOURT_RADIUS + 0.5;
    const desc = physics.R.ColliderDesc.cuboid(0.5, FORECOURT_EDGE_HEIGHT / 2, edgeHalf)
      .setTranslation(originX + Math.sin(angle) * r, REPTILE_HOUSE_FLOOR_Y + FORECOURT_EDGE_HEIGHT / 2, originZ + Math.cos(angle) * r)
      .setRotation({ x: 0, y: Math.sin(angle / 2), z: 0, w: Math.cos(angle / 2) });
    physics.addStatic(desc, 'reptile forecourt edge (not drawn)');
  }

  // The spur: from under the mouth out to the lawn's edge, in the facade's frame.
  const spurFrom = REPTILE_DOOR_BAND_OUTER - 1;
  const spurTo = REPTILE_FORECOURT_RADIUS - 1;
  const spur = new Mesh(new BoxGeometry(3.4, 0.04, spurTo - spurFrom), toonMaterial(PALETTE.pathSand));
  spur.receiveShadow = true;
  const mid = facadeToWorld(frame, (spurFrom + spurTo) / 2, 0);
  spur.position.set(mid.x - originX, 0.02, mid.z - originZ);
  spur.rotation.y = frame.yaw;
  spur.name = 'reptile-forecourt-spur';
  root.add(spur);
  // The doormat is Sunny's tongue, part of the exterior kit (`rh-tongue`):
  // it lolls out of the mouth over the plinth's edge onto this paving.
}

/**
 * The hall's floor plate, walls and rib arches, in `root` (at the hall origin).
 */
export function buildHallShell(root: Group, physics: Physics): void {
  const floor = solid(
    new Mesh(
      new BoxGeometry((REPTILE_HALF_X + REPTILE_FLOOR_APRON) * 2, 0.5, (REPTILE_HALF_Z + REPTILE_FLOOR_APRON) * 2),
      interiorMaterial(PALETTE.pathSand, 0.72),
    ),
  );
  floor.position.set(0, -0.25, 0);
  floor.name = 'reptile.floor';
  root.add(floor);
  // She stands on the floor she sees (#891).
  physics.solid(floor, 'mesh', 'reptile hall floor');

  const sides = [
    { side: 'north', x1: -REPTILE_HALF_X, z1: -REPTILE_HALF_Z, x2: REPTILE_HALF_X, z2: -REPTILE_HALF_Z, hidden: false },
    { side: 'south', x1: -REPTILE_HALF_X, z1: REPTILE_HALF_Z, x2: REPTILE_HALF_X, z2: REPTILE_HALF_Z, hidden: true },
    { side: 'west', x1: -REPTILE_HALF_X, z1: -REPTILE_HALF_Z, x2: -REPTILE_HALF_X, z2: REPTILE_HALF_Z, hidden: false },
    { side: 'east', x1: REPTILE_HALF_X, z1: -REPTILE_HALF_Z, x2: REPTILE_HALF_X, z2: REPTILE_HALF_Z, hidden: true },
  ] as const;
  const wallMaterial = interiorMaterial(PALETTE.buildingWall, 0.7);
  const height = REPTILE_WALL_HEIGHT;
  for (const { side, x1, z1, x2, z2, hidden } of sides) {
    const along = side === 'north' || side === 'south' ? 'x' : 'z';
    const from = along === 'x' ? x1 : z1;
    const to = along === 'x' ? x2 : z2;
    const gaps: (readonly [number, number])[] = side === 'south' ? [reptileDoorGap()] : [];
    const spans = segmentsMinusGaps(from, to, gaps);
    // North and south take the corners; east and west stop short of them by
    // the same depth, so no two wall boxes share a corner column — the
    // hotel's butting walls run the full extent and their tops meet the
    // corner-closed walls' tops in one plane, which the coplanar sweep reports.
    const cornered =
      along === 'x'
        ? cornerClosedSpans(spans, from, to, WALL_HALF_DEPTH)
        : spans.map(([a, b]): [number, number] => [a <= from + 1e-6 ? a + WALL_HALF_DEPTH : a, b >= to - 1e-6 ? b - WALL_HALF_DEPTH : b]);
    // The south wall is drawn back from the way out by the doorway frame's
    // posts, which stand where its ends were (`doorFrames.ts`).
    const drawn = side === 'south' ? drawnClearOfFrame(cornered, reptileDoorGap(), 'reptile') : cornered;
    for (const [index, [a, b]] of spans.entries()) {
      if (b - a < 0.05) continue;
      const [drawnA, drawnB] = drawn[index] ?? [a, b];
      const length = drawnB - drawnA;
      const mid = (drawnA + drawnB) / 2;
      const wall = solid(
        new Mesh(
          along === 'x'
            ? new BoxGeometry(length, height, WALL_HALF_DEPTH * 2)
            : new BoxGeometry(WALL_HALF_DEPTH * 2, height, length),
          wallMaterial,
        ),
      );
      wall.name = 'reptile.wall';
      wall.position.set(along === 'x' ? mid : x1, height / 2, along === 'x' ? z1 : mid);
      // Hidden, not shortened: the collider below is the same either way.
      if (hidden) wall.visible = false;
      root.add(wall);
      // The drawn span is solid; the doorway frame's posts beside the gap are
      // `doorFrames.ts`'s own solid.
      physics.solid(wall, 'box', 'reptile hall wall');
    }
  }

  // Three greenhouse ribs overhead. In the old engine scenery with no collider
  // (their lowest points are inside the walls and the arch itself clears the
  // tallest hat twice over); drawn, so solid as drawn (#891), which only a
  // jet-pack flier ever meets.
  for (const x of [-12, 0, 12]) {
    const curve = new EllipseCurve(0, 0, REPTILE_HALF_Z, 7, 0, Math.PI, false, 0);
    const points = curve.getPoints(24).map((p) => new Vector3(x, p.y, p.x));
    const rib = decal(new Mesh(new TubeGeometry(new RibCurve(points), 24, 0.12, 8, false), toonMaterial(PALETTE.liftFrame)));
    rib.name = 'reptile.rib';
    root.add(rib);
    physics.solid(rib, 'mesh', REPTILE_RIB_SOLID);
  }
}

/**
 * **The way out's doorway frame** (Jim, 11 Nov 2026): mossy stone and a snake
 * round the south gap, so the exit in the hidden wall can be seen. Stood with
 * the hall's furnishings, when its kit is here.
 */
export function standHallExitFrame(root: Group, physics: Physics, frames: DoorFrameKit): PlacedDoorFrame {
  const [doorMin, doorMax] = reptileDoorGap();
  const frame = buildDoorFrame(frames, 'reptile', { minX: doorMin, maxX: doorMax, z: REPTILE_HALF_Z, floorY: 0 });
  root.add(frame.group);
  return { frame, solid: doorFrameSolid(physics, frame), originX: REPTILE_HOUSE_ORIGIN_X, originZ: REPTILE_HOUSE_ORIGIN_Z, originY: REPTILE_HOUSE_FLOOR_Y };
}

/** A polyline the rib tube follows. */
class RibCurve extends Curve<Vector3> {
  private readonly points: readonly Vector3[];

  constructor(points: readonly Vector3[]) {
    super();
    this.points = points;
  }

  override getPoint(t: number, target = new Vector3()): Vector3 {
    const scaled = t * (this.points.length - 1);
    const index = Math.min(this.points.length - 2, Math.floor(scaled));
    const f = scaled - index;
    const a = this.points[index]!;
    const b = this.points[index + 1]!;
    return target.copy(a).lerp(b, f);
  }
}

/** Hall-local → world. */
export function hallToWorld(point: LocalPoint): { x: number; z: number } {
  return { x: REPTILE_HOUSE_ORIGIN_X + point.x, z: REPTILE_HOUSE_ORIGIN_Z + point.z };
}
