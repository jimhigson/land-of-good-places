import { Color } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { NpcSystem } from '../../src/entities/npc/NpcSystem.ts';
import type { SaveFile } from '../../src/state/save.ts';
import { ART } from '../../src/art/style/artPalette.ts';
import { PALETTE } from '../../src/core/palette.ts';

/**
 * Eli is always in the park, once, and always looks the same, unless the player
 * has that name (Jim, 29 December 2026).
 */

/** The crowd of a new game, as the park itself makes it. */
let newGame: NpcSystem;
let shirts: typeof import('../../src/art/models/shirts.ts');
let build: () => NpcSystem;
let load: (player: Record<string, unknown>) => void;

beforeAll(async () => {
  // The checked-in park, offered before anything of the park loads: see `test/lazy/castleDoor.test.ts`.
  const BUILT_PARKS = '../../scripts/lib/builtParks.mts';
  const { builtParkFileOf } = (await import(/* @vite-ignore */ BUILT_PARKS)) as {
    builtParkFileOf: (root: string, seed: number, env: Readonly<Record<string, string | undefined>>) => unknown;
  };
  (globalThis as { __LGP_RESOLVE_PARK_FILE__?: (seed: number) => unknown }).__LGP_RESOLVE_PARK_FILE__ = (asked) =>
    builtParkFileOf(new URL('../..', import.meta.url).pathname.replace(/\/$/, ''), asked, process.env);
  const HEADLESS_CANVAS = '../../scripts/headless-canvas.mjs';
  await import(/* @vite-ignore */ HEADLESS_CANVAS);
  await import('../../procgen/install.ts');
  const { buildHeadlessPark } = await import('../../scripts/park-harness.mts');
  const { NpcSystem: Npcs } = await import('../../src/entities/npc/NpcSystem.ts');
  const { gameStore } = await import('../../src/state/store.ts');
  const { writeSave, loadSave } = await import('../../src/state/save.ts');
  shirts = await import('../../src/art/models/shirts.ts');
  const { groundNear } = await import('../../src/world/building/ground.ts');
  const { world, camera } = buildHeadlessPark();
  newGame = world.npcs;
  const entries = new Map<string, string>();
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => void entries.set(key, value),
      removeItem: (key: string) => void entries.delete(key),
    },
  };
  // Another crowd in the same park, made as `World` makes its own.
  build = () => new Npcs(world.physics, camera, (x, z, y) => groundNear(world.physics, x, z, y));
  load = (player) => {
    const file = { v: 1, at: 1_754_000_000_000, purchases: 0, game: { player }, flags: { createdCharacter: true } } as unknown as SaveFile;
    expect(writeSave(file)).toBe(true);
    gameStore.hydrate(loadSave() as SaveFile);
    expect(gameStore.get().player.name).toBe(player['name']);
  };
}, 120_000);

interface Crowd {
  readonly partSources: readonly { readonly name: string }[];
  /** What the graphics card is given of each member's parts, red, green and blue. */
  readonly colour: Float32Array;
}

/** The one child called Eli in `npcs`: each drawn part's colour as the crowd holds it, and the look besides. */
function look(npcs: NpcSystem) {
  const elis = npcs.children.filter((child) => child.name === 'Eli');
  expect(elis.length, 'how many are called Eli').toBe(1);
  const { avatar, usesWheelchair } = elis[0]!;
  const member = avatar.member;
  if (!member) throw new Error('Eli is not drawn with the crowd');
  const { partSources, colour } = (npcs as unknown as { kids: { crowd: Crowd } }).kids.crowd;
  const parts: Record<string, readonly number[]> = {};
  partSources.forEach((source, part) => {
    if (!member.shown[part]) return;
    const at = (member.index * partSources.length + part) * 3;
    parts[source.name] = [...colour.subarray(at, at + 3)];
  });
  return { parts, height: avatar.height, usesWheelchair, face: [...member.variant] };
}

/** A colour as the crowd holds it: linear red, green and blue. */
const linear = (hex: number): number[] => new Color(hex).toArray().map(Math.fround);

/** Brown hair cut short, light skin and the red-and-white kit with ELI on its back. */
function expectEli({ parts, usesWheelchair }: ReturnType<typeof look>): void {
  const { KITS, packShirt, shirtCode } = shirts;
  const { body, other } = KITS.redWhite;
  expect(parts['hair.shell.crop']).toEqual(linear(PALETTE.hair));
  expect(Object.keys(parts).filter((name) => name.startsWith('hair'))).toEqual(['hair.shell.crop']);
  for (const skin of ['skull', 'hand-l', 'hand-r']) expect(parts[skin], skin).toEqual(linear(ART.kidSkin));
  for (const sleeve of ['arm-upper-l', 'arm-upper-r', 'collar']) expect(parts[sleeve], sleeve).toEqual(linear(other));
  expect(parts['hem']).toEqual(linear(body));
  const code = shirtCode({ shirt: 'football', kit: 'redWhite', name: 'Eli', number: 7, skirt: null });
  expect(Math.floor(code / 32), 'the place of the name on the sheet').toBeGreaterThan(0);
  expect(parts['torso']![0]).toBeCloseTo(packShirt(linear(body)[0]!, code), 3);
  // No bag over the name.
  expect(Object.keys(parts).filter((name) => /bag|strap|pack/i.test(name))).toEqual([]);
  expect(usesWheelchair).toBe(false);
}

describe('Eli', () => {
  it('is in a new game', () => expectEli(look(newGame)));

  it('is in a game that is gone on with, looking just the same', () => {
    load({ name: 'Wren' });
    const seen = look(build());
    expectEli(seen);
    expect(seen).toEqual(look(newGame));
  });

  it('is not in the park when the player has that name, and nobody is missing for it', () => {
    load({ name: 'Eli' });
    const { children } = build();
    expect(children.filter((child) => child.name === 'Eli')).toEqual([]);
    expect(children.length).toBe(newGame.children.length);
  });
});
