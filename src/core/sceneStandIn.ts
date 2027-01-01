import type { Object3D, Scene } from 'three';

/**
 * **A second name for the one scene, so the renderer keeps a second set of
 * light counts for it.**
 *
 * three.js keeps what it knows of a scene's lights by the scene *object*
 * (`WebGLRenderStates`, a `WeakMap`), and gives that state a new `version`
 * whenever the number of lights of any kind in it changes; each material
 * remembers one version, and works its shader's parameters and its cache key
 * out again whenever they differ. With two pictures of one scene on the
 * screen that are lit differently (one child in the hotel, one in the park:
 * `game/views/worldScope.ts`), the counts change twice a frame, so every lit
 * material in both pictures did that work every frame: measured on the M4
 * Pro at 0.85 ms of each frame against 0.16 ms with both children in the
 * park (`HANDOFF-mp-s1-views.md`, step 8).
 *
 * A stand-in is an object whose prototype is the scene. To the renderer it is
 * a different key with its own light state, whose counts then never change;
 * in every other way it *is* the scene: the same children, fog and hooks,
 * read through it. So the picture that is lit differently from player one's
 * is drawn through the stand-in, and each picture's materials keep their
 * programs from frame to frame.
 *
 * **What it cannot help**: the two states have two version numbers, so a
 * material drawn in *both* pictures still changes over in each.
 *
 * **Never add to it, remove from it or write to it**: a write lands on the
 * stand-in and hides the scene's own. Whatever is handed a scene by the
 * renderer (a mesh's `onBeforeRender`, the shadow pass) and asks *which*
 * scene it is must ask {@link realScene}.
 */
const reals = new WeakMap<object, Object3D>();

/** A stand-in for `scene`: see the note above. Made once and kept. */
export function standInFor(scene: Scene): Scene {
  const standIn = Object.create(scene) as Scene;
  reals.set(standIn, scene);
  return standIn;
}

/** The scene `scene` stands in for, or `scene` itself: for anything that compares a scene it was handed with one it knows. */
export function realScene<T extends Object3D>(scene: T): T {
  return (reals.get(scene) as T | undefined) ?? scene;
}
