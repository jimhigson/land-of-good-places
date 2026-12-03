import {
  type BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  type Material,
  Mesh,
  OctahedronGeometry,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import { addOutline, inkTint, toonMaterial } from '../../art/style/materials';
import { ABILITY, type Ability } from './abilities';
import { KEEB_KERB_LOOK as LOOK } from './gameKit';

/**
 * **What each copy ability looks like on a head** — one owner, worn by the
 * creature that carries it and by Keeb-Kerb once she has swallowed it, so a
 * child learns the rule by looking: *what it has on its head is what you get.*
 *
 * | ability | trinket                                                  |
 * |---------|----------------------------------------------------------|
 * | Bubble  | a big wobbly bubble, see-through, with a shine           |
 * | Spark   | a crown of little yellow spikes round a twinkling spark  |
 * | Leaf    | a leaf parasol on a stalk                                |
 * | Boing   | a coiled spring with a ball on top                       |
 *
 * Sizes are in body widths, sitting on `y = 0` (the top of a head). Built
 * from toon materials only (the bubble is the see-through toon the rescue
 * bubble already uses), so wearing one never links a new program mid-play.
 */

export interface Trinket {
  readonly root: Group;
  /**
   * Moves it: `time` in seconds; `busy` is 0..1, how hard the ability is
   * working right now (a zap, a spin, a bounce), for a bigger wiggle.
   */
  animate(time: number, busy: number): void;
}

/** Owns what the trinkets make, for one dispose. */
export class TrinketKit {
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: Material[] = [];
  readonly sphere = this.geometry(new SphereGeometry(0.5, 16, 12));

  geometry<T extends BufferGeometry>(made: T): T {
    this.geometries.push(made);
    return made;
  }

  material<T extends Material>(made: T): T {
    this.materials.push(made);
    return made;
  }

  dispose(): void {
    for (const made of this.geometries) made.dispose();
    for (const made of this.materials) made.dispose();
  }
}

/** Builds `ability`'s trinket. `outlines` inks the solid parts, as the hero is inked. */
export function createTrinket(kit: TrinketKit, ability: Ability, outlines = true): Trinket {
  const info = ABILITY[ability];
  const root = new Group();
  root.name = `keebKerb:trinket:${ability}`;
  const main = kit.material(toonMaterial(info.colour));
  const accent = kit.material(toonMaterial(info.accent));
  const ink = (mesh: Mesh, thickness: number, colour: number): void => {
    if (!outlines) return;
    const line = addOutline(mesh, thickness, inkTint(colour));
    kit.geometry(line.geometry);
    kit.material(line.material as Material);
  };

  switch (ability) {
    case 'bubble': {
      const glass = kit.material(toonMaterial(info.colour, { transparent: true, opacity: 0.5 }));
      const shine = kit.material(toonMaterial(0xffffff));
      const bubble = new Group();
      bubble.position.set(0, 0.2, 0);
      root.add(bubble);
      const ball = new Mesh(kit.sphere, glass);
      ball.scale.setScalar(0.42);
      bubble.add(ball);
      const glint = new Mesh(kit.sphere, shine);
      glint.scale.set(0.09, 0.06, 0.03);
      glint.position.set(-0.08, 0.1, 0.18);
      glint.rotation.z = 0.6;
      bubble.add(glint);
      const little = new Mesh(kit.sphere, glass);
      little.scale.setScalar(0.14);
      little.position.set(0.24, 0.02, 0.04);
      root.add(little);
      return {
        root,
        animate(time, busy) {
          const wobble = Math.sin(time * 5) * (0.05 + busy * 0.1);
          bubble.scale.set(1 + wobble, 1 - wobble, 1 + wobble * 0.5);
          little.position.y = 0.02 + Math.sin(time * 3.1) * 0.05;
        },
      };
    }
    case 'spark': {
      const spikes = new Group();
      root.add(spikes);
      const cone = kit.geometry(new ConeGeometry(0.05, 0.17, 6));
      for (let i = 0; i < 5; i++) {
        const angle = (i / 5) * Math.PI * 2;
        const spike = new Mesh(cone, main);
        spike.position.set(Math.sin(angle) * 0.13, 0.06, Math.cos(angle) * 0.13);
        spike.rotation.set(Math.cos(angle) * 0.5, 0, -Math.sin(angle) * 0.5);
        spikes.add(spike);
      }
      const band = new Mesh(kit.geometry(new TorusGeometry(0.13, 0.03, 6, 16)), main);
      band.rotation.x = Math.PI / 2; // flat-ok: object-local, a band round a head that carries its own up
      band.position.y = 0.01;
      spikes.add(band);
      const spark = new Mesh(kit.geometry(new OctahedronGeometry(0.1, 0)), accent);
      spark.position.y = 0.26;
      root.add(spark);
      ink(spark, 0.025, info.colour);
      return {
        root,
        animate(time, busy) {
          spikes.rotation.y = time * (0.8 + busy * 10);
          spark.rotation.y = time * 3;
          spark.scale.setScalar(1 + Math.abs(Math.sin(time * 9)) * (0.25 + busy * 0.8));
        },
      };
    }
    case 'leaf': {
      const parasol = new Group();
      root.add(parasol);
      const stalk = new Mesh(kit.geometry(new CylinderGeometry(0.02, 0.025, 0.3, 6)), kit.material(toonMaterial(LOOK.sproutStem)));
      stalk.position.y = 0.15;
      parasol.add(stalk);
      const leaf = new Mesh(kit.sphere, main);
      leaf.scale.set(0.62, 0.09, 0.4);
      leaf.position.y = 0.32;
      parasol.add(leaf);
      ink(leaf, 0.03, info.colour);
      const rib = new Mesh(kit.sphere, accent);
      rib.scale.set(0.5, 0.03, 0.04);
      rib.position.y = 0.36;
      parasol.add(rib);
      return {
        root,
        animate(time, busy) {
          parasol.rotation.z = Math.sin(time * 2.2) * 0.12;
          parasol.rotation.y = busy > 0 ? time * 22 : Math.sin(time * 1.3) * 0.3;
        },
      };
    }
    case 'boing': {
      const spring = new Group();
      root.add(spring);
      const coil = kit.geometry(new TorusGeometry(0.08, 0.026, 6, 14));
      for (let i = 0; i < 3; i++) {
        const ring = new Mesh(coil, main);
        ring.rotation.x = Math.PI / 2 + 0.25;
        ring.position.y = 0.04 + i * 0.065;
        spring.add(ring);
      }
      const ball = new Mesh(kit.sphere, accent);
      ball.scale.setScalar(0.2);
      ball.position.y = 0.28;
      spring.add(ball);
      ink(ball, 0.03, info.colour);
      return {
        root,
        animate(time, busy) {
          const boing = Math.sin(time * (6 + busy * 10)) * (0.12 + busy * 0.3);
          spring.scale.set(1 - boing * 0.3, 1 + boing, 1 - boing * 0.3);
        },
      };
    }
  }
}
