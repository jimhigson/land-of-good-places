import '../headless-canvas.mjs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BufferGeometry, Mesh, Scene, SkinnedMesh, Vector3, type Object3D } from 'three';
import { createKid } from '../../src/art/models/kid.ts';
import { readKeebKerbAsset } from '../../src/minigames/keebKerb/glbAsset.ts';
import { createKeebKerbGlbFigure } from '../../src/minigames/keebKerb/glbFigure.ts';
import { STORY_NAMES } from '../../src/minigames/keebStories/names.ts';
import { STORIES } from '../../src/minigames/keebStories/stories.ts';
import { sweepCoplanar, type CoplanarPair } from '../coplanar-sweep.mts';

/**
 * **Keeb-Kerb's five story rooms, swept for faces in one plane** (Jim, 29 Dec
 * 2026: *"the toy box ... has overlapping faces that flicker"*). They are scenes
 * of their own behind a curtain, so the park's sweep never sees them, and a
 * thing in them is one mesh of several shells, which that sweep takes for one
 * surface. Here every shell is an object, seen from anywhere, and the story is
 * looked at once a second.
 */

/** Two of Sculta's corners this near are one: it writes them once a face. */
const WELD = 1e5;
/** Flicker, at the few metres these cameras stand off: two millimetres apart is plenty there. */
const TOLERANCES = { fighting: 1e-4, near: 2e-3 };

/** A mesh as the closed shells it is made of. */
export function shellsOf(geometry: BufferGeometry): BufferGeometry[] {
  const position = geometry.getAttribute('position');
  const at = new Map<string, number>();
  const parent: number[] = [];
  const root = (i: number): number => {
    let r = i;
    while (parent[r] !== r) r = parent[r]!;
    while (parent[i] !== r) [parent[i], i] = [r, parent[i]!];
    return r;
  };
  const corner = Array.from({ length: position.count }, (_, i) => {
    const key = `${Math.round(position.getX(i) * WELD)},${Math.round(position.getY(i) * WELD)},${Math.round(position.getZ(i) * WELD)}`;
    if (!at.has(key)) {
      at.set(key, parent.length);
      parent.push(parent.length);
    }
    return at.get(key)!;
  });
  const count = geometry.index?.count ?? position.count;
  const vertex = (i: number): number => geometry.index?.getX(i) ?? i;
  for (let i = 0; i < count; i += 3) {
    const a = root(corner[vertex(i)]!);
    parent[root(corner[vertex(i + 1)]!)] = a;
    parent[root(corner[vertex(i + 2)]!)] = a;
  }
  const shells = new Map<number, number[]>();
  for (let i = 0; i < count; i += 3) {
    const shell = root(corner[vertex(i)]!);
    if (!shells.has(shell)) shells.set(shell, []);
    shells.get(shell)!.push(vertex(i), vertex(i + 1), vertex(i + 2));
  }
  return [...shells.values()].map((index) => {
    const one = new BufferGeometry();
    one.setAttribute('position', position);
    one.setIndex(index);
    return one;
  });
}

/** All that is drawn of it now, but for who is in it, every shell an object. */
function shells(scene: Object3D, kept: Map<BufferGeometry, BufferGeometry[]>): Scene {
  const all = new Scene();
  scene.updateMatrixWorld(true);
  scene.traverseVisible((object) => {
    if (!(object instanceof Mesh) || object instanceof SkinnedMesh) return;
    const named: string[] = [];
    for (let at: Object3D | null = object; at && at !== scene; at = at.parent) named.unshift(at.name);
    const name = named.find((one) => one.startsWith('keebHouse:')) ?? (named.join('/') || object.geometry.type);
    const geometry = object.geometry as BufferGeometry;
    if (!kept.has(geometry)) kept.set(geometry, shellsOf(geometry));
    for (const [i, shell] of kept.get(geometry)!.entries()) {
      const one = new Mesh(shell, object.material);
      one.name = `${name}#${i}`;
      one.matrixAutoUpdate = false;
      one.matrix.copy(object.matrixWorld);
      all.add(one);
    }
  });
  return all;
}

export interface StoryFinding extends CoplanarPair {
  readonly story: string;
  readonly seconds: number;
}

/** The worst of each pair in each story, and how many looks were taken. */
export async function sweepStoryRooms(): Promise<{ findings: StoryFinding[]; looks: number; shells: number }> {
  const bytes = readFileSync(resolve(import.meta.dirname, '../../src/art/assets/keebKerb.glb'));
  const asset = await readKeebKerbAsset('hero', bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, { images: false });
  const worst = new Map<string, StoryFinding>();
  const toEye = new Vector3();
  let looks = 0;
  let count = 0;
  for (const name of STORY_NAMES) {
    const story = STORIES[name];
    await story.fetch?.();
    const [him, her] = [createKeebKerbGlbFigure(asset, { outlines: false }), createKid()];
    const stage = story.stage({ him, her, guests: [], calm: true });
    him.root.removeFromParent();
    her.root.removeFromParent();
    const kept = new Map<BufferGeometry, BufferGeometry[]>();
    for (let at = 0; at <= story.end; at += 1) {
      stage.pose(at, 1);
      looks += 1;
      for (const pair of sweepCoplanar(shells(stage.scene, kept), TOLERANCES, null).pairs) {
        // From behind it is not drawn: the undersides of all that stands on the floor.
        if (toEye.copy(stage.camera.position).sub(pair.at).dot(pair.normal) <= 0) continue;
        const key = `${name}|${pair.a}|${pair.b}`;
        const was = worst.get(key);
        if (!was || pair.area > was.area) worst.set(key, { ...pair, story: name, seconds: at });
      }
    }
    for (const some of kept.values()) count += some.length;
    stage.dispose();
  }
  return { findings: [...worst.values()].sort((a, b) => b.area - a.area), looks, shells: count };
}
