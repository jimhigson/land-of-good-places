import { CylinderGeometry, Group, Mesh, type Material } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PALETTE } from '../../core/palette';
import { addOutline, decal, solid, toonMaterial } from '../../art/style/materials';
import type { AssetHandle } from '../../art/style/asset';

/**
 * **One very big water gun, as the rack by the Water Fight's door holds it** —
 * the one owner of what it looks like. The rack (`plot.ts`) builds its three
 * from here, and so does the stall's chip picture (`minigames/stalls.ts`,
 * `ui/thingIcon.ts`), so the gun on the chip is the gun on the rack.
 */
export interface WaterGunMaterials {
  readonly body: Material;
  readonly tank: Material;
  readonly trim: Material;
}

/** The rack's colours: a pink gun, a water tank, a white muzzle. */
export function waterGunMaterials(): WaterGunMaterials {
  return {
    body: toonMaterial(PALETTE.markerPink),
    tank: toonMaterial(PALETTE.waterTop),
    trim: toonMaterial(PALETTE.blossomWhite),
  };
}

/**
 * Builds a gun into `gun`, at its origin, the barrel out along +Z and the tank
 * on top. Returns its three parts, which the rack makes solid.
 */
export function buildWaterGun(gun: Group, materials: WaterGunMaterials): Mesh[] {
  const housing = solid(new Mesh(new RoundedBoxGeometry(0.26, 0.3, 0.9, 4, 0.1), materials.body));
  gun.add(housing);
  addOutline(housing, 0.016);

  const barrel = solid(new Mesh(new CylinderGeometry(0.09, 0.1, 0.45, 10), materials.trim));
  // flat-ok: the barrel cylinder laid along the gun's own +Z, in the gun group's local frame.
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = 0.62;
  gun.add(barrel);

  const tank = decal(new Mesh(new CylinderGeometry(0.16, 0.16, 0.55, 12), materials.tank));
  // flat-ok: the tank cylinder laid along the gun's own +Z, in the gun group's local frame.
  tank.rotation.x = Math.PI / 2;
  tank.position.y = 0.26;
  gun.add(tank);
  return [housing, barrel, tank];
}

/** A gun on its own, to be pictured (`ui/thingIcon.ts`) and thrown away. */
export function createWaterGun(): AssetHandle {
  const root = new Group();
  root.name = 'waterfight:gun';
  buildWaterGun(root, waterGunMaterials());
  return { root, height: 0.6 };
}
