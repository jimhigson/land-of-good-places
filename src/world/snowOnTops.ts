import { type Material, type Mesh, MeshToonMaterial, type Object3D } from 'three';
import { holdSnow } from '../art/style/materials';
import { snowTop } from '../art/style/snowTops';
import { GROUND_SPHERE_RADIUS } from './parkSize';

/** Let snow settle on all of `root` but what is in `bare`: see `art/style/snowTops.ts`. `holds` is 1, or less for what moves. */
export function snowSettlesOnTopsOf(root: Object3D, holds: number, bare: ReadonlySet<Object3D>): void {
  if (bare.has(root)) return;
  const { material } = root as Partial<Mesh>;
  for (const one of ([] as (Material | undefined)[]).concat(material)) {
    if (one instanceof MeshToonMaterial && !one.transparent) holdSnow(one, holds);
  }
  for (const child of root.children) snowSettlesOnTopsOf(child, holds, bare);
}

/** Has `lying` of snow on the tops of things, 0 to 1. */
export function laySnowOnTops(lying: number): void {
  snowTop.now.set(lying, 0, -GROUND_SPHERE_RADIUS, 0);
}
