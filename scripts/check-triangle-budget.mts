/**
 * **Nothing is drawn with more triangles than its size on screen can show.**
 *
 * Jim, 26 December 2026: *"we currently have more polys than pixels on the
 * screen in many cases!"* No one model was the cause: small things were made
 * with the detail of big ones and then copied hundreds of times. So this walks
 * the built park, asks each shape how big it is on the phone and how many of it
 * there are, and fails on any with more triangles than that is worth. The rules
 * it holds are the ones in `.claude/skills/modelling/SKILL.md`.
 *
 * ```
 * pnpm run check:triangle-budget
 * MUTATE=bushes pnpm run check:triangle-budget    # bushes of 180 again: must go red
 * MUTATE=ball  pnpm run check:triangle-budget     # one 24 x 18 ball: must go red
 * ```
 *
 * What it does not cover, said on every run: how long a frame takes
 * (`gpu:frame-time`), a mesh made only once a ride or a game has started, and
 * whether a cheap shape still looks right.
 */
import './headless-canvas.mjs';
import { IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, Vector3, type BufferGeometry } from 'three';
import { buildHeadlessPark } from './park-harness.mts';
import { BALL_LEAST, BALL_MOST, HEAD_CLOSE, isCloseUp, levelFor, levelsOf, sphere } from '../src/core/detail.ts';
import { TRIANGLE_DEBTS } from './triangle-budget-debts.mts';

/** Pixels a metre on the phone: the closest she sees a thing (the character creator), and walking about. */
const CLOSEST = 450;
const WALKING = 150;
/** This many of one shape and it is judged as a crowd of copies, at the walking view. */
const MANY = 50;
/** Triangles for each pixel of a thing's radius: something with parts to it, and one of many copies. */
const ONE_PER_PX = 7;
/** The same, for a part of her head with a finer drawing for when it fills the screen (`closeUp`). */
const CLOSE_UP_PER_PX = 11;
const COPY_PER_PX = 2;
/** All the copies of one shape together, however big each is. */
const COPIES_TOGETHER = 130_000;

const ballTriangles = (s: { sides: number; rings: number }): number => 2 * s.sides * (s.rings - 1);
/** A ball is never finer than this, but for a child's head filling the screen. */
const BALL = ballTriangles(BALL_MOST);
const HEAD = ballTriangles(HEAD_CLOSE);
const LEAST_COPY = 20;
const LEAST_BALL = ballTriangles(BALL_LEAST);

interface Use {
  name: string;
  copies: number;
  /** The biggest it is drawn, metres. */
  radius: number;
  /** A child of the crowd at full detail, which is drawn only for one who nearly fills the picture. */
  crowd: boolean;
}

const { scene } = buildHeadlessPark();
scene.updateMatrixWorld(true);

const mutate = process.env.MUTATE ?? '';
if (mutate === 'ball') {
  const mesh = new Mesh(sphere(0.2, { sides: 24, rings: 18 }));
  mesh.name = 'mutation-ball';
  scene.add(mesh);
}
if (mutate === 'bushes') {
  let changed = 0;
  scene.traverse((object) => {
    if (!(object instanceof InstancedMesh) || object.name !== 'bushes') return;
    object.geometry = new IcosahedronGeometry(1, 2);
    changed += 1;
  });
  if (changed === 0) throw new Error('MUTATE=bushes found no bushes to change');
}

const uses = new Map<BufferGeometry, Use>();
const matrix = new Matrix4();
const axes = [new Vector3(), new Vector3(), new Vector3()] as const;
const biggestScale = (m: Matrix4): number => {
  m.extractBasis(...axes);
  return Math.max(axes[0].length(), axes[1].length(), axes[2].length());
};

let meshes = 0;
scene.traverse((object) => {
  if (!(object instanceof Mesh)) return;
  const geometry = object.geometry as BufferGeometry;
  if (!geometry.getAttribute('position')) return;
  meshes += 1;
  if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
  let use = uses.get(geometry);
  if (!use) uses.set(geometry, (use = { name: pathOf(object), copies: 0, radius: 0, crowd: /^crowd:(?!.*:low$)/.test(object.name) }));
  const own = geometry.boundingSphere!.radius;
  const world = biggestScale(object.matrixWorld);
  if (object instanceof InstancedMesh) {
    use.copies += object.count;
    for (let i = 0; i < object.count; i += 1) {
      object.getMatrixAt(i, matrix);
      use.radius = Math.max(use.radius, own * world * biggestScale(matrix));
    }
  } else {
    use.copies += 1;
    use.radius = Math.max(use.radius, own * world);
  }
});

function pathOf(mesh: Mesh): string {
  const names = [mesh.name || mesh.geometry.type];
  for (let o = mesh.parent; o && names.length < 3; o = o.parent) if (o.name) names.unshift(o.name);
  return names.join(' > ').replace(/\d+/g, '#');
}

const triangles = (geometry: BufferGeometry): number =>
  Math.floor((geometry.index ? geometry.index.count : geometry.getAttribute('position').count) / 3);

/** What one copy draws `px` in radius. */
function drawnAt(geometry: BufferGeometry, px: number): number {
  const levels = levelsOf(geometry);
  return levels ? levels.count[levelFor(levels, 0, px)]! / 3 : triangles(geometry);
}

interface Over {
  name: string;
  drawn: number;
  allowed: number;
  why: string;
}
const over: Over[] = [];
let many = 0;
for (const [geometry, { name, copies, radius, crowd }] of uses) {
  if (copies === 0 || radius === 0) continue;
  if (copies >= MANY && !crowd) {
    many += 1;
    const px = radius * WALKING;
    const each = drawnAt(geometry, px);
    const allowed = Math.round(Math.min(Math.max(geometry.type === 'SphereGeometry' ? LEAST_BALL : LEAST_COPY, COPY_PER_PX * px), COPIES_TOGETHER / copies));
    if (each > allowed) over.push({ name, drawn: each, allowed, why: `${copies} copies, ${(2 * px).toFixed(0)} px across walking` });
    continue;
  }
  const px = radius * CLOSEST;
  const each = drawnAt(geometry, px);
  const allowed = Math.round(Math.max(BALL, (isCloseUp(geometry) ? CLOSE_UP_PER_PX : ONE_PER_PX) * px));
  if (each > allowed) over.push({ name, drawn: each, allowed, why: `${copies} of it, ${(2 * px).toFixed(0)} px across at its closest` });
  // `type` is what was made; a merged or authored shape is a BufferGeometry.
  else if (geometry.type === 'SphereGeometry' && each > BALL && each !== HEAD) over.push({ name, drawn: each, allowed: BALL, why: 'a ball' });
}

over.sort((a, b) => b.drawn / b.allowed - a.drawn / a.allowed);
const failures: string[] = [];
const owed = new Set<string>();
for (const item of over) {
  // The worst of each name speaks for the rest.
  if (owed.has(item.name)) continue;
  const debt = TRIANGLE_DEBTS[item.name];
  owed.add(item.name);
  if (debt !== undefined && item.drawn <= debt.triangles) continue;
  failures.push(`${item.name}: ${item.drawn} triangles, allowed ${item.allowed}${debt ? ` (recorded ${debt.triangles})` : ''} — ${item.why}`);
}
for (const name of Object.keys(TRIANGLE_DEBTS)) if (!owed.has(name)) failures.push(`${name}: within its budget now; delete its line from scripts/triangle-budget-debts.mts`);

process.stderr.write(
  `check:triangle-budget: ${meshes} meshes, ${uses.size} shapes, ${many} of them with ${MANY} copies or more; ${Object.keys(TRIANGLE_DEBTS).length} recorded over budget.\n` +
    '  Not covered: frame time, anything made only once a ride or game starts, and whether a shape still looks right.\n',
);
if (meshes < 1000 || many < 10) failures.push(`only ${meshes} meshes and ${many} copied shapes found: the park was not built, so this measured nothing`);
if (failures.length > 0) {
  console.error(`check:triangle-budget FAILED (${failures.length}):\n  ${failures.join('\n  ')}`);
  console.error('Give it fewer sides, or a cheaper level (src/core/detail.ts). See .claude/skills/modelling/SKILL.md.');
  process.exit(1);
}
console.log('check:triangle-budget OK');
