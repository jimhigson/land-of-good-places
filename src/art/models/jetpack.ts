import { ConeGeometry, Group, Mesh, type Object3D } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PALETTE } from '../style/bridge';
import { ART } from '../style/artPalette';
import { addOutline, decal, solid, toonMaterial } from '../style/materials';
import { visibleTop } from '../style/measure';
import { clamp01 } from '../../core/mathUtils';
import { bakedBodyMaterial, bakeModel } from '../style/bake';
import { blob, stub, type AssetHandle } from '../style/asset';

/**
 * The jet pack. Eleri's own ask, in her words: *"add a shop that sells a jet
 * pack, and when you use it your pet gets one too."*
 *
 * ## Why this is built like a hat and not like a backpack
 *
 * `art/models/backpacks.ts` writes the test down itself: *a hat is a separate
 * asset mounted on an anchor, because hats are sold in a shop, stood on display
 * stands and swapped mid-game; a backpack is part of the body, chosen once in
 * the creator, never bought and never taken off.*
 *
 * The jet pack is sold in the toy shop, stands on the toy shop's counter, and
 * is taken on and off from its space in the Cute-o-dex. Three out of three in the hat
 * column — so it is a factory returning an `AssetHandle`, mounted on an anchor,
 * exactly like `hats.ts`, and **not** a tagged-part rig sewn into the kid.
 *
 * ## The origin is the mount point, not the base
 *
 * Same deliberate reading of the asset contract `hats.ts` makes, for the same
 * reason: a hat's origin is the crown of the head so that
 * `hatAnchor.add(hat.root)` needs no offset maths. Here the origin is **the
 * point that sits against the middle of the wearer's back**, so
 *
 * ```ts
 * kid.jetpackAnchor.add(createJetpack().root);   // no offset maths
 * ```
 *
 * Geometry therefore runs both above and below y = 0 — the tanks rise past the
 * shoulders and the nozzles hang below the harness. `height` is measured from
 * the origin to the top, which is what a display plinth wants; `check:assets`
 * knows this family by its `gear.` id prefix and checks only the height half of
 * the contract, exactly as it does for `hat.`.
 *
 * ## Everything here is in metres, in the kid's `body` space
 *
 * Unlike a hat — which is authored in head units, because a hat is only ever
 * the right size relative to the skull under it — a jet pack is sized against a
 * *back*, and the torso is not scaled by anything. So these are the same metres
 * `backpacks.ts` uses, and the harness deliberately reuses that file's own
 * strap position: it is the same pair of straps over the same pair of
 * shoulders, and two files disagreeing about where a child's shoulders are is
 * how a strap ends up floating.
 */

/** Where the straps sit, copied from `backpacks.ts` — the same shoulders. */
const STRAP_Y = 0.08;
const STRAP_Z = 0.16;

/** Centre line of each tank, either side of the spine. */
const TANK_X = 0.115;
/** How far the tanks stand off the back plate. */
const TANK_Z = -0.15;

/** The mouths of the nozzles, as `boosterFire.ts` wants them, about a middle this far behind the mount point: `world/packFires.ts` draws what comes out. */
export const JETPACK_MOUTHS = Object.freeze({ bearings: [-Math.PI / 2, Math.PI / 2], out: TANK_X, lip: -0.25, size: 0.2, back: TANK_Z });

/** A jet pack's fire: the frame it burns in, and how hard, 0 to 1. */
export interface PackFire {
  readonly at: Object3D;
  thrust: number;
}

/**
 * **Every jet pack being worn in the park**, hers, her parade's and the crowd's:
 * all of their fire is one draw (`world/packFires.ts`). Whoever straps one on
 * puts it in here, and takes it out with the pack.
 */
export const WORN_PACKS = new Set<PackFire>();

export interface JetpackHandle extends AssetHandle {
  /** What comes out of its nozzles. Nothing draws it but `world/packFires.ts`. */
  readonly fire: PackFire;
  /**
   * How hard it is firing, 0..1. Drives the fire and nothing else — the flight
   * physics live in `entities/Player.ts`, because assets never contain
   * behaviour (ART_DIRECTION.md §7).
   */
  setThrust(amount: number): void;
}

/**
 * One jet pack, ready to mount on a back or stand on a shop counter.
 *
 * `scale` shrinks the whole thing for a smaller wearer — the parade's pets are
 * between 0.7 m and 1.5 m tall, and a life-size jet pack on a mouse is a mouse
 * carrying a wardrobe. It is baked into the geometry through an inner group
 * rather than written onto `root.scale`, which the contract reserves for the
 * caller's pop-in (and which `check:assets` fails an asset for spending).
 */
export function createJetpack(scale = 1): JetpackHandle {
  const root = new Group();
  root.name = 'gear.jetpack';

  const fit = new Group();
  fit.name = 'gear.jetpack:fit';
  fit.scale.setScalar(scale);
  root.add(fit);

  const tankMaterial = toonMaterial(ART.jetpackTank);
  const tankDarkMaterial = toonMaterial(ART.jetpackTankDark);
  const trimMaterial = toonMaterial(ART.jetpackTrim);
  const nozzleMaterial = toonMaterial(ART.jetpackNozzle);

  // --- the harness -----------------------------------------------------------
  // A soft plate against the back, so the tanks are strapped to something
  // rather than stuck to a jumper.
  const plate = solid(new Mesh(new RoundedBoxGeometry(0.28, 0.3, 0.09, 1, 0.045), trimMaterial));
  plate.position.set(0, 0, -0.04);
  addOutline(plate, 0.016);
  fit.add(plate);

  for (const side of [-1, 1] as const) {
    const strap = solid(new Mesh(new RoundedBoxGeometry(0.07, 0.36, 0.08, 1, 0.03), trimMaterial));
    strap.position.set(side * 0.17, STRAP_Y, STRAP_Z);
    strap.rotation.x = -0.12;
    fit.add(strap);
  }

  // --- the tanks -------------------------------------------------------------
  // Capsules rather than cylinders: no sharp edges anywhere in this park, and a
  // rounded end is what makes a tank read as a stuffed toy rocket.
  for (const side of [-1, 1] as const) {
    const tank = stub(0.085, 0.17, tankMaterial);
    tank.position.set(side * TANK_X, 0.01, TANK_Z);
    addOutline(tank, 0.016);
    fit.add(tank);

    // The nose cone on top. Tilted a couple of degrees outwards — nothing in
    // this park is plumb (ART_DIRECTION §4).
    const nose = solid(new Mesh(new ConeGeometry(0.085, 0.11, 10), tankDarkMaterial));
    nose.position.set(side * TANK_X, 0.19, TANK_Z);
    nose.rotation.z = side * -0.06;
    fit.add(nose);

    // A stripe round the middle, standing proud of the tank so it reads as a
    // painted band rather than an intersection (ART_DIRECTION §5).
    const band = decal(blob(0.089, trimMaterial, [1, 0.34, 1], { sides: 16, rings: 5 }));
    band.position.set(side * TANK_X, 0.0, TANK_Z);
    fit.add(band);

    // The nozzle it fires out of, hanging below the harness.
    const nozzle = solid(new Mesh(new ConeGeometry(0.08, 0.11, 10), nozzleMaterial));
    // Cones point +Y; this one points down.
    nozzle.rotation.x = Math.PI;
    nozzle.position.set(side * TANK_X, -0.2, TANK_Z);
    fit.add(nozzle);
  }

  // --- the fin ---------------------------------------------------------------
  // One, off to the left, because every silhouette in this park gets one
  // asymmetric feature (ART_DIRECTION §4).
  const fin = solid(new Mesh(new RoundedBoxGeometry(0.05, 0.16, 0.13, 1, 0.024), toonMaterial(PALETTE.flowerYellow)));
  fin.position.set(-TANK_X - 0.08, 0.02, TANK_Z - 0.04);
  fin.rotation.z = -0.18;
  fit.add(fin);

  const fire: PackFire = { at: fit, thrust: 0 };
  return {
    root,
    // Measured off the geometry just built, never hand-written — a written-down
    // height is a claim and a measured one is a fact.
    height: visibleTop(root),
    fire,
    setThrust: (amount) => {
      fire.thrust = clamp01(amount);
    },
  };
}

/** **The same jet pack in one mesh**, painted by its corners, for the crowd, which draws every child's in one instanced draw. */
export function createJetpackForCrowd(): Mesh {
  const pack = solid(new Mesh(bakeModel(createJetpack().root).body, bakedBodyMaterial()));
  pack.name = 'jetpack';
  return pack;
}
