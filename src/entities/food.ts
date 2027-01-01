import type { BufferGeometry, Mesh, MeshToonMaterial } from 'three';
import type { ChipPlace } from '../art/models/chipsPlan';
import type { Squeezes } from '../art/models/saucePlan';
import type { Bite } from '../art/models/foodPlan';

/** Everything anybody eats. What a shop sells goes by the catalogue's own id. */
export const FOOD_IDS = [
  'floss.pink',
  'floss.blue',
  'floss.rainbow',
  'ice.bubblegum',
  'ice.custard',
  'ice.minty',
  'ice.rainbowTriple',
  'candy.jellySnakes',
  'feast.roast',
  'feast.pie',
  'feast.loaf',
  'breakfast.cheerios',
  'breakfast.shreddies',
  'breakfast.yoghurt',
  'chips.plain',
] as const;
export type FoodId = (typeof FOOD_IDS)[number];

export function isFoodId(id: string): id is FoodId {
  return (FOOD_IDS as readonly string[]).includes(id);
}

/** A food, and how it goes. */
export interface Food {
  /** What is in her hand before each bite, and after the last. `null`: nothing. */
  readonly stages: readonly (BufferGeometry | null)[];
  /** Where each bite is taken, in the food's own frame, before {@link size}. */
  readonly bites: readonly Bite[];
  /** How big it is held. It never changes. */
  readonly size: number;
  /** From the middle of her hand up to its foot, metres. */
  readonly lift: number;
  /** Something is left that is not eaten: she puts it away. */
  readonly left: boolean;
  /** A spoon: what it is once she has had what was in it. It fills again down in the bowl. */
  readonly emptied?: BufferGeometry;
  /** It is in a carton: one hand has that, and the other takes them out one at a time (`chipsPose.ts`). */
  readonly picks?: Picks;
}

/** What her other hand takes out of a carton. Held by the end that was down in it, the end she bites up +Y. */
export interface Picks {
  /** Each of them, and what a bite leaves of it. */
  readonly whole: readonly BufferGeometry[];
  readonly bitten: readonly BufferGeometry[];
  /** Where each stands in the carton, in the order they go. */
  readonly places: readonly ChipPlace[];
  /** There is spicy sauce on them. */
  readonly hot: boolean;
}

/** Makes a food, and what it is painted with. */
export interface FoodMaker {
  /** `squeezes`: the sauce on it, which only chips have. */
  food(id: FoodId, squeezes?: Squeezes): Food;
  readonly paint: MeshToonMaterial;
}

/** `art/models/foods.ts`, once a room with something to eat in it is here. */
export interface Foods extends FoodMaker {
  /** What is left of a bowl of yoghurt after `spoonfuls`: `null` once it is empty. */
  yoghurt(spoonfuls: number): BufferGeometry | null;
  /** One of them, in no scene: `game/render/warmPasses.ts` has its shader made as she comes in, not at her first bite. */
  readonly sample: Mesh;
}

let here: Foods | null = null;
export function provideFoods(foods: Foods): void {
  here = foods;
}
export function foods(): Foods | null {
  return here;
}

let chips: FoodMaker | null = null;
/** The chips stall's own (`art/models/chipStall.ts`): in the park, where the rest may not have been fetched. */
export function provideChips(maker: FoodMaker): void {
  chips = maker;
}
/** Who makes this food, if they are here yet. */
export function makerOf(id: FoodId): FoodMaker | null {
  return id.startsWith('chips.') ? chips : here;
}
