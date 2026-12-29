import { Raycaster, Vector3, type Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { CloseUp } from '../../src/art/closeUp';
import { createKid } from '../../src/art/models/kid';

/** The rim round the top of her shirt (`art/sculta/shirt_rim.sculta`): all of it to be seen, right up under her chin. */
describe.each(['as she is built', 'smooth, for a close-up'])('the rim of her shirt, %s', (how) => {
  const kid = createKid({ seasonalHat: false, backpack: false });
  if (how !== 'as she is built') new CloseUp().update(kid.root, Infinity);
  const part = (name: string): Mesh => kid.root.getObjectByName(name) as Mesh;
  const [torso, rim, skull] = [part('torso'), part('collar'), part('skull')];
  // Level, from outside, at her own middle.
  const reach = (mesh: Mesh, turn: number, y: number): number => {
    const out = new Vector3(Math.sin(turn), 0, Math.cos(turn));
    const hit = new Raycaster(out.clone().multiplyScalar(2).setY(y), out.clone().negate(), 0, 2).intersectObject(mesh, false)[0];
    return hit ? 2 - hit.distance : 0;
  };

  // Her head at rest, nodding, looking up, and tipped to one side.
  // Looking right up lifts her chin off the rim: more shirt shows there, and no hole.
  for (const [x, z, over] of [[0, 0, 12], [0.3, 0, 12], [-0.45, 0, 44], [0, 0.25, 12]] as const) {
    it(`shows all the way round with her head at ${x}, ${z}`, () => {
      kid.head.rotation.set(x, 0, z);
      kid.root.updateMatrixWorld(true);
      for (let i = 0; i < 48; i += 1) {
        // A hair off square: a ray exactly along the edge between two triangles can miss both.
        const turn = ((i + 0.1) / 48) * Math.PI * 2;
        let seen = 0;
        let bare = 0;
        for (let y = 0.7; y < 0.9; y += 0.002) {
          const [cloth, edge, head] = [reach(torso, turn, y), reach(rim, turn, y), reach(skull, turn, y)];
          if (edge > cloth && edge > head) seen += 2;
          // Shirt showing over the rim, between it and her head.
          else if (y > 0.8 && cloth > head) bare += 2;
        }
        expect(seen, `mm of rim seen at ${i}`).toBeGreaterThanOrEqual(30);
        expect(bare, `mm of shirt over the rim at ${i}`).toBeLessThanOrEqual(over);
      }
    });
  }
});
