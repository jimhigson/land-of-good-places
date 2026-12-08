/**
 * **`?physics=rapier`: she walks on the physics body** (#891, while the
 * switch is under way). Without it she walks on the old engine, as before.
 *
 * Transitional: deleted with the old engine, when the body is the only way
 * she moves.
 */
export function physicsPlayerRequested(search: string = typeof location === 'undefined' ? '' : location.search): boolean {
  return new URLSearchParams(search).get('physics') === 'rapier';
}
