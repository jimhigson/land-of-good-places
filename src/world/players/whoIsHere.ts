import type { Actor } from './Actor';

/**
 * **What the other child is told at a thing one child is using** (a stall
 * somebody is looking into, a panel somebody has open): whose turn it is, by
 * her name, for the faint chip that does nothing (`interact.ts`'s
 * `takenChip`).
 */
export function someoneIsHere(who?: Actor | null): string {
  const name = who?.store.get().player.name;
  return name ? `${name} is here` : 'Taken';
}
