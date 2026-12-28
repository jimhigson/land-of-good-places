import { BoxGeometry, Group, Mesh } from 'three';
import { interiorMaterial } from './parts';
import {
  SHOP_RECESS_DEPTH,
  SHOP_SCALE,
  SHOP_UNITS,
  shopForecourtRegion,
  shopGroupName,
  shopHasForecourt,
  type ShopUnitDefinition,
} from './layout';

/**
 * Where the mall's seven shops go: for each an empty `Group` named `shop:<id>`
 * at the unit's front-centre on the deck, facing into the room. `Shops` builds
 * into it.
 *
 * What `getGroup()` returns is a *stage* inside the unit's anchor, at
 * `SHOP_SCALE`, so the kiosk, the stock and the shopkeeper built into it are all
 * the one size without knowing it.
 */
export class ShopUnits {
  private readonly stages = new Map<string, Group>();

  /** Builds every unit straight into the floor group it belongs to. */
  constructor(floorGroups: readonly Group[]) {
    for (const unit of SHOP_UNITS) {
      const floor = floorGroups[unit.deck];
      if (!floor) continue;

      const anchor = new Group();
      anchor.name = shopGroupName(unit.id);
      // Local to a castle floor group, and a yaw about plain +Y: these units
      // are inside an interior space at its own far-off origin, so they are
      // not on the park's ground sphere and do not lean with it.
      anchor.position.set(unit.x, 0, unit.z);
      anchor.rotation.y = unit.yaw;
      floor.add(anchor);

      const stage = new Group();
      stage.name = `shop-stage:${unit.id}`;
      stage.scale.setScalar(SHOP_SCALE);
      stage.position.y = shopHasForecourt(unit) ? -SHOP_RECESS_DEPTH : 0;
      anchor.add(stage);
      this.stages.set(unit.id, stage);

      if (shopHasForecourt(unit)) floor.add(buildForecourtFloorPatch(unit));
    }
  }

  /** The group to build a real shop into. Origin at the unit's front-centre, already scaled. */
  getGroup(id: string): Group {
    const group = this.stages.get(id);
    if (!group) throw new Error(`Unknown shop unit: ${id}`);
    return group;
  }
}

/**
 * The sunken forecourt's own floor, capping the bottom of the hole cut for it
 * (see `DECK_HOLES` in `layout.ts`) in the shop's own accent colour — a tinted
 * pit reads as "this belongs to that shop" far better than a plain grey one.
 *
 * Inset a few centimetres from the hole's edges so this patch never shares a
 * boundary edge with the slab's own punched rim — coincident faces at the same
 * depth are exactly the recipe for z-fighting.
 */
function buildForecourtFloorPatch(unit: ShopUnitDefinition): Mesh {
  const region = shopForecourtRegion(unit);
  const inset = 0.05;
  const width = region.maxX - region.minX - inset * 2;
  const depth = region.maxZ - region.minZ - inset * 2;
  const mesh = new Mesh(
    new BoxGeometry(Math.max(0.1, width), 0.08, Math.max(0.1, depth)),
    interiorMaterial(unit.accent, 0.55),
  );
  mesh.position.set(
    (region.minX + region.maxX) / 2,
    -SHOP_RECESS_DEPTH - 0.04,
    (region.minZ + region.maxZ) / 2,
  );
  mesh.receiveShadow = true;
  mesh.name = `shop-forecourt-floor:${unit.id}`;
  return mesh;
}
