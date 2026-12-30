import '../../scripts/headless-canvas.mjs';
import { BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, Quaternion, Raycaster, Vector3 } from 'three';
import { expect, it } from 'vitest';
import '../../src/art/models/foods.ts';
import '../../src/art/models/chipStall.ts';
import { CHIP, CHIP_HALF } from '../../src/art/models/chipsPlan.ts';
import { squeezesFrom, type Squeezes } from '../../src/art/models/saucePlan.ts';
import { HAIR_STYLES } from '../../src/art/models/hair.ts';
import { HAT_KINDS } from '../../src/art/models/hats.ts';
import { anyHat, hotelKit } from '../../scripts/lib/lateModels.mts';
import { KID_HAND_RADIUS, kidMouthCentre, type KidOptions } from '../../src/art/models/kid.ts';
import { CharacterModel } from '../../src/entities/CharacterModel.ts';
import { Eating } from '../../src/entities/Eating.ts';
import { FOOD_IDS as ALL_FOOD_IDS, foods, makerOf, type FoodId } from '../../src/entities/food.ts';
import { layBreakfast } from '../../src/world/hotel/breakfast.ts';

/**
 * Jim, 27 Dec 2026: *"she could turn her head towards her hand when eating"*
 * and *"the food just shrinks currently, which looks a bit weird"*. Measured
 * on a meal as it is played: every food, from the first bite to the last.
 */
const FRAME = 1 / 60;
/** Bitten where it is held. What comes out of a carton is at the end of this file. */
const FOOD_IDS = ALL_FOOD_IDS.filter((id) => !id.startsWith('chips.'));

interface Moment {
  readonly mesh: Mesh;
  readonly kid: CharacterModel;
  readonly eating: Eating;
  readonly time: number;
  /** A bite was taken in this frame. */
  readonly bite: number | null;
  /** The shape it was taken from. */
  readonly before: BufferGeometry;
}

/** Plays a whole meal, on a child this much bigger than the model. */
function eat(id: FoodId, look: (moment: Moment) => void, { size = 1, sat = false, options = {} as KidOptions, hat = null as (typeof HAT_KINDS)[number] | null, squeezes = [] as Squeezes } = {}): void {
  const kid = new CharacterModel({ skin: 0xf2c9a5, hair: 0x7a4a2a, outfit: 0xe58fb0, outfitArms: 0xe58fb0, shoe: 0x7a5cc0 }, { seasonalHat: false, ...options });
  kid.root.scale.setScalar(size);
  if (hat) kid.hatAnchor.add(anyHat(hat).root);
  const eating = new Eating(() => kid, { quiet: true });
  let bite: number | null = null;
  eating.start(id, (bitten) => (bite = bitten), squeezes);
  const mesh = kid.holdAnchor.children.find((child) => child.name === `eating:${id}`) as Mesh;
  expect(mesh, `${id} is in her hand`).toBeDefined();
  for (let time = FRAME; eating.active; time += FRAME) {
    for (const part of [kid.head, kid.leftArm, kid.rightArm]) part.rotation.set(0, 0, 0);
    bite = null;
    const before = mesh.geometry as BufferGeometry;
    eating.update(FRAME, true);
    if (!eating.active) break;
    eating.pose(sat);
    kid.root.updateMatrixWorld(true);
    look({ mesh, kid, eating, time, bite, before });
    expect(time, 'a meal ends').toBeLessThan(30);
  }
}

const cornersOf = (geometry: BufferGeometry): Vector3[] => {
  const position = geometry.getAttribute('position');
  return Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i));
};

it.each(FOOD_IDS)('%s is bitten smaller, and never shrunk', (id) => {
  const food = foods()!.food(id);
  const shapes = new Set<BufferGeometry>();
  const sizes = new Set<string>();
  const size = new Vector3();
  const at = new Vector3();
  const turn = new Quaternion();
  eat(id, ({ mesh }) => {
    if (!mesh.visible) return;
    shapes.add(mesh.geometry as BufferGeometry);
    mesh.matrixWorld.decompose(at, turn, size);
    sizes.add(size.toArray().map((v) => v.toFixed(3)).join());
  });
  expect(sizes.size, `sizes it was drawn at: ${[...sizes].join(' | ')}`).toBe(1);
  expect(shapes.size, 'shapes it goes through').toBeGreaterThanOrEqual(food.emptied ? 2 : 3);
  expect(food.stages.length, 'one before each bite, and one after').toBe(food.bites.length + 1);
});

it.each(FOOD_IDS.filter((id) => id.startsWith('floss.')))('%s: the stick is there, the same, to the end', (id) => {
  const { stages } = foods()!.food(id);
  const key = ({ x, y, z }: Vector3): string => [x, y, z].map((v) => v.toFixed(4)).join();
  const stick = cornersOf(stages.at(-1)!).map(key);
  expect(stick.length).toBeGreaterThan(30);
  for (const stage of stages) {
    const all = new Set(cornersOf(stage!).map(key));
    expect(stick.filter((corner) => !all.has(corner)), 'corners of the stick that are not in this step').toEqual([]);
  }
  let last = '';
  eat(id, ({ mesh, eating }) => {
    if (mesh.visible) last = `${mesh.geometry === stages.at(-1)} ${eating.face}`;
  });
  expect(last, 'only the stick is left, and she is happy').toBe('true happy');
});

it('the triple ice cream goes a scoop at a time, from the top', () => {
  const { stages, bites } = foods()!.food('ice.rainbowTriple');
  const tops = stages.slice(0, 4).map((stage) => Math.max(...cornersOf(stage!).map((corner) => corner.y)));
  for (let i = 1; i < 4; i += 1) expect(tops[i - 1]! - tops[i]!, `lower after bite ${i}`).toBeGreaterThan(i < 3 ? 0.08 : 0.03);
  expect(stages.at(-1), 'and the cone after it').toBeNull();
  expect(bites.length).toBe(5);
});

/** Metres out through her skin a place is; less than nothing: inside her head. */
function outOfHead(kid: Moment['kid'], place: Vector3): number {
  const skull = kid.root.getObjectByName('skull') as Mesh;
  const middle = skull.getWorldPosition(new Vector3());
  const out = place.clone().sub(middle);
  const far = out.length();
  const ray = new Raycaster();
  // From the inside, her skin is its own back.
  (skull.material as MeshBasicMaterial).side = DoubleSide;
  ray.set(middle, out.normalize());
  const skin = ray.intersectObject(skull, false).at(-1);
  if (!skin) throw new Error('nothing of her head that way');
  return far - skin.distance;
}

/** The smallest child in the park and the tallest (`NpcManager`'s crowd). */
describeSizes([0.86, 1.04]);
function describeSizes(sizes: readonly number[]): void {
  it.each(FOOD_IDS.flatMap((id) => sizes.map((size) => [id, size] as const)))('%s, on a child of size %s: each bite is where her mouth is, and none of it is in her face', (id, size) => {
    const food = foods()!.food(id);
    const lips = kidMouthCentre();
    let bites = 0;
    let deepest = Infinity;
    eat(
      id,
      ({ mesh, kid, bite, before, time }) => {
        if (bite !== null) {
          bites += 1;
          const mouth = kid.head.localToWorld(lips.clone());
          const taken = mesh.localToWorld(new Vector3(...food.bites[bite - 1]!.at));
          expect(mouth.distanceTo(taken), `bite ${bite}: from her mouth to where it is bitten, metres`).toBeLessThan(0.02);
          // What she bites is up against her lips, not somewhere near.
          const nearest = Math.min(...cornersOf(before).map((corner) => mesh.localToWorld(corner).distanceTo(mouth)));
          expect(nearest, `bite ${bite}: from her mouth to the food, metres`).toBeLessThan(0.075 * size);
        }
        // Every few frames, and every one near a bite.
        if (Math.round(time / FRAME) % 9 !== 0 && bite === null) return;
        const fist = kid.rightArm.localToWorld(new Vector3(0, -0.32, 0));
        expect(outOfHead(kid, fist), 'her fist and her chin').toBeGreaterThan(KID_HAND_RADIUS * size * 0.7);
        if (!mesh.visible) return;
        const all = cornersOf(mesh.geometry as BufferGeometry);
        for (let i = 0; i < all.length; i += 11) deepest = Math.min(deepest, outOfHead(kid, mesh.localToWorld(all[i]!)));
      },
      { size, sat: id.startsWith('feast.') || id.startsWith('breakfast.') },
    );
    expect(bites).toBe(food.bites.length);
    expect(deepest, 'the furthest any of it is in through her skin').toBeGreaterThan(-0.03 * size);
  });
}

/** Whether any edge of the food goes through something she has on her head. */
function throughHair(mesh: Mesh, kid: Moment['kid']): string | null {
  const worn: Mesh[] = [];
  kid.head.traverse((part) => {
    if (part instanceof Mesh && part.visible && part.name !== 'skull') worn.push(part);
  });
  const all = cornersOf(mesh.geometry as BufferGeometry).map((corner) => mesh.localToWorld(corner));
  const ray = new Raycaster();
  const along = new Vector3();
  for (let i = 0; i < all.length; i += 6) {
    along.subVectors(all[i + 1]!, all[i]!);
    ray.far = along.length();
    ray.set(all[i]!, along.normalize());
    const [hit] = ray.intersectObjects(worn, false);
    if (hit) return hit.object.name || hit.object.parent?.name || 'something';
  }
  return null;
}

const LOOKS = [
  ...HAIR_STYLES.map((hairStyle) => [`hair ${hairStyle}`, { hairStyle } as KidOptions, null] as const),
  ...HAT_KINDS.map((hat) => [`hat ${hat}`, {} as KidOptions, hat] as const),
  ['a wheelchair', { wheelchair: true } as KidOptions, null] as const,
];
it.each(LOOKS)('with %s, no treat goes through it', (_, options, hat) => {
  for (const id of ['floss.pink', 'ice.rainbowTriple', 'candy.jellySnakes'] as const) {
    eat(
      id,
      ({ mesh, kid, bite, time }) => {
        if (!mesh.visible || (bite === null && Math.round(time / FRAME) % 15 !== 0)) return;
        expect(throughHair(mesh, kid), `${id} at ${time.toFixed(2)} s`).toBeNull();
      },
      { options, hat },
    );
  }
});

it('a bowl empties, a spoonful at a time', () => {
  for (const kind of ['cheerios', 'shreddies', 'yoghurt'] as const) {
    const bowl = layBreakfast(hotelKit(), kind);
    const inIt = (): number => {
      let top = 0;
      bowl.root.traverse((part) => {
        if (!(part instanceof Mesh) || !part.visible || part.name.endsWith('-bowl')) return;
        const geometry = part.geometry as BufferGeometry;
        const { start, count } = geometry.drawRange;
        const index = geometry.index;
        for (let i = start; i < Math.min(start + count, index?.count ?? geometry.getAttribute('position').count); i += 1) top = Math.max(top, geometry.getAttribute('position').getY(index?.getX(i) ?? i));
      });
      return top;
    };
    const levels = [0, 1, 2, 3, 4].map((spoonfuls) => {
      bowl.eaten(spoonfuls);
      return inIt();
    });
    for (let i = 1; i < levels.length; i += 1) expect(levels[i], `${kind} after ${i}: ${levels.map((v) => v.toFixed(3)).join(', ')}`).toBeLessThan(levels[i - 1]!);
    expect(levels[4]).toBe(0);
    bowl.eaten(0);
    expect(inIt()).toBe(levels[0]);
  }
});


const meal = (eating: Eating): { readonly up: number } => (eating as unknown as { meal: { up: number } }).meal;
const CARTONS = ALL_FOOD_IDS.filter((id) => id.startsWith('chips.'));

it.each(CARTONS.flatMap((id) => [0.86, 1.04].flatMap((size) => ['', 'kmsksmkkss'].map((sauce) => [id, size, sauce] as const))))('%s, on a child of size %s, sauce "%s": a chip at a time from the carton to her mouth, never shrunk, until it is empty', (id, size, sauce) => {
  const { picks, stages } = makerOf(id)!.food(id, squeezesFrom(sauce));
  expect(picks, 'it is eaten out of a carton').toBeDefined();
  // Fewer in it each time.
  const corners = stages.map((stage) => stage?.getAttribute('position').count ?? 0);
  expect(stages.length).toBe(picks!.places.length + 1);
  for (let i = 1; i < corners.length; i += 1) expect(corners[i], `corners of the carton after ${i} chips: ${corners.join(', ')}`).toBeLessThan(corners[i - 1]!);
  const rim = Math.max(...cornersOf(stages.at(-1)!).map((corner) => corner.y));
  expect(rim, 'nothing stands out of the empty carton').toBeLessThan(0.24);

  const lips = kidMouthCentre();
  const sizes = new Set<string>();
  const seen: number[] = [];
  let bites = 0;
  const deepest = { chip: Infinity, carton: Infinity };
  // Each place once: a corner is shared by many triangles.
  const known = new Map<BufferGeometry, Vector3[]>();
  const placesOf = (shape: BufferGeometry): Vector3[] => {
    let places = known.get(shape);
    if (!places) known.set(shape, (places = [...new Map(cornersOf(shape).map((corner) => [corner.toArray().map((v) => v.toFixed(3)).join(), corner])).values()]));
    return places;
  };
  const [scale, at, turn, end] = [new Vector3(), new Vector3(), new Quaternion(), new Vector3()];
  eat(
    id,
    ({ mesh, kid, bite, time, eating }) => {
      const picked = kid.leftArm.children.find((child) => child.name === `picked:${id}`) as Mesh;
      for (const one of [mesh, picked]) {
        one.matrixWorld.decompose(at, turn, scale);
        sizes.add(scale.toArray().map((v) => v.toFixed(3)).join());
      }
      if (mesh.visible) {
        const left = corners.indexOf(mesh.geometry.getAttribute('position').count);
        if (seen.at(-1) !== left) seen.push(left);
      }
      if (bite !== null) {
        bites += 1;
        const mouth = kid.head.localToWorld(lips.clone());
        // The first is off the end of a whole one, the second off what that left.
        picked.localToWorld(end.set(0, bite % 2 === 1 ? CHIP.long : CHIP_HALF, 0));
        expect(mouth.distanceTo(end), `bite ${bite}: from her mouth to the end of the chip, metres`).toBeLessThan(0.05 * size);
      }
      if (Math.round(time / FRAME) % 4 !== 0) return;
      for (const [which, arm] of [['left', kid.leftArm], ['right', kid.rightArm]] as const) expect(outOfHead(kid, arm.localToWorld(new Vector3(0, -0.32, 0))), `her ${which} fist and her chin at ${time.toFixed(2)} s: under it, to the far side of the carton, and never in it`).toBeGreaterThan(KID_HAND_RADIUS * size * 0.3);
      if (picked.visible) {
        const mouth = kid.head.localToWorld(lips.clone());
        for (const corner of placesOf(picked.geometry as BufferGeometry)) {
          const place = picked.localToWorld(corner.clone());
          // The sauce round the end she bites goes in at her mouth: there, and nowhere else.
          if (place.distanceTo(mouth) < 0.16 * size && meal(eating).up > 0.7) continue;
          deepest.chip = Math.min(deepest.chip, outOfHead(kid, place));
        }
      }
      if (mesh.visible) for (const corner of placesOf(mesh.geometry as BufferGeometry)) deepest.carton = Math.min(deepest.carton, outOfHead(kid, mesh.localToWorld(corner.clone())));
    },
    { size, squeezes: squeezesFrom(sauce) },
  );
  expect(sizes.size, `sizes they were drawn at: ${[...sizes].join(' | ')}`).toBe(1);
  expect(seen, 'chips gone from the carton, as it goes').toEqual(stages.map((_, i) => i));
  expect(bites).toBe(2 * picks!.places.length);
  expect(Math.min(deepest.chip, deepest.carton), `the furthest any of it is in through her skin: ${JSON.stringify(deepest)}`).toBeGreaterThan(-0.06 * size);
});
