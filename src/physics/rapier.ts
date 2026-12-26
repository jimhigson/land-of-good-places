/**
 * **Rapier, loaded once.**
 *
 * The park's physics is Rapier (`@dimforge/rapier3d-compat`), a WebAssembly
 * library that has to be fetched and instantiated before anything can build a
 * collider. It is imported dynamically, so it arrives as its own chunk in
 * parallel with the rest of the boot rather than inside it, and every caller
 * awaits the same promise: {@link loadPhysics} before the world is built, then
 * {@link rapier} synchronously ever after.
 *
 * The browser and Node take the same path. Node needs a `window.performance`
 * if any `window` exists (the headless scripts stub one), because the wasm
 * reads its clock through it — `scripts/headless-canvas.mjs` provides it.
 */
import type RAPIER_NS from '@dimforge/rapier3d-compat';

export type Rapier = typeof RAPIER_NS;

let loaded: Rapier | null = null;
let loading: Promise<Rapier> | null = null;

/** Loads and initialises Rapier; every call shares one load. */
export function loadPhysics(): Promise<Rapier> {
  loading ??= import('@dimforge/rapier3d-compat').then(async (module) => {
    const R = module.default;
    await R.init();
    loaded = R;
    return R;
  });
  return loading;
}

/** Rapier, once {@link loadPhysics} has resolved. Throws before that, loudly. */
export function rapier(): Rapier {
  if (!loaded) throw new Error('physics: Rapier is not loaded yet; await loadPhysics() before building the world');
  return loaded;
}
