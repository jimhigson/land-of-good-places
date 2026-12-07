/**
 * SPIKE: Rapier in the headless park. Its WASM reads the clock through
 * `window.performance.now()` whenever a `window` exists, and the headless
 * canvas stubs a `window` without one — so every `World.step` hit
 * `unreachable`. Give the stub the real clock.
 */
import '../headless-canvas.mjs';
const w = (globalThis as { window?: { performance?: Performance } }).window;
if (w && !w.performance) w.performance = performance;
