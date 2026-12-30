import { type Object3D, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createKid } from '../src/art/models/kid.ts';
import { FIGURE_KIT } from '../src/art/models/pets.ts';
import keebKerbUrl from '../src/art/assets/keebKerb.glb?url';
import { modelBytes } from '../src/core/modelFile.ts';
import { readKeebKerbAsset } from '../src/minigames/keebKerb/glbAsset.ts';
import { createKeebKerbGlbFigure } from '../src/minigames/keebKerb/glbFigure.ts';
import { AT as CAKE_AT, PET_BITES as CAKE_BITES } from '../src/minigames/keebStories/cake/script.ts';
import { AT as DINNER_AT, PET_BITES as DINNER_BITES } from '../src/minigames/keebStories/dinner/script.ts';
import { createKeebStory } from '../src/minigames/keebStories/KeebStories.ts';
import { askForStory, nextStory, STORY_NAMES, takeStory } from '../src/minigames/keebStories/names.ts';
import { linesFor, talking } from '../src/minigames/keebStories/timetable.ts';
import { STORIES } from '../src/minigames/keebStories/stories.ts';
import { saveFlags } from '../src/state/flags.ts';
import type { SaveFile } from '../src/state/save.ts';
import { KEEB_STORIES_SECRET } from '../src/state/secrets.ts';
import { gameStore, walksInParade } from '../src/state/store.ts';
import { ALL_CATALOGUE_ITEMS, shopItem } from '../src/world/building/shops/catalogue.ts';
import { KEEB_KERB_PET } from '../src/world/building/shops/keebKerbPet.ts';
import { clashOf, nearest, shapeOf, type Shape } from './support/clashes.ts';
import { modelOf } from '../scripts/lib/lateModels.mts';

/** Every story Keeb-Kerb has holds together, and she sees them all before one comes round again. */
const asset = await readKeebKerbAsset('hero', modelBytes(keebKerbUrl), { images: false });

/** What lies over somebody or is pulled over her head, and is meant to touch them. */
const WORN = /^(hatsock|blanket|lampshade|leaves|flowerpot|moustache|bucket)$/;
/** What stands in the room; anything else can be held, thrown or swallowed. */
const FURNITURE = /^(oven|window|shelf|table|cloth|chair|stool|toybox|rug|beam|lamp)$/;
/** Metres. A hand on a table or a seat's cushion is under this, and nobody sees it; a child in a chair back is 20 cm. */
const MOST_IN = 0.15;
/** Her: a thing in her hands or on her lap; one that only goes by; and anything through the toy box's side, which is 8 cm thick, so 4 in at most. */
const HELD_IN = 0.09;
const PASSING_IN = 0.045;
const THROUGH_BOX = 0.03;
/** Him: he is soft, and his ears swing. */
const INTO_HIM = 0.13;
/** What he lies on, hides under and bites; test/keebPie.test.ts looks at the pie. */
const HIS_SOFT = /^keebHouse:(cushion.|facepie|openpie|piebonnet|piefill|bigcake.?)$/;
/** Seconds: nothing gets past anybody between two looks. */
const STEP = 0.05;

describe.each(STORY_NAMES.map((name) => [name, STORIES[name]] as const))('%s', (name, story) => {
  it('is itself: 20 to 35 seconds, in four to six beats', () => {
    expect(story.name).toBe(name);
    expect(story.end).toBeGreaterThanOrEqual(20);
    expect(story.end).toBeLessThanOrEqual(35);
    expect(story.beats[0]).toBe(0);
    expect(story.beats.length).toBeGreaterThanOrEqual(4);
    expect(story.beats.length).toBeLessThanOrEqual(6);
    // Each long enough to be taken in, the last included.
    [...story.beats, story.end].slice(1).forEach((to, i) => expect(to - story.beats[i]!, `beat ${i + 1}`).toBeGreaterThanOrEqual(1.1));
  });

  it('gives her time to read each thing that is said, one at a time', () => {
    for (const pets of [0, 1]) linesFor(story.lines, pets).forEach(({ from, to, says }, i) => {
      // Half a second to see it, and four words a second.
      expect(to - from, says).toBeGreaterThanOrEqual(0.5 + says.split(' ').length / 4);
      expect(from, says).toBeGreaterThanOrEqual(linesFor(story.lines, pets)[i - 1]?.to ?? 0);
      expect(says.length, says).toBeLessThanOrEqual(36);
    });
    expect(story.lines.at(-1)!.to).toBeLessThanOrEqual(story.end);
  });

  it.each([false, true])('can be played from end to end, whoever is in it (calm: %s)', async (calm) => {
    await story.fetch?.();
    const stage = story.stage({ him: createKeebKerbGlbFigure(asset), her: createKid({ wheelchair: calm }), guests: [], calm });
    const at3 = new Vector3();
    for (let at = 0; at < story.end + 3; at += 0.1) {
      stage.pose(at, 0.1);
      stage.scene.traverse((object) => {
        const { x, y, z } = object.getWorldPosition(at3);
        if (!Number.isFinite(x + y + z)) throw new Error(`${object.name} is nowhere at ${at.toFixed(1)} s`);
      });
      expect(Number.isFinite(stage.crown.x + stage.camera.position.x), `${at.toFixed(1)} s`).toBe(true);
    }
    stage.dispose();
  });

  it('opens and shuts his mouth over a moment, and only so far to talk', async () => {
    await story.fetch?.();
    const him = createKeebKerbGlbFigure(asset);
    /** How wide he is asked to open it: a smile that shows his mouth is a little open to begin with. */
    let amount = 0;
    const { pose } = him;
    him.pose = (how) => {
      amount = Math.max(how.mouthOpen ?? 0, how.inhale ?? 0);
      pose(how);
    };
    const stage = story.stage({ him, her: createKid(), guests: [], calm: false });
    const [frame, snaps] = [1 / 60, [] as string[]];
    let [was, widest, words] = [0, 0, 0];
    for (let at = 0; at < story.end; at += frame) {
      stage.pose(at, frame);
      // All the way in a tenth of a second at the quickest.
      if (Math.abs(amount - was) > frame / 0.1 + 0.001) snaps.push(`${at.toFixed(2)} s: ${was.toFixed(2)} to ${amount.toFixed(2)}`);
      was = amount;
      widest = Math.max(widest, amount);
      const said = talking(at, story.lines);
      if (said > 0 && Math.abs(said - amount) < 0.01) words = Math.max(words, amount);
    }
    stage.dispose();
    expect(snaps).toEqual([]);
    expect(widest).toBeGreaterThan(name === 'hide' ? 0.2 : 0.7);
    expect(words, 'talking').toBeGreaterThan(0.15);
    expect(words, 'talking').toBeLessThan(0.35);
  });

  // The dinner has another menu each time it is laid, three in all.
  const times = (name === 'dinner' ? [1, 2, 3] : [1]).flatMap((time) => [[false, time], [true, time]] as [boolean, number][]);
  it.each(times)('has nobody and nothing going through anybody, the furniture, the toy box or the door frame (wheelchair: %s, time %i)', async (wheelchair) => {
    await story.fetch?.();
    const [her, him] = [createKid({ wheelchair }), createKeebKerbGlbFigure(asset)];
    const pets = await Promise.all(['pet.ripika', 'pet.mouse', 'pet.snakeMint'].map(async (id) => {
      const item = shopItem(id)!;
      await item.body?.load();
      return modelOf(item);
    }));
    const stage = story.stage({ him, her, guests: pets, calm: false });
    const { mouth } = him;
    const hands = ['hand-l', 'hand-r'].map((name) => her.root.getObjectByName(name)!);
    const others: Object3D[] = [him.root, ...pets.map((pet) => pet.root)];
    const furniture: Object3D[] = [];
    const frame: Object3D[] = [];
    const boxes: Object3D[] = [];
    const loose: Object3D[] = [];
    stage.scene.traverse((object) => {
      const what = /^keebHouse:(.+)/.exec(object.name)?.[1];
      if (!what || WORN.test(what)) return;
      let house = false;
      object.traverseAncestors((above) => (house ||= above.name === 'stall:keebHouse'));
      if (house) {
        if (what !== 'door') frame.push(object);
      } else if (what === 'toybox') boxes.push(object);
      else (FURNITURE.test(what) ? furniture : loose).push(object);
    });
    const at3 = new Vector3();
    /** In front of his open mouth, or down it: food and toys go in that way. */
    const downIt = (x: number, y: number, z: number): boolean => {
      at3.set(x, y, z).sub(mouth.middle);
      return Math.hypot(at3.dot(mouth.across) / mouth.half.across, at3.dot(mouth.up) / mouth.half.up) < 1.4;
    };
    const clashes = new Map<string, string>();
    let measured = 0;
    for (let at = 0; at < story.end; at += STEP) {
      stage.pose(at, STEP);
      stage.scene.updateMatrixWorld(true);
      mouth.place();
      const drawn = (one: Object3D): Shape | null => {
        let shown = one.visible;
        one.traverseAncestors((above) => (shown &&= above.visible));
        return shown ? shapeOf(one.name, [one]) : null;
      };
      const all = (some: readonly Object3D[]): Shape[] => some.map(drawn).filter((one) => one !== null);
      // Not the box that flies: what is in the air tumbles as it likes.
      const [she, he, box, things] = [drawn(her.root), drawn(him.root), all(boxes.filter(({ position }) => position.y < 0.01)), all(loose)]; // flat-ok: a story's own flat room, off the planet
      const look = (who: string, one: Shape | null, into: readonly Shape[], most: number, may?: (x: number, y: number, z: number) => boolean): void => {
        if (one) for (const other of into) {
          measured += 1;
          const clash = clashOf(one, other, most, may);
          const pair = `${who} and ${other.name}`;
          if (clash && !clashes.has(pair)) clashes.set(pair, `from ${at.toFixed(1)} s, ${(clash.deep * 100).toFixed(0)} cm at ${clash.at.toArray().map((n) => n.toFixed(2)).join()}`);
        }
      };
      look('she', she, all([...others, ...furniture, ...frame]), MOST_IN);
      look('he', he, all(frame), MOST_IN);
      look('she', she, box, THROUGH_BOX);
      const inHand = hands.map((hand) => hand.getWorldPosition(new Vector3()));
      look('she', she, things, PASSING_IN, (x, y, z) => inHand.some((hand) => hand.distanceTo(at3.set(x, y, z)) < 0.4));
      look('she', she, things, HELD_IN);
      look('he', he, things.filter(({ name }) => !HIS_SOFT.test(name)), INTO_HIM, downIt);
      for (const thing of things) look(thing.name, thing, box, THROUGH_BOX, downIt);
    }
    stage.dispose();
    expect(measured).toBeGreaterThan(500);
    expect(Object.fromEntries(clashes)).toEqual({});
  }, 120_000);
});

describe.each(STORY_NAMES)('in her wheelchair, %s', (name) => {
  it('has her sat in it from beginning to end, its wheels on the floor, and a place for it where there was a seat for her', async () => {
    const story = STORIES[name];
    await story.fetch?.();
    const her = createKid({ wheelchair: true });
    const stage = story.stage({ him: createKeebKerbGlbFigure(asset), her, guests: [], calm: true });
    const { chair } = her.wheelchair!;
    const tyres = chair.meshes.filter((mesh) => mesh.name.startsWith('wheelchair.tyre'));
    const rug = stage.scene.getObjectByName('keebHouse:rug')!;
    expect(stage.scene.getObjectByName('keebHouse:chair'), 'his chair').toBeUndefined();
    stage.scene.updateMatrixWorld(true);
    const cloth = stage.scene.getObjectByName('keebHouse:cloth');
    if (cloth) expect(shapeOf('cloth', [cloth])!.low.y, 'the tablecloth, off the floor').toBeGreaterThan(rug.position.y + 0.05); // flat-ok: as below
    let [seen, down] = [0, 0];
    const wrong = new Set<string>();
    for (let at = 0; at < story.end; at += 0.1) {
      stage.pose(at, 0.1);
      if (!her.root.visible) continue;
      seen += 1;
      stage.scene.updateMatrixWorld(true);
      if (!chair.root.visible || chair.root.parent !== her.root) wrong.add(`${at.toFixed(1)} s: out of it`);
      // On her seat, with her feet out in front of her.
      if (her.limbs.leftLeg.rotation.x > -0.9 || her.limbs.rightLeg.rotation.x > -0.9) wrong.add(`${at.toFixed(1)} s: stood up`);
      const low = shapeOf('tyres', tyres)!.low.y - rug.position.y; // flat-ok: a story's own flat room, off the planet
      if (low < -0.02) wrong.add(`${at.toFixed(1)} s: ${(low * -100).toFixed(0)} cm in the floor`);
      if (low < 0.03) down += 1;
    }
    stage.dispose();
    expect([...wrong]).toEqual([]);
    // Thrown up by a hiccup, and over his doorstep; else on the floor.
    expect(down / seen, 'of the time on the floor').toBeGreaterThan(name === 'hiccups' ? 0.8 : 0.99);
  });
});

describe.each([
  ['dinner', 'petbit', DINNER_BITES, DINNER_AT.share],
  ['cake', 'petcake', CAKE_BITES, CAKE_AT.saved],
] as const)('the food he shares at the end of %s', (name, bit, bites, shares) => {
  // One of every body there is, and three at once.
  const lines = [['pet.bunny'], ['pet.ripika', 'pet.mouse', 'pet.snakeMint'], ['pet.puff', 'pet.axolotl', 'pet.kitten'], ['pet.snakeRainbow', 'pet.ripikaWild', 'pet.puff'], ['toy.star', 'toy.biscuit', 'egg.prize.star']];
  beforeEach(() => {
    // Trilla's notes are painted as she is made.
    const ink: object = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ink }) });
  });
  afterEach(() => void vi.unstubAllGlobals());

  it.each(lines.flatMap((ids) => [false, true].map((wheelchair) => [ids.join(', '), wheelchair, ids] as const)))('gives %s a bit each, up to the mouth and less after each bite (wheelchair: %s)', async (_, wheelchair, ids) => {
    const pets = await Promise.all(ids.map(async (id) => {
      const item = shopItem(id)!;
      await item.body?.load();
      return modelOf(item);
    }));
    const [her, him] = [createKid({ wheelchair }), createKeebKerbGlbFigure(asset)];
    const stage = STORIES[name].stage({ him, her, guests: pets, calm: false });
    const bits: Object3D[] = [];
    const solid: Object3D[] = [];
    stage.scene.traverse((object) => {
      const what = /^keebHouse:(.+)/.exec(object.name)?.[1];
      if (what === bit) bits.push(object);
      else if (what && (FURNITURE.test(what) || /^bigcake/.test(what))) solid.push(object);
    });
    expect(bits).toHaveLength(ids.length);
    const sizes: number[][] = ids.map(() => []);
    for (let at = shares; at < STORIES[name].end; at += STEP) {
      stage.pose(at, STEP);
      stage.scene.updateMatrixWorld(true);
      const bitten = bites.filter((bite) => at >= bite).length;
      for (const [i, one] of bits.entries()) {
        expect(one.visible, `${ids[i]}'s at ${at.toFixed(1)} s`).toBe(bitten < bites.length && (one.visible || at > bites[0]! - 1));
        if (!one.visible) continue;
        const piece = shapeOf('bit', [one])!;
        const what = `${ids[i]}'s at ${at.toFixed(2)} s`;
        for (const other of [her.root, him.root, ...pets.map(({ root }) => root), ...solid]) {
          if (!other.visible || (other === him.root && at < shares + 1.5)) continue;
          // His own hand has it until it goes; nobody else is touched, and its own pet no deeper than its lips.
          // A snake may flick its tongue into its own.
          const own = other === pets[i]!.root;
          const clash = clashOf(piece, shapeOf(other.name, [other], (mesh) => !own || !mesh.name.includes('snake-tongue'))!, 0.02);
          expect(clash && `${other.name} ${(clash.deep * 100).toFixed(1)} cm`, what).toBeNull();
        }
        if (at < bites[0]! - 0.05) continue;
        // On its mouth: as near its face as makes no odds.
        const face = shapeOf('pet', [pets[i]!.root])!;
        const gap = Math.min(nearest(piece, face), nearest(face, piece));
        expect(gap, `${what}: from its face`).toBeLessThan(0.03);
        sizes[i]!.push(one.scale.x);
      }
    }
    for (const each of sizes) expect(new Set(each).size, 'sizes it is seen at').toBe(bites.length);
    stage.dispose();
  }, 120_000);
});

describe('whoever is walking with her', () => {
  afterEach(() => void vi.unstubAllGlobals());

  // One that a story could not seat threw as it was built, and the curtain opened again on the park with nothing played.
  it('can come in: every story opens with any pet or toy she can have out', async () => {
    const ink: object = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ink }) });
    const companions = ALL_CATALOGUE_ITEMS.filter(({ id, kind }) => walksInParade(kind) && id !== KEEB_KERB_PET.id);
    expect(companions.some(({ kind }) => kind === 'toy')).toBe(true);
    const refused: string[] = [];
    for (const item of companions) {
      await item.body?.load();
      for (const story of Object.values(STORIES)) {
        await story.fetch?.();
        try {
          story.stage({ him: createKeebKerbGlbFigure(asset), her: createKid({ wheelchair: true }), guests: [modelOf(item)], calm: false }).dispose();
        } catch (error) {
          refused.push(`${story.name}, ${item.id}: ${String(error)}`);
        }
      }
    }
    expect(refused).toEqual([]);
  }, 120_000);
});

describe('which is next', () => {
  /** What she sees, visit after visit; `ends` says whether she sees it out. */
  function visits(count: number, ends: (name: string) => boolean, from: { seen?: string[]; begun?: string[] } = {}): string[] {
    let { seen = [], begun = [] } = from;
    return Array.from({ length: count }, () => {
      const name = nextStory({ keebStories: seen, keebStoriesBegun: begun });
      // As the save keeps them: the latest last.
      begun = [...begun.filter((one) => one !== name), name];
      if (ends(name)) seen = [...seen.filter((one) => one !== name), name];
      return name;
    });
  }

  it('is the dinner first, and then each of the others before one again, seen out or skipped', () => {
    expect(STORY_NAMES[0]).toBe('dinner');
    for (const ends of [true, false]) expect(visits(15, () => ends)).toEqual([...STORY_NAMES, ...STORY_NAMES, ...STORY_NAMES]);
  });

  it('is one she skipped before one she has seen out, once all have been round, and never the one she has just had', () => {
    let skips = 1;
    expect(visits(7, (name) => name !== 'cake' || skips-- <= 0)).toEqual([...STORY_NAMES, 'cake', 'dinner']);
    // One she always skips comes every other time.
    expect(visits(9, (name) => name !== 'hiccups').slice(5)).toEqual(['dinner', 'hiccups', 'tidy', 'hiccups']);
  });

  it('goes by what is seen in a save from before the other list, and passes over one this build no longer has', () => {
    const old = (seen: string[]): string => nextStory({ keebStories: seen, keebStoriesBegun: seen });
    expect(old(['tidy'])).toBe('dinner');
    expect(old(['a story from last year', ...STORY_NAMES])).toBe('dinner');
  });
});

describe('which is next, as she watches', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** Goes in, watches this much of the one he has for her, and leaves. */
  async function watch(share: number): Promise<string> {
    const showing = takeStory();
    const game = await createKeebStory(showing);
    const { end } = STORIES[showing.name];
    const input = { hold: false, holdPressed: false, holdReleased: false, quit: false, pad: null, mouse: false };
    // Its last frame lands on the end, or just past it.
    for (let elapsed = 0; elapsed < end * share + 0.1; elapsed += 0.1) game.update({ dt: 0.1, elapsed: Math.min(elapsed, end * share), input });
    game.dispose();
    return showing.name;
  }

  /** A child's save, as it is read; none is a new child. */
  function load(save: SaveFile = { v: 2, at: 0, purchases: 0, game: {}, flags: { createdCharacter: true } }): void {
    gameStore.hydrate(save);
    saveFlags.hydrate(save.flags);
  }

  beforeEach(async () => {
    vi.stubGlobal('window', globalThis);
    // Himself, without the pictures on him: there is no browser here to read them.
    const kit = await FIGURE_KIT.load();
    vi.spyOn(FIGURE_KIT, 'load').mockResolvedValue({ ...kit, loadKeebKerbAsset: async () => asset });
    // A save from before there were stories.
    load();
  });

  it('is another once one has begun, whether she sees it out or leaves, and so it is when she comes back another day', async () => {
    const shown: string[] = [];
    for (const share of [0.02, 1, 0.5, 0.98, 0]) {
      shown.push(await watch(share));
      load(JSON.parse(JSON.stringify({ v: 2, at: 0, purchases: 0, game: gameStore.savedGame(), flags: saveFlags.snapshot() })));
    }
    expect(shown).toEqual([...STORY_NAMES]);
    expect(saveFlags.keebStories).toEqual(['tidy']);
    // A save from before it was kept what had begun: only what she saw to its end.
    load({ v: 2, at: 0, purchases: 0, game: {}, flags: { createdCharacter: true, keebStories: ['dinner', 'tidy'] } });
    expect(await watch(0.5)).toBe('cake');
    expect(await watch(0.5)).toBe('hide');
  });

  it('gives her the secret once she has watched every one of them to its end, and once only', async () => {
    const found: string[] = [];
    const stop = gameStore.onCollect((id) => found.push(id));
    // She leaves the second, and sees the four others out.
    for (const [k, name] of STORY_NAMES.entries()) expect(await watch(k === 1 ? 0.98 : 1)).toBe(name);
    expect(found, 'with one of them left early').toEqual([]);
    expect(await watch(1), 'the one she left').toBe('tidy');
    expect(found).toEqual([KEEB_STORIES_SECRET]);
    // Reloaded, and round again: hers still, and not found anew.
    load(JSON.parse(JSON.stringify({ v: 2, at: 0, purchases: 0, game: gameStore.savedGame(), flags: saveFlags.snapshot() })));
    expect(gameStore.get().collection[KEEB_STORIES_SECRET]?.discovered).toBe(true);
    expect(await watch(1)).toBe('dinner');
    expect(found).toEqual([KEEB_STORIES_SECRET]);
    stop();
  });

  it('plays each to its end for a child in a wheelchair, and she is in it', async () => {
    load({ v: 2, at: 0, purchases: 0, game: { player: { wheelchair: true } }, flags: { createdCharacter: true } });
    const seated: string[] = [];
    for (const name of STORY_NAMES) {
      const { stage } = STORIES[name];
      vi.spyOn(STORIES[name], 'stage').mockImplementation((cast) => {
        if (cast.her.wheelchair) seated.push(name);
        return stage(cast);
      });
    }
    for (const name of STORY_NAMES) expect(await watch(1)).toBe(name);
    expect(seated).toEqual([...STORY_NAMES]);
    expect(saveFlags.keebStories).toEqual([...STORY_NAMES]);
  });

  it('is no nearer for one shown by a link', async () => {
    for (const name of [...STORY_NAMES, null]) {
      askForStory(name);
      expect(await watch(1)).toBe(name ?? 'dinner');
    }
    expect(saveFlags.keebStories).toEqual([]);
    expect(saveFlags.keebStoriesBegun).toEqual([]);
    expect(gameStore.get().collection[KEEB_STORIES_SECRET]).toBeUndefined();
    expect(takeStory()).toEqual({ name: 'dinner', counts: true });
  });
});
