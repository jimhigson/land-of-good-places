/**
 * **An umbrella is one piece, held in the hand.** Measured off what is drawn:
 * the real `WeatherShow` putting umbrellas in the hands of the real player and
 * the real crowd, posed by their own `animate`. For every hair style and hat,
 * a small and a tall child, on foot and in a wheelchair, standing, walking,
 * running, dashing and hopping:
 *
 * - the stick's top is at the middle of the cloth, and the two share an axis;
 * - the stick goes through the middle of her fist;
 * - no triangle of her head, hair or hat touches the stick or comes up through the cloth;
 * - the cloth is over the whole of her head.
 *
 * Near and far children are the same bodies drawn by the same matrices, so
 * they are not measured apart.
 *
 * `--mutate=off-middle` hangs the cloth 0.3 m to the side, `--mutate=short-arm`
 * leaves the hand where her arm would end: each must go red. `--christmas`
 * puts the crowd in its Santa hats.
 *
 * Run: `pnpm run check:umbrella`
 */
import './headless-canvas.mjs';
import { InstancedMesh, Matrix4, Mesh, Vector2, Vector3, type BufferGeometry, type Object3D } from 'three';

const mutation = process.argv.find((a) => a.startsWith('--mutate='))?.slice('--mutate='.length) ?? '';
// Before anything that asks what season it is.
if (process.argv.includes('--christmas')) Object.assign(globalThis, { location: { search: '?season=christmas', pathname: '/', hash: '', href: 'http://localhost/' } });

const { quietly } = await import('./park-harness.mts');
const { Physics } = await import('../src/physics/Physics.ts');
const { IsoCamera } = await import('../src/core/IsoCamera.ts');
const { Player } = await import('../src/entities/Player.ts');
const { NpcCharacter } = await import('../src/entities/npc/NpcCharacter.ts');
const { KidCrowd } = await import('../src/entities/npc/kidCrowd.ts');
const { characterModelAvatar, forEachDrawnPart } = await import('../src/entities/npc/npcAvatar.ts');
const { CharacterModel } = await import('../src/entities/CharacterModel.ts');
const { HAIR_STYLES, CROWD_HAIR_STYLES } = await import('../src/art/models/hair.ts');
const { HAT_KINDS } = await import('../src/art/models/hats.ts');
const { anyHat } = await import('./lib/lateModels.mts');
const { SKULL_RADIUS, KID_HAND_RADIUS } = await import('../src/art/models/kid.ts');
const { WornHat } = await import('../src/entities/WornHat.ts');
const { WeatherShow } = await import('../src/world/weather/show.ts');
const { SHOP_ITEMS } = await import('../src/world/building/shops/catalogue.ts');
const { gameStore } = await import('../src/state/store.ts');
type Avatar = import('../src/entities/npc/npcAvatar.ts').NpcAvatar;

const STICK = 0.026;
const failures = new Map<string, string>();
const worst = { join: 0, tilt: 0, grip: 0, air: Infinity, airOf: '', under: Infinity, underOf: '', cover: Infinity, coverOf: '' };
let measured = 0;

/** What one pose of one holder is judged on. */
interface Subject {
  readonly name: string;
  readonly body: Object3D;
  readonly fist: Object3D;
  /** Every part of her head, as drawn. */
  readonly head: (visit: (node: Object3D, geometry: BufferGeometry) => void) => void;
}

const inUmbrella = new Matrix4();
const m = new Matrix4();
const a = new Vector3();
const b = new Vector3();
const c = new Vector3();

function matrixOf(mesh: InstancedMesh, slot: number): Matrix4 {
  const at = new Matrix4();
  mesh.getMatrixAt(slot, at);
  return at;
}

/** The middle of a geometry's highest ring of points. */
function topOf(geometry: BufferGeometry): Vector3 {
  const at = geometry.getAttribute('position');
  let high = -Infinity;
  for (let i = 0; i < at.count; i += 1) high = Math.max(high, at.getY(i));
  const sum = new Vector3();
  let n = 0;
  for (let i = 0; i < at.count; i += 1) {
    if (at.getY(i) < high - 1e-4) continue;
    sum.add(a.fromBufferAttribute(at, i));
    n += 1;
  }
  return sum.divideScalar(n);
}

const p = [new Vector2(), new Vector2(), new Vector2()] as const;
/** How near the axis comes to a triangle, seen along it. */
function fromAxis(): number {
  p[0].set(a.x, a.z);
  p[1].set(b.x, b.z);
  p[2].set(c.x, c.z);
  let near = Infinity;
  let left = 0;
  for (let i = 0; i < 3; i += 1) {
    const from = p[i]!;
    const to = p[(i + 1) % 3]!;
    const dx = to.x - from.x;
    // flat-ok: a triangle seen along the stick, in the umbrella's own frame
    const dy = to.y - from.y;
    const t = Math.min(1, Math.max(0, -(from.x * dx + from.y * dy) / (dx * dx + dy * dy || 1)));
    near = Math.min(near, Math.hypot(from.x + dx * t, from.y + dy * t));
    left += Math.sign(from.x * dy - from.y * dx);
  }
  return Math.abs(left) === 3 ? 0 : near;
}

function measure(subject: Subject, pose: string, stick: InstancedMesh, stickSlot: number, cloth: InstancedMesh, clothSlot: number): void {
  measured += 1;
  const fail = (what: string, text: string): void => {
    const key = `${what} ${subject.name}`;
    if (!failures.has(key)) failures.set(key, `${subject.name}, ${pose}: ${text}`);
  };
  const stickAt = matrixOf(stick, stickSlot);
  const clothAt = matrixOf(cloth, clothSlot);
  const top = topOf(stick.geometry).applyMatrix4(stickAt);
  const middle = topOf(cloth.geometry).applyMatrix4(clothAt);
  const foot = new Vector3().applyMatrix4(stickAt);

  const join = top.distanceTo(middle);
  worst.join = Math.max(worst.join, join);
  if (!(join < 0.04)) fail('join', `the stick's top is ${join.toFixed(3)} m from the cloth's middle`);

  // The cloth's own axis: from the middle of its rim to its tip.
  const points = cloth.geometry.getAttribute('position');
  let low = Infinity;
  for (let i = 0; i < points.count; i += 1) low = Math.min(low, points.getY(i));
  const rim: Vector3[] = [];
  for (let i = 0; i < points.count; i += 1) if (points.getY(i) < low + 1e-3) rim.push(new Vector3().fromBufferAttribute(points, i).applyMatrix4(clothAt));
  const rimMiddle = rim.reduce((sum, at) => sum.add(at), new Vector3()).divideScalar(rim.length);
  const tilt = (middle.clone().sub(rimMiddle).angleTo(top.clone().sub(foot)) * 180) / Math.PI;
  worst.tilt = Math.max(worst.tilt, tilt);
  // Her squash and stretch shears it by a degree or so.
  if (!(tilt < 2)) fail('tilt', `the cloth is turned ${tilt.toFixed(1)} degrees from the stick`);

  subject.fist.updateWorldMatrix(true, false);
  const grip = foot.distanceTo(a.setFromMatrixPosition(subject.fist.matrixWorld));
  worst.grip = Math.max(worst.grip, grip);
  if (!(grip < KID_HAND_RADIUS / 3)) fail('grip', `the stick passes ${grip.toFixed(3)} m from the middle of her fist`);

  // Everything on her head, in the umbrella's own frame (metres, up the stick).
  const size = top.distanceTo(foot) / topOf(stick.geometry).y;
  inUmbrella.copy(stickAt).invert();
  const reach = (y: number): Vector3 => new Vector3().fromBufferAttribute(points, y);
  // The cloth from its middle to its rim, along a rib and along the slack between two.
  const edges = [0, 1].map((step) => Array.from({ length: points.count / 8 / 3 }, (_, ring) => {
    const at = reach(ring * 3 + step).applyMatrix4(clothAt).applyMatrix4(inUmbrella);
    return { r: Math.hypot(at.x, at.z), high: at.y };
  }));
  const clothOver = (r: number): number => {
    let least = Infinity;
    for (const edge of edges) {
      for (let i = 1; i < edge.length; i += 1) {
        const from = edge[i - 1]!;
        const to = edge[i]!;
        if (r >= from.r && r <= to.r) least = Math.min(least, from.high + ((r - from.r) / (to.r - from.r)) * (to.high - from.high));
      }
    }
    return least;
  };
  let air = Infinity;
  let under = Infinity;
  subject.head((node, geometry) => {
    node.updateWorldMatrix(true, false);
    const at = geometry.getAttribute('position');
    const index = geometry.getIndex();
    const copies = node instanceof InstancedMesh ? node.count : 1;
    for (let copy = 0; copy < copies; copy += 1) {
      m.multiplyMatrices(inUmbrella, node.matrixWorld);
      if (node instanceof InstancedMesh) m.multiply(matrixOf(node, copy));
      for (let i = 0; i < (index?.count ?? at.count); i += 3) {
        a.fromBufferAttribute(at, index?.getX(i) ?? i).applyMatrix4(m);
        b.fromBufferAttribute(at, index?.getX(i + 1) ?? i + 1).applyMatrix4(m);
        c.fromBufferAttribute(at, index?.getX(i + 2) ?? i + 2).applyMatrix4(m);
        if (Math.max(a.y, b.y, c.y) > 0) air = Math.min(air, fromAxis() * size - STICK * size);
        for (const corner of [a, b, c]) under = Math.min(under, (clothOver(Math.hypot(corner.x, corner.z)) - corner.y) * size);
      }
    }
  });
  if (air < worst.air) [worst.air, worst.airOf] = [air, `${subject.name}, ${pose}`];
  if (!(air > 0)) fail('air', `the stick goes through her head, hair or hat (${air.toFixed(3)} m)`);
  if (under < worst.under) [worst.under, worst.underOf] = [under, `${subject.name}, ${pose}`];
  if (!(under > 0)) fail('under', `she comes ${(-under).toFixed(3)} m up through the cloth`);

  // From above, how far inside the rim the edge of her head is.
  m.copy(subject.body.matrixWorld).invert();
  const scale = subject.body.matrixWorld.getMaxScaleOnAxis();
  const plan = rim.map((at) => at.applyMatrix4(m)).sort((q, r) => Math.atan2(q.z - rimMiddle.z, q.x) - Math.atan2(r.z - rimMiddle.z, r.x));
  const centre = plan.reduce((sum, at) => sum.add(at), new Vector3()).divideScalar(plan.length);
  plan.sort((q, r) => Math.atan2(q.z - centre.z, q.x - centre.x) - Math.atan2(r.z - centre.z, r.x - centre.x));
  let cover = Infinity;
  plan.forEach((from, i) => {
    const to = plan[(i + 1) % plan.length]!;
    if (from.distanceTo(to) < 1e-3) return;
    const inside = (from.x * (to.z - from.z) - from.z * (to.x - from.x)) / Math.hypot(to.x - from.x, to.z - from.z);
    cover = Math.min(cover, (inside - SKULL_RADIUS) * scale);
  });
  if (cover < worst.cover) [worst.cover, worst.coverOf] = [cover, `${subject.name}, ${pose}`];
  if (!(cover > 0)) fail('cover', `${(-cover).toFixed(3)} m of her head is out from under it`);
}

const POSES: { name: string; gait: number; dash: number; air: boolean }[] = [
  { name: 'standing', gait: 0, dash: 0, air: false },
  { name: 'walking', gait: 0.6, dash: 0, air: false },
  { name: 'running', gait: 1, dash: 0, air: false },
  { name: 'dashing', gait: 1, dash: 1, air: false },
  { name: 'hopping', gait: 1, dash: 0, air: true },
];
const PHASES = 8;

interface Umbrellas {
  readonly cloth: InstancedMesh;
  readonly sticks: InstancedMesh;
  readonly hers: InstancedMesh;
  update(holders: readonly unknown[]): void;
}

/** The real show, with everybody's umbrella up. */
function showFor(children: InstanceType<typeof NpcCharacter>[], player: InstanceType<typeof Player>): () => Umbrellas {
  const show = new WeatherShow(new Physics(), children, [], []);
  show.attachPlayer(player);
  const { umbrellas, holders } = show as unknown as { umbrellas: Umbrellas; holders: { up: number }[] };
  for (const holder of holders) holder.up = 1;
  if (mutation === 'off-middle') {
    umbrellas.cloth.geometry.translate(0.3, 0, 0);
    umbrellas.hers.geometry.translate(0.3, 0, 0);
  }
  return () => {
    umbrellas.update(holders);
    return umbrellas;
  };
}

function fistOf(arm: Object3D): Object3D {
  const fist = arm.children.find((part) => part.name === 'hand-l');
  if (!fist) throw new Error('check-umbrella: her left arm has no hand-l');
  return fist;
}

function headOf(avatar: Avatar): Subject['head'] {
  return (visit) =>
    forEachDrawnPart(avatar, (node, geometry) => {
      for (let up: Object3D | null = node; up; up = up.parent) if (up === avatar.rig.head) return visit(node, geometry);
    });
}

const camera = new IsoCamera();
type Insides = { gait: number; walkPhase: number; dashLean: number; airborne: boolean; umbrella: number; animate(context: unknown, hop: number): void };

function her(name: string, hair: (typeof HAIR_STYLES)[number], hat: (typeof SHOP_ITEMS)[number] | null, wheelchair = false): void {
  gameStore.completeCharacterCreation({
    name: 'Check', skinColour: 0xffd9b8, hairColour: 0x7a4a2b, hairStyle: hair, outfitColour: 0xf2607d, outfitArmsColour: 0xf2607d, eyeColour: 0x5b3fa0,
    backpackKind: 'satchel', backpackColour: 0x4fb4dd, shoeKind: 'plain', shoeColour: 0xffffff, glassesKind: null, wheelchair, hat, hatColours: {},
    pet: SHOP_ITEMS.find((item) => item.kind === 'pet')!,
  });
  const player = quietly(() => new Player(new Physics(), camera, new Vector3()));
  // As `Game` wires it, and popped up to its full size.
  const worn = new WornHat(() => player.model.hatAnchor, () => player.model.hairHidesHat, (on) => player.model.setHatWorn(on));
  player.wornHat = worn;
  for (let i = 0; i < 90; i += 1) worn.update({ dt: 1 / 30, elapsed: i / 30 } as never);
  if (hat && !player.hatShape) throw new Error(`check-umbrella: ${name} is not wearing it`);
  const put = showFor([], player);
  const insides = player as unknown as Insides;
  insides.umbrella = 1;
  const { model } = player;
  const head: Subject['head'] = (visit) =>
    model.head.traverseVisible((node) => {
      if (node instanceof Mesh) visit(node, node.geometry as BufferGeometry);
    });
  for (const pose of POSES) {
    for (let k = 0; k < PHASES; k += 1) {
      Object.assign(insides, { gait: pose.gait, dashLean: pose.dash, airborne: pose.air, walkPhase: (k / PHASES) * Math.PI * 2 });
      insides.animate({ dt: 1 / 60, elapsed: k * 0.7 }, pose.air ? 1 : 0);
      const umbrellas = put();
      if (mutation === 'short-arm') fistOf(model.leftArm).position.y = -0.32;
      measure({ name, body: model.body, fist: fistOf(model.leftArm), head }, pose.name, umbrellas.sticks, 0, umbrellas.hers, 0);
    }
  }
  worn.dispose();
}

for (const hair of HAIR_STYLES) her(`her, ${hair}`, hair, null);
const hats = SHOP_ITEMS.filter((item) => item.kind === 'hat');
for (const hat of hats) for (const hair of ['short', 'bunches', 'messy'] as const) her(`her, ${hat.id} on ${hair}`, hair, hat);
her('her in a wheelchair', 'bunches', null, true);
her('her in a wheelchair, hat on', 'bunches', hats[0]!, true);

// The children: the crowd's shared bodies, and those with a model of their own.
{
  const kids = new KidCrowd(CROWD_HAIR_STYLES.length * 3);
  const colours = { skin: 0xffd9b8, hair: 0x7a4a2b, outfit: 0xf2607d, shoe: 0xffffff, bag: 0x4fb4dd };
  const avatars: { name: string; avatar: Avatar }[] = [];
  for (const hair of CROWD_HAIR_STYLES) {
    for (const scale of [0.86, 1.04]) avatars.push({ name: `child ${scale}, ${hair}`, avatar: kids.spawn(colours, hair, scale) });
    avatars.push({ name: `child in a wheelchair, ${hair}`, avatar: kids.spawn(colours, hair, 1, 0, undefined, undefined, true) });
  }
  for (const kind of HAT_KINDS) {
    const model = new CharacterModel(undefined, { hairStyle: 'short', seasonalHat: false });
    model.root.scale.setScalar(0.92);
    model.hatAnchor.add(anyHat(kind).root);
    model.setHatWorn(true);
    avatars.push({ name: `child 0.92, ${kind} hat`, avatar: characterModelAvatar(model) });
  }
  const physics = new Physics();
  const driver = { name: 'check-umbrella', update: () => {} };
  const children = avatars.map(({ avatar }) => new NpcCharacter(avatar, driver, physics, 0, 0, 0, 'check-umbrella'));
  gameStore.setWornHat(null);
  const player = quietly(() => new Player(new Physics(), camera, new Vector3()));
  const put = showFor(children, player);
  for (const child of children) child.umbrella = 1;
  for (const pose of POSES) {
    if (pose.dash > 0) continue;
    for (let k = 0; k < PHASES; k += 1) {
      for (const child of children) {
        Object.defineProperty(child, 'isAirborne', { value: pose.air, configurable: true });
        Object.assign(child, { gait: pose.gait, walkPhase: (k / PHASES) * Math.PI * 2 });
        (child as unknown as { animate(elapsed: number, posture: null): void }).animate(k * 0.7, null);
      }
      const umbrellas = put();
      avatars.forEach(({ name, avatar }, i) => {
        if (mutation === 'short-arm') fistOf(avatar.rig.leftArm).position.y = -0.32;
        measure({ name, body: avatar.rig.body, fist: fistOf(avatar.rig.leftArm), head: headOf(avatar) }, pose.name, umbrellas.sticks, i + 1, umbrellas.cloth, i);
      });
    }
  }
}

console.log(
  `[umbrella] ${measured} poses: stick to cloth's middle at most ${worst.join.toFixed(3)} m, axes ${worst.tilt.toFixed(2)} degrees apart, ` +
    `stick to fist's middle ${worst.grip.toFixed(3)} m\n` +
    `[umbrella] least air from the stick to her head ${worst.air.toFixed(3)} m (${worst.airOf}); under the cloth ${worst.under.toFixed(3)} m (${worst.underOf}); ` +
    `cloth past her head ${worst.cover.toFixed(3)} m (${worst.coverOf})`,
);
if (measured === 0) failures.set('none', 'nothing was measured');
for (const text of failures.values()) console.error(`[umbrella] FAIL ${text}`);
process.exit(failures.size > 0 ? 1 : 0);
