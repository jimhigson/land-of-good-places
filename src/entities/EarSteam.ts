import { Box3, Vector3, type Mesh, type Object3D } from 'three';
import { createDustPuffs } from '../art/effects/dustPuff';
import { PALETTE } from '../core/palette';
import { playHiss } from '../ui/chime';
import type { CharacterModel } from './CharacterModel';
import { RISES } from './SpicyFace';

/**
 * **Steam out of both ears after spicy sauce** (Jim, 28 December 2026: *"make
 * steam come out of her ears as well as the red face"*): bursts, like a
 * kettle, and then wisps for a while.
 */
/** When each burst is, seconds from her last chip. */
const BURSTS = [0.35, 0.9, 1.45, 2, 2.5] as const;
const IN_A_BURST = 3;
/** Seconds between the puffs of one burst, and between wisps. */
const APART = 0.075;
const WISPS_APART = 0.85;
const WISP = 0.5;
/** Seconds of it. */
export const STEAMS = 11.25;
/** Out from the middle of her ear, metres: from under her hair, not in her head. */
const OUT = 0.1;
/** With reduced motion: this far out, and there they stay. */
const STILL_OUT = 0.34;

interface Puff {
  readonly at: number;
  readonly strength: number;
  readonly hiss: boolean;
}
const PUFFS: readonly Puff[] = [
  ...BURSTS.flatMap((at) => Array.from({ length: IN_A_BURST }, (_, i) => ({ at: at + i * APART, strength: 1 - i * 0.14, hiss: i === 0 }))),
  ...wisps(BURSTS.at(-1)! + WISPS_APART),
];
const STILL_PUFFS: readonly Puff[] = wisps(0.35);
function wisps(from: number): Puff[] {
  const until = RISES + STEAMS;
  return Array.from({ length: Math.floor((until - from) / WISPS_APART) }, (_, i) => ({ at: from + i * WISPS_APART, strength: WISP, hiss: false }));
}

const LOOK = { name: 'effect.earSteam', count: 24, colour: PALETTE.snow, opacity: 0.9, life: 0.95, along: 0.62, up: 0.42, start: 0.34, end: 1.15, flat: 0.86 };
const EARS = ['ear-l', 'ear-r'] as const;

export class EarSteam {
  private readonly still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly puffs = createDustPuffs(this.still ? { ...LOOK, along: 0, up: 0 } : LOOK);
  private readonly plan = this.still ? STILL_PUFFS : PUFFS;
  private next = 0;
  private was: number | null = null;
  private on: CharacterModel | null = null;
  private readonly ears: { readonly mesh: Mesh; readonly middle: Vector3 }[] = [];
  private readonly at = [new Vector3(), new Vector3()] as const;
  private readonly out = new Vector3();

  get root(): Object3D {
    return this.puffs.root;
  }

  /** `since`: seconds since she finished them (`SpicyFace.since`). In `world`, so that it hangs in the air as she walks on. */
  update(dt: number, since: number | null, model: CharacterModel, world: Object3D | null): void {
    this.puffs.update(dt);
    if (since === null || this.was === null || since < this.was) this.next = 0;
    this.was = since;
    if (since === null || !world) return;
    for (; this.next < this.plan.length && this.plan[this.next]!.at <= since; this.next += 1) {
      if (this.puffs.root.parent !== world) world.add(this.puffs.root);
      this.blow(this.plan[this.next]!, model);
    }
  }

  dispose(): void {
    this.puffs.root.removeFromParent();
    this.puffs.dispose();
  }

  private blow({ strength, hiss }: Puff, model: CharacterModel): void {
    this.find(model);
    if (this.ears.length < 2) return;
    this.ears.forEach(({ mesh, middle }, i) => {
      mesh.updateWorldMatrix(true, false);
      mesh.localToWorld(this.at[i]!.copy(middle));
    });
    const [left, right] = this.at;
    for (const [ear, other] of [[left, right], [right, left]] as const) {
      const { out } = this;
      out.subVectors(ear, other).normalize();
      const from = this.still ? STILL_OUT : OUT;
      this.puffs.puff(ear.x + out.x * from, ear.y + out.y * from, ear.z + out.z * from, out.x, out.z, out.y, strength);
    }
    if (hiss) playHiss();
  }

  /** Her ears: another model after a change of clothes. */
  private find(model: CharacterModel): void {
    if (model === this.on) return;
    this.on = model;
    this.ears.length = 0;
    for (const name of EARS) {
      const mesh = model.root.getObjectByName(name) as Mesh | undefined;
      if (mesh) this.ears.push({ mesh, middle: new Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position') as never).getCenter(new Vector3()) });
    }
  }
}
