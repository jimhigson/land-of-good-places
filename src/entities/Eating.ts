import { InstancedMesh, Mesh, Quaternion, Vector3 } from 'three';
import type { Expression } from '../art/style/faces';
import { solid } from '../art/style/materials';
import { lerp } from '../core/mathUtils';
import { playBite, playYum } from '../ui/chime';
import type { CharacterModel } from './CharacterModel';
import { mealAt, mealSeconds, newMeal, onHerHand, poseEating } from './eatingPose';
import { foods, isFoodId, type Food } from './food';

export interface EatingOptions {
  /** No crunch: another child, across the room. */
  readonly quiet?: boolean;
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
  private mesh: Mesh | null = null;
  private food: Food | null = null;
  private onBite: ((bitten: number) => void) | null = null;
  private readonly meal = newMeal();
  private time = 0;
  private wasTurned = false;
  private readonly at = new Vector3();
  private readonly turn = new Quaternion();

  constructor(model: () => CharacterModel, options: EatingOptions = {}) {
    this.model = model;
    this.quiet = options.quiet ?? false;
  }

  /** Something is being eaten. `CarriedItem` steps aside for it. */
  get active(): boolean {
    return this.food !== null;
  }

  /** How long the whole of it takes, putting away and all. */
  get seconds(): number {
    return this.food ? mealSeconds(this.food) : 0;
  }

  /** A second thing takes the first one's place: one mouth, one hand. `onBite` hears how many have been taken. */
  start(id: string, onBite?: (bitten: number) => void): void {
    const kit = foods();
    if (!kit || !isFoodId(id)) return;
    this.stop();
    const food = kit.food(id);
    this.food = food;
    this.onBite = onBite ?? null;
    this.time = 0;
    mealAt(food, 0, this.meal);
    const mesh = solid(food.ofMany ? new InstancedMesh(food.stages[0]!, kit.paint, 1) : new Mesh(food.stages[0]!, kit.paint));
    if (mesh instanceof InstancedMesh) {
      mesh.setMatrixAt(0, mesh.matrix.identity());
      // No shadow, like the diners' beside her; and its bound is the first shape's.
      mesh.castShadow = false;
      mesh.frustumCulled = false;
    }
    mesh.name = `eating:${id}`;
    mesh.scale.setScalar(food.size);
    this.model().holdAnchor.add(mesh);
    this.mesh = mesh;
  }

  stop(): void {
    this.mesh?.removeFromParent();
    if (this.mesh instanceof InstancedMesh) this.mesh.dispose();
    this.mesh = null;
    this.food = null;
    this.onBite = null;
  }

  /** Her face while she eats, or null when it is her own. */
  get face(): Expression | null {
    if (!this.food) return null;
    if (this.meal.bite >= this.food.bites.length) return 'happy';
    return this.meal.open ? 'surprised' : 'neutral';
  }

  /** `can`: her hands are her own. When they are not, it is finished at once. */
  update(dt: number, can: boolean): void {
    const { food, mesh, meal } = this;
    if (!food || !mesh) return;
    this.time += dt;
    if (!can || this.time >= mealSeconds(food)) {
      this.stop();
      return;
    }
    const { bitten, bite } = meal;
    mealAt(food, this.time, meal);
    mesh.visible = meal.shape !== null;
    if (meal.shape) mesh.geometry = meal.shape;
    if (meal.bitten !== bitten) {
      if (!this.quiet) playBite();
      this.onBite?.(meal.bitten);
    }
    if (!this.quiet && meal.bite !== bite && meal.bite === food.bites.length) playYum();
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
