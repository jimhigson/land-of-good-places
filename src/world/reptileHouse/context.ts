import type { Group } from 'three';
import type { Rng } from '../../core/mathUtils';
import type { ToyBalloons } from '../../art/models/balloons';
import type { ReptileCreatures } from '../../art/models/reptileCreaturesAssets';
import type { SnakeSegmentPool } from '../../art/models/snake';
import type { Actor } from '../players';
import type { HiddenBaby } from './exhibits';
import type { LocalPoint } from './layout';
import type { ReptileProps } from './props';
import type { SignAtlas } from './signs';

/**
 * What every part of the hall is built with and talks back through — the
 * exhibits, the planting and the stall all take one of these rather than the
 * `ReptileHouse` itself, so none of them can reach into the building's
 * doors, bounds or player.
 *
 * Everything is **hall-local metres**; `root` sits at the hall's world
 * origin, so a child added to it at (x, 0, z) stands at local (x, z).
 */
export interface HallContext {
  readonly root: Group;
  readonly props: ReptileProps;
  readonly atlas: SignAtlas;
  /** What every animal here is drawn with. */
  readonly creatures: ReptileCreatures;
  /** And the stall's balloon. */
  readonly toys: ToyBalloons;
  /** Every adult snake's body segments, one draw call. */
  readonly adults: SnakeSegmentPool;
  /** Every baby's and grove snake's segments, one draw call. */
  readonly babies: SnakeSegmentPool;
  readonly rng: Rng;
  /**
   * A speech bubble over a spot, for a few seconds — the answer to a press,
   * so `item` is the id of the zone that was pressed: while it is up, that
   * zone's own chip is put away (`ui/LabelManager.ts`, rule 1).
   */
  say(item: string, text: string, at: LocalPoint, y: number): void;
  /** A puff of hearts over a spot. */
  hearts(at: LocalPoint, y: number): void;
  /** An exhibit was greeted — towards the "Reptile friend" deed. */
  /** `by`: the child whose chip it was; player one where nobody is named. */
  greet(exhibitId: string, by?: Actor): void;
  /** A hidden baby was just found: its close-up, `words` over it, and one more towards the "Snake spotter" secret. */
  findBaby(baby: HiddenBaby, words: string, by?: Actor): void;
  /**
   * The children in the hall now, player one first: a hidden baby sits out
   * once any of them has found it. Empty where the hall has no list of
   * players (a check's), and then player one's save alone is asked.
   */
  finders(): readonly Actor[];
  /** Open a shop panel — the stall's, the nursery's — for `by`; player one where nobody is named. */
  openShop(shopId: string, by?: Actor): void;
  /**
   * Whether a shop's panel can be opened **for the child who asked**, so that
   * its chip may be every child's: only where what opens it takes her
   * (`InteriorControls.openShop(unitId, by)`). Where it takes the shop alone
   * the panel is player one's, and is offered to her alone: nothing is
   * offered to a second child and then done to player one.
   */
  shopsForEach(): boolean;
  /** How tall she is right now, hat and all, in metres. */
  playerHeight(by?: Actor): number;
}
