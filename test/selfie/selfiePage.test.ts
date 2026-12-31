import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Group, Mesh, Sphere, Vector3 } from 'three';
import { gameStore, SECRETS, SELFIES, selfiesToLookFor, selfieTaken } from '../../src/state/index.ts';
import { dexEntries } from '../../src/ui/CuteODex.ts';
import { besideHer, whatShows } from '../../src/selfie/inPhoto.ts';

vi.hoisted(() => Object.assign(globalThis, { __APP_VERSION__: 'test', location: { search: '', pathname: '/' } }));

const load = (collection: Record<string, unknown>): void => gameStore.hydrate({ v: 2, at: 0, purchases: 0, game: { collection }, flags: {} } as unknown as Parameters<typeof gameStore.hydrate>[0]);
const got = (): string[] => SELFIES.filter(({ id }) => gameStore.get().collection[id]?.discovered).map(({ id }) => id);
beforeEach(() => load({}));

describe('the Selfies page', () => {
  it('has every card in the total, once, and none of them is still a secret', () => {
    const entries = dexEntries();
    expect(entries.filter(({ category }) => category === 'selfie').map(({ id }) => id)).toEqual(SELFIES.map(({ id }) => id));
    expect(new Set(entries.map(({ id }) => id)).size).toBe(entries.length);
    expect(SECRETS.filter(({ id }) => SELFIES.some((card) => card.id === id))).toEqual([]);
  });

  it('keeps the two that were secrets for whoever found them', () => {
    const old = (id: string, name: string) => ({ id, name, category: 'secret', count: 1, placement: 'shelf', discovered: true });
    load({ 'secret.spicyChips': old('secret.spicyChips', 'Hot stuff'), 'secret.sparklySelfie': old('secret.sparklySelfie', 'Sparkly selfie') });
    expect(got()).toEqual(['secret.spicyChips', 'secret.sparklySelfie']);
    expect(selfiesToLookFor().map(({ id }) => id)).not.toContain('secret.sparklySelfie');
  });

  it('gives every one a photo is, and each only once', () => {
    const photo = { on: 'ferris', being: ['up in space', 'red'], seen: ['selfie.pet'] } as const;
    selfieTaken(photo);
    selfieTaken(photo);
    expect(got().sort()).toEqual(['secret.spicyChips', 'selfie.pet', 'selfie.space', 'selfie.wheel']);
    expect(got().map((id) => gameStore.get().collection[id]?.count)).toEqual([1, 1, 1, 1]);
  });

  it('gives nothing for a plain one', () => {
    selfieTaken({ on: null, being: [], seen: [] });
    selfieTaken({ on: 'race', being: [], seen: [] });
    expect(got()).toEqual([]);
  });

  it.each(SELFIES.map((card) => [card.name, card] as const))('%s can be had, and by its own need only', (_, { id, needs }) => {
    selfieTaken({
      on: 'on' in needs ? needs.on : null,
      being: 'being' in needs ? [needs.being] : [],
      seen: 'seen' in needs ? [id] : [],
    });
    expect(got()).toEqual([id]);
  });
});

/** A picture of `scene`: a hundred pixels, as many of them black as there are meshes called `name` in it. */
const drawing = (scene: Group, name: string) => (): HTMLCanvasElement => {
  const data = new Uint8ClampedArray(400).fill(200);
  let dark = 0;
  scene.traverseVisible((node) => {
    if (node.name === name) data.fill(0, dark * 4, (dark += Number(node.userData['pixels'])) * 4);
  });
  return { width: 10, height: 10, getContext: () => ({ getImageData: () => ({ data }) }) } as unknown as HTMLCanvasElement;
};

describe('what shows in a photo', () => {
  const park = (pixels: number, visible = true): Group => {
    const [scene, sign, tree] = [new Group(), new Mesh(), new Mesh()];
    sign.name = 'sign';
    sign.userData['pixels'] = pixels;
    sign.visible = visible;
    scene.add(new Mesh(), sign, tree);
    return scene;
  };
  const wanted = [{ id: 'it', seen: ['sign'], share: 0.05 }];
  it.each([
    ['big enough', 6, true, ['it']],
    ['too small', 5, true, []],
    ['not there: out of the frame, or behind something', 0, true, []],
    ['not drawn', 50, false, []],
  ] as const)('%s', (_, pixels, visible, found) => {
    const scene = park(pixels, visible);
    const before = [...scene.children];
    const picture = drawing(scene, 'sign');
    expect(whatShows(scene, picture(), picture, wanted)).toEqual(found);
    expect(scene.children, 'and the park as it was').toEqual(before);
  });
  it('has nothing of what is not in the park', () => {
    const picture = drawing(park(50), 'sign');
    expect(whatShows(new Group(), picture(), picture, wanted)).toEqual([]);
  });
});

describe('a sight beside her', () => {
  const [face, way, side] = [new Vector3(), new Vector3(0, 0, 1), new Vector3(1, 0, 0)];
  const shows = (x: number, z: number, radius = 3): number => besideHer(new Sphere(new Vector3(x, 0, z), radius), face, way, side, 1.25);
  it('shows to her left or right, and not behind her head, out of the frame or in front of her', () => {
    expect(shows(8, -10)).toBe(1);
    expect(shows(-8, -10)).toBe(1);
    expect(shows(0, -10)).toBe(0);
    expect(shows(40, -10)).toBe(0);
    expect(shows(0, 10)).toBe(0);
  });
});
