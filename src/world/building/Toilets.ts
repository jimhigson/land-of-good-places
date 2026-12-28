import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  type MeshToonMaterial,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector2,
} from 'three';
import { BUILDING_FADE_SECONDS } from '../../core/constants';
import { PALETTE } from '../../core/palette';
import { playFlush, playHandwash } from '../../ui/chime';
import { castAndReceive, extrudePlan, interiorMaterial, softMaterial } from './parts';
import { markSolid } from './solidMarks';
import { waterMaterial } from '../../art/style/water';
import { roundTopHalf, type PropPart } from '../measuredTop';
import {
  TOILET_BASIN_X,
  TOILET_BASIN_Z,
  TOILET_DECK,
  TOILET_PAN_X,
  TOILET_PAN_Z,
  TOILET_FRONT_Z,
  TOILET_ROOM,
  TOILET_STAND_X,
  TOILET_STAND_Z,
} from './layout';
import type { ModelThing } from '../../ui/thingIcon';

/**
 * The cute toilets, on deck one.
 *
 * Straight out of the design document: *"The building has cute toilets. When you
 * use one, a flushing sound plays, then a tap/faucet sound as you wash your
 * hands at the basin. (Good manners are part of the game!)"* — so using one is a
 * little two-beat scripted routine rather than a single sound effect. The lid
 * flips up, the pan swirls and flushes, then the tap runs while you wash.
 *
 * The sounds are synthesised inline in `ui/chime.ts`, the same way the shop
 * chime is: no assets, no audio system, and nothing for the real sound designer
 * to unpick at build step 9.
 *
 * The walls are solid as they are drawn ({@link toiletWalls}); the way in is
 * three metres wide and the back is the castle's own wall.
 *
 * ## The privacy roof
 *
 * GAME_DESIGN.md, 27 July 2026: *"the character walks into the room and goes
 * in, and once they are inside a roof slides over the room so you cannot see
 * them. You hear the flush. Then, as they move to the basin to wash their
 * hands, the roof vanishes again"*.
 *
 * So: **walk in → roof covers → flush → roof lifts → wash hands → leave.**
 *
 * Two rules shape how it is written, and both are about the same thing —
 * the roof describes where the child *is*, and is never a thing that has been
 * *done to* her:
 *
 * 1. **It is on before she is out of sight, not after.** A lid that arrives a
 *    beat late reads as a bug rather than as discretion, so the trigger
 *    rectangle reaches {@link TOILET_APPROACH} metres past the doorway and the
 *    fade takes `BUILDING_FADE_SECONDS` — she crosses the threshold and it has
 *    already closed over her.
 * 2. **She can never be stuck under it.** `updateRoof` recomputes the target
 *    from her position every frame; nothing latches except `lifted`, and
 *    stepping out of the room clears that too. Walk out mid-flush and it
 *    lifts. Reload a save taken mid-visit — `save.ts` restores a space id and
 *    a local offset, and this class is rebuilt with `timer === null` — and the
 *    roof simply asks where she is and answers correctly, with no sequence to
 *    resume.
 */

/** Seconds: flush, then a beat, then the tap, then everything settles. */
const FLUSH_AT = 0.05;
/** When the wash beat lands — exported because the wash beat is also the cue
 *  that lifts the privacy roof, and `check:hotel` measures exactly that. */
export const TOILET_WASH_AT = 1.5;
const ROUTINE_LENGTH = 3.4;

/**
 * How far outside the room the roof already counts you as in it, in metres.
 *
 * Rule 1 above: the lid has to lead her, so it starts closing as she reaches
 * the doorway rather than once she is through it. At a walking pace this is
 * very nearly `BUILDING_FADE_SECONDS` of travel, so the two land together.
 *
 * Exported with the fittings: the hotel suite's bathroom answers the same
 * question with the same margin.
 */
export const TOILET_APPROACH = 0.9;

/**
 * Underside of the lid.
 *
 * Above the 2.1m screens so it reads as a roof over them rather than as a
 * shelf resting on them, and a long way under the deck above at
 * `BUILDING_FLOOR_HEIGHT` (3.6). The camera is orthographic, 90 units out at
 * 38°, so it is always far above this and can never end up inside the lid.
 */
const ROOF_Y = 2.42;

export interface PanParts {
  readonly group: Group;
  /** Hinged at the back, so a rotation on x swings it up like a real one. */
  readonly lid: Group;
  readonly swirl: Mesh;
}

export interface BasinParts {
  readonly group: Group;
  readonly stream: Mesh;
}

export interface RoofParts {
  readonly group: Group;
  /** Every material the lid is made of, faded together. */
  readonly materials: readonly MeshToonMaterial[];
}

/**
 * The flush-then-wash routine and the privacy roof it drives — **the rules of
 * a bathroom, separated from the room they were written in.**
 *
 * The castle's toilets and the hotel suite's bathroom are the two rooms that
 * have one, and they must behave identically: use it and the lid flips, the
 * pan swirls and flushes, then the tap runs while you wash — and the roof
 * covers whoever is in the room until the wash beat lifts it (see the file
 * header for the two rules that shape the roof; both are unchanged, this
 * class is that logic moved verbatim so a second bathroom could share it
 * rather than copy it).
 */
export class ToiletRoutine {
  /** Seconds into the routine, or `null` when nobody is using them. */
  private timer: number | null = null;
  private flushed = false;
  private washed = false;

  /** Whether she is in the room — recomputed from her position every frame. */
  private visiting = false;
  /**
   * Whether the wash beat has lifted the roof for this visit.
   *
   * The one thing that latches, because "she has finished and is at the basin"
   * has to outlive the routine timer that said so — otherwise the lid would
   * drop back over her the moment the tap stopped running. Cleared the instant
   * she leaves the room, which is what keeps it from ever trapping her.
   */
  private lifted = false;

  /** 0 = fully lifted, 1 = fully covering. */
  private roofAmount = 0;

  private readonly pan: PanParts;
  private readonly basin: BasinParts;
  private readonly roof: RoofParts;

  constructor(
    pan: PanParts,
    basin: BasinParts,
    roof: RoofParts,
  ) {
    this.pan = pan;
    this.basin = basin;
    this.roof = roof;
    this.applyRoof();
  }

  /** True while the flush-and-wash routine is playing. */
  get busy(): boolean {
    return this.timer !== null;
  }

  /** Use the toilet. Ignored while a routine is already running. */
  use(): void {
    if (this.timer !== null) return;
    this.timer = 0;
    this.flushed = false;
    this.washed = false;
  }

  /**
   * @param occupied Whether a child is in the room right now. The roof is
   * driven entirely by this and by the routine's own clock — a question asked
   * every frame, never a state the sequence sets.
   */
  update(dt: number, elapsed: number, occupied: boolean): void {
    this.updateFittings(dt, elapsed);
    this.updateRoof(dt, occupied);
  }

  // -------------------------------------------------------------- internals

  private updateFittings(dt: number, elapsed: number): void {
    const { lid, swirl } = this.pan;
    const { stream } = this.basin;

    if (this.timer === null) {
      lid.rotation.x = Math.min(0, lid.rotation.x + dt * 3);
      swirl.visible = false;
      stream.visible = false;
      return;
    }

    this.timer += dt;

    if (!this.flushed && this.timer >= FLUSH_AT) {
      this.flushed = true;
      playFlush();
    }
    if (!this.washed && this.timer >= TOILET_WASH_AT) {
      this.washed = true;
      playHandwash();
    }

    // The lid flips up for the flush and drops back once the washing starts.
    const lidUp = this.timer > FLUSH_AT && this.timer < TOILET_WASH_AT + 0.4;
    lid.rotation.x = lidUp
      ? Math.max(-1.5, lid.rotation.x - dt * 8)
      : Math.min(0, lid.rotation.x + dt * 4);

    // Water in the pan for the first beat, water at the tap for the second.
    swirl.visible = this.timer > FLUSH_AT && this.timer < TOILET_WASH_AT;
    swirl.rotation.y = elapsed * 9;
    swirl.scale.setScalar(0.85 + Math.sin(elapsed * 14) * 0.12);

    stream.visible = this.timer > TOILET_WASH_AT && this.timer < TOILET_WASH_AT + 1.5;
    stream.scale.y = 0.85 + Math.sin(elapsed * 22) * 0.15;

    if (this.timer > ROUTINE_LENGTH) this.timer = null;
  }

  /**
   * The lid, driven from where she is.
   *
   * Runs after `updateFittings`, so the frame the tap starts running is the
   * same frame the roof begins to lift — the two halves of the joke land
   * together rather than a beat apart.
   */
  private updateRoof(dt: number, occupied: boolean): void {
    if (occupied) {
      this.visiting = true;
      // The wash beat is the cue to lift, and it stays lifted for the rest of
      // the visit however long she dawdles at the basin afterwards.
      if (this.timer !== null && this.timer >= TOILET_WASH_AT) this.lifted = true;
    } else {
      // Out of the room: nothing is remembered, so however far the sequence
      // had got, the next visit starts clean and this one ends uncovered.
      this.visiting = false;
      this.lifted = false;
    }

    const target = this.visiting && !this.lifted ? 1 : 0;
    if (this.roofAmount !== target) {
      const step = BUILDING_FADE_SECONDS > 0 ? dt / BUILDING_FADE_SECONDS : 1;
      const delta = target - this.roofAmount;
      this.roofAmount += Math.sign(delta) * Math.min(Math.abs(delta), step);
    }
    // Applied unconditionally, not only while it is moving. The lid may live
    // in a floor group whose `FloorFader` has claimed its materials and will
    // write their opacity whenever the deck fades; re-stating ours every
    // frame costs two number writes and means the two can never disagree.
    this.applyRoof();
  }

  private applyRoof(): void {
    const amount = this.roofAmount;
    this.roof.group.visible = amount > 0.002;
    for (const material of this.roof.materials) material.opacity = amount;
  }
}

/** The walls: how thick, how tall (low, so the camera sees in), and how far each reaches across the front. */
const WALL_THICKNESS = 0.3;
const WALL_HEIGHT = 2.1;
const WALL_FRONT_REACH = 2.2;

/**
 * The room's walls, one mesh: a side wall and its turn across the front are one
 * outline going round the corner, left and right of the way in. The front faces
 * into the mall, whichever wall the room stands against (`TOILET_FRONT_Z`).
 */
function toiletWalls(): Mesh {
  const { minX, maxX, minZ, maxZ } = TOILET_ROOM;
  const [front, back] = TOILET_FRONT_Z > 0 ? [maxZ, minZ] : [minZ, maxZ];
  const frontInside = front - TOILET_FRONT_Z * WALL_THICKNESS;
  /** The side wall whose outside is at `x`, with the room on its `inward` side. */
  const side = (x: number, inward: 1 | -1): Shape => {
    const inside = x + inward * WALL_THICKNESS;
    const doorway = x + inward * WALL_FRONT_REACH;
    // Plan shapes are drawn in (x, -z): see `planRect`.
    return new Shape(
      ([[x, back], [x, front], [doorway, front], [doorway, frontInside], [inside, frontInside], [inside, back]] as const).map(
        ([px, pz]) => new Vector2(px, -pz),
      ),
    );
  };
  const walls = castAndReceive(
    new Mesh(extrudePlan([side(minX, 1), side(maxX, -1)], WALL_HEIGHT), softMaterial(PALETTE.buildingTrimDeep, 0.74)),
  );
  walls.name = 'toilet-walls';
  return markSolid(walls, 'mesh', 'toilet wall');
}

export class Toilets {
  readonly deck = TOILET_DECK;
  /** Interior-local spot a child stands on to use them. */
  readonly standX = TOILET_STAND_X;
  readonly standZ = TOILET_STAND_Z;

  readonly pan: Group;
  /** The flush-wash-roof behaviour, shared with the hotel suite's bathroom. */
  private readonly routine: ToiletRoutine;

  constructor(floorGroups: readonly Group[]) {
    const room = new Group();
    room.name = 'toilets';
    floorGroups[TOILET_DECK]?.add(room);

    const { minX, maxX, minZ, maxZ } = TOILET_ROOM;
    const width = maxX - minX;
    const depth = maxZ - minZ;
    const centreX = (minX + maxX) / 2;
    const centreZ = (minZ + maxZ) / 2;

    // A patch of shiny tiles, so the room reads as a different sort of place the
    // moment you catch sight of it from across the floor.
    // Their edges end inside the walls, so no edge lies in a wall's face.
    const tiles = new Mesh(
      new BoxGeometry(width - WALL_THICKNESS, 0.06, depth - WALL_THICKNESS),
      interiorMaterial(PALETTE.buildingFloorAlt, 0.5),
    );
    tiles.receiveShadow = true;
    tiles.position.set(centreX, 0.03, centreZ);
    room.add(tiles, toiletWalls());

    const pan = buildPan(TOILET_PAN_X, TOILET_PAN_Z);
    const basin = buildBasin(TOILET_BASIN_X, TOILET_BASIN_Z);
    // Both fittings are modelled with their backs to -Z (the pan's cistern, the
    // basin's splashback), so they turn with the room rather than presenting
    // their plumbing to whoever walks in.
    const facing = TOILET_FRONT_Z > 0 ? 0 : Math.PI;
    pan.group.rotation.y = facing;
    basin.group.rotation.y = facing;
    const roof = buildPrivacyRoof(centreX, centreZ, width, depth);
    room.add(pan.group, basin.group, roof.group);
    this.pan = pan.group;
    this.routine = new ToiletRoutine(pan, basin, roof);

    // The "Toilets / wash your hands!" board over the door is gone with every
    // other sign in the park (28 July 2026). Its words live on the `toilets`
    // interact zone now — see `building/interactZones.ts`.
  }

  /** True while the flush-and-wash routine is playing. */
  get busy(): boolean {
    return this.routine.busy;
  }

  /** Use the toilet. Ignored while a routine is already running. */
  use(): void {
    this.routine.use();
  }

  /**
   * Is a child at these interior-local coordinates in the room?
   *
   * Generous by {@link TOILET_APPROACH} on every side, because this drives
   * the roof and the roof has to lead her. The *strict* rectangle — the one
   * that says whether she has really gone in far enough to use the loo — is
   * `TOILET_ROOM` itself, tested by `Building.handleInteractPress`.
   */
  occupies(localX: number, localZ: number): boolean {
    return (
      localX >= TOILET_ROOM.minX - TOILET_APPROACH &&
      localX <= TOILET_ROOM.maxX + TOILET_APPROACH &&
      localZ >= TOILET_ROOM.minZ - TOILET_APPROACH &&
      localZ <= TOILET_ROOM.maxZ + TOILET_APPROACH
    );
  }

  /**
   * @param occupied Whether a child is in the room right now — see
   * {@link ToiletRoutine.update}.
   */
  update(dt: number, elapsed: number, occupied: boolean): void {
    this.routine.update(dt, elapsed, occupied);
  }
}

// ------------------------------------------------------------ privacy roof

/**
 * A lid over the little room, in the tower's own roof colours so it reads as
 * the room having grown a roof rather than as a slab dropped on it.
 *
 * Built once and faded, never rebuilt. The materials start transparent at zero
 * opacity on purpose: `FloorFader` claims every material on the deck and
 * records the opacity it finds, so the base it will fade *to* is invisible —
 * which means the worst a clash between the two can do is hide the lid, never
 * strand it opaque over an empty room.
 *
 * It does not cast a shadow. A shadow is a lid you can see from outside the
 * room, and the whole point is that from outside nothing has changed except
 * that you cannot see in.
 *
 * `roofY` defaults to the castle's own {@link ROOF_Y}; the hotel suite's
 * bathroom passes the same number because its partitions are 2.2 m and the
 * same lid height reads as a roof over them too.
 */
export function buildPrivacyRoof(
  centreX: number,
  centreZ: number,
  width: number,
  depth: number,
  roofY = ROOF_Y,
): RoofParts {
  const group = new Group();
  group.name = 'toilet-roof';
  group.visible = false;

  const materials: MeshToonMaterial[] = [];
  const fading = (colour: number): MeshToonMaterial => {
    const material = interiorMaterial(colour);
    material.transparent = true;
    material.opacity = 0;
    // Off, so the lid never punches a hole in what is drawn behind it while it
    // is halfway faded. It is the topmost thing in the room, so it has nothing
    // to sort against anyway.
    material.depthWrite = false;
    materials.push(material);
    return material;
  };

  // Exactly the room's footprint, with no overhang in any direction. The
  // screens sit inside these bounds so there is no seam to cover, and the
  // "Toilets" sign stands 6cm clear of the front edge — an overhang would put
  // the lid straight through it.
  const band = new Mesh(new BoxGeometry(width, ROOF_BAND_THICKNESS, depth), fading(PALETTE.buildingRoofDeep));
  band.position.set(centreX, roofY + ROOF_BAND_THICKNESS / 2, centreZ);
  group.add(band);

  // An inset panel on top, the same two-tone as the tower's own roof.
  const panel = new Mesh(new BoxGeometry(width - 0.5, ROOF_PANEL_THICKNESS, depth - 0.5), fading(PALETTE.buildingRoof));
  panel.position.set(centreX, roofY + ROOF_PANEL_Y, centreZ);
  group.add(panel);

  return { group, materials };
}

// --------------------------------------------------------------- fittings

/** The pan's rim: a torus round the bowl's top — its ring radius, its tube, its height. */
const PAN_RIM_RADIUS = 0.34;
const PAN_RIM_TUBE = 0.07;
const PAN_RIM_Y = 0.67;
/** The cistern behind the bowl: its size and where its middle stands. */
const CISTERN_WIDTH = 0.72;
const CISTERN_HEIGHT = 0.62;
const CISTERN_DEPTH = 0.28;
const CISTERN_Y = 1.02;
const CISTERN_Z = -0.48;
/** The flush handle on the cistern's front. */
const HANDLE_RADIUS = 0.09;
const HANDLE_X = 0.28;
const HANDLE_Y = 1.2;
const HANDLE_Z = -0.33;
/** The basin: its column, its bowl (a hemisphere squashed in height) and where the bowl's rim stands. */
const BASIN_COLUMN_RADIUS = 0.2;
const BASIN_BOWL_RADIUS = 0.36;
const BASIN_BOWL_Y = 0.82;
/** The tap: a short upright, then a spout along the basin to its front. */
const TAP_RADIUS = 0.05;
const TAP_HEIGHT = 0.34;
const TAP_Y = 1.02;
const TAP_Z = -0.26;
const SPOUT_RADIUS = 0.045;
const SPOUT_LENGTH = 0.2;
const SPOUT_Y = 1.16;
const SPOUT_Z = -0.16;
/** The mirror on the wall over the basin. */
const MIRROR_WIDTH = 0.7;
const MIRROR_HEIGHT = 0.8;
const MIRROR_DEPTH = 0.08;
const MIRROR_Y = 1.72;
const MIRROR_Z = -0.42;
/** The privacy roof's band and inset panel: their thicknesses, and how far the panel's middle stands over the band's foot. */
const ROOF_BAND_THICKNESS = 0.1;
const ROOF_PANEL_THICKNESS = 0.12;
const ROOF_PANEL_Y = 0.16;

/**
 * **A pan as the solids she meets**, from the numbers it is built from,
 * fitting-local (its cistern on −Z): the bowl to its rim and lid, a flat top
 * as wide as the bowl; the cistern to its own top; the flush handle on its
 * front. A room hands these to its collision world as it stands the pan.
 */
export function panParts(): readonly PropPart[] {
  const rimOuter = PAN_RIM_RADIUS + PAN_RIM_TUBE;
  return [
    { x: 0, z: 0, radius: rimOuter, top: PAN_RIM_Y + PAN_RIM_TUBE },
    { x: 0, z: CISTERN_Z, halfX: CISTERN_WIDTH / 2, halfZ: CISTERN_DEPTH / 2, top: CISTERN_Y + CISTERN_HEIGHT / 2 },
    { x: HANDLE_X, z: HANDLE_Z, radius: HANDLE_RADIUS, base: HANDLE_Y - HANDLE_RADIUS, top: HANDLE_Y + HANDLE_RADIUS, topHalf: roundTopHalf(HANDLE_RADIUS) },
  ];
}

/** How far behind its own middle a pan's solids reach — its cistern's back — for a stand spot behind it. */
export function panReachBehind(): number {
  return -(CISTERN_Z - CISTERN_DEPTH / 2);
}

/**
 * **A basin as the solids she meets**, fitting-local (its splashback on −Z):
 * the bowl on its column to the rim — an open bowl, so its rim is an edge
 * with nothing to stand on (`topHalf` 0, by its shape: a hemisphere's edge
 * has no width, and what is inside it is a hollow, not a top); the tap, the
 * spout and the mirror over it, each held off the floor at its own height.
 */
export function basinParts(): readonly PropPart[] {
  return [
    { x: 0, z: 0, radius: Math.max(BASIN_BOWL_RADIUS, BASIN_COLUMN_RADIUS), top: BASIN_BOWL_Y, topHalf: 0 },
    { x: 0, z: TAP_Z, radius: TAP_RADIUS, base: TAP_Y - TAP_HEIGHT / 2, top: TAP_Y + TAP_HEIGHT / 2, topHalf: TAP_RADIUS },
    { x: 0, z: SPOUT_Z, halfX: SPOUT_RADIUS, halfZ: SPOUT_LENGTH / 2, base: SPOUT_Y - SPOUT_RADIUS, top: SPOUT_Y + SPOUT_RADIUS, topHalf: roundTopHalf(SPOUT_RADIUS) },
    { x: 0, z: MIRROR_Z, halfX: MIRROR_WIDTH / 2, halfZ: MIRROR_DEPTH / 2, base: MIRROR_Y - MIRROR_HEIGHT / 2, top: MIRROR_Y + MIRROR_HEIGHT / 2, topHalf: MIRROR_DEPTH / 2 },
  ];
}

/**
 * **The privacy roof's own height**, foot to top: what a room registers as its
 * ceiling, so the lid she sees slide over her is the lid her head meets. She
 * is `KID_HEIGHT` (2.12 m) tall and the lid is 2.42 m up, so it is what keeps
 * her off a pan's lid and cistern — on the lid her head would be through it —
 * by her height and its, not by any mark on the pan (PR #722).
 */
export function privacyRoofSpan(roofY = ROOF_Y): { readonly base: number; readonly top: number } {
  return { base: roofY, top: roofY + ROOF_PANEL_Y + ROOF_PANEL_THICKNESS / 2 };
}

/**
 * **A toilet's chip is a picture of the pan** (`ui/thingIcon.ts`) — the very
 * {@link buildPan} the castle's and the hotel's are built with.
 */
export const TOILET_THING: ModelThing = {
  kind: 'model',
  id: 'toilet:pan',
  build: () => ({ root: buildPan(0, 0).group }),
  view: { yaw: 0.5, pitch: 0.3 },
};

export function buildPan(x: number, z: number): PanParts {
  const group = new Group();
  group.name = 'toilet-pan';
  group.position.set(x, 0, z);

  const pedestal = new Mesh(
    new CylinderGeometry(0.24, 0.3, 0.42, 10),
    interiorMaterial(PALETTE.blossomWhite, 0.4),
  );
  pedestal.position.y = 0.21;
  pedestal.receiveShadow = true;
  group.add(pedestal);

  const bowl = new Mesh(
    new CylinderGeometry(0.36, 0.28, 0.24, 16),
    interiorMaterial(PALETTE.blossomWhite, 0.4),
  );
  bowl.position.y = 0.54;
  bowl.receiveShadow = true;
  group.add(bowl);

  const rim = new Mesh(
    new TorusGeometry(PAN_RIM_RADIUS, PAN_RIM_TUBE, 8, 18),
    interiorMaterial(PALETTE.markerPink, 0.5),
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = PAN_RIM_Y;
  group.add(rim);

  const swirl = new Mesh(
    new CylinderGeometry(0.27, 0.2, 0.1, 10),
    waterMaterial(PALETTE.waterTop, { banded: true }),
  );
  swirl.position.y = 0.62;
  swirl.visible = false;
  group.add(swirl);

  const lid = new Group();
  lid.position.set(0, 0.7, -0.34);
  const lidPlate = new Mesh(
    new CylinderGeometry(0.36, 0.36, 0.07, 16),
    interiorMaterial(PALETTE.markerLilac, 0.5),
  );
  lidPlate.position.z = 0.34;
  lid.add(lidPlate);
  group.add(lid);

  const cistern = new Mesh(
    new BoxGeometry(CISTERN_WIDTH, CISTERN_HEIGHT, CISTERN_DEPTH),
    interiorMaterial(PALETTE.blossomWhite, 0.42),
  );
  cistern.position.set(0, CISTERN_Y, CISTERN_Z);
  cistern.receiveShadow = true;
  group.add(cistern);

  const handle = new Mesh(
    new SphereGeometry(HANDLE_RADIUS, 10, 8),
    interiorMaterial(PALETTE.markerLemon, 0.4),
  );
  handle.position.set(HANDLE_X, HANDLE_Y, HANDLE_Z);
  group.add(handle);

  return { group, lid, swirl };
}

export function buildBasin(x: number, z: number): BasinParts {
  const group = new Group();
  group.name = 'toilet-basin';
  group.position.set(x, 0, z);

  const column = new Mesh(
    new CylinderGeometry(0.16, BASIN_COLUMN_RADIUS, 0.7, 12),
    interiorMaterial(PALETTE.blossomWhite, 0.42),
  );
  column.position.y = 0.35;
  column.receiveShadow = true;
  group.add(column);

  // An open half-sphere: the cheapest thing that reads as a basin you could
  // actually put your hands in.
  const bowl = new Mesh(
    new SphereGeometry(BASIN_BOWL_RADIUS, 16, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    interiorMaterial(PALETTE.blossomWhite, 0.4),
  );
  bowl.position.y = BASIN_BOWL_Y;
  bowl.scale.y = 0.7;
  bowl.receiveShadow = true;
  group.add(bowl);

  const tap = new Mesh(
    new CylinderGeometry(TAP_RADIUS, TAP_RADIUS, TAP_HEIGHT, 10),
    interiorMaterial(PALETTE.markerLemon, 0.4),
  );
  tap.position.set(0, TAP_Y, TAP_Z);
  group.add(tap);

  const spout = new Mesh(
    new CylinderGeometry(SPOUT_RADIUS, SPOUT_RADIUS, SPOUT_LENGTH, 10),
    interiorMaterial(PALETTE.markerLemon, 0.4),
  );
  spout.rotation.x = Math.PI / 2;
  spout.position.set(0, SPOUT_Y, SPOUT_Z);
  group.add(spout);

  const stream = new Mesh(
    new CylinderGeometry(0.035, 0.05, 0.36, 8),
    waterMaterial(PALETTE.waterTop, { banded: true }),
  );
  stream.position.set(0, 0.94, -0.08);
  stream.visible = false;
  group.add(stream);

  const mirror = new Mesh(
    new BoxGeometry(MIRROR_WIDTH, MIRROR_HEIGHT, MIRROR_DEPTH),
    interiorMaterial(PALETTE.buildingWindow, 0.3),
  );
  mirror.position.set(0, MIRROR_Y, MIRROR_Z);
  group.add(mirror);

  return { group, stream };
}
