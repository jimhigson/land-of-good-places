import { Group, Mesh, type MeshToonMaterial, SphereGeometry } from 'three';
import { PALETTE } from '../../core/palette';
import { clamp01, smoothstep } from '../../core/mathUtils';
import { decal, toonMaterial } from '../style/materials';

/**
 * Little puffs of dust off the player's heels while she runs.
 *
 * GAME_DESIGN.md, "Other cute features", 27 July 2026: *"little puffs of dust
 * kick up behind the player while they run, fading as they settle. Only while
 * running, not walking, so running feels different rather than just faster."*
 *
 * Same rules as `rainbowRing.ts`, the reference effect:
 *
 * - **A fixed pool, allocated at construction.** Nothing is `new`'d per puff,
 *   per trigger or per frame. This one matters more than most: a six-year-old
 *   holds the run button down, so a puff is not a rare event — it is two a
 *   stride, for as long as she likes. Per-puff allocation is exactly the
 *   pattern behind the GC-pause complaint in ARCHITECTURE-REVIEW.md, and this
 *   effect is not going on that list. `puff()` writes into a slot it already
 *   owns; the only per-call work is arithmetic.
 * - **Pigment, not light.** Normal blending, never additive — a pale dust
 *   colour would blow straight out to white over the sand paths, which is
 *   where a child runs most.
 * - **Fade on a curve, hold at the start.** A puff that fades linearly reads
 *   as being switched off. This one holds, then goes.
 * - `decal()`, so it casts no shadow and catches none.
 *
 * The pool is a ring buffer. When it wraps, the oldest puff is reused
 * mid-life, which at this size means one that is already nearly transparent —
 * cheaper and less noticeable than growing the pool for a case that only
 * happens if she runs flat out for longer than the whole pool's lifetime.
 *
 * Puffs live in the *parent's* coordinates, not the player's, so they stay on
 * the ground where they were dropped instead of being dragged along behind
 * her. The same trick `hopRings` uses.
 */

/**
 * Two a stride at a sprint is roughly 5 a second, and a puff lives for
 * {@link LIFETIME} — so twelve was comfortably more than could ever be alive at
 * once in normal running. A tapped dash (`entities/tapDash.ts`) runs the legs
 * up to `DASH_CADENCE_SPEED`, about 6.3 strides a second, which is four puffs a
 * stride for 0.55 s = 14 alive: sixteen keeps the trail behind a dash whole
 * rather than recycling its tail.
 */
const POOL_SIZE = 16;

/** What sets one kind of puff apart from another. Dust is {@link DUST}; steam is `entities/EarSteam.ts`. */
export interface PuffLook {
  readonly name: string;
  readonly count: number;
  readonly colour: number;
  readonly opacity: number;
  /** Seconds. */
  readonly life: number;
  /** How far it goes the way it was sent, and up, metres. */
  readonly along: number;
  readonly up: number;
  /** Its size as it is born and as it goes, of 22 cm; and how flat it is. */
  readonly start: number;
  readonly end: number;
  readonly flat: number;
}

/** Seconds. Short: dust behind a runner settles almost at once. */
const LIFETIME = 0.55;

/** How far a puff drifts back and up over its life, in metres. */
const DRIFT_BACK = 0.42;
const DRIFT_UP = 0.34;

/** Scale at birth and at death — it billows out as it thins. */
const START_SCALE = 0.42;
const END_SCALE = 1.35;

const DUST: PuffLook = {
  name: 'effect.dustPuffs',
  count: POOL_SIZE,
  colour: PALETTE.pathSand,
  opacity: 0.75,
  life: LIFETIME,
  along: DRIFT_BACK,
  up: DRIFT_UP,
  start: START_SCALE,
  end: END_SCALE,
  flat: 0.62,
};

export interface DustPuffs {
  /**
   * The group to add to the world. Puffs are positioned in its parent's
   * coordinates, so add it to whatever the player is in, not to the player.
   */
  readonly root: Group;
  /**
   * Drops one puff at a world point, drifting along (`backX`, `backZ`) —
   * which should point *behind* the runner, normalised. `backY` where it is
   * not sent along the ground; `strength` is its share of the size and the way.
   */
  puff(x: number, y: number, z: number, backX: number, backZ: number, backY?: number, strength?: number): void;
  /** Advances every live puff. Free to call when none are alive. */
  update(dt: number): void;
  dispose(): void;
}

interface Puff {
  readonly mesh: Mesh;
  readonly material: MeshToonMaterial;
  /** Where it was dropped, and which way it drifts. Reused, never replaced. */
  originX: number;
  originY: number;
  originZ: number;
  backX: number;
  backZ: number;
  backY: number;
  strength: number;
  /** Seconds lived, or its whole life when the slot is idle. */
  age: number;
}

export function createDustPuffs({ name, count, colour, opacity, life, along, up, start, end, flat }: PuffLook = DUST): DustPuffs {
  const root = new Group();
  root.name = name;

  // One low-poly blob, shared by every slot. Squashed on Y so it reads as
  // something settling on the ground rather than a ball bouncing off it.
  const geometry = new SphereGeometry(0.22, 8, 5);

  const puffs: Puff[] = [];
  for (let i = 0; i < count; i += 1) {
    // One material per slot rather than a shared one: per-puff opacity is the
    // whole animation, and a pool of twelve is far too small for the draw-call
    // saving of sharing to be worth losing that.
    const material = toonMaterial(colour, { transparent: true, opacity: 0, glow: 0.5 });
    const mesh = decal(new Mesh(geometry, material));
    mesh.visible = false;
    // Above the ground and the path decals, below the hop rainbow.
    mesh.renderOrder = 3;
    root.add(mesh);
    puffs.push({
      mesh,
      material,
      originX: 0,
      originY: 0,
      originZ: 0,
      backX: 0,
      backZ: 0,
      backY: 0,
      strength: 1,
      age: life,
    });
  }

  let next = 0;
  let alive = 0;

  function puff(x: number, y: number, z: number, backX: number, backZ: number, backY = 0, strength = 1): void {
    const slot = puffs[next % puffs.length];
    next += 1;
    if (!slot) return;
    if (slot.age >= life) alive += 1;

    slot.originX = x;
    slot.originY = y;
    slot.originZ = z;
    slot.backX = backX;
    slot.backZ = backZ;
    slot.backY = backY;
    slot.strength = strength;
    slot.age = 0;
    slot.mesh.position.set(x, y, z);
    slot.mesh.scale.set(start * strength, start * strength * flat, start * strength);
    slot.mesh.visible = true;
    slot.material.opacity = opacity;
  }

  function update(dt: number): void {
    if (alive === 0) return;
    for (const slot of puffs) {
      if (slot.age >= life) continue;
      slot.age += dt;
      const t = clamp01(slot.age / life);
      if (t >= 1) {
        slot.age = life;
        slot.mesh.visible = false;
        alive -= 1;
        continue;
      }

      // Eased so it leaps away from her heel and then loiters, which is what
      // dust actually does — most of the travel is in the first third.
      const ease = smoothstep(0, 1, t);
      slot.mesh.position.set(
        slot.originX + slot.backX * along * slot.strength * ease,
        slot.originY + slot.backY * along * slot.strength * ease + up * slot.strength * ease,
        slot.originZ + slot.backZ * along * slot.strength * ease,
      );

      const scale = (start + (end - start) * ease) * slot.strength;
      slot.mesh.scale.set(scale, scale * flat, scale);
      // Holds for the first third, then goes. Linear reads as switched off.
      slot.material.opacity = opacity * (1 - smoothstep(0.33, 1, t));
    }
  }

  function dispose(): void {
    geometry.dispose();
    for (const slot of puffs) slot.material.dispose();
  }

  return { root, puff, update, dispose };
}
