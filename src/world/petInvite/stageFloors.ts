import type { Vector3 } from 'three';
import { PLAYER_RADIUS } from '../../core/constants';
import type { Player } from '../../entities/Player';
import type { World } from '../World';
import type { StageFloor } from './invites';

/** Somebody a scene looks round: `InviteStage.people`'s. */
interface Stander {
  readonly at: Readonly<Vector3>;
  readonly radius: number;
  readonly height: number;
}

/**
 * **The floors of every scene that is playing, and who keeps off them.**
 *
 * Each child can ask a pet to join her, and each scene has its own floor that
 * nobody else may stand on. Everybody who keeps off one (every child's pets,
 * the crowd, the wild pets) remembers a single floor, so when two children
 * asked in the same seconds the second floor took the first's place, and the
 * first scene to end gave the floor back for both. Here each scene says its
 * own floor by the index of the child whose scene it is, and everybody is
 * told all of them as one: the strips one after another, with a gap where one
 * floor ends and the next begins ({@link joined}).
 *
 * With one scene playing, as with one player always, what they are told is
 * that scene's own floor and nothing is made.
 */
export class StageFloors {
  private readonly world: World;
  private readonly floors: (StageFloor | null)[] = [];

  constructor(world: World) {
    this.world = world;
  }

  /** The floor of child `index`'s scene, or `null` when it is over. */
  keep(index: number, floor: StageFloor | null): void {
    this.floors[index] = floor;
    const all = joined(this.floors);
    const { world } = this;
    // Every child's pets: the other child's stroll over as readily as her own.
    for (const actor of world.players.all) actor.parade?.keepOffStage(all);
    world.npcs.keepOffStage(all);
    for (const wild of world.wildPets) wild.keepOffStage(all);
  }

  /** Nobody who could walk off is on any scene's floor. */
  get clear(): boolean {
    const { world } = this;
    return world.players.all.every((actor) => actor.parade?.stageClear !== false) && world.npcs.stageClear && world.wildPets.every((wild) => wild.stageClear);
  }

  /** Everybody the scene of `player` looks round and never moves: a child of the crowd who will not move, and another child playing. */
  *round(player: Player): Generator<Stander> {
    const { world } = this;
    yield* world.npcs.standingStill();
    for (const actor of world.players.all) {
      if (actor.player !== player && !actor.player.riding) yield { at: actor.player.position, radius: PLAYER_RADIUS, height: actor.player.topHeight };
    }
  }
}

/**
 * Several floors as one: each strip's points in turn, with a pair that is not
 * a number between two floors, so no strip runs from the end of one to the
 * start of the next (a strip to or from such a point is no distance from
 * anybody: `wayOffStage`, `Parade.onStage`). The one floor itself where there
 * is one, `null` where there is none.
 */
export function joined(floors: readonly (StageFloor | null)[]): StageFloor | null {
  let only: StageFloor | null = null;
  let count = 0;
  for (const floor of floors) {
    if (!floor) continue;
    only = floor;
    count += 1;
  }
  if (count < 2) return only;
  const points: number[] = [];
  let radius = 0;
  for (const floor of floors) {
    if (!floor) continue;
    if (points.length > 0) points.push(NaN, NaN);
    for (const value of floor.points) points.push(value);
    radius = Math.max(radius, floor.radius);
  }
  return { points, radius };
}

const kept = new WeakMap<World, StageFloors>();

/** The park's one: made the first time a scene asks. */
export function stageFloorsOf(world: World): StageFloors {
  let floors = kept.get(world);
  if (!floors) kept.set(world, (floors = new StageFloors(world)));
  return floors;
}
