import type { Object3D } from 'three';
import type { World } from './World';
import { freezeStatic, holdsLiveNode, type FreezeCount } from './staticFreeze';
import { batchStatic, type BatchAreaOptions, type BatchCount } from './staticBatch';
import { RAIL_RACE_STATION_FADE_GROUPS } from '../art/models/railRaceStation';

/**
 * **Which of the park's props are placed once and never move** — the one list
 * of what `staticFreeze.ts` is applied to (120 fps plan, step 13), and of what
 * `staticBatch.ts` merges (step 14).
 *
 * Called once from `Game`, after `new World(...)` has placed everything. It
 * lives here rather than in the builders so the builders' node worlds
 * (procgen, `parkFacts`, `check:coplanar`, every node check) are exactly as
 * they were — only the browser's scene is frozen and merged, and no park's
 * scene paths change. (This used to add that a builder edit re-solves all
 * sixteen parks; since the parks were checked in, 13 November 2026, it
 * re-solves none — `validate:parks` re-measures them instead.) What the
 * builders do carry is a `userData` handle on each node they drive, which is
 * how the passes here know to leave it alone.
 *
 * - **Scenery** — the treeline and the wall runs, built once from the park's
 *   decisions. A scenery child that holds an instanced mesh is skipped whole:
 *   that is the foliage, whose instances are hidden and felled at runtime and
 *   whose culling has its own owner.
 * - **Stalls** — the booths' shells. Their flags flutter (`stallProp.ts`
 *   drives them through `userData`), and a node carrying `userData` is left
 *   live by `staticFreeze` itself, so the flags keep moving under a frozen
 *   booth. `check:static-freeze` is what proves that stays true.
 *
 * **Not here, on purpose:** the anchor plots. Their content groups are handed
 * out (`AnchorPlots.getGroup`) to the dodgems, the wheel, the water fight and
 * the Rail Race, which all animate what they add — there is no owner yet that
 * can say which of it is still.
 */
export function freezeParkStatics(world: World): FreezeCount {
  const total: FreezeCount = { frozen: 0, worldFrozen: 0, live: 0 };
  const add = (count: FreezeCount): void => {
    total.frozen += count.frozen;
    total.worldFrozen += count.worldFrozen;
    total.live += count.live;
  };
  for (const child of world.scenery.group.children) {
    if (!holdsLiveNode(child)) add(freezeStatic(child));
  }
  for (const booth of world.stalls.group.children) add(freezeStatic(booth));
  return total;
}

/**
 * One tile for the whole area. Batches used to be cut into 48 m ground tiles
 * so three's frustum test could skip a tile; now every prop a batch merged is
 * an item of its own to `world/itemCull.ts` — tested against the frustum and
 * the horizon each frame, its triangles drawn only if it survives — so a tile
 * bought no culling and cost a draw call (Jim, December 2026: *"throw batches
 * in the bin completely and treat everything as an individual item"*). A
 * batch is now only a shared draw call.
 */
const ONE_TILE = Number.POSITIVE_INFINITY;
const BATCH_TILE_M = ONE_TILE;

/**
 * **The park's static props, merged into one draw per material per tile**
 * (120 fps plan, step 14; `staticBatch.ts` says how, and what is never
 * merged). Called once from `Game`, after {@link freezeParkStatics}.
 *
 * An area is listed here only once everything in it that moves or changes is
 * known to carry a `userData` handle (which `staticBatch` leaves alone, with
 * everything under it) — read from the builder, and measured: every node of
 * the played park was watched for a change of transform, `visible`, material
 * or geometry, walking, riding the Rail Race, and across dusk into night.
 * `check:static-freeze` holds that to be true on every run. The handles: the
 * stall flags (`stallProp.ts`), the dodgems' and the welcome sign's bulbs, the
 * arrival's cat bus, the hotel's sliding door leaves, the reptile house's
 * head, tongue and dusk-lit windows, the ferris wheel's turning wheel, the
 * face painter, the rival riders and the cart wheels, the train's cars, axles
 * and dusk-lit lamps. (The decals on painted children are not in the
 * face-paint area at all: they hang from a root of their own,
 * `FacePaintStall.npcDecalRoot`, which no area lists — #797.)
 *
 * Every area but the walls folds colours (`staticBatch`'s `foldColours`):
 * parts that differ only in colour are one draw, their colours carried per
 * vertex. That is what merges a booth's dozen paints, or a building's.
 *
 * - **Stalls** — every booth's shell, posts, rings, awning and prizes. The
 *   flags stay: they flutter.
 * - **Scenery** — the wooden walls. The stone walls stay whole (see below in
 *   the list), and the foliage and treeline are instanced already.
 * - **Fairy lights** — the poles, their knobs and the cables (see-through, one
 *   material, merged anyway: measured, see `transparentToo`). The bulbs
 *   twinkle and the lamps are lights: they stay.
 * - **The dodgems and the water fight**, as they stand in the park — floors,
 *   barriers, posts, the fake tree, the parked car, pools and hedges.
 * - **The hotel, library and reptile-house fronts**, each as one area (its
 *   anchor plot; the plot's `userData.anchor` is the plot's definition, not a
 *   handle, and a root's own `userData` never makes it live). They fade to
 *   glass when she is behind them (`buildingOccluder.ts`), which thins the
 *   materials the batches themselves draw with — gathered after this runs, so
 *   no merged original's material ever changes under its batch.
 * - **The ferris wheel's legs, axle and rails** — under the prop's own root,
 *   which the ride hides while it flies its own wheel, so its batches hide
 *   with it. The wheel turns, and stays.
 * - **The keychain cart and the face-paint stall** — rainbow-outline targets
 *   as a whole, so every source stays in the graph and the batches hang
 *   inside the target, skipped by the walks that measure it.
 * - **The entrance** — the arch, the bus shelter, the road, the welcome sign
 *   (but its bulbs). The arrival is live.
 * - **The slide's legs**, and **the Rail Race's finish rainbow**.
 * - **The park train** — its stations, bridges and track; and **each car in
 *   its own frame**, so a car's merged parts ride the track with it.
 * - **Each Sky Cruiser car in its own frame.**
 * - **Each race cart in its own frame** — hopper, frame, seats, lamps. The
 *   wheels spin, and stay.
 * - **Each rival rider a moving part at a time** — body, head, arms and legs,
 *   each in its own frame; the face, whose expression swaps its map, stays.
 * - **The rollercoaster's and the log flume's stations** — deck, stairs, legs
 *   and rails; nothing in them moves.
 * - **The Rail Race station, a fade group at a time** — each level, the
 *   bridge, the platform and the frame (`RAIL_RACE_STATION_FADE_GROUPS`),
 *   since each fades to glass apart (`buildingOccluder.ts`, gathered after
 *   this runs, like the building fronts).
 *
 * Not here: the slide is raycast by its own cameras; the fountain's statue
 * fades to glass when she stands behind it (`FoliageFade`), and one draw of it
 * would lose the parts seen through one another; the castle's front fades
 * its porch roof; the ball pit and the lamp posts hold too little to merge.
 */
export function batchParkStatics(world: World): BatchCount[] {
  // Everything a rainbow outline can be drawn round, as the zones name it: a
  // merged mesh inside one stays in the graph, so the outline and the pick box
  // are built from exactly what they always were.
  const measuredWhole = new Set<Object3D>();
  for (const zone of world.interactZones()) if (zone.highlight) measuredWhole.add(zone.highlight.object);
  const area = (root: Object3D, label: string, tileSize: number, extra: Partial<BatchAreaOptions> = {}): BatchCount =>
    batchStatic(root, { label, tileSize, unitDepth: 1, measuredWhole, shareEqualMaterials: true, foldColours: true, ...extra });
  const counts: BatchCount[] = [
    area(world.stalls.group, 'stalls', BATCH_TILE_M),
    // The stone walls are left whole: their boxes meet in shared planes (a
    // coplanar seam `check:coplanar` already ratchets), and a batch re-rounds
    // one side of it, so the depth tie flips across whole faces — measured,
    // 1,264 + 1,207 pixels on the Sky Cruiser at ?clock=2. Leaving them whole
    // costs 31 draws on the Rail Race (1,105 -> 1,136): 38 walls and copings
    // draw themselves.
    // Nor are the walls' colours folded: nothing to gain, the same seams.
    area(world.scenery.group, 'scenery', BATCH_TILE_M, {
      unitDepth: 2,
      shareEqualMaterials: false,
      foldColours: false,
      skip: new Set(world.scenery.group.children.filter((child) => child.name === 'stone-walls')),
    }),
    area(world.fairyLights.group, 'fairy-lights', BATCH_TILE_M, { shareEqualMaterials: false, transparentToo: true }),
    area(world.anchorPlots.getGroup('dodgems'), 'dodgems', BATCH_TILE_M, { transparentToo: true }),
    area(world.anchorPlots.getGroup('waterFight'), 'water-fight', BATCH_TILE_M),
    area(world.anchorPlots.getGroup('hotel'), 'hotel-outside', ONE_TILE),
    area(world.anchorPlots.getGroup('library'), 'library-outside', ONE_TILE),
    area(world.anchorPlots.getGroup('arcade'), 'arcade-outside', ONE_TILE),
    area(world.anchorPlots.getGroup('planetarium'), 'planetarium-outside', ONE_TILE),
    area(world.anchorPlots.getGroup('reptileHouse'), 'reptile-house-outside', ONE_TILE),
    area(world.keychainShop.group, 'keychain-cart', ONE_TILE),
    area(world.facePaintStall.group, 'face-paint', ONE_TILE),
    area(world.entrance.group, 'entrance', BATCH_TILE_M),
    ...(world.fireworks ? [area(world.fireworks.area.group, 'fireworks-picnic', ONE_TILE)] : []),
    // The track's beds and rails with it: the culler draws only the stretch of them in view.
    area(world.train.group, 'park-train', BATCH_TILE_M),
  ];
  const legs = world.anchorPlots.group.getObjectByName('ginormous-slide-supports');
  if (legs) counts.push(area(legs, 'slide-legs', ONE_TILE));
  // The finish's rainbow, its six bands and their legs; the rest of each ring is repainted, moved, or one mesh already.
  for (const ring of world.railRace.group.children) {
    if (!ring.children.some((part) => part.name.startsWith('railRace:finish-rainbow'))) continue;
    counts.push(area(ring, 'finish-rainbow', ONE_TILE, { skip: new Set(ring.children.filter((part) => !part.name.startsWith('railRace:finish-rainbow'))) }));
  }
  const ferris = world.anchorPlots.getGroup('ferrisWheel').getObjectByName('prop.ferrisWheel');
  if (ferris) counts.push(area(ferris, 'ferris-wheel-legs', ONE_TILE));
  // The rollercoaster's and the log flume's stations: deck, stairs, legs and
  // rails. Their trains and lifts hang elsewhere, and move.
  for (const ride of world.thrillRides) {
    const station = ride.group.getObjectByName(`${ride.name}:station`);
    if (station) counts.push(area(station, `${ride.name}-station`, ONE_TILE));
  }
  // The movers, each merged in its own frame: the batches hang in the car and
  // go wherever it goes. Found by the names the builders give them.
  for (const car of world.train.group.children) {
    if (!/^train-(locomotive|carriage-\d+)$/.test(car.name)) continue;
    counts.push(area(car, car.name, ONE_TILE));
    // Each wheel in its own frame, tyre and hub: it spins.
    for (const wheel of car.children) if (wheel.userData['spins'] === true) counts.push(area(wheel, 'train-wheel', ONE_TILE));
  }
  const cars: Object3D[] = [];
  world.coaster.group.traverse((node) => {
    if (node.name === 'cruiser-car') cars.push(node);
  });
  for (const car of cars) counts.push(area(car, 'sky-cruiser-car', ONE_TILE, { keepLevels: true }));
  for (const cart of world.railRace.group.children) {
    if (cart.name === 'railRace:cart') counts.push(area(cart, 'race-cart', ONE_TILE));
  }
  // **The rival kids in the carts, a moving part at a time** (#946): the body,
  // the head and each limb is posed every frame (`RailRace.animate`), so each
  // is an area of its own, merged in its own frame, and the parts that ride
  // together draw together. The face is left whole: its expression is a map
  // swapped on the skull's own material (`faces.ts`'s `showMap`), which a
  // batch drawing a copy would not follow. Left whole, the rivals idling
  // past the spawn on seed 5 took the park to 470 draws at its worst moment
  // (`check:render-budget`, 3 s into its span); merged, 418.
  for (const kid of world.railRace.rivalKids) {
    const limbs = kid.limbs ? [kid.limbs.leftArm, kid.limbs.rightArm, kid.limbs.leftLeg, kid.limbs.rightLeg] : [];
    const mapped = new Set<Object3D>();
    kid.head.traverse((node) => {
      const material = (node as { material?: { map?: unknown } }).material;
      if (material && !Array.isArray(material) && material.map) mapped.add(node);
    });
    counts.push(area(kid.body, 'race-rider-body', ONE_TILE, { skip: new Set([kid.head, ...limbs]) }));
    counts.push(area(kid.head, 'race-rider-head', ONE_TILE, { skip: mapped }));
    for (const limb of limbs) counts.push(area(limb, 'race-rider-limb', ONE_TILE));
  }
  // The Rail Race station, a fade group at a time: each part fades out of the
  // camera's way apart from the others (`RailRace.stationFadeParts`), so each
  // is merged in its own frame and never with another — the same as a
  // building's front, one area each. Left whole, its flights, landings,
  // railings and their outlines drew 30 calls a frame at the spawn on seed 5
  // (#946), and cast 18 more into the sun's shadow.
  for (const name of RAIL_RACE_STATION_FADE_GROUPS.keys()) {
    const part = world.railRace.station.getObjectByName(name);
    if (part) counts.push(area(part, name, ONE_TILE));
  }
  return counts;
}
