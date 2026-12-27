import type { BufferGeometry, Mesh, MeshToonMaterial } from 'three';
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
}

/** `art/models/foods.ts`, once a room with something to eat in it is here. */
export interface Foods {
  food(id: FoodId): Food;
  /** What is left of a bowl of yoghurt after `spoonfuls`: `null` once it is empty. */
  yoghurt(spoonfuls: number): BufferGeometry | null;
  readonly paint: MeshToonMaterial;
  /** One of them, in no scene: `Game.warmPasses` has its shader made as she comes in, not at her first bite. */
  readonly sample: Mesh;
}

let here: Foods | null = null;
export function provideFoods(foods: Foods): void {
  here = foods;
}
export function foods(): Foods | null {
  return here;
}
