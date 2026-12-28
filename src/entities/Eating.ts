import { Mesh, Quaternion, Vector3 } from 'three';
import type { Squeezes } from '../art/models/saucePlan';
import type { Expression } from '../art/style/faces';
import { solid } from '../art/style/materials';
import { lerp } from '../core/mathUtils';
import { playBite, playYum } from '../ui/chime';
import { chipsAt, chipSeconds, inHerOtherHand, newChipMeal, newChipPlaces, poseChips } from './chipsPose';
import type { CharacterModel } from './CharacterModel';
import { SpicyFace } from './SpicyFace';
import { mealAt, mealSeconds, onHerHand, poseEating } from './eatingPose';
import { isFoodId, makerOf, type Food } from './food';

export interface EatingOptions {
  /** No crunch: another child, across the room. */
  readonly quiet?: boolean;
  /** Each time she has finished chips with spicy sauce on. */
  readonly onHot?: () => void;
}

/**
 * **What she is eating, for as long as it lasts.**
 *
 * GAME_DESIGN.md, the family's words: *"in this case make an eating sound
 * effect and show a 3d model of the ice cream for a few seconds, add it as
 * eaten to the cute-o-dex and the player doesn't carry it around."* The store
 * has already done the last two when this starts, so nothing here is saved:
 * leaving or reloading in the middle of a bite loses nothing.
 *
 * She holds one mesh and each bite changes its shape for the next
 * (`art/models/foods.ts`). Its size never changes.
 */
export class Eating {
  private readonly model: () => CharacterModel;
  private readonly quiet: boolean;
  private readonly onHot: (() => void) | undefined;
  private mesh: Mesh | null = null;
  private food: Food | null = null;
  private onBite: ((bitten: number) => void) | null = null;
  private readonly meal = newChipMeal();
  /** A chip on its way from the carton to her mouth. */
  private picked: Mesh | null = null;
  private readonly places = newChipPlaces();
  /** After spicy sauce, and long after she has gone. */
  readonly spicy = new SpicyFace();
  private time = 0;
  private wasTurned = false;
  private readonly at = new Vector3();
  private readonly turn = new Quaternion();

  constructor(model: () => CharacterModel, options: EatingOptions = {}) {
    this.model = model;
    this.quiet = options.quiet ?? false;
    this.onHot = options.onHot;
  }

  /** Something is being eaten. `CarriedItem` steps aside for it. */
  get active(): boolean {
    return this.food !== null;
  }

  /** How long the whole of it takes, putting away and all. */
  get seconds(): number {
    const { food } = this;
    if (!food) return 0;
    return food.picks ? chipSeconds(food.picks) : mealSeconds(food);
  }

  /** It takes both her hands: an umbrella is put down for it. */
  get bothHands(): boolean {
    return this.food?.picks !== undefined;
  }

  /** A second thing takes the first one's place: one mouth, one hand. `onBite` hears how many have been taken; `squeezes` is the sauce on her chips. */
  start(id: string, onBite?: (bitten: number) => void, squeezes?: Squeezes): void {
    const kit = isFoodId(id) ? makerOf(id) : null;
    if (!kit || !isFoodId(id)) return;
    this.stop();
    const food = kit.food(id, squeezes);
    this.food = food;
    this.onBite = onBite ?? null;
    this.time = 0;
    this.clock();
    const mesh = solid(new Mesh(food.stages[0]!, kit.paint));
    mesh.name = `eating:${id}`;
    mesh.scale.setScalar(food.size);
    this.model().holdAnchor.add(mesh);
    this.mesh = mesh;
    if (food.picks) {
      const picked = solid(new Mesh(food.picks.whole, kit.paint));
      picked.name = `picked:${id}`;
      picked.scale.setScalar(food.size);
      picked.visible = false;
      this.model().leftArm.add(picked);
      this.picked = picked;
    }
  }

  private clock(): void {
    const { food, meal, time } = this;
    if (food?.picks) chipsAt(food, food.picks, time, meal);
    else if (food) mealAt(food, time, meal);
  }

  stop(): void {
    this.mesh?.removeFromParent();
    this.picked?.removeFromParent();
    this.mesh = this.picked = null;
    this.food = null;
    this.onBite = null;
  }

  /** Her face while she eats, or null when it is her own. */
  get face(): Expression | null {
    if (!this.food) return null;
    if (this.meal.bite >= this.food.bites.length) return 'happy';
    // Spicy sauce: her mouth stays open a while.
    const hot = this.food.picks?.hot === true && this.meal.chew > 0.3;
    return this.meal.open || hot ? 'surprised' : 'neutral';
  }

  /** `can`: her hands are her own. When they are not, it is finished at once. */
  update(dt: number, can: boolean): void {
    this.spicy.update(dt, this.model());
    const { food, mesh, meal } = this;
    if (!food || !mesh) return;
    this.time += dt;
    const hot = food.picks?.hot === true;
    if (!can || this.time >= this.seconds) {
      // Had some, and then could not go on.
      if (hot && meal.bitten > 0 && meal.bite < food.bites.length) this.spicy.start();
      this.stop();
      return;
    }
    const { bitten, bite } = meal;
    this.clock();
    mesh.visible = meal.shape !== null;
    if (meal.shape) mesh.geometry = meal.shape;
    if (this.picked) {
      this.picked.visible = meal.held !== null;
      if (meal.held) this.picked.geometry = meal.held;
    }
    if (meal.bitten !== bitten) {
      if (!this.quiet) playBite();
      this.onBite?.(meal.bitten);
    }
    if (meal.bite === bite || meal.bite !== food.bites.length) return;
    if (hot) {
      this.spicy.start();
      this.onHot?.();
    }
    if (!this.quiet) playYum();
  }

  /** Over whatever else posed her this frame. `sat`: her other hand rests in front of her. */
  pose(sat: boolean): void {
    const { food, mesh, meal } = this;
    const model = this.model();
    if (!food || !mesh) {
      if (this.wasTurned) model.head.rotation.y = 0;
      this.wasTurned = false;
      return;
    }
    this.wasTurned = true;
    // The walk writes the rest of her head's turn afresh each frame, and never this.
    model.head.rotation.y = 0;
    if (food.picks) {
      if (sat) model.body.rotation.x *= 1 - meal.on;
      const { places } = this;
      poseChips(model, food.picks, meal, places);
      onHerHand(model, mesh, places.at, places.turn);
      if (this.picked) inHerOtherHand(model, this.picked, places.chipAt, places.chipTurn);
      return;
    }
    if (sat) {
      // Upright, or what is in her hand goes into the table.
      model.body.rotation.x *= 1 - meal.on;
      model.leftArm.rotation.x = lerp(model.leftArm.rotation.x, -1.15, meal.on);
      model.leftArm.rotation.z = lerp(model.leftArm.rotation.z, 0.2, meal.on);
    }
    poseEating(model, food, meal, sat, this.at, this.turn);
    onHerHand(model, mesh, this.at, this.turn);
  }
}
