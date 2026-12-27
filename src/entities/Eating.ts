import { Mesh, Quaternion, Vector3 } from 'three';
import type { Expression } from '../art/style/faces';
import { solid } from '../art/style/materials';
import { damp, lerp, smoothstep } from '../core/mathUtils';
import { playBite, playYum } from '../ui/chime';
import type { CharacterModel } from './CharacterModel';
import { BITE_SECONDS, mouthfulAt, onHerHand, poseEating, solveBite, type BitePose } from './eatingPose';
import { foods, isFoodId, type Food, type FoodId } from './food';

/** Into her hand, and out of it again. */
const TAKES_IT = 0.3;
/** After the last bite: her arm goes down, and what is left (a stick) goes behind her. */
const PUTS_IT_AWAY = 0.75;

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
  private mesh: Mesh | null = null;
  private food: Food | null = null;
  private poses: readonly BitePose[] = [];
  private readonly solved = new Map<FoodId, readonly BitePose[]>();
  private time = 0;
  private spin = 0;
  private bitten = 0;
  private wasTurned = false;
  private readonly at = new Vector3();
  private readonly turn = new Quaternion();

  constructor(model: () => CharacterModel) {
    this.model = model;
  }

  /** Something is being eaten. `CarriedItem` steps aside for it. */
  get active(): boolean {
    return this.food !== null;
  }

  /** A second thing takes the first one's place: one mouth, one hand. */
  start(id: string): void {
    const kit = foods();
    if (!kit || !isFoodId(id)) return;
    this.stop();
    const food = kit.food(id);
    let poses = this.solved.get(id);
    if (!poses) this.solved.set(id, (poses = food.bites.map((bite) => solveBite(food, bite))));
    this.food = food;
    this.poses = poses;
    this.time = 0;
    this.bitten = 0;
    this.spin = poses[0]!.spin;
    const mesh = solid(new Mesh(food.stages[0]!, kit.paint));
    mesh.name = `eating:${id}`;
    mesh.scale.setScalar(food.size);
    this.model().holdAnchor.add(mesh);
    this.mesh = mesh;
  }

  stop(): void {
    this.mesh?.removeFromParent();
    this.mesh = null;
    this.food = null;
  }

  /** Her face while she eats, or null when it is her own. */
  get face(): Expression | null {
    if (!this.food) return null;
    const { bite, open } = mouthfulAt(this.time, this.poses.length);
    if (bite >= this.poses.length) return 'happy';
    return open ? 'surprised' : 'neutral';
  }

  /** `can`: her hands are her own. When they are not, it is finished at once. */
  update(dt: number, can: boolean): void {
    const { food, mesh } = this;
    if (!food || !mesh) return;
    this.time += dt;
    const all = this.poses.length;
    if (!can || this.time >= all * BITE_SECONDS + PUTS_IT_AWAY) {
      this.stop();
      return;
    }
    const { bite, taken } = mouthfulAt(this.time, all);
    const bitten = Math.min(all, bite + (taken ? 1 : 0));
    if (bitten !== this.bitten) {
      this.bitten = bitten;
      playBite();
      const left = food.stages[bitten];
      if (left) mesh.geometry = left;
      mesh.visible = !!left;
    }
    if (bite >= all && this.time - dt < all * BITE_SECONDS) playYum();
    // Turned round in her fingers for the next bite, once this one is on its way down.
    const next = this.poses[Math.min(all - 1, bitten)]!.spin;
    const apart = Math.atan2(Math.sin(next - this.spin), Math.cos(next - this.spin));
    if (!taken || mouthfulAt(this.time, all).up < 0.5) this.spin = damp(this.spin, this.spin + apart, 0.07, dt);
  }

  /** Over whatever else posed her this frame. `sat`: her other hand rests in front of her. */
  pose(sat: boolean): void {
    const { food, mesh } = this;
    const model = this.model();
    if (!food || !mesh) {
      if (this.wasTurned) model.head.rotation.y = 0;
      this.wasTurned = false;
      return;
    }
    this.wasTurned = true;
    // The walk writes the rest of her head's turn afresh each frame, and never this.
    model.head.rotation.y = 0;
    const all = this.poses.length;
    const { bite, up, chew } = mouthfulAt(this.time, all);
    const over = smoothstep(0, PUTS_IT_AWAY, this.time - all * BITE_SECONDS);
    const on = smoothstep(0, TAKES_IT, this.time) * (1 - over);
    if (sat) {
      model.leftArm.rotation.x = lerp(model.leftArm.rotation.x, -0.9, on);
      model.leftArm.rotation.z = lerp(model.leftArm.rotation.z, 0.1, on);
    }
    poseEating(model, food, this.poses[Math.min(bite, all - 1)]!, on, up, chew, this.spin, this.at, this.turn);
    onHerHand(model, mesh, this.at, this.turn);
    if (over > 0) {
      // Down and round behind her, and it is gone once it is out of sight.
      model.rightArm.rotation.x += Math.sin(over * Math.PI) * 0.7;
      if (over > 0.55) mesh.visible = false;
    }
  }
}
