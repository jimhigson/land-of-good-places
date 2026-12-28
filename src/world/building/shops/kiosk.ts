import { cloneMaterial } from '../../../art/style/materials';
import { lit } from './goods';
import {
  BoxGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
  type Material,
} from 'three';
import { PALETTE } from '../../../core/palette';
import { interiorMaterial } from '../parts';
import { markSolid } from '../solidMarks';
import type { ShopUnitDefinition } from '../layout';
import {
  BACK_PANEL_HEIGHT,
  BACK_PANEL_THICKNESS,
  BACK_PANEL_Z,
  COUNTER_BOARD_THICKNESS,
  COUNTER_BOARD_Y,
  COUNTER_DEPTH,
  COUNTER_HALF_WIDTH,
  COUNTER_Z,
  SHELF_HALF_WIDTH,
  SHELF_Z,
} from './stallSizes';
import { buildModelledStall } from './modelledStall';
import { buildStallDress } from './stallShape';

/**
 * Re-exported so `fitouts.ts` keeps taking the counter top and the shelf line
 * from the module that builds them. They are *defined* in `stallSizes.ts`.
 */
export { COUNTER_TOP_Y, COUNTER_Z, SHELF_HALF_WIDTH, SHELF_Z } from './stallSizes';

/**
 * The part of a market stall that every stall has.
 *
 * A counter in the shop's accent colour with a pale top plank, and a back wall
 * of shelves to stand the stock on. That is the family resemblance, and it is
 * built here, once, for all seven.
 *
 * **What makes each stall different is in `stallShape.ts`** — its skirt, its
 * legs, the shape of its canopy and the board over it. Until #444 there was no such file: the awning and the valance
 * were built here too, identically, and the seven stalls differed only by an
 * accent colour. Jim's verdict on that was *"they were better before"*, and he
 * was right — see that file's own note for what went missing and when.
 *
 * The split is the point. Shared things live here so seven very different roofs
 * still sit on one recognisable shop; different things live there so a child
 * can pick her stall out from the end of the aisle.
 *
 * Unit-local space: the origin is the unit's front-centre on its deck, and **+Z
 * points into the room**, so the back wall is behind you at z ≈ 0 and a child
 * stands at z ≈ 2.5.
 *
 * Draw-call discipline (ARCHITECTURE.md, "Rendering notes"): everything here is
 * `receiveShadow` only. Seven kiosks under a shell that already casts a deep
 * shadow across the whole floor plate buys nothing in the shadow pass but pays
 * for it twice over.
 */

/**
 * One shelf, not three — and this is the single most important number in the
 * kiosk.
 *
 * At a 38° top-down camera an object in front of the shop appears *higher* on
 * screen than one behind it: screen height goes as `0.79·y − 0.62·z` in unit
 * space. The name board hangs off the front of the awning at z ≈ 1, so its
 * bottom edge lands at about the same screen height as something 1.3 m tall on
 * the back wall. Anything taller than that is behind the sign, and a shop whose
 * stock is hidden behind its own sign is not a shop.
 *
 * So: one shelf, the counter top, and nothing over 1.3 m at the back. Both were
 * tried the other way round first, and the toys vanished.
 */
const SHELF_Y = [0.58] as const;

/** The counter's body, up inside the board across it. */
const COUNTER_BOX = COUNTER_BOARD_Y - 0.03;

function fitting(geometry: BoxGeometry, material: Material): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

export interface KioskShell {
  readonly group: Group;
  /** Y of each shelf board's top surface, lowest first. */
  readonly shelfY: readonly number[];
}

/** Builds one kiosk shell into a fresh group, ready to add to the unit anchor. */
export function buildKiosk(unit: ShopUnitDefinition): KioskShell {
  const modelled = buildModelledStall(unit);
  if (modelled) return { group: modelled, shelfY: SHELF_Y };
  const group = new Group();
  group.name = `kiosk:${unit.id}`;

  const accent = interiorMaterial(unit.accent, 0.66);
  const cream = lit(cloneMaterial(interiorMaterial(PALETTE.buildingWall, 0.7)));

  // --- counter ------------------------------------------------------------
  const counter = fitting(new BoxGeometry(COUNTER_HALF_WIDTH * 2, COUNTER_BOX, COUNTER_DEPTH), accent);
  counter.position.set(0, COUNTER_BOX / 2, COUNTER_Z);
  group.add(counter);

  // A pale top plank, overhanging a little. It is the one edge the player's eye
  // follows along the whole row of shops, so it is the same on every one.
  const top = fitting(new BoxGeometry(COUNTER_HALF_WIDTH * 2 + 0.24, COUNTER_BOARD_THICKNESS, 0.86), cream);
  top.position.set(0, COUNTER_BOARD_Y, COUNTER_Z);
  group.add(top);
  // The counter is solid as drawn, and so is the plank on it (#891). The
  // shelving behind was never solid — she leans over and peers in.
  markSolid(counter, 'box', 'shop counter');
  markSolid(top, 'box', 'shop counter');

  // --- shelving -----------------------------------------------------------
  const back = fitting(
    new BoxGeometry(COUNTER_HALF_WIDTH * 2, BACK_PANEL_HEIGHT, BACK_PANEL_THICKNESS),
    cream,
  );
  back.position.set(0, BACK_PANEL_HEIGHT / 2, BACK_PANEL_Z);
  group.add(back);

  // Three identical boards and two identical uprights: the only repeated
  // geometry in a kiosk, and therefore the only thing worth instancing.
  const boards = new InstancedMesh(
    new BoxGeometry(SHELF_HALF_WIDTH * 2, 0.09, 0.44),
    interiorMaterial(PALETTE.wood, 0.72),
    SHELF_Y.length,
  );
  boards.castShadow = false;
  boards.receiveShadow = true;
  const matrix = new Matrix4();
  const rotation = new Quaternion();
  const scale = new Vector3(1, 1, 1);
  const position = new Vector3();
  SHELF_Y.forEach((y, index) => {
    position.set(0, y, SHELF_Z);
    matrix.compose(position, rotation, scale);
    boards.setMatrixAt(index, matrix);
  });
  boards.instanceMatrix.needsUpdate = true;
  group.add(boards);

  const uprights = new InstancedMesh(
    new BoxGeometry(0.14, BACK_PANEL_HEIGHT - 0.05, 0.5),
    interiorMaterial(PALETTE.woodDark, 0.74),
    2,
  );
  uprights.castShadow = false;
  uprights.receiveShadow = true;
  [-1, 1].forEach((side, index) => {
    position.set(side * (SHELF_HALF_WIDTH + 0.07), (BACK_PANEL_HEIGHT - 0.05) / 2, SHELF_Z);
    matrix.compose(position, rotation, scale);
    uprights.setMatrixAt(index, matrix);
  });
  uprights.instanceMatrix.needsUpdate = true;
  group.add(uprights);

  // --- what makes this stall itself ---------------------------------------
  // Skirt, legs, canopy and the board with its name.
  group.add(buildStallDress(unit));

  return { group, shelfY: SHELF_Y };
}
