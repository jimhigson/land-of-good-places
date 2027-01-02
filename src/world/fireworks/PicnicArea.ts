import { Group, Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import { createPicnicPiece, type PicnicPiece } from '../../art/models/picnicArea';
import type { Physics } from '../../physics/Physics';
import type { SolidShape } from '../../physics/solids';
import { groundPoint, terrainHeight, terrainNormal, upAt } from '../terrain';
import { faceOnGround } from '../up';
import type { PicnicSite } from './site';
import { BENCH_HALF_DEPTH, seatsOf, TABLE_TOP, type Spot } from './picnicPlan';

/**
 * **The picnic area the fireworks are watched from** (issue #1043): the
 * furniture of `picnicPlan.ts`'s layout, stood on the lawn `site.ts` found,
 * every node of it solid as drawn.
 *
 * It also owns where a child sits and stands in it, on the real ground: a
 * seat is measured off its own table as the table stands, leant with the
 * planet, so hips meet the bench wherever the park puts it.
 */

/** Every node's solid, by name. A node that is not here throws as the area is built. */
const SOLIDS: Readonly<Record<string, SolidShape | 'underfoot'>> = {
  table_top: 'hull',
  table_bench_front: 'hull',
  table_bench_back: 'hull',
  table_frame: 'mesh',
  food_plate: 'hull',
  food_melon: 'mesh',
  food_rind: 'mesh',
  food_jug: 'hull',
  food_cups: 'mesh',
  lantern_pole: 'mesh',
  lantern_globe: 'hull',
  lantern_caps: 'mesh',
  sign_post: 'hull',
  sign_board: 'hull',
  sign_rim: 'hull',
  sign_burst: 'mesh',
  sign_burst_pink: 'mesh',
  sign_burst_mint: 'mesh',
  rockets_crate: 'hull',
  rockets_bodies: 'mesh',
  rockets_bodies_blue: 'mesh',
  rockets_noses: 'mesh',
  rockets_sticks: 'mesh',
  // A rug lies on the grass: 2 cm of cloth she walks over, as she does a path's paving.
  rug_cloth: 'underfoot',
  rug_stripes: 'underfoot',
  basket_body: 'hull',
  basket_lid: 'hull',
  basket_handle: 'mesh',
};

/** Where somebody is: feet, and the way she faces. */
export interface PicnicPlace {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly facing: number;
}

export interface PicnicSeat extends PicnicPlace {
  /** Where she stands to sit there and gets up to: clear lawn beside the bench. */
  readonly stand: PicnicPlace;
}

/** What lies or stands on four corners goes with the slope of the lawn under it; what stands on a post is plumb. */
const LEANS_WITH_THE_LAWN: ReadonlySet<PicnicPiece> = new Set(['table', 'rug', 'basket', 'rockets']);
const _plumb = new Vector3();
const _lawn = new Vector3();
const _lean = new Quaternion();

function leanWithTheLawn(root: Object3D): void {
  const { x, y, z } = root.position;
  root.quaternion.premultiply(_lean.setFromUnitVectors(upAt(x, y, z, _plumb), terrainNormal(x, z, _lawn)));
}

/** Between a bench's outer edge and her feet when she gets up off it, metres. */
const STAND_OFF = 0.87;

export class PicnicArea {
  readonly group = new Group();
  /** The tables, which her rainbow outlines when the fireworks are hers to watch. */
  readonly tables = new Group();
  readonly site: PicnicSite;
  readonly seats: readonly PicnicSeat[];
  /** The middle of the tables: where the park map draws it. */
  readonly middle: { readonly x: number; readonly z: number };
  /** Where children stand to watch; the first three have the room round them a wheelchair wants. */
  readonly standing: readonly PicnicPlace[];
  /** Where her pets sit, in front of her bench. */
  readonly petPlaces: readonly PicnicPlace[];
  /** Her seat: at the front, in the middle, at the end of the bench that leaves her left hand free for an umbrella. */
  readonly herSeat: PicnicSeat;
  /** The same places while two children watch: those in front of each one's own end of the bench, for her own pets. */
  readonly petPlacesForTwo: readonly [readonly PicnicPlace[], readonly PicnicPlace[]];
  /** The other end of her bench: a second child's seat, when two watch together. One of the crowd's with one player. */
  readonly besideHer: PicnicSeat;

  constructor(physics: Physics, site: PicnicSite) {
    this.site = site;
    this.group.name = 'fireworksPicnic';
    this.group.add(this.tables);
    const { layout } = site;
    const put = (piece: PicnicPiece, spot: Spot, turn = 0): Object3D => {
      const root = createPicnicPiece(piece);
      const { x, z } = this.at(spot);
      root.name = `fireworksPicnic:${piece}`;
      root.position.set(x, terrainHeight(x, z), z);
      faceOnGround(root, site.facing + turn);
      if (LEANS_WITH_THE_LAWN.has(piece)) leanWithTheLawn(root);
      (piece === 'table' ? this.tables : this.group).add(root);
      this.makeSolid(physics, root);
      return root;
    };
    const tables = layout.tables.map((spot) => put('table', spot));
    // Every other table is laid; the food stands on the table as the table stands.
    tables.forEach((table, index) => {
      if (index % 2 === 1) return;
      const food = createPicnicPiece('food');
      table.updateMatrixWorld(true);
      food.position.set(0, TABLE_TOP, 0).applyMatrix4(table.matrixWorld);
      food.quaternion.copy(table.quaternion);
      this.group.add(food);
      this.makeSolid(physics, food);
    });
    for (const spot of layout.lanterns) put('lantern', spot, spot.x > 0 ? Math.PI : 0);
    put('sign', layout.sign);
    put('rockets', layout.rockets, 0.35);
    layout.rugs.forEach((spot, index) => {
      put('rug', spot, index === 0 ? 0.08 : -0.1);
      if (index === 0) put('basket', { x: spot.x - 0.75, z: spot.z + 0.4 }, 0.5);
    });

    const local = new Vector3();
    this.seats = seatsOf(layout).map((seat) => {
      const table = tables[seat.table]!;
      const spot = layout.tables[seat.table]!;
      table.updateMatrixWorld(true);
      const foot = (z: number): PicnicPlace => {
        local.set(seat.x - spot.x, 0, z).applyMatrix4(table.matrixWorld);
        return { x: local.x, y: local.y, z: local.z, facing: site.facing };
      };
      const across = seat.z - spot.z;
      const out = across + Math.sign(across) * (BENCH_HALF_DEPTH + STAND_OFF);
      const standing = foot(out);
      return { ...foot(across), stand: this.onGround(standing.x, standing.z) };
    });
    const middle = tables.reduce((sum, table) => sum.add(table.position), new Vector3()).divideScalar(tables.length);
    this.middle = { x: middle.x, z: middle.z };
    this.standing = layout.standing.map((spot) => this.place(spot));
    const front = layout.tables.reduce((best, table, index) => {
      const other = layout.tables[best]!;
      return table.z > other.z || (table.z === other.z && Math.abs(table.x) <= Math.abs(other.x)) ? index : best;
    }, 0);
    const herIndex = seatsOf(layout).findIndex((seat) => seat.table === front && seat.front && seat.x < layout.tables[front]!.x);
    this.herSeat = this.seats[herIndex]!;
    // `seatsOf` gives a bench's two seats one after the other, hers first.
    this.besideHer = this.seats[herIndex + 1]!;
    const table = layout.tables[front]!;
    this.petPlaces = [-1.75, 0.5, -0.65, 1.7, -2.8].map((x, index) => this.place({ x: table.x + x, z: table.z + 2.05 + (index % 2) * 0.12 }));
    const [left, right, near, farRight, farLeft] = this.petPlaces;
    this.petPlacesForTwo = [[left!, near!, farLeft!], [right!, farRight!]];
  }

  private makeSolid(physics: Physics, root: Object3D): void {
    root.updateMatrixWorld(true);
    for (const node of root.children) {
      const shape = SOLIDS[node.name];
      if (!shape) throw new Error(`PicnicArea: '${node.name}' is drawn with no solid of its own`);
      if (shape === 'underfoot') continue;
      physics.solid(node, shape, `picnic ${node.name.replace(/_/g, ' ')}`);
    }
  }

  /** A layout spot in the park's own (x, z). */
  at(spot: Spot): { x: number; z: number } {
    const { x, z, facing } = this.site;
    const sin = Math.sin(facing);
    const cos = Math.cos(facing);
    return { x: x + spot.x * cos + spot.z * sin, z: z - spot.x * sin + spot.z * cos };
  }

  private onGround(x: number, z: number): PicnicPlace {
    return { x, y: terrainHeight(x, z), z, facing: this.site.facing };
  }

  private place(spot: Spot): PicnicPlace {
    const { x, z } = this.at(spot);
    return this.onGround(x, z);
  }

  /**
   * The area's own frame: metres right, up off the lawn, and towards the
   * fireworks from its middle — what the show's cameras and its fireworks
   * are laid out in.
   */
  frame(target = new Matrix4()): Matrix4 {
    const { x, z, facing } = this.site;
    const origin = groundPoint(x, z);
    const stand = new Group();
    stand.position.copy(origin);
    faceOnGround(stand, facing);
    return target.compose(origin, new Quaternion().copy(stand.quaternion), new Vector3(1, 1, 1));
  }

}
