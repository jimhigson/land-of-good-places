import { BufferAttribute, Color, Matrix4, Vector3, type BufferGeometry, type MeshToonMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { modelBytes } from '../../core/modelFile';
import { provideFoods, type Food, type FoodId } from '../../entities/food';
import { ICE_SCOOPS } from '../../world/building/shops/catalogue';
import foodsUrl from '../assets/foods.glb?url';
import { PALETTE } from '../style/bridge';
import { ART } from '../style/artPalette';
import { readGlbParts } from '../style/glb';
import { markShared, toonMaterial } from '../style/materials';
import * as plan from './foodPlan';
import { FLOSS_COLOURS } from './shopItems';

/**
 * **Everything she eats, bite by bite**: `foods.glb`, sculpted by
 * `scripts/sculpt-foods.mts`, painted in the flavour that was bought.
 *
 * A food is a few whole shapes, one for each bite, and eating is showing the
 * next one: nothing is ever scaled. Each is one mesh with its colours in its
 * corners, so a food is one draw, in the paint every good on a stall wears.
 *
 * Fetched with the rooms there is something to eat in, never at boot.
 */

const parts = readGlbParts(modelBytes(foodsUrl));

type Paint = (corner: Vector3) => Color;
interface Piece {
  readonly part: string;
  readonly paint: Paint;
  readonly at?: plan.Vec3;
}

const plain = (colour: number): Paint => {
  const one = new Color(colour);
  return () => one;
};
const paler = (colour: number): Color => new Color(colour).lerp(new Color(0xffffff), 0.4);

/** How far `corner` is off the skin of `ball`, against its size. */
const off = (corner: Vector3, [x, y, z, r]: plan.Ball, tall = 1): number =>
  Math.abs(Math.hypot(corner.x - x, (corner.y - y) / tall, corner.z - z) / r - 1);

/** `skin` wherever a bite has not been, `inside` on what the bites left. */
const bitten = (skin: Paint, inside: Color, cuts: readonly plan.Ball[]): Paint => {
  return (corner) => (cuts.some((ball) => off(corner, ball) < 0.1) ? inside : skin(corner));
};
const ballsOf = (bites: readonly plan.Mouthful[], taken: number): readonly plan.Ball[] => bites.slice(0, taken).flatMap(plan.biteBalls);

const corner = new Vector3();
const middle = new Vector3();

/** One stage: its pieces joined, each triangle in its own colour. */
function joined(pieces: readonly Piece[]): BufferGeometry {
  const all = pieces.map(({ part: name, paint, at }) => {
    const part = parts.get(name);
    if (!part) throw new Error(`foods.glb has no '${name}': run pnpm run sculpt:foods`);
    const geometry = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    for (const key of Object.keys(geometry.attributes)) if (key !== 'position' && key !== 'normal') geometry.deleteAttribute(key);
    // One shape is written once, and stood where it goes by its node.
    geometry.applyMatrix4(new Matrix4().compose(part.position, part.quaternion, part.scale));
    const position = geometry.getAttribute('position');
    const colours = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i += 3) {
      middle.set(0, 0, 0);
      for (let k = 0; k < 3; k += 1) middle.add(corner.fromBufferAttribute(position, i + k));
      const colour = paint(middle.divideScalar(3));
      for (let k = 0; k < 3; k += 1) colour.toArray(colours, (i + k) * 3);
    }
    geometry.setAttribute('color', new BufferAttribute(colours, 3));
    if (at) geometry.translate(...at);
    return geometry;
  });
  const whole = mergeGeometries(all);
  if (!whole) throw new Error(`foods: ${pieces.map((piece) => piece.part).join(', ')} do not join`);
  whole.computeBoundingSphere();
  return markShared(whole);
}

const bite = ({ at, from }: plan.Bite): plan.Bite => ({ at, from });

function candyFloss(colours: readonly number[]): Food {
  const lump = colours.map((colour) => new Color(colour));
  const skin: Paint = (at) => {
    let nearest = 0;
    plan.FLOSS_LUMPS.forEach((ball, i) => {
      if (off(at, ball) < off(at, plan.FLOSS_LUMPS[nearest]!)) nearest = i;
    });
    return lump[nearest % lump.length]!;
  };
  const stick: Piece = { part: 'floss_stick', paint: plain(ART.creamDark) };
  const cloud = (taken: number): Piece => ({ part: `floss_${taken}`, paint: bitten(skin, paler(colours[0]!), ballsOf(plan.FLOSS_BITES, taken)) });
  return {
    stages: [0, 1, 2, 3].map((taken) => joined([stick, cloud(taken)])).concat(joined([stick])),
    bites: [...plan.FLOSS_BITES, plan.FLOSS_LAST].map(bite),
    size: 0.9,
    lift: -0.05,
    left: true,
  };
}

function iceCream(scoops: readonly number[]): Food {
  const { SCOOP } = plan;
  const at = (i: number): plan.Vec3 => [i % 2 === 0 ? SCOOP.lean : -SCOOP.lean, SCOOP.first + i * SCOOP.apart, 0];
  const cone: Piece = { part: 'cone_0', paint: plain(ART.creamDark) };
  const top = scoops.length - 1;
  const scoop = (i: number): Piece => ({ part: 'scoop_0', paint: plain(scoops[i]!), at: at(i) });
  const cherry: Piece = { part: 'cherry', paint: plain(PALETTE.flowerRed), at: [0, SCOOP.first + scoops.length * SCOOP.apart - plan.CHERRY.down, 0] };
  const pale = paler(scoops[0]!);
  const coneCuts = ballsOf(plan.CONE_BITES, 1);
  const rest = (taken: number): Piece => ({ part: `rest_${taken}`, paint: bitten(plain(scoops[0]!), pale, [plan.SCOOP_LAST, ...(taken ? coneCuts : [])]) });
  const whole = scoops.map(scoop);
  // Several scoops go one at a time, from the top; one on its own, in two bites.
  const eaten = top > 0
    ? scoops.map((_, n) => joined([cone, ...whole.slice(0, scoops.length - n), ...(n === 0 ? [cherry] : [])]))
    : [joined([cone, whole[0]!, cherry]), joined([cone, { part: 'scoop_1', paint: bitten(plain(scoops[0]!), pale, ballsOf(plan.SCOOP_BITES, 1)), at: at(0) }])];
  const from: plan.Vec3 = [0, 0.55, 0.83];
  const onScoop = (i: number): plan.Bite => {
    const [x, y, z] = at(i);
    return { at: [x + from[0] * SCOOP.r, y + from[1] * SCOOP.r, z + from[2] * SCOOP.r], from };
  };
  return {
    stages: [...eaten, joined([cone, rest(0)]), joined([{ part: 'cone_1', paint: bitten(plain(ART.creamDark), paler(ART.creamDark), coneCuts) }, rest(1)]), null],
    bites: [
      ...(top > 0 ? scoops.map((_, n) => onScoop(top - n)) : [onScoop(0), { at: [SCOOP.lean, 0.2, -0.09], from: [0, 0.3, -0.95] } as const]),
      ...plan.CONE_BITES.map(bite),
      { at: [0, 0.17, -0.078], from: [0, 0.3, -0.95] },
    ],
    size: top > 0 ? 0.8 : 0.9,
    lift: 0.06,
    left: false,
  };
}

const MAKE: Readonly<Partial<Record<FoodId, () => Food>>> = {
  'floss.pink': () => candyFloss(FLOSS_COLOURS.pink),
  'floss.blue': () => candyFloss(FLOSS_COLOURS.blue),
  'floss.rainbow': () => candyFloss(FLOSS_COLOURS.rainbow),
  'ice.bubblegum': () => iceCream(ICE_SCOOPS.bubblegum),
  'ice.custard': () => iceCream(ICE_SCOOPS.custard),
  'ice.minty': () => iceCream(ICE_SCOOPS.minty),
  'ice.rainbowTriple': () => iceCream(ICE_SCOOPS.rainbow),
};

const made = new Map<FoodId, Food>();
let paint: MeshToonMaterial | null = null;

provideFoods({
  food(id) {
    let food = made.get(id);
    if (!food) {
      const make = MAKE[id];
      if (!make) throw new Error(`foods: nobody has said how '${id}' is eaten`);
      food = make();
      made.set(id, food);
    }
    return food;
  },
  get paint() {
    return (paint ??= markShared(toonMaterial(0xffffff, { vertexColors: true })));
  },
});
