import { readFileSync } from 'node:fs';
import { MathUtils, Vector3, type Object3D } from 'three';
import { expect, it } from 'vitest';
import { createKid } from '../src/art/models/kid.ts';
import keebKerbUrl from '../src/art/assets/keebKerb.glb?url';
import { modelBytes } from '../src/core/modelFile.ts';
import { readKeebKerbAsset } from '../src/minigames/keebKerb/glbAsset.ts';
import { createKeebKerbGlbFigure } from '../src/minigames/keebKerb/glbFigure.ts';
import { TUNING } from '../src/minigames/keebKerb/tuning.ts';
import { AT } from '../src/minigames/keebStories/hide/script.ts';
import { HIDE } from '../src/minigames/keebStories/hide/story.ts';
import { LAIN } from '../src/minigames/keebStories/hide/pie.ts';
import { KEEB_KERB_SIZE } from '../src/minigames/keebStories/sizes.ts';
import { clashOf, shapeOf, type Shape } from './support/clashes.ts';

/** Hiding in his pie, there is nothing of Keeb-Kerb to be seen but his face. */
const asset = await readKeebKerbAsset('hero', modelBytes(keebKerbUrl), { images: false });

/** The opening in the crust, in his own widths, out to the middle of its edge: `keeb_stories.sculta`'s `_edge`. */
const FACE = { across: 0.35, up: 0.26, middle: 0.5, front: 0.25 } as const;
/** Metres: under what anyone sees through a crust. */
const TOUCHING = 0.02;

/** Whether a line from there meets it. */
function meets({ corners: c, triangles: t }: Shape, from: Vector3, d: Vector3): boolean {
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i]! * 3, b = t[i + 1]! * 3, e = t[i + 2]! * 3;
    const e1x = c[b]! - c[a]!, e1y = c[b + 1]! - c[a + 1]!, e1z = c[b + 2]! - c[a + 2]!;
    const e2x = c[e]! - c[a]!, e2y = c[e + 1]! - c[a + 1]!, e2z = c[e + 2]! - c[a + 2]!;
    const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const sx = from.x - c[a]!, sy = from.y - c[a + 1]!, sz = from.z - c[a + 2]!;
    const u = (sx * px + sy * py + sz * pz) / det;
    if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
    const v = (d.x * qx + d.y * qy + d.z * qz) / det;
    if (v >= 0 && u + v <= 1 && (e2x * qx + e2y * qy + e2z * qz) / det > 0) return true;
  }
  return false;
}

function play(look: (at: number, him: Object3D, thing: (name: string) => Shape | null) => void, from: number, to: number, step: number): void {
  // His ears swing as they do in the game.
  const him = createKeebKerbGlbFigure(asset, { earPhysics: TUNING });
  const stage = HIDE.stage({ him, her: createKid(), guests: [], calm: false });
  for (let at = 0; at < to; at += step) {
    stage.pose(at, step);
    if (at < from) continue;
    stage.scene.updateMatrixWorld(true);
    look(at, him.root, (name) => {
      const thing = stage.scene.getObjectByName(`keebHouse:${name}`)!;
      return thing.visible ? shapeOf(name, [thing]) : null;
    });
  }
  stage.dispose();
}

it('is modelled for him as he lies', () => {
  const source = readFileSync(new URL('../art/sculta/keeb_stories.sculta', import.meta.url), 'utf8');
  const [back, y, z] = ['LAIN', 'LAIN_Y', 'LAIN_Z'].map((name) => Number(new RegExp(`^${name} = (.+)$`, 'm').exec(source)?.[1]));
  expect([back, y, z]).toEqual([MathUtils.radToDeg(LAIN.back), LAIN.y, LAIN.z]);
});

it('has all of him under its crust and inside its dish but his face, until he sits up', () => {
  /** Straight out of his face, but never along an edge of anything modelled square. */
  const up = new Vector3();
  const [at3, out, own] = [new Vector3(), new Vector3(), new Vector3()];
  const showing = new Map<string, string>();
  let looked = 0;
  let frames = 0;
  play((at, him, thing) => {
    const pie = thing('facepie');
    // Not every one: he only breathes.
    if (!pie || Math.round(at / 0.05) % 6 !== 0) return;
    frames += 1;
    const [x, z] = [(pie.low.x + pie.high.x) / 2, (pie.low.z + pie.high.z) / 2];
    up.set(0.0031, 0.0017, 1).transformDirection(him.matrixWorld);
    him.traverse((part) => {
      const shape = (part as { isMesh?: boolean }).isMesh ? shapeOf(part.name, [part]) : null;
      if (!shape) return;
      const seen = new Set<string>();
      for (let i = 0; i < shape.corners.length; i += 3) {
        at3.fromArray(shape.corners, i);
        const key = at3.toArray().map((n) => n.toFixed(2)).join();
        if (seen.has(key)) continue;
        seen.add(key);
        looked += 1;
        him.worldToLocal(own.copy(at3)).divideScalar(KEEB_KERB_SIZE);
        // Inside the dish; and his face, what is behind it, or under the crust.
        const inside = own.z > FACE.front || (at3.y > 0.02 && meets(pie, at3, out.set(at3.x - x + 0.0031, 0.0017, at3.z - z).normalize())); // flat-ok: a story's own flat room, off the planet
        if (inside && (Math.hypot(own.x / FACE.across, (own.y - FACE.middle) / FACE.up) < 1 || meets(pie, at3, up))) continue;
        if (!showing.has(part.name)) showing.set(part.name, `at ${at.toFixed(2)} s, ${own.toArray().map((n) => n.toFixed(2)).join()} of him`);
      }
    });
  }, AT.pie, AT.lost, 0.05);
  expect(frames).toBeGreaterThan(5);
  expect(looked).toBeGreaterThan(5000);
  expect(Object.fromEntries(showing)).toEqual({});
}, 60_000);

it('lets him out without anything of him, or of the crust round his face, going through the rest', () => {
  const clashes = new Map<string, string>();
  let frames = 0;
  play((at, him, thing) => {
    const [whole, open, bonnet] = ['facepie', 'openpie', 'piebonnet'].map(thing);
    // His sprout is a leaf: it is drawn out from under the crust's edge.
    const he = shapeOf('he', [him], (mesh) => !mesh.name.includes('sprout'))!;
    // Nor his ears, which flop down on to it.
    const earless = shapeOf('he', [him], (mesh) => !/sprout|ear/.test(mesh.name))!;
    frames += open ? 1 : 0;
    for (const [one, other] of whole ? [[he, whole]] : [[he, open!], [earless, bonnet!], [bonnet!, open!]]) {
      const clash = clashOf(one!, other!, TOUCHING);
      const pair = `${one!.name} and ${other!.name}`;
      if (clash && !clashes.has(pair)) clashes.set(pair, `from ${at.toFixed(2)} s, ${(clash.deep * 100).toFixed(0)} cm at ${clash.at.toArray().map((n) => n.toFixed(2)).join()}`);
    }
  }, AT.pie, AT.lost, 0.05);
  expect(frames).toBeGreaterThan(20);
  expect(Object.fromEntries(clashes)).toEqual({});
}, 120_000);
