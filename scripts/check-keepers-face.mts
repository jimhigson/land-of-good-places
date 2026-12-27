/**
 * **Does everyone behind a counter look at the child nearest to them?**
 *
 * ```
 * pnpm run check:keepers-face
 * ```
 *
 * Every keeper in the park as built (`world/KeeperFaces.ts`), with children
 * stood and walked round them: who they look at, that they do not dither
 * between two, that the player has them while she is served, that they turn at
 * the same speed whatever the frame rate, and that no hand or head goes
 * through anything on the way round.
 *
 * `KEEPERS_BREAK=still|dither|rude|through` breaks it on purpose.
 */
import './headless-dom.mjs';
import { Box3, BufferGeometry, DoubleSide, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Raycaster, Scene, Vector3, type Object3D } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { levelShape } from '../src/core/detail.ts';
import { KEEPER_SEES, KEEPER_STAYS, KeeperFace, NECK, type Child, type Children } from '../src/world/KeeperFaces.ts';
import { cpuMs } from './lib/cpuClock.mts';

const BREAK = process.env['KEEPERS_BREAK'];
let failures = 0;
function say(ok: boolean, what: string): void {
  console.log(`${ok ? '  ok  ' : '  FAIL'} ${what}`);
  if (!ok) failures += 1;
}

const { world } = quietly(() => buildHeadlessPark());
const faces = world.keeperFaces.all;
const nameOf = (face: KeeperFace): string => {
  for (let node = face.of.root.parent; node; node = node.parent) if (node.name) return node.name;
  return 'somebody';
};
console.log(`  ${faces.length} keepers: ${faces.map(nameOf).join(', ')}`);
say(faces.length === 15, `15 of them: seven in the mall, chips, face painting, the reptile house, two in the hotel and three ticket windows`);

// Rooms she is not in are out of the scene: each keeper's own is put up for the check.
const scene = new Scene();
for (const face of faces) {
  let top: Object3D = face.of.root;
  for (let node: Object3D | null = top; node && !(node as Scene).isScene; node = node.parent) {
    node.visible = true;
    top = node;
  }
  if (!top.parent) scene.add(top);
  top.updateMatrixWorld(true);
}

const her: Child & { position: Vector3 } = { position: new Vector3() };
const others = Array.from({ length: 3 }, () => ({ position: new Vector3() }));
const FAR = 1e4;
let here: Child | null = null;
const children: Children = { player: () => here, others, isAway: () => false };

/** `away` metres off, `way` radians round to the left from the front, `up` over their feet. */
const put = (face: KeeperFace, child: { position: Vector3 }, away: number, way: number, up = 0): void => {
  const size = face.of.root.getWorldScale(new Vector3()).y;
  face.of.root.localToWorld(child.position.set((Math.sin(way) * away) / size, up / size, (Math.cos(way) * away) / size));
};
const clear = (): void => {
  here = null;
  for (const child of others) child.position.setScalar(FAR);
};
const run = (face: KeeperFace, seconds: number, dt = 1 / 60, each?: (t: number) => void): void => {
  for (let i = 1; i <= Math.round(seconds / dt); i += 1) {
    each?.(i * dt);
    if (BREAK !== 'still') face.update(dt, children);
  }
};
const looks = ({ of }: KeeperFace): number => of.body.rotation.y + of.head.rotation.y;
const off = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const reaches = (face: KeeperFace, way: number): boolean => {
  const [from, to] = face.of.turn ?? [-0.35, 0.35];
  return [way - 2 * Math.PI, way, way + 2 * Math.PI].some((at) => at > from - NECK && at < to + NECK);
};

const WAYS = [-2.6, -1.4, -0.7, 0, 0.7, 1.4, 2.6];
for (const face of faces) {
  const name = nameOf(face);
  let worst = 0;
  let neck = 0;
  for (const way of WAYS) {
    clear();
    put(face, others[0]!, 5, way);
    put(face, others[1]!, 9, way + 2);
    run(face, 3);
    if (reaches(face, way)) worst = Math.max(worst, off(looks(face), way));
    neck = Math.max(neck, Math.abs(face.of.head.rotation.y));
  }
  const [from, to] = face.of.turn ?? [-0.35, 0.35];
  const round = Math.min(360, ((to - from + 2 * NECK) * 180) / Math.PI);
  // Two about as near as each other, each now a little the nearer.
  clear();
  put(face, others[0]!, 4, -0.6);
  put(face, others[1]!, 6, 0.6);
  run(face, 1);
  let turns = 0;
  let last = face.looking;
  run(face, 6, 1 / 60, (t) => {
    const wobble = Math.sin(t * 5) * (BREAK === 'dither' ? 0.6 : 0.2);
    put(face, others[0]!, 4 + wobble, -0.6);
    put(face, others[1]!, 4 - wobble, 0.6);
    if (face.looking !== last) turns += 1;
    last = face.looking;
  });
  put(face, others[0]!, 4, -0.6);
  put(face, others[1]!, 4 - KEEPER_STAYS - 0.1, 0.6);
  run(face, 0.5);
  const took = face.looking === others[1];
  // Another floor, and too far.
  clear();
  put(face, others[0]!, 3, 0.5, 5);
  put(face, others[1]!, KEEPER_SEES + 1, 0.5);
  run(face, 3);
  const rest = Math.abs(looks(face));
  say(
    worst < 0.03 && neck <= NECK + 1e-9 && turns === 0 && took && face.looking === null && rest < 0.01,
    `${name}: faces the nearest to ${worst.toFixed(3)} rad (0.03 allowed), over ${round.toFixed(0)} degrees; neck ${neck.toFixed(2)} of ${NECK}; ${turns} changes of mind between two as near; ${took ? 'turns' : 'DOES NOT TURN'} to one clearly nearer; nobody there, ${rest.toFixed(3)} rad off the front`,
  );
}

// She is served, whoever stands nearer. Each kind of counter in its own way.
for (const face of faces) {
  const { counter, serving } = face.of;
  if (!counter && !serving) continue;
  clear();
  here = her;
  put(face, her, counter ? counter - 0.4 : 3, 0.4);
  put(face, others[0]!, 0.9, -0.5);
  const buying = counter ? face : new KeeperFace({ ...face.of, serving: () => BREAK !== 'rude' });
  run(buying, 2);
  say(buying.looking === her, `${nameOf(face)}: she is at the counter, another child nearer: they look at ${buying.looking === her ? 'her' : 'the other'}`);
}
for (const stall of world.building.shops.stalls) say(typeof stall.view.isOpen === 'boolean' && !stall.view.isOpen, 'a mall stall says whether she is looking into it');

// The welcome is said to whoever is looking at the picture.
{
  const [first] = faces;
  clear();
  here = her;
  put(first!, her, 2, 0.2);
  const welcomed = new KeeperFace({ ...first!.of, serving: () => true, helloAge: () => 0.2, towardsCamera: () => -0.9 });
  run(welcomed, 2);
  say(off(looks(welcomed), -0.9) < 0.03 && first!.of.head.rotation.x > 0.05, `the welcome: ${looks(welcomed).toFixed(2)} rad round, to the camera at -0.90, with a nod`);
}

// The same at any frame rate, and no quicker than a person.
{
  const [face] = faces;
  const at: number[][] = [];
  let quickest = 0;
  for (const rate of [30, 60, 120]) {
    clear();
    const fresh = new KeeperFace({ ...face!.of });
    run(fresh, 4, 1 / rate);
    put(face!, others[0]!, 4, -1.5);
    // Looks round on the clock's quarter seconds: from the moment they have seen the child.
    for (let i = 0; i < rate && !fresh.looking; i += 1) run(fresh, 1 / rate, 1 / rate);
    const seen: number[] = [];
    let was = looks(fresh);
    for (let i = 1; i <= rate * 1.5; i += 1) {
      run(fresh, 1 / rate, 1 / rate);
      quickest = Math.max(quickest, Math.abs(looks(fresh) - was) * rate);
      was = looks(fresh);
      if (i % (rate / 10) === 0) seen.push(was);
    }
    at.push(seen);
  }
  let apart = 0;
  for (const [i, a] of at[2]!.entries()) apart = Math.max(apart, Math.abs(a - at[0]![i]!), Math.abs(a - at[1]![i]!));
  // One frame of the slowest rate is as finely as "the moment they saw the child" can be said.
  const oneFrame = quickest / 30;
  say(apart <= oneFrame, `at 30, 60 and 120 frames a second the turn is ${apart.toFixed(3)} rad apart at most (a frame at 30 is ${oneFrame.toFixed(3)}); quickest ${quickest.toFixed(1)} rad a second (6 allowed)`);
  say(quickest < 6, 'and never a whirl');
}

/** Everything round `face`, as one soup of triangles, and what each came from. */
function surroundings(face: KeeperFace): { readonly soup: Mesh; readonly from: string[] } {
  const { root } = face.of;
  const mine = new Set<Object3D>();
  root.traverse((node) => mine.add(node));
  const box = new Box3().setFromObject(root).expandByScalar(0.6);
  let top = root;
  while (top.parent) top = top.parent;
  const corners: number[] = [];
  const from: string[] = [];
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  const each = new Box3();
  const matrix = new Matrix4();
  top.traverseVisible((node) => {
    if (!(node instanceof Mesh) || mine.has(node)) return;
    const geometry = levelShape(node.geometry as BufferGeometry, 0);
    const position = geometry.getAttribute('position');
    if (!position) return;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    for (let k = 0; k < (node instanceof InstancedMesh ? node.count : 1); k += 1) {
      matrix.copy(node.matrixWorld);
      if (node instanceof InstancedMesh) {
        const own = new Matrix4();
        node.getMatrixAt(k, own);
        matrix.multiply(own);
      }
      if (!each.copy(geometry.boundingBox!).applyMatrix4(matrix).intersectsBox(box)) continue;
      const { index } = geometry;
      const at = (v: number): number => (index ? index.getX(v) : v);
      for (let v = 0; v < (index ? index.count : position.count); v += 3) {
        a.fromBufferAttribute(position, at(v)).applyMatrix4(matrix);
        b.fromBufferAttribute(position, at(v + 1)).applyMatrix4(matrix);
        c.fromBufferAttribute(position, at(v + 2)).applyMatrix4(matrix);
        if (!each.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c).intersectsBox(box)) continue;
        corners.push(...a.toArray(), ...b.toArray(), ...c.toArray());
        from.push(node.name || node.parent?.name || node.type);
      }
    }
  });
  const soup = new Mesh(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(corners, 3)), new MeshBasicMaterial({ side: DoubleSide }));
  return { soup, from };
}

/** The hands, the head and all on it: whatever sweeps round. The body is round, and stays where it is. */
function sweeping({ of: { body, head } }: KeeperFace): { readonly mesh: Mesh; readonly at: Vector3; readonly onHead: boolean }[] {
  const out: { mesh: Mesh; at: Vector3; onHead: boolean }[] = [];
  body.traverse((node) => {
    if (!(node instanceof Mesh) || !node.visible) return;
    let onHead = false;
    for (let up: Object3D | null = node; up; up = up.parent) onHead ||= up === head;
    let inHands = node instanceof InstancedMesh || node.geometry.type === 'CapsuleGeometry';
    for (let up: Object3D | null = node.parent; up; up = up.parent) inHands ||= up instanceof InstancedMesh;
    if (!onHead && !inHands) return;
    const position = levelShape(node.geometry as BufferGeometry, 0).getAttribute('position');
    const seen = new Set<string>();
    for (let k = 0; k < (node instanceof InstancedMesh ? node.count : 1); k += 1) {
      const own = new Matrix4();
      if (node instanceof InstancedMesh) node.getMatrixAt(k, own);
      for (let i = 0; i < position.count; i += 1) {
        const at = new Vector3().fromBufferAttribute(position, i).applyMatrix4(own);
        const key = at.toArray().map((v) => v.toFixed(1)).join();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ mesh: node, at, onHead });
      }
    }
  });
  return out;
}

const ray = new Raycaster();
for (const face of faces) {
  const { root, body, head } = face.of;
  const { soup, from } = surroundings(face);
  const points = sweeping(face);
  const hands = points.filter(({ onHead }) => !onHead).length;
  const [right, left] = BREAK === 'through' ? [-Math.PI, Math.PI] : (face.of.turn ?? [-0.35, 0.35]);
  let hit = '';
  for (const [turned, end] of [[right, -1], [left, 1]] as const) {
    let was: Vector3[] = [];
    const steps = Math.ceil((Math.abs(turned) + NECK) / 0.05);
    for (let i = 0; i <= steps && !hit; i += 1) {
      const all = (i / steps) * (Math.abs(turned) + NECK);
      const by = Math.min(Math.abs(turned), all);
      body.rotation.y = end * by;
      head.rotation.y = end * (all - by);
      root.updateMatrixWorld(true);
      const now = points.map(({ mesh, at }) => mesh.localToWorld(at.clone()));
      for (let k = 0; k < now.length && was.length; k += 1) {
        const go = now[k]!.clone().sub(was[k]!);
        const far = go.length();
        if (far < 1e-5) continue;
        ray.set(was[k]!, go.normalize());
        ray.far = far;
        const [first] = ray.intersectObject(soup, false);
        if (first) hit = `${points[k]!.onHead ? 'the head' : 'a hand'} through ${from[first.faceIndex!]} ${(end * all).toFixed(2)} rad round, at ${root.worldToLocal(first.point).toArray().map((v) => v.toFixed(2)).join(', ')}`;
        if (hit) break;
      }
      was = now;
    }
  }
  body.rotation.y = head.rotation.y = 0;
  say(!hit && points.length > 60 && hands > 5 && from.length > 0, `${nameOf(face)}: turned ${right.toFixed(2)} to ${left.toFixed(2)} and the neck past that, ${points.length} points of them (${hands} on the hands) against ${from.length} triangles: ${hit || 'touches nothing'}`);
}

// What it costs: the park's own crowd, all of the keepers, a frame at 120.
{
  const crowd = world.npcs.all;
  const all: Children = { player: () => her, others: crowd, isAway: () => false };
  her.position.copy(crowd[0]!.position);
  const frames = 60_000;
  for (let i = 0; i < 5000; i += 1) for (const face of faces) face.update(1 / 120, all);
  const from = cpuMs();
  for (let i = 0; i < frames; i += 1) for (const face of faces) face.update(1 / 120, all);
  const each = (cpuMs() - from) / frames;
  say(each < 0.05, `${faces.length} keepers all drawn, ${crowd.length} children: ${each.toFixed(4)} ms a frame (0.05 allowed)`);
}

if (failures > 0) {
  console.error(`\n✗ check:keepers-face: ${failures} failed`);
  process.exit(1);
}
console.log('\n✓ check:keepers-face');
process.exit(0);
