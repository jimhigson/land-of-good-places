import { Color, InstancedMesh, Mesh, type MeshToonMaterial } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { HAT_COLOURS, HAT_KINDS, type HatKind } from '../../src/art/models/hats.ts';
import { anyHat } from '../../scripts/lib/lateModels.mts';

beforeAll(async () => {
  const headlessCanvas = '../../scripts/headless-canvas.mjs';
  await import(/* @vite-ignore */ headlessCanvas);
});

/** The colours in a hat, its ink left out, main part first. */
function colours(kind: HatKind, colour?: number): number[] {
  const seen: number[] = [];
  anyHat(kind, colour).root.traverse((one) => {
    if (!(one instanceof Mesh || one instanceof InstancedMesh)) return;
    const material = one.material as MeshToonMaterial;
    if (material.type !== 'MeshToonMaterial') return;
    if (!material.vertexColors) return void seen.push(material.color.getHex());
    // One mesh in several colours, the Flower Crown: each of them once.
    const paint = one.geometry.getAttribute('color');
    const painted = new Set<number>();
    for (let at = 0; at < paint.count; at += 1) painted.add(new Color(paint.getX(at), paint.getY(at), paint.getZ(at)).getHex());
    seen.push(...painted);
  });
  return seen;
}

/** Pink, sky, lemon, white, mint and ink: close to a trim somewhere, or as pale or dark as it gets. */
const SOME = [0xff9ec4, 0x7cc6f5, 0xffd94f, 0xffffff, 0x8fe0c0, 0x2b2340];

describe('a hat in a colour she chose', () => {
  it('is in it, and its trim shows against it', () => {
    let hats = 0;
    for (const kind of HAT_KINDS) {
      if (HAT_COLOURS[kind] === undefined) continue;
      hats += 1;
      for (const colour of SOME) {
        const all = colours(kind, colour);
        expect(all, `${kind} in ${colour.toString(16)}`).toContain(colour);
        const trims = all.filter((one) => one !== colour);
        expect(trims.length, `${kind} in ${colour.toString(16)} has a trim`).toBeGreaterThan(0);
        for (const trim of trims) {
          const apart = Math.hypot(...[16, 8, 0].map((bits) => ((trim >> bits) & 255) - ((colour >> bits) & 255)));
          expect(apart, `${kind}: ${trim.toString(16)} on ${colour.toString(16)}`).toBeGreaterThan(40);
        }
      }
    }
    expect(hats).toBe(5);
  });
  it('is its own colours without one, or where it is a character, a crown or Santa’s', () => {
    for (const kind of HAT_KINDS) {
      const own = HAT_COLOURS[kind];
      if (own === undefined) expect(colours(kind, 0x123456), kind).toEqual(colours(kind));
      else expect(colours(kind), kind).toContain(own);
    }
  });
});
