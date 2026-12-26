import { modelBytes } from '../../core/modelFile';
import { farLevels, NOT_IN_SHADOW_MAP } from '../../core/detail';
import { Group, Mesh } from 'three';
import cruiserCarUrl from '../assets/cruiserCar.glb?url';
import { readGlbParts, type GlbPart } from '../style/glb';
import { addSmoothOutline, markShared, solid, toonMaterial } from '../style/materials';
import { PALETTE } from '../../core/palette';
import { CRUISER_CAR_PARTS, type CruiserCarPart } from '../../world/coaster/cart';

/**
 * **The Sky Cruiser's car**, modelled in Sculta (`art/sculta/cruiser_car.sculta`)
 * and read once at module load.
 *
 * Jim, 17 Dec 2026: *"remodel the roller coaster car for the sky cruiser -
 * this time, use sculta, not blender"*. It replaces a pink box with a lemon
 * box on its nose: a rounded tub with a padded rim and bumper, a star on each
 * side, two rows of seats and four toy wheels.
 *
 * Everything it has to agree with — its size, where the seats are, how high
 * the cushions are, where the rails run — was read from the game when it was
 * built (`scripts/build-cruiser-car.mts`), and that script measured the
 * `.glb` against the same numbers before packing it. The geometry is shared
 * by every car on the ride, so `disposeTree` must leave the module's buffers
 * alone. Each car has its own materials, so each can be its own colour.
 */
const parts: Map<string, GlbPart> = new Map(
  [...readGlbParts(modelBytes(cruiserCarUrl))].map(([name, part]) => [name, { ...part, geometry: farLevels(part.geometry) }]),
);
for (const part of parts.values()) markShared(part.geometry);

/** A car's colours, part by part: what {@link createCruiserCar} paints over the drawn car. */
export type CruiserCarPaint = Partial<Readonly<Record<CruiserCarPart, number>>>;

/** Each part's colour, from the palette the model's own materials were written from. */
const COLOURS: Readonly<Record<CruiserCarPart, number>> = {
  tub: PALETTE.markerPink,
  trim: PALETTE.markerLemon,
  seats: PALETTE.markerMint,
  wheels: PALETTE.ink,
};

/** Outline widths: the silhouette parts only, per ART_DIRECTION §2. The wheels are ink already. */
const OUTLINES: Partial<Record<CruiserCarPart, number>> = { tub: 0.02, trim: 0.016, seats: 0.016 };

/**
 * A new car, its origin on the track's centre line under the middle of the
 * car, +Z forward — the frame `Coaster.ts`'s `cart` group already rides in.
 * `paint` recolours any of its parts; a part it leaves out keeps the drawn
 * car's colour.
 */
export function createCruiserCar(paint: CruiserCarPaint = {}): Group {
  const root = new Group();
  root.name = 'cruiser-car';
  for (const name of CRUISER_CAR_PARTS) {
    const part = parts.get(name);
    if (!part) {
      throw new Error(
        `cruiserCar: the asset has no part named '${name}'. Re-run scripts/build-cruiser-car.mts, ` +
          `which refuses to pack a model missing one.`,
      );
    }
    const mesh = new Mesh(part.geometry, toonMaterial(paint[name] ?? COLOURS[name]));
    mesh.name = name;
    mesh.position.copy(part.position);
    mesh.quaternion.copy(part.quaternion);
    mesh.scale.copy(part.scale);
    // Only the tub casts, as only the old body did: it is the car's whole
    // silhouette from above, and each caster is one more draw in the shadow pass.
    if (name === 'tub') solid(mesh);
    else {
      mesh.receiveShadow = true;
      mesh.userData[NOT_IN_SHADOW_MAP] = true;
    }
    const outline = OUTLINES[name];
    if (outline !== undefined) addSmoothOutline(mesh, outline);
    root.add(mesh);
  }
  return root;
}
