import { beforeAll, describe, expect, it } from 'vitest';
import type { FrameContext } from '../../src/core/types';
import type { Player } from '../../src/entities/Player';
import type { CharacterStore } from '../../src/state/store';
import type { InteractZone } from '../../src/world/interact';
import type { Actor, ActorParts } from '../../src/world/players';
import type { SpaceTransitionControls } from '../../src/world/SpaceManager';
import type { World } from '../../src/world/World';

/**
 * **What is done in the park is done for the child who asked** (the two
 * worked examples of `HANDOFF-mp-s2-seam.md`, and the rule that keeps an
 * unconverted subsystem from acting on the wrong child).
 *
 * The real park, headless (`scripts/park-harness.mts`), with two real
 * `Player`s: player one by `World.attachPlayer`, a second by
 * `World.attachVisitor`, seated in the park's list with a store of her own.
 * Every park module is imported after the checked-in park is offered
 * (`test/lazy/castleDoor.test.ts` says why).
 *
 * **Seen red** (1 Jan 2027, park 5), each by taking its clause out:
 * `Flowers.pick` giving the flower to player one's store ("a flower in bloom
 * was found: expected null not to be null" and "expected 7 to be 8");
 * `zonesFor` handing her every zone ("expected 50 to be +0", the zones that
 * are not every child's); `ParkTrain.lookout` looking out for player one
 * alone ("the train looks out for her: expected false to be true");
 * `Selection` not handing on whose it is ("expected false to be true");
 * the kick made for player one whoever asks ("expected undefined to be true").
 */

let world: World;
let one: Player;
let two: Player;
let first: Actor;
let second: Actor;
let hers: CharacterStore;
let mine: CharacterStore;
let zonesFor: typeof import('../../src/world/interact').zonesFor;
let SelectionClass: typeof import('../../src/world/Selection').Selection;
let IsoCameraClass: typeof import('../../src/core/IsoCamera').IsoCamera;
let Vector3Class: typeof import('three').Vector3;
let terrainHeight: (x: number, z: number) => number;

/** Stands `player` on the lawn at (x, z), as a put-down does. */
function stand(player: Player, x: number, z: number): void {
  // The headless park brings a new child in on the cat bus: she is taken off it first.
  if (player.riding) player.endRide({ x, y: terrainHeight(x, z), z });
  player.teleportTo(x, terrainHeight(x, z), z, 0);
}

const flowersOf = (store: CharacterStore): number => store.get().inventory.filter((item) => item.kind === 'flower').length;

beforeAll(async () => {
  const BUILT_PARKS = '../../scripts/lib/builtParks.mts';
  const { builtParkFileOf } = (await import(/* @vite-ignore */ BUILT_PARKS)) as {
    builtParkFileOf: (root: string, seed: number, env: Readonly<Record<string, string | undefined>>) => unknown;
  };
  (globalThis as { __LGP_RESOLVE_PARK_FILE__?: (seed: number) => unknown }).__LGP_RESOLVE_PARK_FILE__ = (asked) =>
    builtParkFileOf(new URL('../..', import.meta.url).pathname.replace(/\/$/, ''), asked, process.env);
  const HEADLESS_CANVAS = '../../scripts/headless-canvas.mjs';
  await import(/* @vite-ignore */ HEADLESS_CANVAS);
  await import('../../procgen/install.ts');
  const HARNESS = '../../scripts/park-harness.mts';
  const { buildHeadlessPark } = (await import(/* @vite-ignore */ HARNESS)) as { buildHeadlessPark: () => { world: World } };
  const { Vector3 } = await import('three');
  Vector3Class = Vector3;
  IsoCameraClass = (await import('../../src/core/IsoCamera')).IsoCamera;
  const { Player: PlayerClass } = await import('../../src/entities/Player');
  const { guestProfile } = await import('../../src/state/profile');
  mine = (await import('../../src/state/store')).gameStore;
  zonesFor = (await import('../../src/world/interact')).zonesFor;
  SelectionClass = (await import('../../src/world/Selection')).Selection;
  terrainHeight = (await import('../../src/world/terrain')).terrainHeight;

  world = buildHeadlessPark().world;
  one = new PlayerClass(world.physics, new IsoCameraClass(), new Vector3(0, 0, 0));
  hers = guestProfile(2).store;
  two = new PlayerClass(world.physics, new IsoCameraClass(), new Vector3(30, 0, 30), hers);
  world.attachPlayer(one);
  const doors: SpaceTransitionControls = { cancelWalk: () => {}, snapCamera: () => {}, iris: (midpoint) => midpoint() };
  world.attachVisitor(two, doors);
  first = world.players.first;
  second = world.players.of(two)!;
  // What a game puts round her: here, her own store and nothing else.
  world.players.seat(second, { store: hers, walkTo: () => false } as unknown as ActorParts);
  stand(one, 3, 4);
  stand(two, 30, 30);
}, 120_000);

describe('the park\'s list of players, on the real park', () => {
  it('has both children, player one first, and player one is the default', () => {
    expect(world.players.all.length).toBe(2);
    expect(first.index).toBe(0);
    expect(first.player).toBe(one);
    expect(second.index).toBe(1);
    expect(second.store).toBe(hers);
    expect(first.store).toBe(mine);
    expect(world.players.or(undefined)).toBe(first);
  });

  it('a second child is offered only what serves every child, and player one everything', () => {
    const all = world.interactZones();
    const forHer = zonesFor(world.interactZones(second), second, []);
    const notEveryones = forHer.filter((zone) => !zone.everyone).length;
    process.stderr.write(`actionsForEach: player one is offered ${all.length} zones, a second child ${forHer.length} (${forHer.filter((zone) => zone.id.startsWith('flower:')).length} flowers)\n`);
    expect(notEveryones).toBe(0);
    expect(forHer.length).toBeGreaterThan(0);
    expect(all.length).toBeGreaterThan(forHer.length);
    // The control: player one's list still has what is not yet every child's (a door, a ride, a stall).
    expect(all.some((zone) => !zone.everyone)).toBe(true);
  });
});

describe('worked example (a): a flower is picked by whoever\'s chip it was', () => {
  it('into her own things, and not player one\'s', () => {
    const before = { mine: flowersOf(mine), hers: flowersOf(hers) };
    // A flower still growing only wiggles: the first in bloom is picked.
    let picked: InteractZone | null = null;
    for (const zone of world.flowers.interactZones()) {
      zone.actions?.(second)[0]?.run(second);
      if (flowersOf(hers) > before.hers) {
        picked = zone;
        break;
      }
    }
    expect(picked, 'a flower in bloom was found').not.toBeNull();
    expect(flowersOf(hers), 'her own store has it').toBe(before.hers + 1);
    expect(flowersOf(mine), 'player one\'s has not').toBe(before.mine);
    // And it is gone from the meadow for both.
    expect(world.flowers.interactZones().some((zone) => zone.id === picked!.id)).toBe(false);
  });

  it('called bare, as a check calls it, it is player one\'s', () => {
    const before = { mine: flowersOf(mine), hers: flowersOf(hers) };
    for (const zone of world.flowers.interactZones()) {
      zone.actions?.()[0]?.run();
      if (flowersOf(mine) > before.mine) break;
    }
    expect(flowersOf(mine)).toBe(before.mine + 1);
    expect(flowersOf(hers)).toBe(before.hers);
  });

  it('her own selection asks every zone for her and runs it for her', () => {
    const asked: (Actor | undefined)[] = [];
    const ran: (Actor | undefined)[] = [];
    stand(two, 30, 30);
    const zone: InteractZone = {
      id: 'thing',
      label: 'thing',
      x: two.position.x,
      y: two.position.y,
      z: two.position.z,
      pickRadius: 1,
      standX: two.position.x,
      standZ: two.position.z,
      everyone: true,
      actions: (by) => {
        asked.push(by);
        return [{ id: 'primary', label: 'Do', run: (doer) => void ran.push(doer) }];
      },
    };
    const selection = new SelectionClass(two, new IsoCameraClass(), null, {
      zones: () => [zone],
      blocked: () => false,
      walkTo: () => {},
      walking: () => false,
      flash: () => {},
      by: () => second,
    });
    selection.update({ dt: 1 / 60, elapsed: 1, frame: 1, playerPosition: two.position } as unknown as FrameContext);
    expect(selection.selected?.id).toBe('thing');
    selection.handleInteractPress();
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((by) => by === second)).toBe(true);
    expect(ran).toEqual([second]);
  });
});

describe('worked example (a), the kick: each child has her own, over the balls in front of her', () => {
  it('the zone is made where the child it is asked for stands', () => {
    const building = world.building as unknown as { ballPitZones(by?: Actor): InteractZone[]; ballPit: { ballsInFront(...args: unknown[]): number } };
    const real = building.ballPit.ballsInFront;
    building.ballPit.ballsInFront = () => 3;
    try {
      stand(two, 30, 30);
      const [forHer] = building.ballPitZones(second);
      const [forOne] = building.ballPitZones();
      expect(forHer?.everyone).toBe(true);
      expect(forHer?.standX).toBe(two.position.x);
      expect(forHer?.standX).not.toBe(one.position.x);
      expect(forOne?.standX).toBe(one.position.x);
    } finally {
      building.ballPit.ballsInFront = real;
    }
  });
});

describe('worked example (b): the train stops for every child', () => {
  it('looks out for a second child standing on the line as it does for player one', () => {
    const stands = new Vector3Class();
    const lookedOutFor = (player: Player): boolean => {
      // Where she stands, as the train asks it (`Player.feetSurfaceAt`).
      player.feetSurfaceAt(stands);
      for (const body of world.train.lookout()) {
        // flat-ok: the distance between two points in space, one term of three.
        if (Math.hypot(body.x - stands.x, body.y - stands.y, body.z - stands.z) < 1e-6) return true;
      }
      return false;
    };
    stand(one, 3, 4);
    stand(two, -41, 17);
    expect(lookedOutFor(one), 'the control: the train looks out for player one').toBe(true);
    expect(lookedOutFor(two), 'the train looks out for her').toBe(true);
  });
});
