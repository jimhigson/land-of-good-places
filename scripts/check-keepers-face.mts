/**
 * **Does everyone behind a counter look at the child nearest to them, of those in front of the stall?**
 *
 * ```
 * pnpm run check:keepers-face
 * ```
 *
 * Every keeper in the park as built (`world/KeeperFaces.ts`), with children
 * stood and walked round them: who they look at, that nobody beside the stall or
 * behind it is looked at, that they do not dither between two, that the player has them while she is served, that they turn at
 * the same speed whatever the frame rate, and that no hand or head goes
 * through anything on the way round. And the bunch of balloons one of them
 * has in a fist.
 *
 * `KEEPERS_BREAK=still|dither|rude|through|loose` breaks it on purpose.
 */
import './headless-dom.mjs';
import { Box3, BufferGeometry, DoubleSide, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Raycaster, Scene, Vector3, type Object3D } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { levelShape } from '../src/core/detail.ts';
import { FURTHEST_ROUND, IN_FRONT, KEEPER_SEES, KEEPER_STAYS, KeeperFace, NECK, type Child, type Children } from '../src/world/KeeperFaces.ts';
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
say(faces.length === 17, `${faces.length} of them (17): eight in the mall, chips, face painting, the reptile house, two in the hotel, three ticket windows and the zoo keeper`);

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

const WAYS = [-1.15, -0.7, 0, 0.7, 1.15];
for (const face of faces) {
  const name = nameOf(face);
  let worst = 0;
  let neck = 0;
  for (const way of WAYS) {
    clear();
    put(face, others[0]!, 5, way);
    put(face, others[1]!, 9, way + 2);
    run(face, 3);
    worst = Math.max(worst, off(looks(face), way));
    neck = Math.max(neck, Math.abs(face.of.head.rotation.y));
  }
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
    `${name}: faces the nearest to ${worst.toFixed(3)} rad (0.03 allowed), out to 66 degrees each side; neck ${neck.toFixed(2)} of ${NECK}; ${turns} changes of mind between two as near; ${took ? 'turns' : 'DOES NOT TURN'} to one clearly nearer; nobody there, ${rest.toFixed(3)} rad off the front`,
  );
}

// Only whoever is in front of the stall, past its counter.
for (const face of faces) {
  const { front } = face.of;
  const wrong: string[] = [];
  const want = (ok: boolean, what: string): void => {
    if (!ok) wrong.push(what);
  };
  const [near, far] = [others[0]!, others[1]!];
  /** `aside` metres to the left of the keeper and `ahead` in front of them. */
  const at = (child: { position: Vector3 }, aside: number, ahead: number): void => put(face, child, Math.hypot(aside, ahead), Math.atan2(aside, ahead));
  for (const [where, aside, ahead] of [['behind', 0, -3], ['behind to one side', 2, -3], ['at its left end', 2.6, 0], ['at its right end', -2.6, 0], ['at the end of its counter', 2, front - 0.4], ['far along to one side', 8, front + 0.7]] as const) {
    for (const player of [true, false]) {
      clear();
      run(face, 2);
      if (player) here = her;
      at(player ? her : near, aside, ahead);
      run(face, 2);
      want(face.looking === null && Math.abs(looks(face)) < 0.01, `${player ? 'she' : 'a child'} ${where} is looked at, ${looks(face).toFixed(2)} rad round`);
    }
  }
  clear();
  here = her;
  at(her, 0, front + 0.62);
  run(face, 2);
  want(face.looking === her, 'she is at the counter and not looked at');
  at(her, 0, -1.5);
  at(far, 1, front + 3);
  run(face, 2);
  want(face.looking === far && off(looks(face), Math.atan2(1, front + 3)) < 0.03, 'nearer behind and further in front: not the one in front');
  clear();
  run(face, 2);
  // Right round the stall, once: into the front once, out of it once, and gently.
  let turns = 0;
  let last = face.looking;
  let quickest = 0;
  let widest = 0;
  let was = looks(face);
  const step = (): void => {
    if (face.looking !== last) turns += 1;
    last = face.looking;
    quickest = Math.max(quickest, Math.abs(looks(face) - was) * 60);
    was = looks(face);
    widest = Math.max(widest, Math.abs(was));
  };
  run(face, 20, 1 / 60, (t) => {
    step();
    put(face, near, 4.5, Math.PI + (t / 20) * 2 * Math.PI);
  });
  want(turns === 2 && quickest < 4 && widest > 1 && widest <= FURTHEST_ROUND, `a walk round the stall: ${turns} changes, ${quickest.toFixed(1)} rad a second, ${widest.toFixed(2)} rad round`);
  // To and fro along either edge of the front.
  for (const [edge, walk] of [
    ['side', (t: number) => put(face, near, 9, IN_FRONT + (t < 1 ? -0.1 : 0.07 + Math.sin(t * 5) * 0.07))],
    ['counter', (t: number) => at(near, 1, front + (t < 1 ? 0.2 : -0.14 + Math.sin(t * 5) * 0.14))],
  ] as const) {
    clear();
    run(face, 1);
    turns = 0;
    last = face.looking;
    run(face, 10, 1 / 60, (t) => {
      step();
      walk(t);
    });
    want(turns === 1, `to and fro along the ${edge}'s edge: ${turns} changes`);
  }
  say(wrong.length === 0, `${nameOf(face)}: only looks at who is in front, past ${front.toFixed(2)} m from their feet${wrong.map((what) => `\n         ${what}`).join('')}`);
}

// She is served, whoever stands nearer. Each kind of counter in its own way.
for (const face of faces) {
  const { counter, serving } = face.of;
  if (!counter && !serving) continue;
  clear();
  here = her;
  put(face, her, counter ? counter - 0.4 : 3, 0.4);
  put(face, others[0]!, face.of.front / Math.cos(0.5) + 0.05, -0.5);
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
  // Then they serve her, at the end of the counter: turned to her, and their face still in the picture.
  put(first!, her, 1.4, 1.1);
  const serves = new KeeperFace({ ...first!.of, serving: () => true, helloAge: () => null, towardsCamera: () => -0.9 });
  run(serves, 2);
  const seen = off(looks(serves), -0.9);
  say(seen > 0.3 && seen < 0.8, `serving her: ${seen.toFixed(2)} rad from the camera towards her, who is 2.00 from it (0.3 to 0.8: turned to her, the face still seen)`);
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
    put(face!, others[0]!, 4, -1.1);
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
function surroundings(face: KeeperFace, reach = 0.6): { readonly soup: Mesh; readonly from: string[] } {
  const { root } = face.of;
  const mine = new Set<Object3D>();
  root.traverse((node) => mine.add(node));
  if (nameOf(face).endsWith(':balloon')) world.building.shops.held!.bunch.group.traverse((node) => mine.add(node));
  const box = new Box3().setFromObject(root).expandByScalar(reach);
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
    let inHands = node instanceof InstancedMesh || /^(arm|hand)-/.test(node.name);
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

const offered: string[] = [];
const ray = new Raycaster();
for (const face of faces) {
  const { root, body, head } = face.of;
  const { soup, from } = surroundings(face);
  // With a hand held out as well, whoever hands things over: further out than at rest.
  const points = sweeping(face);
  if (face.of.handing) {
    face.of.offer!(1);
    const out = sweeping(face);
    face.of.offer!(0);
    offered.push(nameOf(face));
    points.push(...out.filter(({ onHead }) => !onHead));
  }
  const hands = points.filter(({ onHead }) => !onHead).length;
  const [right, left] = BREAK === 'through' ? [-Math.PI, Math.PI] : (face.of.turn ?? [-0.35, 0.35]);
  let hit = '';
  for (const [turned, end] of [[right, -1], [left, 1]] as const) {
    let was: Vector3[] = [];
    const furthest = BREAK === 'through' ? Math.PI : Math.min(Math.abs(turned) + NECK, FURTHEST_ROUND);
    const steps = Math.ceil(furthest / 0.05);
    for (let i = 0; i <= steps && !hit; i += 1) {
      const all = (i / steps) * furthest;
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
  say(!hit && points.length > 60 && hands > 5 && from.length > 0, `${nameOf(face)}: turned ${right.toFixed(2)} to ${left.toFixed(2)} at most and the neck past that, to ${FURTHEST_ROUND.toFixed(2)}, ${points.length} points of them (${hands} on the hands) against ${from.length} triangles: ${hit || 'touches nothing'}`);
}

say(offered.length === 10, `${offered.length} of them hold a hand out as they hand a thing over (10: the mall's, chips, the ferris wheel's and the zoo keeper)`);

// The balloon seller's bunch: every string from the fist, nothing through the stall, still when the air is, and cheap.
{
  const { held } = world.building.shops;
  const face = faces.find((one) => nameOf(one).endsWith(':balloon'))!;
  const { bunch, fist } = held!;
  const { balloons } = bunch.bunch;
  const { soup, from } = surroundings(face, 3.2);
  const step = (dt: number, elapsed: number, way: number): void => {
    clear();
    put(face, others[0]!, 4, way);
    face.update(dt, children);
    held!.update(dt, elapsed, null);
    if (BREAK === 'loose') fist.x += 0.05;
  };
  /** At their worst, over some seconds of children walking round. */
  let atFist = 0;
  let through = '';
  let quickest = 0;
  const [a, b, middle] = [new Vector3(), new Vector3(), new Vector3()];
  const was = balloons.map(() => new Vector3());
  const looksAt = (i: number): void => {
    bunch.group.updateWorldMatrix(true, false);
    for (const [k, balloon] of balloons.entries()) {
      const { string } = balloon;
      atFist = Math.max(atFist, a.fromArray(string).distanceTo(fist));
      balloon.middle(middle);
      if (i > 0) quickest = Math.max(quickest, middle.distanceTo(was[k]!));
      was[k]!.copy(middle);
      if (i % 10 !== 0) continue;
      for (let p = 3; p + 3 < string.length; p += 3) {
        bunch.group.localToWorld(a.fromArray(string, p));
        bunch.group.localToWorld(b.fromArray(string, p + 3));
        const long = b.sub(a).length();
        ray.set(a, b.normalize());
        ray.far = long;
        const [hit] = ray.intersectObject(soup, false);
        if (hit) through ||= `a string through ${from[hit.faceIndex!]}`;
      }
      // Its skin, felt for from its middle.
      const size = bunch.group.getWorldScale(b).x * balloon.size.radius;
      bunch.group.localToWorld(middle);
      for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [-0.7, -0.7, 0], [-0.7, 0, 0.7], [-0.7, 0, -0.7]] as const) {
        ray.set(middle, a.set(x, y, z).normalize());
        ray.far = size * 0.95;
        const [hit] = ray.intersectObject(soup, false);
        if (hit) through ||= `a balloon ${((size - hit.distance) * 100).toFixed(1)} cm into ${from[hit.faceIndex!]}`;
      }
    }
  };
  for (let i = 0; i < 60 * 24; i += 1) {
    step(1 / 60, i / 60, Math.sin(i / 90) * 2.4);
    looksAt(i);
  }
  say(balloons.length >= 12 && balloons.length <= 18, `the balloon seller holds ${balloons.length} balloons (12 to 18)`);
  say(atFist < 0.01, `their strings end ${(atFist * 100).toFixed(2)} cm from the middle of the fist at worst (1 allowed), the seller turning all the while`);
  say(!through && from.length > 100, `against ${from.length} triangles of the stall and what is round it: ${through || 'nothing goes through anything'}`);

  // The same air for a while: they hang still.
  for (let i = 0; i < 60 * 12; i += 1) step(1 / 60, 0, 0);
  quickest = 0;
  for (let i = 0; i < 60; i += 1) {
    step(1 / 60, 0, 0);
    looksAt(i);
  }
  say(quickest * 60 < 0.02, `in still air they move ${(quickest * 6000).toFixed(2)} cm a second at most (2 allowed)`);

  // A long frame, or a tab come back to.
  const before = balloons.map((balloon) => balloon.middle(new Vector3()));
  step(30, 0, 0);
  const jumped = Math.max(...balloons.map((balloon, i) => balloon.middle(middle).distanceTo(before[i]!)));
  say(jumped < 0.02, `a frame of half a minute moves them ${(jumped * 100).toFixed(2)} cm (2 allowed)`);

  const from60 = cpuMs();
  for (let i = 0; i < 3000; i += 1) step(1 / 120, i / 120, Math.sin(i / 90));
  const each = (cpuMs() - from60) / 3000;
  let triangles = 0;
  bunch.group.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const { index, drawRange } = node.geometry as BufferGeometry;
    const corners = Math.min(index?.count ?? (node.geometry as BufferGeometry).getAttribute('position').count, drawRange.count);
    triangles += (corners / 3) * (node instanceof InstancedMesh ? node.count : 1);
  });
  say(each < 0.3 && triangles < 8000, `it costs ${each.toFixed(3)} ms a frame at 120 (0.3 allowed) and ${Math.round(triangles)} triangles close to (8000 allowed)`);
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
