import { BufferAttribute, Color, Matrix4, Vector3, type BufferGeometry, type MeshToonMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { modelBytes } from '../../core/modelFile';
import { provideFoods, type Food, type FoodId } from '../../entities/food';
import { ICE_SCOOPS, shopItem } from '../../world/building/shops/catalogue';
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

/** A round skin, taller than it is wide or not: what its corners are shaded by, so few triangles still look round. */
interface Skin {
  readonly ball: plan.Ball;
  readonly tall?: number;
  readonly deep?: number;
  readonly colour: number;
}
interface Piece {
  readonly part: string;
  /** What it is where none of its {@link skins} are. */
  readonly colour: number;
  readonly skins?: readonly Skin[];
  /** What bites have taken out of it so far, and the colour in there. */
  readonly cuts?: readonly plan.Ball[];
  readonly inside?: number;
  /** The whole piece moved by this much; its skins and cuts are where it was sculpted. */
  readonly at?: plan.Vec3;
}

const paler = (colour: number): number => new Color(colour).lerp(new Color(0xffffff), 0.45).getHex();
const ballsOf = (bites: readonly plan.Mouthful[], taken: number): readonly plan.Ball[] => bites.slice(0, taken).flatMap(plan.biteBalls);

const corners = [new Vector3(), new Vector3(), new Vector3()] as const;
const face = new Vector3();
const middle = new Vector3();
const out = new Vector3();
const edge = new Vector3();
const colour = new Color();

/** From `ball` to `corner`, stretched back to a ball. */
function fromBall(corner: Vector3, [x, y, z]: plan.Ball, tall: number, deep: number): Vector3 {
  return out.set(corner.x - x, (corner.y - y) / tall, (corner.z - z) / deep);
}

/** The round surface a triangle is on: `inward` for what a bite left. */
function surfaceOf(skins: readonly Skin[], inward: boolean): Skin | null {
  let best: Skin | null = null;
  let least = 0.16;
  for (const skin of skins) {
    const { ball, tall = 1, deep = 1 } = skin;
    fromBall(middle, ball, tall, deep);
    if (out.dot(face) > 0 === inward) continue;
    const off = corners.reduce((worst, corner) => Math.max(worst, Math.abs(fromBall(corner, ball, tall, deep).length() / ball[3] - 1)), 0);
    if (off < least) {
      least = off;
      best = skin;
    }
  }
  return best;
}

/** One stage: its pieces joined, each triangle in its own colour and shaded as the round thing it is a facet of. */
function joined(pieces: readonly Piece[]): BufferGeometry {
  const all = pieces.map((piece) => {
    const part = parts.get(piece.part);
    if (!part) throw new Error(`foods.glb has no '${piece.part}': run pnpm run sculpt:foods`);
    const geometry = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    for (const key of Object.keys(geometry.attributes)) if (key !== 'position' && key !== 'normal') geometry.deleteAttribute(key);
    // One shape is written once, and stood where it goes by its node.
    geometry.applyMatrix4(new Matrix4().compose(part.position, part.quaternion, part.scale));
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const colours = new Float32Array(position.count * 3);
    const cuts = (piece.cuts ?? []).map((ball): Skin => ({ ball, colour: piece.inside ?? piece.colour }));
    for (let i = 0; i < position.count; i += 3) {
      corners.forEach((corner, k) => corner.fromBufferAttribute(position, i + k));
      const [a, b, c] = corners;
      middle.copy(a).add(b).add(c).divideScalar(3);
      face.subVectors(b, a).cross(edge.subVectors(c, a)).normalize();
      const bite = surfaceOf(cuts, true);
      const skin = bite ?? surfaceOf(piece.skins ?? [], false);
      colour.set(skin?.colour ?? piece.colour);
      corners.forEach((corner, k) => {
        colour.toArray(colours, (i + k) * 3);
        if (!skin) return;
        const { ball, tall = 1, deep = 1 } = skin;
        fromBall(corner, ball, tall * tall, deep * deep).multiplyScalar(bite ? -1 : 1).normalize();
        normal.setXYZ(i + k, out.x, out.y, out.z);
      });
    }
    geometry.setAttribute('color', new BufferAttribute(colours, 3));
    if (piece.at) geometry.translate(...piece.at);
    return geometry;
  });
  const whole = mergeGeometries(all);
  if (!whole) throw new Error(`foods: ${pieces.map((piece) => piece.part).join(', ')} do not join`);
  whole.computeBoundingSphere();
  return markShared(whole);
}

const bite = ({ at, from }: plan.Bite): plan.Bite => ({ at, from });

function candyFloss(colours: readonly number[]): Shape {
  const skins = plan.FLOSS_LUMPS.map((ball, i): Skin => ({ ball, colour: colours[i % colours.length]! }));
  const stick: Piece = { part: 'floss_stick', colour: ART.creamDark };
  const cloud = (taken: number): Piece => ({ part: `floss_${taken}`, colour: colours[0]!, skins, cuts: ballsOf(plan.FLOSS_BITES, taken), inside: paler(colours[0]!) });
  return {
    stages: [0, 1, 2, 3].map((taken) => joined([stick, cloud(taken)])).concat(joined([stick])),
    bites: [...plan.FLOSS_BITES, plan.FLOSS_LAST].map(bite),
    lift: -0.05,
    left: true,
  };
}

function iceCream(scoops: readonly number[]): Shape {
  const { SCOOP } = plan;
  const at = (i: number): plan.Vec3 => [i % 2 === 0 ? SCOOP.lean : -SCOOP.lean, SCOOP.first + i * SCOOP.apart, 0];
  const cone: Piece = { part: 'cone_0', colour: ART.creamDark };
  const top = scoops.length - 1;
  const first = scoops[0]!;
  const round = (colour: number): readonly Skin[] => [{ ball: [0, 0, 0, SCOOP.r], tall: 0.92, colour }];
  const whole = scoops.map((colour, i): Piece => ({ part: 'scoop_0', colour, skins: round(colour), at: at(i) }));
  const cherry: Piece = { part: 'cherry', colour: PALETTE.flowerRed, at: [0, SCOOP.first + scoops.length * SCOOP.apart - plan.CHERRY.down, 0] };
  const coneCuts = ballsOf(plan.CONE_BITES, 1);
  const rest = (taken: number): Piece => ({
    part: `rest_${taken}`,
    colour: first,
    skins: [{ ball: [0, SCOOP.first, 0, SCOOP.r], tall: 0.92, colour: first }],
    cuts: [plan.SCOOP_LAST, ...(taken ? coneCuts : [])],
    inside: paler(first),
  });
  // Several scoops go one at a time, from the top; one on its own, in two bites.
  const eaten = top > 0
    ? scoops.map((_, n) => joined([cone, ...whole.slice(0, scoops.length - n), ...(n === 0 ? [cherry] : [])]))
    : [joined([cone, whole[0]!, cherry]), joined([cone, { part: 'scoop_1', colour: first, skins: round(first), cuts: ballsOf(plan.SCOOP_BITES, 1), inside: paler(first), at: at(0) }])];
  const from: plan.Vec3 = [0, 0.55, 0.83];
  const onScoop = (i: number): plan.Bite => {
    const [x, y, z] = at(i);
    return { at: [x + from[0] * SCOOP.r, y + from[1] * SCOOP.r, z + from[2] * SCOOP.r], from };
  };
  return {
    stages: [...eaten, joined([cone, rest(0)]), joined([{ part: 'cone_1', colour: ART.creamDark, cuts: coneCuts, inside: paler(ART.creamDark) }, rest(1)]), null],
    bites: [
      ...(top > 0 ? scoops.map((_, n) => onScoop(top - n)) : [onScoop(0), { at: [SCOOP.lean, 0.24, -SCOOP.r], from: [0, 0.35, -0.94] } as const]),
      ...plan.CONE_BITES.map(bite),
      { at: [0, 0.2, -0.085], from: [0, 0.35, -0.94] },
    ],
    lift: 0.09,
    left: false,
  };
}

/** A food before anybody has said how big it is held. */
type Shape = Omit<Food, 'size'>;

const MAKE: Readonly<Partial<Record<FoodId, () => Shape>>> = {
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
      // What a shop sells is held at the size the shop hands it over.
      food = { ...make(), size: shopItem(id)?.heldScale ?? 1 };
      made.set(id, food);
    }
    return food;
  },
  get paint() {
    return (paint ??= markShared(toonMaterial(0xffffff, { vertexColors: true })));
  },
});
