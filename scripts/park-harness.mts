/**
 * **The real park, built in Node.**
 *
 * `scripts/check-park.mts` measures the park; this is what hands it a park to
 * measure. Kept separate because building the world headlessly is the fiddly,
 * fragile half — a `Scene` with no renderer, an `InteriorControls` nobody will
 * ever call, a canvas that paints nothing — and because the *next* script that
 * wants a park in Node should not have to rediscover any of it.
 *
 * The point is that this is the **real** `World`, with the real build order:
 * `Garden`, `Scenery`, `Fountain`, the anchor plots, the building, the stalls
 * and the train, each making its own solids in the one shared
 * `Physics`, and the train solving its loop against the finished result
 * exactly as it does in a browser. Nothing here models the park. The precedent
 * is `scripts/measure-hop-clearance.mts`, which drives the real
 * physics world rather than a description of one, for the same reason: a
 * check against a model only ever proves the model.
 *
 * `scripts/headless-canvas.mjs` must be imported first — half the art code
 * paints a texture at construction time and reaches for `document` to do it.
 */
import './headless-canvas.mjs';
// Every lazy room furnished up front — a headless build measures every room.
import './lib/eagerInteriors.mts';
import { Scene } from 'three';
import { World } from '../src/world/World.ts';
import { groundNear } from '../src/world/building/ground.ts';
import { terrainHeight } from '../src/world/terrain.ts';
import { Sky } from '../src/world/Sky.ts';
import { IsoCamera } from '../src/core/IsoCamera.ts';
import type { InteriorControls } from '../src/world/building/Building.ts';

/**
 * An `InteriorControls` that does nothing.
 *
 * Every method on it is something the building asks the *game* to do — walk the
 * player, close the iris, run the clock fast. None of them happens while the
 * world is merely being built; if one is ever called during construction it
 * will be loudly obvious, because it throws rather than shrugs. Once the build
 * has returned, the same calls become silent no-ops instead: a checker
 * stepping `update()` frames (check:hotel walks a fallen player back into a
 * room, which snaps the camera) is deliberately doing what the game would do,
 * and headless there is simply no camera to snap.
 *
 * **`iris` is the one exception, and it has to be.** It is not a thing to
 * draw, it is the mechanism by which a change of space *completes*: the
 * midpoint it is handed is what moves the player, flips `inside` and swaps the
 * play bounds. A no-op `iris` therefore leaves every door in the game half
 * pressed — the trigger fires, `changingSpace` latches true, and nothing ever
 * happens — so no headless check could ever have proved a doorway works. That
 * is CLAUDE.md's "a check that cannot fail", sitting in the harness rather
 * than in a check. Headless there is no wipe to wait for, so the midpoint is
 * *now*, which is the honest answer and the one that lets a probe walk through
 * a door and see where it came out.
 */
let worldUnderConstruction = true;

function inertInteriorControls(): InteriorControls {
  const refuse = (what: string) => (): void => {
    if (!worldUnderConstruction) return;
    throw new Error(
      `park-harness: the building called InteriorControls.${what}() while the ` +
        'world was being built. Nothing in a headless build should drive the ' +
        'player or the camera — see scripts/park-harness.mts.',
    );
  };
  const refuseIris = refuse('iris');
  return {
    cancelWalk: refuse('cancelWalk'),
    iris: (midpoint, ready) => {
      refuseIris();
      // Headless, every room is furnished up front (`lib/eagerInteriors.mts`,
      // imported above), so no door ever has to wait for one. A `ready` here
      // means a room was not provided, and a check would be walking into a
      // shell it believes is furnished.
      if (ready) {
        throw new Error(
          'park-harness: a door waited for a room that was not provided — every lazy interior must be ' +
            'provided by scripts/lib/eagerInteriors.mts before the park is built.',
        );
      }
      midpoint();
    },
    flash: refuse('flash'),
    snapCamera: refuse('snapCamera'),
    openShop: refuse('openShop'),
  };
}

/**
 * Noise that only exists because there is no browser here.
 *
 * `three` serialises a material's textures when it clones one (`KidCrowd` does,
 * once per outfit), and our stubbed canvas has no image for it to serialise, so
 * it warns — dozens of times, about nothing. Everything else a builder says
 * during construction is kept and handed back to the caller.
 */
const HEADLESS_NOISE = /Unable to serialize Texture/;

/**
 * Runs `body` with `console.warn` and `console.error` collected rather than
 * printed.
 *
 * Building the park says things — `poiGraph` names every waypoint it dropped,
 * `Collision` names every hoppable wall it demoted — and a checker that lets
 * them scroll past has buried its own findings in the world's. They are
 * returned instead, so a caller can re-derive them properly and print the
 * version a person can act on.
 */
function collectingWarnings<T>(body: () => T): { value: T; said: string[] } {
  const said: string[] = [];
  const warn = console.warn;
  const error = console.error;
  const capture = (...parts: unknown[]): void => {
    const line = parts.map((part) => String(part)).join(' ');
    if (!HEADLESS_NOISE.test(line)) said.push(line);
  };
  console.warn = capture;
  console.error = capture;
  try {
    return { value: body(), said };
  } finally {
    console.warn = warn;
    console.error = error;
  }
}

export interface HeadlessPark {
  readonly scene: Scene;
  readonly world: World;
  /**
   * The camera the crowd was handed — the one `NpcSystem` clamps its speech
   * bubbles against, so a check on where a bubble is drawn has to measure
   * against *this* one and not a second camera of its own (issue #415).
   *
   * Un-`resize`d and un-`update`d as returned; a caller that cares about the
   * screen must drive it exactly as `Game` does.
   */
  readonly camera: IsoCamera;
  /** Everything the builders said while the park was going up. */
  readonly said: readonly string[];
  /**
   * The ground under a point, as the player's own sampler answers it —
   * `groundNear`, which is what `Game` installs. Decks, platforms
   * and the ball pit lip are all in here; the fountain's wading dip is not,
   * because `World.attachPlayer` adds that on top of a real `Player` and
   * there is no player in a headless build.
   */
  readonly sample: (x: number, z: number, y: number) => number;
  /** What she stands on at ground level there: the hills lift some of the park over y 0, so nothing may be asked from 0. */
  readonly lawn: (x: number, z: number) => number;
  /** Milliseconds the world took to construct. */
  readonly buildMs: number;
}

/** Builds the park. A couple of hundred milliseconds; call it once. */
export function buildHeadlessPark(): HeadlessPark {
  const started = performance.now();
  const scene = new Scene();
  const camera = new IsoCamera();
  const { value: world, said } = collectingWarnings(() => {
    const sky = new Sky();
    return new World(scene, sky, inertInteriorControls(), camera);
  });
  worldUnderConstruction = false;
  const buildMs = performance.now() - started;

  return {
    scene,
    world,
    camera,
    said,
    sample: (x, z, y) => groundNear(world.physics, x, z, y),
    lawn: (x, z) => groundNear(world.physics, x, z, terrainHeight(x, z)),
    buildMs,
  };
}

/**
 * Runs `body` with the world's own console chatter collected, for a caller that
 * builds something else off the finished park — a second `PoiGraph`, say, whose
 * "waypoints nobody can walk to" warning the caller is about to report properly
 * and in full.
 */
export function quietly<T>(body: () => T): T {
  return collectingWarnings(body).value;
}
