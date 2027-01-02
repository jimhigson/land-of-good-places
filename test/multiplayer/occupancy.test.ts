import { describe, expect, it } from 'vitest';
import type { Player } from '../../src/entities/Player';
import { Occupancy } from '../../src/world/occupancy';
import type { SpaceTransitionControls } from '../../src/world/SpaceManager';

/**
 * **Who is in a building, child by child** (`world/occupancy.ts`): what every
 * converted building keeps in place of its one `player` and one `inside`.
 * Pure data, so the children here are two bare objects.
 */

/** Controls whose iris runs its midpoint at once, counting what was asked of them. */
function controls(): SpaceTransitionControls & { cancelled: number; snapped: number } {
  const made = {
    cancelled: 0,
    snapped: 0,
    cancelWalk: () => {
      made.cancelled += 1;
    },
    snapCamera: () => {
      made.snapped += 1;
    },
    iris: (midpoint: () => void) => midpoint(),
  };
  return made;
}

const child = (): Player => ({}) as Player;

describe('a building\'s occupancy', () => {
  it('has nobody until a child is added, and player one is the first added', () => {
    const occupancy = new Occupancy();
    expect(occupancy.first).toBeNull();
    expect(occupancy.any).toBe(false);
    expect(occupancy.all.length).toBe(0);

    const one = child();
    const visitor = occupancy.add(one, controls());
    expect(occupancy.first).toBe(visitor);
    expect(visitor.index).toBe(0);
    expect(visitor.player).toBe(one);
    expect(visitor.inside).toBe(false);
    expect(visitor.doorRefused).toBe(false);
  });

  it('with one visitor, `first.inside` and `any` are the one boolean a building used to keep', () => {
    const occupancy = new Occupancy();
    const visitor = occupancy.add(child(), controls());
    for (const inside of [true, false, true, true, false]) {
      visitor.inside = inside;
      expect(occupancy.first?.inside).toBe(inside);
      expect(occupancy.any).toBe(inside);
    }
  });

  it('finds each child\'s own visitor, and nobody for a child it was never told of', () => {
    const occupancy = new Occupancy();
    const one = child();
    const two = child();
    const first = occupancy.add(one, controls());
    const second = occupancy.add(two, controls());
    expect(second.index).toBe(1);
    expect(occupancy.of(one)).toBe(first);
    expect(occupancy.of(two)).toBe(second);
    expect(occupancy.of(child())).toBeNull();
    expect(occupancy.all).toEqual([first, second]);
  });

  it('gives a child added twice the visitor she already has', () => {
    const occupancy = new Occupancy();
    const one = child();
    const first = occupancy.add(one, controls());
    first.inside = true;
    expect(occupancy.add(one, controls())).toBe(first);
    expect(occupancy.all.length).toBe(1);
    expect(first.inside).toBe(true);
  });

  it('takes a new body for player one in place: where she is and her door stay, and nobody is added', () => {
    const occupancy = new Occupancy();
    const standIn = child();
    const real = child();
    const first = occupancy.setFirst(standIn, controls());
    const second = occupancy.add(child(), controls());
    first.inside = true;
    const spaces = first.spaces;
    expect(occupancy.setFirst(standIn, controls()), 'the same body again').toBe(first);
    expect(occupancy.setFirst(real, controls()), 'a different body: still visitor 0').toBe(first);
    expect(occupancy.all).toEqual([first, second]);
    expect([first.player === real, first.inside, first.spaces === spaces, first.index]).toEqual([true, true, true, 0]);
    expect(occupancy.of(real)).toBe(first);
    expect(occupancy.of(standIn)).toBeNull();
  });

  it('is occupied while either child is inside', () => {
    const occupancy = new Occupancy();
    const first = occupancy.add(child(), controls());
    const second = occupancy.add(child(), controls());
    second.inside = true;
    expect(occupancy.any, 'only the second child inside').toBe(true);
    first.inside = true;
    second.inside = false;
    expect(occupancy.any, 'only the first child inside').toBe(true);
    first.inside = false;
    expect(occupancy.any, 'both out').toBe(false);
  });

  it('gives each child her own changes of space: one\'s cooldown and controls are not the other\'s', () => {
    const occupancy = new Occupancy();
    const hands = [controls(), controls()];
    const first = occupancy.add(child(), hands[0]!);
    const second = occupancy.add(child(), hands[1]!);
    expect(second.spaces).not.toBe(first.spaces);

    let moved = 0;
    second.spaces.changeTo(() => {
      moved += 1;
    });
    expect(moved).toBe(1);
    expect(second.spaces.settling, 'the child who went through is held off her door').toBe(true);
    expect(first.spaces.settling, 'the other child is not').toBe(false);
    expect([hands[0]!.cancelled, hands[0]!.snapped], 'the other child\'s walk and camera are left alone').toEqual([0, 0]);
    expect([hands[1]!.cancelled, hands[1]!.snapped]).toEqual([1, 1]);
  });

  it('runs what the owner tears down before a change, for the child who changes', () => {
    const occupancy = new Occupancy();
    let torn = 0;
    const visitor = occupancy.add(child(), controls(), () => {
      torn += 1;
    });
    visitor.spaces.changeTo(() => {});
    expect(torn).toBe(1);
  });
});
