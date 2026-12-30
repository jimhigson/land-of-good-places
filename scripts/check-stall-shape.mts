/**
 * **`check:stall-shape`** — the eight market stalls are different from each
 * other, and every one of them fits (issue #444).
 *
 * ## Why this exists at all
 *
 * `check:shop-spacing` owns where the stalls *stand*: the aisle, the queue
 * room, the seating plan. It says nothing about their shape, because until #444
 * they had only one shape between them. Now each stall builds its own canopy
 * and has a board over it, and that introduces two ways to break the market —
 * an eave she hits with her hat, or a stall grown *sideways* into the aisle.
 *
 * ## Measure the stall that was built, never the rules that built it
 *
 * Every number below is read off a real `THREE.Object3D` — each mesh's own
 * geometry bounds put through its own world matrix, and each `InstancedMesh`'s
 * bounds put through **every one of its instance matrices**, which is the part
 * that is easy to get wrong: an instanced mesh's `matrixWorld` is the *base*
 * transform, so measuring it alone reports a stack of slats sitting at the
 * origin and passes about nothing. The thresholds come from the game
 * (`TALLEST_CHILD_HEIGHT`, `MARKET_STALL`, `PLAYER_RADIUS`), never from
 * `stallSizes.ts`'s own intentions.
 *
 * ## The clauses
 *
 * 1. **Its name is over it, and nothing for sale is.** Jim, 27 December 2026:
 *    *"having one of the produce as a sign doesn't really work because it is
 *    too easily mistaken for just a fake product for sale. Let's change them to
 *    have actual signs with words on them instead"*. So over the canopy there is
 *    a board as big as the stall allows, painted front and back, out of reach
 *    of the tallest child's hat, and nothing over it.
 *    (There is no ceiling to keep under: the mall's rooms have none.)
 * 2. **Nothing a child could walk into leaves the footprint.** Canopies may
 *    overhang — she walks under an awning — so the test is applied below head
 *    height, which is where a body is. Above that, the limit is the neighbour.
 * 3. **A canopy does not meet the next stall's canopy.** Two awnings that touch
 *    turn an aisle into a tunnel and hide the stock from a camera at 38°.
 * 4. **The eight are actually different.** The regression this whole ticket is
 *    about was not a stall that broke; it was seven stalls that quietly became
 *    one. Jim, 28 December 2026: *"it is ok for them to share a common
 *    frame/base but the details on top of that should be custom per stall."* So
 *    a piece is in all eight or in one, whatever its colour.
 *
 * 5. **The board is held up.** Jim, 28 December 2026: *"The posts for the stall
 *    signs don't reach the signs themselves."* On either side of its middle
 *    something goes up into the board, and stands on the floor or, all round
 *    its foot, in the roof.
 * 6. **All of it is modelled**, but the two painted faces of the board.
 *
 * Run: `pnpm run check:stall-shape`
 */
import './headless-canvas.mjs';
import { readFileSync } from 'node:fs';
import { Box3, Group, InstancedMesh, Matrix4, Mesh, Raycaster, Vector3, type Object3D } from 'three';
import { PLAYER_RADIUS } from '../src/core/constants.ts';
import { KID_HEIGHT, TALLEST_CHILD_HEIGHT } from '../src/art/models/kid.ts';
import {
  MARKET_PITCH_X,
  MARKET_STALL,
  SHOP_SCALE,
  MALL_STALLS,
} from '../src/world/building/layout.ts';
import { buildKiosk } from '../src/world/building/shops/kiosk.ts';
import { signFaces } from '../src/world/building/shops/signFaces.ts';
import { buildFitout } from '../src/world/building/shops/fitouts.ts';
import { stallPaint } from '../src/art/models/mallStalls.ts';
import { islands } from './lib/islands.mts';

/** The whole stall, each piece that was joined to others for drawing a mesh of its own again. */
function takenApart(unit: (typeof MALL_STALLS)[number]): Group {
  const group = buildKiosk(unit, signFaces(unit));
  const joined: Mesh[] = [];
  group.traverse((part) => {
    if (/^stall-(standing|roof):/.test(part.name)) joined.push(part as Mesh);
  });
  for (const mesh of joined) {
    mesh.parent!.add(...islands(mesh.geometry).map((piece) => new Mesh(piece, mesh.material)));
    mesh.removeFromParent();
  }
  return group;
}

let failures = 0;
const fail = (message: string): void => {
  console.error(`FAIL: ${message}`);
  failures += 1;
};

/**
 * A world-space box round everything drawn in `root`, **including every
 * instance of every `InstancedMesh`**.
 *
 * `Box3.setFromObject` handles instanced meshes in recent three.js, but only if
 * the geometry has a bounding box and the instance matrices have been flushed;
 * doing it by hand here means the check cannot be quietly weakened by a version
 * bump.
 */
function measure(root: Object3D, scale: Vector3): Box3 {
  root.scale.copy(scale);
  root.updateWorldMatrix(true, true);
  const box = new Box3();
  const instance = new Matrix4();
  const corner = new Vector3();
  root.traverse((object) => {
    const mesh = object as Mesh | InstancedMesh;
    if (!mesh.isMesh && !(mesh as InstancedMesh).isInstancedMesh) return;
    const geometry = mesh.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const bounds = geometry.boundingBox;
    if (!bounds) return;
    const instanced = mesh as InstancedMesh;
    const count = instanced.isInstancedMesh ? instanced.count : 1;
    for (let index = 0; index < count; index += 1) {
      if (instanced.isInstancedMesh) instanced.getMatrixAt(index, instance);
      else instance.identity();
      instance.premultiply(mesh.matrixWorld);
      for (const x of [bounds.min.x, bounds.max.x]) {
        for (const y of [bounds.min.y, bounds.max.y]) {
          for (const z of [bounds.min.z, bounds.max.z]) {
            box.expandByPoint(corner.set(x, y, z).applyMatrix4(instance));
          }
        }
      }
    }
  });
  return box;
}

/** Every drawn thing under `root` but what is in `not`, an instance at a time, boxed. */
function each(root: Object3D, not: Object3D): { readonly mesh: Mesh; readonly box: Box3 }[] {
  const found: { mesh: Mesh; box: Box3 }[] = [];
  const instance = new Matrix4();
  const visit = (object: Object3D): void => {
    if (object === not) return;
    const mesh = object as Mesh & Partial<InstancedMesh>;
    if (mesh.isMesh) {
      mesh.geometry.computeBoundingBox();
      for (let i = 0; i < (mesh.isInstancedMesh ? mesh.count! : 1); i += 1) {
        if (mesh.isInstancedMesh) mesh.getMatrixAt!(i, instance);
        else instance.identity();
        found.push({ mesh, box: mesh.geometry.boundingBox!.clone().applyMatrix4(instance.premultiply(mesh.matrixWorld)) });
      }
    }
    for (const child of object.children) visit(child);
  };
  visit(root);
  return found;
}

/** What is wrong with how a board is held, metres. */
function howHeld(root: Object3D, board: Object3D): string[] {
  root.updateWorldMatrix(true, true);
  const at = new Box3().setFromObject(board);
  const parts = each(root, board);
  const wrong: string[] = [];
  let holds = 0;
  for (const side of [-1, 1]) {
    const posts = parts.filter(({ box }) => box.intersectsBox(at) && box.min.y < at.min.y - 0.02 && side * (box.min.x + box.max.x) > 0.5); // flat-ok: in the stall's own frame
    const well = posts.filter(({ mesh, box }) => {
      if (box.min.y <= 0.001) return true; // flat-ok: in the stall's own frame
      // All round its foot, what it stands on is at least as high as the foot is.
      const under = parts.filter((one) => one.mesh !== mesh).map((one) => one.mesh);
      return [box.min.x, box.max.x].every((x) => [box.min.z, box.max.z].every((z) => {
        const hit = new Raycaster(new Vector3(x, at.min.y, z), new Vector3(0, -1, 0)).intersectObjects(under, false)[0]; // flat-ok: in the stall's own frame
        if (!hit || hit.point.y < box.min.y) wrong.push(`the post at x ${((box.min.x + box.max.x) / 2).toFixed(2)} ends at ${box.min.y.toFixed(2)} m, over ${hit ? `a roof at ${hit.point.y.toFixed(2)} m` : 'nothing'}`); // flat-ok: in the stall's own frame
        return hit !== undefined && hit.point.y >= box.min.y; // flat-ok: in the stall's own frame
      }));
    });
    holds += well.length;
    if (well.length === 0) wrong.push(`nothing that stands on anything reaches its ${side < 0 ? 'left' : 'right'} half`);
  }
  if (holds === 2) console.log(`    held by ${holds} posts`);
  return [...new Set(wrong)];
}

const HALF_FOOTPRINT = MARKET_STALL / 2;
/**
 * How high off the deck a body reaches. Below this, nothing may overhang.
 *
 * `KID_HEIGHT` from the model itself rather than a number that looked right —
 * she is 2.12 m, which is a lot for a six-year-old and exactly why a canopy
 * that a grown-up eye reads as "high up" is not.
 */
const HEAD_HEIGHT = KID_HEIGHT;

console.log(
  `Stall footprint ${MARKET_STALL.toFixed(2)} m ` +
    `square, pitch along a row ${MARKET_PITCH_X.toFixed(2)} m\n`,
);

interface Measured {
  readonly id: string;
  readonly box: Box3;
}
const measured: Measured[] = [];

for (const unit of MALL_STALLS) {
  const scale = new Vector3(SHOP_SCALE, SHOP_SCALE, SHOP_SCALE);
  const dressed = takenApart(unit);
  const box = measure(dressed, scale);
  measured.push({ id: unit.id, box });

  console.log(
    `  ${unit.id.padEnd(12)} ` +
      `top ${box.max.y.toFixed(2)} m  ` +
      `x ±${Math.max(-box.min.x, box.max.x).toFixed(2)}  ` +
      `z [${box.min.z.toFixed(2)}, ${box.max.z.toFixed(2)}]`,
  );

  // 1. Its board: there, painted both sides, big, and over the tallest hat.
  const board = dressed.getObjectByName(`stall-board:${unit.id}`);
  const faces: Mesh[] = [];
  board?.traverse((part) => {
    if (part.name === 'name-board-face') faces.push(part as Mesh);
  });
  if (!board || faces.length !== 2) {
    fail(`${unit.id} has ${faces.length} painted faces over it and needs 2: her side and the camera's`);
  } else {
    const at = new Box3().setFromObject(board);
    const wide = at.max.x - at.min.x;
    const high = at.max.y - at.min.y; // flat-ok: in the stall's own frame
    const foot = at.min.y; // flat-ok: in the stall's own frame
    console.log(`    '${unit.sells}' on a board ${wide.toFixed(2)} x ${high.toFixed(2)} m, its foot at ${foot.toFixed(2)} m`);
    if (wide < MARKET_STALL * 0.9 || high < 1) fail(`${unit.id}'s board is ${wide.toFixed(2)} x ${high.toFixed(2)} m: too small to read across the mall`);
    if (foot < TALLEST_CHILD_HEIGHT - 0.1) fail(`${unit.id}'s board hangs to ${foot.toFixed(2)} m, and the tallest child is ${TALLEST_CHILD_HEIGHT} m`);
    for (const wrong of howHeld(dressed, board)) fail(`${unit.id}'s board: ${wrong}`);
    if (box.max.y > at.max.y + 0.01) fail(`${unit.id} has something ${(box.max.y - at.max.y).toFixed(2)} m over its board: a thing up there is taken for a thing for sale`); // flat-ok: in the stall's own frame
  }

  // 2. Nothing below head height leaves the footprint. Measured on the geometry
  //    below `HEAD_HEIGHT` only, which is why each mesh is re-measured rather
  //    than the whole-stall box being reused: a canopy at 2.2 m may overhang and
  //    a crate at 0.4 m may not.
  const low = new Box3();
  const instance = new Matrix4();
  const corner = new Vector3();
  const dress = takenApart(unit);
  dress.scale.copy(scale);
  dress.updateWorldMatrix(true, true);
  dress.traverse((object) => {
    const mesh = object as Mesh | InstancedMesh;
    if (!mesh.isMesh && !(mesh as InstancedMesh).isInstancedMesh) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const bounds = mesh.geometry.boundingBox;
    if (!bounds) return;
    const instanced = mesh as InstancedMesh;
    const count = instanced.isInstancedMesh ? instanced.count : 1;
    for (let index = 0; index < count; index += 1) {
      if (instanced.isInstancedMesh) instanced.getMatrixAt(index, instance);
      else instance.identity();
      instance.premultiply(mesh.matrixWorld);
      const part = new Box3();
      for (const x of [bounds.min.x, bounds.max.x]) {
        for (const y of [bounds.min.y, bounds.max.y]) {
          for (const z of [bounds.min.z, bounds.max.z]) {
            part.expandByPoint(corner.set(x, y, z).applyMatrix4(instance));
          }
        }
      }
      if (part.min.y < HEAD_HEIGHT) low.union(part);
    }
  });
  const reach = Math.max(-low.min.x, low.max.x, -low.min.z, low.max.z);
  if (reach > HALF_FOOTPRINT + 1e-6) {
    fail(
      `${unit.id} puts something a child walks into ${reach.toFixed(2)} m from its centre; the ` +
        `footprint is ${HALF_FOOTPRINT.toFixed(2)} m and the rest is aisle`,
    );
  }
}

// 3. Canopies must not meet across the pitch.
{
  const widest = measured.reduce(
    (best, m) => Math.max(best, -m.box.min.x, m.box.max.x),
    0,
  );
  const gap = MARKET_PITCH_X - widest * 2;
  if (gap < 2 * PLAYER_RADIUS) {
    fail(
      `the widest canopy is ${(widest * 2).toFixed(2)} m across, leaving ${gap.toFixed(2)} m ` +
        `between neighbours — a child is ${(2 * PLAYER_RADIUS).toFixed(2)} m across and the gap ` +
        `between two stalls should not be a tunnel`,
    );
  } else {
    console.log(`\n  widest canopy ${(widest * 2).toFixed(2)} m; ${gap.toFixed(2)} m to the next stall`);
  }
}

// 4. And the point of the whole ticket: they are not all the same.
{
  /** Each piece of a stall by its shape, wherever it stands: how many corners, and how big. */
  const pieces = new Map<string, Set<string>>();
  for (const unit of MALL_STALLS) {
    takenApart(unit).traverse((part) => {
      const mesh = part as Mesh;
      if (!mesh.isMesh || mesh.material !== stallPaint) return;
      mesh.geometry.computeBoundingBox();
      const size = mesh.geometry.boundingBox!.getSize(new Vector3());
      // What holds the roof and the sign up is of the frame.
      if (size.x < 0.27 && size.z < 0.27 && size.y > 0.15) return; // flat-ok: in the stall's own frame
      const shape = [mesh.geometry.getAttribute('position').count, ...size.toArray().map((n) => n.toFixed(2))].join(' ');
      pieces.set(shape, (pieces.get(shape) ?? new Set()).add(unit.id));
    });
  }
  const own = new Map<string, number>();
  let frame = 0;
  for (const [shape, stalls] of pieces) {
    if (stalls.size === MALL_STALLS.length) frame += 1;
    else if (stalls.size > 1) fail(`${[...stalls].join(' and ')} have the same piece (${shape}): only the frame is shared, and all share it`);
    else own.set([...stalls][0]!, (own.get([...stalls][0]!) ?? 0) + 1);
  }
  for (const { id } of MALL_STALLS) if ((own.get(id) ?? 0) < 6) fail(`${id} has ${own.get(id) ?? 0} shapes of its own on the frame: the rest is any stall's`);
  console.log(`  ${frame} shapes in the frame all share; of its own, ${[...own].map(([id, count]) => `${id} ${count}`).join(', ')}`);
}

// 6. Nothing of a stall is a box, a ball or a cylinder made as the game runs.
// Jim, 28 December 2026: "these stalls are also too reliant on geometric primaries".
{
  let modelled = 0;
  for (const unit of MALL_STALLS) {
    for (const root of [buildKiosk(unit, signFaces(unit)), buildFitout(unit.id).detail]) {
      root.traverse((part) => {
        const mesh = part as Mesh;
        if (!mesh.isMesh || mesh.name === 'name-board-face') return;
        modelled += 1;
        if (mesh.geometry.type !== 'BufferGeometry' || mesh.material !== stallPaint) fail(`${unit.id}: ${mesh.name || 'a part'} is a ${mesh.geometry.type}, not a part of mallStalls.glb`);
      });
    }
  }
  for (const file of ['kiosk.ts', 'fitouts.ts', 'MallStall.ts']) {
    const made = readFileSync(new URL(`../src/world/building/shops/${file}`, import.meta.url), 'utf8').match(/new \w+Geometry\(/g);
    if (made) fail(`shops/${file} makes ${made.length} shape(s) as the game runs (${made.join(', ')}): model it in art/sculta/mall_stalls.sculta`);
  }
  console.log(`  ${modelled} drawn parts, every one from mallStalls.glb`);
}

console.log(
  failures === 0
    ? `\nPASS: ${MALL_STALLS.length} stalls, all different, all named and out of the aisle.`
    : `\n${failures} FAILURE(S)`,
);
process.exit(failures === 0 ? 0 : 1);
