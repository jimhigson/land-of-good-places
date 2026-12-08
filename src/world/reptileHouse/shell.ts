import { BoxGeometry, CircleGeometry, Curve, EllipseCurve, Group, Mesh, TubeGeometry, Vector3 } from 'three';
import type { CollisionWorld, WallCollider } from '../Collision';
import type { MovingPlatform, WalkSurfaces } from '../building/surfaces';
import { interiorMaterial } from '../building/parts';
import { Plate } from '../hotel/place';
import { DOOR_HALF, WALL_HALF_DEPTH } from '../hotel/layout';
import { cornerClosedSpans, segmentsMinusGaps } from '../wallRuns';
import type { PortalBand } from '../tapSpacing';
import { groundRadiusAt, solidInFrame, yAtRadius } from '../terrain';
import { SPACE_GARDEN, spaceAt } from '../spaces';
import { reptileHouseDrawnTopAt, reptileHouseTopInSector, reptileHouseTopOver } from '../../art/models/reptileHouseAssets';
import { PALETTE } from '../../core/palette';
import { buildDoorFrame, drawnClearOfFrame, registerDoorFrameSolids, type PlacedDoorFrame } from '../../art/models/doorFrames';
import { solid, decal, softMaterial, toonMaterial } from '../../art/style/materials';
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
  REPTILE_SHELL_RADIUS,
  REPTILE_TAIL_BASE_RADIUS,
  REPTILE_TAIL_BEARING_OFFSET,
  REPTILE_TAIL_REACH,
  REPTILE_WALL_HEIGHT,
  type LocalPoint,
} from './layout';

/**
 * **The Reptile House's two shells.**
 *
 * The hall is a hotel room in shape — `Hotel.buildRoomShell`, copied with the
 * reptile house's own numbers: one floor `Plate` via `WalkSurfaces`, four
 * walls per `wallRuns.ts` minus the south doorway, each solid span drawn as
 * one box and registered as one `addWall`, the south and east walls hidden
 * (not shortened) so the fixed iso camera can see in. The exterior is a closed
 * 16-gon of chords at `REPTILE_SHELL_RADIUS` with one aperture, jambs and a
 * back wall — `registerTowerCollision`'s geometry-not-trimmed-angles rule.
 */

/** The hall's inner wall faces. */
export const REPTILE_INNER_X = REPTILE_HALF_X - WALL_HALF_DEPTH;
export const REPTILE_INNER_Z = REPTILE_HALF_Z - WALL_HALF_DEPTH;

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

/** The front door's walk-through band, from the back wall out to the doormat. */
export function reptileEntryBand(frame: FacadeFrame): PortalBand {
  const centreAlong = (REPTILE_BACK_WALL_ALONG + REPTILE_DOOR_BAND_OUTER) / 2;
  const centre = facadeToWorld(frame, centreAlong, 0);
  return {
    what: "the Reptile House's front door",
    centreX: centre.x,
    centreZ: centre.z,
    halfAlong: (REPTILE_DOOR_BAND_OUTER - REPTILE_BACK_WALL_ALONG) / 2,
    halfAcross: REPTILE_ARCH_WIDTH / 2,
    yaw: frame.yaw,
    y: 0,
    ownZoneId: 'reptile-entrance',
  };
}

/** Where the tail signpost's base stands, in the facade's frame. */
export function reptileTailBase(frame: FacadeFrame): { x: number; z: number } {
  const bearing = frame.yaw + (REPTILE_TAIL_BEARING_OFFSET * Math.PI) / 180;
  return { x: frame.x + Math.sin(bearing) * REPTILE_TAIL_REACH, z: frame.z + Math.cos(bearing) * REPTILE_TAIL_REACH };
}

const SHELL_SIDES = 16;
const SHELL_HALF_THICKNESS = 0.3;
const JAMB_HALF = 0.3;
/**
 * The jambs' centrelines: their inner faces lie **on** the bore's drawn walls
 * — `REPTILE_ARCH_WIDTH / 2` out, plus their own half-thickness. The first cut
 * put the centreline 0.05 past the bore, so the collider stood 0.25 m inside
 * the drawn opening on each side: a child walking the edge of the mouth
 * bumped air (the solidity review, 2 October 2026).
 */
const JAMB_ACROSS = REPTILE_ARCH_WIDTH / 2 + JAMB_HALF;
/**
 * The doorway strip the jambs own, `|across|` under this: the bore and the
 * lips either side of it. `reptileHouseLowDiscs` leaves the strip alone so no
 * mesh-derived disc lands in the doorway.
 */
export const REPTILE_JAMB_STRIP = JAMB_ACROSS + JAMB_HALF;

/**
 * **The exterior's collision: a closed ring with one hole in it.** Fifteen
 * chords of the 16-gon, two stubs of the sixteenth either side of the
 * doorway, two jambs running out from the back wall to where the mouth's lips
 * reach (`jambReach`, measured off the mesh — not a metre further onto the
 * paving), and the back wall two metres in so a sprinting child stops on
 * something while the iris closes. Plus whatever of the dressing stands low
 * enough to meet her: the discs the caller derived from the mesh
 * (`lowDiscs` — the head's cheeks, the tail, the sign) and the tail base.
 */
export function registerReptileShellCollision(
  collision: CollisionWorld,
  frame: FacadeFrame,
  lowDiscs: readonly { x: number; z: number; radius: number }[],
  jambReach: number,
): WallCollider[] {
  const R = REPTILE_SHELL_RADIUS;
  const sector = (Math.PI * 2) / SHELL_SIDES;
  const facadeAlong = R * Math.cos(sector / 2);
  const vertexAcross = R * Math.sin(sector / 2);
  // Every wall, in the order it is registered — the fifteen chords first
  // (`walls[face - 1]` is chord `face`), so `check:reptile-house` can take
  // one out by name (`REPTILE_CHECK_OPEN_SHELL=8`) and watch the facade
  // clause go red without anyone editing this file to prove it.
  const walls: WallCollider[] = [];

  // **Every solid to the house as it is drawn** — measured off the shipped
  // mesh in the house's own metres (x across, z along), and read as a real top
  // in the collider's column (`solidInFrame`: the house leans on the sphere at
  // its own foot, as a plot does). The ring's chords and the doorway's walls
  // are the whole building's edge, sealing what is inside, so each stands to
  // the building's own top in its sector (`reptileHouseTopInSector`) — the
  // wall and the dome behind the coil, not the plinth the chord runs along.
  // The discs round the outside (the head's cheeks, the tail, the sign) stand
  // to what is drawn over each (`reptileHouseTopOver`).
  const realTop = (alongA: number, acrossA: number, alongB: number, acrossB: number, half: number, worldX: number, worldZ: number): number =>
    solidInFrame(frame.x, frame.z, worldX, worldZ, 0, reptileHouseTopOver({ x: acrossA, z: alongA }, { x: acrossB, z: alongB }, half)).top;
  const sectorTop = (alongA: number, acrossA: number, alongB: number, acrossB: number, worldX: number, worldZ: number): number =>
    solidInFrame(frame.x, frame.z, worldX, worldZ, 0, reptileHouseTopInSector(Math.atan2(acrossA, alongA), Math.atan2(acrossB, alongB))).top;

  const wall = (along1: number, across1: number, along2: number, across2: number, half: number): void => {
    const a = facadeToWorld(frame, along1, across1);
    const b = facadeToWorld(frame, along2, across2);
    const top = sectorTop(along1, across1, along2, across2, (a.x + b.x) / 2, (a.z + b.z) / 2);
    walls.push(collision.kinded('reptile house', () => collision.addWall(a.x, a.z, b.x, b.z, half, top, false, true)));
  };

  for (let face = 1; face < SHELL_SIDES; face += 1) {
    const t1 = (face - 0.5) * sector;
    const t2 = (face + 0.5) * sector;
    const a1 = frame.yaw + t1;
    const a2 = frame.yaw + t2;
    const x1 = frame.x + Math.sin(a1) * R;
    const z1 = frame.z + Math.cos(a1) * R;
    const x2 = frame.x + Math.sin(a2) * R;
    const z2 = frame.z + Math.cos(a2) * R;
    const top = sectorTop(R * Math.cos(t1), R * Math.sin(t1), R * Math.cos(t2), R * Math.sin(t2), (x1 + x2) / 2, (z1 + z2) / 2);
    walls.push(collision.kinded('reptile house', () => collision.addWall(x1, z1, x2, z2, SHELL_HALF_THICKNESS, top, false, true)));
  }
  for (const side of [-1, 1]) {
    wall(facadeAlong, side * JAMB_ACROSS, facadeAlong, side * (vertexAcross + 0.3), SHELL_HALF_THICKNESS);
    wall(REPTILE_BACK_WALL_ALONG, side * JAMB_ACROSS, jambReach, side * JAMB_ACROSS, JAMB_HALF);
  }
  wall(REPTILE_BACK_WALL_ALONG, JAMB_ACROSS, REPTILE_BACK_WALL_ALONG, -JAMB_ACROSS, 0.35);

  const tail = reptileTailBase(frame);
  const tailLocal = worldToFacade(frame, tail.x, tail.z);
  const tailTop = realTop(tailLocal.along, tailLocal.across, tailLocal.along, tailLocal.across, REPTILE_TAIL_BASE_RADIUS, tail.x, tail.z);
  collision.kinded('reptile house', () => collision.addCircle(tail.x, tail.z, REPTILE_TAIL_BASE_RADIUS, tailTop, false, true));
  for (const disc of lowDiscs) {
    const at = facadeToWorld(frame, disc.z, disc.x);
    const top = realTop(disc.z, disc.x, disc.z, disc.x, disc.radius, at.x, at.z);
    collision.kinded('reptile house', () => collision.addCircle(at.x, at.z, disc.radius, top, false, true));
  }
  return walls;
}

/** The reptile house's roof strips: about this wide, and pieces this long, so each top lies on the coil drawn over it. */
const ROOF_STRIP = 1;
const ROOF_PIECE = 2;
/** How far down from the drawn roof the roof's solid reaches: a crust, its edge below every chord's top. */
const ROOF_CRUST = 1.5;

/**
 * **The coil the park sees is somewhere to stand.**
 *
 * The ring's chords seal the hall's footprint, and once they stood to
 * `Infinity`; with real tops (17 Oct 2026) a jet pack clears the lower sectors
 * and the dome and coil over the middle had no solid, so she fell through the
 * roof she could see into a ring walled in on every side. Strips across the
 * inside of the chords, each a crust banded from `ROOF_CRUST` under the drawn
 * roof to the drawn roof (`reptileHouseDrawnTopAt`, a ray down the shipped
 * mesh in the house's own metres), one height at each end of a piece: the hall's
 * footprint is sealed from above, and she stands on the coil. Banded, so no
 * route lattice stamps them, and the mouth's bore keeps its air.
 */
export function registerReptileRoofCollision(collision: CollisionWorld, frame: FacadeFrame): void {
  // The 16-gon's inner faces: its apothem, less a chord's thickness.
  const inner = REPTILE_SHELL_RADIUS * Math.cos(Math.PI / SHELL_SIDES) - 2 * SHELL_HALF_THICKNESS;
  const strips = Math.max(1, Math.round((2 * inner) / ROOF_STRIP));
  const half = inner / strips;
  const drawnOver = (along: number, across: number): number => reptileHouseDrawnTopAt(across, along);
  collision.kinded('reptile house roof', () => {
    for (let i = 0; i < strips; i += 1) {
      const across = -inner + (2 * i + 1) * half;
      // The strip's run inside the ring, its round ends inside it too.
      const reach = Math.sqrt(Math.max(0, inner * inner - (Math.abs(across) + half) * (Math.abs(across) + half))) - half;
      if (reach <= 0) continue;
      const pieces = Math.max(1, Math.round((2 * reach) / ROOF_PIECE));
      for (let k = 0; k < pieces; k += 1) {
        const alongA = -reach + (2 * reach * k) / pieces;
        const alongB = -reach + (2 * reach * (k + 1)) / pieces;
        // Not over the mouth's bore: she walks in under it, and it is open to
        // the front, so nobody is ever shut in there.
        if (Math.abs(across) - half < REPTILE_JAMB_STRIP && alongB > REPTILE_BACK_WALL_ALONG - half) continue;
        const drawnA = drawnOver(alongA, across);
        const drawnB = drawnOver(alongB, across);
        if (drawnA <= 0 || drawnB <= 0) continue;
        const atA = facadeToWorld(frame, alongA, across);
        const atB = facadeToWorld(frame, alongB, across);
        const a = solidInFrame(frame.x, frame.z, atA.x, atA.z, drawnA - ROOF_CRUST, drawnA);
        const b = solidInFrame(frame.x, frame.z, atB.x, atB.z, drawnB - ROOF_CRUST, drawnB);
        const base = Math.min(
          solidInFrame(frame.x, frame.z, atA.x, atA.z, 0, drawnA - ROOF_CRUST).top,
          solidInFrame(frame.x, frame.z, atB.x, atB.z, 0, drawnB - ROOF_CRUST).top,
        );
        collision.addWall(a.x, a.z, b.x, b.z, half, a.top, false, true, base, false, Number.NaN, b.top);
      }
    }
  });
}

/**
 * A walkable rectangle in the facade's own frame — the plinth's top inside the
 * arch, which the aperture lets her walk up onto. `Plate` is axis-aligned, and
 * a park plot's facade can face any way.
 */
class FacadePlate implements MovingPlatform {
  readonly surfaceY: number;
  private readonly frame: FacadeFrame;
  private readonly alongFrom: number;
  private readonly alongTo: number;
  private readonly halfAcross: number;
  /** In a park plot: the plate's height as a radius over the planet's centre, at the frame. Else NaN, and the plate is flat at `surfaceY`. */
  private readonly radius: number;

  /**
   * `top` is the plate's height in the building's own metres. **In a park plot
   * the building stands on the sphere**, its origin the ground under it, leant
   * to the local up (`standInPlot`), so the plate is that far over the ground
   * there, as a radius — and its world `y` at any column is that radius, the
   * way `solidInFrame` reads a rigid group's tops.
   *
   * It was `top` as a world `y`. Out in the park the ground under a plot is
   * metres below world 0 — the sphere alone drops 9 m by 64 m out — so the
   * plinth's walkable step hung in the air over the snake's mouth: 9.65 m up
   * on seed 13, where a census run stood her on it and jumped her onto the
   * roof (17 Oct 2026).
   */
  constructor(frame: FacadeFrame, top: number, alongFrom: number, alongTo: number, halfAcross: number) {
    this.frame = frame;
    this.alongFrom = alongFrom;
    this.alongTo = alongTo;
    this.halfAcross = halfAcross;
    this.radius = spaceAt(frame.x, frame.z) === SPACE_GARDEN ? groundRadiusAt(frame.x, frame.z) + top : Number.NaN;
    this.surfaceY = Number.isNaN(this.radius) ? top : yAtRadius(frame.x, frame.z, this.radius);
  }

  surfaceYAt(x: number, z: number): number {
    if (Number.isNaN(this.radius)) return this.surfaceY;
    return yAtRadius(x, z, Math.hypot(this.radius, x - this.frame.x, z - this.frame.z));
  }

  covers(x: number, z: number): boolean {
    const dx = x - this.frame.x;
    const dz = z - this.frame.z;
    const along = dx * Math.sin(this.frame.yaw) + dz * Math.cos(this.frame.yaw);
    const across = dx * Math.sin(this.frame.yaw + Math.PI / 2) + dz * Math.cos(this.frame.yaw + Math.PI / 2);
    return along >= this.alongFrom && along <= this.alongTo && Math.abs(across) <= this.halfAcross;
  }
}

/** The plinth step inside the arch, so her feet stand on the stone she walks over. */
export function registerPlinthStep(surfaces: WalkSurfaces, frame: FacadeFrame, plinthTop: number): void {
  const facadeAlong = REPTILE_SHELL_RADIUS * Math.cos(Math.PI / SHELL_SIDES);
  surfaces.addPlatform(new FacadePlate(frame, plinthTop, REPTILE_BACK_WALL_ALONG - 0.5, facadeAlong, JAMB_ACROSS));
}

/**
 * **The forecourt lawn** — a flat disc the building stands on while the park
 * has no plot for it, with a paved spur from the door and the tongue doormat
 * on it. One `Plate` at floor height is what makes it walkable: off the park
 * the terrain sampler answers with the sphere's underside.
 */
export function buildForecourt(root: Group, collision: CollisionWorld, surfaces: WalkSurfaces, originX: number, originZ: number, frame: FacadeFrame): void {
  const lawn = new Mesh(new CircleGeometry(REPTILE_FORECOURT_RADIUS, 48), softMaterial(PALETTE.grass));
  lawn.rotation.x = -Math.PI / 2; // flat-ok: the forecourt lawn on its flat plate; the reptile house is its own flat space at x 600, floor y 0, off the sphere
  lawn.receiveShadow = true;
  lawn.name = 'reptile-forecourt-lawn';
  root.add(lawn);
  // She stands on the lawn she sees (#891).
  collision.physics.solid(lawn, 'mesh', 'reptile forecourt lawn');
  surfaces.addPlatform(
    new Plate(
      REPTILE_HOUSE_FLOOR_Y,
      originX - REPTILE_FORECOURT_RADIUS,
      originX + REPTILE_FORECOURT_RADIUS,
      originZ - REPTILE_FORECOURT_RADIUS,
      originZ + REPTILE_FORECOURT_RADIUS,
    ),
  );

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
 * The hall's floor plate, walls and rib arches, in `root` (at the hall origin),
 * and the doorway frame round its way out — which it returns.
 */
export function buildHallShell(root: Group, collision: CollisionWorld, surfaces: WalkSurfaces): PlacedDoorFrame {
  const originX = REPTILE_HOUSE_ORIGIN_X;
  const originZ = REPTILE_HOUSE_ORIGIN_Z;

  const floor = solid(
    new Mesh(
      new BoxGeometry(REPTILE_HALF_X * 2 + 1.2, 0.5, REPTILE_HALF_Z * 2 + 1.2),
      interiorMaterial(PALETTE.pathSand, 0.72),
    ),
  );
  floor.position.set(0, -0.25, 0);
  floor.name = 'reptile.floor';
  root.add(floor);
  // She stands on the floor she sees (#891).
  collision.physics.solid(floor, 'mesh', 'reptile hall floor');
  surfaces.addPlatform(
    new Plate(
      REPTILE_HOUSE_FLOOR_Y,
      originX - REPTILE_HALF_X - 0.6,
      originX + REPTILE_HALF_X + 0.6,
      originZ - REPTILE_HALF_Z - 0.6,
      originZ + REPTILE_HALF_Z + 0.6,
    ),
  );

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
      // `doorFrames.ts`'s own solids.
      collision.physics.solid(wall, 'box', 'reptile hall wall');
      collision.kinded('reptile hall wall', () =>
        collision.addWall(
          originX + (along === 'x' ? a : x1),
          originZ + (along === 'x' ? z1 : a),
          originX + (along === 'x' ? b : x1),
          originZ + (along === 'x' ? z1 : b),
          0.3,
          height,
          false,
          true,
        ),
      );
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
    collision.physics.solid(rib, 'mesh', 'reptile hall rib');
  }

  // **The way out's doorway frame** (Jim, 11 Nov 2026): mossy stone and a
  // snake round the south gap, so the exit in the hidden wall can be seen.
  const [doorMin, doorMax] = reptileDoorGap();
  const frame = buildDoorFrame('reptile', { minX: doorMin, maxX: doorMax, z: REPTILE_HALF_Z, floorY: 0 });
  root.add(frame.group);
  const solids = registerDoorFrameSolids(collision, frame, originX, originZ, REPTILE_HOUSE_FLOOR_Y);
  return { frame, solids, originX, originZ, originY: REPTILE_HOUSE_FLOOR_Y };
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
