/**
 * **`check:tap-open-ground` — a tap on open ground walks her** (#797).
 *
 * ```
 * pnpm run check:served-tap-open-ground       # every checked-in park, with its own dev server
 * CHECK_TAP_OPEN_GROUND_URL=http://127.0.0.1:5851 pnpm run check:tap-open-ground   # every park
 * CHECK_TAP_OPEN_GROUND_SEEDS=5,9 …     # only these parks
 * CHECK_TAP_OPEN_GROUND_SHARE=1/4 …     # every fourth park of the manifest, from the first
 * CHECK_TAP_OPEN_GROUND_OUT=taps.json … # every tap of every park, for reading
 * SWIFTSHADER=1 …                       # CI's software rasteriser, on a machine with a GPU
 * ```
 *
 * On a phone a tap is the only way to walk. GAME_DESIGN.md's SELECTION RULE
 * gives `world/Selection.ts` first refusal on every tap — a tap that lands on a
 * *thing* selects it and does not walk — so a thing whose pick box is bigger
 * than the thing eats taps meant for the ground around it. On 2 December 2026
 * the face-paint stall's pick box held the painted-face decals riding on
 * children's heads all over park 5, and by 90 s it was 63 m x 60 m: most taps
 * across the middle of the park selected the stall from up to 57 m away, and
 * she went nowhere.
 *
 * ## What it does
 *
 * For **every checked-in park** (`parks/manifest.json`), in a real Chromium,
 * on a phone-shaped touch screen:
 *
 * 1. Boots `/spawn?seed=N&clock=90` and lets the world run **90 s of its own
 *    time** (`core/checkClock.ts`), so the crowd has wandered and children
 *    have come away from the face-paint stall painted. The world is then held
 *    still for the taps, so every tap meets the same park.
 * 2. Lays a {@link GRID_M} grid of ground points over the whole park, stands
 *    her within sight of each (the camera snapped onto her, as a door does),
 *    and **taps each one with a real `pointerdown`/`pointerup` on the canvas**
 *    — through `PointerControls`, `Game`'s tap handler, the parade, the
 *    selection and the navigator, exactly as a finger does.
 * 3. Judges each tap against **the thing's own drawn parts**, never its pick
 *    box (the pick box is what is under test): for every selectable within
 *    reach, how close the tap's ray comes to the **bounding spheres** of the
 *    meshes of it a child can see (visible, not a static batch), or, for a
 *    zone with no object, whether it passes through the zone's own
 *    `pickRadius` sphere — which *is* that zone's declared reach. A mesh's
 *    sphere is looser than the mesh, so every distance here is a lower bound
 *    on the distance to the mesh itself: a tap judged far from a thing is
 *    further still from what is drawn.
 *
 * ## What must hold
 *
 * - **A tap that selects a thing must have landed on it, or within
 *   {@link FEW_METRES} of it.** "It" is the bounding spheres of the thing's
 *   own drawn meshes, measured along the ray down to where the tap meets the
 *   ground.
 * - **A tap on open ground walks her** — open ground being a point that no
 *   selectable's part spheres come within {@link FEW_METRES} of along the ray, and no
 *   zone's sphere touches. (A tap on one of her own parade pets is allowed: it
 *   calls the pet, and the pet is at her feet.)
 *
 * ## Controls (CLAUDE.md: run a control on the instrument first)
 *
 * On every park, before the grid:
 *
 * - **It can see a selection.** A tap on the face-paint booth itself, from its
 *   own stand point, must select `stall:facePaint`, and the instrument must
 *   measure that tap as on the booth (within {@link FEW_METRES} of its parts).
 *   A panel left open, or a selection the harness cannot hear, fails here
 *   rather than turning every grid tap into a walk.
 * - **It can see a walk.** At least {@link MIN_OPEN_TAPS} grid taps must be
 *   open ground, and every one is required to have walked.
 *
 * ## Proved red
 *
 * Measured against: `main` at 951a453d (before the fix), the sixteen parks of
 * `parks/manifest.json` as last changed in c9b28b04 (sha1 8de91699), 90 s of
 * world clock, the 5 m grid, a 390 x 844 touch screen, Chromium on an M4 Pro
 * GPU. Run with this file copied onto that tree. **Red on 15 of 16 parks**,
 * every failure the face-paint stall selected from open ground:
 *
 * ```
 * park 5: 707 on open ground, 588 of them walked, 119 did not
 * FAIL: park 5: 136 taps selected stall:facePaint from more than 4 m away — worst at (-20, 15),
 *       26.3 m from its nearest part, 37.2 m from its anchor; its furthest mesh, facePaintOverlay, is 57.0 m from it
 * FAIL: park 14: 202 taps selected stall:facePaint from more than 4 m away — worst at (35, 25),
 *       52.0 m from its nearest part, 57.0 m from its anchor; its furthest mesh, facePaintOverlay, is 83.6 m from it
 * FAIL: park 4: 159 taps …, worst 35.0 m from its nearest part, 41.4 m from its anchor
 * … parks 0, 1, 2, 3, 6, 7, 8, 9, 11, 12, 13, 15 likewise (1 to 111 taps each)
 * check:tap-open-ground: 15 failures                                    (exit 1)
 * ```
 *
 * Park 10 was clean on that run: none of its painted children had left the
 * booth's neighbourhood by 90 s. Two things to know when reading those
 * numbers. On `main` the decals hang under the booth, so the instrument counts
 * each one as a part of the stall — "nearest part" can be a painted child's
 * head, which is why the anchor distance is the larger and more honest figure,
 * and why taps right beside a painted child are not counted as open ground
 * there. And the old box was cached at its first pick, so how big it was —
 * and so how many taps it ate — varies from run to run: an earlier run of an
 * earlier version of this instrument had the stall selected 81.6 m from any
 * part of it on park 0 and 92.1 m on park 14.
 *
 * **Green on the fix**, same inputs: all 16 parks, ~862–874 taps each,
 * 710–737 of them on open ground, **every one walked**. The furthest any
 * allowed selection landed from its thing's parts was 1.07–2.80 m on fifteen
 * parks and 3.42 m on park 4 (the Reptile House's tail, from (-40, -20)) —
 * hence {@link FEW_METRES}.
 *
 * Needs a Chromium install (`channel: 'chromium'`) and the **dev** server: it
 * reads `window.game`, which `main.ts` publishes only under
 * `import.meta.env.DEV`. Same shape as `check-walking.mts`.
 */
import { writeFileSync, writeSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { readParksManifest } from './lib/checked-in-parks.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const BASE = (process.env.CHECK_TAP_OPEN_GROUND_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');

/** Seconds of the world's own time before the first tap: the crowd has wandered by then. */
const CLOCK_SECONDS = 90;
/** Spacing of the ground grid, metres. */
const GRID_M = 5;
/**
 * **How far from a thing a tap that selects it may land**, measured from the
 * nearest **bounding sphere** of a mesh of it she can see — not from the mesh
 * itself, so the true gap to what is drawn is this or more. A pick box is a
 * box round parts of any shape, so a ray can catch a corner of it that no part
 * fills — and that is honest: it is how a tall shop front is tappable all the
 * way up its awning. "A few metres", in the issue's words. The loosest honest
 * corner on the sixteen parks then checked in was the Reptile House's curling tail on
 * park 4, a tap 3.4 m from the nearest of the tail's mesh spheres (green run,
 * header); the stray stall it exists to catch was selected from up to 92 m
 * from its anchor.
 */
const FEW_METRES = 4;
/** A park whose grid finds fewer open-ground taps than this has not been tested. */
const MIN_OPEN_TAPS = 100;
/** Where on the screen a tap may land, as fractions of it — clear of the HUD's rows. */
const SAFE = { left: 0.08, right: 0.92, top: 0.15, bottom: 0.85 };
/** The phone, held upright. DPR 1: what is tested is where the tap lands, not how sharp it looks. */
const SCREEN = { width: 390, height: 844 };

const say = (line: string): void => void writeSync(1, `${line}\n`);
/** Coverage notes go to stderr: they must be heard on a passing run too. */
const note = (line: string): void => void writeSync(2, `${line}\n`);

/**
 * The parks this run taps: every checked-in one, or this run's share of them.
 *
 * `CHECK_TAP_OPEN_GROUND_SHARE=k/n` takes every n-th park of the manifest,
 * starting at the k-th — how CI split eight parks two ways and sixteen four;
 * with one park (25 December 2026) it splits nothing. On the hosted runner's software renderer a park costs 61–99 s to
 * boot and run its 90 s, and 4–9 s to tap: 70–107 s a park, and 9.3 to 13.2
 * minutes for eight (CI runs 46865979238 and 46872873872, when it was split
 * in two). Shared out of the manifest rather than listed,
 * so a park checked in tomorrow lands in one of the shares without anybody
 * being told. `CHECK_TAP_OPEN_GROUND_SEEDS=5,9` names parks outright.
 */
function seedsToRun(): { seeds: number[]; share: string } {
  const asked = process.env.CHECK_TAP_OPEN_GROUND_SEEDS;
  if (asked) return { seeds: asked.split(',').map((seed) => Number(seed.trim())), share: 'the parks asked for' };
  const manifest = readParksManifest(ROOT);
  if (!manifest) throw new Error('check:tap-open-ground: no parks/manifest.json — there are no checked-in parks to tap');
  const all = Object.keys(manifest.seeds)
    .map(Number)
    .sort((a, b) => a - b);
  const share = process.env.CHECK_TAP_OPEN_GROUND_SHARE;
  if (!share) return { seeds: all, share: `all ${all.length} checked-in parks` };
  const match = /^(\d+)\/(\d+)$/.exec(share);
  const k = Number(match?.[1]);
  const n = Number(match?.[2]);
  if (!match || n < 1 || k < 1 || k > n) throw new Error(`CHECK_TAP_OPEN_GROUND_SHARE=${share} is not k/n with 1 <= k <= n`);
  const seeds = all.filter((_, index) => index % n === k - 1);
  return { seeds, share: `share ${k}/${n} of ${all.length} checked-in parks (the rest: ${all.filter((seed) => !seeds.includes(seed)).join(', ')})` };
}

interface TapRecord {
  readonly x: number;
  readonly z: number;
  /** What the tap did: walked her, selected a zone, called a pet, or nothing. */
  readonly via: 'walk' | 'select' | 'pet' | 'nothing';
  readonly selected: string | null;
  /** How close the ray came to the selected thing's own parts, metres. */
  readonly selectedMiss: number | null;
  /** The selected zone's anchor, horizontally from where she tapped. */
  readonly selectedAway: number | null;
  /** The selected thing's furthest mesh from its anchor, and its name. */
  readonly selectedFurthest: { readonly name: string; readonly metres: number } | null;
  /** No selectable came within {@link FEW_METRES} of the ray, and no sphere touched it. */
  readonly open: boolean;
}

interface SeedResult {
  readonly seed: number;
  readonly clock: number;
  readonly grid: number;
  readonly skipped: Readonly<Record<string, number>>;
  readonly stations: number;
  readonly taps: readonly TapRecord[];
  readonly control: { readonly selected: string | null; readonly miss: number | null; readonly error: string | null };
}

/**
 * Everything that runs in the page, in one call so no frame is drawn — and no
 * world step taken — between a tap and the reading of what it did.
 */
async function tapThePark(page: Page, options: { grid: number; few: number; safe: typeof SAFE }): Promise<Omit<SeedResult, 'seed' | 'clock'>> {
  return page.evaluate(async ({ grid, few, safe }) => {
    const w = window as any;
    const g = w.game;
    const { pickWalkablePoint } = await import(/* @vite-ignore */ '/src/world/pickWalkable.ts' as string);
    const { PARK_BOUNDARY } = await import(/* @vite-ignore */ '/src/world/boundary.ts' as string);
    // The game's own reaches, from the modules the game is running — never a copy.
    const { MAX_PICK_DISTANCE } = await import(/* @vite-ignore */ '/src/world/Selection.ts' as string);
    const { MAX_TARGET_DISTANCE } = await import(/* @vite-ignore */ '/src/entities/TapNavigator.ts' as string);
    if (!(MAX_PICK_DISTANCE > 0) || !(MAX_TARGET_DISTANCE > 0)) {
      throw new Error(`the game's reaches did not load: MAX_PICK_DISTANCE ${MAX_PICK_DISTANCE}, MAX_TARGET_DISTANCE ${MAX_TARGET_DISTANCE}`);
    }

    const Vector3 = g.player.position.constructor;
    const Vector2 = g.selection.ndc.constructor;
    const Raycaster = g.selection.raycaster.constructor;
    const Sphere = g.selection.scratchSphere.constructor;
    const raycaster = new Raycaster();
    const ndc = new Vector2();
    const walk = new Vector3();
    const scratch = new Vector3();
    const camera = g.camera.camera;
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    const rect = canvas.getBoundingClientRect();
    const BATCH = Symbol.for('lgp.staticBatch');
    const BATCH_GROUP = Symbol.for('lgp.staticBatchGroup');

    // What each tap did, heard at the three places a tap can go.
    const heard: { via: 'walk' | 'select' | 'pet' | 'nothing'; selected: string | null } = { via: 'nothing', selected: null };
    // A tap is read once (`game/pointer/clickIntent.ts`) and then done: a pet
    // under it goes into her backpack, a thing under it is chosen
    // (`Selection.tap`, which `handleTap` ends in too), and anything else is
    // the navigator's.
    const putAway = g.parade.putInBackpack;
    g.parade.putInBackpack = function (this: unknown, ...args: unknown[]) {
      heard.via = 'pet';
      return putAway.apply(this, args);
    };
    const select = g.selection.tap;
    g.selection.tap = function (this: any, ...args: unknown[]) {
      const result = select.apply(this, args);
      if (result) {
        heard.via = 'select';
        heard.selected = this.sticky?.id ?? '?';
      }
      return result;
    };
    // A press on a door walks her to it (`performClick`'s `door`): a walk, if it set her off anywhere.
    const walkTo = g.tapNavigator.navigateTo;
    g.tapNavigator.navigateTo = function (this: any, ...args: unknown[]) {
      const result = walkTo.apply(this, args);
      heard.via = this.isNavigating ? 'walk' : 'nothing';
      return result;
    };
    const navigate = g.tapNavigator.handleTap;
    g.tapNavigator.handleTap = function (this: unknown, ...args: unknown[]) {
      const result = navigate.apply(this, args);
      heard.via = result ? 'walk' : 'nothing';
      return result;
    };

    let pointerId = 7000;
    const tapAt = (clientX: number, clientY: number): void => {
      heard.via = 'nothing';
      heard.selected = null;
      g.selection.dropSticky();
      g.tapNavigator.cancel();
      pointerId += 1;
      const init = { pointerId, pointerType: 'touch', isPrimary: true, clientX, clientY, bubbles: true, cancelable: true, composed: true, button: 0 };
      canvas.dispatchEvent(new PointerEvent('pointerdown', { ...init, buttons: 1 }));
      canvas.dispatchEvent(new PointerEvent('pointerup', { ...init, buttons: 0 }));
    };

    /** Stands her at (x, z) and puts the camera on her, as a door does. */
    const standAt = (x: number, z: number): void => {
      g.player.teleport(x, z);
      g.camera.snapTo(g.player.position);
      camera.updateMatrixWorld(true);
    };

    /** The screen point a world point is drawn at, or null off the safe area. */
    const onScreen = (point: { x: number; y: number; z: number }): { x: number; y: number } | null => {
      scratch.set(point.x, point.y, point.z).project(camera);
      if (scratch.z > 1) return null;
      const fx = (scratch.x + 1) / 2;
      const fy = (1 - scratch.y) / 2;
      if (fx < safe.left || fx > safe.right || fy < safe.top || fy > safe.bottom) return null;
      return { x: rect.left + fx * rect.width, y: rect.top + fy * rect.height };
    };

    /** The ray a tap at this screen point casts — `PointerControls`' NDC, `Selection`'s raycast. */
    const rayAt = (clientX: number, clientY: number): any => {
      ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      return raycaster.ray;
    };

    /** Straight-line distance from a point to the segment a → b, in all three axes alike. */
    const along = new Vector3();
    const closest = new Vector3();
    const toSegment = (p: any, a: any, b: any): number => {
      along.subVectors(b, a);
      const length2 = along.lengthSq();
      const t = length2 > 0 ? Math.max(0, Math.min(1, closest.subVectors(p, a).dot(along) / length2)) : 0;
      return closest.copy(a).addScaledVector(along, t).distanceTo(p);
    };

    /**
     * The thing as drawn: every mesh under it a child can see — visible all
     * the way down from the target, flags and signs included — as world
     * spheres. Never a static batch: it draws for sources still under the
     * target, which are measured instead (`world/staticBatch.ts`).
     */
    const partsCache = new Map<string, any[]>();
    const partsOf = (object: any): any[] => {
      const known = partsCache.get(object.uuid);
      if (known) return known;
      object.updateWorldMatrix(true, true);
      const parts: any[] = [];
      const visit = (node: any): void => {
        if (!node.visible || node[BATCH] !== undefined || node[BATCH_GROUP] !== undefined) return;
        if (node.isMesh) {
          let sphere;
          if (node.isInstancedMesh) {
            if (!node.boundingSphere) node.computeBoundingSphere();
            sphere = node.boundingSphere.clone();
          } else {
            if (!node.geometry.boundingSphere) node.geometry.computeBoundingSphere();
            sphere = node.geometry.boundingSphere.clone();
          }
          parts.push(sphere.applyMatrix4(node.matrixWorld));
        }
        for (const child of node.children) visit(child);
      };
      visit(object);
      partsCache.set(object.uuid, parts);
      return parts;
    };

    /** The furthest mesh under a target from its zone's anchor, drawn or not — the culprit, when there is one. */
    const furthestOf = (zone: any): { name: string; metres: number } => {
      let name = '';
      let metres = 0;
      zone.highlight.object.traverse((node: any) => {
        if (!node.isMesh) return;
        node.getWorldPosition(scratch);
        const d = Math.hypot(scratch.x - zone.x, scratch.z - zone.z);
        if (d > metres) {
          metres = d;
          name = node.name || node.geometry?.type || node.type;
        }
      });
      return { name, metres };
    };

    const objectOf = (zone: any): any => (zone.highlight && zone.highlight.instanceId === undefined ? zone.highlight.object : null);

    /**
     * How close a tap's ray comes to a zone.
     *
     * - **A zone that names an object**: to its drawn parts, along the ray from
     *   the camera to where it meets the ground (`to`) — what she can see is
     *   above the ground, so the ray stops there.
     * - **A zone without one**: into its `pickRadius` sphere, along the whole
     *   ray, exactly as `Selection.intersect` asks (≤ 0 when it passes
     *   through). That sphere *is* the zone's declared reach — a tree's
     *   reaches a little below the ground, so a tap just short of its foot can
     *   catch it under the grass — and is not what is under test here.
     */
    const sphere = new Sphere();
    const missBy = (zone: any, ray: any, to: any): number => {
      const object = objectOf(zone);
      if (object) {
        let best = Infinity;
        for (const part of partsOf(object)) best = Math.min(best, toSegment(part.center, ray.origin, to) - part.radius);
        return Math.max(0, best);
      }
      sphere.center.set(zone.x, zone.y + zone.pickRadius * 0.5, zone.z);
      sphere.radius = zone.pickRadius;
      return ray.distanceToPoint(sphere.center) - sphere.radius;
    };

    // ---------------------------------------------------------------- control

    const control: { selected: string | null; miss: number | null; error: string | null } = { selected: null, miss: null, error: null };
    {
      const zone = g.selection.deps.zones().find((candidate: any) => candidate.id === 'stall:facePaint');
      if (!zone) control.error = 'no stall:facePaint zone in this park';
      else {
        standAt(zone.standX, zone.standZ);
        // The middle of the booth, at counter height — the thing itself.
        const booth = zone.highlight.object;
        const middle = new Vector3();
        booth.getWorldPosition(middle);
        middle.y += 1.2;
        const at = onScreen(middle);
        if (!at) control.error = `the booth's middle (${middle.x.toFixed(1)}, ${middle.z.toFixed(1)}) is not on screen from its own stand point`;
        else {
          const ray = rayAt(at.x, at.y).clone();
          const end = ray.origin.clone().addScaledVector(ray.direction, ray.origin.distanceTo(middle) + 2);
          control.miss = missBy(zone, ray, end);
          tapAt(at.x, at.y);
          control.selected = heard.via === 'select' ? heard.selected : `(${heard.via})`;
        }
      }
    }

    // ---------------------------------------------------------------- the grid

    const skipped: Record<string, number> = {};
    const skip = (why: string): void => {
      skipped[why] = (skipped[why] ?? 0) + 1;
    };
    const sampler = g.player.groundSampler;
    const ceiling = g.tapNavigator.visibleCeiling();
    const { minX, maxX, minZ, maxZ } = PARK_BOUNDARY.extent;
    const remaining: { x: number; y: number; z: number }[] = [];
    for (let x = Math.ceil(minX / grid) * grid; x <= maxX; x += grid) {
      for (let z = Math.ceil(minZ / grid) * grid; z <= maxZ; z += grid) {
        if (PARK_BOUNDARY.distanceToEdge(x, z) < 2) continue;
        remaining.push({ x, y: sampler(x, z, 500), z });
      }
    }
    const gridCount = remaining.length;

    const taps: any[] = [];
    let stations = 0;
    let queue = remaining;
    while (queue.length > 0) {
      const station = queue[0]!;
      standAt(station.x, station.z);
      stations += 1;
      const position = g.player.position;
      // The very list `Selection` picks from (`Game.currentZones`), as it would
      // be judged from where she stands: worth selecting, and within its reach.
      const zones = g.selection.deps
        .zones()
        .filter((zone: any) => g.selection.selectable(zone) && Math.hypot(zone.x - position.x, zone.z - position.z) <= MAX_PICK_DISTANCE);
      const later: typeof remaining = [];
      for (const point of queue) {
        const at = onScreen(point);
        if (!at) {
          // The station's own point always leaves the queue, so this ends.
          if (point === station) skip('not on screen from its own station');
          else later.push(point);
          continue;
        }
        const ray = rayAt(at.x, at.y).clone();
        if (!pickWalkablePoint(ray, sampler, ceiling, walk)) {
          skip('no walkable ground under the tap');
          continue;
        }
        if (Math.hypot(walk.x - point.x, walk.z - point.z) > 0.75) {
          skip('something walkable stands in front of the point');
          continue;
        }
        if (walk.distanceTo(position) > MAX_TARGET_DISTANCE) {
          skip('further than a tap walks');
          continue;
        }
        const to = walk.clone();
        let open = true;
        for (const zone of zones) {
          const miss = missBy(zone, ray, to);
          if (objectOf(zone) ? miss <= few : miss <= 0) {
            open = false;
            break;
          }
        }
        tapAt(at.x, at.y);
        const record: any = { x: point.x, z: point.z, via: heard.via, selected: heard.selected, selectedMiss: null, selectedAway: null, selectedFurthest: null, open };
        if (heard.via === 'select') {
          const zone = zones.find((candidate: any) => candidate.id === heard.selected);
          if (zone) {
            record.selectedMiss = missBy(zone, ray, to);
            record.selectedAway = Math.hypot(zone.x - point.x, zone.z - point.z);
            if (objectOf(zone)) record.selectedFurthest = furthestOf(zone);
          }
        }
        taps.push(record);
      }
      queue = later;
    }

    g.selection.dropSticky();
    g.tapNavigator.cancel();
    return { grid: gridCount, skipped, stations, taps, control };
  }, options);
}

async function runSeed(page: Page, seed: number, failures: string[]): Promise<void> {
  const started = Date.now();
  const url = `${BASE}/spawn?seed=${seed}&clock=${CLOCK_SECONDS}`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!(window as any).game, undefined, { timeout: 240_000 });
  await page.waitForFunction(() => (window as any).__checkClock?.stopped === true, undefined, { timeout: 600_000, polling: 250 });
  const clock = await page.evaluate(() => (window as any).__checkClock.state().seconds as number);
  const booted = Date.now();
  const result = await tapThePark(page, { grid: GRID_M, few: FEW_METRES, safe: SAFE });
  const tapped = Date.now();
  everyTap[seed] = result.taps;

  const label = `park ${seed}`;
  if (clock < CLOCK_SECONDS - 1e-6) failures.push(`${label}: the world ran ${clock.toFixed(2)} s, not ${CLOCK_SECONDS} s — the crowd has not had its time`);

  // The control: the instrument sees a selection, and measures it as on the thing.
  const { control } = result;
  if (control.error) failures.push(`${label} control: ${control.error}`);
  else {
    if (control.selected !== 'stall:facePaint') {
      failures.push(`${label} control: a tap on the face-paint booth itself selected ${control.selected ?? 'nothing'}, not stall:facePaint — the harness cannot see a selection`);
    }
    if (control.miss === null || control.miss > FEW_METRES) {
      failures.push(`${label} control: a tap on the face-paint booth measured ${control.miss?.toFixed(2)} m from its own parts — the parts instrument is not describing the booth`);
    }
  }

  const open = result.taps.filter((tap) => tap.open);
  const walked = open.filter((tap) => tap.via === 'walk');
  const counts: Record<string, number> = {};
  for (const tap of result.taps) {
    const key = tap.via === 'select' ? `selected ${tap.selected}` : tap.via;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  if (open.length < MIN_OPEN_TAPS) failures.push(`${label}: only ${open.length} taps were on open ground (at least ${MIN_OPEN_TAPS} wanted) — the grid did not test this park`);

  // A tap may select a thing only if it landed on it, or within a few metres.
  const farSelections = result.taps.filter((tap) => tap.via === 'select' && (tap.selectedMiss === null || tap.selectedMiss > FEW_METRES));
  const byThing = new Map<string, TapRecord[]>();
  for (const tap of farSelections) {
    const list = byThing.get(tap.selected ?? '?') ?? [];
    list.push(tap);
    byThing.set(tap.selected ?? '?', list);
  }
  for (const [thing, list] of byThing) {
    const worst = list.reduce((a, b) => ((b.selectedMiss ?? Infinity) > (a.selectedMiss ?? Infinity) ? b : a));
    const furthest = worst.selectedFurthest ? `; its furthest mesh, ${worst.selectedFurthest.name}, is ${worst.selectedFurthest.metres.toFixed(1)} m from it` : '';
    failures.push(
      `${label}: ${list.length} tap${list.length === 1 ? '' : 's'} selected ${thing} from more than ${FEW_METRES} m away — worst at ` +
        `(${worst.x}, ${worst.z}), ${worst.selectedMiss === null ? 'not a zone in reach' : `${worst.selectedMiss.toFixed(1)} m from its nearest part`}, ` +
        `${worst.selectedAway?.toFixed(1)} m from its anchor${furthest}`,
    );
  }

  // A tap on open ground walks her.
  const stuck = open.filter((tap) => tap.via !== 'walk' && tap.via !== 'pet' && !(tap.via === 'select' && (tap.selectedMiss ?? Infinity) > FEW_METRES));
  if (stuck.length > 0) {
    const first = stuck[0]!;
    failures.push(`${label}: ${stuck.length} taps on open ground did not walk her — first at (${first.x}, ${first.z}): ${first.via}${first.selected ? ` ${first.selected}` : ''}`);
  }
  const openNotWalked = open.length - walked.length;

  say(
    `${label}: ${result.taps.length} taps from ${result.stations} stations over a ${GRID_M} m grid of ${result.grid} points, ` +
      `world at ${clock.toFixed(1)} s; ${open.length} on open ground, ${walked.length} of them walked` +
      (openNotWalked > 0 ? `, ${openNotWalked} did not` : '') +
      `; control ${control.selected} at ${control.miss?.toFixed(2)} m` +
      ` (${((booted - started) / 1000).toFixed(1)} s to boot and run, ${((tapped - booted) / 1000).toFixed(1)} s to tap)`,
  );
  let worstNear: TapRecord | null = null;
  for (const tap of result.taps) {
    if (tap.via !== 'select' || tap.selectedMiss === null || tap.selectedMiss > FEW_METRES) continue;
    if (!worstNear || tap.selectedMiss > (worstNear.selectedMiss ?? 0)) worstNear = tap;
  }
  note(
    `  ${label}: outcomes ${JSON.stringify(counts)}; skipped ${JSON.stringify(result.skipped)}; ` +
      `furthest an allowed selection landed from its thing: ` +
      (worstNear ? `${(worstNear.selectedMiss ?? 0).toFixed(2)} m, ${worstNear.selected} from (${worstNear.x}, ${worstNear.z})` : 'none') +
      ` (allowed ${FEW_METRES} m)`,
  );
}

const failures: string[] = [];
const { seeds, share } = seedsToRun();
/** `CHECK_TAP_OPEN_GROUND_OUT=/path.json`: every tap of every park, for reading. */
const OUT = process.env.CHECK_TAP_OPEN_GROUND_OUT ?? '';
const everyTap: Record<number, readonly TapRecord[]> = {};
const args = ['--mute-audio', ...(process.env.SWIFTSHADER === '1' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])];
const browser = await launchServedBrowser(chromium, { channel: 'chromium', headless: true, args });
try {
  say(`check:tap-open-ground: ${BASE}, parks ${seeds.join(', ')}, ${CLOCK_SECONDS} s of the world before tapping`);
  note(`check:tap-open-ground: this run taps ${share}`);
  for (const seed of seeds) {
    const context = await browser.newContext({ viewport: SCREEN, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await runSeed(page, seed, failures);
    } catch (error) {
      failures.push(`park ${seed}: ${String(error).split('\n')[0]}`);
    }
    for (const error of errors) failures.push(`park ${seed}: page error — ${error}`);
    await context.close();
  }
} finally {
  await browser.close();
  if (OUT) writeFileSync(OUT, JSON.stringify(everyTap));
}

if (failures.length > 0) {
  for (const failure of failures) console.error(`FAIL: ${failure}`);
  console.error(`check:tap-open-ground: ${failures.length} failure${failures.length === 1 ? '' : 's'}`);
  process.exit(1);
}
say(`check:tap-open-ground: every tap on open ground walked her, on ${seeds.length} park${seeds.length === 1 ? '' : 's'}`);
